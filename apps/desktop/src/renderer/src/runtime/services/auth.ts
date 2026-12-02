import { configureApi } from '@core/api/request'
import { identityApi } from '@core/api/identity'
import type { User } from '@desktop/shared/types'
import type { AuthSession } from '@desktop/shared/ipc'
import type { LoginResult } from '@core/api/auth'
import type { SecureStore } from '@core'
import {
  applyRefreshedSession,
  mergeProfileIntoSession,
  sessionFromLogin,
  sessionIsExpired,
  sessionNeedsRefresh,
  userFromProfile,
} from '@core'
import { createAuthStore } from '../adapters/electron/auth-store'
import { createStore, type Store } from '../store'
import { sfConfig } from './app-config'

export { userFromProfile }

interface PermissionsPayload {
  permissions: string[] | null
  role?: string
}

export interface AuthState {
  session: AuthSession | null
  profile: User | null
  permissions: string[]
  persisted: boolean
}

const DEFAULT_API_BASE = 'https://api.krado.cn/api/v1'

function apiBase(): string {
  // 统一配置注入值优先（开发态由 config.local.yaml 决定是否指向远端）；未注入时回落
  // VITE_* 构建期变量、既有常量；开发态浏览器直跑（无宿主注入）再兜底同源代理。
  const injected = sfConfig()?.backend.apiBase?.trim()
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim()
  if (import.meta.env.DEV) {
    return (injected || '/api/v1').replace(/\/+$/, '')
  }
  return (injected || configured || DEFAULT_API_BASE).replace(/\/+$/, '')
}

/** 根服务：登录、刷新单飞、登出与令牌持久化 */
export class AuthService {
  readonly store: Store<AuthState>

  private expiredHandler: (() => void) | null = null
  private refreshing: { token: string; promise: Promise<boolean> } | null = null
  private ownerId: string | null = null
  private ownerGeneration = 0
  private readonly sessionListeners = new Set<(userId: string | null) => void>()

  constructor(private readonly secureStore: SecureStore = createAuthStore()) {
    this.store = createStore<AuthState>({
      session: null,
      profile: null,
      permissions: [],
      persisted: false,
    })
  }

  get state(): AuthState {
    return this.store.get()
  }

  private patch(next: Partial<AuthState>): void {
    this.store.set({ ...this.state, ...next })
  }

  onExpired(handler: () => void): void {
    this.expiredHandler = handler
  }

  /** 账号归属变化时通知运行时创建或销毁账号作用域；令牌轮换不触发 */
  onSessionChange(listener: (userId: string | null) => void): () => void {
    this.sessionListeners.add(listener)
    listener(this.ownerId)
    return () => {
      this.sessionListeners.delete(listener)
    }
  }

  private emitOwner(): void {
    const next = this.state.session?.user.id ?? null
    if (next === this.ownerId) return
    this.ownerId = next
    this.ownerGeneration += 1
    for (const listener of [...this.sessionListeners]) listener(next)
  }

  currentRole(): string {
    return this.state.profile?.role || this.state.session?.user.role || ''
  }

  initApi(): void {
    configureApi({
      baseURL: apiBase(),
      getToken: () => this.state.session?.token ?? null,
      onUnauthorized: (token) => {
        if (token !== (this.state.session?.token ?? null)) return
        void this.forgetSession(true)
        this.expiredHandler?.()
      },
      refreshToken: (token) => this.refreshSession(token),
    })
  }

  private isCurrentSession(session: AuthSession): boolean {
    const current = this.state.session
    return Boolean(
      current &&
      current.user.id === session.user.id &&
      current.token === session.token,
    )
  }

  async refreshSession(requestToken?: string | null): Promise<boolean> {
    const session = this.state.session
    if (!session?.refreshToken) return false
    if (requestToken !== undefined && requestToken !== session.token) return false
    if (!this.refreshing || this.refreshing.token !== session.token) {
      const current = { token: session.token, promise: Promise.resolve(false) }
      this.refreshing = current
      current.promise = (async () => {
        try {
          // 桌面端属于长效设备：续期时保持长闲置窗口（服务端对已升级会话不降级）。
          const result = await identityApi.refreshAccessToken(session.refreshToken)
          if (!this.isCurrentSession(session)) return false
          const refreshed = applyRefreshedSession(this.state.session!, result)
          this.patch({ session: refreshed })
          await this.syncSessionToStore(this.state.persisted)
          return Boolean(
            this.state.session?.user.id === refreshed.user.id &&
            this.state.session.token === refreshed.token,
          )
        } catch {
          return false
        } finally {
          if (this.refreshing === current) this.refreshing = null
        }
      })()
    }
    return this.refreshing.promise
  }

  private async syncSessionToStore(persist: boolean): Promise<void> {
    const session = this.state.session
    if (!session) return
    const persisted = await this.secureStore.save(session, persist)
    if (this.isCurrentSession(session)) this.patch({ persisted: persist && persisted })
  }

  private async forgetSession(clearDisk: boolean): Promise<void> {
    this.ownerGeneration += 1
    this.patch({ session: null, profile: null, permissions: [], persisted: false })
    if (clearDisk) await this.secureStore.clear()
    this.emitOwner()
  }

  private async refreshIdentity(): Promise<User> {
    const session = this.state.session
    if (!session) throw new Error('登录会话已失效')
    const generation = this.ownerGeneration
    const [profile, permissions] = await Promise.all([
      identityApi.getProfile(),
      identityApi.getPermissions().catch((): PermissionsPayload => ({ permissions: [] })),
    ])
    if (generation !== this.ownerGeneration || this.state.session?.user.id !== session.user.id) {
      throw new Error('账号已切换，已丢弃上一账号的资料')
    }
    this.patch({ profile, permissions: permissions.permissions ?? [] })
    this.patch({
      session: mergeProfileIntoSession(this.state.session!, profile, permissions.role || ''),
    })
    await this.syncSessionToStore(this.state.persisted)
    return profile
  }

  async loadPersistedSession(): Promise<AuthSession | null> {
    const generation = this.ownerGeneration
    const loaded = await this.secureStore.load()
    if (generation !== this.ownerGeneration || !loaded.session) return null
    if (this.state.session && !this.isCurrentSession(loaded.session)) return null
    this.patch({ session: loaded.session, persisted: loaded.persisted })
    this.emitOwner()
    if (sessionNeedsRefresh(loaded.session)) {
      const refreshed = await this.refreshSession()
      if (this.state.session?.user.id !== loaded.session.user.id) return null
      if (!refreshed && !this.isCurrentSession(loaded.session)) return null
      if (!refreshed && sessionIsExpired(this.state.session!)) {
        await this.forgetSession(true)
        return null
      }
    }
    return this.state.session
  }

  async restoreIdentity(): Promise<void> {
    if (!this.state.session) return
    await this.refreshIdentity()
  }

  async signIn(result: LoginResult, keepLogin: boolean): Promise<void> {
    if (!result.token) throw new Error('登录响应缺少令牌')
    const session = sessionFromLogin(result)
    const persisted = keepLogin ? await this.secureStore.save(session, true) : false
    if (!persisted) {
      // 不保持登录时仍把会话留在主进程内存，确保工作台 IPC 能校验当前账号与会员身份。
      await this.secureStore.clear()
      await this.secureStore.save(session, false)
    }
    this.patch({ session, persisted })
    this.emitOwner()
    await this.refreshIdentity()
  }

  login(email: string, password: string): Promise<LoginResult> {
    // 桌面端与手机端一样按长效认证签发；网页端与 PWA 保持原有窗口。
    return identityApi.loginByEmail(email, password)
  }

  loginMfa(challengeToken: string, code: string): Promise<LoginResult> {
    return identityApi.loginMfa(challengeToken, code)
  }

  enrollmentSetup(enrollmentToken: string): Promise<{ secret: string; otpauthUri: string }> {
    return identityApi.enrollmentSetup(enrollmentToken)
  }

  enrollmentComplete(enrollmentToken: string, code: string): Promise<LoginResult> {
    return identityApi.enrollmentComplete(enrollmentToken, code)
  }

  async logout(): Promise<void> {
    const refreshToken = this.state.session?.refreshToken
    const logoutRequest = refreshToken
      ? identityApi.logout(refreshToken).catch(() => null)
      : Promise.resolve()
    await this.forgetSession(true)
    await logoutRequest
  }

  profileStorageUser(): {
    id: string
    email: string
    nickname: string
    avatarUrl: string
    role: string
    level: string
    levelCode: string
    vipLevel: string
    vipExpireAt: number
  } | null {
    const session = this.state.session
    if (!session) return null
    return {
      id: session.user.id,
      email: session.user.email,
      nickname: session.user.nickname,
      avatarUrl: session.user.avatarUrl,
      role: this.currentRole(),
      level: this.state.profile?.level || '',
      levelCode: this.state.profile?.levelCode || session.user.levelCode,
      vipLevel: this.state.profile?.vipLevel || session.user.vipLevel,
      vipExpireAt: this.state.profile?.vipExpireAt ?? session.user.vipExpireAt,
    }
  }
}

export const authService = new AuthService()
export const authStore = authService.store

export function onAuthExpired(handler: () => void): void {
  authService.onExpired(handler)
}

export function currentRole(): string {
  return authService.currentRole()
}

export function initApi(): void {
  authService.initApi()
}

export function loadPersistedSession(): Promise<AuthSession | null> {
  return authService.loadPersistedSession()
}

export function restoreIdentity(): Promise<void> {
  return authService.restoreIdentity()
}

export function signIn(result: LoginResult, keepLogin: boolean): Promise<void> {
  return authService.signIn(result, keepLogin)
}

export function login(email: string, password: string): Promise<LoginResult> {
  return authService.login(email, password)
}

export function loginMfa(challengeToken: string, code: string): Promise<LoginResult> {
  return authService.loginMfa(challengeToken, code)
}

export function enrollmentSetup(enrollmentToken: string): Promise<{ secret: string; otpauthUri: string }> {
  return authService.enrollmentSetup(enrollmentToken)
}

export function enrollmentComplete(enrollmentToken: string, code: string): Promise<LoginResult> {
  return authService.enrollmentComplete(enrollmentToken, code)
}

export function logout(): Promise<void> {
  return authService.logout()
}

export function profileStorageUser(): ReturnType<AuthService['profileStorageUser']> {
  return authService.profileStorageUser()
}