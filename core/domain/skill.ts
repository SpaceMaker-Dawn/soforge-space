import type {
  CustomSkillRecord,
  SkillConfig,
  WorkspaceModeId,
} from '@spaceforge/harness-domain'
import { isBuiltinSkillId } from '@spaceforge/harness-domain'
import { modeConfig } from './config'

export interface SkillSettings {
  enabled: boolean
  prompt: string
  negativePrompt: string
  archive?: SkillConfig['archive']
  /** 单段内置技能的生成配置；角色档案走 archive 的三段映射 */
  generation?: SkillConfig['generation']
}

export interface SkillEntry {
  id: WorkspaceModeId
  kind: 'builtin' | 'custom'
  icon: string
  enabled: boolean
  record: CustomSkillRecord | null
}

export const builtinSkillIds = ['t2i', 'edit', 'archive'] as const

export function builtinSkillDefaults(): Record<string, SkillSettings> {
  return {
    t2i: { enabled: true, prompt: '', negativePrompt: '' },
    edit: { enabled: true, prompt: '', negativePrompt: '' },
    archive: { enabled: true, prompt: '', negativePrompt: '' },
  }
}

/** 把持久化的内置技能行合并到默认值上；未知 skillId 由调用方过滤 */
export function mergeBuiltinSkillRows(rows: SkillConfig[]): Record<string, SkillSettings> {
  const next = builtinSkillDefaults()
  for (const row of rows) {
    if (!isBuiltinSkillId(row.skillId)) continue
    next[row.skillId] = {
      enabled: row.enabled,
      prompt: row.prompt,
      negativePrompt: row.negativePrompt,
      archive: row.archive,
      generation: row.generation,
    }
  }
  return next
}

export function composeSkillEntries(
  settings: Record<string, SkillSettings>,
  customSkills: CustomSkillRecord[],
  iconOf: (id: WorkspaceModeId) => string = (id) => modeConfig(id).icon,
): SkillEntry[] {
  const builtins = builtinSkillIds.map<SkillEntry>((id) => ({
    id,
    kind: 'builtin',
    icon: iconOf(id),
    enabled: settings[id]?.enabled ?? true,
    record: null,
  }))
  const customs = customSkills.map<SkillEntry>((record) => ({
    id: record.skillId,
    kind: 'custom',
    icon: record.icon,
    enabled: record.enabled,
    record,
  }))
  return [...builtins, ...customs]
}

/** 全部禁用时仍保留可选项，避免界面无技能可选 */
export function enabledEntriesWithFallback(entries: SkillEntry[]): SkillEntry[] {
  const enabled = entries.filter((entry) => entry.enabled)
  return enabled.length ? enabled : entries
}

export function customSkillById(
  customSkills: CustomSkillRecord[],
  id: WorkspaceModeId,
): CustomSkillRecord | null {
  return customSkills.find((skill) => skill.skillId === id) ?? null
}

/** 自定义技能按最近更新时间排序，新的在前 */
export function upsertCustomSkill(
  customSkills: CustomSkillRecord[],
  record: CustomSkillRecord,
): CustomSkillRecord[] {
  return [record, ...customSkills.filter((item) => item.skillId !== record.skillId)].sort(
    (a, b) => b.updatedAt - a.updatedAt,
  )
}
