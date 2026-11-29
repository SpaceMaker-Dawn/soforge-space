/**
 * 客户端信封与工作台数据词表的兼容入口。
 * 1072 起唯一定义源在 harness-protocol，宿主与各客户端形态共享同一份契约。
 */
export type {
  AuthLoadResult,
  AuthSaveResult,
  AuthSession,
  AuthUser,
  IpcResult,
  PickedFile,
  SaveImageEntry,
  SaveImagesResult,
  ThumbnailPutResult,
  WorkspaceOutputSaved,
} from '@spaceforge/harness-protocol'
