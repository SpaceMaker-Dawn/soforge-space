import type {
  CustomSkillRecord,
  SkillConfig,
  WorkspacePatch,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from '@desktop/shared/workspace'
import type { ThumbnailPutResult, WorkspaceOutputSaved } from '@desktop/shared/ipc'
import type { SessionRepository, WorkspaceOutputInput } from '@client-core'
import { callBridge } from './bridge'

/** 工作区 SQLite 仓储：账号隔离由主进程按 userId 过滤，渲染层不再拼 IPC 信封 */
export class ElectronSessionRepository implements SessionRepository {
  listWorkspaces(userId: string): Promise<WorkspaceRecord[]> {
    return callBridge((bridge) => bridge.workspaceList(userId))
  }

  addWorkspace(userId: string): Promise<WorkspaceRecord | null> {
    return callBridge((bridge) => bridge.workspaceAdd(userId))
  }

  updateWorkspace(userId: string, id: string, patch: WorkspacePatch): Promise<WorkspaceRecord> {
    return callBridge((bridge) => bridge.workspaceUpdate(userId, id, patch))
  }

  async archiveWorkspace(userId: string, id: string): Promise<void> {
    await callBridge((bridge) => bridge.workspaceArchive(userId, id))
  }

  listSessions(userId: string): Promise<WorkspaceSessionDoc[]> {
    return callBridge((bridge) => bridge.sessionList(userId))
  }

  async putSession(doc: WorkspaceSessionDoc): Promise<void> {
    await callBridge((bridge) => bridge.sessionPut(doc))
  }

  async removeSession(userId: string, id: string): Promise<void> {
    await callBridge((bridge) => bridge.sessionRemove(id, userId))
  }

  saveOutput(input: WorkspaceOutputInput): Promise<WorkspaceOutputSaved> {
    return callBridge((bridge) =>
      bridge.workspaceSaveOutput({
        workspaceId: input.workspaceId,
        sessionId: input.sessionId,
        endpoint: input.endpoint,
        image: input.image,
        name: input.name,
      }),
    )
  }

  putThumbnail(dataUrl: string): Promise<ThumbnailPutResult> {
    return callBridge((bridge) => bridge.assetPutThumbnail(dataUrl))
  }

  listSkills(userId: string): Promise<SkillConfig[]> {
    return callBridge((bridge) => bridge.skillList(userId))
  }

  async putSkill(userId: string, config: SkillConfig): Promise<void> {
    await callBridge((bridge) => bridge.skillPut(userId, config))
  }

  listCustomSkills(userId: string): Promise<CustomSkillRecord[]> {
    return callBridge((bridge) => bridge.skillListCustom(userId))
  }

  async putCustomSkill(userId: string, record: CustomSkillRecord): Promise<void> {
    await callBridge((bridge) => bridge.skillPutCustom(userId, record))
  }

  async deleteCustomSkill(userId: string, skillId: string): Promise<void> {
    await callBridge((bridge) => bridge.skillDeleteCustom(userId, skillId))
  }
}