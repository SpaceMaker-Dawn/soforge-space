import { get, post, setToken, setRefreshToken, setUserInfo, clearToken } from './request'
import { apiPath } from './paths'
import type { User } from '@desktop/shared/types'
import type { components } from '@desktop/shared/types/schema'

type Schemas = components['schemas']

// 登录返回结果：mfaRequired 为 true 时 token 为空，要用 challengeToken 走MFA 校验；
// mfaEnrollmentRequired 表示策略要求绑定但账号尚未绑定，token 同样为空，需走 enrollmentToken 流程；
// recoveryCodes 只在绑定完成接口返回，是一次性明文恢复码。
/** 线上字段依据 openapi.json 的 LoginResponse */
export type LoginResult = Schemas['LoginResponse']

// 多因素认证注册：生成密钥（策略要求但账号未绑定）
export function enrollmentSetup(enrollmentToken: string): Promise<{ secret: string; otpauthUri: string }> {
  return post<{ secret: string; otpauthUri: string }>(apiPath.mfaEnrollSetup, {
    enrollmentToken,
  })
}

// 多因素认证注册：校验动态验证码，启用并直接返回登录结果
export function enrollmentComplete(enrollmentToken: string, code: string): Promise<LoginResult> {
  return post<LoginResult>(apiPath.mfaEnrollComplete, { enrollmentToken, code })
}

// MFA 登录校验：挑战令牌 + 动态验证码或恢复码
export function loginMfa(challengeToken: string, code: string): Promise<LoginResult> {
  return post<LoginResult>(apiPath.loginMfa, { challengeToken, code })
}

// 邮箱密码登录。
// rememberMe 是长效设备标记（原生 App、桌面端）：为 true 时服务端按长闲置窗口签发刷新令牌；
// 网页端与 PWA 不传，保持原有 168 小时窗口。
export function loginByEmail(email: string, password: string, rememberMe = false): Promise<LoginResult> {
  return post<LoginResult>(apiPath.login, { email, password, rememberMe })
}

export interface RefreshResult {
  token: string
  refreshToken: string
  expiresIn: number
}

/** 直连登录的续期：走业务服务转发的 /auth/refresh-token，不经过门户 OAuth2。
 * rememberMe 与登录一致：长效端在续期时保持（或升级）长效窗口，网页端与 PWA 不传。 */
export function refreshAccessToken(refreshToken: string, rememberMe = false): Promise<RefreshResult> {
  return post<RefreshResult>(apiPath.refreshToken, { refreshToken, rememberMe })
}

// 转换为 User 对象
export function loginResultToUser(result: LoginResult): User {
  return {
    id: result.userId,
    email: result.email,
    nickname: result.nickname,
    department: '',
    avatarUrl: result.avatarUrl || '',
    level: '',
    levelCode: '',
    role: result.role,
    vipLevel: 'none',
    vipExpireAt: 0,
    joinDate: 0,
    xp: 0,
    xpMax: 1000,
    xpInTier: 0,
    xpToNext: 0,
    nextLevel: '',
    emailVerified: true,
    createdAt: 0,
  }
}

// 处理登录成功，保存 token 和用户信息
export function handleLoginSuccess(result: LoginResult) {
  setToken(result.token)
  setRefreshToken(result.refreshToken ?? '')
  setUserInfo(loginResultToUser(result))
}

// 处理登出，清除本地存储
export function handleLogout() {
  clearToken()
}

// 检查是否已登录
export function isLoggedIn(): boolean {
  try {
    return !!localStorage.getItem('spaceforge_token')
  } catch {
    return false
  }
}

/* ============ 注册 / 邮箱验证码 / 重置密码 ============
   与 Android 端（S-00C 注册、S-00D 忘记密码）使用同一组接口与字段，
   差异只在 UI：端上是 Compose，这里是 web。 */

/** 后端统一返回 { message } 的接口 */
export interface MessageResult {
  message: string
}

/** 验证码场景：登录 / 注册 / 重置密码 */
export type EmailCodeScene = 'login' | 'register' | 'reset'

/**
 * 发送 6 位邮箱验证码。
 * 服务端 60s 节流（429），且防枚举：邮箱不存在（login/reset）、已存在（register）时同样返回成功。
 */
export function sendEmailCode(email: string, scene: EmailCodeScene): Promise<MessageResult> {
  return post<MessageResult>(apiPath.emailCodeSend, { email, scene })
}

// age 是年龄预填，实名认证后会被认证结果覆盖（0 或不传表示未提供）；
// emailCode 提供时一步完成注册并标记邮箱已验证。
/** 线上字段依据 openapi.json 的 RegisterInputBody */
export type RegisterPayload = Schemas['RegisterInputBody']

/** 注册策略响应 */
export type RegistrationPolicy = Schemas['RegistrationPolicyResponse']

export type RegistrationMode = 'closed' | 'invite' | 'open'

/** 未识别的服务端取值按 unknown 处理，客户端不得据此推断开放或关闭 */
export type RegistrationModeState = RegistrationMode | 'unknown'

export function registrationModeOf(value: string): RegistrationModeState {
  switch (value) {
    case 'closed':
    case 'invite':
    case 'open':
      return value
    default:
      return 'unknown'
  }
}

/** 读取公开注册策略；失败时由调用方进入 unknown 容错态 */
export function getRegistrationPolicy(): Promise<RegistrationPolicy> {
  return get<RegistrationPolicy>(apiPath.registrationPolicy)
}

/** 注册。带 emailCode 时一步完成，无需再走 verify-email */
// emailSent=false 表示账号已创建但验证邮件未发出，前端应提示可重发
export interface RegisterResult extends MessageResult {
  emailSent: boolean
}

export function register(payload: RegisterPayload): Promise<RegisterResult> {
  return post<RegisterResult>(apiPath.register, payload)
}

/** 重发验证邮件：邮箱不存在或已验证时服务端静默成功（防枚举） */
export function resendVerificationEmail(email: string): Promise<MessageResult> {
  return post<MessageResult>(apiPath.verifyEmailResend, { email })
}

/** 邮箱验证（不带验证码注册的老链路才需要） */
export function verifyEmail(email: string, token: string): Promise<MessageResult> {
  return post<MessageResult>(apiPath.verifyEmail, { email, token })
}

/** 发起重置：向邮箱发送重置令牌。服务端对不存在的邮箱静默成功（防枚举） */
export function forgotPassword(email: string): Promise<MessageResult> {
  return post<MessageResult>(apiPath.forgotPassword, { email })
}

/** 用邮件中的令牌（即 6 位验证码）重置密码 */
export function resetPassword(
  email: string,
  token: string,
  newPassword: string
): Promise<MessageResult> {
  return post<MessageResult>(apiPath.resetPassword, {
    email,
    token,
    newPassword,
  })
}
