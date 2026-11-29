import type {
  WorkspaceChangePage,
  WorkspaceListResult,
  WorkspaceMediaResult,
  WorkspaceMetaPushRequest,
  WorkspaceMetaPushResult,
  WorkspacePushRequest,
  WorkspacePushResult,
} from '@spaceforge/harness-domain'
import { apiPath } from './paths'
import { get, request, put } from './request'

/** 拉取账号全部工作区（含归档）；没有时服务端补默认工作区。 */
export function listWorkspaces(signal?: AbortSignal): Promise<WorkspaceListResult> {
  return get<WorkspaceListResult>(apiPath.workspaces, undefined, signal)
}

/** 按修订号写入工作区；冲突时 error.data.current 为云端当前工作区。 */
export function pushWorkspace(id: string, body: WorkspaceMetaPushRequest, signal?: AbortSignal): Promise<WorkspaceMetaPushResult> {
  return put<WorkspaceMetaPushResult>(apiPath.workspace(id), body, signal)
}

/** 推送单条会话文档；冲突与配额错误从 error.data 读取。 */
export function pushSession(id: string, body: WorkspacePushRequest, signal?: AbortSignal): Promise<WorkspacePushResult> {
  return put<WorkspacePushResult>(apiPath.workspaceSession(id), body, signal)
}

/** 按用户游标增量拉取，返回含墓碑的整包文档。 */
export function pullSessionChanges(cursor = 0, limit = 20, signal?: AbortSignal): Promise<WorkspaceChangePage> {
  return get<WorkspaceChangePage>(apiPath.workspaceSessionChanges, { cursor, limit }, signal)
}

/** 上传一张工作台图片；file 的 name 需带扩展名。 */
export function uploadWorkspaceMedia(file: Blob, filename: string, signal?: AbortSignal): Promise<WorkspaceMediaResult> {
  const form = new FormData()
  form.append('file', file, filename)
  return request<WorkspaceMediaResult>(apiPath.workspaceMedia, { method: 'POST', body: form, signal })
}
