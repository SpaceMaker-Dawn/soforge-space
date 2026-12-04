import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
  type ChangeEvent,
} from 'react'
import { UiDrawer, UiSelect, UiSwitch } from '@soforge/react-ui'
import type { UiSelectOption } from '@soforge/react-ui'
import { useSkillSettings, useCustomSkills } from '@/services/skills'
import { showToast } from '@/services/toast'
import { ratioOptions, workspaceModes } from '@/workspace/data/config'
import { archiveSamplingDefaults, archiveStageDefaults } from '@/workspace/data/workflows'
import { isBuiltinSkillId } from '@/workspace/types'
import type {
  ArchiveSheetStage,
  ArchiveStage,
  ArchiveStageConfig,
  ArchiveStagePrompts,
  ArchiveStageSampling,
  ArchiveStageSamplingMap,
  CustomSkillRecord,
  RatioOption,
  SkillGenerationConfig,
  SkillParamField,
  SkillGenerationDefaults,
} from '@/workspace/types'
import { useI18n } from '@/i18n'

export interface AdvancedPayload {
  seed: string
  steps: string
  cfg: string
  stagePrompts?: ArchiveStagePrompts
  stageSampling?: ArchiveStageSamplingMap
  customParams?: Record<string, number | string | boolean>
}

export interface ComposerAdvancedDrawerHandle {
  buildPayload: () => AdvancedPayload
}

export interface ComposerAdvancedDrawerProps {
  mode: SkillGenerationDefaults['id']
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 比例、尺寸、张数与负向提示词由输入区持有状态，这里只做控件渲染与回写 */
  ratio: RatioOption
  onRatioChange: (ratio: string) => void
  count: number
  onCountChange: (delta: number) => void
  negative: string
  onNegativeChange: (text: string) => void
}

interface StagePromptDraft {
  positive: string
  negative: string
  replaceNegative: boolean
  open: boolean
  builtinOpen: boolean
}

interface SamplingDraft {
  steps: string
  cfg: string
  seed: string
}

const emptyStageDraft = (): StagePromptDraft => ({
  positive: '',
  negative: '',
  replaceNegative: false,
  open: false,
  builtinOpen: false,
})

const archiveStageDefs: { id: ArchiveSheetStage; index: string; defaults: { positive: string; negative: string } }[] = [
  { id: 'turnaround', index: '02', defaults: archiveStageDefaults('turnaround') },
  { id: 'breakdown', index: '03', defaults: archiveStageDefaults('breakdown') },
]

const archiveSamplingDefs: { id: ArchiveStage; index: string }[] = [
  { id: 'main', index: '01' },
  { id: 'turnaround', index: '02' },
  { id: 'breakdown', index: '03' },
]

const samplingDefaults = archiveSamplingDefaults()

function samplingDraft(stage: ArchiveStage, config: ArchiveStageConfig | undefined): SamplingDraft {
  return {
    steps: String(config?.steps ?? samplingDefaults[stage].steps),
    cfg: String(config?.cfg ?? samplingDefaults[stage].cfg),
    seed: config?.seed == null ? '' : String(config.seed),
  }
}

function initialStageDrafts(): Record<ArchiveSheetStage, StagePromptDraft> {
  return { turnaround: emptyStageDraft(), breakdown: emptyStageDraft() }
}

export const ComposerAdvancedDrawer = forwardRef<
  ComposerAdvancedDrawerHandle,
  ComposerAdvancedDrawerProps
>(function ComposerAdvancedDrawer(
  {
    mode,
    open,
    onOpenChange,
    ratio,
    onRatioChange,
    count,
    onCountChange,
    negative,
    onNegativeChange,
  },
  ref,
) {
  const { t } = useI18n()
  const skillSettings = useSkillSettings()
  const customSkills = useCustomSkills()

  const ratioSelectOptions: UiSelectOption[] = useMemo(
    () =>
      ratioOptions.map((item) => ({
        value: item.ratio,
        label: item.aspect,
        description: item.res,
      })),
    [],
  )

  const modeConfig = useMemo(
    () => workspaceModes.find((item) => item.id === mode) ?? workspaceModes[0]!,
    [mode],
  )
  const customSkill: CustomSkillRecord | null = useMemo(
    () =>
      isBuiltinSkillId(mode)
        ? null
        : customSkills.find((item) => item.skillId === mode) ?? null,
    [customSkills, mode],
  )
  const isCustom = Boolean(customSkill)
  const isArchive = mode === 'archive'

  const [seed, setSeed] = useState('')
  const [steps, setSteps] = useState(modeConfig.defaultSteps)
  const [cfgValue, setCfgValue] = useState(modeConfig.defaultCfg)
  const [archiveStageDrafts, setArchiveStageDrafts] =
    useState<Record<ArchiveSheetStage, StagePromptDraft>>(initialStageDrafts)
  const [archiveSamplingDrafts, setArchiveSamplingDrafts] = useState<Record<ArchiveStage, SamplingDraft>>(
    () => ({
      main: samplingDraft('main', skillSettings.archive?.archive?.main),
      turnaround: samplingDraft('turnaround', skillSettings.archive?.archive?.turnaround),
      breakdown: samplingDraft('breakdown', skillSettings.archive?.archive?.breakdown),
    }),
  )
  const [customParamValues, setCustomParamValues] = useState<Record<string, string | boolean>>({})

  const customParamFields: SkillParamField[] = useMemo(
    () => customSkill?.analysis.params.filter((field) => field.kind !== 'image') ?? [],
    [customSkill],
  )
  const customParamGroups = useMemo(() => {
    const groups: { name: string; fields: SkillParamField[] }[] = []
    for (const field of customParamFields) {
      let group = groups.find((item) => item.name === field.group)
      if (!group) {
        group = { name: field.group, fields: [] }
        groups.push(group)
      }
      group.fields.push(field)
    }
    return groups
  }, [customParamFields])

  const generationConfig = isBuiltinSkillId(mode) && mode !== 'archive'
    ? skillSettings[mode]?.generation
    : undefined
  const archiveConfig = skillSettings.archive?.archive

  function resetArchiveSampling() {
    setArchiveSamplingDrafts({
      main: samplingDraft('main', skillSettings.archive?.archive?.main),
      turnaround: samplingDraft('turnaround', skillSettings.archive?.archive?.turnaround),
      breakdown: samplingDraft('breakdown', skillSettings.archive?.archive?.breakdown),
    })
  }

  function syncStagePromptsFromSettings() {
    const next = initialStageDrafts()
    for (const { id } of archiveStageDefs) {
      const config = skillSettings.archive?.archive?.[id]
      next[id] = {
        ...emptyStageDraft(),
        positive: config?.positive ?? '',
        negative: config?.negative ?? '',
      }
    }
    setArchiveStageDrafts(next)
  }

  function syncCustomParams() {
    const skill = customSkill
    const next: Record<string, string | boolean> = {}
    if (skill) {
      for (const field of skill.analysis.params) {
        if (field.kind === 'image') continue
        const value = skill.paramDefaults[field.id] ?? field.value
        next[field.id] = field.kind === 'boolean' ? Boolean(value) : String(value ?? '')
      }
    }
    setCustomParamValues(next)
  }

  /** 设置页的生成配置作为输入区默认值；角色档案走分段预填，这里只服务单段内置技能 */
  function generationDefaults(): SkillGenerationConfig | undefined {
    return isBuiltinSkillId(mode) && mode !== 'archive' ? skillSettings[mode]?.generation : undefined
  }

  function syncSingleStageDefaults() {
    const config = modeConfig
    const saved = generationDefaults()
    setSteps(saved?.steps != null ? String(saved.steps) : config.defaultSteps)
    setCfgValue(saved?.cfg != null ? String(saved.cfg) : config.defaultCfg)
    setSeed(saved?.seed == null ? '' : String(saved.seed))
  }

  // 模式切换等同于整体重置：单段默认值、分段采样、分段提示词与自定义参数
  useEffect(() => {
    syncSingleStageDefaults()
    resetArchiveSampling()
    syncStagePromptsFromSettings()
    syncCustomParams()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode])

  // 设置页保存后把新的单段默认值同步进当前会话的高级面板。
  useEffect(() => {
    if (isArchive) return
    syncSingleStageDefaults()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generationConfig, isArchive, mode])

  // 设置页保存后把新的分段默认值同步进当前会话的高级面板。
  useEffect(() => {
    if (!isArchive) return
    resetArchiveSampling()
    syncStagePromptsFromSettings()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archiveConfig, isArchive])

  // 自定义技能可能在挂载后异步载入，参数默认值随记录更新。
  useEffect(() => {
    syncCustomParams()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customSkill])

  function isStageCustom(stage: ArchiveSheetStage) {
    const draft = archiveStageDrafts[stage]
    return Boolean(draft.positive.trim() || draft.negative.trim())
  }

  function toggleStageEditor(stage: ArchiveSheetStage) {
    setArchiveStageDrafts((prev) => ({
      ...prev,
      [stage]: { ...prev[stage], open: !prev[stage].open },
    }))
  }

  function toggleStageBuiltin(stage: ArchiveSheetStage) {
    setArchiveStageDrafts((prev) => ({
      ...prev,
      [stage]: { ...prev[stage], builtinOpen: !prev[stage].builtinOpen },
    }))
  }

  function resetStage(stage: ArchiveSheetStage) {
    setArchiveStageDrafts((prev) => ({ ...prev, [stage]: emptyStageDraft() }))
  }

  function updateStageDraft(stage: ArchiveSheetStage, patch: Partial<StagePromptDraft>) {
    setArchiveStageDrafts((prev) => ({ ...prev, [stage]: { ...prev[stage], ...patch } }))
  }

  function setCustomParam(field: SkillParamField, event: ChangeEvent<HTMLInputElement>) {
    const value = event.target.value
    setCustomParamValues((prev) => ({ ...prev, [field.id]: value }))
  }

  function toggleCustomBool(field: SkillParamField, checked: boolean) {
    setCustomParamValues((prev) => ({ ...prev, [field.id]: checked }))
  }

  function stagePromptPayload(): ArchiveStagePrompts | undefined {
    if (!isArchive) return undefined
    const payload: ArchiveStagePrompts = {}
    for (const { id } of archiveStageDefs) {
      const draft = archiveStageDrafts[id]
      const positive = draft.positive.trim()
      const stageNegative = draft.negative.trim()
      if (!positive && !stageNegative) continue
      payload[id] = {
        ...(positive ? { positive } : {}),
        ...(stageNegative ? { negative: stageNegative } : {}),
        ...(stageNegative && draft.replaceNegative ? { replaceNegative: true } : {}),
      }
    }
    return Object.keys(payload).length ? payload : undefined
  }

  /**
   * 分辨率、采样器、调度器与降噪在设置页维护；高级面板不重复渲染这些控件，
   * 但必须原样透传，否则设置页的改动到不了本次生成。
   */
  function stageOverrides(stage: ArchiveStage): Partial<ArchiveStageSampling> {
    const config = skillSettings.archive?.archive?.[stage]
    return {
      ...(config?.width != null && config?.height != null ? { width: config.width, height: config.height } : {}),
      ...(config?.sampler ? { sampler: config.sampler } : {}),
      ...(config?.scheduler ? { scheduler: config.scheduler } : {}),
      ...(config?.denoise != null ? { denoise: config.denoise } : {}),
    }
  }

  function archiveSamplingPayload(): ArchiveStageSamplingMap | undefined {
    if (!isArchive) return undefined
    const payload: ArchiveStageSamplingMap = {}
    for (const { id } of archiveSamplingDefs) {
      const draft = archiveSamplingDrafts[id]
      const stageSteps = Number.parseInt(draft.steps, 10)
      const cfg = Number.parseFloat(draft.cfg)
      const stageSeed = Number.parseInt(draft.seed, 10)
      payload[id] = {
        steps: Number.isFinite(stageSteps) ? Math.min(150, Math.max(1, stageSteps)) : samplingDefaults[id].steps,
        cfg: Number.isFinite(cfg) ? Math.min(30, Math.max(0, cfg)) : samplingDefaults[id].cfg,
        ...(Number.isFinite(stageSeed) ? { seed: Math.max(0, stageSeed) } : {}),
        ...stageOverrides(id),
      }
    }
    return payload
  }

  function customParamPayload(): Record<string, number | string | boolean> | undefined {
    const skill = customSkill
    if (!skill) return undefined
    const payload: Record<string, number | string | boolean> = {}
    for (const field of skill.analysis.params) {
      if (field.kind === 'image') continue
      const raw = customParamValues[field.id]
      if (field.kind === 'boolean') {
        payload[field.id] = Boolean(raw)
        continue
      }
      if (field.kind === 'number') {
        const value = Number.parseFloat(String(raw ?? ''))
        if (!Number.isFinite(value)) continue
        const min = field.min ?? Number.NEGATIVE_INFINITY
        const max = field.max ?? Number.POSITIVE_INFINITY
        payload[field.id] = Math.min(max, Math.max(min, value))
        continue
      }
      payload[field.id] = String(raw ?? '')
    }
    return payload
  }

  function buildPayload(): AdvancedPayload {
    return {
      seed: seed.trim(),
      steps: steps.trim(),
      cfg: cfgValue.trim(),
      stagePrompts: stagePromptPayload(),
      stageSampling: archiveSamplingPayload(),
      customParams: customParamPayload(),
    }
  }

  useImperativeHandle(ref, () => ({ buildPayload }))

  const customStageCount = archiveStageDefs.filter((stage) => isStageCustom(stage.id)).length

  return (
    <UiDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={null}
      showClose={false}
      size={isArchive ? 'large' : 'default'}
      className="sf-site ws-advanced-drawer"
    >
      <div className="ws-advanced-head">
        <p>COMFYUI // ADVANCED</p>
        <h2>{t('composer.advanced')}</h2>
      </div>

      <div className="ws-advanced-body">
        {!isCustom && (
          <section className="adv-output">
            <header className="adv-sampling-head">
              <span className="adv-sampling-title">
                <svg className="icon">
                  <use href="#i-ws-crop" />
                </svg>
                {t('composer.generation.title')}
              </span>
              <span className="adv-sampling-hint">RATIO · SIZE · COUNT</span>
            </header>
            <div className="adv-output-grid">
              <div className="adv-field">
                <span>RATIO</span>
                <UiSelect
                  className="adv-ratio-select"
                  size="small"
                  value={ratio.ratio}
                  options={ratioSelectOptions}
                  onValueChange={(next) => onRatioChange(String(next ?? ratio.ratio))}
                  renderValue={() => (
                    <>
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-ws-crop" />
                      </svg>
                      <b>{ratio.ratio}</b>
                    </>
                  )}
                />
              </div>
              <div className="adv-field">
                <span>SIZE</span>
                <button
                  type="button"
                  className="ui-control ui-control--sm adv-control adv-size-btn"
                  title={t('composer.toasts.megapixel')}
                  onClick={() => showToast(t('composer.toasts.megapixel'))}
                >
                  <b>{ratio.res}</b>
                </button>
              </div>
              {!isArchive && (
                <div className="adv-field">
                  <span>COUNT</span>
                  <span className="ui-control ui-control--sm adv-control adv-stepper">
                    <button
                      type="button"
                      aria-label={t('composer.decreaseCount')}
                      onClick={() => onCountChange(-1)}
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-ws-minus" />
                      </svg>
                    </button>
                    <b>{count}</b>
                    <button
                      type="button"
                      aria-label={t('composer.increaseCount')}
                      onClick={() => onCountChange(1)}
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-plus" />
                      </svg>
                    </button>
                  </span>
                </div>
              )}
            </div>
          </section>
        )}

        <section className="adv-negative">
          <header className="adv-sampling-head">
            <span className="adv-sampling-title">
              <svg className="icon">
                <use href="#i-alert" />
              </svg>
              {t('composer.negative')}
            </span>
            <span className="adv-sampling-hint">NEGATIVE PROMPT</span>
          </header>
          <textarea
            value={negative}
            rows={2}
            placeholder={t('composer.negativePlaceholder')}
            aria-label={t('composer.negative')}
            onChange={(event) => onNegativeChange(event.target.value)}
          ></textarea>
        </section>

        {isCustom ? (
          <>
            {customParamGroups.length ? (
              <section className="adv-custom">
                <header className="adv-sampling-head">
                  <span className="adv-sampling-title">
                    <svg className="icon">
                      <use href="#i-ws-sliders" />
                    </svg>
                    {t('composer.customParams.title')}
                  </span>
                  <span className="adv-sampling-hint">CUSTOM SKILL</span>
                </header>
                {customParamGroups.map((group) => (
                  <div key={group.name} className="adv-custom-group">
                    <span className="adv-custom-group-name">{group.name}</span>
                    <div className="adv-custom-grid">
                      {group.fields.map((field) => {
                        const checked = Boolean(customParamValues[field.id])
                        const listId = `skill-param-${field.id.replace(/[^a-zA-Z0-9-]/g, '-')}`
                        return (
                          <div key={field.id} className="adv-field adv-custom-field">
                            <span title={field.id}>{field.label}</span>
                            {field.kind === 'boolean' ? (
                              <UiSwitch
                                checked={checked}
                                onCheckedChange={(next) => toggleCustomBool(field, next)}
                                label={field.label}
                                className={checked ? 'is-on' : undefined}
                              />
                            ) : (
                              <>
                                <span className="ui-control ui-control--sm adv-control">
                                  <input
                                    value={String(customParamValues[field.id] ?? '')}
                                    type={field.kind === 'number' ? 'number' : 'text'}
                                    min={field.min}
                                    max={field.max}
                                    step={field.step}
                                    list={field.suggestions?.length ? listId : undefined}
                                    className="ui-control__input"
                                    spellCheck={false}
                                    onChange={(event) => setCustomParam(field, event)}
                                  />
                                </span>
                                {field.suggestions?.length ? (
                                  <datalist id={listId}>
                                    {field.suggestions.map((suggestion) => (
                                      <option key={suggestion} value={suggestion}></option>
                                    ))}
                                  </datalist>
                                ) : null}
                              </>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
                <p className="adv-note">{t('composer.customParams.note')}</p>
              </section>
            ) : (
              <p className="adv-note">{t('composer.customParams.empty')}</p>
            )}
          </>
        ) : (
          <>
            <label className="adv-field">
              <span>SEED</span>
              <span className="ui-control ui-control--sm adv-control">
                <input
                  value={seed}
                  className="ui-control__input"
                  type="text"
                  placeholder={t('composer.seedPlaceholder')}
                  onChange={(event) => setSeed(event.target.value)}
                />
              </span>
            </label>

            {isArchive ? (
              <section className="adv-sampling">
                <header className="adv-sampling-head">
                  <span className="adv-sampling-title">
                    <svg className="icon">
                      <use href="#i-ws-sliders" />
                    </svg>
                    {t('composer.sampling.title')}
                  </span>
                  <span className="adv-sampling-hint">SAMPLER · EULER / SIMPLE</span>
                </header>
                <div className="adv-sampling-grid">
                  {archiveSamplingDefs.map((stage) => (
                    <div key={stage.id} className="adv-sampling-stage">
                      <span className="adv-sampling-name">
                        <i>{stage.index}</i>
                        {t(`stages.${stage.id}`)}
                      </span>
                      <label className="adv-sampling-field">
                        <span>STEPS</span>
                        <span className="ui-control ui-control--sm adv-sampling-control">
                          <input
                            value={archiveSamplingDrafts[stage.id].steps}
                            type="text"
                            inputMode="numeric"
                            className="ui-control__input"
                            aria-label={t('composer.sampling.stepsAria', { stage: t(`stages.${stage.id}`) })}
                            onChange={(event) =>
                              setArchiveSamplingDrafts((prev) => ({
                                ...prev,
                                [stage.id]: { ...prev[stage.id], steps: event.target.value },
                              }))
                            }
                          />
                        </span>
                      </label>
                      <label className="adv-sampling-field">
                        <span>CFG</span>
                        <span className="ui-control ui-control--sm adv-sampling-control">
                          <input
                            value={archiveSamplingDrafts[stage.id].cfg}
                            type="text"
                            inputMode="decimal"
                            className="ui-control__input"
                            aria-label={t('composer.sampling.cfgAria', { stage: t(`stages.${stage.id}`) })}
                            onChange={(event) =>
                              setArchiveSamplingDrafts((prev) => ({
                                ...prev,
                                [stage.id]: { ...prev[stage.id], cfg: event.target.value },
                              }))
                            }
                          />
                        </span>
                      </label>
                      <label className="adv-sampling-field">
                        <span>SEED</span>
                        <span className="ui-control ui-control--sm adv-sampling-control">
                          <input
                            value={archiveSamplingDrafts[stage.id].seed}
                            type="text"
                            inputMode="numeric"
                            placeholder={t('composer.sampling.seedAuto')}
                            className="ui-control__input"
                            aria-label={t('composer.sampling.seedAria', { stage: t(`stages.${stage.id}`) })}
                            onChange={(event) =>
                              setArchiveSamplingDrafts((prev) => ({
                                ...prev,
                                [stage.id]: { ...prev[stage.id], seed: event.target.value },
                              }))
                            }
                          />
                        </span>
                      </label>
                    </div>
                  ))}
                </div>
                <p className="adv-note adv-sampling-note">{t('composer.archiveNote')}</p>
              </section>
            ) : (
              <>
                <div className="adv-field">
                  <span>STEPS</span>
                  <span className="ui-control ui-control--sm adv-control">
                    <input
                      value={steps}
                      className="ui-control__input"
                      type="text"
                      inputMode="numeric"
                      onChange={(event) => setSteps(event.target.value)}
                    />
                  </span>
                </div>
                <div className="adv-field">
                  <span>CFG</span>
                  <span className="ui-control ui-control--sm adv-control">
                    <input
                      value={cfgValue}
                      className="ui-control__input"
                      type="text"
                      inputMode="decimal"
                      onChange={(event) => setCfgValue(event.target.value)}
                    />
                  </span>
                </div>
                <div className="adv-field adv-readonly">
                  <span>SAMPLER</span>
                  <span className="ui-control ui-control--sm adv-control adv-control--static">
                    <b>EULER · SIMPLE</b>
                  </span>
                </div>
              </>
            )}

            {isArchive ? (
              <section className="adv-stages">
                <header className="adv-stages-head">
                  <span className="adv-stages-title">
                    <svg className="icon">
                      <use href="#i-ws-sliders" />
                    </svg>
                    {t('composer.stagePrompts.title')}
                  </span>
                  <span className="adv-stages-count">
                    {customStageCount
                      ? t('composer.stagePrompts.summarySome', { n: customStageCount })
                      : t('composer.stagePrompts.summaryNone')}
                  </span>
                </header>

                {archiveStageDefs.map((stage) => {
                  const draft = archiveStageDrafts[stage.id]
                  const custom = isStageCustom(stage.id)
                  return (
                    <article key={stage.id} className={`stage-prompt${draft.open ? ' is-open' : ''}`}>
                      <button
                        type="button"
                        className="stage-prompt-head"
                        aria-expanded={draft.open}
                        aria-label={t(
                          draft.open
                            ? 'composer.stagePrompts.collapseAria'
                            : 'composer.stagePrompts.expandAria',
                          { stage: t(`stages.${stage.id}`) },
                        )}
                        onClick={() => toggleStageEditor(stage.id)}
                      >
                        <span className="stage-prompt-name">
                          <span className="stage-prompt-index">{stage.index}</span>
                          <b>{t(`stages.${stage.id}`)}</b>
                        </span>
                        <span className={`stage-prompt-state${custom ? ' is-custom' : ''}`}>
                          {custom ? t('composer.stagePrompts.custom') : t('composer.stagePrompts.builtin')}
                        </span>
                        <svg className="icon chev">
                          <use href="#i-chevron-down" />
                        </svg>
                      </button>
                      {draft.open ? (
                        <div className="stage-prompt-body">
                          <label className="stage-prompt-field">
                            <span>{t('composer.stagePrompts.positive')}</span>
                            <textarea
                              value={draft.positive}
                              rows={2}
                              placeholder={t('composer.stagePrompts.positivePlaceholder')}
                              onChange={(event) => updateStageDraft(stage.id, { positive: event.target.value })}
                            ></textarea>
                          </label>
                          <label className="stage-prompt-field">
                            <span>{t('composer.stagePrompts.negative')}</span>
                            <textarea
                              value={draft.negative}
                              rows={2}
                              placeholder={t('composer.stagePrompts.negativePlaceholder')}
                              onChange={(event) => updateStageDraft(stage.id, { negative: event.target.value })}
                            ></textarea>
                          </label>
                          <div className="stage-prompt-row">
                            <label className="stage-prompt-check">
                              <input
                                type="checkbox"
                                checked={draft.replaceNegative}
                                onChange={(event) =>
                                  updateStageDraft(stage.id, { replaceNegative: event.target.checked })
                                }
                              />
                              {t('composer.stagePrompts.replaceNegative')}
                            </label>
                            <div className="stage-prompt-links">
                              <button type="button" onClick={() => toggleStageBuiltin(stage.id)}>
                                {t(
                                  draft.builtinOpen
                                    ? 'composer.stagePrompts.hideBuiltin'
                                    : 'composer.stagePrompts.viewBuiltin',
                                )}
                              </button>
                              <button type="button" onClick={() => resetStage(stage.id)}>
                                {t('composer.stagePrompts.useBuiltin')}
                              </button>
                            </div>
                          </div>
                          {draft.builtinOpen ? (
                            <div className="stage-prompt-builtin">
                              <p>
                                <span>{t('composer.stagePrompts.builtinPositive')}</span>
                                {stage.defaults.positive}
                              </p>
                              <p>
                                <span>{t('composer.stagePrompts.builtinNegative')}</span>
                                {stage.defaults.negative}
                              </p>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  )
                })}
              </section>
            ) : null}
          </>
        )}
      </div>
    </UiDrawer>
  )
})