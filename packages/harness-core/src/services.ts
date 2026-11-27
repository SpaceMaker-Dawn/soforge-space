/**
 * 内核服务契约（1068 I-03）。
 *
 * 这些接口是能力包与宿主之间的端口：能力包只依赖接口，宿主提供实现。
 * 只放最小字段，避免把工作台数据库或 Electron 类型泄漏进 packages。
 */

export interface SkillBinding {
  skillId: string
  enabled: boolean
  updatedAt: number
}

export type CustomSkillParamKind = 'number' | 'text' | 'boolean' | 'image'

export interface CustomSkillParam {
  id: string
  kind: CustomSkillParamKind
  label: string
  min?: number
  max?: number
  step?: number
  suggestions?: readonly string[]
}

export interface CustomSkillBinding {
  skillId: string
  name: string
  description: string
  enabled: boolean
  acceptsReference: boolean
  params: readonly CustomSkillParam[]
  updatedAt: number
}

export interface StoreService {
  listSkillBindings(ownerId: string): readonly SkillBinding[]
  listCustomSkills(ownerId: string): readonly CustomSkillBinding[]
  /** 由宿主决定是否真正关闭底层存储；能力包不得假设它会落盘。 */
  close(): void
}

export interface AuthService {
  currentUserId(): string | null
  requireAccess(userId: string): { userId: string }
}

export type HarnessRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export interface HarnessAuditEntry {
  time: string
  client: string
  tool: string
  skillId?: string
  runId?: string
  confirmation?: 'allowed' | 'denied'
  status?: HarnessRunStatus
  errorCode?: string
}

export interface AuditService {
  /** 尽力写入；失败只记录，不阻断调用。 */
  write(entry: HarnessAuditEntry): void
  /** 必须写入；失败时调用方应拒绝执行。 */
  writeRequired(entry: HarnessAuditEntry): void
}

export interface ConfirmationRequest {
  client: string
  skillId: string
  skillName: string
  prompt: string
  count: number
  ratio: string
  seed: string
  steps: number
  cfg: string
  referenceName?: string
  referenceBytes?: number
}

export interface ConfirmService {
  request(request: ConfirmationRequest): Promise<boolean>
}

declare module 'cordis' {
  interface Context {
    store?: StoreService
    auth?: AuthService
    audit?: AuditService
    confirm?: ConfirmService
  }
}
