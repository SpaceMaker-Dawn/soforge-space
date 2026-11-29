import { get, post } from './request'
import { apiPath } from './paths'
import type { User } from '../types'
import type { LoginResult, RefreshResult } from './auth'
import type { QrcodeIssue, QrcodeStatusResult } from './qrcode'

export type { LoginResult, RefreshResult } from './auth'
export type { QrcodeIssue, QrcodeStatusResult } from './qrcode'

export const IDENTITY_API_BASE = 'https://api.krado.cn/api/v1'

interface PermissionsPayload {
  permissions: string[] | null
  role?: string
}

const identityUrl = (path: string): string => `${IDENTITY_API_BASE}${path}`

export const identityApi = {
  loginByEmail(email: string, password: string): Promise<LoginResult> {
    return post<LoginResult>(identityUrl(apiPath.login), { email, password, rememberMe: true })
  },

  loginMfa(challengeToken: string, code: string): Promise<LoginResult> {
    return post<LoginResult>(identityUrl(apiPath.loginMfa), { challengeToken, code })
  },

  enrollmentSetup(enrollmentToken: string): Promise<{ secret: string; otpauthUri: string }> {
    return post(identityUrl(apiPath.mfaEnrollSetup), { enrollmentToken })
  },

  enrollmentComplete(enrollmentToken: string, code: string): Promise<LoginResult> {
    return post<LoginResult>(identityUrl(apiPath.mfaEnrollComplete), { enrollmentToken, code })
  },

  refreshAccessToken(refreshToken: string): Promise<RefreshResult> {
    return post<RefreshResult>(identityUrl(apiPath.refreshToken), { refreshToken, rememberMe: true })
  },

  logout(refreshToken: string): Promise<unknown> {
    return post(identityUrl('/auth/logout'), { refreshToken })
  },

  getProfile(): Promise<User> {
    return get<User>(identityUrl(apiPath.profile))
  },

  getPermissions(): Promise<PermissionsPayload> {
    return get<PermissionsPayload>(identityUrl(apiPath.myPermissions))
  },

  issueLoginQrcode(): Promise<QrcodeIssue> {
    return post<QrcodeIssue>(identityUrl(apiPath.qrcodeIssue), { scene: 'web_login' })
  },

  fetchQrcodeStatus(code: string): Promise<QrcodeStatusResult> {
    return get<QrcodeStatusResult>(identityUrl(apiPath.qrcodeStatus), { code })
  },
}
