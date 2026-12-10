import type { CustomSkillRecord, SkillConfig } from '@soforge/harness-domain'
import { IPC, type SkillPackageDescriptor, type SkillRootDescriptor, type SkillRootSource } from '@soforge/harness-protocol'
import { SkillFsError } from '@soforge/harness-skill'
import { createAuthGuards, showOpenDialog, type IpcHandle, type IpcServices } from './transport'

export function registerSkillIpc(handle: IpcHandle, services: IpcServices): void {
  const { workspaceUser } = createAuthGuards(services)
  const db = services.db
  handle(IPC.skillList, (_event, userId) => {
    return db.listSkills(workspaceUser(userId)).map((row) => ({ ...row, source: 'builtin' as const }))
  })
  // 1093 I-03：只增投影字段，旧读者忽略；数据库行本身不落 source/entryPath。
  const packages = () => services.skillPackages()
  const assertSkillId = (id: unknown): string => {
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id)) {
      throw new SkillFsError('SKILL_NOT_FOUND', '技能标识不合法')
    }
    return id
  }
  const assertRoot = (source: unknown): SkillRootSource => {
    if (source !== 'project' && source !== 'custom' && source !== 'user') {
      throw new SkillFsError('SKILL_FRONTMATTER_INVALID', '技能来源根不合法')
    }
    return source
  }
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
    // 1093 I-03：legacy `custom_skills` 行原样返回，只增来源/路径投影；
    // 目录包走独立的 `skill:list-packages`，旧编辑器继续读这份完整记录。
    return db.listCustomSkills(workspaceUser(userId)).map((row) => ({
      ...row,
      source: 'custom' as const,
      path: '',
    }))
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

  // 1093 I-03：四类来源的技能包列表/根/信任面。目录包是权威载体；
  // 旧 `skill:put-custom`/`skill:delete-custom` 只服务 legacy 编辑器，不被这里的列表误用。
  handle(IPC.skillListPackages, (_event, userId) => {
    workspaceUser(userId)
    return packages().list() satisfies SkillPackageDescriptor[]
  })
  handle(IPC.skillRoots, (_event, userId) => {
    workspaceUser(userId)
    return packages().roots() satisfies SkillRootDescriptor[]
  })
  handle(IPC.skillSetRoot, (_event, userId, source, patch) => {
    workspaceUser(userId)
    const root = assertRoot(source)
    const candidate = patch as { enabled?: unknown; path?: unknown } | null
    if (!candidate || typeof candidate !== 'object') {
      throw new SkillFsError('SKILL_FRONTMATTER_INVALID', '技能根参数不合法')
    }
    if (candidate.enabled !== undefined) {
      if (typeof candidate.enabled !== 'boolean') {
        throw new SkillFsError('SKILL_FRONTMATTER_INVALID', 'enabled 必须是布尔值')
      }
      packages().setRootEnabled(root, candidate.enabled)
    }
    if (candidate.path !== undefined) {
      if (typeof candidate.path !== 'string' || !candidate.path.trim()) {
        throw new SkillFsError('SKILL_FRONTMATTER_INVALID', 'path 必须是非空字符串')
      }
      packages().setRootPath(root, candidate.path.trim())
    }
    return packages().roots() satisfies SkillRootDescriptor[]
  })
  handle(IPC.skillPickRoot, async (_event, userId) => {
    workspaceUser(userId)
    const result = await showOpenDialog({
      title: '选择技能根目录',
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })
  handle(IPC.skillSetPackageEnabled, (_event, userId, id, enabled) => {
    workspaceUser(userId)
    if (typeof enabled !== 'boolean') {
      throw new SkillFsError('SKILL_FRONTMATTER_INVALID', 'enabled 必须是布尔值')
    }
    return packages().setPackageEnabled(assertSkillId(id), enabled) satisfies SkillPackageDescriptor[]
  })
  handle(IPC.skillConfirmTrust, (_event, userId, id, hash) => {
    workspaceUser(userId)
    if (typeof hash !== 'string' || !hash) {
      throw new SkillFsError('SKILL_TRUST_REQUIRED', '信任确认缺少内容哈希')
    }
    return packages().confirmTrust(assertSkillId(id), hash) satisfies SkillPackageDescriptor[]
  })
  handle(IPC.skillRevokeTrust, (_event, userId, id) => {
    workspaceUser(userId)
    return packages().revokeTrust(assertSkillId(id)) satisfies SkillPackageDescriptor[]
  })
}
