import { createStore, useStore } from '@/runtime/store'
import type {
  AgentListResult,
  AgentPresetDescriptor,
  AgentRunInput,
  AgentRunRecordSummary,
  AgentRunSnapshot,
  AgentSettingEntry,
  AgentStepSnapshot,
} from '@desktop/shared/ipc'
import { authService, authStore } from '@/services/auth'
import { authTierRunPolicy } from '@/services/auth-tier-prefs'
import { hasDesktopBridge } from '@/services/desktop'
import { desktopBridge } from '@/runtime/adapters/electron/bridge'
import { isActiveAgentRun } from '@/workspace/agentCard'

/**
 * 1070：智能体服务（渲染层）。运行走 harness 协议（agents.*），启停按账号持久化；
 * 无桌面桥（浏览器 dev）时按能力降级为空列表。
 */

export const agentSettingsStore = createStore<Record<string, boolean>>({})
export const agentCatalogStore = createStore<AgentPresetDescriptor[]>([])
export const agentRunStore = createStore<{
  active: AgentRunSnapshot | null
  history: AgentRunRecordSummary[]
  /** 2026-12-02：排队中的运行（同账号串行执行，前一个结束后自动推进） */
  queue: AgentRunSnapshot[]
}>({ active: null, history: [], queue: [] })

/** 每次账号归属变化递增；异步响应必须同时匹配代次与账号。 */
let agentGeneration = 0

function accountScope() {
  return {
    generation: agentGeneration,
    userId: authStore.get().session?.user.id ?? '',
  }
}

function assertCurrent(scope: ReturnType<typeof accountScope>): void {
  const current = accountScope()
  if (current.generation !== scope.generation || current.userId !== scope.userId) {
    throw new AgentScopeError('账号已切换，已丢弃上一账号的响应')
  }
}

// 同步清理旧账号的运行、历史与启停状态；令牌轮换不会触发。
authService.onSessionChange(() => {
  agentGeneration += 1
  agentSettingsStore.set({})
  agentCatalogStore.set([])
  agentRunStore.set({ active: null, history: [], queue: [] })
})

export class AgentRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'AgentRequestError'
  }
}

class AgentScopeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AgentScopeError'
  }
}

export function useAgentSettings(): Record<string, boolean> {
  return useStore(agentSettingsStore)
}

/** 1082：斜杠面板与运行弹窗共享的智能体目录 */
export function useAgentCatalog(): AgentPresetDescriptor[] {
  return useStore(agentCatalogStore)
}

export function useAgentRunState() {
  return useStore(agentRunStore)
}

function bridge() {
  return hasDesktopBridge() ? desktopBridge() : null
}

export function unwrap<T>(result: {
  ok: boolean
  data?: T
  error?: { code?: string; message: string }
}): T {
  if (!result.ok) throw new AgentRequestError(result.error?.code ?? 'execution_failed', result.error?.message ?? '操作失败')
  return result.data as T
}

export async function loadAgentCatalog(): Promise<AgentPresetDescriptor[]> {
  const b = bridge()
  if (!b) {
    agentCatalogStore.set([])
    return []
  }
  const scope = accountScope()
  const result = unwrap<AgentListResult>(await b.agentsList())
  assertCurrent(scope)
  const agents = [...result.agents]
  agentCatalogStore.set(agents)
  return agents
}

export async function loadAgentSettings(userId: string): Promise<void> {
  const b = bridge()
  if (!b || !userId) return
  const scope = accountScope()
  const entries = unwrap<AgentSettingEntry[]>(await b.agentSettingsList(userId))
  assertCurrent(scope)
  const next: Record<string, boolean> = {}
  for (const entry of entries) next[entry.agentId] = entry.enabled
  agentSettingsStore.set(next)
}

export async function setAgentEnabled(userId: string, agentId: string, enabled: boolean): Promise<void> {
  const b = bridge()
  if (!b) return
  const scope = accountScope()
  unwrap(await b.agentSettingsPut(userId, agentId, enabled))
  assertCurrent(scope)
  agentSettingsStore.set({ ...agentSettingsStore.get(), [agentId]: enabled })
}

export async function startAgentRun(agentId: string, input: AgentRunInput): Promise<AgentRunSnapshot> {
  const b = bridge()
  if (!b) throw new Error('桌面桥接不可用')
  const scope = accountScope()
  if (!scope.userId) throw new AgentRequestError('forbidden', '未登录，无法运行智能体')
  const snapshot = unwrap<AgentRunSnapshot>(
    await b.agentsRun({
      presetId: agentId,
      input: input as unknown as Readonly<Record<string, unknown>>,
      requestId: `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      // 1097 L2-②：只送「已解析出的策略」，档位名不出渲染层；无覆盖的档产物是空对象 ⇒ 载荷零字段
      ...authTierRunPolicy(typeof input.sessionId === 'string' ? input.sessionId : null),
    }),
  )
  assertCurrent(scope)
  const state = agentRunStore.get()
  const activeBusy = Boolean(state.active && isActiveAgentRun(state.active.status))
  // fix-03：排队提交按 FIFO 入队——在途运行或已有队首时不越队；只有槽空闲且队空才直接成为当前运行
  if (snapshot.status === 'queued' && (activeBusy || state.queue.length > 0)) {
    agentRunStore.set({ ...state, queue: [...state.queue, snapshot] })
    // 槽已空闲但队里还有更早的提交：本次不越队，补一次安全推进让队首不干等（在途推进会去重）
    if (!activeBusy) await promoteQueuedRun().catch(() => null)
  } else {
    agentRunStore.set({ ...state, active: snapshot })
  }
  return snapshot
}

/** fix-02：按运行号取当前快照（当前运行或排队中）；卡片登记晚于快照到达时用它补同步 */
export function agentRunSnapshotOf(agentRunId: string): AgentRunSnapshot | undefined {
  const state = agentRunStore.get()
  if (state.active?.agentRunId === agentRunId) return state.active
  return state.queue.find((item) => item.agentRunId === agentRunId)
}

export async function refreshAgentRun(agentRunId: string): Promise<AgentRunSnapshot> {
  const b = bridge()
  if (!b) throw new Error('桌面桥接不可用')
  const scope = accountScope()
  const snapshot = unwrap<AgentRunSnapshot>(await b.agentsRunGet(agentRunId))
  assertCurrent(scope)
  agentRunStore.set({ ...agentRunStore.get(), active: snapshot })
  return snapshot
}

export async function cancelAgentRun(agentRunId: string): Promise<void> {
  const b = bridge()
  if (!b) return
  const scope = accountScope()
  const snapshot = unwrap<AgentRunSnapshot>(await b.agentsRunCancel(agentRunId))
  assertCurrent(scope)
  const state = agentRunStore.get()
  const queue = state.queue.filter((item) => item.agentRunId !== agentRunId)
  agentRunStore.set({ ...state, queue, active: state.active?.agentRunId === agentRunId ? snapshot : state.active })
}

/** fix-03：同一运行只允许一个在途推进；并发调用（桥与提交侧）不重复取快照、不互相覆盖 active */
const promotingAgentRunIds = new Set<string>()

/** 2026-12-02：当前运行结束后推进队列——取最新快照作为当前运行，其余保留排队 */
export async function promoteQueuedRun(): Promise<AgentRunSnapshot | null> {
  const state = agentRunStore.get()
  const next = state.queue[0]
  if (!next) return null
  if (promotingAgentRunIds.has(next.agentRunId)) return null
  const b = bridge()
  if (!b) return null
  promotingAgentRunIds.add(next.agentRunId)
  try {
    const scope = accountScope()
    const snapshot = unwrap<AgentRunSnapshot>(await b.agentsRunGet(next.agentRunId))
    assertCurrent(scope)
    const latest = agentRunStore.get()
    // fix-02/fix-03：槽被其他在途运行占用时不覆盖 active；把已取回的队首快照写回队列，卡片按真实状态收敛
    if (latest.active && latest.active.agentRunId !== next.agentRunId && isActiveAgentRun(latest.active.status)) {
      if (latest.queue.some((item) => item.agentRunId === next.agentRunId)) {
        agentRunStore.set({
          ...latest,
          queue: latest.queue.map((item) => (item.agentRunId === next.agentRunId ? snapshot : item)),
        })
      }
      return null
    }
    agentRunStore.set({
      ...latest,
      active: snapshot,
      queue: latest.queue.filter((item) => item.agentRunId !== next.agentRunId),
    })
    return snapshot
  } finally {
    promotingAgentRunIds.delete(next.agentRunId)
  }
}

/** 2026-12-02：人工确认门裁决——approve 继续出图，reject 终止运行。 */
export async function confirmAgentRun(agentRunId: string, decision: 'approve' | 'reject'): Promise<AgentRunSnapshot> {
  const b = bridge()
  if (!b) throw new Error('桌面桥接不可用')
  const scope = accountScope()
  const snapshot = unwrap<AgentRunSnapshot>(await b.agentsRunConfirm(agentRunId, decision))
  assertCurrent(scope)
  agentRunStore.set({ ...agentRunStore.get(), active: snapshot })
  return snapshot
}

/** 2026-12-02：失败/中断运行从第一个未成功步骤续跑（已完成步骤输出直接复用）。 */
export async function resumeAgentRun(agentRunId: string): Promise<AgentRunSnapshot> {
  const b = bridge()
  if (!b) throw new Error('桌面桥接不可用')
  const scope = accountScope()
  const snapshot = unwrap<AgentRunSnapshot>(await b.agentsRunResume(agentRunId))
  assertCurrent(scope)
  agentRunStore.set({ ...agentRunStore.get(), active: snapshot })
  return snapshot
}

export async function loadAgentHistory(userId: string, agentId?: string): Promise<void> {  const b = bridge()
  if (!b || !userId) return
  const scope = accountScope()
  const runs = unwrap<AgentRunRecordSummary[]>(await b.agentRunsList(userId, agentId))
  assertCurrent(scope)
  agentRunStore.set({ ...agentRunStore.get(), history: runs })
}

export function bindAgentStepEvents(onStep: (agentRunId: string, step: AgentStepSnapshot) => void): () => void {
  const b = bridge()
  if (!b) return () => {}
  return b.onAgentStepEvent((payload) => onStep(payload.agentRunId, payload.step))
}

/** 步骤事件并入当前运行快照（运行中实时推进步骤卡） */
export function applyAgentStep(agentRunId: string, step: AgentStepSnapshot): void {
  const state = agentRunStore.get()
  const active = state.active
  if (active && active.agentRunId === agentRunId) {
    const steps = active.steps.map((item) => (item.stepId === step.stepId ? step : item))
    agentRunStore.set({ ...state, active: { ...active, steps } })
    return
  }
  // 排队运行在被推进为当前运行前也可能收到事件（竞态），就地更新队列里的快照
  if (!state.queue.some((item) => item.agentRunId === agentRunId)) return
  const queue = state.queue.map((item) => {
    if (item.agentRunId !== agentRunId) return item
    const steps = item.steps.map((entry) => (entry.stepId === step.stepId ? step : entry))
    return { ...item, steps }
  })
  agentRunStore.set({ ...state, queue })
}

export function currentUserId(): string {
  return authStore.get().session?.user.id ?? ''
}

/**
 * 1097 第 7 轮 F5（V5-02）：智能体链是否有运行在途（在途 = `queued` / `running` / `awaiting-confirmation`，
 * 判据与桥的轮询、队列推进同取 `isActiveAgentRun`，不在这里另立一套状态集）。
 *
 * 做成非 hook 的即时读法而不是第四枚 store：档位只接智能体链，而 composer 的 `running` 是直调出图态
 * （见 `WorkspaceComposer.tsx` 提交分支的注释），把两者混用会让「自下一次工具调用起生效」那行永不出现。
 * 反应性由调用侧保证——`WorkspaceView` 已 `useAgentRunState()` 订阅同一枚 store，运行态一变整棵视图
 * （含非 memo 的 composer）随之重渲染，composer 渲染期现取本函数即拿到最新值，不缓存。
 */
export function agentRunInFlight(): boolean {
  const state = agentRunStore.get()
  if (state.active && isActiveAgentRun(state.active.status)) return true
  return state.queue.some((run) => isActiveAgentRun(run.status))
}
