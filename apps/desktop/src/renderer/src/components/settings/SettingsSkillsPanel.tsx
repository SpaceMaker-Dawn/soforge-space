import { useEffect, useMemo, useState, type ChangeEvent, type CSSProperties } from 'react'
import { UiSwitch } from '@soforge/react-ui'
import {
  WORKSPACE_ICONS,
  type ArchiveStage,
  type ArchiveStageConfig,
  type ArchiveStageConfigMap,
  type CustomSkillRecord,
  type SkillParamField,
  type SkillPromptSlot,
  type SkillId,
} from '@desktop/shared/workspace'
import { useI18n } from '@/i18n'
import { authStore, useStore } from '@/runtime'
import { pickWorkflowFile } from '@/services/desktop'
import {
  enabledSkillCount,
  loadSkillSettings,
  removeCustomSkillRecord,
  saveCustomSkillRecord,
  saveSkillSettings,
  skillEntries,
  skillSettingsStore,
  skillTitle,
  useCustomSkills,
  useSkillSettings,
  type SkillEntry,
  type SkillSettings,
} from '@/services/skills'
import { showToast } from '@/services/toast'
import {
  archiveSamplingDefaults,
  archiveStageDefaults,
  skillSamplingDefaults,
} from '@/workspace/data/workflows'
import { IMAGE_TOOL_IDS } from '@desktop/shared/workspace'
import {
  parseSkillWorkflow,
  skillDefaultsFromAnalysis,
  WorkflowImportError,
} from '@/workspace/data/skillWorkflow'
import { createUlid } from '@/workspace/utils'
import { SkillStageControls } from './SkillStageControls'; import { SkillPackagesSection } from './SkillPackagesSection'
import {
  skillStageDraft,
  skillStagePayload,
  type SkillSamplingDefaults,
  type SkillStageDraft,
} from './skillStageDraft'

const archiveStageIds: ArchiveStage[] = ['main', 'turnaround', 'breakdown']
const archiveSampling = archiveSamplingDefaults()
const archiveStagePlaceholders = {
  turnaround: archiveStageDefaults('turnaround'),
  breakdown: archiveStageDefaults('breakdown'),
}

interface ArchiveStageDraft extends SkillStageDraft {
  positive: string
  negative: string
}

function savedArchiveDraft(
  stage: ArchiveStage,
  settings: Record<string, SkillSettings>,
): ArchiveStageDraft {
  const config = settings.archive?.archive?.[stage]
  return {
    ...skillStageDraft(config, archiveSampling[stage]),
    positive: config?.positive ?? '',
    negative: config?.negative ?? '',
  }
}

/** 单段技能（文生图 / 参考图编辑）只有一个阶段，默认值同样经「技能 → 工具」读它绑定的模板 */
type SingleStageId = 't2i' | 'edit'

function singleStageDefaults(id: SkillId): SkillSamplingDefaults {
  return skillSamplingDefaults(id === 'edit' ? IMAGE_TOOL_IDS.edit : IMAGE_TOOL_IDS.t2i)
}

function isSingleStageBuiltin(entry: SkillEntry | null): entry is SkillEntry & { id: SingleStageId } {
  return entry?.kind === 'builtin' && entry.id !== 'archive' && (entry.id === 't2i' || entry.id === 'edit')
}

function savedGenerationDraft(
  id: SingleStageId,
  settings: Record<string, SkillSettings>,
): SkillStageDraft {
  return skillStageDraft(settings[id]?.generation, singleStageDefaults(id))
}

interface CustomConfigSection {
  id: string
  index: string
  title: string
  positiveSlots: SkillPromptSlot[]
  negativeSlots: SkillPromptSlot[]
  params: SkillParamField[]
}

export interface SettingsSkillsPanelProps {
  style?: CSSProperties
}

export function SettingsSkillsPanel({ style }: SettingsSkillsPanelProps) {
  const { t } = useI18n()
  const auth = useStore(authStore)
  const skillSettings = useSkillSettings()
  const customSkills = useCustomSkills()

  const [skillsQuery, setSkillsQuery] = useState('')
  const [selectedSkillId, setSelectedSkillId] = useState<SkillId>('t2i')
  const [customDraft, setCustomDraft] = useState<CustomSkillRecord | null>(null)
  const [isNewSkill, setIsNewSkill] = useState(false)
  const [workflowReplaced, setWorkflowReplaced] = useState(false)
  const [savingSkillDraft, setSavingSkillDraft] = useState(false)
  const [importingSkill, setImportingSkill] = useState(false)
  const [builtinPromptDraft, setBuiltinPromptDraft] = useState('')
  const [builtinNegativeDraft, setBuiltinNegativeDraft] = useState('')
  const [generationDraft, setGenerationDraft] = useState<SkillStageDraft>(() =>
    savedGenerationDraft('t2i', skillSettingsStore.get()),
  )
  const [archiveDrafts, setArchiveDrafts] = useState<Record<ArchiveStage, ArchiveStageDraft>>(() => ({
    main: savedArchiveDraft('main', skillSettingsStore.get()),
    turnaround: savedArchiveDraft('turnaround', skillSettingsStore.get()),
    breakdown: savedArchiveDraft('breakdown', skillSettingsStore.get()),
  }))

  /** 角色档案每段的分辨率提示：留空沿用模板里的实际像素 */
  function archiveSizeHint(stage: ArchiveStage) {
    const size = archiveSampling[stage]
    return t('settings.skills.sizeHint', { size: `${size.width} × ${size.height}` })
  }

  const skillListEntries = useMemo<SkillEntry[]>(() => {
    const list = skillEntries()
    if (isNewSkill && customDraft && !list.some((entry) => entry.id === customDraft.skillId)) {
      list.push({
        id: customDraft.skillId,
        kind: 'custom',
        icon: customDraft.icon,
        enabled: customDraft.enabled,
        record: customDraft,
      })
    }
    return list
  }, [isNewSkill, customDraft, skillSettings, customSkills])

  const selectedEntry = useMemo<SkillEntry | null>(
    () =>
      skillListEntries.find((entry) => entry.id === selectedSkillId) ?? skillListEntries[0] ?? null,
    [skillListEntries, selectedSkillId],
  )
  const selectedBuiltin = selectedEntry?.kind === 'builtin'
  const isArchiveSelected = selectedEntry?.id === 'archive'

  const positiveSlots = useMemo(
    () => customDraft?.analysis.slots.filter((slot) => slot.role === 'positive') ?? [],
    [customDraft],
  )
  const negativeSlots = useMemo(
    () => customDraft?.analysis.slots.filter((slot) => slot.role === 'negative') ?? [],
    [customDraft],
  )
  const paramGroups = useMemo(() => {
    const groups: { name: string; fields: SkillParamField[] }[] = []
    for (const field of customDraft?.analysis.params ?? []) {
      if (field.kind === 'image') continue
      let group = groups.find((item) => item.name === field.group)
      if (!group) {
        group = { name: field.group, fields: [] }
        groups.push(group)
      }
      group.fields.push(field)
    }
    return groups
  }, [customDraft])

  // 旧记录没有 sections 字段，返回空数组后沿用整表槽位/参数渲染。
  const customSections = useMemo<CustomConfigSection[]>(() => {
    const draft = customDraft
    if (!draft?.analysis.sections?.length) return []
    const slotsById = new Map(draft.analysis.slots.map((slot) => [slot.id, slot]))
    const paramsById = new Map(draft.analysis.params.map((field) => [field.id, field]))
    return draft.analysis.sections.map((section, index) => {
      const slots = section.slotIds
        .map((id) => slotsById.get(id))
        .filter((slot): slot is SkillPromptSlot => Boolean(slot))
      return {
        id: section.id,
        index: String(index + 1).padStart(2, '0'),
        title: section.title,
        positiveSlots: slots.filter((slot) => slot.role === 'positive'),
        negativeSlots: slots.filter((slot) => slot.role === 'negative'),
        params: section.paramIds
          .map((id) => paramsById.get(id))
          .filter((field): field is SkillParamField => field !== undefined && field.kind !== 'image'),
      }
    })
  }, [customDraft])
  const sectionedSlotIds = useMemo(
    () =>
      new Set(
        customSections.flatMap((section) =>
          [...section.positiveSlots, ...section.negativeSlots].map((slot) => slot.id),
        ),
      ),
    [customSections],
  )
  const sectionedParamIds = useMemo(
    () => new Set(customSections.flatMap((section) => section.params.map((field) => field.id))),
    [customSections],
  )
  const visiblePositiveSlots = useMemo(
    () =>
      customSections.length
        ? positiveSlots.filter((slot) => !sectionedSlotIds.has(slot.id))
        : positiveSlots,
    [customSections, positiveSlots, sectionedSlotIds],
  )
  const visibleNegativeSlots = useMemo(
    () =>
      customSections.length
        ? negativeSlots.filter((slot) => !sectionedSlotIds.has(slot.id))
        : negativeSlots,
    [customSections, negativeSlots, sectionedSlotIds],
  )
  const visibleParamGroups = useMemo(() => {
    if (!customSections.length) return paramGroups
    return paramGroups
      .map((group) => ({
        ...group,
        fields: group.fields.filter((field) => !sectionedParamIds.has(field.id)),
      }))
      .filter((group) => group.fields.length > 0)
  }, [customSections, paramGroups, sectionedParamIds])
  const iconOptions = useMemo<readonly string[]>(() => {
    const icon = customDraft?.icon ?? ''
    return (WORKSPACE_ICONS as readonly string[]).includes(icon)
      ? WORKSPACE_ICONS
      : [icon || 'i-sparkles', ...WORKSPACE_ICONS]
  }, [customDraft])

  const query = skillsQuery.trim().toLowerCase()
  const filteredEntries = skillListEntries.filter((entry) => {
    if (!query) return true
    return `${skillEntryName(entry)} ${skillEntryDesc(entry)} ${entry.id}`.toLowerCase().includes(query)
  })
  const skillGroups = [
    { label: t('settings.skills.builtinGroup'), items: filteredEntries.filter((entry) => entry.kind === 'builtin') },
    { label: t('settings.skills.customGroup'), items: filteredEntries.filter((entry) => entry.kind === 'custom') },
  ].filter((group) => group.items.length > 0)

  const skillDirty = useMemo(() => {
    const entry = selectedEntry
    if (!entry) return false
    if (entry.kind === 'builtin') {
      const setting = skillSettings[entry.id]
      if (
        builtinPromptDraft.trim() !== (setting?.prompt ?? '') ||
        builtinNegativeDraft.trim() !== (setting?.negativePrompt ?? '')
      ) {
        return true
      }
      // 单段技能只有一份生成配置；角色档案逐段比对
      if (isSingleStageBuiltin(entry)) {
        return JSON.stringify(generationDraft) !== JSON.stringify(savedGenerationDraft(entry.id, skillSettings))
      }
      if (entry.id !== 'archive') return false
      return archiveStageIds.some((id) => {
        const saved = savedArchiveDraft(id, skillSettings)
        const draft = archiveDrafts[id]
        if (
          id !== 'main' &&
          (draft.positive.trim() !== saved.positive.trim() || draft.negative.trim() !== saved.negative.trim())
        ) {
          return true
        }
        return (
          draft.steps.trim() !== saved.steps ||
          draft.cfg.trim() !== saved.cfg ||
          draft.seed.trim() !== saved.seed ||
          draft.denoise.trim() !== saved.denoise ||
          draft.sampler !== saved.sampler ||
          draft.scheduler !== saved.scheduler ||
          draft.width.trim() !== saved.width ||
          draft.height.trim() !== saved.height
        )
      })
    }
    if (!customDraft) return false
    if (isNewSkill || workflowReplaced) return true
    const original = entry.kind === 'custom' ? entry.record : null
    if (!original) return true
    return JSON.stringify(comparableCustom(customDraft)) !== JSON.stringify(comparableCustom(original))
  }, [
    selectedEntry,
    skillSettings,
    builtinPromptDraft,
    builtinNegativeDraft,
    generationDraft,
    archiveDrafts,
    customDraft,
    isNewSkill,
    workflowReplaced,
  ])

  function skillEntryName(entry: SkillEntry) {
    if (entry.kind === 'builtin') return t(`workspace.skills.${entry.id}.title`)
    return entry.record?.name || skillTitle(entry.id)
  }

  function skillEntryDesc(entry: SkillEntry) {
    if (entry.kind === 'builtin') return t(`workspace.skills.${entry.id}.desc`)
    return entry.record?.description || t('settings.skills.noDescription')
  }

  function comparableCustom(record: CustomSkillRecord) {
    const paramDefaults: Record<string, number | string | boolean> = {}
    for (const field of record.analysis.params) {
      const raw = record.paramDefaults[field.id] ?? field.value
      if (field.kind === 'number') {
        const value = typeof raw === 'number' ? raw : Number.parseFloat(String(raw))
        paramDefaults[field.id] = Number.isFinite(value) ? value : field.value
      } else if (field.kind === 'boolean') {
        paramDefaults[field.id] = Boolean(raw)
      } else {
        paramDefaults[field.id] = String(raw ?? '')
      }
    }
    return {
      name: record.name.trim(),
      description: record.description.trim(),
      icon: record.icon,
      enabled: record.enabled,
      slotDefaults: record.slotDefaults,
      paramDefaults,
    }
  }

  function syncArchiveDrafts(settings: Record<string, SkillSettings>) {
    setArchiveDrafts({
      main: savedArchiveDraft('main', settings),
      turnaround: savedArchiveDraft('turnaround', settings),
      breakdown: savedArchiveDraft('breakdown', settings),
    })
  }

  function applyDraftForEntry(entry: SkillEntry | null) {
    if (!entry) {
      setCustomDraft(null)
      setIsNewSkill(false)
      return
    }
    const settings = skillSettingsStore.get()
    if (entry.kind === 'builtin') {
      const setting = settings[entry.id]
      setBuiltinPromptDraft(setting?.prompt ?? '')
      setBuiltinNegativeDraft(setting?.negativePrompt ?? '')
      syncArchiveDrafts(settings)
      if (isSingleStageBuiltin(entry)) setGenerationDraft(savedGenerationDraft(entry.id, settings))
      setCustomDraft(null)
      setIsNewSkill(false)
      setWorkflowReplaced(false)
      return
    }
    if (!entry.record) return
    const draft = JSON.parse(JSON.stringify(entry.record)) as CustomSkillRecord
    for (const slot of draft.analysis.slots) {
      if (draft.slotDefaults[slot.id] === undefined) draft.slotDefaults[slot.id] = slot.defaultValue
    }
    for (const field of draft.analysis.params) {
      if (draft.paramDefaults[field.id] === undefined) draft.paramDefaults[field.id] = field.value
    }
    setCustomDraft(draft)
    setIsNewSkill(false)
    setWorkflowReplaced(false)
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const userId = authStore.get().session?.user.id
      if (userId) {
        try {
          await loadSkillSettings(userId)
        } catch {
          if (!cancelled) showToast(t('settings.skills.loadFailed'))
        }
      }
      if (cancelled) return
      const list = skillEntries()
      const current = list.find((entry) => entry.id === selectedSkillId)
      const entry = current ?? list[0] ?? null
      if (!current) setSelectedSkillId(entry?.id ?? 't2i')
      applyDraftForEntry(entry)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  function confirmDiscard() {
    return !skillDirty || window.confirm(t('settings.skills.discardConfirm'))
  }

  function discardNewSkill() {
    setIsNewSkill(false)
    setCustomDraft(null)
    const list = skillEntries()
    const first = list[0] ?? null
    setSelectedSkillId(first?.id ?? 't2i')
    applyDraftForEntry(first)
  }

  function selectSkillEntry(entry: SkillEntry) {
    if (entry.id === selectedSkillId) return
    if (!confirmDiscard()) return
    if (isNewSkill) {
      setIsNewSkill(false)
      setCustomDraft(null)
    }
    setSelectedSkillId(entry.id)
    applyDraftForEntry(entry)
  }

  function resetSkillDraft() {
    if (isNewSkill) {
      if (window.confirm(t('settings.skills.discardNewConfirm'))) discardNewSkill()
      return
    }
    applyDraftForEntry(selectedEntry)
  }

  function updateCustomDraft(updater: (draft: CustomSkillRecord) => CustomSkillRecord) {
    setCustomDraft((current) => (current ? updater(current) : current))
  }

  function setSlotDefault(slotId: string, value: string) {
    updateCustomDraft((draft) => ({
      ...draft,
      slotDefaults: { ...draft.slotDefaults, [slotId]: value },
    }))
  }

  function setParamValue(fieldId: string, value: number | string | boolean) {
    updateCustomDraft((draft) => ({
      ...draft,
      paramDefaults: { ...draft.paramDefaults, [fieldId]: value },
    }))
  }

  function setParamDraft(field: SkillParamField, event: ChangeEvent<HTMLInputElement>) {
    setParamValue(field.id, event.target.value)
  }

  function toggleParamDraft(field: SkillParamField) {
    updateCustomDraft((draft) => ({
      ...draft,
      paramDefaults: {
        ...draft.paramDefaults,
        [field.id]: !Boolean(draft.paramDefaults[field.id]),
      },
    }))
  }

  function setGenerationField(field: keyof SkillStageDraft, value: string) {
    setGenerationDraft((current) => {
      const next: SkillStageDraft = { ...current }
      next[field] = value
      return next
    })
  }

  function setArchiveField(stage: ArchiveStage, field: keyof SkillStageDraft, value: string) {
    setArchiveDrafts((current) => {
      const next: ArchiveStageDraft = { ...current[stage] }
      next[field] = value
      return { ...current, [stage]: next }
    })
  }

  function setArchiveText(stage: ArchiveStage, key: 'positive' | 'negative', value: string) {
    setArchiveDrafts((current) => {
      const next: ArchiveStageDraft = { ...current[stage] }
      next[key] = value
      return { ...current, [stage]: next }
    })
  }

  async function toggleSkill(entry: SkillEntry) {
    const userId = auth.session?.user.id
    if (!userId) return
    if (entry.kind === 'builtin') {
      const setting = skillSettingsStore.get()[entry.id]
      if ((setting?.enabled ?? true) && enabledSkillCount() <= 1) {
        showToast(t('settings.skills.keepOne'))
        return
      }
      try {
        await saveSkillSettings(userId, entry.id, { enabled: !(setting?.enabled ?? true) })
      } catch {
        showToast(t('settings.skills.toggleFailed'))
      }
      return
    }
    if (isNewSkill && customDraft?.skillId === entry.id) {
      setCustomDraft((current) => (current ? { ...current, enabled: !current.enabled } : current))
      return
    }
    const record = entry.record
    if (!record) return
    if (record.enabled && enabledSkillCount() <= 1) {
      showToast(t('settings.skills.keepOne'))
      return
    }
    try {
      const saved = await saveCustomSkillRecord(userId, { ...record, enabled: !record.enabled })
      setCustomDraft((current) =>
        current?.skillId === saved.skillId ? { ...current, enabled: saved.enabled } : current,
      )
    } catch {
      showToast(t('settings.skills.toggleFailed'))
    }
  }

  async function importWorkflow() {
    if (importingSkill) return
    if (!confirmDiscard()) return
    setImportingSkill(true)
    try {
      const picked = await pickWorkflowFile()
      if (picked.canceled || !picked.content || !picked.name) return
      const parsed = parseSkillWorkflow(picked.content, picked.name)
      const defaults = skillDefaultsFromAnalysis(parsed.analysis)
      const now = Date.now()
      const record: CustomSkillRecord = {
        skillId: `custom-${createUlid()}`,
        name: picked.name.replace(/\.json$/i, '').trim().slice(0, 40) || t('settings.skills.untitled'),
        description: '',
        icon: 'i-sparkles',
        enabled: true,
        workflow: parsed.workflow,
        analysis: parsed.analysis,
        slotDefaults: defaults.slotDefaults,
        paramDefaults: defaults.paramDefaults,
        createdAt: now,
        updatedAt: now,
      }
      setIsNewSkill(true)
      setWorkflowReplaced(true)
      setCustomDraft(record)
      setSelectedSkillId(record.skillId)
      showToast(
        t('settings.skills.imported', {
          slots: parsed.analysis.slots.length,
          params: parsed.analysis.params.length,
        }),
      )
    } catch (error) {
      showToast(importErrorMessage(error))
    } finally {
      setImportingSkill(false)
    }
  }

  function importErrorMessage(error: unknown) {
    if (error instanceof WorkflowImportError) {
      return t(`settings.skills.importErrors.${error.code}`)
    }
    return error instanceof Error && error.message
      ? error.message
      : t('settings.skills.importErrors.unknown')
  }

  async function replaceWorkflow() {
    const draft = customDraft
    if (!draft) return
    try {
      const picked = await pickWorkflowFile()
      if (picked.canceled || !picked.content || !picked.name) return
      const parsed = parseSkillWorkflow(picked.content, picked.name)
      if (!window.confirm(t('settings.skills.replaceConfirm'))) return
      const defaults = skillDefaultsFromAnalysis(parsed.analysis)
      const slotDefaults = { ...defaults.slotDefaults }
      for (const slot of parsed.analysis.slots) {
        if (draft.slotDefaults[slot.id] !== undefined) slotDefaults[slot.id] = draft.slotDefaults[slot.id]!
      }
      const paramDefaults = { ...defaults.paramDefaults }
      for (const field of parsed.analysis.params) {
        if (draft.paramDefaults[field.id] !== undefined) paramDefaults[field.id] = draft.paramDefaults[field.id]!
      }
      setCustomDraft({
        ...draft,
        workflow: parsed.workflow,
        analysis: parsed.analysis,
        slotDefaults,
        paramDefaults,
      })
      setWorkflowReplaced(true)
      showToast(
        t('settings.skills.replaced', {
          slots: parsed.analysis.slots.length,
          params: parsed.analysis.params.length,
        }),
      )
    } catch (error) {
      showToast(importErrorMessage(error))
    }
  }

  function archiveConfigPayload(): ArchiveStageConfigMap {
    const payload: ArchiveStageConfigMap = {}
    for (const id of archiveStageIds) {
      const draft = archiveDrafts[id]
      const config: ArchiveStageConfig = skillStagePayload(draft, archiveSampling[id])
      if (id !== 'main') {
        const positive = draft.positive.trim()
        const negative = draft.negative.trim()
        if (positive) config.positive = positive
        if (negative) config.negative = negative
      }
      payload[id] = config
    }
    return payload
  }

  function generationPayload(id: SingleStageId) {
    return skillStagePayload(generationDraft, singleStageDefaults(id))
  }

  async function saveBuiltinSkill() {
    const userId = auth.session?.user.id
    const entry = selectedEntry
    if (!userId || !entry || savingSkillDraft) return
    setSavingSkillDraft(true)
    try {
      const patch: Partial<SkillSettings> = {
        prompt: builtinPromptDraft.trim(),
        negativePrompt: builtinNegativeDraft.trim(),
      }
      if (entry.id === 'archive') patch.archive = archiveConfigPayload()
      else if (isSingleStageBuiltin(entry)) patch.generation = generationPayload(entry.id)
      await saveSkillSettings(userId, entry.id, patch)
      applyDraftForEntry(selectedEntry)
      showToast(t('settings.skills.saved'))
    } catch {
      showToast(t('settings.skills.saveFailed'))
    } finally {
      setSavingSkillDraft(false)
    }
  }

  async function saveCustomSkill() {
    const draft = customDraft
    const userId = auth.session?.user.id
    if (!draft || !userId || savingSkillDraft) return
    const name = draft.name.trim()
    if (!name) {
      showToast(t('settings.skills.nameRequired'))
      return
    }
    setSavingSkillDraft(true)
    try {
      const saved = await saveCustomSkillRecord(userId, {
        ...draft,
        name,
        description: draft.description.trim(),
        enabled: draft.enabled || (isNewSkill && enabledSkillCount() === 0),
        slotDefaults: { ...draft.slotDefaults },
        paramDefaults: comparableCustom(draft).paramDefaults,
        updatedAt: Date.now(),
      })
      setIsNewSkill(false)
      setWorkflowReplaced(false)
      setSelectedSkillId(saved.skillId)
      setCustomDraft(JSON.parse(JSON.stringify(saved)) as CustomSkillRecord)
      showToast(t('settings.skills.saved'))
    } catch {
      showToast(t('settings.skills.saveFailed'))
    } finally {
      setSavingSkillDraft(false)
    }
  }

  function saveSkillDraft() {
    if (selectedEntry?.kind === 'builtin') void saveBuiltinSkill()
    else void saveCustomSkill()
  }

  async function deleteWorkflowSkill() {
    const userId = auth.session?.user.id
    const entry = selectedEntry
    if (!userId || !entry || entry.kind !== 'custom') return
    if (isNewSkill) {
      if (window.confirm(t('settings.skills.discardNewConfirm'))) discardNewSkill()
      return
    }
    const record = entry.record
    if (!record) return
    if (record.enabled && enabledSkillCount() <= 1) {
      showToast(t('settings.skills.keepOne'))
      return
    }
    if (!window.confirm(t('settings.skills.deleteConfirm', { name: record.name }))) return
    try {
      await removeCustomSkillRecord(userId, record.skillId)
      setCustomDraft(null)
      setIsNewSkill(false)
      const list = skillEntries()
      const first = list[0] ?? null
      setSelectedSkillId(first?.id ?? 't2i')
      applyDraftForEntry(first)
      showToast(t('settings.skills.deleted'))
    } catch {
      showToast(t('settings.skills.deleteFailed'))
    }
  }

  function renderParamControl(field: SkillParamField, listPrefix: 'board' | 'skill') {
    if (!customDraft) return null
    if (field.kind === 'boolean') {
      return (
        <UiSwitch
          checked={Boolean(customDraft.paramDefaults[field.id])}
          onCheckedChange={() => toggleParamDraft(field)}
          label={field.label}
        />
      )
    }
    if (field.kind === 'number') {
      return (
        <span className="ui-control ui-control--sm skills-param-control">
          <input
            className="ui-control__input"
            type="number"
            min={field.min}
            max={field.max}
            step={field.step}
            value={String(customDraft.paramDefaults[field.id] ?? '')}
            aria-label={field.label}
            onChange={(event) => setParamDraft(field, event)}
          />
        </span>
      )
    }
    return (
      <>
        <span className="ui-control ui-control--sm skills-param-control">
          <input
            className="ui-control__input"
            type="text"
            spellCheck={false}
            list={`${listPrefix}-param-${field.id}`}
            value={String(customDraft.paramDefaults[field.id] ?? '')}
            aria-label={field.label}
            onChange={(event) => setParamDraft(field, event)}
          />
        </span>
        <datalist id={`${listPrefix}-param-${field.id}`}>
          {(field.suggestions ?? []).map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
      </>
    )
  }

  return (
    <section className="settings-page settings-page-skills" aria-label={t('settings.skills.aria')} style={style}>
      <div className="skills-layout">
        <aside className="skills-rail">
          <header className="skills-rail-head">
            <span className="settings-eyebrow">{t('settings.skills.eyebrow')}</span>
            <div className="skills-rail-title">
              <h1 tabIndex={-1}>{t('settings.skills.title')}</h1>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={importingSkill}
                onClick={() => void importWorkflow()}
              >
                <svg className="icon" aria-hidden="true">
                  <use href="#i-plus" />
                </svg>
                {t('settings.skills.add')}
              </button>
            </div>
            <p className="skills-rail-desc">{t('settings.skills.desc')}</p>
            <div className="settings-input-shell ui-control skills-search">
              <span className="ui-control__affix" aria-hidden="true">
                <svg className="icon">
                  <use href="#i-search" />
                </svg>
              </span>
              <input
                value={skillsQuery}
                className="ui-control__input"
                type="search"
                spellCheck={false}
                aria-label={t('settings.skills.searchAria')}
                placeholder={t('settings.skills.searchPlaceholder')}
                onChange={(event) => setSkillsQuery(event.target.value)}
              />
            </div>
          </header>{auth.session?.user.id && <SkillPackagesSection userId={auth.session.user.id} query={skillsQuery} />}

          <div className="skills-groups">
            {skillGroups.length === 0 && (
              <p className="skills-empty">
                {skillsQuery ? t('settings.searchEmpty') : t('settings.skills.noSkills')}
              </p>
            )}
            {skillGroups.map((group) => (
              <div key={group.label} className="skills-group">
                <span className="skills-group-label">
                  {group.label}
                  <em>{group.items.length}</em>
                </span>
                {group.items.map((entry) => (
                  <div
                    key={entry.id}
                    className={`skills-item${selectedEntry?.id === entry.id ? ' is-active' : ''}${!entry.enabled ? ' is-off' : ''}`}
                  >
                    <button
                      type="button"
                      className="skills-item-main"
                      onClick={() => selectSkillEntry(entry)}
                    >
                      <span className="skills-item-icon" aria-hidden="true">
                        <svg className="icon">
                          <use href={`#${entry.icon}`} />
                        </svg>
                      </span>
                      <span className="skills-item-copy">
                        <b>
                          {skillEntryName(entry)}
                          {isNewSkill && entry.id === selectedSkillId && (
                            <i className="skills-draft-tag">{t('settings.skills.untitledDraft')}</i>
                          )}
                        </b>
                        <small>{skillEntryDesc(entry)}</small>
                      </span>
                    </button>
                    <UiSwitch
                      className="skills-item-switch"
                      checked={entry.enabled}
                      onClick={(event) => event.stopPropagation()}
                      onCheckedChange={() => void toggleSkill(entry)}
                      label={t('settings.skills.switchAria', { name: skillEntryName(entry) })}
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>

          <p className="skills-rail-foot">{t('settings.skills.listNote')}</p>
        </aside>

        {selectedEntry ? (
          <div className="skills-detail">
            {selectedBuiltin ? (
              <header className="skills-detail-head">
                <span className="skills-detail-icon" aria-hidden="true">
                  <svg className="icon">
                    <use href={`#${selectedEntry.icon}`} />
                  </svg>
                </span>
                <div className="skills-detail-copy">
                  <div className="skills-detail-titleline">
                    <h1 tabIndex={-1}>{skillEntryName(selectedEntry)}</h1>
                    <span className="settings-chip is-quiet">{t('settings.skills.builtin')}</span>
                    <span className="settings-chip">{t('settings.skills.builtinLocked')}</span>
                  </div>
                  <p className="skills-detail-desc">{skillEntryDesc(selectedEntry)}</p>
                </div>
                <UiSwitch
                  checked={selectedEntry.enabled}
                  onCheckedChange={() => void toggleSkill(selectedEntry)}
                  label={t('settings.skills.switchAria', { name: skillEntryName(selectedEntry) })}
                />
              </header>
            ) : customDraft ? (
              <header className="skills-detail-head">
                <span className="skills-detail-icon" aria-hidden="true">
                  <svg className="icon">
                    <use href={`#${customDraft.icon}`} />
                  </svg>
                </span>
                <div className="skills-detail-copy">
                  <div className="skills-detail-titleline">
                    <input
                      value={customDraft.name}
                      className="skills-name-input"
                      type="text"
                      maxLength={40}
                      spellCheck={false}
                      aria-label={t('settings.skills.name')}
                      placeholder={t('settings.skills.namePlaceholder')}
                      onChange={(event) => {
                        const value = event.target.value
                        updateCustomDraft((draft) => ({ ...draft, name: value }))
                      }}
                    />
                    <span className="settings-chip is-quiet">{t('settings.skills.custom')}</span>
                    {isNewSkill && <span className="settings-chip">{t('settings.skills.untitledDraft')}</span>}
                  </div>
                  <input
                    value={customDraft.description}
                    className="skills-desc-input"
                    type="text"
                    maxLength={80}
                    spellCheck={false}
                    aria-label={t('settings.skills.description')}
                    placeholder={t('settings.skills.descriptionPlaceholder')}
                    onChange={(event) => {
                      const value = event.target.value
                      updateCustomDraft((draft) => ({ ...draft, description: value }))
                    }}
                  />
                </div>
                <div className="skills-detail-actions">
                  <UiSwitch
                    checked={customDraft.enabled}
                    onCheckedChange={() => void toggleSkill(selectedEntry)}
                    label={t('settings.skills.switchAria', {
                      name: customDraft.name || t('settings.skills.untitled'),
                    })}
                  />
                  <button
                    type="button"
                    className="icon-btn skills-delete"
                    aria-label={t('settings.skills.delete')}
                    onClick={() => void deleteWorkflowSkill()}
                  >
                    <svg className="icon" aria-hidden="true">
                      <use href="#i-trash" />
                    </svg>
                  </button>
                </div>
              </header>
            ) : null}

            {selectedBuiltin && (
              <div className="skills-detail-body">
                {isArchiveSelected ? (
                  <div className="settings-section">
                    <div className="settings-section-head">
                      <h2>{t('settings.skills.stageConfig')}</h2>
                      <span>{t('settings.skills.stageConfigMono')}</span>
                    </div>
                    <div className="skills-stage-boards">
                      <article className="settings-card skills-stage-board">
                        <header className="skills-stage-head">
                          <span className="skills-stage-index">01</span>
                          <b>{t('stages.main')}</b>
                          <span className="settings-badge is-muted">{t('settings.skills.stageMain')}</span>
                        </header>
                        <div className="settings-field">
                          <label className="settings-field-label" htmlFor="archive-main-positive">
                            {t('settings.skills.positive')}
                          </label>
                          <textarea
                            id="archive-main-positive"
                            value={builtinPromptDraft}
                            className="settings-textarea"
                            rows={3}
                            spellCheck={false}
                            placeholder={t('settings.skills.positivePlaceholder')}
                            onChange={(event) => setBuiltinPromptDraft(event.target.value)}
                          ></textarea>
                        </div>
                        <div className="settings-field">
                          <label className="settings-field-label" htmlFor="archive-main-negative">
                            {t('settings.skills.negative')}
                          </label>
                          <textarea
                            id="archive-main-negative"
                            value={builtinNegativeDraft}
                            className="settings-textarea"
                            rows={2}
                            spellCheck={false}
                            placeholder={t('settings.skills.negativePlaceholder')}
                            onChange={(event) => setBuiltinNegativeDraft(event.target.value)}
                          ></textarea>
                        </div>
                        <SkillStageControls
                          label={t('stages.main')}
                          draft={archiveDrafts.main}
                          hint={archiveSizeHint('main')}
                          widthPlaceholder={String(archiveSampling.main.width)}
                          heightPlaceholder={String(archiveSampling.main.height)}
                          onFieldChange={(field, value) => setArchiveField('main', field, value)}
                        />
                      </article>

                      {(['turnaround', 'breakdown'] as const).map((id) => (
                        <article key={id} className="settings-card skills-stage-board">
                          <header className="skills-stage-head">
                            <span className="skills-stage-index">{id === 'turnaround' ? '02' : '03'}</span>
                            <b>{t(`stages.${id}`)}</b>
                            <span className="settings-badge is-muted">{t('settings.skills.stageSheet')}</span>
                          </header>
                          <div className="settings-field">
                            <label className="settings-field-label" htmlFor={`archive-${id}-positive`}>
                              {t('settings.skills.positive')}
                            </label>
                            <textarea
                              id={`archive-${id}-positive`}
                              value={archiveDrafts[id].positive}
                              className="settings-textarea"
                              rows={3}
                              spellCheck={false}
                              placeholder={archiveStagePlaceholders[id].positive}
                              onChange={(event) => setArchiveText(id, 'positive', event.target.value)}
                            ></textarea>
                          </div>
                          <div className="settings-field">
                            <label className="settings-field-label" htmlFor={`archive-${id}-negative`}>
                              {t('settings.skills.negative')}
                            </label>
                            <textarea
                              id={`archive-${id}-negative`}
                              value={archiveDrafts[id].negative}
                              className="settings-textarea"
                              rows={2}
                              spellCheck={false}
                              placeholder={archiveStagePlaceholders[id].negative}
                              onChange={(event) => setArchiveText(id, 'negative', event.target.value)}
                            ></textarea>
                          </div>
                          <SkillStageControls
                            label={t(`stages.${id}`)}
                            draft={archiveDrafts[id]}
                            hint={archiveSizeHint(id)}
                            widthPlaceholder={String(archiveSampling[id].width)}
                            heightPlaceholder={String(archiveSampling[id].height)}
                            onFieldChange={(field, value) => setArchiveField(id, field, value)}
                          />
                        </article>
                      ))}
                    </div>
                    <p className="settings-note">{t('settings.skills.stageConfigHint')}</p>
                  </div>
                ) : (
                  <>
                    <div className="settings-section">
                      <div className="settings-section-head">
                        <h2>{t('settings.skills.prompts')}</h2>
                        <span>{t('settings.skills.promptsMono')}</span>
                      </div>
                      <div className="settings-card">
                        <div className="settings-field">
                          <label className="settings-field-label" htmlFor="skillDefaultPrompt">
                            {t('settings.skills.positive')}
                          </label>
                          <textarea
                            id="skillDefaultPrompt"
                            value={builtinPromptDraft}
                            className="settings-textarea"
                            rows={4}
                            spellCheck={false}
                            placeholder={t('settings.skills.positivePlaceholder')}
                            onChange={(event) => setBuiltinPromptDraft(event.target.value)}
                          ></textarea>
                        </div>
                        <div className="settings-field">
                          <label className="settings-field-label" htmlFor="skillDefaultNegative">
                            {t('settings.skills.negative')}
                          </label>
                          <textarea
                            id="skillDefaultNegative"
                            value={builtinNegativeDraft}
                            className="settings-textarea"
                            rows={2}
                            spellCheck={false}
                            placeholder={t('settings.skills.negativePlaceholder')}
                            onChange={(event) => setBuiltinNegativeDraft(event.target.value)}
                          ></textarea>
                        </div>
                      </div>
                      <p className="settings-note">{t('settings.skills.promptHint')}</p>
                    </div>

                    <div className="settings-section">
                      <div className="settings-section-head">
                        <h2>{t('settings.skills.generation')}</h2>
                        <span>{t('settings.skills.generationMono')}</span>
                      </div>
                      <div className="settings-card skills-stage-board">
                        <SkillStageControls
                          label={skillEntryName(selectedEntry)}
                          draft={generationDraft}
                          hint={t('settings.skills.sizeComposerHint')}
                          onFieldChange={setGenerationField}
                        />
                      </div>
                      <p className="settings-note">{t('settings.skills.generationHint')}</p>
                    </div>
                  </>
                )}
              </div>
            )}

            {!selectedBuiltin && customDraft && (
              <div className="skills-detail-body">
                <div className="settings-section">
                  <div className="settings-section-head">
                    <h2>{t('settings.skills.identity')}</h2>
                    <span>{t('settings.skills.identityMono')}</span>
                  </div>
                  <div className="settings-card">
                    <div className="settings-field">
                      <span className="settings-field-label">{t('settings.skills.icon')}</span>
                      <div className="skills-icon-grid">
                        {iconOptions.map((icon) => (
                          <button
                            key={icon}
                            type="button"
                            className={`skills-icon-option${customDraft.icon === icon ? ' is-active' : ''}`}
                            aria-label={icon}
                            onClick={() => updateCustomDraft((draft) => ({ ...draft, icon }))}
                          >
                            <svg className="icon" aria-hidden="true">
                              <use href={`#${icon}`} />
                            </svg>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="settings-section">
                  <div className="settings-section-head">
                    <h2>{t('settings.skills.workflow')}</h2>
                    <span>{t('settings.skills.workflowMono')}</span>
                  </div>
                  <div className="settings-card skills-workflow">
                    <span className="skills-workflow-icon" aria-hidden="true">
                      <svg className="icon">
                        <use href="#i-file" />
                      </svg>
                    </span>
                    <div className="skills-workflow-copy">
                      <b>{customDraft.analysis.importedFileName}</b>
                      <small>
                        {t('settings.skills.workflowStats', {
                          nodes: customDraft.analysis.nodeCount,
                          slots: customDraft.analysis.slots.length,
                          params: customDraft.analysis.params.length,
                        })}
                      </small>
                    </div>
                    {customDraft.analysis.imageInputId && (
                      <span className="settings-badge is-muted">{t('settings.skills.workflowImage')}</span>
                    )}
                    <span className="settings-badge is-muted">{t('settings.skills.workflowReadonly')}</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => void replaceWorkflow()}
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-refresh" />
                      </svg>
                      {t('settings.skills.replaceWorkflow')}
                    </button>
                  </div>
                  <p className="settings-note">{t('settings.skills.workflowNote')}</p>
                </div>

                {customSections.length > 0 && (
                  <div className="settings-section">
                    <div className="settings-section-head">
                      <h2>{t('settings.skills.sections')}</h2>
                      <span>{t('settings.skills.sectionsCount', { n: customSections.length })}</span>
                    </div>
                    <div className="settings-card skills-section-boards">
                      {customSections.map((section) => (
                        <article key={section.id} className="skills-config-board">
                          <header className="skills-config-board-head">
                            <span className="skills-config-board-index">{section.index}</span>
                            <b>{section.title}</b>
                            <span className="settings-badge is-muted">
                              {t('settings.skills.sectionSampler')}
                            </span>
                          </header>
                          {section.positiveSlots.map((slot) => (
                            <div key={slot.id} className="settings-field skills-slot-field">
                              <label className="settings-field-label" htmlFor={`board-${slot.id}`}>
                                {t('settings.skills.positive')} · {slot.label}
                                <code>{slot.id}</code>
                              </label>
                              <textarea
                                id={`board-${slot.id}`}
                                value={customDraft.slotDefaults[slot.id] ?? ''}
                                className="settings-textarea"
                                rows={2}
                                spellCheck={false}
                                placeholder={slot.defaultValue}
                                onChange={(event) => setSlotDefault(slot.id, event.target.value)}
                              ></textarea>
                            </div>
                          ))}
                          {section.negativeSlots.map((slot) => (
                            <div key={slot.id} className="settings-field skills-slot-field">
                              <label className="settings-field-label" htmlFor={`board-${slot.id}`}>
                                {t('settings.skills.negative')} · {slot.label}
                                <code>{slot.id}</code>
                              </label>
                              <textarea
                                id={`board-${slot.id}`}
                                value={customDraft.slotDefaults[slot.id] ?? ''}
                                className="settings-textarea"
                                rows={2}
                                spellCheck={false}
                                placeholder={slot.defaultValue}
                                onChange={(event) => setSlotDefault(slot.id, event.target.value)}
                              ></textarea>
                            </div>
                          ))}
                          {!section.positiveSlots.length && !section.negativeSlots.length && (
                            <p className="skills-inline-empty">
                              {t('settings.skills.sectionNoPrompts')}
                            </p>
                          )}
                          {section.params.length > 0 && (
                            <div className="skills-config-board-params">
                              <span className="skills-param-group-label">
                                {t('settings.skills.sectionParams')}
                              </span>
                              <div className="skills-board-param-grid">
                                {section.params.map((field) => (
                                  <div key={field.id} className="skills-board-param">
                                    <span className="skills-board-param-label">
                                      {field.label}
                                      <code>{field.id}</code>
                                    </span>
                                    {renderParamControl(field, 'board')}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                    <p className="settings-note">{t('settings.skills.sectionsHint')}</p>
                  </div>
                )}

                {(!customSections.length ||
                  visiblePositiveSlots.length > 0 ||
                  visibleNegativeSlots.length > 0) && (
                  <div className="settings-section">
                    <div className="settings-section-head">
                      <h2>
                        {customSections.length
                          ? t('settings.skills.otherSlots')
                          : t('settings.skills.slots')}
                      </h2>
                      <span>
                        {t('settings.skills.slotsCount', {
                          positive: visiblePositiveSlots.length,
                          negative: visibleNegativeSlots.length,
                        })}
                      </span>
                    </div>
                    <div className="settings-card">
                      {visiblePositiveSlots.length > 0 && (
                        <div className="skills-slot-block">
                          <span className="skills-slot-label">{t('settings.skills.positiveSlots')}</span>
                          {visiblePositiveSlots.map((slot) => (
                            <div key={slot.id} className="settings-field skills-slot-field">
                              <label className="settings-field-label" htmlFor={`slot-${slot.id}`}>
                                {slot.label}
                                <code>{slot.id}</code>
                              </label>
                              <textarea
                                id={`slot-${slot.id}`}
                                value={customDraft.slotDefaults[slot.id] ?? ''}
                                className="settings-textarea"
                                rows={2}
                                spellCheck={false}
                                placeholder={slot.defaultValue}
                                onChange={(event) => setSlotDefault(slot.id, event.target.value)}
                              ></textarea>
                            </div>
                          ))}
                        </div>
                      )}
                      {visibleNegativeSlots.length > 0 && (
                        <div className="skills-slot-block">
                          <span className="skills-slot-label">{t('settings.skills.negativeSlots')}</span>
                          {visibleNegativeSlots.map((slot) => (
                            <div key={slot.id} className="settings-field skills-slot-field">
                              <label className="settings-field-label" htmlFor={`slot-${slot.id}`}>
                                {slot.label}
                                <code>{slot.id}</code>
                              </label>
                              <textarea
                                id={`slot-${slot.id}`}
                                value={customDraft.slotDefaults[slot.id] ?? ''}
                                className="settings-textarea"
                                rows={2}
                                spellCheck={false}
                                placeholder={slot.defaultValue}
                                onChange={(event) => setSlotDefault(slot.id, event.target.value)}
                              ></textarea>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <p className="settings-note">{t('settings.skills.slotHint')}</p>
                  </div>
                )}

                {(!customSections.length || visibleParamGroups.length > 0) && (
                  <div className="settings-section">
                    <div className="settings-section-head">
                      <h2>
                        {customSections.length
                          ? t('settings.skills.otherParams')
                          : t('settings.skills.params')}
                      </h2>
                      <span>{t('settings.skills.paramsMono')}</span>
                    </div>
                    {visibleParamGroups.length > 0 ? (
                      <div className="settings-card">
                        {visibleParamGroups.map((group) => (
                          <div key={group.name} className="skills-param-group">
                            <span className="skills-param-group-label">{group.name}</span>
                            {group.fields.map((field) => (
                              <div key={field.id} className="skills-param-row">
                                <div className="skills-param-copy">
                                  <b>{field.label}</b>
                                  <code>{field.id}</code>
                                </div>
                                {renderParamControl(field, 'skill')}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="settings-card skills-card-empty">
                        {t('settings.skills.noParams')}
                      </div>
                    )}
                    <p className="settings-note">{t('settings.skills.paramsHint')}</p>
                  </div>
                )}
              </div>
            )}

            <footer className="skills-detail-foot">
              <span className="settings-default">
                {skillDirty ? t('settings.skills.unsaved') : t('settings.skills.savedHint')}
              </span>
              <div className="settings-skill-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={!skillDirty || savingSkillDraft}
                  onClick={resetSkillDraft}
                >
                  {isNewSkill ? t('settings.skills.discard') : t('settings.skills.reset')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!skillDirty || savingSkillDraft}
                  onClick={saveSkillDraft}
                >
                  {savingSkillDraft ? t('settings.skills.saving') : t('settings.skills.save')}
                </button>
              </div>
            </footer>
          </div>
        ) : (
          <div className="skills-detail skills-detail-empty">
            <svg className="icon" aria-hidden="true">
              <use href="#i-layers" />
            </svg>
            <b>{t('settings.skills.noSkills')}</b>
            <p>{t('settings.skills.emptyCustom')}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={importingSkill}
              onClick={() => void importWorkflow()}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-plus" />
              </svg>
              {t('settings.skills.add')}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}