import type { ComfyImageRef } from '@spaceforge/harness-protocol'
import type { ThumbnailPutResult, WorkspaceOutputSaved } from '../types/ipc'
import type {
  CustomSkillRecord,
  SkillConfig,
  WorkspacePatch,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from '@spaceforge/harness-domain'

export interface WorkspaceOutputInput {
  workspaceId: string
  sessionId: string
  endpoint: string
  image: ComfyImageRef
  name: string
}

/** 会话仓储：工作区、会话存档、输出保存与技能记录都按账号隔离 */
export interface SessionRepository {
  listWorkspaces(userId: string): Promise<WorkspaceRecord[]>
  addWorkspace(userId: string): Promise<WorkspaceRecord | null>
  updateWorkspace(userId: string, id: string, patch: WorkspacePatch): Promise<WorkspaceRecord>
  archiveWorkspace(userId: string, id: string): Promise<void>

  listSessions(userId: string): Promise<WorkspaceSessionDoc[]>
  putSession(doc: WorkspaceSessionDoc): Promise<void>
  /** 软删：由仓储写入墓碑并递增 revision，列表查询自动排除 */
  removeSession(userId: string, id: string): Promise<void>

  saveOutput(input: WorkspaceOutputInput): Promise<WorkspaceOutputSaved>
  putThumbnail(dataUrl: string): Promise<ThumbnailPutResult>

  listSkills(userId: string): Promise<SkillConfig[]>
  putSkill(userId: string, config: SkillConfig): Promise<void>
  listCustomSkills(userId: string): Promise<CustomSkillRecord[]>
  putCustomSkill(userId: string, record: CustomSkillRecord): Promise<void>
  deleteCustomSkill(userId: string, skillId: string): Promise<void>
}
