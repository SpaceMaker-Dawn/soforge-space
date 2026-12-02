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
import { hasDesktopBridge } from '@/services/desktop'
import { desktopBridge } from '@/runtime/adapters/electron/bridge'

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
    }),
  )
  assertCurrent(scope)
  const state = agentRunStore.get()
  // 已有在途运行时，新提交进入队列；否则直接成为当前运行
  if (snapshot.status === 'queued' && state.active) {
    agentRunStore.set({ ...state, queue: [...state.queue, snapshot] })
  } else {
    agentRunStore.set({ ...state, active: snapshot })
  }
  return snapshot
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

/** 2026-12-02：当前运行结束后推进队列——取最新快照作为当前运行，其余保留排队 */
export async function promoteQueuedRun(): Promise<AgentRunSnapshot | null> {
  const state = agentRunStore.get()
  const next = state.queue[0]
  if (!next) return null
  const b = bridge()
  if (!b) return null
  const scope = accountScope()
  const snapshot = unwrap<AgentRunSnapshot>(await b.agentsRunGet(next.agentRunId))
  assertCurrent(scope)
  const latest = agentRunStore.get()
  agentRunStore.set({
    ...latest,
    active: snapshot,
    queue: latest.queue.filter((item) => item.agentRunId !== next.agentRunId),
  })
  return snapshot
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
