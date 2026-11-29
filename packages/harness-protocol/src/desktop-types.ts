/**
 * 客户端-宿主信封与工作台数据词表（B12 自包含化）。
 *
 * 这些类型是形态无关的客户端词表：桌面 IPC 投影（apps/desktop/src/shared/ipc.ts）
 * 从这里 re-export，未来 Web/CLI/移动客户端直接复用本文件。
 * 协议级类型（HarnessInvokeArguments/ComfyImageRef 等）在 @spaceforge/harness-protocol。
 */

// 协议级类型（HarnessInvokeArguments/ComfyImageRef 等）在 @spaceforge/harness-protocol。

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } }

export interface AuthUser {
  id: string
  email: string
  nickname: string
  avatarUrl: string
  role: string
  levelCode: string
  vipLevel: string
  /** VIP 到期时间（毫秒）；0 表示永久有效。 */
  vipExpireAt: number
}

export interface AuthSession {
  token: string
  refreshToken: string
  expiresAt: number
  user: AuthUser
}

export interface AuthLoadResult {
  session: AuthSession | null
  persisted: boolean
}

export interface PickedFile {
  name: string
  mimeType: string
  bytes: ArrayBuffer
}

export interface SaveImageEntry {
  name: string
  bytes: ArrayBuffer
}

export interface SaveImagesResult {
  saved: boolean
  canceled: boolean
  directory?: string
}

export interface WorkspaceOutputSaved {
  workspaceId: string
  relPath: string
}

export interface ThumbnailPutResult {
  ref: string
  bytes: number
  reused: boolean
}
