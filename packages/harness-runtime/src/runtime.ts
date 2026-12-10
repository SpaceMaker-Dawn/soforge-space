import { randomUUID } from 'node:crypto'
import {
  HarnessToolError,
  type HarnessAuditEntry,
  type HarnessErrorCode,
  type HarnessInvokeArguments,
  type HarnessRunSnapshot,
} from './contracts.ts'
import type {
  ComfyEvent,
  ComfyImageRef,
  ComfyProbeResult,
  ComfyQueueResult,
  ComfyStopResult,
} from './contracts.ts'
import type { PreparedWorkflow } from '@soforge/harness-workflow'
import { MAX_CONCURRENT_RUNS, MAX_OUTPUT_COUNT, prepareWorkflow } from '@soforge/harness-workflow'
import type { HarnessInvocationPlan, HarnessSkillCatalog } from './skills.ts'
import {
  imageTool,
  isSkillLoadInput,
  SKILL_LOAD_TOOL,
  TOOL_ERROR_CODES,
  type ToolPolicy,
} from '@soforge/harness-tool'
import {
  SkillFsError,
  type LoadedSkillPackage,
  type SkillPackageProvider,
} from '@soforge/harness-skill'
import {
  ToolExecutionPipeline,
  type ToolApprovalOutcome,
  type ToolConsentPort,
  type ToolEventSink,
  type ToolExecution,
} from './tool-pipeline.ts'

const HISTORY_INTERVAL_MS = 900
const HISTORY_TIMEOUT_MS = 15_000
const RUN_TIMEOUT_MS = 30 * 60 * 1000
const APPROVAL_ERROR_CODES = new Set<HarnessErrorCode>([
  'TOOL_APPROVAL_REJECTED',
  'TOOL_APPROVAL_CANCELLED',
  'TOOL_APPROVAL_UNAVAILABLE',
])

export interface HarnessRuntimeContext {
  client: string
  signal: AbortSignal
  /** 事件写入键（I-01 session_events）；缺失时本次调用不落工具事件 */
  sessionId?: string
  /** agent 归因（agents 运行触发时由宿主传入） */
  agentRunId?: string
  /** 调用方策略覆盖（1093 I-05：规划态只读传 `deny`）；仍由同一条工具管道判定 */
  policyOverride?: ToolPolicy
  /** 覆盖拒绝的可读原因（写进错误与审批事件） */
  policyReason?: string
}

/** 审批面展示摘要（不含凭据）；由 `tools/pre-execute` 之后的 approval 段下发 */
export interface HarnessConfirmationDetail {
  prompt: string
  count: number
  ratio: string
  seed: string
  steps: number
  cfg: string
  referenceName?: string
  referenceBytes?: number
}

export interface HarnessConfirmationRequest extends HarnessConfirmationDetail {
  requestId: string
  toolId: string
  client: string
  skillId: string
  skillName: string
  reason: string
  sessionId?: string
  agentRunId?: string
}

export interface HarnessComfyGateway {
  configure(endpoint: string): string
  probe(endpoint: string, timeoutMs?: number): Promise<ComfyProbeResult>
  upload(endpoint: string, filename: string, mimeType: string, bytes: ArrayBuffer): Promise<ComfyImageRef>
  connect(endpoint: string, clientId: string): Promise<void>
  queue(endpoint: string, workflow: unknown, clientId: string): Promise<ComfyQueueResult>
  disconnect(clientId: string): void
  stop(endpoint: string, promptId: string): Promise<ComfyStopResult>
  history(endpoint: string, promptId: string): Promise<unknown>
  readImage(endpoint: string, image: ComfyImageRef): Promise<ArrayBuffer>
  onEvent(listener: (event: ComfyEvent) => void): () => void
}

interface HarnessRuntimeOptions {
  catalog: HarnessSkillCatalog
  comfy: HarnessComfyGateway
  store: { audit(entry: HarnessAuditEntry): void; auditRequired(entry: HarnessAuditEntry): void }
  endpoint(): string
  /** approval 端口（桌面渲染层对话框 / 其他客户端原生确认）；返回审批结果闭集 */
  confirm(request: HarnessConfirmationRequest): Promise<ToolApprovalOutcome>
  /** `tool/call`、审批、`tool/result` 与 `skill/load` 的落账入口；宿主映射到 session_events */
  events?: ToolEventSink
  /** 1093 I-03：磁盘技能包；缺失时 `skill_load` 以环境不可用拒绝 */
  skillPackages?: SkillPackageProvider
}

interface ComfyHistoryEntry {
  outputs?: Record<string, { images?: ComfyImageRef[] }>
  status?: {
    status_str?: string
    completed?: boolean
    messages?: [string, Record<string, unknown>][]
  }
}

interface RunRecord {
  ownerId: string
  client: string
  /** 本次运行分派的能力工具（技能 → 工具，运行态按工具做能力/权限校验后直接编译工作流） */
  toolId: string
  endpoint: string
  clientId: string
  controller: AbortController
  snapshot: HarnessRunSnapshot
  artifacts: ComfyImageRef[]
  /** 工具管道句柄：guard 段已备好工作流，执行段在其上跑 ComfyUI */
  execution: ToolExecution<PreparedWorkflow>
  stopPromise?: Promise<void>
  detachRequest?: () => void
}

export class HarnessRuntime {
  private readonly catalog: HarnessSkillCatalog
  private readonly comfy: HarnessComfyGateway
  private readonly store: { audit(entry: HarnessAuditEntry): void; auditRequired(entry: HarnessAuditEntry): void }
  private readonly endpoint: () => string
  private readonly confirm: (request: HarnessConfirmationRequest) => Promise<ToolApprovalOutcome>
  private readonly events: ToolEventSink | undefined
  private readonly skillPackages: SkillPackageProvider | undefined
  private readonly pipeline = new ToolExecutionPipeline()
  private readonly runs = new Map<string, RunRecord>()
  private readonly queuePromises = new Set<Promise<ComfyQueueResult>>()
  private pendingInvocations = 0
  private disposing = false
  private disposePromise: Promise<void> | null = null

  constructor(options: HarnessRuntimeOptions) {
    this.catalog = options.catalog
    this.comfy = options.comfy
    this.store = options.store
    this.endpoint = options.endpoint
    this.confirm = options.confirm
    this.events = options.events
    this.skillPackages = options.skillPackages
  }

  async listSkills(_context: HarnessRuntimeContext): Promise<ReturnType<HarnessSkillCatalog['listSkills']>> {
    return this.catalog.listSkills()
  }

  /**
   * 1093 I-03：模型自加载技能包。装载动作同样从 `ToolExecutionPipeline` 进入
   * （`skill_load` 的 policy 为 allow；guard 段完成根/包启停、信任与正文体积校验），
   * 成功后再补一条 `skill/load` 会话事件。
   */
  async loadSkill(input: unknown, context: HarnessRuntimeContext): Promise<LoadedSkillPackage> {
    this.assertAccepting()
    this.catalog.currentUser()
    const skillPackages = this.skillPackages
    if (!skillPackages) {
      throw new HarnessToolError('TOOL_ENVIRONMENT_UNAVAILABLE', '当前装配没有技能包目录')
    }
    if (!isSkillLoadInput(input)) {
      throw new HarnessToolError(TOOL_ERROR_CODES.argsInvalid, 'skill_load 需要非空 name')
    }
    const name = input.name.trim()
    let execution: ToolExecution<LoadedSkillPackage>
    try {
      execution = await this.pipeline.begin({
        tool: SKILL_LOAD_TOOL,
        input: { name },
        client: context.client,
        ...(context.sessionId ? { sessionId: context.sessionId } : {}),
        ...(context.agentRunId ? { agentRunId: context.agentRunId } : {}),
        signal: context.signal,
        // 1097 第 18b 轮：档位覆盖同样管到技能包装载（用户口径「最严档也要问技能装载」）。
        // 缺省档 `policy:null` ⇒ 渲染层不注入 ⇒ 这里同样零注入 ⇒ `SKILL_LOAD_TOOL` 的声明值
        // `allow` 照旧生效，装载不问自走（与接线前逐字一致）。
        ...(context.policyOverride ? { policyOverride: context.policyOverride } : {}),
        ...(context.policyReason ? { policyReason: context.policyReason } : {}),
        ...(this.events ? { events: this.events } : {}),
        // 审批端口只在解析结果为 `ask` 时才会被管道调用（`tool-pipeline.ts:90`）⇒ `allow` 支路不进这里。
        // 装载没有提示词/张数那类生成参数，故确认载荷取工具名 + 包名的最小形状（六枚生成参数留空）。
        consent: (request) => withAbort(this.confirm({
          requestId: request.requestId,
          toolId: request.toolId,
          client: request.client,
          skillId: name,
          skillName: name,
          reason: request.reason,
          ...(request.sessionId ? { sessionId: request.sessionId } : {}),
          ...(request.agentRunId ? { agentRunId: request.agentRunId } : {}),
          prompt: '',
          count: 0,
          ratio: '',
          seed: '',
          steps: 0,
          cfg: '',
        }), context.signal),
        prepare: () => {
          try {
            return skillPackages.load(name)
          } catch (error) {
            if (error instanceof SkillFsError) {
              if (error.code === 'SKILL_NOT_FOUND' || error.code === 'SKILL_BODY_TOO_LARGE') {
                throw new HarnessToolError(error.code, error.message)
              }
              throw new HarnessToolError(TOOL_ERROR_CODES.argsInvalid, error.message)
            }
            throw error
          }
        },
      })
    } catch (error) {
      // 被审批段拦下时也要留痕（与 `invoke()` 的 `APPROVAL_ERROR_CODES` 分支同形）：
      // 否则「用户拒了这次装载」在 jsonl 里查无此行，而下面的记账又硬编 `confirmation:'allowed'`。
      // 装载此刻尚未 `prepare`，只有请求里的包名可写 ⇒ `skillId` 取 `name`（`loaded.id` 还不存在）。
      if (error instanceof HarnessToolError && APPROVAL_ERROR_CODES.has(error.code)) {
        this.store.audit({
          time: new Date().toISOString(),
          client: context.client,
          tool: 'skills.load',
          skillId: name,
          confirmation: 'denied',
        })
      }
      throw error
    }
    const loaded = execution.prepared
    try {
      this.store.auditRequired({
        time: new Date().toISOString(),
        client: context.client,
        tool: 'skills.load',
        skillId: loaded.id,
        confirmation: 'allowed',
      })
    } catch {
      execution.settle('failed', 'execution_failed')
      throw new HarnessToolError('execution_failed', '无法写入技能装载审计，已拒绝装载')
    }
    const bytes = Buffer.byteLength(loaded.content, 'utf8')
    return execution.execute(
      async () => loaded,
      undefined,
      (result) => ({ skillId: result.id, source: result.source, hash: result.hash, bytes }),
    ).then((result) => {
      if (this.events) {
        try {
          this.events(
            { kind: 'skill/load', payload: { skillId: result.id, source: result.source, hash: result.hash, bytes } },
            { ...(context.sessionId ? { sessionId: context.sessionId } : {}) },
          )
        } catch {
          // 事件是观测面，写失败不回滚装载
        }
      }
      return result
    })
  }

  async invoke(args: HarnessInvokeArguments, context: HarnessRuntimeContext): Promise<HarnessRunSnapshot> {
    this.assertAccepting()
    this.catalog.currentUser()
    this.assertRunLimit()
    const plan = this.catalog.prepare(args)
    throwIfAborted(context.signal)
    this.pendingInvocations += 1

    try {
      const tool = imageTool(plan.toolId)
      if (!tool) {
        this.store.audit({
          time: new Date().toISOString(),
          client: context.client,
          tool: 'skills.invoke',
          skillId: plan.skill.skillId,
          confirmation: 'denied',
        })
        throw new HarnessToolError('TOOL_UNKNOWN', `未注册的能力工具：${plan.toolId}`)
      }
      const references = plan.references ?? []
      const consent: ToolConsentPort<HarnessConfirmationDetail> = (request) => withAbort(
        this.confirm({
          requestId: request.requestId,
          toolId: request.toolId,
          client: request.client,
          skillId: plan.skill.skillId,
          skillName: plan.skill.name,
          reason: request.reason,
          ...(request.sessionId ? { sessionId: request.sessionId } : {}),
          ...(request.agentRunId ? { agentRunId: request.agentRunId } : {}),
          ...(request.detail ?? {
            prompt: '',
            count: 0,
            ratio: '',
            seed: '',
            steps: 0,
            cfg: '',
          }),
        }),
        context.signal,
      )
      let execution: ToolExecution<PreparedWorkflow>
      try {
        // 管道：tools/pre-execute（策略）→ approval → guard（prepareWorkflow 在此被调用）。
        execution = await this.pipeline.begin({
          tool,
          input: plan.request,
          client: context.client,
          ...(context.sessionId ? { sessionId: context.sessionId } : {}),
          ...(context.agentRunId ? { agentRunId: context.agentRunId } : {}),
          signal: context.signal,
          ...(context.policyOverride ? { policyOverride: context.policyOverride } : {}),
          ...(context.policyReason ? { policyReason: context.policyReason } : {}),
          detail: {
            prompt: plan.request.prompt.length > 240 ? `${plan.request.prompt.slice(0, 240)}…` : plan.request.prompt,
            count: plan.request.count,
            ratio: plan.request.ratio.ratio,
            seed: plan.request.seed || '自动',
            steps: Number(plan.request.steps) || 0,
            cfg: plan.request.cfg,
            ...(references.length
              ? {
                  referenceName: references.map((item) => item.source.name).join('、'),
                  referenceBytes: references.reduce((total, item) => total + item.bytes, 0),
                }
              : {}),
          },
          ...(this.events ? { events: this.events } : {}),
          consent,
          prepare: (request) => prepareWorkflow(request, plan.customSkills),
        })
      } catch (error) {
        if (error instanceof HarnessToolError && APPROVAL_ERROR_CODES.has(error.code)) {
          this.store.audit({
            time: new Date().toISOString(),
            client: context.client,
            tool: 'skills.invoke',
            skillId: plan.skill.skillId,
            confirmation: 'denied',
          })
        }
        throw error
      }
      const confirmation: HarnessAuditEntry = {
        time: new Date().toISOString(),
        client: context.client,
        tool: 'skills.invoke',
        skillId: plan.skill.skillId,
        confirmation: 'allowed',
      }
      try {
        this.store.auditRequired(confirmation)
      } catch {
        execution.settle('failed', 'execution_failed')
        throw new HarnessToolError('execution_failed', '无法写入调用审计，已拒绝执行')
      }
      throwIfAborted(context.signal)
      this.assertAccepting()
      if (this.catalog.currentUser() !== plan.ownerId) {
        execution.settle('cancelled', TOOL_ERROR_CODES.aborted)
        throw new HarnessToolError('forbidden', '账号已切换，请重新调用')
      }

      let endpoint: string
      try {
        endpoint = this.comfy.configure(this.endpoint())
        const probe = await this.comfy.probe(endpoint)
        if (!probe.online) throw new HarnessToolError('engine_offline', 'ComfyUI 引擎当前离线')
      } catch (error) {
        if (error instanceof HarnessToolError) throw error
        throw new HarnessToolError('engine_offline', '无法连接 ComfyUI 引擎')
      }
      throwIfAborted(context.signal)
      this.assertAccepting()
      if (this.catalog.currentUser() !== plan.ownerId) {
        throw new HarnessToolError('forbidden', '账号已切换，请重新调用')
      }
      this.assertRunLimit(1)

      const runId = randomUUID()
      const record: RunRecord = {
        ownerId: plan.ownerId,
        client: context.client,
        toolId: plan.toolId,
        endpoint,
        clientId: `harness-${runId}`,
        controller: new AbortController(),
        snapshot: {
          runId,
          skillId: plan.skill.skillId,
          status: 'queued',
          progress: 0,
          step: 0,
          steps: Number(plan.request.steps) || 0,
          images: [],
        },
        artifacts: [],
        execution,
      }
      this.runs.set(runId, record)
      const onRequestAbort = () => {
        if (isTerminal(record.snapshot.status)) return
        this.markCancelled(record, `${context.client}-request-cancel`, 'request.cancel')
        void this.stopRecord(record)
      }
      if (context.signal.aborted) onRequestAbort()
      else {
        context.signal.addEventListener('abort', onRequestAbort, { once: true })
        record.detachRequest = () => context.signal.removeEventListener('abort', onRequestAbort)
      }
      setImmediate(() => {
        void this.execute(record, plan)
      })
      return this.snapshot(record)
    } finally {
      this.pendingInvocations -= 1
    }
  }

  async getRun(runId: string, _context: HarnessRuntimeContext): Promise<HarnessRunSnapshot> {
    return this.snapshot(this.ownedRun(runId))
  }

  async cancelRun(runId: string, context: HarnessRuntimeContext): Promise<HarnessRunSnapshot> {
    const record = this.ownedRun(runId)
    if (isTerminal(record.snapshot.status)) return this.snapshot(record)
    this.markCancelled(record, context.client, 'runs.cancel')
    await this.stopRecord(record)
    return this.snapshot(record)
  }

  async getArtifact(runId: string, index: number): Promise<{ bytes: Uint8Array; mimeType: string }> {
    const record = this.ownedRun(runId)
    if (!Number.isInteger(index) || index < 0 || index >= record.artifacts.length) {
      throw new HarnessToolError('run_not_found', '生成图片不存在')
    }
    const image = record.artifacts[index]!
    const bytes = await this.comfy.readImage(record.endpoint, image)
    if (this.catalog.currentUser() !== record.ownerId) {
      throw new HarnessToolError('forbidden', '任务不属于当前账号')
    }
    return { bytes: new Uint8Array(bytes), mimeType: mimeTypeOf(image.filename) }
  }

  cancelOwner(ownerId: string): void {
    this.pipeline.clearSessionGrants()
    for (const record of this.runs.values()) {
      if (record.ownerId !== ownerId || isTerminal(record.snapshot.status)) continue
      this.markCancelled(record, 'desktop-account-change', 'account.change')
      void this.stopRecord(record)
    }
  }

  dispose(): Promise<void> {
    if (this.disposePromise) return this.disposePromise
    this.disposing = true
    this.disposePromise = this.disposeOnce()
    return this.disposePromise
  }

  private async disposeOnce(): Promise<void> {
    for (const record of this.runs.values()) {
      if (isTerminal(record.snapshot.status)) continue
      this.markCancelled(record, 'desktop-shutdown', 'app.quit')
    }
    await Promise.allSettled([...this.queuePromises])
    await Promise.all([...this.runs.values()]
      .filter((record) => record.snapshot.status === 'cancelled')
      .map((record) => this.stopRecord(record)))
  }

  private markCancelled(record: RunRecord, client: string, tool: string): void {
    record.snapshot.status = 'cancelled'
    record.controller.abort()
    this.comfy.disconnect(record.clientId)
    this.store.audit({
      time: new Date().toISOString(),
      client,
      tool,
      skillId: record.snapshot.skillId,
      runId: record.snapshot.runId,
      status: 'cancelled',
    })
  }

  private stopRecord(record: RunRecord): Promise<void> {
    if (record.stopPromise) return record.stopPromise
    if (!record.snapshot.promptId) return Promise.resolve()
    record.stopPromise = (async () => {
      try {
        await this.comfy.stop(record.endpoint, record.snapshot.promptId!)
      } catch (error) {
        if (!record.snapshot.error) {
          record.snapshot.error = {
            code: 'execution_failed',
            message: error instanceof Error ? error.message.slice(0, 500) : '取消任务失败',
          }
          this.auditTerminal(record)
        }
      }
    })()
    return record.stopPromise
  }

  private async execute(record: RunRecord, plan: HarnessInvocationPlan): Promise<void> {
    const execution = record.execution
    if (record.snapshot.status !== 'queued') {
      execution.settle('cancelled', TOOL_ERROR_CODES.aborted)
      record.detachRequest?.()
      return
    }
    record.snapshot.status = 'running'
    record.snapshot.stage = plan.references?.length ? 'upload' : 'generate'
    let unsubscribe = () => {}
    let socketError = ''

    try {
      // tools/execute：ComfyUI 上传→建图→排队→等待→收图；guard 段产出的 prepared 直接使用。
      await execution.execute(async (prepared) => {
        throwIfAborted(record.controller.signal)
        const referenceNames: string[] = []
        for (const [index, reference] of (plan.references ?? []).entries()) {
          const source = reference.source
          const extension = extensionOf(source.name) || extensionOfMime(source.type)
          const filename = `harness-${record.snapshot.runId}-${index + 1}${extension}`
          const bytes = await source.arrayBuffer()
          throwIfAborted(record.controller.signal)
          const uploaded = await this.comfy.upload(record.endpoint, filename, source.type, bytes)
          referenceNames.push(uploaded.subfolder ? `${uploaded.subfolder}/${uploaded.filename}` : uploaded.filename)
        }
        throwIfAborted(record.controller.signal)
        record.snapshot.stage = 'generate'
        record.snapshot.progress = 2
        const workflow = prepared.build(referenceNames, record.snapshot.runId)
        const meta = prepared.meta
        unsubscribe = this.comfy.onEvent((event) => {
          if (event.clientId !== record.clientId) return
          const data = isRecord(event.data) ? event.data : {}
          if (event.type === 'progress') {
            if (record.snapshot.promptId && typeof data.prompt_id === 'string' && data.prompt_id !== record.snapshot.promptId) return
            const node = typeof data.node === 'string' ? data.node : ''
            const range = meta.progressNodes[node]
            if (!range) return
            const value = typeof data.value === 'number' ? data.value : 0
            const max = typeof data.max === 'number' ? data.max : 0
            const overall = max > 0 ? range[0] + (value / max) * (range[1] - range[0]) : range[0]
            record.snapshot.progress = Math.min(99.5, Math.max(0, overall))
            record.snapshot.step = value
            record.snapshot.steps = max || record.snapshot.steps
            const stage = meta.progressLabels[node]
            if (stage) {
              record.snapshot.stage = stage
              const stageIndex = Object.values(meta.progressLabels).indexOf(stage)
              if (stageIndex >= 0) record.snapshot.stageIndex = stageIndex
            }
          } else if (event.type === 'execution_error') {
            if (!record.snapshot.promptId || data.prompt_id === record.snapshot.promptId) {
              socketError = typeof data.exception_message === 'string' ? data.exception_message : 'ComfyUI 执行失败'
            }
          }
        })
        await this.comfy.connect(record.endpoint, record.clientId)
        throwIfAborted(record.controller.signal)
        const queuePromise = this.comfy.queue(record.endpoint, workflow, record.clientId)
        this.queuePromises.add(queuePromise)
        let queued: ComfyQueueResult
        try {
          queued = await queuePromise
        } finally {
          this.queuePromises.delete(queuePromise)
        }
        record.snapshot.promptId = queued.promptId
        if (record.controller.signal.aborted) {
          await this.stopRecord(record)
          throw new HarnessToolError('TOOL_ABORTED', '请求已取消')
        }
        const entry = await this.waitForHistory(record, () => socketError)
        throwIfAborted(record.controller.signal)
        const collected = collectImages(entry, prepared.meta.outputNodes)
        if (!collected.length) throw new Error('ComfyUI 未返回生成图片')
        throwIfAborted(record.controller.signal)
        return collected
      // tools/post-execute：产物落账（成功路径的唯一产物写点）。
      }, (collected) => {
        record.artifacts = collected
        record.snapshot.images = collected.map((image, index) => ({
          index,
          filename: image.filename,
          subfolder: image.subfolder ?? '',
          type: image.type ?? 'output',
          mimeType: mimeTypeOf(image.filename),
          url: `/artifacts/${record.snapshot.runId}/${index}`,
        }))
        return collected
      }, (collected) => ({ runId: record.snapshot.runId, imageCount: collected.length }), {
        signal: record.controller.signal,
      })
      if (record.controller.signal.aborted) return
      record.snapshot.status = 'succeeded'
      record.snapshot.progress = 100
      record.snapshot.step = record.snapshot.steps
      this.auditTerminal(record)
    } catch (error) {
      if (record.controller.signal.aborted) return
      record.snapshot.status = 'failed'
      record.snapshot.error = {
        code: 'execution_failed',
        message: error instanceof Error ? error.message.slice(0, 500) : '技能执行失败',
      }
      this.auditTerminal(record)
    } finally {
      record.detachRequest?.()
      unsubscribe()
      this.comfy.disconnect(record.clientId)
    }
  }

  private async waitForHistory(record: RunRecord, readSocketError: () => string): Promise<ComfyHistoryEntry> {
    const promptId = record.snapshot.promptId
    if (!promptId) throw new Error('ComfyUI 未返回任务标识')
    const deadline = Date.now() + RUN_TIMEOUT_MS
    let failures = 0
    while (Date.now() < deadline) {
      throwIfAborted(record.controller.signal)
      const socketError = readSocketError()
      if (socketError) throw new Error(socketError)
      let payload: Record<string, ComfyHistoryEntry> | null = null
      try {
        payload = await this.withTimeout(this.comfy.history(record.endpoint, promptId), HISTORY_TIMEOUT_MS) as Record<string, ComfyHistoryEntry> | null
        failures = 0
      } catch {
        failures += 1
        if (failures >= 3) throw new Error('读取 ComfyUI 历史连续失败')
      }
      const entry = payload?.[promptId]
      if (entry) {
        if (entry.status?.status_str === 'error') {
          const detail = entry.status.messages?.find((item) => item[0] === 'execution_error')?.[1]
          const message = typeof detail?.exception_message === 'string' ? detail.exception_message : ''
          throw new Error(message || 'ComfyUI 执行失败')
        }
        if (entry.outputs && Object.keys(entry.outputs).length) return entry
        if (entry.status?.completed) throw new Error('ComfyUI 未返回生成图片')
      }
      await sleep(HISTORY_INTERVAL_MS, record.controller.signal)
    }
    throw new Error('技能执行超时')
  }

  private withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ComfyUI 请求超时')), timeoutMs)
      promise.then(resolve, reject).finally(() => clearTimeout(timer))
    })
  }

  private ownedRun(runId: string): RunRecord {
    const ownerId = this.catalog.currentUser()
    const record = this.runs.get(runId)
    if (!record) throw new HarnessToolError('run_not_found', '任务不存在')
    if (record.ownerId !== ownerId) throw new HarnessToolError('forbidden', '任务不属于当前账号')
    return record
  }

  private assertAccepting(): void {
    if (this.disposing) throw new HarnessToolError('execution_failed', '桌面正在退出')
  }

  private assertRunLimit(excludedPending = 0): void {
    const active = [...this.runs.values()].filter((record) => !isTerminal(record.snapshot.status)).length
    if (active + this.pendingInvocations - excludedPending >= MAX_CONCURRENT_RUNS) {
      throw new HarnessToolError('run_limit', '已有两个技能任务正在执行')
    }
  }

  private snapshot(record: RunRecord): HarnessRunSnapshot {
    return {
      ...record.snapshot,
      images: record.snapshot.images.map((image) => ({ ...image })),
      ...(record.snapshot.error ? { error: { ...record.snapshot.error } } : {}),
    }
  }

  private auditTerminal(record: RunRecord): void {
    this.store.audit({
      time: new Date().toISOString(),
      client: record.client,
      tool: 'skills.invoke',
      skillId: record.snapshot.skillId,
      runId: record.snapshot.runId,
      status: record.snapshot.status,
      ...(record.snapshot.error ? { errorCode: record.snapshot.error.code } : {}),
    })
  }
}

function collectImages(entry: ComfyHistoryEntry, outputNodes: string[]): ComfyImageRef[] {
  const images: ComfyImageRef[] = []
  for (const nodeId of outputNodes) {
    for (const image of entry.outputs?.[nodeId]?.images ?? []) {
      if (!image?.filename) continue
      images.push({
        filename: image.filename,
        subfolder: image.subfolder ?? '',
        type: image.type ?? 'output',
      })
      if (images.length >= MAX_OUTPUT_COUNT) return images
    }
  }
  return images
}

function mimeTypeOf(filename: string): string {
  const extension = extensionOf(filename)
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg'
  if (extension === '.webp') return 'image/webp'
  return 'image/png'
}

function extensionOf(filename: string): string {
  const match = /\.[a-z\d]+$/i.exec(filename)
  return match?.[0]?.toLowerCase() ?? ''
}

function extensionOfMime(mimeType: string): string {
  if (mimeType === 'image/jpeg') return '.jpg'
  if (mimeType === 'image/webp') return '.webp'
  return '.png'
}

function isTerminal(status: HarnessRunSnapshot['status']): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'cancelled'
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new HarnessToolError('execution_failed', '请求已取消')
}

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new HarnessToolError('execution_failed', '请求已取消'))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener('abort', onAbort)
      reject(new HarnessToolError('execution_failed', '请求已取消'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Aborted'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timer)
      reject(new Error('Aborted'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
