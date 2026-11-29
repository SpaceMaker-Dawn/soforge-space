import type { CustomSkillRecord, SkillConfig } from '@spaceforge/harness-domain'
import { IPC } from '@spaceforge/harness-protocol'
import { createAuthGuards, type IpcHandle, type IpcServices } from './transport'

export function registerSkillIpc(handle: IpcHandle, services: IpcServices): void {
  const { workspaceUser } = createAuthGuards(services)
  const db = services.db

  handle(IPC.skillList, (_event, userId) => {
    return db.listSkills(workspaceUser(userId))
  })
  handle(IPC.skillPut, (_event, userId, skill) => {
    const owner = workspaceUser(userId)
    const candidate = skill as Partial<SkillConfig> | null
    if (!candidate || typeof candidate !== 'object' || typeof candidate.skillId !== 'string') {
      throw new Error('技能配置不合法')
    }
    db.putSkill(owner, skill as SkillConfig)
    return null
  })
  handle(IPC.skillListCustom, (_event, userId) => {
    return db.listCustomSkills(workspaceUser(userId))
  })
  handle(IPC.skillPutCustom, (_event, userId, skill) => {
    const owner = workspaceUser(userId)
    const candidate = skill as Partial<CustomSkillRecord> | null
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      typeof candidate.skillId !== 'string' ||
      !candidate.skillId.startsWith('custom-') ||
      typeof candidate.name !== 'string' ||
      !candidate.name.trim() ||
      typeof candidate.workflow !== 'object' ||
      !candidate.workflow ||
      typeof candidate.analysis !== 'object' ||
      !candidate.analysis
    ) {
      throw new Error('自定义技能不合法')
    }
    const size = Buffer.byteLength(JSON.stringify(candidate), 'utf8')
    if (size > 10 * 1024 * 1024) throw new Error('自定义技能数据超过 10 MB 限制')
    db.putCustomSkill(owner, candidate as CustomSkillRecord)
    return null
  })
  handle(IPC.skillDeleteCustom, (_event, userId, skillId) => {
    const owner = workspaceUser(userId)
    if (typeof skillId !== 'string' || !skillId.startsWith('custom-')) throw new Error('技能标识不合法')
    db.deleteCustomSkill(owner, skillId)
    return null
  })
}
