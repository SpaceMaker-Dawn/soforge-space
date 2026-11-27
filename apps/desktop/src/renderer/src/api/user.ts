import { get, post, put, request } from './request'
import { apiPath } from './paths'
import type { WebsiteWorkCardDto } from './website'
import type {
  User,
  UserSettings,
  UserSecurity,
  UserStatistics,
  Achievement,
  PageResult,
  PageParams,
} from '@desktop/shared/types'
import type { components } from '@desktop/shared/types/schema'

type Schemas = components['schemas']

// 获取个人资料
export function getProfile(): Promise<User> {
  return get<User>(apiPath.profile)
}

// 更新个人资料
export function updateProfile(data: Partial<User>): Promise<User> {
  return put<User>(apiPath.profile, data)
}

// 获取显示设置
export function getSettings(): Promise<UserSettings> {
  return get<UserSettings>(apiPath.userSettings)
}

// 更新显示设置
export function updateSettings(data: Partial<UserSettings>): Promise<UserSettings> {
  return put<UserSettings>(apiPath.userSettings, data)
}

// 获取安全设置
export function getSecuritySettings(): Promise<UserSecurity> {
  return get<UserSecurity>(apiPath.userSecurity)
}

// 更新安全设置
export function updateSecuritySettings(data: Partial<UserSecurity>): Promise<UserSecurity> {
  return put<UserSecurity>(apiPath.userSecurity, data)
}

// 多因素认证：生成绑定密钥（返回 secret 与 otpauth URL）
/** 线上字段依据 openapi.json 的 MFASetupResponse */
export type MFASetupResult = Schemas['MFASetupResponse']

export function setupMFA(): Promise<MFASetupResult> {
  return post<MFASetupResult>(apiPath.userSecurityMfaSetup, {})
}

// 多因素认证：校验动态验证码并启用，返回一次性恢复码
/** 线上字段依据 openapi.json 的 MFAEnableResponse */
export type MFAEnableResult = Schemas['MFAEnableResponse']

export function enableMFA(code: string): Promise<MFAEnableResult> {
  return post<MFAEnableResult>(apiPath.userSecurityMfaEnable, { code })
}

// 多因素认证：用动态验证码或恢复码关闭
export function disableMFA(code: string): Promise<{ message: string }> {
  return post<{ message: string }>(apiPath.userSecurityMfaDisable, { code })
}

// 获取用户统计
export function getUserStatistics(): Promise<UserStatistics> {
  return get<UserStatistics>(apiPath.userStatistics)
}

// 获取成就列表
// 契约里 data 是裸数组（Array<AchievementResponse> | null），不是分页信封：分页参数后端不消费，保留只为不改调用方。
export function getAchievements(params?: PageParams): Promise<Achievement[] | null> {
  return get<Achievement[] | null>(apiPath.userAchievements, params)
}


// ---------- C 端个人中心：收藏 / 历史 / 关注（后端已就绪，前端接入） ----------

// 我的收藏（作品卡片分页，统一 list + pageSize 信封）
export function getFavorites(params?: PageParams): Promise<PageResult<WebsiteWorkCardDto>> {
  return get<PageResult<WebsiteWorkCardDto>>(apiPath.userFavorites, params)
}

// 浏览历史（含最近浏览时间与次数）
/** 线上字段依据 openapi.json 的 UserHistoryItemResponse */
export type HistoryItemDto = Schemas['UserHistoryItemResponse']

export function getHistory(params?: PageParams): Promise<PageResult<HistoryItemDto>> {
  return get<PageResult<HistoryItemDto>>(apiPath.userHistory, params)
}

// 我的关注（创作者分页）
/** 线上字段依据 openapi.json 的 UserFollowingItemResponse */
export type FollowingItemDto = Schemas['UserFollowingItemResponse']

export function getFollowing(params?: PageParams): Promise<PageResult<FollowingItemDto>> {
  return get<PageResult<FollowingItemDto>>(apiPath.userFollowing, params)
}

// 清空浏览历史（user/* 写操作走 profile:edit）
export function clearHistory(): Promise<{ message: string }> {
  return put<{ message: string }>(apiPath.userHistoryClear)
}

// 上传头像（multipart 字段名 file），返回 { avatarUrl }
export function updateAvatar(file: File): Promise<{ avatarUrl: string }> {
  const form = new FormData()
  form.append('file', file)
  return request<{ avatarUrl: string }>(apiPath.userAvatar, { method: 'PUT', body: form })
}

// 移除头像（清空 avatarUrl + 删除文件）
export function clearAvatar(): Promise<{ avatarUrl: string }> {
  return put<{ avatarUrl: string }>(apiPath.userAvatarClear)
}

/* ============ 通知偏好与访问密钥（1006） ============ */

/** 线上字段依据 openapi.json 的 UserNotificationSettingsResponse */
export type NotificationSettings = Schemas['UserNotificationSettingsResponse']

export function getNotificationSettings(): Promise<NotificationSettings> {
  return get<NotificationSettings>(apiPath.userNotificationSettings)
}

export function updateNotificationSettings(data: NotificationSettings): Promise<NotificationSettings> {
  return put<NotificationSettings>(apiPath.userNotificationSettings, data)
}

// 首次设置访问密钥时 oldAccessKey 传空串
export function updateAccessKey(oldKey: string, newKey: string): Promise<{ message: string }> {
  return put<{ message: string }>(apiPath.userAccessKey, { oldAccessKey: oldKey, newAccessKey: newKey })
}
