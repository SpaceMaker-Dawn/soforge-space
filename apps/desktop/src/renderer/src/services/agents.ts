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
import { authStore } from '@/services/auth'
import { hasDesktopBridge } from '@/services/desktop'
import { desktopBridge } from '@/runtime/adapters/electron/bridge'

/**
 * 1070：智能体服务（渲染层）。运行走 harness 协议（agents.*），启停按账号持久化；
 * 无桌面桥（浏览器 dev）时按能力降级为空列表。
 */

export const agentSettingsStore = createStore<Record<string, boolean>>({})
export const agentRunStore = createStore<{
  active: AgentRunSnapshot | null
  history: AgentRunRecordSummary[]
}>({ active: null, history: [] })

export function useAgentSettings(): Record<string, boolean> {
  return useStore(agentSettingsStore)
}

export function useAgentRunState() {
  return useStore(agentRunStore)
}

function bridge() {
  return hasDesktopBridge() ? desktopBridge() : null
}

export function unwrap<T>(result: { ok: boolean; data?: T; error?: { message: string } }): T {
  if (!result.ok) throw new Error(result.error?.message ?? '操作失败')
  return result.data as T
}

export async function loadAgentCatalog(): Promise<AgentPresetDescriptor[]> {
  const b = bridge()
  if (!b) return []
  const result = unwrap<AgentListResult>(await b.agentsList())
  return [...result.agents]
}

export async function loadAgentSettings(userId: string): Promise<void> {
  const b = bridge()
  if (!b || !userId) return
  const entries = unwrap<AgentSettingEntry[]>(await b.agentSettingsList(userId))
  const next: Record<string, boolean> = {}
  for (const entry of entries) next[entry.agentId] = entry.enabled
  agentSettingsStore.set(next)
}

export async function setAgentEnabled(userId: string, agentId: string, enabled: boolean): Promise<void> {
  const b = bridge()
  if (!b) return
  unwrap(await b.agentSettingsPut(userId, agentId, enabled))
  agentSettingsStore.set({ ...agentSettingsStore.get(), [agentId]: enabled })
}

export async function startAgentRun(agentId: string, input: AgentRunInput): Promise<AgentRunSnapshot> {
  const b = bridge()
  if (!b) throw new Error('桌面桥接不可用')
  const snapshot = unwrap<AgentRunSnapshot>(
    await b.agentsRun({
      presetId: agentId,
      input: input as unknown as Readonly<Record<string, unknown>>,
      requestId: `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    }),
  )
  agentRunStore.set({ ...agentRunStore.get(), active: snapshot })
  return snapshot
}

export async function refreshAgentRun(agentRunId: string): Promise<AgentRunSnapshot> {
  const b = bridge()
  if (!b) throw new Error('桌面桥接不可用')
  const snapshot = unwrap<AgentRunSnapshot>(await b.agentsRunGet(agentRunId))
  agentRunStore.set({ ...agentRunStore.get(), active: snapshot })
  return snapshot
}

export async function cancelAgentRun(agentRunId: string): Promise<void> {
  const b = bridge()
  if (!b) return
  const snapshot = unwrap<AgentRunSnapshot>(await b.agentsRunCancel(agentRunId))
  agentRunStore.set({ ...agentRunStore.get(), active: snapshot })
}

export async function loadAgentHistory(userId: string, agentId?: string): Promise<void> {
  const b = bridge()
  if (!b || !userId) return
  const runs = unwrap<AgentRunRecordSummary[]>(await b.agentRunsList(userId, agentId))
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
  if (!active || active.agentRunId !== agentRunId) return
  const steps = active.steps.map((item) => (item.stepId === step.stepId ? step : item))
  agentRunStore.set({ ...state, active: { ...active, steps } })
}

export function currentUserId(): string {
  return authStore.get().session?.user.id ?? ''
}
