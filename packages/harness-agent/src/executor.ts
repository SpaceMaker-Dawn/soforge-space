import { randomUUID } from 'node:crypto'
import { runAgentLoop } from './executor-deps.ts'
import type {
  AgentRunInput, AgentRunPolicy,
  AgentRunSnapshot,
  AgentStepSnapshot,
} from '@soforge/harness-protocol'
import { AgentRegistry } from './registry.ts'
import { agentRunModeSpecOf } from './run-modes.ts'
import {
  AgentError,
  PLACEHOLDER_PATTERN,
  splitPlaceholder,
  type AgentGateway,
  type AgentPolicy,
  type AgentPreset,
  type AgentRunRecord,
} from './preset.ts'

/** 每个账号可排队的运行上限（不含正在执行的那个） */
export const AGENT_QUEUE_LIMIT = 3

export interface AgentExecutorDeps {
  gateway: AgentGateway
  registry: AgentRegistry
  policy: AgentPolicy
}

/**
 * 1070 智能体执行器：运行期自主循环（1093 I-04/I-06）。
 *
 * 执行面只经 AgentGateway 访问宿主能力；本类不向预设/步骤暴露任何宿主服务句柄。
 * 1093 I-06：档位轴与旧静态计划路径（`legacyPlan`/`legacyGate`）已整体退场——
 * 每个预设只有一份计划，运行一律走 `runAgentLoop`；确认与审批在工具管道内完成。
 */
export class AgentExecutor {
  readonly #gateway: AgentGateway
  readonly #registry: AgentRegistry
  readonly #policy: AgentPolicy
  readonly #runs = new Map<string, AgentRunRecord>()
  /** 等待执行的运行 id（FIFO，跨账号混排，按账号取） */
  readonly #queue: string[] = []
  /** 已获得并发槽但尚未开始执行（setImmediate 前）的运行 id，防止同账号并发抢占 */
  readonly #starting = new Set<string>()
  #disposing = false

  constructor(deps: AgentExecutorDeps) {
    this.#gateway = deps.gateway
    this.#registry = deps.registry
    this.#policy = deps.policy
  }

  list() {
    return { agents: this.#registry.descriptors() }
  }

  run(params: { presetId: string; input: AgentRunInput }, client: string, policy?: AgentRunPolicy): AgentRunSnapshot {
    if (this.#disposing) throw new AgentError('execution_failed', '桌面正在退出')
    const preset = this.#registry.get(params.presetId)
    const userId = this.#gateway.currentUser()
    if (!userId) throw new AgentError('forbidden', '未登录，无法运行智能体')
    validateInput(params.input)
    this.#policy.assertCanRun(userId, preset)
    // 2026-12-02：同账号改为排队执行——有在途时就排队，队列满才拒绝
    const waiting = this.#queuedCount(userId)
    if (waiting >= AGENT_QUEUE_LIMIT) {
      throw new AgentError('run_limit', `队列已满（最多 ${AGENT_QUEUE_LIMIT} 个等待运行）`)
    }

    const record: AgentRunRecord = {
      snapshot: {
        agentRunId: randomUUID(),
        presetId: preset.descriptor.presetId,
        status: 'queued',
        steps: [],
      },
      userId,
      client,
      input: params.input, ...(policy?.policyOverride ? { policy } : {}), // 1097 L2-②：缺省不落字段，队列里的运行按记录态携带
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
    if (this.#hasOccupied(userId)) {
      this.#queue.push(record.snapshot.agentRunId)
      record.snapshot.queuePosition = this.#queuedCount(userId)
      void this.#gateway.persistRun({ snapshot: record.snapshot, userId, input: record.input }).catch(() => undefined)
      return snapshotOf(record)
    }
    this.#starting.add(record.snapshot.agentRunId)
    setImmediate(() => {
      void this.#execute(record, preset)
    })
    return snapshotOf(record)
  }

  getRun(agentRunId: string): AgentRunSnapshot {
    const record = this.#owned(agentRunId)
    return this.#snapshotWithQueue(record)
  }

  async cancelRun(agentRunId: string): Promise<AgentRunSnapshot> {
    const record = this.#owned(agentRunId)
    if (!isLive(record.snapshot.status)) return this.#snapshotWithQueue(record)
    this.#cancelRecord(record, 'agents.run.cancel')
    return this.#snapshotWithQueue(record)
  }

  /**
   * 1093 I-06：自主循环没有宿主侧确认门——审批在工具管道（`tool/approval` 事件）内完成。
   * 保留公开方法只为 IPC 形状稳定：任何调用按参数非法拒绝，不进入运行。
   */
  async confirmGate(agentRunId: string, decision: GateDecision): Promise<AgentRunSnapshot> {
    this.#owned(agentRunId)
    void decision
    throw new AgentError('invalid_arguments', '自主循环运行没有等待中的确认步骤')
  }

  /**
   * 1093 I-06：自主循环按轮次推进，没有可按下标复用的静态步骤快照，因此不支持续跑。
   * 保留公开方法只为 IPC 形状稳定，调用一律按参数非法拒绝。
   */
  async resumeRun(agentRunId: string): Promise<AgentRunSnapshot> {
    if (this.#disposing) throw new AgentError('execution_failed', '桌面正在退出')
    this.#owned(agentRunId)
    throw new AgentError('invalid_arguments', '自主循环运行不支持按静态步骤续跑')
  }

  /** 账号切换 / 登出：取消该用户全部在途运行 */
  cancelOwner(userId: string): void {
    for (const record of this.#runs.values()) {
      if (record.userId !== userId || !isLive(record.snapshot.status)) continue
      this.#cancelRecord(record, 'account.change')
    }
  }

  async dispose(): Promise<void> {
    this.#disposing = true
    for (const record of this.#runs.values()) {
      if (isLive(record.snapshot.status)) this.#cancelRecord(record, 'app.quit')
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

  /** 该账号是否已有占用并发槽的运行（running / awaiting-confirmation） */
  #hasOccupied(userId: string): boolean {
    for (const record of this.#runs.values()) {
      if (record.userId !== userId) continue
      if (this.#starting.has(record.snapshot.agentRunId)) return true
      if (record.snapshot.status === 'running' || record.snapshot.status === 'awaiting-confirmation') return true
    }
    return false
  }

  /** 该账号排队中的运行数（按队列顺序数） */
  #queuedCount(userId: string): number {
    let count = 0
    for (const id of this.#queue) {
      const record = this.#runs.get(id)
      if (record && record.userId === userId && record.snapshot.status === 'queued') count += 1
    }
    return count
  }

  #dequeue(agentRunId: string): void {
    const index = this.#queue.indexOf(agentRunId)
    if (index >= 0) this.#queue.splice(index, 1)
  }

  /** 快照带上排队位次（仅 queued 运行有意义） */
  #snapshotWithQueue(record: AgentRunRecord): AgentRunSnapshot {
    const snapshot = snapshotOf(record)
    if (snapshot.status !== 'queued') {
      delete snapshot.queuePosition
      return snapshot
    }
    let position = 0
    for (const id of this.#queue) {
      const queued = this.#runs.get(id)
      if (!queued || queued.userId !== record.userId) continue
      if (queued.snapshot.status !== 'queued') continue
      position += 1
      if (id === record.snapshot.agentRunId) break
    }
    if (position > 0) snapshot.queuePosition = position
    return snapshot
  }

  /** 并发槽空出后拉起该账号的下一个排队运行 */
  #pump(userId: string): void {
    if (this.#disposing || this.#hasOccupied(userId)) return
    const index = this.#queue.findIndex((id) => {
      const record = this.#runs.get(id)
      return Boolean(record && record.userId === userId && record.snapshot.status === 'queued')
    })
    if (index < 0) return
    const [agentRunId] = this.#queue.splice(index, 1)
    const record = this.#runs.get(agentRunId!)
    if (!record) return
    delete record.snapshot.queuePosition
    this.#starting.add(agentRunId!)
    let preset: AgentPreset
    try {
      preset = this.#registry.get(record.snapshot.presetId)
    } catch {
      // 预设插件在排队期间被卸载：直接失败，不阻塞队列
      record.snapshot.status = 'failed'
      record.snapshot.error = { code: 'plugin_unavailable', message: '智能体已卸载，排队运行无法执行' }
      void this.#persistSnapshot(record)
      this.#pump(userId)
      return
    }
    void this.#execute(record, preset)
  }

  #cancelRecord(record: AgentRunRecord, action: string): void {
    record.snapshot.status = 'cancelled'
    this.#starting.delete(record.snapshot.agentRunId)
    this.#dequeue(record.snapshot.agentRunId)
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

  /**
   * 执行循环：1093 I-06 起只走运行期自主循环；预设只提供描述符能力面与历史任务说明，
   * 不再按静态步骤索引推进，也不存在档位取计划。
   */
  async #execute(record: AgentRunRecord, preset: AgentPreset): Promise<void> {
    this.#starting.delete(record.snapshot.agentRunId)
    record.snapshot.status = 'running'
    await this.#persistSnapshot(record)

    try {
      await runAgentLoop({
        gateway: this.#gateway,
        preset,
        input: record.input, policy: record.policy,
        agentRunId: record.snapshot.agentRunId,
        signal: record.controller.signal,
        emitStep: (step) => {
          const index = record.snapshot.steps.findIndex((item) => item.stepId === step.stepId)
          if (index >= 0) record.snapshot.steps[index] = { ...step }
          else record.snapshot.steps.push({ ...step })
          this.#emitStep(record, step)
        },
        persistStep: (step) => this.#persistStep(record, step),
      })

      if (record.controller.signal.aborted) {
        record.snapshot.status = 'cancelled'
      } else {
        record.snapshot.status = 'succeeded'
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
        // 失败也保留已完成步骤的结构化产出，运行弹窗仍要用
        record.snapshot.outputs = buildOutputs(record)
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
    // 本运行让出并发槽：同账号的排队运行在这里接管
    this.#pump(record.userId)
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

/**
 * 在途状态（含等待人工确认）：取消、账号切换、退出与并发检查都按此口径，
 * 否则暂停在确认门的运行既取消不掉，又能被同一账号再起一个。
 */
export function isLive(status: string): boolean {
  return isActive(status) || status === 'awaiting-confirmation'
}

function snapshotOf(record: AgentRunRecord): AgentRunSnapshot {
  return {
    ...record.snapshot,
    steps: record.snapshot.steps.map((step) => ({ ...step })),
  }
}

/**
 * 1094 路线 (b)：形态校验读 `run-modes.ts` 的全局声明表（由 `AGENT_RUN_MODES` 元组派生），本函数不再有逐形态
 * if 链（原第三处字面量副本随本批退场）；历史别名 `extract` 与 `analyze` 同载荷、同约束，由表里两行分别声明。
 * 1095 A1（方案 ②，用户 2026-12-08 授权）：**按预设的形态白名单 `descriptor.inputModes` 一并退场**，这张表成为
 * 唯一事实源，任何已注册预设都接受表内形态；代价（「某个智能体只吃创作指令」自此无处表达）与行为变更原登记在
 * 2026-12-08 的会话态纠偏变更说明，该批文档已清理出仓（`git log --oneline --stat -- docs/` 回溯）。不经 IPC 白名单的包 API 直调仍在此 fail closed。
 */
function validateInput(input: AgentRunInput): void {
  const spec = agentRunModeSpecOf(input.mode)
  if (!spec) {
    // 1095 A1（方案 ②）：拒绝来自声明表，不是某个智能体的偏好，措辞不得指责预设
    throw new AgentError('invalid_arguments', `该输入形态未被声明表认领: ${String(input.mode)}`)
  }
  if (spec.requiresPayload && !String(input[spec.payloadField] ?? '').trim()) {
    // 1084：分析形态已不限于小说章节（电商智能体分析商品资料），措辞保持形态中立
    throw new AgentError('invalid_arguments', spec.emptyPayloadError ?? '输入内容不能为空')
  }
}

export type GateDecision = 'approve' | 'reject'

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
  return template.replace(PLACEHOLDER_PATTERN, (_all, token: string) => {
    const { path, fallback } = splitPlaceholder(token)
    const value = resolvePath(context, path)
    // 空串与 null 同属「无值」（P-1 的空提取即此形），有兜底文案时落兜底
    if (value == null || value === '') return fallback ?? ''
    if (typeof value === 'string') return value
    return JSON.stringify(value, null, 2)
  })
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
    // 2026-12-02：五个内置预设统一走 info 约定，回退分支仅用于自定义/历史预设。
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
