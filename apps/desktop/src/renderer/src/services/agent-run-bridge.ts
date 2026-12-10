import {
  agentRunStore,
  applyAgentStep,
  bindAgentStepEvents,
  promoteQueuedRun,
  refreshAgentRun,
} from '@/services/agents'
import type { AgentRunSnapshot, AgentStepSnapshot } from '@desktop/shared/ipc'
import { isTerminalAgentRun } from '@/workspace/agentCard'

/**
 * 1088：智能体运行生命周期桥。
 *
 * 这些副作用原先寄生在运行弹窗组件的 effect 里（弹窗关掉了就没人推进运行）。
 * 弹窗删除后由本模块独占：步骤事件并入快照、在途运行轮询兜底、终态后推进队列、
 * 等待确认时的一次性系统通知触发。渲染层只订阅结果，不再各自持有定时器。
 */

const POLL_INTERVAL_MS = 1200

export interface AgentRunBridgeHandlers {
  /**
   * 运行进入 awaiting-confirmation；同一轮次至多回调一次，由调用方决定通知文案。
   * 1093 I-06：静态确认门退场后已无生产者触发该态（自主循环不再停在确认门），
   * 保留回调只为协议态兼容，界面不再出现确认/续跑按钮。
   */
  onNeedsAttention?(snapshot: AgentRunSnapshot): void
  /** 1093 I-05：步骤事件并入快照后触发；计划卡据此按事件日志重读投影 */
  onStep?(agentRunId: string, step: AgentStepSnapshot): void
}

let refCount = 0
let activeHandlers: AgentRunBridgeHandlers | null = null
let offStepEvents: (() => void) | null = null
let offStore: (() => void) | null = null
let pollTimer: ReturnType<typeof setInterval> | null = null
let notifiedRunId = ''
let promotedRunId = ''

function isPolling(): boolean {
  return pollTimer !== null
}

function startPolling(): void {
  if (pollTimer !== null) return
  pollTimer = setInterval(() => {
    const active = agentRunStore.get().active
    if (!active || isTerminalAgentRun(active.status)) {
      stopPolling()
      return
    }
    // 步骤事件可能丢失（窗口重绘、宿主重启），轮询保证最终收敛到终态
    void refreshAgentRun(active.agentRunId).catch(() => undefined)
  }, POLL_INTERVAL_MS)
}

function stopPolling(): void {
  if (pollTimer === null) return
  clearInterval(pollTimer)
  pollTimer = null
}

function syncState(): void {
  const { active } = agentRunStore.get()
  if (!active) {
    stopPolling()
    return
  }
  if (active.agentRunId !== notifiedRunId && active.agentRunId !== promotedRunId) {
    notifiedRunId = ''
    promotedRunId = ''
  }
  if (active.status === 'awaiting-confirmation' && notifiedRunId !== active.agentRunId) {
    notifiedRunId = active.agentRunId
    activeHandlers?.onNeedsAttention?.(active)
  }
  if (isTerminalAgentRun(active.status)) {
    stopPolling()
    if (promotedRunId !== active.agentRunId) {
      promotedRunId = active.agentRunId
      void promoteQueuedRun().catch(() => undefined)
    }
    return
  }
  startPolling()
}

/** 幂等启动：重复调用只增加引用计数，最后一位持有者 stop 时才真正释放。 */
export function startAgentRunBridge(handlers: AgentRunBridgeHandlers = {}): void {
  refCount += 1
  if (refCount > 1) return
  activeHandlers = handlers
  offStepEvents = bindAgentStepEvents((agentRunId, step) => {
    applyAgentStep(agentRunId, step)
    activeHandlers?.onStep?.(agentRunId, step)
  })
  offStore = agentRunStore.subscribe(syncState)
  notifiedRunId = ''
  promotedRunId = ''
  syncState()
}

export function stopAgentRunBridge(): void {
  if (refCount > 0) refCount -= 1
  if (refCount > 0) return
  refCount = 0
  stopPolling()
  offStepEvents?.()
  offStore?.()
  offStepEvents = null
  offStore = null
  activeHandlers = null
  notifiedRunId = ''
  promotedRunId = ''
}

/** 仅供测试与诊断：桥是否持有事件订阅与轮询定时器 */
export function agentRunBridgeState(): { started: boolean; polling: boolean } {
  return { started: refCount > 0, polling: isPolling() }
}
