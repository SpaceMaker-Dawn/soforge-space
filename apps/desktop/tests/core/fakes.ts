import type { ComfyImageRef } from '@desktop/shared/ipc'
import type {
  CustomSkillRecord,
  SkillConfig,
  WorkspaceFileSource,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from '@desktop/shared/workspace'
import type {
  Clock,
  ComfyGateway,
  ComfyRunHandlers,
  ComfyRunInput,
  ComfyRunResult,
  IdGenerator,
  KeyValueStore,
  SessionRepository,
  WorkspaceOutputInput,
} from '@/core'

export class FakeClock implements Clock {
  time = 1_000_000
  mono = 0
  sleeps: number[] = []

  now(): number {
    return this.time
  }

  mark(): number {
    return this.mono
  }

  async sleep(ms: number): Promise<void> {
    this.sleeps.push(ms)
    this.time += ms
    this.mono += ms
  }

  advance(ms: number): void {
    this.time += ms
    this.mono += ms
  }
}

export class FakeIds implements IdGenerator {
  private count = 0

  next(): string {
    this.count += 1
    return `id-${this.count}`
  }
}

export class MemoryKeyValueStore implements KeyValueStore {
  readonly values = new Map<string, unknown>()

  get<T>(key: string): T | null {
    return (this.values.get(key) as T | undefined) ?? null
  }

  set<T>(key: string, value: T): void {
    this.values.set(key, value)
  }

  remove(key: string): void {
    this.values.delete(key)
  }
}

export function sessionDoc(
  id: string,
  workspaceId: string,
  overrides: Partial<WorkspaceSessionDoc> = {},
): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id,
    userId: 'u1',
    workspaceId,
    skill: 't2i',
    title: id,
    cover: null,
    imageCount: 0,
    messages: [],
    createdAt: 1,
    updatedAt: 1,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    ...overrides,
  }
}

export function workspaceRecord(
  id: string,
  overrides: Partial<WorkspaceRecord> = {},
): WorkspaceRecord {
  return {
    id,
    remoteId: id,
    name: id,
    path: `/tmp/${id}`,
    icon: 'i-folder',
    color: '#fff',
    pinned: false,
    archived: false,
    isDefault: false,
    createdAt: 1,
    updatedAt: 1,
    revision: 0,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    lastOpenedAt: null,
    ...overrides,
  }
}

export class MemorySessionRepository implements SessionRepository {
  readonly workspaces = new Map<string, WorkspaceRecord[]>()
  readonly sessions = new Map<string, WorkspaceSessionDoc[]>()
  readonly skills = new Map<string, SkillConfig[]>()
  readonly customSkills = new Map<string, CustomSkillRecord[]>()
  readonly outputs: WorkspaceOutputInput[] = []
  readonly puts: WorkspaceSessionDoc[] = []
  readonly removed: Array<{ userId: string; id: string }> = []
  failList: Error | null = null

  seedWorkspace(userId: string, record: WorkspaceRecord): void {
    this.workspaces.set(userId, [...(this.workspaces.get(userId) ?? []), record])
  }

  addSession(userId: string, doc: WorkspaceSessionDoc): void {
    this.sessions.set(userId, [...(this.sessions.get(userId) ?? []), doc])
  }

  async listWorkspaces(userId: string): Promise<WorkspaceRecord[]> {
    if (this.failList) throw this.failList
    return [...(this.workspaces.get(userId) ?? [])]
  }

  async addWorkspace(userId: string): Promise<WorkspaceRecord | null> {
    const record = workspaceRecord(`w-new-${userId}`)
    this.workspaces.set(userId, [...(this.workspaces.get(userId) ?? []), record])
    return record
  }

  async updateWorkspace(
    userId: string,
    id: string,
    patch: Partial<WorkspaceRecord>,
  ): Promise<WorkspaceRecord> {
    const list = [...(this.workspaces.get(userId) ?? [])]
    const index = list.findIndex((item) => item.id === id)
    if (index < 0) throw new Error('workspace not found')
    list[index] = { ...list[index]!, ...patch }
    this.workspaces.set(userId, list)
    return list[index]!
  }

  async archiveWorkspace(userId: string, id: string): Promise<void> {
    this.workspaces.set(
      userId,
      (this.workspaces.get(userId) ?? []).filter((item) => item.id !== id),
    )
  }

  async listSessions(userId: string): Promise<WorkspaceSessionDoc[]> {
    if (this.failList) throw this.failList
    return [...(this.sessions.get(userId) ?? [])]
  }

  async putSession(doc: WorkspaceSessionDoc): Promise<void> {
    this.puts.push(doc)
  }

  async removeSession(userId: string, id: string): Promise<void> {
    this.removed.push({ userId, id })
  }

  async saveOutput(input: WorkspaceOutputInput) {
    this.outputs.push(input)
    return { workspaceId: input.workspaceId, relPath: `out/${input.name}.png` }
  }

  async putThumbnail() {
    return { ref: 'thumb', bytes: 1, reused: false }
  }

  async listSkills(userId: string): Promise<SkillConfig[]> {
    return [...(this.skills.get(userId) ?? [])]
  }

  async putSkill(userId: string, config: SkillConfig): Promise<void> {
    this.skills.set(userId, [...(this.skills.get(userId) ?? []), config])
  }

  async listCustomSkills(userId: string): Promise<CustomSkillRecord[]> {
    return [...(this.customSkills.get(userId) ?? [])]
  }

  async putCustomSkill(userId: string, record: CustomSkillRecord): Promise<void> {
    this.customSkills.set(userId, [...(this.customSkills.get(userId) ?? []), record])
  }

  async deleteCustomSkill(userId: string, skillId: string): Promise<void> {
    this.customSkills.set(
      userId,
      (this.customSkills.get(userId) ?? []).filter((item) => item.skillId !== skillId),
    )
  }
}

interface PendingRun {
  endpoint: string
  input: ComfyRunInput
  handlers: ComfyRunHandlers
  resolve(result: ComfyRunResult): void
  reject(error: unknown): void
}

export class FakeComfyGateway implements ComfyGateway {
  readonly runs: PendingRun[] = []
  readonly stopped: string[] = []
  uploadFails = false
  stopFails = false

  async probe() {
    return { online: true, latencyMs: 1 }
  }

  async upload(_endpoint: string, file: WorkspaceFileSource): Promise<ComfyImageRef> {
    if (this.uploadFails) throw new Error('upload failed')
    return { filename: `upload-${file.name}` }
  }

  run(endpoint: string, input: ComfyRunInput, handlers: ComfyRunHandlers = {}): Promise<ComfyRunResult> {
    return new Promise((resolve, reject) => {
      this.runs.push({ endpoint, input, handlers, resolve, reject })
    })
  }

  async stop(_endpoint: string, promptId: string): Promise<void> {
    this.stopped.push(promptId)
    if (this.stopFails) throw new Error('stop failed')
  }

  viewUrl(image: ComfyImageRef): string {
    return `sf-media://${image.filename}`
  }

  pending(index = 0): PendingRun {
    const run = this.runs[index]
    if (!run) throw new Error(`missing pending run ${index}`)
    return run
  }
}

export async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0))
}
