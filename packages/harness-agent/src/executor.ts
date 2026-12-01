import { randomUUID } from 'node:crypto'
import type {
  AgentRunInput,
  AgentRunSnapshot,
  AgentStepSnapshot,
} from '@spaceforge/harness-protocol'
import { AgentRegistry } from './registry.ts'
import {
  AgentError,
  type AgentGateway,
  type AgentPlanStep,
  type AgentPolicy,
  type AgentPreset,
  type AgentRunRecord,
} from './preset.ts'

type StepRuntimeContext = {
  input: Readonly<Record<string, unknown>>
  stepOutputs: Readonly<Record<string, Record<string, unknown>>>
}

export interface AgentExecutorDeps {
  gateway: AgentGateway
  registry: AgentRegistry
  policy: AgentPolicy
}

/**
 * 1070 智能体执行器：计划驱动（声明式步骤，控制流固定），LLM 只在步骤内产出内容。
 * 执行面只经 AgentGateway 访问宿主能力；本类不向预设/步骤暴露任何宿主服务句柄。
 */
export class AgentExecutor {
  readonly #gateway: AgentGateway
  readonly #registry: AgentRegistry
  readonly #policy: AgentPolicy
  readonly #runs = new Map<string, AgentRunRecord>()
  #disposing = false

  constructor(deps: AgentExecutorDeps) {
    this.#gateway = deps.gateway
    this.#registry = deps.registry
    this.#policy = deps.policy
  }

  list() {
    return { agents: this.#registry.descriptors() }
  }

  run(params: { presetId: string; input: AgentRunInput }, client: string): AgentRunSnapshot {
    if (this.#disposing) throw new AgentError('execution_failed', '桌面正在退出')
    const preset = this.#registry.get(params.presetId)
    const userId = this.#gateway.currentUser()
    if (!userId) throw new AgentError('forbidden', '未登录，无法运行智能体')
    validateInput(preset, params.input)
    this.#policy.assertCanRun(userId, preset)
    for (const record of this.#runs.values()) {
      if (record.userId === userId && isActive(record.snapshot.status)) {
        throw new AgentError('run_limit', '已有智能体任务正在执行')
      }
    }

    const record: AgentRunRecord = {
      snapshot: {
        agentRunId: randomUUID(),
        presetId: preset.descriptor.presetId,
        status: 'queued',
        steps: preset.steps.map((step: AgentPlanStep) => ({
          stepId: `${randomUUID()}`,
          key: step.key,
          kind: step.kind,
          status: 'queued',
          attempt: 0,
          title: step.title,
        })),
      },
      userId,
      client,
      input: params.input,
      controller: new AbortController(),
    }
    this.#runs.set(record.snapshot.agentRunId, record)
    void this.#gateway.persistRun({ snapshot: record.snapshot, userId, input: record.input }).catch(() => undefined)
    this.#gateway.audit({
      client,
      action: 'agents.run',
      agentId: preset.descriptor.presetId,
      agentRunId: record.snapshot.agentRunId,
    })
    setImmediate(() => {
      void this.#execute(record, preset)
    })
    return snapshotOf(record)
  }

  getRun(agentRunId: string): AgentRunSnapshot {
    return snapshotOf(this.#owned(agentRunId))
  }

  async cancelRun(agentRunId: string): Promise<AgentRunSnapshot> {
    const record = this.#owned(agentRunId)
    if (!isActive(record.snapshot.status)) return snapshotOf(record)
    this.#cancelRecord(record, 'agents.run.cancel')
    return snapshotOf(record)
  }

  /** 账号切换 / 登出：取消该用户全部在途运行 */
  cancelOwner(userId: string): void {
    for (const record of this.#runs.values()) {
      if (record.userId !== userId || !isActive(record.snapshot.status)) continue
      this.#cancelRecord(record, 'account.change')
    }
  }

  async dispose(): Promise<void> {
    this.#disposing = true
    for (const record of this.#runs.values()) {
      if (isActive(record.snapshot.status)) this.#cancelRecord(record, 'app.quit')
    }
  }

  // ------------------------------------------------------------------

  #owned(agentRunId: string): AgentRunRecord {
    const userId = this.#gateway.currentUser()
    const record = this.#runs.get(agentRunId)
    if (!record) throw new AgentError('run_not_found', '智能体任务不存在')
    if (record.userId !== userId) throw new AgentError('forbidden', '任务不属于当前账号')
    return record
  }

  #cancelRecord(record: AgentRunRecord, action: string): void {
    record.snapshot.status = 'cancelled'
    record.controller.abort()
    for (const step of record.snapshot.steps) {
      if (isActive(step.status)) step.status = 'cancelled'
    }
    void this.#gateway
      .persistRun({ snapshot: record.snapshot, userId: record.userId, input: record.input })
      .catch(() => undefined)
    this.#gateway.audit({
      client: record.client,
      action,
      agentId: record.snapshot.presetId,
      agentRunId: record.snapshot.agentRunId,
      status: 'cancelled',
    })
  }

  async #execute(record: AgentRunRecord, preset: AgentPreset): Promise<void> {
    record.snapshot.status = 'running'
    await this.#persistSnapshot(record)
    const outputs: Record<string, Record<string, unknown>> = {}
    let optionalFailed = false

    try {
      for (let index = 0; index < preset.steps.length; index += 1) {
        const step = preset.steps[index]!
        const snapshotStep = record.snapshot.steps[index]!
        throwIfAborted(record)
        if (!isActive(snapshotStep.status) && snapshotStep.status !== 'queued') continue

        const context: StepRuntimeContext = {
          input: record.input as unknown as Readonly<Record<string, unknown>>,
          stepOutputs: outputs,
        }
        if (step.kind !== 'persist' && step.when && !truthy(resolvePath(context, step.when))) {
          snapshotStep.status = 'skipped'
          snapshotStep.output = { reason: 'condition-not-met', when: step.when }
          this.#emitStep(record, snapshotStep)
          await this.#persistStep(record, snapshotStep)
          continue
        }

        snapshotStep.status = 'running'
        snapshotStep.attempt += 1
        this.#emitStep(record, snapshotStep)
        try {
          const output = await this.#runStep(record, step, context, preset)
          if (record.controller.signal.aborted) {
            throw new AgentError('execution_failed', '运行已取消')
          }
          snapshotStep.status = 'succeeded'
          snapshotStep.output = output
          outputs[step.key] = output
        } catch (error) {
          if (record.controller.signal.aborted) {
            snapshotStep.status = 'cancelled'
            this.#emitStep(record, snapshotStep)
            await this.#persistStep(record, snapshotStep)
            continue
          }
          snapshotStep.status = 'failed'
          snapshotStep.error = {
            code: error instanceof AgentError ? error.code : 'execution_failed',
            message: (error instanceof Error ? error.message : '步骤执行失败').slice(0, 500),
          }
          if (!('optional' in step && step.optional)) throw error
          optionalFailed = true
        }
        this.#emitStep(record, snapshotStep)
        await this.#persistStep(record, snapshotStep)
      }

      if (record.controller.signal.aborted) {
        record.snapshot.status = 'cancelled'
      } else {
        record.snapshot.status = optionalFailed ? 'partial' : 'succeeded'
        record.snapshot.outputs = buildOutputs(record)
      }
    } catch (error) {
      if (record.controller.signal.aborted) {
        record.snapshot.status = 'cancelled'
      } else {
        record.snapshot.status = 'failed'
        record.snapshot.error = {
          code: error instanceof AgentError ? error.code : 'execution_failed',
          message: (error instanceof Error ? error.message : '智能体运行失败').slice(0, 500),
        }
        for (const step of record.snapshot.steps) {
          if (isActive(step.status)) step.status = 'cancelled'
        }
      }
    }

    this.#gateway.audit({
      client: record.client,
      action: 'agents.run.settled',
      agentId: record.snapshot.presetId,
      agentRunId: record.snapshot.agentRunId,
      status: record.snapshot.status,
      ...(record.snapshot.error ? { errorCode: record.snapshot.error.code } : {}),
    })
    await this.#persistSnapshot(record)
  }

  async #runStep(
    record: AgentRunRecord,
    step: AgentPlanStep,
    context: StepRuntimeContext,
    preset: AgentPreset,
  ): Promise<Record<string, unknown>> {
    if (step.kind === 'persist') {
      return { archivedAt: new Date().toISOString() }
    }
    if (step.kind === 'llm') {
      const messages: { role: 'system' | 'user'; content: string }[] = []
      if (step.system) messages.push({ role: 'system', content: renderTemplate(step.system, context) })
      messages.push({ role: 'user', content: renderTemplate(step.instruction, context) })
      const text = await this.#gateway.completeText(messages, record.controller.signal)
      if (step.expect === 'json') {
        const parsed = parseJsonOutput(text)
        // JSON 输出展平到步骤输出根：预设路径可直接 steps.<key>.<field> 引用
        return { text, parsed, ...parsed }
      }
      return { text }
    }
    // skill 步骤：经既有技能运行链（逐次确认 + 审计 + 账号归属）
    // 1078：执行器在步骤边界强制校验技能 ∈ 预设 skillScope（1079 移除角色档案技能后，
    // 智能体技能作用域收敛为文生图/参考图编辑）；步骤顺序与数量仍由计划固定。
    const skillId = step.skillId
    if (preset.descriptor.skillScope && !preset.descriptor.skillScope.includes(skillId)) {
      throw new AgentError('invalid_arguments', `技能不在智能体作用域内：${skillId}`)
    }
    const generatedPrompt = (step.promptFrom ? stringValue(resolvePath(context, step.promptFrom)) : '') || step.promptFallback || ''
    const presetPrompt = stringValue(resolvePath(context, 'input.promptPresetText'))
    const prompt = appendPromptFragment(generatedPrompt, presetPrompt, '\n\n')
    if (!prompt) throw new AgentError('invalid_arguments', `步骤 ${step.key} 缺少提示词来源`)
    const generatedNegative = step.negativeFrom ? stringValue(resolvePath(context, step.negativeFrom)) : ''
    const presetNegative = stringValue(resolvePath(context, 'input.promptPresetNegative'))
    const negative = appendPromptFragment(generatedNegative, presetNegative, '，')
    const presetIds = stringList(resolvePath(context, 'input.promptPresetIds'))
    const reference = step.referenceFrom ? await this.#resolveReference(context, step.referenceFrom, record) : undefined
    const invocation = await this.#gateway.invokeSkill(
      {
        skillId,
        prompt,
        ...(negative ? { negativePrompt: negative } : {}),
        count: step.count ?? 1,
        ...(step.ratio ? { ratio: step.ratio } : {}),
        ...(reference ? { reference } : {}),
      },
      record.controller.signal,
    )
    const outcome = await invocation.wait()
    if (outcome.status !== 'succeeded') {
      throw new AgentError('execution_failed', outcome.error || `技能 ${skillId} 执行失败`)
    }
    return {
      skillId,
      skillRunId: invocation.runId,
      images: outcome.images,
      ...(presetIds.length ? { promptPresetIds: presetIds } : {}),
    }
  }

  async #resolveReference(
    context: StepRuntimeContext,
    path: string,
    record: AgentRunRecord,
  ): Promise<{ name: string; mimeType: string; dataBase64: string }> {
    const image = resolvePath(context, path) as { runId?: string; index?: number; mimeType?: string } | undefined
    if (!image || typeof image.runId !== 'string' || typeof image.index !== 'number') {
      throw new AgentError('invalid_arguments', `参考图来源无效: ${path}`)
    }
    throwIfAborted(record)
    const artifact = await this.#gateway.readArtifact(image.runId, image.index)
    const extension = artifact.mimeType === 'image/jpeg' ? '.jpg' : artifact.mimeType === 'image/webp' ? '.webp' : '.png'
    return {
      name: `agent-ref-${image.index}${extension}`,
      mimeType: artifact.mimeType,
      dataBase64: Buffer.from(artifact.bytes).toString('base64'),
    }
  }

  #emitStep(record: AgentRunRecord, step: AgentStepSnapshot): void {
    this.#gateway.onStep?.(record.snapshot.agentRunId, step)
  }

  async #persistStep(record: AgentRunRecord, step: AgentStepSnapshot): Promise<void> {
    try {
      await this.#gateway.persistStep(record.userId, record.snapshot.agentRunId, step)
    } catch {
      // 步骤快照写失败不阻断运行；运行终态快照仍会尝试落库
    }
  }

  async #persistSnapshot(record: AgentRunRecord): Promise<void> {
    try {
      await this.#gateway.persistRun({ snapshot: record.snapshot, userId: record.userId, input: record.input })
    } catch {
      // 持久化失败不改变运行语义（内存快照仍可用）
    }
  }
}

// ------------------------------------------------------------------

export function isActive(status: string): boolean {
  return status === 'queued' || status === 'running'
}

function snapshotOf(record: AgentRunRecord): AgentRunSnapshot {
  return {
    ...record.snapshot,
    steps: record.snapshot.steps.map((step) => ({ ...step })),
  }
}

function validateInput(preset: AgentPreset, input: AgentRunInput): void {
  const modes = preset.descriptor.inputModes ?? ['create']
  if (!modes.includes(input.mode)) {
    throw new AgentError('invalid_arguments', `智能体不支持该输入形态: ${input.mode}`)
  }
  if (input.mode === 'extract' && !String(input.chapterText ?? '').trim()) {
    throw new AgentError('invalid_arguments', '章节提取需要提供小说章节文本')
  }
}

function throwIfAborted(record: AgentRunRecord): void {
  if (record.controller.signal.aborted) {
    throw new AgentError('execution_failed', '运行已取消')
  }
}

function truthy(value: unknown): boolean {
  if (value == null) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') return Object.keys(value as object).length > 0
  return Boolean(value)
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
}

/** 预设片段是用户显式选择的内容：未生成主提示词时直接使用，已包含时不重复追加。 */
function appendPromptFragment(base: string, fragment: string, separator: string): string {
  const head = base.trim()
  const tail = fragment.trim()
  if (!tail) return head
  if (!head) return tail
  if (head.includes(tail)) return head
  return `${head}${separator}${tail}`
}

/** 路径解析：input.x.y / steps.key.path / steps.key.images[0] */
export function resolvePath(
  context: { input: Readonly<Record<string, unknown>>; stepOutputs: Readonly<Record<string, unknown>> },
  path: string,
): unknown {
  const segments = path.split('.')
  let current: unknown = segments[0] === 'input' ? context.input : segments[0] === 'steps' ? context.stepOutputs : undefined
  for (let i = 1; i < segments.length; i += 1) {
    const raw = segments[i]!
    const match = /^(.+?)\[(\d+)\]$/.exec(raw)
    const key = match ? match[1]! : raw
    if (current == null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[key]
    if (match && Array.isArray(current)) current = current[Number(match[2])]
  }
  return current
}

export function renderTemplate(
  template: string,
  context: { input: Readonly<Record<string, unknown>>; stepOutputs: Readonly<Record<string, unknown>> },
): string {
  return template.replace(/\{\{\s*([\w.[\]]+?)\s*\}\}/g, (_all, path: string) => {
    const value = resolvePath(context, path)
    if (value == null) return ''
    if (typeof value === 'string') return value
    return JSON.stringify(value, null, 2)
  })
}

function parseJsonOutput(text: string): Record<string, unknown> {
  const stripped = text
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim()
  const start = stripped.indexOf('{')
  const end = stripped.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) {
    throw new AgentError('execution_failed', '模型输出不是有效的 JSON 对象')
  }
  try {
    const parsed: unknown = JSON.parse(stripped.slice(start, end + 1))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new AgentError('execution_failed', '模型输出不是 JSON 对象')
    }
    return parsed as Record<string, unknown>
  } catch (error) {
    if (error instanceof AgentError) throw error
    throw new AgentError('execution_failed', '模型输出 JSON 解析失败')
  }
}

function buildOutputs(record: AgentRunRecord): Record<string, unknown> {
  const images: unknown[] = []
  for (const step of record.snapshot.steps) {
    const stepImages = (step.output as { images?: unknown[] } | undefined)?.images
    if (Array.isArray(stepImages)) images.push(...stepImages)
  }
  let structured: unknown = null
  let fallback: unknown = null
  for (const step of record.snapshot.steps) {
    const parsed = (step.output as { parsed?: unknown } | undefined)?.parsed
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
    // 1078：创作步骤约定 `info` 子对象为结构化主体；extract 步骤的平铺 JSON 不是最终结构化结果，
    // 因此先扫描全部步骤找首个 info（不因先出现的 extract 而中断），找不到再回退首个 parsed。
    // 其余预设（如 IP 角色创作）没有 info，沿用 parsed 顶层，行为不变。
    const info = (parsed as { info?: unknown }).info
    if (info && typeof info === 'object' && !Array.isArray(info)) {
      structured = info
      break
    }
    if (fallback === null) fallback = parsed
  }
  if (structured === null) structured = fallback
  return { images, structured, input: record.input }
}
