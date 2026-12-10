// 1093 I-01（D-07=A / D-14=B）：会话事件与投影——「先记日志、再算状态」的落地面。
//
// 口径（对齐实施方案 I-01 ②/④）：
// - **事件是唯一权威**，落在同库新表 `session_events`（键序即日志序，`(session_id, seq)` 主键）；
//   **投影不落库**——每次从事件折叠，避免出现「第二处定档真值」（同 1090 I-07c 删会话级 `mode` 缓存的理由）。
// - 三投影 = 计划 / 目标 / 清单，对应 DSH 的 `ctx.sessionProjections` seam；无事件时一律 `known: false`
//   的**未知态**（区别于「有计划但计划为空」），界面据此走「本会话未记录」支，不伪造内容（AC-47）。
// - 1093 I-06：会话锁载体迁到事件面，新增 `agent/select` 事件与 `selection` 投影
//   （**首值权威**：同会话第二个不同值被忽略，写门禁见 `./session-lock.ts`）。
// - 折叠是纯函数：**同一事件序列两次折叠全等**、**乱序输入按 `seq` 排序后结果不变**、**重放幂等**
//   （同 `seq` 重复投递只算一次）——这是 R-10 / P-10 的可单测形态。
//
// IX-01（第七轮改判）的不变量**不是**跨卡计数恒等，故本文件不提供任何「两张卡数字相等」的断言：
// 1. 每张卡自带折叠上界 `derivedFromSeq`（= 该卡最后一次被事件触达的 `seq`），同一次折叠共享
//    组合层的 `watermark`，跨卡比较只在同一快照内有意义；
// 2. 单卡 `n/m` 自洽且 `m >= n`（`done` 由 `steps`/`items` 现算，不是独立存的计数器）；
// 3. 刷新单调不跳位：同一 `runId` 的计划骨架只增不减、已达终态的步骤不回退，
//    故同一运行在追加事件后重放，完成数与总数都不会倒退。
//
// `kind` 是封闭词表但**存储面按字符串收**：未知 kind 在折叠时忽略（枚举只增不改义），
// 这样后续批次（`agent/select`、`tool/call`、`tool/result`）往同一张表写事件不会把读路径炸掉。

import {
  WORKSPACE_GOAL_PHASES,
  WORKSPACE_PLAN_REVIEWS,
  WORKSPACE_PLAN_STEP_STATUSES,
  type WorkspaceGoalPhase,
  type WorkspacePlanMessageDoc,
  type WorkspacePlanPhase,
  type WorkspacePlanReview,
  type WorkspacePlanStepDoc,
  type WorkspacePlanStepStatus,
  type WorkspaceTodoItemDoc,
  type WorkspaceTodoMessageDoc,
} from './types/workspace.ts'

/** 单事件载荷序列化上限；超限即拒写（事件是细粒度增量，不需要文档级的 2 MiB 额度） */
export const SESSION_EVENT_MAX_BYTES = 64 * 1024
/** `kind` 长度上限，防脏值把索引撑胖 */
export const SESSION_EVENT_KIND_MAX_CHARS = 64
/**
 * 单会话事件总量上限（评审应修#6/#8 的另一半）：投影面是「读全表折叠」，没有总量上界
 * 就等于给读通道开一条无上界的扫描——折叠本身是 O(n)，两张卡同屏时更明显。
 */
export const SESSION_EVENT_MAX_PER_SESSION = 2000
/** 单次批量写入的行数上界：一批 = 一个事务 = 一次刷盘合并，超界即让调用方分片续写。 */
export const SESSION_EVENT_BATCH_MAX = 200
/**
 * 单批 payload 序列化字节总量上限（1093 I-02 前置三）：1 MiB。
 *
 * 理由：单事件上限 64 KiB × 200 行 = 12.8 MiB，一次事务的 `JSON.stringify` + INSERT 绑定
 * 在没有上限时是「单请求可占用的写放大」；工具事件实测 < 2 KiB，1 MiB ≈ 给 200 行留足
 * 512× 余量，同时把最坏单批压到行数上限的 ~1/12。超限整批拒写（错误可读，见宿主写入面），
 * 不做逐条截断——事件是日志，截断会让投影读到半条事实。
 */
export const SESSION_EVENT_BATCH_MAX_BYTES = 1024 * 1024

/**
 * 可裁剪的事件 kind（1093 I-02 前置一）：只有工具观测事件允许被滚动淘汰。
 *
 * `plan/*`、`goal/set`、`todo/write` 是投影的**状态来源**，裁掉就会让折叠结果回退；
 * `system/trim` 是裁剪自身的台账，同样不可裁（否则「丢过什么」失去可观测性）。
 */
export const SESSION_EVENT_TRIM_KINDS = ['tool/call', 'tool/result'] as const

/** 裁剪发生时的可观测标记事件（不属于工具观测面，不参与裁剪） */
export const SESSION_EVENT_TRIM_MARKER = 'system/trim'

/**
 * 事件词表：首批 5 类规划面 + 1093 I-02 接入的 2 类工具观测面 + 1 类裁剪台账
 * + 1093 I-03 接入的 `skill/load`（模型自加载技能包的观测面）
 * + 1093 I-06 接入的 `agent/select`（会话锁载体：首值权威）。
 * 只增不改义；存储面按字符串收，未知 kind 折叠时忽略。
 */
export const SESSION_EVENT_KINDS = [
  'plan/set',
  'plan/step',
  'plan/mode',
  'goal/set',
  'todo/write',
  'tool/call',
  'tool/result',
  'system/trim',
  'skill/load',
  'agent/select',
] as const

export type SessionEventKind = (typeof SESSION_EVENT_KINDS)[number]

/** 相位与步态词表与消息面同源（`types/workspace.ts`），此处只留事件侧类型别名。 */
export type SessionGoalPhase = WorkspaceGoalPhase
export type SessionPlanStepStatus = WorkspacePlanStepStatus
export type SessionPlanReview = WorkspacePlanReview
/** 规划三相位（1093 I-05）：`review` 的优先级高于 `planning`，`known` 为假时无相位。 */
export type SessionPlanPhase = WorkspacePlanPhase

export function isSessionEventKind(value: unknown): value is SessionEventKind {
  return typeof value === 'string' && (SESSION_EVENT_KINDS as readonly string[]).includes(value)
}

function isGoalPhase(value: unknown): value is WorkspaceGoalPhase {
  return typeof value === 'string' && (WORKSPACE_GOAL_PHASES as readonly string[]).includes(value)
}

function isStepStatus(value: unknown): value is WorkspacePlanStepStatus {
  return typeof value === 'string' && (WORKSPACE_PLAN_STEP_STATUSES as readonly string[]).includes(value)
}

function isPlanReview(value: unknown): value is SessionPlanReview {
  return typeof value === 'string' && (WORKSPACE_PLAN_REVIEWS as readonly string[]).includes(value)
}

/** 计划正文的首行标题：`# ` 之后非空才算（与 `parsePlanMarkdown` 的判据同源）。 */
export function planTitleOfBody(body: string): string {
  const firstLine = body.split(/\r?\n/, 1)[0] ?? ''
  const match = /^#\s+(\S.*)$/.exec(firstLine.trim())
  return match ? match[1]!.trim() : ''
}

/** 终态步骤不再被后续事件改写（单调性的来源）；`queued`/`running` 仍可推进。 */
function isSettled(status: SessionPlanStepStatus): boolean {
  return status === 'succeeded' || status === 'failed' || status === 'skipped'
}

/** 存储行折叠前的最小形状（列名映射在宿主侧，本文件不认识 SQLite）。 */
export interface SessionEventRecord {
  /** 会话内单调递增的日志序号 */
  seq: number
  /** 事件词表取值，或后续批次新增的未知串（未知即忽略） */
  kind: string
  /** 事件载荷；字段按 kind 各自约定，未知字段忽略 */
  payload: Record<string, unknown>
  /** ISO 8601 文本（列即 `created_at TEXT`） */
  createdAt: string
}

/** 追加事件时的入参形状（`seq` 由存储侧分配，调用方不传）。 */
export interface SessionEventInput {
  kind: string
  payload?: Record<string, unknown>
  createdAt?: string
}

export interface SessionPlanStep {
  key: string
  title: string
  status: SessionPlanStepStatus
}

export interface SessionPlanProjection {
  /** `false` = 本会话没有任何计划事件（未知态，不是空计划） */
  known: boolean
  /** 计划归属的运行标识；载荷未带时为 `null` */
  runId: string | null
  title: string
  /** 规划态：`plan/mode` 的 `active`，缺省 false */
  planning: boolean
  /** 计划正文（完整 Markdown，首行 `# 标题`）；1093 I-05 起随 `plan/set` 折叠 */
  body: string
  /** 评审态：`none` 无评审、`pending` 待评审、`approved` 已批准 */
  review: SessionPlanReview
  steps: SessionPlanStep[]
  /** 步数 m */
  total: number
  /** 成功步数 n，由 `steps` 现算，恒 `n <= m` */
  done: number
  /** 折叠上界：该卡最后一次被触达的事件 `seq` */
  derivedFromSeq: number
}

export interface SessionGoalProjection {
  known: boolean
  objective: string
  phase: SessionGoalPhase | null
  derivedFromSeq: number
}

export interface SessionTodoItem {
  key: string
  title: string
  done: boolean
}

export interface SessionTodoProjection {
  known: boolean
  /** 条目顺序即最后一次 `todo/write` 的数组顺序（FE-10 的「按 seq」由事件序保证） */
  items: SessionTodoItem[]
  total: number
  done: number
  /**
   * 目标相位随清单卡返回（FE-10「清单条目 + 目标相位指示」同卡），
   * 这样协议面只需 `session:projection` 一条投影通道即可渲染两张卡（评审应修#8 合并后）。
   */
  goal: SessionGoalProjection
  /**
   * 折叠上界：该卡最后一次被**触达**的事件 `seq`。清单卡也展示目标相位，故 `goal/set`
   * 同样触达这张卡——上界取清单与目标两面的较大值，否则「先 `todo/write` 再 `goal/set`」
   * 会让卡面变了而上界不动（IX-01 第 1 条）。
   */
  derivedFromSeq: number
}

/**
 * 会话锁投影（1093 I-06）：会话绑定的智能体，**首值权威**。
 *
 * `known: false` = 历史会话或尚未绑定（写门禁据此放行补齐）；一旦 `known`，
 * 后续 `agent/select` 只有同值事件才更新 `derivedFromSeq`，异值忽略（写入口已先拒绝）。
 */
export interface SessionSelectionProjection {
  known: boolean
  agentPresetId: string | null
  derivedFromSeq: number
}

export interface SessionProjection {
  plan: SessionPlanProjection
  goal: SessionGoalProjection
  todo: SessionTodoProjection
  /** 1093 I-06：会话锁载体（`agent/select` 折叠结果） */
  selection: SessionSelectionProjection
  /** 整条流的水位（已折叠的最大 `seq`）；续跑与去重用 */
  watermark: number
}

function unknownPlan(): SessionPlanProjection {
  return {
    known: false,
    runId: null,
    title: '',
    planning: false,
    body: '',
    review: 'none',
    steps: [],
    total: 0,
    done: 0,
    derivedFromSeq: 0,
  }
}

/**
 * 计划三相位（1093 I-05）：待评审优先于规划中，已批准为锁定；未知态无相位。
 * 读侧唯一派生点——卡片与宿主动作都从这里取相位，不再各自解释 `planning`/`review`。
 */
export function sessionPlanPhaseOf(plan: SessionPlanProjection): SessionPlanPhase | null {
  if (!plan.known) return null
  if (plan.review === 'pending') return 'review'
  if (plan.review === 'approved') return 'locked'
  return plan.planning ? 'planning' : 'locked'
}

function unknownGoal(): SessionGoalProjection {
  return { known: false, objective: '', phase: null, derivedFromSeq: 0 }
}

function unknownTodo(): SessionTodoProjection {
  return { known: false, items: [], total: 0, done: 0, goal: unknownGoal(), derivedFromSeq: 0 }
}

function unknownSelection(): SessionSelectionProjection {
  return { known: false, agentPresetId: null, derivedFromSeq: 0 }
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function stepsOf(value: unknown): { key: string; title: string }[] {
  if (!Array.isArray(value)) return []
  const out: { key: string; title: string }[] = []
  const seen = new Set<string>()
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue
    const key = textOf((raw as { key?: unknown }).key).trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push({ key, title: textOf((raw as { title?: unknown }).title) })
  }
  return out
}

/** 载荷合法性检查的拒绝原因；宿主据此拒写并给可读错误，不静默截断。 */
export type SessionEventReject = 'kindEmpty' | 'kindTooLong' | 'payloadTooLarge' | 'payloadNotPlainObject'

export function sessionEventReject(input: SessionEventInput): SessionEventReject | null {
  const kind = typeof input.kind === 'string' ? input.kind.trim() : ''
  if (!kind) return 'kindEmpty'
  if (kind.length > SESSION_EVENT_KIND_MAX_CHARS) return 'kindTooLong'
  const payload = input.payload
  if (payload !== undefined && (typeof payload !== 'object' || payload === null || Array.isArray(payload))) {
    return 'payloadNotPlainObject'
  }
  if (payload !== undefined) {
    let serialized: string
    try {
      serialized = JSON.stringify(payload)
    } catch {
      return 'payloadNotPlainObject'
    }
    if (new TextEncoder().encode(serialized).byteLength > SESSION_EVENT_MAX_BYTES) return 'payloadTooLarge'
  }
  return null
}

/** 规范化后的事件序列：按 `seq` 升序、同 `seq` 只保留首个（重放幂等）。 */
function normalizedEvents(events: readonly SessionEventRecord[]): SessionEventRecord[] {
  const indexed = events
    .map((event, index) => ({ event, index }))
    .filter(
      (entry): entry is { event: SessionEventRecord; index: number } =>
        Number.isFinite(entry.event.seq) && entry.event.seq >= 1,
    )
    .sort((left, right) => left.event.seq - right.event.seq || left.index - right.index)
  const out: SessionEventRecord[] = []
  let last = 0
  for (const entry of indexed) {
    if (entry.event.seq === last) continue
    last = entry.event.seq
    out.push(entry.event)
  }
  return out
}

/**
 * 把事件序列折叠成三投影（纯函数，`projectSession` 的实现体）。
 *
 * 脏事件一律忽略而非抛错：日志面是权威，读路径必须对**未知 kind / 缺字段载荷**保持可读，
 * 否则一条脏事件就让整个会话打不开（AC-47 的「不伪造」与兼容性同时成立）。
 */
export function foldSessionEvents(events: readonly SessionEventRecord[]): SessionProjection {
  let plan = unknownPlan()
  let goal = unknownGoal()
  let todo = unknownTodo()
  let selection = unknownSelection()
  let watermark = 0

  for (const event of normalizedEvents(events)) {
    const payload = event.payload && typeof event.payload === 'object' ? event.payload : {}
    watermark = event.seq
    switch (event.kind) {
      case 'plan/set': {
        const runId = textOf(payload.runId).trim() || null
        const incoming = stepsOf(payload.steps)
        const sameRun = plan.known && plan.runId === runId
        const hasBody = typeof payload.body === 'string'
        const body = hasBody ? (payload.body as string) : sameRun ? plan.body : ''
        // 标题优先取载荷，其次取正文首行 `# 标题`；本次带了正文但无标题时就是「无标题草稿」，
        // 不能用旧标题冒充；只有纯骨架追加（无正文、无标题）才保留已有标题。
        const explicitTitle = textOf(payload.title).trim()
        const title = explicitTitle || planTitleOfBody(body) || (sameRun && !hasBody ? plan.title : '')
        if (sameRun) {
          // 同一运行重发骨架：只追加新步骤、只补空标题，总数与终态都不倒退（IX-01 的「不跳位」）。
          const byKey = new Map(plan.steps.map((step) => [step.key, step]))
          for (const step of incoming) {
            const current = byKey.get(step.key)
            if (!current) byKey.set(step.key, { ...step, status: 'queued' })
            else if (!current.title && step.title) current.title = step.title
          }
          plan = {
            ...plan,
            known: true,
            title,
            body,
            steps: [...byKey.values()],
            total: byKey.size,
            done: countSucceeded(byKey.values()),
            derivedFromSeq: event.seq,
          }
          break
        }
        const steps = incoming.map((step) => ({ ...step, status: 'queued' as SessionPlanStepStatus }))
        // 新运行 = 新计划草案：无论上一轮评审到哪，都回到「规划中 / 未评审」。
        plan = {
          known: true,
          runId,
          title,
          planning: true,
          body,
          review: 'none',
          steps,
          total: steps.length,
          done: 0,
          derivedFromSeq: event.seq,
        }
        break
      }
      case 'plan/step': {
        const key = textOf(payload.key).trim()
        if (!key || !isStepStatus(payload.status)) break
        const status = payload.status
        const steps = plan.steps.map((step) => ({ ...step }))
        const at = steps.findIndex((step) => step.key === key)
        if (at >= 0 && isSettled(steps[at]!.status) && !isSettled(status)) break
        if (at >= 0) steps[at] = { ...steps[at]!, status, title: textOf(payload.title) || steps[at]!.title }
        else steps.push({ key, title: textOf(payload.title), status })
        plan = {
          ...plan,
          known: true,
          steps,
          // 计划外冒出来的步骤计入总数，保证 n <= m 恒成立。
          total: steps.length,
          done: countSucceeded(steps),
          derivedFromSeq: event.seq,
        }
        break
      }
      case 'plan/mode': {
        // 兼容旧载荷 `{active:boolean}`；I-05 起可按 `review` 三态驱动：
        // `{active:true, review:'none'}` → 规划中；`{review:'pending'}` → 待评审；
        // `{review:'approved'}` → 锁定；`{active:false}`（无 review）→ 结束规划且清评审。
        // 缺 `review` 视为 `none`，待评审/已批准优先于 `active`（不会出现「评审中还在规划」）。
        const active = payload.active === true
        const review = isPlanReview(payload.review) ? payload.review : 'none'
        plan = {
          ...plan,
          known: true,
          planning: active && review === 'none',
          review,
          derivedFromSeq: event.seq,
        }
        break
      }
      case 'goal/set': {
        goal = {
          known: true,
          objective: textOf(payload.objective) || goal.objective,
          phase: isGoalPhase(payload.phase) ? payload.phase : goal.phase,
          derivedFromSeq: event.seq,
        }
        break
      }
      case 'todo/write': {
        const raw = Array.isArray(payload.todos) ? payload.todos : []
        const items: SessionTodoItem[] = []
        const seen = new Set<string>()
        for (const entry of raw) {
          if (!entry || typeof entry !== 'object') continue
          const item = entry as { key?: unknown; title?: unknown; done?: unknown }
          const key = textOf(item.key).trim()
          if (!key || seen.has(key)) continue
          seen.add(key)
          items.push({ key, title: textOf(item.title), done: item.done === true })
        }
        todo = {
          known: true,
          items,
          total: items.length,
          done: items.filter((item) => item.done).length,
          goal: todo.goal,
          derivedFromSeq: event.seq,
        }
        break
      }
      case 'agent/select': {
        // 首值权威：未定格的会话落值；已定格时同值只推进上界，异值忽略（写入口已先拒绝）。
        const agentPresetId = textOf(payload.agentPresetId).trim()
        if (!agentPresetId) break
        if (!selection.known) {
          selection = { known: true, agentPresetId, derivedFromSeq: event.seq }
        } else if (selection.agentPresetId === agentPresetId) {
          selection = { ...selection, derivedFromSeq: event.seq }
        }
        break
      }
      default:
        // 未知 kind：忽略内容但水位照常前进——新批次往同一张表写事件不影响本批读路径。
        break
    }
  }

  // 清单卡展示目标相位（FE-10 同卡）⇒ `goal/set` 也触达这张卡：上界取两面较大值（IX-01 第 1 条）。
  // 未知态（没有 `todo/write`）不给上界——相位事件只触达目标面，不把不存在的卡标成已触达。
  const todoCard: SessionTodoProjection = {
    ...todo,
    goal,
    derivedFromSeq: todo.known ? Math.max(todo.derivedFromSeq, goal.derivedFromSeq) : todo.derivedFromSeq,
  }
  return { plan, goal, todo: todoCard, selection, watermark }
}

function countSucceeded(steps: Iterable<Pick<SessionPlanStep, 'status'>>): number {
  let done = 0
  for (const step of steps) if (step.status === 'succeeded') done += 1
  return done
}

/**
 * 三投影的组合入口（对应 DSH 的 `ctx.sessionProjections`）。
 *
 * 输入可以是宿主读回的任意顺序，折叠前先规范化；返回值永不缺项——无事件即三投影皆 `known: false`。
 */
export function projectSession(events: readonly SessionEventRecord[]): SessionProjection {
  return foldSessionEvents(events)
}

/** 计划卡的稳定标识：同一会话恒为一枚计划卡，刷新不新建卡片（IX-01 的「不跳位」） */
export function sessionPlanMessageId(sessionId: string): string {
  return `plan-${sessionId}`
}

/** 清单卡的稳定标识（同上） */
export function sessionTodoMessageId(sessionId: string): string {
  return `todo-${sessionId}`
}

export interface SessionProjectionContext {
  sessionId: string
  /** 卡片时间显示串，与消息面其它卡片同形制（渲染层的 `HH:MM`） */
  time: string
}

/** 计划投影 → 会话流卡片（D-14=B 的 `plan` kind）；未知态返回 `null`，由界面走「未记录」支。 */
export function planMessageFromProjection(
  projection: SessionProjection,
  context: SessionProjectionContext,
): WorkspacePlanMessageDoc | null {
  const plan = projection.plan
  const phase = sessionPlanPhaseOf(plan)
  if (!plan.known || !phase) return null
  const steps: WorkspacePlanStepDoc[] = plan.steps.map((step) => ({ ...step }))
  return {
    kind: 'plan',
    id: sessionPlanMessageId(context.sessionId),
    time: context.time,
    runId: plan.runId,
    title: plan.title,
    planning: plan.planning,
    body: plan.body,
    review: plan.review,
    phase,
    total: plan.total,
    done: steps.filter((step) => step.status === 'succeeded').length,
    steps,
    derivedFromSeq: plan.derivedFromSeq,
  }
}

/** 清单投影 → 会话流卡片（D-14=B 的 `todo` kind）；目标相位随卡展示（FE-10）。 */
export function todoMessageFromProjection(
  projection: SessionProjection,
  context: SessionProjectionContext,
): WorkspaceTodoMessageDoc | null {
  const todo = projection.todo
  if (!todo.known) return null
  const items: WorkspaceTodoItemDoc[] = todo.items.map((item) => ({ ...item }))
  return {
    kind: 'todo',
    id: sessionTodoMessageId(context.sessionId),
    time: context.time,
    total: todo.total,
    done: items.filter((item) => item.done).length,
    items,
    goalPhase: projection.todo.goal.known ? projection.todo.goal.phase : null,
    derivedFromSeq: todo.derivedFromSeq,
  }
}

/**
 * 投影面 → 会话流可渲染条目（`session:projection` 的读边界物化点）。
 *
 * 顺序固定「计划在前、清单在后」；未知态不产出条目（不伪造空骨架，AC-47）。
 * 注意：这里返回的是**投影卡片**，与 `WorkspaceAgentMessageDoc` 那种运行记录无关。
 */
export function sessionProjectionMessages(
  projection: SessionProjection,
  context: SessionProjectionContext,
): (WorkspacePlanMessageDoc | WorkspaceTodoMessageDoc)[] {
  const plan = planMessageFromProjection(projection, context)
  const todo = todoMessageFromProjection(projection, context)
  return [plan, todo].filter((item): item is WorkspacePlanMessageDoc | WorkspaceTodoMessageDoc => item !== null)
}
