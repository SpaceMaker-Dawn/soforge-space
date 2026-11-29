import { IPC } from '@spaceforge/harness-protocol'
import type { WorkspaceSessionDoc } from '@spaceforge/harness-domain'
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
}
