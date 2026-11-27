import type { AuthSession, AuthUser } from '@desktop/shared/ipc'

export const SESSION_REFRESH_SKEW_MS = 30_000

export function sessionNeedsRefresh(session: AuthSession, now = Date.now()): boolean {
  return Boolean(session.expiresAt && session.expiresAt <= now + SESSION_REFRESH_SKEW_MS)
}

export function sessionIsExpired(session: AuthSession, now = Date.now()): boolean {
  return Boolean(session.expiresAt && session.expiresAt <= now)
}

export interface RefreshPayload {
  token: string
  refreshToken?: string
  expiresIn: number
}

export function applyRefreshedSession(
  session: AuthSession,
  payload: RefreshPayload,
  now = Date.now(),
): AuthSession {
  return {
    ...session,
    token: payload.token,
    refreshToken: payload.refreshToken || session.refreshToken,
    expiresAt: now + Math.max(0, payload.expiresIn) * 1000,
  }
}

export interface LoginPayload {
  token: string
  refreshToken?: string
  expiresIn: number
  userId: string
  email: string
  nickname: string
  avatarUrl?: string
  role?: string
}

export function sessionFromLogin(payload: LoginPayload, now = Date.now()): AuthSession {
  return {
    token: payload.token,
    refreshToken: payload.refreshToken || '',
    expiresAt: now + Math.max(0, payload.expiresIn) * 1000,
    user: {
      id: payload.userId,
      email: payload.email,
      nickname: payload.nickname,
      avatarUrl: payload.avatarUrl || '',
      role: payload.role || '',
      levelCode: '',
      vipLevel: '',
      vipExpireAt: -1,
    },
  }
}

export interface ProfileLike {
  id: string
  email: string
  nickname: string
  avatarUrl?: string
  role?: string
  levelCode?: string
  vipLevel?: string
  vipExpireAt?: number
}

export function userFromProfile(profile: ProfileLike): AuthUser {
  return {
    id: profile.id,
    email: profile.email,
    nickname: profile.nickname,
    avatarUrl: profile.avatarUrl || '',
    role: profile.role || '',
    levelCode: profile.levelCode || '',
    vipLevel: profile.vipLevel || '',
    vipExpireAt:
      typeof profile.vipExpireAt === 'number' && Number.isFinite(profile.vipExpireAt)
        ? Math.trunc(profile.vipExpireAt)
        : -1,
  }
}

/** 个人资料刷新后回填会话快照；权限角色优先于资料里的角色 */
export function mergeProfileIntoSession(
  session: AuthSession,
  profile: ProfileLike,
  permissionRole = '',
): AuthSession {
  return {
    ...session,
    user: {
      ...userFromProfile(profile),
      role: permissionRole || profile.role || session.user.role,
    },
  }
}
