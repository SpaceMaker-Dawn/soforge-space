import type {
  WorkspacePatch,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from '@desktop/shared/workspace'
import { DesktopError } from '../errors'
import { isLiveSessionDoc, sortSessionDocs, sortWorkspaces } from '../domain/session'
import type { SessionRepository, WorkspaceOutputInput } from '../ports/session-repository'
import type { WorkspaceOutputSaved } from '@desktop/shared/ipc'
import { createStateSubject } from './state'

export interface SessionServiceState {
  ownerId: string | null
  workspaces: WorkspaceRecord[]
  sessions: WorkspaceSessionDoc[]
  ready: boolean
}

/** 会话存档用例：按账号装载工作区与会话，负责软删后的本地收敛；revision 由调用方维护 */
export class SessionService {
  private ownerId: string | null = null
  private workspaces: WorkspaceRecord[] = []
  private sessions: WorkspaceSessionDoc[] = []
  private ready = false
  private loadToken = 0
  private readonly subject

  constructor(private readonly repo: SessionRepository) {
    this.subject = createStateSubject<SessionServiceState>(() => this.snapshot())
  }

  getState(): SessionServiceState {
    return this.subject.getState()
  }

  subscribe(listener: (state: SessionServiceState) => void): () => void {
    return this.subject.subscribe(listener)
  }

  private snapshot(): SessionServiceState {
    return {
      ownerId: this.ownerId,
      workspaces: [...this.workspaces],
      sessions: [...this.sessions],
      ready: this.ready,
    }
  }

  async load(userId: string): Promise<void> {
    const token = ++this.loadToken
    this.ownerId = userId
    this.workspaces = []
    this.sessions = []
    this.ready = false
    this.subject.publish()
    const [workspaces, sessions] = await Promise.all([
      this.repo.listWorkspaces(userId),
      this.repo.listSessions(userId),
    ])
    if (token !== this.loadToken) return
    this.workspaces = sortWorkspaces(workspaces)
    this.sessions = sortSessionDocs(sessions.filter(isLiveSessionDoc))
    this.ready = true
    this.subject.publish()
  }

  getWorkspace(id: string | null): WorkspaceRecord | null {
    if (!id) return null
    return this.workspaces.find((item) => item.id === id) ?? null
  }

  getSession(id: string | null): WorkspaceSessionDoc | null {
    if (!id) return null
    return this.sessions.find((item) => item.id === id) ?? null
  }

  private assertOwner(userId: string): void {
    if (!this.ownerId || this.ownerId !== userId) {
      throw new DesktopError('session-owner-mismatch', '会话不属于当前账号')
    }
  }

  async saveSession(doc: WorkspaceSessionDoc): Promise<void> {
    this.assertOwner(doc.userId)
    await this.repo.putSession(doc)
    this.sessions = sortSessionDocs([
      ...this.sessions.filter((item) => item.id !== doc.id),
      doc,
    ])
    this.subject.publish()
  }

  async deleteSession(userId: string, id: string): Promise<void> {
    this.assertOwner(userId)
    await this.repo.removeSession(userId, id)
    this.sessions = this.sessions.filter((item) => item.id !== id)
    this.subject.publish()
  }

  async addWorkspace(userId: string): Promise<WorkspaceRecord | null> {
    this.assertOwner(userId)
    const record = await this.repo.addWorkspace(userId)
    if (!record) return null
    this.workspaces = sortWorkspaces([
      ...this.workspaces.filter((item) => item.id !== record.id),
      record,
    ])
    this.subject.publish()
    return record
  }

  async updateWorkspace(
    userId: string,
    id: string,
    patch: WorkspacePatch,
  ): Promise<WorkspaceRecord> {
    this.assertOwner(userId)
    const record = await this.repo.updateWorkspace(userId, id, patch)
    this.workspaces = sortWorkspaces(
      this.workspaces.map((item) => (item.id === record.id ? record : item)),
    )
    this.subject.publish()
    return record
  }

  async archiveWorkspace(userId: string, id: string): Promise<void> {
    this.assertOwner(userId)
    await this.repo.archiveWorkspace(userId, id)
    this.workspaces = this.workspaces.filter((item) => item.id !== id)
    this.subject.publish()
  }

  saveOutput(input: WorkspaceOutputInput): Promise<WorkspaceOutputSaved> {
    return this.repo.saveOutput(input)
  }

  putThumbnail(dataUrl: string) {
    return this.repo.putThumbnail(dataUrl)
  }

  reset(): void {
    this.loadToken += 1
    this.ownerId = null
    this.workspaces = []
    this.sessions = []
    this.ready = false
    this.subject.publish()
  }
}
