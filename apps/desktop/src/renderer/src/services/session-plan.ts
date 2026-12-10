import type { SessionPlanSetInput, SessionProjection } from '@desktop/shared/ipc'
import { callBridge } from '@/runtime/adapters/electron/bridge'

/** 1093 I-05：会话三投影的读写入口；投影每次由事件日志重折，不落库。 */
export function readSessionProjection(userId: string, sessionId: string): Promise<SessionProjection> {
  return callBridge((bridge) => bridge.sessionProjection(userId, sessionId))
}

export function writeSessionPlan(
  userId: string,
  input: SessionPlanSetInput,
): Promise<SessionProjection> {
  return callBridge((bridge) => bridge.sessionPlanSet(userId, input))
}
