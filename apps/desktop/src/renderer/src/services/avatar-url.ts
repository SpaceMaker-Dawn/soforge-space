import { resolveMediaUrl } from '@core/api/media'

function originOf(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''
  try {
    return new URL(trimmed).origin
  } catch {
    return ''
  }
}

/**
 * 账号头像地址归一化：
 * - 后端返回的 /files/... 是相对于账号 API 的媒体路径；
 * - 桌面成品没有 HTTP 同源上下文，不能直接交给 app:// 协议解析；
 * - 显式配置 mediaBase 时优先使用，否则回落到账号 API 的 origin。
 */
export function resolveAccountAvatarUrl(
  avatarUrl: string,
  mediaBase: string,
  accountApiBase: string,
): string {
  const raw = avatarUrl.trim()
  if (!raw) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw
  if (raw.startsWith('//')) {
    const protocol = accountApiBase.trim().startsWith('http://') ? 'http:' : 'https:'
    return `${protocol}${raw}`
  }
  const base = (mediaBase.trim() || originOf(accountApiBase)).replace(/\/+$/, '')
  const normalized = raw.startsWith('files/') ? `/${raw}` : raw
  return resolveMediaUrl(normalized, base)
}
