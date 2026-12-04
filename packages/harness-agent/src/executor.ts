import { randomUUID } from 'node:crypto'
import {
  builtinSkillSpecOf,
  resolveLlmSlot,
  skillIdOfTool,
  type ModelSlot,
  type ProductModeId,
} from '@soforge/harness-domain'
import type {
  AgentRunInput,
  AgentRunSnapshot,
  AgentStepSnapshot,
} from '@soforge/harness-protocol'
import { AgentRegistry } from './registry.ts'
import {
  AgentError,
  isMinimalForm,
  isRuntimeRef,
  planOf,
  resolveRunTier,
  runtimeRefPath,
  type AgentGateway,
  type AgentPlanStep,
  type AgentPolicy,
  type AgentPreset,
  type AgentRunRecord,
  type AgentSkillStep,
} from './preset.ts'

/** 每个账号可排队的运行上限（不含正在执行的那个） */
export const AGENT_QUEUE_LIMIT = 3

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
  /** 运行 id → 确认门 resolver（等待中的 gate 步骤） */
  readonly #gates = new Map<string, (decision: GateDecision) => void>()
  /** 等待执行的运行 id（FIFO，跨账号混排，按账号取） */
  readonly #queue: string[] = []
  /** 排队中的续跑点：出队时交给 #execute */
  readonly #resumePoints = new Map<string, ResumePoint>()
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

  run(params: { presetId: string; input: AgentRunInput }, client: string): AgentRunSnapshot {
    if (this.#disposing) throw new AgentError('execution_failed', '桌面正在退出')
    const preset = this.#registry.get(params.presetId)
    const userId = this.#gateway.currentUser()
    if (!userId) throw new AgentError('forbidden', '未登录，无法运行智能体')
    validateInput(preset, params.input)
    this.#policy.assertCanRun(userId, preset)
    // 1090 I-06：本次运行的档位、计划与模型槽位在这里定稿（I-03 的常量档退场）。
    // 定稿随记录走：#execute 只读 record.plan，续跑与出队复用同一套序列，
    // 不会退回描述符的长任务档步骤表。
    const { tier, plan, slot } = resolveRunPlan(preset, params.input)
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
        steps: plan.map((step: AgentPlanStep) => ({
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
      tier,
      plan,
      slot,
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
   * 确认门裁决：approve 继续执行，reject 终止运行（等价取消，终态 cancelled）。
   * 只有等待中的 gate 步骤可裁决，其余状态按参数非法处理。
   */
  async confirmGate(agentRunId: string, decision: GateDecision): Promise<AgentRunSnapshot> {
    const record = this.#owned(agentRunId)
    const resolve = this.#gates.get(agentRunId)
    if (record.snapshot.status !== 'awaiting-confirmation' || !resolve) {
      throw new AgentError('invalid_arguments', '当前运行没有等待中的确认步骤')
    }
    this.#gates.delete(agentRunId)
    this.#gateway.audit({
      client: record.client,
      action: `agents.run.confirm.${decision}`,
      agentId: record.snapshot.presetId,
      agentRunId,
    })
    resolve(decision)
    return snapshotOf(record)
  }

  /**
   * 从失败/中断处续跑：已成功步骤的输出直接复用，从第一个未成功步骤重跑。
   * 仅 failed / interrupted 可续跑；其余在途运行存在时按 run_limit 拒绝。
   */
  async resumeRun(agentRunId: string): Promise<AgentRunSnapshot> {
    if (this.#disposing) throw new AgentError('execution_failed', '桌面正在退出')
    const record = this.#owned(agentRunId)
    const status = record.snapshot.status
    if (status !== 'failed' && status !== 'interrupted') {
      throw new AgentError('invalid_arguments', '只有失败或中断的运行可以续跑')
    }
    if (this.#queuedCount(record.userId) >= AGENT_QUEUE_LIMIT) {
      throw new AgentError('run_limit', `队列已满（最多 ${AGENT_QUEUE_LIMIT} 个等待运行）`)
    }
    const preset = this.#registry.get(record.snapshot.presetId)
    // 1090 I-06：续跑按**本次运行的档位**重取计划（不是描述符的长任务档）。取数与首轮共用
    // `resolveRunPlan`，因此同档；计划内容若已随预设更新而变，步骤序列必须仍与落库快照对得上，
    // 否则按索引配位会跑成另一套控制流——按失败处理。
    const next = resolveRunPlan(preset, record.input)
    if (!samePlan(next.plan, record.snapshot.steps)) {
      throw new AgentError('invalid_arguments', `${next.tier} 档计划与该运行的步骤快照不一致，无法续跑`)
    }
    record.tier = next.tier
    record.plan = next.plan
    record.slot = next.slot
    const startIndex = firstUnfinishedIndex(record.snapshot.steps)
    if (startIndex < 0) throw new AgentError('invalid_arguments', '该运行没有待续跑的步骤')

    const outputs = collectStepOutputs(record.snapshot.steps)
    for (let index = startIndex; index < record.snapshot.steps.length; index += 1) {
      const step = record.snapshot.steps[index]!
      step.status = 'queued'
      delete step.error
      delete step.output
      delete step.startedAt
      delete step.endedAt
      delete step.durationMs
    }
    record.snapshot.status = 'queued'
    delete record.snapshot.error
    record.snapshot.outputs = outputs
    record.controller = new AbortController()
    this.#gateway.audit({
      client: record.client,
      action: 'agents.run.resume',
      agentId: record.snapshot.presetId,
      agentRunId,
    })
    const resume: ResumePoint = { startIndex, outputs }
    if (this.#hasOccupied(record.userId)) {
      record.snapshot.queuePosition = this.#queuedCount(record.userId) + 1
      this.#resumePoints.set(agentRunId, resume)
      this.#queue.push(agentRunId)
      await this.#persistSnapshot(record)
      return snapshotOf(record)
    }
    void this.#execute(record, preset, resume)
    return this.#snapshotWithQueue(record)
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
    this.#resumePoints.delete(agentRunId)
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
    const resume = this.#resumePoints.get(agentRunId!)
    this.#resumePoints.delete(agentRunId!)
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
    void this.#execute(record, preset, resume)
  }

  #cancelRecord(record: AgentRunRecord, action: string): void {
    record.snapshot.status = 'cancelled'
    this.#starting.delete(record.snapshot.agentRunId)
    this.#dequeue(record.snapshot.agentRunId)
    record.controller.abort()
    for (const step of record.snapshot.steps) {
      if (isActive(step.status)) step.status = 'cancelled'
    }
    // 等待中的确认门必须解开，否则执行循环会一直挂在 gate 上
    this.#resolveGate(record.snapshot.agentRunId, 'reject')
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
   * 执行循环。步骤序列取 `record.plan`（本次运行定稿的档位计划，I-06），
   * `preset` 只提供描述符上的技能作用域与工具白名单——不再读 `preset.steps`（那是长任务档的展示计划）。
   */
  async #execute(record: AgentRunRecord, preset: AgentPreset, resume?: ResumePoint): Promise<void> {
    this.#starting.delete(record.snapshot.agentRunId)
    record.snapshot.status = 'running'
    await this.#persistSnapshot(record)
    const outputs: Record<string, Record<string, unknown>> = { ...(resume?.outputs ?? {}) }
    const startIndex = resume?.startIndex ?? 0
    let optionalFailed = false

    try {
      for (let index = startIndex; index < record.plan.length; index += 1) {
        const step = record.plan[index]!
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
          stampStep(snapshotStep)
          this.#emitStep(record, snapshotStep)
          await this.#persistStep(record, snapshotStep)
          continue
        }

        // 人工确认门：暂停在 awaiting-confirmation，用户确认/拒绝后才继续
        if (step.kind === 'gate') {
          // 1084：确认文案可取自上游步骤（如识别出的平台/类目摘要），解析为空回退静态文案
          const dynamicConfirm = step.confirmTextFrom
            ? stringValue(resolvePath(context, step.confirmTextFrom)).trim()
            : ''
          const confirmText = dynamicConfirm || step.confirmText
          snapshotStep.status = 'running'
          snapshotStep.attempt += 1
          snapshotStep.startedAt = new Date().toISOString()
          // 等待期间就要把确认文案带给界面，因此暂停前先写入 output
          snapshotStep.output = confirmText ? { confirmText } : {}
          this.#emitStep(record, snapshotStep)
          record.snapshot.status = 'awaiting-confirmation'
          await this.#persistSnapshot(record)
          const decision = await this.#waitForGate(record)
          record.snapshot.status = 'running'
          if (decision === 'reject') {
            snapshotStep.status = 'cancelled'
            stampStep(snapshotStep)
            this.#emitStep(record, snapshotStep)
            await this.#persistStep(record, snapshotStep)
            this.#cancelRecord(record, 'agents.run.confirm.reject')
            throwIfAborted(record)
            throw new AgentError('confirmation_denied', '用户终止了运行')
          }
          snapshotStep.status = 'succeeded'
          snapshotStep.output = { decision: 'approved', ...(confirmText ? { confirmText } : {}) }
          stampStep(snapshotStep)
          this.#emitStep(record, snapshotStep)
          await this.#persistStep(record, snapshotStep)
          continue
        }

        snapshotStep.status = 'running'
        snapshotStep.startedAt = new Date().toISOString()
        this.#emitStep(record, snapshotStep)
        try {
          const output = await this.#runStepWithRetry(record, step, context, preset, snapshotStep)
          if (record.controller.signal.aborted) {
            throw new AgentError('execution_failed', '运行已取消')
          }
          snapshotStep.status = 'succeeded'
          snapshotStep.output = output
          stampStep(snapshotStep)
          outputs[step.key] = output
        } catch (error) {
          snapshotStep.status = record.controller.signal.aborted ? 'cancelled' : 'failed'
          if (!record.controller.signal.aborted) {
            snapshotStep.error = {
              code: error instanceof AgentError ? error.code : 'execution_failed',
              message: (error instanceof Error ? error.message : '步骤执行失败').slice(0, 500),
            }
          }
          stampStep(snapshotStep)
          this.#emitStep(record, snapshotStep)
          await this.#persistStep(record, snapshotStep)
          if (record.controller.signal.aborted) continue
          if (!('optional' in step && step.optional)) throw error
          optionalFailed = true
          continue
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
        // 失败也保留已完成步骤的结构化产出，运行弹窗/续跑都要用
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

  /** 步骤执行策略：单步超时 + 可重试错误按 retries/backoffMs 退避重试。 */
  async #runStepWithRetry(
    record: AgentRunRecord,
    step: AgentPlanStep,
    context: StepRuntimeContext,
    preset: AgentPreset,
    snapshotStep: AgentStepSnapshot,
  ): Promise<Record<string, unknown>> {
    const retries = 'retries' in step && typeof step.retries === 'number' ? Math.max(0, step.retries) : 0
    const backoffMs = 'backoffMs' in step && typeof step.backoffMs === 'number' ? Math.max(0, step.backoffMs) : 800
    const timeoutMs = 'timeoutMs' in step && typeof step.timeoutMs === 'number' ? step.timeoutMs : 0
    for (let attempt = 0; ; attempt += 1) {
      snapshotStep.attempt += 1
      try {
        return await runWithTimeout(record, timeoutMs, (signal) => this.#runStep(record, step, context, preset, signal))
      } catch (error) {
        throwIfAborted(record)
        if (attempt >= retries || !isRetryable(error)) throw error
        snapshotStep.output = { retryAfter: attempt + 1, reason: error instanceof Error ? error.message : '步骤失败' }
        this.#emitStep(record, snapshotStep)
        await waitBeforeRetry(record, backoffMs * (attempt + 1))
        throwIfAborted(record)
      }
    }
  }

  /** 等待人工确认；取消/退出时由 #resolveGate 解开并返回 reject。 */
  async #waitForGate(record: AgentRunRecord): Promise<GateDecision> {
    const agentRunId = record.snapshot.agentRunId
    if (record.controller.signal.aborted) return 'reject'
    return await new Promise<GateDecision>((resolve) => {
      this.#gates.set(agentRunId, resolve)
    }).finally(() => {
      this.#gates.delete(agentRunId)
    })
  }

  #resolveGate(agentRunId: string, decision: GateDecision): void {
    const resolve = this.#gates.get(agentRunId)
    if (!resolve) return
    this.#gates.delete(agentRunId)
    resolve(decision)
  }

  async #runStep(
    record: AgentRunRecord,
    step: AgentPlanStep,
    context: StepRuntimeContext,
    preset: AgentPreset,
    signal: AbortSignal,
  ): Promise<Record<string, unknown>> {
    if (step.kind === 'persist') {
      return { archivedAt: new Date().toISOString() }
    }
    if (step.kind === 'gate') {
      // gate 的执行在 #execute 里完成（需要暂停/恢复），这里只兜底返回
      return { decision: 'approved' }
    }
    if (step.kind === 'llm') {
      const messages: { role: 'system' | 'user'; content: string }[] = []
      if (step.system) messages.push({ role: 'system', content: renderTemplate(step.system, context) })
      messages.push({ role: 'user', content: renderTemplate(step.instruction, context) })
      // 1090 I-06：把本次运行定稿的模型槽位引用带给宿主（宿主再解析成 llm.complete 的 model）
      const text = await this.#gateway.completeText(messages, signal, { slot: record.slot })
      if (step.expect === 'json') {
        const parsed = parseJsonOutput(text)
        // JSON 输出展平到步骤输出根：预设路径可直接 steps.<key>.<field> 引用
        return { text, parsed, ...parsed }
      }
      return { text }
    }
    // skill 步骤：经既有技能运行链（逐次确认 + 审计 + 账号归属）
    // 1090 I-06（N-08）：极简短计划的技能位是运行期占位 `{{input.toolId}}`——先把工具身份解析回
    // 技能，再进既有的作用域/白名单强制点。越界工具不另立第二条校验入口（doc ③），
    // 仍由下面的 `toolWhitelist` 执行点拒掉；解析不出技能（未选/未登记）就地失败。
    const usesToolRef = isRuntimeRef(step.skillId)
    const toolId = usesToolRef ? stringValue(resolvePath(context, runtimeRefPath(step.skillId))) : ''
    const skillId = usesToolRef ? skillIdOfTool(toolId) ?? '' : step.skillId
    if (usesToolRef && !skillId) {
      throw new AgentError('invalid_arguments', `出图工具没有对应的可调用技能：${toolId || '（未选择）'}`)
    }
    // 1087 I-02：`agentCallable` 的保证点在步骤边界——内置技能声明为不可被智能体调用时
    // （如 archive 只属于工作台直连链路），即使预设误写也在这里失败，不依赖各骨架自觉。
    const spec = builtinSkillSpecOf(skillId)
    if (spec && !spec.agentCallable) {
      throw new AgentError('invalid_arguments', `技能不可被智能体调用：${skillId}`)
    }
    // 1078：执行器在步骤边界强制校验技能 ∈ 预设 skillScope（1079 移除角色档案技能后，
    // 智能体技能作用域收敛为文生图/参考图编辑）；步骤顺序与数量仍由计划固定。
    // 运行期占位不进静态作用域（I-03 的 `skillScopeOf` 已把它过滤掉），它的约束是工具白名单。
    if (!usesToolRef && preset.descriptor.skillScope && !preset.descriptor.skillScope.includes(skillId)) {
      throw new AgentError('invalid_arguments', `技能不在智能体作用域内：${skillId}`)
    }
    // 2026-12-02：技能经描述符的 skillBindings 绑定到能力工具；声明了白名单就必须命中，
    // 否则按失败处理（空数组 = 显式禁止任何工具，不再「缺省放行」）。
    const declaredTools = preset.descriptor.toolWhitelist
    if (usesToolRef && !declaredTools) {
      throw new AgentError('invalid_arguments', '运行期出图工具需要预设声明能力工具白名单')
    }
    if (declaredTools) {
      if (usesToolRef) {
        if (!declaredTools.includes(toolId)) {
          throw new AgentError('invalid_arguments', `能力工具不在智能体白名单内：${toolId}`)
        }
      } else {
        const binding = preset.descriptor.skillBindings?.find((item) => item.skillId === skillId)
        if (!binding) throw new AgentError('invalid_arguments', `技能未声明能力绑定：${skillId}`)
        if (!declaredTools.includes(binding.toolId)) {
          throw new AgentError('invalid_arguments', `能力工具不在智能体白名单内：${binding.toolId}`)
        }
      }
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
    const ratio = resolveStepRatio(step, context)
    const invocation = await this.#gateway.invokeSkill(
      {
        skillId,
        prompt,
        ...(negative ? { negativePrompt: negative } : {}),
        count: step.count ?? 1,
        ...(ratio ? { ratio } : {}),
        ...(reference ? { reference } : {}),
      },
      signal,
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

function validateInput(preset: AgentPreset, input: AgentRunInput): void {
  const modes = preset.descriptor.inputModes ?? ['create']
  if (!modes.includes(input.mode)) {
    throw new AgentError('invalid_arguments', `智能体不支持该输入形态: ${input.mode}`)
  }
  if (input.mode === 'analyze' && !String(input.chapterText ?? '').trim()) {
    // 1084：分析形态已不限于小说章节（电商智能体分析商品资料），措辞保持形态中立
    // 1089：历史别名 extract 已在宿主 `agents:run` 边界归一，执行器只认新值
    throw new AgentError('invalid_arguments', '分析模式需要提供待分析的文本内容')
  }
  // 1090 I-06（Q-12=A + N-08）：极简档一次点击出一张图，出图工具是那次点击的内容——必填。
  // 取值域（预设的 toolWhitelist）仍由技能步骤的白名单执行点把关，这里不重复建第二条校验。
  if (isMinimalForm(input) && !String(input.toolId ?? '').trim()) {
    throw new AgentError('invalid_arguments', '极简模式需要选择出图工具')
  }
}

/**
 * 1090 I-06：按运行上下文定档 → 取该档计划 → 解析该档模型槽位（首轮与续跑共用这一处）。
 *
 * 计划取不到一律 fail closed：档位键不在计划表、该档没给本智能体挂步骤——宁可不跑，
 * 也不退回另一套步骤序列（D-06 / 方案评估 §5.5）。
 * 槽位取不到则**不覆盖**宿主生效链（`undefined`）：那是该预设不在本档 `agentIds` 里
 * （插件自带的智能体），维持 I-06 之前的行为；执行面绝不改用别档的槽位。
 */
function resolveRunPlan(preset: AgentPreset, input: AgentRunInput): {
  tier: ProductModeId
  plan: readonly AgentPlanStep[]
  slot: ModelSlot | undefined
} {
  const tier = resolveRunTier(input)
  const plan = planOf(preset, tier)
  return { tier, plan, slot: resolveLlmSlot(tier, preset.descriptor.presetId) ?? undefined }
}

/** 计划与已落库的步骤快照是否同序同长（键比对；续跑按索引复用快照，形状不一致会跑错控制流）。 */
function samePlan(plan: readonly AgentPlanStep[], steps: readonly AgentStepSnapshot[]): boolean {
  if (plan.length !== steps.length) return false
  return plan.every((step, index) => step.key === steps[index]!.key)
}

function throwIfAborted(record: AgentRunRecord): void {
  if (record.controller.signal.aborted) {
    throw new AgentError('execution_failed', '运行已取消')
  }
}

export type GateDecision = 'approve' | 'reject'

interface ResumePoint {
  startIndex: number
  outputs: Record<string, Record<string, unknown>>
}

/** 步骤终态时间戳：startedAt 由开始执行时写入，终态补 endedAt/durationMs。 */
function stampStep(step: AgentStepSnapshot): void {
  const endedAt = new Date()
  step.endedAt = endedAt.toISOString()
  const started = step.startedAt ? Date.parse(step.startedAt) : NaN
  step.durationMs = Number.isFinite(started) ? Math.max(0, endedAt.getTime() - started) : 0
}

/** 可重试错误：模型/引擎不可用、执行失败（含超时、JSON 解析失败）与配额/限流类。 */
const RETRYABLE_CODES = new Set(['execution_failed', 'service_unavailable', 'provider_offline', 'engine_offline', 'run_limit', 'quota_exceeded', 'plugin_unavailable'])

function isRetryable(error: unknown): boolean {
  if (!(error instanceof AgentError)) return false
  if (error.code === 'confirmation_denied' || error.code === 'forbidden' || error.code === 'access_denied') return false
  if (error.code === 'invalid_arguments') return false
  return RETRYABLE_CODES.has(error.code)
}

async function waitBeforeRetry(record: AgentRunRecord, ms: number): Promise<void> {
  if (ms <= 0) return
  await new Promise<void>((resolve) => {
    const timer = setTimeout(finish, ms)
    function finish() {
      clearTimeout(timer)
      record.controller.signal.removeEventListener('abort', finish)
      resolve()
    }
    record.controller.signal.addEventListener('abort', finish, { once: true })
    if (record.controller.signal.aborted) finish()
  })
}

/**
 * 单步超时：超时后中止该步的 signal 并按可重试失败抛出。
 * 超时链条与运行取消分离——取消立即生效，超时只影响当前步骤。
 */
function runWithTimeout<T>(
  record: AgentRunRecord,
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (!timeoutMs || timeoutMs <= 0) return run(record.controller.signal)
  const controller = new AbortController()
  const onAbort = () => controller.abort()
  record.controller.signal.addEventListener('abort', onAbort, { once: true })
  if (record.controller.signal.aborted) controller.abort()

  const task = run(controller.signal)
  // 超时后失去竞争的任务可能稍后拒绝，挂一个空 catch 避免未处理拒绝
  task.catch(() => undefined)

  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new AgentError('execution_failed', `步骤超时（${timeoutMs}ms）`))
    }, timeoutMs)
  })
  return Promise.race([task, timeout]).finally(() => {
    if (timer) clearTimeout(timer)
    record.controller.signal.removeEventListener('abort', onAbort)
  })
}

/** 续跑起点：第一个未成功的步骤下标（skipped 视为已完成）。 */
function firstUnfinishedIndex(steps: readonly AgentStepSnapshot[]): number {
  return steps.findIndex((step) => step.status !== 'succeeded' && step.status !== 'skipped')
}

/** 续跑时复用已完成步骤的输出（成功与跳过步骤都算已落地）。 */
function collectStepOutputs(
  steps: readonly AgentStepSnapshot[],
): Record<string, Record<string, unknown>> {
  const outputs: Record<string, Record<string, unknown>> = {}
  for (const step of steps) {
    if (step.status !== 'succeeded' || !step.output) continue
    outputs[step.key] = step.output as Record<string, unknown>
  }
  return outputs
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

/**
 * 1084：技能步骤比例解析。`ratioFrom` 命中的值只有在预设声明的 `ratioOptions` 内
 * 才会采用（未声明白名单时按 `宽:高` 形态校验），否则回退静态 `ratio`。
 * LLM 输出的比例不可信，兜底保证步骤不会因非法比例整步失败。
 */
function resolveStepRatio(
  step: AgentSkillStep,
  context: { input: Readonly<Record<string, unknown>>; stepOutputs: Readonly<Record<string, unknown>> },
): string | undefined {
  if (!step.ratioFrom) return step.ratio
  const raw = stringValue(resolvePath(context, step.ratioFrom)).trim()
  if (!raw) return step.ratio
  if (step.ratioOptions && step.ratioOptions.length > 0) {
    return step.ratioOptions.includes(raw) ? raw : step.ratio
  }
  return /^\d{1,2}:\d{1,2}$/.test(raw) ? raw : step.ratio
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
