/**
 * 内核服务契约（1068 I-03；B2 收口）。
 *
 * 这些接口是能力包与宿主之间的端口：能力包只依赖接口，宿主提供实现。
 * 只放最小字段，避免把工作台数据库或 Electron 类型泄漏进 packages。
 * store 的端口类型随消费方走（技能目录见 harness-runtime/skills.ts 的
 * HarnessSkillDatabase；IPC handler 面由宿主在 bindings 侧声明）。
 */

export interface AuthService {
  currentUserId(): string | null
  requireAccess(userId: string): { userId: string }
  /** 宿主 IPC 检测到账号切换后调用；经 cordis 事件广播给订阅插件（如取消在途运行）。 */
  notifyAccountChanged(previousUserId: string): void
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
    auth?: AuthService
    audit?: AuditService
    confirm?: ConfirmService
  }
}
