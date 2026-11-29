import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { safeStorage } from 'electron'
import type { AuthLoadResult, AuthSession, AuthUser } from '@spaceforge/harness-protocol'

function text(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.slice(0, limit) : ''
}

function normalizeUser(value: unknown): AuthUser | null {
  if (!value || typeof value !== 'object') return null
  const user = value as Partial<AuthUser>
  const id = text(user.id, 128)
  const email = text(user.email, 320)
  if (!id || !email) return null
  return {
    id,
    email,
    nickname: text(user.nickname, 128),
    avatarUrl: text(user.avatarUrl, 2048),
    role: text(user.role, 32),
    levelCode: text(user.levelCode, 32),
    vipLevel: text(user.vipLevel, 32),
    vipExpireAt:
      typeof user.vipExpireAt === 'number' && Number.isFinite(user.vipExpireAt)
        ? Math.trunc(user.vipExpireAt)
        : -1,
  }
}

export function normalizeSession(value: unknown): AuthSession | null {
  if (!value || typeof value !== 'object') return null
  const session = value as Partial<AuthSession>
  const token = text(session.token, 8192)
  const refreshToken = text(session.refreshToken, 8192)
  const user = normalizeUser(session.user)
  if (!token || !user) return null
  return {
    token,
    refreshToken,
    expiresAt: typeof session.expiresAt === 'number' && Number.isFinite(session.expiresAt) ? session.expiresAt : 0,
    user,
  }
}

/**
 * 登录凭证只以 safeStorage 密文落盘；系统未提供安全存储时退化为仅本次运行有效，
 * 不把明文令牌写进任何文件。
 */
export class AuthStore {
  private session: AuthSession | null = null
  private persisted = false
  private readonly file: string

  constructor(userDataDir: string) {
    this.file = `${userDataDir}/auth.bin`
  }

  load(): AuthLoadResult {
    if (this.session) return { session: this.session, persisted: this.persisted }
    if (!existsSync(this.file) || !safeStorage.isEncryptionAvailable()) {
      return { session: null, persisted: false }
    }
    try {
      const encrypted = readFileSync(this.file)
      const session = normalizeSession(JSON.parse(safeStorage.decryptString(encrypted)))
      this.session = session
      this.persisted = Boolean(session)
      if (!session) this.clear()
      return { session, persisted: this.persisted }
    } catch {
      this.clear()
      return { session: null, persisted: false }
    }
  }

  /**
   * persist=false 只更新主进程内存中的当前会话。主进程 IPC 依赖该内存会话校验
   * 账号归属与会员身份；未勾选「保持登录」时不再把令牌写入磁盘。
   */
  save(value: unknown, persist = true): boolean {
    const session = normalizeSession(value)
    if (!session) throw new Error('登录会话格式不合法')
    if (!persist) {
      try {
        rmSync(this.file, { force: true })
      } catch (error) {
        throw new Error('清理旧登录凭证失败', { cause: error })
      }
      this.session = session
      this.persisted = false
      return false
    }
    if (!safeStorage.isEncryptionAvailable()) {
      this.session = session
      this.persisted = false
      return false
    }
    mkdirSync(dirname(this.file), { recursive: true })
    const temp = `${this.file}.tmp`
    try {
      writeFileSync(temp, safeStorage.encryptString(JSON.stringify(session)), { mode: 0o600 })
      renameSync(temp, this.file)
    } catch (error) {
      try {
        rmSync(temp, { force: true })
      } catch {
        // 清理失败不掩盖原始写入错误。
      }
      throw error
    }
    this.session = session
    this.persisted = true
    return true
  }

  currentUserId(): string | null {
    return this.session?.user.id ?? null
  }

  currentAccessToken(): string | null {
    return this.session?.token ?? null
  }

  clear() {
    this.session = null
    this.persisted = false
    try {
      rmSync(this.file, { force: true })
    } catch {
      // 文件被占用时下次启动会再次尝试清除，内存中的会话已失效
    }
  }
}
