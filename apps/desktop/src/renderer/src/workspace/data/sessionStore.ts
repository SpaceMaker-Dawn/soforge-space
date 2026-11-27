import type { IpcResult } from '@desktop/shared/ipc'
import type { WorkspaceDoc } from '@desktop/shared/workspace'
import { desktopBridge } from '@/runtime/adapters/electron/bridge'
import type { WorkspaceSessionDoc } from '../types'

export interface WorkspaceSessionStore {
  readonly persistent: boolean
  readonly userId: string
  list(): Promise<WorkspaceSessionDoc[]>
  /** 含墓碑；同步引擎需要看到本地删除 */
  listAll(): Promise<WorkspaceSessionDoc[]>
  put(doc: WorkspaceSessionDoc): Promise<void>
  remove(id: string): Promise<void>
  /** 含归档工作区；同步引擎据此判断会话归属 */
  listWorkspaces(): Promise<WorkspaceDoc[]>
  putWorkspace(doc: WorkspaceDoc): Promise<void>
  close(): void
}

function sortSessions(docs: WorkspaceSessionDoc[]) {
  return [...docs].sort((left, right) => right.updatedAt - left.updatedAt)
}

function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) throw new Error(result.error.message || '会话存储调用失败')
  return result.data
}

function bridge() {
  return desktopBridge() ?? undefined
}

/** 主进程 SQLite（workspace.db）支撑的会话库 */
class DesktopSessionStore implements WorkspaceSessionStore {
  readonly persistent = true
  readonly userId: string

  constructor(userId: string) {
    this.userId = userId
  }

  async list() {
    const desktop = bridge()
    if (!desktop) throw new Error('桌面会话存储不可用')
    return sortSessions(unwrap(await desktop.sessionList(this.userId)))
  }

  async listAll() {
    const desktop = bridge()
    if (!desktop) throw new Error('桌面会话存储不可用')
    return sortSessions(unwrap(await desktop.sessionListAll(this.userId)))
  }

  async listWorkspaces() {
    const desktop = bridge()
    if (!desktop) throw new Error('桌面会话存储不可用')
    return unwrap(await desktop.workspaceListDocs(this.userId))
  }

  async putWorkspace(doc: WorkspaceDoc) {
    if (doc.userId !== this.userId) throw new Error('Workspace session owner mismatch')
    const desktop = bridge()
    if (!desktop) throw new Error('桌面会话存储不可用')
    unwrap(await desktop.workspacePutDoc(this.userId, doc))
  }

  async put(doc: WorkspaceSessionDoc) {
    if (doc.userId !== this.userId) throw new Error('Workspace session owner mismatch')
    const desktop = bridge()
    if (!desktop) throw new Error('桌面会话存储不可用')
    unwrap(await desktop.sessionPut(doc))
  }

  async remove(id: string) {
    const desktop = bridge()
    if (!desktop) throw new Error('桌面会话存储不可用')
    unwrap(await desktop.sessionRemove(id, this.userId))
  }

  close() {}
}

/** 浏览器预览（dev:web）没有主进程时的临时存储 */
class MemorySessionStore implements WorkspaceSessionStore {
  readonly persistent = false
  readonly userId: string
  private readonly sessions = new Map<string, WorkspaceSessionDoc>()
  private readonly workspaces = new Map<string, WorkspaceDoc>()

  constructor(userId: string) {
    this.userId = userId
  }

  async list() {
    const docs = [...this.sessions.values()].filter((doc) => doc.deletedAt === null)
    return sortSessions(docs)
  }

  async listAll() {
    return sortSessions([...this.sessions.values()])
  }

  async listWorkspaces() {
    return [...this.workspaces.values()]
  }

  async putWorkspace(doc: WorkspaceDoc) {
    if (doc.userId !== this.userId) throw new Error('Workspace session owner mismatch')
    this.workspaces.set(doc.id, doc)
  }

  async put(doc: WorkspaceSessionDoc) {
    if (doc.userId !== this.userId) throw new Error('Workspace session owner mismatch')
    this.sessions.set(doc.id, doc)
  }

  async remove(id: string) {
    const doc = this.sessions.get(id)
    if (!doc || doc.userId !== this.userId) return
    const now = Date.now()
    this.sessions.set(id, {
      ...doc,
      deletedAt: now,
      updatedAt: now,
      revision: doc.revision + 1,
      sync: { ...doc.sync, state: doc.sync.state === 'local' ? 'local' : 'pending' },
    })
  }

  close() {}
}

export async function openWorkspaceSessionStore(userId: string): Promise<WorkspaceSessionStore> {
  const owner = userId.trim()
  if (!owner || !bridge()) return new MemorySessionStore(owner)
  return new DesktopSessionStore(owner)
}