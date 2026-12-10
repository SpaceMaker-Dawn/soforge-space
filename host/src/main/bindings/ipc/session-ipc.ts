import { IPC, type SessionPlanSetInput } from '@soforge/harness-protocol'
import type { WorkspaceSessionDoc } from '@soforge/harness-domain'
import { applySessionPlanAction } from '../../session-plan'
import { createAuthGuards, type IpcHandle, type IpcServices } from './transport'

export function registerSessionIpc(handle: IpcHandle, services: IpcServices): void {
  const { workspaceUser } = createAuthGuards(services)
  const db = services.db

  handle(IPC.sessionList, (_event, userId) => {
    return db.listSessions(workspaceUser(userId))
  })
  handle(IPC.sessionListAll, (_event, userId) => {
    return db.listAllSessions(workspaceUser(userId))
  })
  handle(IPC.sessionPut, (_event, doc) => {
    if (!doc || typeof doc !== 'object') throw new Error('会话数据不合法')
    const session = doc as WorkspaceSessionDoc
    const owner = workspaceUser(session.userId)
    db.putSession(owner, session)
    return null
  })
  handle(IPC.sessionRemove, (_event, id, userId) => {
    if (typeof id !== 'string' || !id) throw new Error('会话标识不合法')
    const owner = workspaceUser(userId)
    db.removeSession(id, owner)
    return null
  })

  // 1093 I-01（D-07=A / D-14=B）：规划三面的只读通道。
  // `(userId, sessionId)` 与 `sessionList` / `workspaceEnv` 同序；`userId` 走同一个归属门禁——
  // 事件表按会话建，账号隔离沿用 `sessions` 行。
  // 评审应修#8：三通道合并为一条 `session:projection`——两张卡同屏不再做两遍全表扫 + 全量折叠，
  // 一次折叠同时给出计划 / 目标 / 清单与 `watermark`（行数为 `SESSION_EVENT_MAX_PER_SESSION` 封顶）。
  // 写事件（`plan/set`、`todo/write`）随运行侧批次 I-02/I-06 接入，本批不开写通道。
  handle(IPC.sessionProjection, (_event, userId, sessionId) => {
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('会话标识不合法')
    return db.projectSession(workspaceUser(userId), sessionId)
  })

  // 1093 I-05：规划态写通道。动作只追加 `session_events`，返回重折后的最新投影；
  // 计划/清单不写入 `sessions.messages_json`（投影不是第二份真值）。
  handle(IPC.sessionPlanSet, (_event, userId, input) => {
    if (!input || typeof input !== 'object') throw new Error('计划操作不合法')
    return applySessionPlanAction(db, workspaceUser(userId), input as SessionPlanSetInput)
  })
}
