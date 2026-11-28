import { get, post } from './request'
import { apiPath } from './paths'

/** 二维码状态：待扫描 / 已扫描待确认 / 已确认 / 已取消 */
export type QrcodeStatus = 'pending' | 'scanned' | 'confirmed' | 'canceled'

/** 签发结果（对应后端 QrcodeIssueResponse） */
export interface QrcodeIssue {
  code: string
  scene: string
  /** 写进二维码的内容：站点登录页 + 一次性 code */
  scanUrl: string
  expiresIn: number
  /** 毫秒时间戳，用于本地倒计时 */
  expiresAt: number
}

/** 扫码账号（对应后端 QrcodeUserResponse） */
export interface QrcodeUser {
  id: string
  nickname: string
  email: string
}

/** 轮询结果（对应后端 QrcodeStatusResponse） */
export interface QrcodeStatusResult {
  code: string
  scene: string
  status: QrcodeStatus
  expiresIn: number
  device: string
  ip: string
  location: string
  user?: QrcodeUser
  /** 令牌只在「已确认且未被领取」的第一次轮询里出现 */
  token?: string
  refreshToken?: string
  tokenExpiresIn?: number
}

/** 申请一枚官网登录二维码（公开接口） */
export function issueLoginQrcode(): Promise<QrcodeIssue> {
  return post<QrcodeIssue>(apiPath.qrcodeIssue, { scene: 'web_login' })
}

/** 轮询二维码状态（公开接口），过期时后端返回业务错误 */
export function fetchQrcodeStatus(code: string): Promise<QrcodeStatusResult> {
  return get<QrcodeStatusResult>(apiPath.qrcodeStatus, { code })
}

/** 扫码确认方：推进到已扫描并取设备/IP/位置 */
export interface QrcodePreview {
  status: QrcodeStatus
  device: string
  ip: string
  location: string
  expiresIn: number
}

/** 扫码确认方：预览桌面登录码 */
export function previewLoginQrcode(code: string): Promise<QrcodePreview> {
  return post<QrcodePreview>(apiPath.qrcodePreview, { code })
}

/** 扫码确认方：确认授权（令牌只给网页端领取） */
export function confirmLoginQrcode(code: string): Promise<{ message: string }> {
  return post<{ message: string }>(apiPath.qrcodeConfirm, { code })
}

/** 扫码确认方：取消授权 */
export function cancelLoginQrcode(code: string): Promise<{ message: string }> {
  return post<{ message: string }>(apiPath.qrcodeCancel, { code })
}
