import { randomUUID } from 'node:crypto'
import { IMAGE_TOOLS, SKILL_LOAD_TOOL, ToolRegistry, type ToolDefinition } from '@soforge/harness-tool'
import type { AgentRunInput, AgentRunPolicy, AgentStepSnapshot, HarnessInvokeArguments } from '@soforge/harness-protocol'
import { PLAN_EXIT_TOOL_ID, PLAN_TOOLS } from './tools/plan-tools.ts'
import {
  AgentError,
  PLACEHOLDER_PATTERN,
  splitPlaceholder,
  stepGuardState,
  suggestedCallsFromSteps,
  type AgentGateway,
  type AgentPlanStep,
  type AgentPreset,
  type AgentSuggestedCall,
} from './preset.ts'

/**
 * 1093 I-04：运行期自主循环。
 *
 * 模型经 `AgentGateway.completeText` 决策（文本接口没有原生 tool-call block），每个回复用
 * 一个显式 JSON 调用块表达本轮调用；0 个调用即完成，N 个调用依次经 `AgentGateway.callTool`
 * 进入 I-02 的工具管道。执行面不持有宿主句柄，也不绕过管道直调技能。
 */
export interface AgentLoopOptions {
  gateway: AgentGateway
  preset: AgentPreset
  input: AgentRunInput
  /** 1097 L2-②：随运行带来的策略覆盖；本文件不解析档位、不改写它，只在调用点原样转发 */
  policy?: AgentRunPolicy
  agentRunId: string
  signal: AbortSignal
  /** 每个轮次/调用记录都经此出口投影（宿主映射为 agentStepEvent） */
  emitStep(step: AgentStepSnapshot): void
  persistStep(step: AgentStepSnapshot): Promise<void>
}

/** 内环终态：`completed` 是 loop 的完成语义；运行快照仍映射到既有 `succeeded`（枚举不增）。 */
export interface AgentLoopResult {
  status: 'completed'
  turns: number
  calls: number
}

export interface AgentCallRequest {
  tool: string
  args: Record<string, unknown>
}

export interface ParsedAgentReply {
  calls: AgentCallRequest[]
  /** 是否真的读到调用块；false = 纯文本回复，同样按 0 调用完成处理 */
  sawBlock: boolean
}

/** 防止模型持续输出调用、永不收口；超限按执行失败（不是 `interrupted`）。 */
export const MAX_LOOP_TURNS = 24

const RESULT_CONTENT_LIMIT = 4_000
const ARG_PREVIEW_LIMIT = 2_000

/**
 * 解析模型回复里的调用块。容忍 ```json 围栏与前后说明文字；没有可解析的 `calls` 数组时
 * 返回 0 调用（而不是把普通文本当失败）——「无调用即完成」是 I-04 的完成判据。
 */
export function parseAgentReply(text: string): ParsedAgentReply {
  const candidates: string[] = [text.trim()]
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  if (fenced?.[1]) candidates.push(fenced[1].trim())
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1).trim())

  for (const candidate of candidates) {
    if (!candidate) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(candidate)
    } catch {
      continue
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue
    const rawCalls = (parsed as { calls?: unknown }).calls
    if (!Array.isArray(rawCalls)) continue
    return { calls: rawCalls.map((raw, index) => normalizeCall(raw, index)), sawBlock: true }
  }
  return { calls: [], sawBlock: false }
}

/**
 * 能力面：预设白名单 ∩ 工具注册表元数据，另加 I-03 的 `skill_load` 与 I-05 的两个规划工具。
 * 规划工具是会话面能力而非生成本领，始终可见；未在白名单里的图像工具即便在注册表中也不暴露；
 * 未知白名单 id 静默跳过（fail closed）。
 */
export function capabilitySurfaceOf(preset: AgentPreset): ToolDefinition[] {
  const registry = new ToolRegistry([...IMAGE_TOOLS, SKILL_LOAD_TOOL])
  const whitelist = preset.descriptor.toolWhitelist ?? []
  const tools = [SKILL_LOAD_TOOL, ...PLAN_TOOLS]
  for (const id of whitelist) {
    const tool = registry.get(id)
    if (tool?.available && !tools.some((item) => item.id === tool.id)) tools.push(tool)
  }
  return tools
}

/** 建议调用序列：优先用预设装配时派生的那份，手工构造的预设按技能步骤现算；只供提示词参考，不构成控制流。 */
export function suggestedCallsOf(preset: AgentPreset): AgentSuggestedCall[] {
  return [...(preset.suggestedCalls ?? suggestedCallsFromSteps(preset.steps))]
}

export async function runAgentLoop(options: AgentLoopOptions): Promise<AgentLoopResult> {
  const { gateway, preset, input, agentRunId, signal } = options
  const surface = capabilitySurfaceOf(preset)
  const allowed = new Set(surface.map((tool) => tool.id))
  const suggested = suggestedCallsOf(preset)
  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
    { role: 'system', content: systemPromptOf(preset, input, surface, suggested) },
    { role: 'user', content: `运行输入：\n${JSON.stringify(inputSummaryOf(input), null, 2)}` },
  ]
  let totalCalls = 0

  for (let turn = 1; turn <= MAX_LOOP_TURNS; turn += 1) {
    throwIfAborted(signal)
    const turnStep = recordOf(`turn-${turn}`, 'llm', `第 ${turn} 轮`, turn)
    await emitAndPersist(options, turnStep)

    let text: string
    try {
      text = await gateway.completeText(messages, signal)
      throwIfAborted(signal)
    } catch (error) {
      settleStep(turnStep, signal.aborted ? 'cancelled' : 'failed', error, signal.aborted)
      await emitAndPersist(options, turnStep)
      throw error
    }

    let parsed: ParsedAgentReply
    try {
      parsed = parseAgentReply(text)
    } catch (error) {
      settleStep(turnStep, 'failed', error, false)
      await emitAndPersist(options, turnStep)
      throw error
    }
    turnStep.status = 'succeeded'
    turnStep.output = parsed.calls.length === 0
      ? completionOutputOf(text, parsed)
      : { calls: parsed.calls.length, sawBlock: parsed.sawBlock }
    stampStep(turnStep)
    await emitAndPersist(options, turnStep)

    if (parsed.calls.length === 0) {
      return { status: 'completed', turns: turn, calls: totalCalls }
    }
    messages.push({ role: 'assistant', content: text.slice(0, ARG_PREVIEW_LIMIT) })

    const results: string[] = []
    for (let index = 0; index < parsed.calls.length; index += 1) {
      throwIfAborted(signal)
      const call = parsed.calls[index]!
      if (!allowed.has(call.tool)) {
        throw new AgentError('invalid_arguments', `工具不在能力面内：${call.tool}`)
      }
      const callStep = recordOf(
        `turn-${turn}-call-${index + 1}`,
        'skill',
        surface.find((tool) => tool.id === call.tool)?.name ?? call.tool,
        turn,
        index + 1,
      )
      await emitAndPersist(options, callStep)
      totalCalls += 1
      try {
        const invocation = await gateway.callTool(
          call.tool,
          // 工具参数由模型按能力面 schema 生成，管道侧负责校验；这里只做形状收窄。
          await materializeReferences(call.args, gateway) as Omit<HarnessInvokeArguments, 'skillId'>,
          {
            signal,
            ...(input.sessionId ? { sessionId: input.sessionId } : {}),
            agentRunId,
            // 1097 L2-②：本轮策略逐调用生效（无 `begin()` 快照），Q-01 已签「只影响后续调用」
            ...(options.policy?.policyOverride ? { policyOverride: options.policy.policyOverride } : {}),
            ...(options.policy?.policyReason ? { policyReason: options.policy.policyReason } : {}),
          },
        )
        const outcome = await invocation.wait()
        if (outcome.status !== 'succeeded') {
          throw new AgentError('execution_failed', outcome.error || `工具 ${call.tool} 执行失败`)
        }
        callStep.status = 'succeeded'
        callStep.output = {
          tool: call.tool,
          args: previewOf(call.args),
          runId: invocation.runId,
          status: outcome.status,
          images: outcome.images,
          ...(outcome.content ? { content: outcome.content.slice(0, RESULT_CONTENT_LIMIT) } : {}),
        }
        stampStep(callStep)
        await emitAndPersist(options, callStep)
        // 1093 I-05：提交计划即收口——成功后同一回复里的后续调用不再执行。
        if (call.tool === PLAN_EXIT_TOOL_ID) {
          return { status: 'completed', turns: turn, calls: totalCalls }
        }
        results.push(JSON.stringify({
          tool: call.tool,
          status: outcome.status,
          runId: invocation.runId,
          images: outcome.images,
          ...(outcome.content ? { content: outcome.content.slice(0, RESULT_CONTENT_LIMIT) } : {}),
        }))
      } catch (error) {
        settleStep(callStep, signal.aborted ? 'cancelled' : 'failed', error, signal.aborted)
        await emitAndPersist(options, callStep)
        throw error
      }
    }
    messages.push({ role: 'user', content: `第 ${turn} 轮工具结果：\n${results.join('\n')}` })
  }
  throw new AgentError('execution_failed', `自主循环超过最大轮次（${MAX_LOOP_TURNS}）`)
}

function normalizeCall(raw: unknown, index: number): AgentCallRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AgentError('invalid_arguments', `第 ${index + 1} 个调用不是对象`)
  }
  const tool = (raw as { tool?: unknown }).tool
  if (typeof tool !== 'string' || !tool.trim()) {
    throw new AgentError('invalid_arguments', `第 ${index + 1} 个调用缺少工具 id`)
  }
  const args = (raw as { args?: unknown }).args
  if (args != null && (typeof args !== 'object' || Array.isArray(args))) {
    throw new AgentError('invalid_arguments', `第 ${index + 1} 个调用的 args 必须是对象`)
  }
  return { tool: tool.trim(), args: (args as Record<string, unknown> | undefined) ?? {} }
}

function systemPromptOf(
  preset: AgentPreset,
  input: AgentRunInput,
  surface: readonly ToolDefinition[],
  suggested: readonly AgentSuggestedCall[],
): string {
  const catalog = surface.map((tool) => ({
    id: tool.id,
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }))
  const sequence = suggested.length
    ? suggested.map((call, index) => `${index + 1}. ${call.title} → ${call.tool}${call.optional ? '（可选）' : ''}`).join('\n')
    : '（无建议序列，按输入自行决定）'
  const identity = `你是「${preset.descriptor.name}」${preset.descriptor.description ? `：${preset.descriptor.description}` : '。'}`
  const history = historicalTaskNotesOf(preset, input)
  return `${identity}

你是工作台里的智能体。你可以自主决定调用哪些工具以及调用几轮。

调用协议（每轮只回复一个 JSON 对象，不要输出其他格式）：
{"calls":[{"tool":"<工具 id>","args":{...}}]}

规则：
- 一轮返回 {"calls":[]} 或纯文本（没有任何调用块）即表示任务完成。
- 需要产出时，一轮可以包含多个调用；它们会按顺序执行。
- 只能调用下方能力面内的工具；args 必须符合该工具的 inputSchema。
- 参考图编辑可传 reference/references，元素形如 {"runId":"<之前结果>","index":0}；系统会把它们取成图片。
- 工具结果会下一轮回传给你；不要编造工具结果。
- skill_load 可按名称装载技能正文，用来了解工作方式。
${history}
能力面（工具注册表元数据）：
${JSON.stringify(catalog, null, 2)}

建议调用序列（只是建议，不强制；可按实际情况调整）：
${sequence}`
}

/**
 * 旧计划里的 LLM 说明只作为人格/领域上下文进入系统提示词：
 * - `{{input.*}}` 用本次运行入参渲染；
 * - `{{steps.*}}` 没有本轮之前的静态步骤可解析，替换成明确占位；模板若自带 `?? 兜底文案`
 *   且被引步的 `when` 守卫本轮确证不成立（默认创作态没有章节文本，提取步必被跳过），
 *   则落兜底文案——不再把「没跑过」说成「前序轮次已提供」（1094 Q-19 / P-1）；
 * - 不按步骤索引执行、不补跑任何 llm 步骤——控制流仍由 loop 的轮次决定。
 */
function historicalTaskNotesOf(preset: AgentPreset, input: AgentRunInput): string {
  const notes: string[] = []
  for (const step of preset.steps) {
    if (step.kind !== 'llm') continue
    const parts: string[] = []
    if (step.system?.trim()) parts.push(`系统说明：\n${renderHistoricalText(step.system, input, preset.steps)}`)
    if (step.instruction.trim()) {
      parts.push(`任务指令：\n${renderHistoricalText(step.instruction, input, preset.steps)}`)
    }
    if (parts.length) notes.push(`- ${step.title}（${step.key}）\n${parts.join('\n')}`)
  }
  if (notes.length === 0) return ''
  return `
历史任务说明（仅参考，不构成控制流）：
以下文字来自旧静态计划，只用于补足人格、领域知识与任务意图；不要按步骤顺序自动执行，也不要为了补齐这些步骤而虚构调用。是否调用工具、调用几轮仍由你根据当前输入决定。

${notes.join('\n\n')}
`
}

function renderHistoricalText(
  template: string,
  input: AgentRunInput,
  steps: readonly AgentPlanStep[],
): string {
  const record = input as unknown as Record<string, unknown>
  return template.replace(PLACEHOLDER_PATTERN, (_all, token: string) => {
    const { path, fallback } = splitPlaceholder(token)
    if (path.startsWith('steps.')) {
      if (fallback && stepGuardState(steps, path.split('.')[1] ?? '', record) === false) return fallback
      return '（由你前序轮次的分析结果提供）'
    }
    if (!path.startsWith('input.')) return fallback ?? ''
    const value = valueAtPath(record, path.slice('input.'.length))
    // 空串同样按「无值」处理：兜底文案的意义就是别让指令里出现一个读不出来的空块
    if (value == null || value === '') return fallback ?? ''
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  })
}

function valueAtPath(root: unknown, path: string): unknown {
  let current = root
  for (const raw of path.split('.')) {
    const match = /^(.+?)\[(\d+)\]$/.exec(raw)
    const key = match ? match[1]! : raw
    if (current == null || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[key]
    if (match && Array.isArray(current)) current = current[Number(match[2])]
  }
  return current
}

/** 完成轮的最终回复：纯文本保留 text；JSON 对象额外写 parsed 并平铺，供 buildOutputs 继续找 info。 */
function completionOutputOf(text: string, parsed: ParsedAgentReply): Record<string, unknown> {
  const output: Record<string, unknown> = { calls: 0, sawBlock: parsed.sawBlock, text }
  const object = parseObjectReply(text)
  if (!object) return output
  // 空的调用信封（{"calls":[]}）只是协议收口，不是结构化产物；不写 parsed，避免 buildOutputs 把它当 structured。
  if (Object.keys(object).every((key) => key === 'calls' || key === 'sawBlock')) return output
  return { ...output, ...object, parsed: object }
}

/** 从最终回复里取 JSON 对象；容忍围栏与前后说明文字，失败不算运行失败。 */
function parseObjectReply(text: string): Record<string, unknown> | null {
  const candidates: string[] = [text.trim()]
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  if (fenced?.[1]) candidates.push(fenced[1].trim())
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1).trim())
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      const parsed: unknown = JSON.parse(candidate)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
    } catch {
      // 继续尝试下一个候选；纯文本完成是合法路径。
    }
  }
  return null
}

function inputSummaryOf(input: AgentRunInput): Record<string, unknown> {
  return {
    mode: input.mode,
    chapterText: input.chapterText,
    instruction: input.instruction,
    toolId: input.toolId,
    promptPresetText: input.promptPresetText,
    promptPresetNegative: input.promptPresetNegative,
    promptPresetIds: input.promptPresetIds,
  }
}

function recordOf(
  key: string,
  kind: AgentStepSnapshot['kind'],
  title: string,
  turnIndex: number,
  callIndex?: number,
): AgentStepSnapshot {
  return {
    stepId: randomUUID(),
    key,
    kind,
    title,
    status: 'running',
    attempt: 1,
    turnIndex,
    ...(callIndex ? { callIndex } : {}),
    startedAt: new Date().toISOString(),
  }
}

function settleStep(step: AgentStepSnapshot, status: 'failed' | 'cancelled', error: unknown, aborted: boolean): void {
  step.status = status
  if (!aborted) {
    step.error = {
      code: error instanceof AgentError ? error.code : 'execution_failed',
      message: (error instanceof Error ? error.message : '轮次执行失败').slice(0, 500),
    }
  }
  stampStep(step)
}

function stampStep(step: AgentStepSnapshot): void {
  const endedAt = new Date()
  step.endedAt = endedAt.toISOString()
  const started = step.startedAt ? Date.parse(step.startedAt) : NaN
  step.durationMs = Number.isFinite(started) ? Math.max(0, endedAt.getTime() - started) : 0
}

async function emitAndPersist(options: AgentLoopOptions, step: AgentStepSnapshot): Promise<void> {
  options.emitStep(step)
  await options.persistStep(step).catch(() => undefined)
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new AgentError('execution_failed', '运行已取消')
}

function previewOf(value: unknown): unknown {
  try {
    const text = JSON.stringify(value)
    if (text.length <= ARG_PREVIEW_LIMIT) return JSON.parse(text)
    return { truncated: true, preview: text.slice(0, ARG_PREVIEW_LIMIT) }
  } catch {
    return undefined
  }
}

async function materializeReferences(
  args: Record<string, unknown>,
  gateway: AgentGateway,
): Promise<Record<string, unknown>> {
  const next: Record<string, unknown> = { ...args }
  if (isReferenceRef(next.reference)) next.reference = await materializeReference(next.reference, gateway)
  if (Array.isArray(next.references)) {
    const list: unknown[] = []
    for (const item of next.references) {
      list.push(isReferenceRef(item) ? await materializeReference(item, gateway) : item)
    }
    next.references = list
  }
  return next
}

function isReferenceRef(value: unknown): value is { runId: string; index: number } {
  return Boolean(
    value
    && typeof value === 'object'
    && typeof (value as { runId?: unknown }).runId === 'string'
    && typeof (value as { index?: unknown }).index === 'number',
  )
}

async function materializeReference(
  ref: { runId: string; index: number },
  gateway: AgentGateway,
): Promise<{ name: string; mimeType: string; dataBase64: string }> {
  const artifact = await gateway.readArtifact(ref.runId, ref.index)
  const extension = artifact.mimeType === 'image/jpeg' ? '.jpg' : artifact.mimeType === 'image/webp' ? '.webp' : '.png'
  return {
    name: `agent-ref-${ref.index}${extension}`,
    mimeType: artifact.mimeType,
    dataBase64: Buffer.from(artifact.bytes).toString('base64'),
  }
}
