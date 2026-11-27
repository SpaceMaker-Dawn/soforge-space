import type {
  WorkspacePatch,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from '@desktop/shared/workspace'
import type { WorkspaceOutputSaved } from '@desktop/shared/ipc'
import { lastSessionKey, lastWorkspaceKey } from '../domain/prefs'
import { DesktopError } from '../errors'
import type { KeyValueStore } from '../ports/key-value-store'
import type { WorkspaceOutputInput } from '../ports/session-repository'
import type { GenerationCoordinator, GenerationStartInput, GenerationStartResult } from './generation-coordinator'
import type { SessionService } from './session-service'
import type { SkillService } from './skill-service'
import { createStateSubject } from './state'

export interface WorkspaceServiceState {
  ownerId: string | null
  workspaces: WorkspaceRecord[]
  sessions: WorkspaceSessionDoc[]
  activeWorkspaceId: string | null
  activeSessionId: string | null
  runningSessionIds: string[]
}

export interface WorkspaceLoadOptions {
  restoreLastSession?: boolean
}

interface WorkspaceServiceDeps {
  sessions: SessionService
  skills: SkillService
  coordinator: GenerationCoordinator
  store: KeyValueStore
}

/** 工作台用例：账号装载、当前工作区/会话选择与生成编排入口 */
export class WorkspaceService {
  private ownerId: string | null = null
  private activeWorkspaceId: string | null = null
  private activeSessionId: string | null = null
  private loadToken = 0
  private readonly subject
  private readonly unsubscribe: Array<() => void> = []

  constructor(private readonly deps: WorkspaceServiceDeps) {
    this.subject = createStateSubject<WorkspaceServiceState>(() => this.snapshot())
    this.unsubscribe.push(
      deps.sessions.subscribe(() => this.subject.publish()),
      deps.skills.subscribe(() => this.subject.publish()),
      deps.coordinator.subscribe(() => this.subject.publish()),
    )
  }

  getState(): WorkspaceServiceState {
    return this.subject.getState()
  }

  subscribe(listener: (state: WorkspaceServiceState) => void): () => void {
    return this.subject.subscribe(listener)
  }

  dispose(): void {
    for (const off of this.unsubscribe.splice(0)) off()
  }

  private snapshot(): WorkspaceServiceState {
    const sessions = this.deps.sessions.getState()
    return {
      ownerId: this.ownerId,
      workspaces: sessions.workspaces,
      sessions: sessions.sessions,
      activeWorkspaceId: this.activeWorkspaceId,
      activeSessionId: this.activeSessionId,
      runningSessionIds: this.deps.coordinator
        .getState()
        .runs.filter((run) => run.status === 'running')
        .map((run) => run.sessionId),
    }
  }

  async load(userId: string, options: WorkspaceLoadOptions = {}): Promise<void> {
    const token = ++this.loadToken
    this.ownerId = userId
    this.activeWorkspaceId = null
    this.activeSessionId = null
    this.subject.publish()
    await Promise.all([this.deps.sessions.load(userId), this.deps.skills.load(userId)])
    if (token !== this.loadToken) return

    const { workspaces } = this.deps.sessions.getState()
    const known = new Set(workspaces.map((item) => item.id))
    const stored = this.storeGet(lastWorkspaceKey(userId))
    const workspaceId = stored && known.has(stored) ? stored : workspaces[0]?.id ?? null
    this.activeWorkspaceId = workspaceId
    this.persist(lastWorkspaceKey(userId), workspaceId)

    if (options.restoreLastSession !== false) {
      const lastId = this.storeGet(lastSessionKey(userId))
      const session = this.deps.sessions.getSession(lastId)
      if (
        session &&
        session.workspaceId === workspaceId &&
        this.deps.coordinator.getRun(session.id)?.status !== 'running'
      ) {
        this.activeSessionId = session.id
      }
    }
    this.subject.publish()
  }

  selectWorkspace(id: string): boolean {
    const workspace = this.deps.sessions.getWorkspace(id)
    if (!workspace || !this.ownerId) return false
    this.activeWorkspaceId = workspace.id
    this.persist(lastWorkspaceKey(this.ownerId), workspace.id)
    const session = this.deps.sessions.getSession(this.activeSessionId)
    if (session && session.workspaceId !== workspace.id) this.activeSessionId = null
    this.subject.publish()
    return true
  }

  selectSession(id: string): boolean {
    const session = this.deps.sessions.getSession(id)
    if (!session || !this.ownerId) return false
    this.activeWorkspaceId = session.workspaceId
    this.activeSessionId = session.id
    this.persist(lastWorkspaceKey(this.ownerId), session.workspaceId)
    this.persist(lastSessionKey(this.ownerId), session.id)
    this.subject.publish()
    return true
  }

  async createWorkspace(): Promise<WorkspaceRecord | null> {
    const ownerId = this.requireOwner()
    const record = await this.deps.sessions.addWorkspace(ownerId)
    if (!record) return null
    this.activeWorkspaceId = record.id
    this.activeSessionId = null
    this.persist(lastWorkspaceKey(ownerId), record.id)
    this.subject.publish()
    return record
  }

  updateWorkspace(id: string, patch: WorkspacePatch): Promise<WorkspaceRecord> {
    return this.deps.sessions.updateWorkspace(this.requireOwner(), id, patch)
  }

  async archiveWorkspace(id: string): Promise<void> {
    const ownerId = this.requireOwner()
    await this.deps.sessions.archiveWorkspace(ownerId, id)
    if (this.activeWorkspaceId !== id) return
    const next = this.deps.sessions.getState().workspaces[0] ?? null
    this.activeWorkspaceId = next?.id ?? null
    const session = this.deps.sessions.getSession(this.activeSessionId)
    if (!next || !session || session.workspaceId !== next.id) this.activeSessionId = null
    this.persist(lastWorkspaceKey(ownerId), next?.id ?? null)
    this.subject.publish()
  }

  async openSession(doc: WorkspaceSessionDoc): Promise<void> {
    await this.deps.sessions.saveSession(doc)
    this.selectSession(doc.id)
  }

  async removeSession(id: string): Promise<void> {
    const ownerId = this.requireOwner()
    await this.deps.sessions.deleteSession(ownerId, id)
    if (this.activeSessionId === id) {
      this.activeSessionId = null
      this.persist(lastSessionKey(ownerId), null)
    }
    this.subject.publish()
  }

  saveOutput(input: WorkspaceOutputInput): Promise<WorkspaceOutputSaved> {
    return this.deps.sessions.saveOutput(input)
  }

  startGeneration(input: GenerationStartInput): GenerationStartResult {
    this.requireOwner()
    if (!this.deps.sessions.getSession(input.sessionId)) {
      throw new DesktopError('unknown', `未知会话：${input.sessionId}`)
    }
    const result = this.deps.coordinator.start(input)
    this.subject.publish()
    return result
  }

  stopGeneration(): boolean {
    if (!this.activeSessionId) return false
    return this.deps.coordinator.stop(this.activeSessionId)
  }

  reset(): void {
    this.loadToken += 1
    this.ownerId = null
    this.activeWorkspaceId = null
    this.activeSessionId = null
    this.deps.coordinator.reset()
    this.deps.skills.reset()
    this.deps.sessions.reset()
    this.subject.publish()
  }

  private requireOwner(): string {
    if (!this.ownerId) throw new DesktopError('session-owner-mismatch', '工作台尚未装载账号')
    return this.ownerId
  }

  private storeGet(key: string): string | null {
    const value = this.deps.store.get<string>(key)
    return typeof value === 'string' && value ? value : null
  }

  private persist(key: string, value: string | null): void {
    if (value) this.deps.store.set(key, value)
    else this.deps.store.remove(key)
  }
}
