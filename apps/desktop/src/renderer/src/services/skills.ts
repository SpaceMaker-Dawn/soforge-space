import type { CustomSkillRecord, SkillConfig, WorkspaceModeId } from '@desktop/shared/workspace'
import { isBuiltinSkillId } from '@desktop/shared/workspace'
import { translate } from '@/runtime/services/i18n'
import {
  deleteCustomSkill as deleteCustomSkillRow,
  hasDesktopBridge,
  listCustomSkills,
  listSkills,
  putCustomSkill,
  putSkill,
} from '@/services/desktop'
import {
  builtinSkillDefaults,
  composeSkillEntries,
  customSkillById as findCustomSkill,
  enabledEntriesWithFallback,
  mergeBuiltinSkillRows,
  modeConfig,
  parseSkillWorkflow,
  upsertCustomSkill,
} from '@client-core'
import type { SkillEntry, SkillSettings } from '@client-core'
import { createStore, useStore } from '@/runtime/store'

export type { SkillEntry, SkillSettings }

export const skillSettingsStore = createStore<Record<string, SkillSettings>>(builtinSkillDefaults())
export const customSkillsStore = createStore<CustomSkillRecord[]>([])

export function useSkillSettings(): Record<string, SkillSettings> {
  return useStore(skillSettingsStore)
}

export function useCustomSkills(): CustomSkillRecord[] {
  return useStore(customSkillsStore)
}

let loadedFor: string | null = null
let loadingFor: string | null = null
let loadingPromise: Promise<void> | null = null

// 旧记录缺少板块元数据时按已存工作流补算，只影响本次读取，不写回数据库。
function withSectionAnalysis(record: CustomSkillRecord): CustomSkillRecord {
  if (record.analysis.sections?.length) return record
  try {
    const parsed = parseSkillWorkflow(
      JSON.stringify(record.workflow),
      record.analysis.importedFileName || record.name,
    )
    return {
      ...record,
      analysis: {
        ...parsed.analysis,
        importedFileName: record.analysis.importedFileName || parsed.analysis.importedFileName,
        importedAt: record.analysis.importedAt || parsed.analysis.importedAt,
      },
    }
  } catch {
    return record
  }
}

async function loadFor(userId: string): Promise<void> {
  skillSettingsStore.set(builtinSkillDefaults())
  customSkillsStore.set([])
  if (!hasDesktopBridge()) return
  try {
    const [rows, customs] = await Promise.all([listSkills(userId), listCustomSkills(userId)])
    skillSettingsStore.set(mergeBuiltinSkillRows(rows))
    customSkillsStore.set(customs.map(withSectionAnalysis))
    loadedFor = userId
  } catch (error) {
    loadedFor = null
    throw error
  }
}

export function loadSkillSettings(userId: string): Promise<void> {
  if (!userId) return Promise.resolve()
  if (loadedFor === userId) return Promise.resolve()
  if (loadingPromise && loadingFor === userId) return loadingPromise
  loadingFor = userId
  loadingPromise = loadFor(userId).finally(() => {
    loadingFor = null
    loadingPromise = null
  })
  return loadingPromise
}

export async function saveSkillSettings(
  userId: string,
  id: WorkspaceModeId,
  patch: Partial<SkillSettings>,
): Promise<void> {
  const current = skillSettingsStore.get()
  const next: Record<string, SkillSettings> = {
    ...current,
    [id]: {
      ...(current[id] ?? { enabled: true, prompt: '', negativePrompt: '' }),
      ...patch,
    },
  }
  skillSettingsStore.set(next)
  if (!hasDesktopBridge()) return
  const config: SkillConfig = JSON.parse(
    JSON.stringify({
      skillId: id,
      enabled: next[id]!.enabled,
      prompt: next[id]!.prompt,
      negativePrompt: next[id]!.negativePrompt,
      archive: next[id]!.archive,
      generation: next[id]!.generation,
      updatedAt: Date.now(),
    }),
  ) as SkillConfig
  await putSkill(userId, config)
}

export function builtinSkillEntries(): SkillEntry[] {
  return composeSkillEntries(skillSettingsStore.get(), []).filter((entry) => entry.kind === 'builtin')
}

export function skillEntries(): SkillEntry[] {
  return composeSkillEntries(skillSettingsStore.get(), customSkillsStore.get())
}

export function enabledSkillEntries(): SkillEntry[] {
  return enabledEntriesWithFallback(skillEntries())
}

export function customSkillById(id: WorkspaceModeId): CustomSkillRecord | null {
  return findCustomSkill(customSkillsStore.get(), id)
}

export function skillTitle(id: WorkspaceModeId): string {
  const custom = customSkillById(id)
  if (custom) return custom.name
  if (isBuiltinSkillId(id)) return translate(`workspace.modes.${id}.title`)
  return id
}

export function skillIcon(id: WorkspaceModeId): string {
  const custom = customSkillById(id)
  if (custom) return custom.icon
  return modeConfig(id).icon
}

export async function saveCustomSkillRecord(
  userId: string,
  record: CustomSkillRecord,
): Promise<CustomSkillRecord> {
  const next: CustomSkillRecord = {
    ...(JSON.parse(JSON.stringify(record)) as CustomSkillRecord),
    updatedAt: Date.now(),
  }
  if (!hasDesktopBridge()) {
    customSkillsStore.set(upsertCustomSkill(customSkillsStore.get(), next))
    return next
  }
  await putCustomSkill(userId, next)
  customSkillsStore.set(upsertCustomSkill(customSkillsStore.get(), next))
  return next
}

export async function removeCustomSkillRecord(userId: string, skillId: WorkspaceModeId): Promise<void> {
  if (hasDesktopBridge()) {
    await deleteCustomSkillRow(userId, skillId)
  }
  customSkillsStore.set(customSkillsStore.get().filter((item) => item.skillId !== skillId))
  const next = { ...skillSettingsStore.get() }
  delete next[skillId]
  skillSettingsStore.set(next)
}

export function enabledSkillCount(): number {
  return skillEntries().filter((entry) => entry.enabled).length
}