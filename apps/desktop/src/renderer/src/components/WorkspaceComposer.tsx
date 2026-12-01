import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
} from 'react'
import { UiSelect } from '@spaceforge/react-ui'
import type { UiSelectOption, UiSelectValue } from '@spaceforge/react-ui'
import { pickImageFiles } from '@/services/desktop'
import { enabledSkillEntries, useCustomSkills, useSkillSettings } from '@/services/skills'
import { showToast } from '@/services/toast'
import {
  ComposerAdvancedDrawer,
  type ComposerAdvancedDrawerHandle,
} from '@/components/workspace/ComposerAdvancedDrawer'
import {
  comfyEndpointValue,
  ratioOptions,
  useComfyEndpoint,
  workspaceModes,
} from '@/workspace/data/config'
import { isBuiltinSkillId, MAX_EDIT_REFERENCE_IMAGES } from '@/workspace/types'
import type {
  ComfyInvocationMode,
  CustomSkillRecord,
  GenerationRequest,
  RatioOption,
  SkillGenerationConfig,
  WorkspaceMode,
  WorkspaceModeId,
} from '@/workspace/types'
import { SlotHost } from '@/ui'
import { useI18n } from '@/i18n'
import { ensureModelsLoaded, useModels } from '@/services/models'

export interface WorkspaceComposerHandle {
  focusInput: () => void
  clearAfterSend: () => void
  negativeValue: () => string
  setNegativeText: (text: string) => void
}

/** 输入区下方环境标识：由 WorkspaceView 加载，组件只做展示与事件上抛 */
export interface ComposerEnvironment {
  name: string | null
  path: string | null
  branch: string | null
}

interface WorkspaceComposerProps {
  value: string
  mode: WorkspaceMode['id']
  running: boolean
  runProgress: number
  runStep: number
  runSteps: number
  runCount: number
  runStage: number
  runArchive: boolean
  invocation: ComfyInvocationMode
  environment: ComposerEnvironment | null
  onChange: (value: string) => void
  onModeChange: (mode: WorkspaceModeId) => void
  onSubmit: (request: GenerationRequest) => void
  onCancel: () => void
  onOpenFolder: () => void
  onRefreshBranch: () => void
  onOpenModelSettings: () => void
}

const MODEL_UNSET_VALUE = '__sf_model_unset__'
const MODEL_SETTINGS_VALUE = '__sf_model_settings__'

interface AttachedReferenceImage {
  file: File
  url: string
}

export const WorkspaceComposer = forwardRef<WorkspaceComposerHandle, WorkspaceComposerProps>(
  function WorkspaceComposer(
    {
      value,
      mode,
      running,
      runProgress,
      runStep,
      runSteps,
      runCount,
      runStage,
      runArchive,
      invocation,
      environment,
      onChange,
      onModeChange,
      onSubmit,
      onCancel,
      onOpenFolder,
      onRefreshBranch,
      onOpenModelSettings,
    },
    ref,
  ) {
    const { t } = useI18n()
    const skillSettings = useSkillSettings()
    const customSkills = useCustomSkills()
    useComfyEndpoint()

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
    const isEdit = mode === 'edit'
    const isArchive = mode === 'archive'
    const supportsReference = isEdit || Boolean(customSkill?.analysis.imageInputId)
    const maxReferenceCount = isEdit ? MAX_EDIT_REFERENCE_IMAGES : supportsReference ? 1 : 0

    const [count, setCount] = useState(modeConfig.defaultCount)
    const [ratioIndex, setRatioIndex] = useState(
      Math.max(0, ratioOptions.findIndex((item) => item.ratio === modeConfig.defaultRatio)),
    )
    const [advancedOpen, setAdvancedOpen] = useState(false)
    const [negativeOpen, setNegativeOpen] = useState(false)
    const [negative, setNegative] = useState('')
    const [attachFiles, setAttachFiles] = useState<AttachedReferenceImage[]>([])
    const [shake, setShake] = useState(false)
    const [composing, setComposing] = useState(false)
    // 1071：'/' 技能面板（value 行首斜杠推导开启；芯片点击可强制开启）
    const [paletteForceOpen, setPaletteForceOpen] = useState(false)
    const [paletteIndex, setPaletteIndex] = useState(0)

    const paletteOpen = (value.startsWith('/') || paletteForceOpen) && !composing
    const paletteQuery = value.startsWith('/') ? value.slice(1) : ''

    const paletteEntries = useMemo(
      () =>
        enabledSkillEntries().map((entry) => ({
          id: entry.id,
          name: entry.record?.name ?? t(`modes.${entry.id}.title`),
          description:
            entry.record?.description ??
            (entry.record ? t('composer.skillChip.customFallback') : t(`modes.${entry.id}.desc`)),
          icon: entry.record?.icon ?? workspaceModes.find((item) => item.id === entry.id)?.icon ?? 'i-image',
        })),
      [customSkills, skillSettings, t],
    )

    const paletteFiltered = useMemo(() => {
      const query = paletteQuery.trim().toLowerCase()
      if (!query) return paletteEntries
      return paletteEntries.filter((item) =>
        `${item.id} ${item.name} ${item.description}`.toLowerCase().includes(query),
      )
    }, [paletteEntries, paletteQuery])

    useEffect(() => {
      setPaletteIndex(0)
    }, [paletteQuery])

    useEffect(() => {
      if (paletteOpen) setPaletteIndex(0)
    }, [paletteOpen])

    useEffect(() => {
      setPaletteIndex((current) =>
        paletteFiltered.length ? Math.min(current, paletteFiltered.length - 1) : 0,
      )
    }, [paletteFiltered.length])

    function stripSlashToken() {
      onChange(value.replace(/^\/[^\s]*\s?/, ''))
    }

    function selectPaletteSkill(skillId: WorkspaceModeId) {
      setPaletteForceOpen(false)
      // 移除行首 '/' 令牌（含筛选词），保留其余输入
      if (value.startsWith('/')) stripSlashToken()
      if (skillId !== mode) onModeChange(skillId)
      requestAnimationFrame(() => textarea.current?.focus())
    }

    function closePalette() {
      setPaletteForceOpen(false)
      // 派生开启态要求清掉行首令牌，否则面板会立即重开
      if (value.startsWith('/')) stripSlashToken()
    }

    const advancedRef = useRef<ComposerAdvancedDrawerHandle | null>(null)
    const textarea = useRef<HTMLTextAreaElement | null>(null)
    const shakeTimer = useRef(0)
    const attachFilesRef = useRef<AttachedReferenceImage[]>([])

    const ratioSelectOptions: UiSelectOption[] = useMemo(
      () =>
        ratioOptions.map((item) => ({
          value: item.ratio,
          label: item.aspect,
          description: item.res,
        })),
      [],
    )

    // 只读展示当前生效模型；换模型走设置页，不在本控件切换
    const models = useModels()
    const configuredModel = models.state.effective.model ?? ''
    useEffect(() => {
      void ensureModelsLoaded()
    }, [])
    const modelSelectOptions: UiSelectOption[] = useMemo(() => {
      const options: UiSelectOption[] = configuredModel
        ? [
            {
              value: configuredModel,
              label: configuredModel,
              description:
                models.state.effective.source === 'user'
                  ? models.state.effective.connectionName ?? t('composer.model.active')
                  : t('composer.model.active'),
            },
          ]
        : [
            {
              value: MODEL_UNSET_VALUE,
              label: t('composer.model.unset'),
              description: t('composer.model.unsetHint'),
            },
          ]
      options.push({
        value: MODEL_SETTINGS_VALUE,
        label: t('composer.model.settings'),
        description: t('composer.model.settingsHint'),
      })
      return options
    }, [configuredModel, models.state.effective, t])

    function onModelSelect(next: UiSelectValue) {
      if (next === MODEL_SETTINGS_VALUE) onOpenModelSettings()
    }

    /**
     * 单段内置技能（文生图、参考图编辑）在设置页维护分辨率、采样器、调度器与降噪；
     * 输入区没有这些控件，所以每次生成都按已存设置透传，步数/CFG/种子仍由高级面板覆盖。
     */
    const skillConfig: SkillGenerationConfig | undefined = useMemo(() => {
      if (isCustom || isArchive) return undefined
      const config = skillSettings[mode]?.generation
      if (!config) return undefined
      const payload: SkillGenerationConfig = {}
      if (config.width != null && config.height != null) {
        payload.width = config.width
        payload.height = config.height
      }
      if (config.sampler) payload.sampler = config.sampler
      if (config.scheduler) payload.scheduler = config.scheduler
      if (config.denoise != null) payload.denoise = config.denoise
      return Object.keys(payload).length ? payload : undefined
    }, [isArchive, isCustom, mode, skillSettings])

    const ratio: RatioOption = ratioOptions[ratioIndex] ?? ratioOptions[0]!
    const placeholder = customSkill
      ? t('composer.customPlaceholder', { name: customSkill.name })
      : t(`modes.${mode}.placeholder`)
    const modeIcon =
      customSkill?.icon ?? workspaceModes.find((item) => item.id === mode)?.icon ?? 'i-image'
    const modeLabel = customSkill ? customSkill.name : t(`modes.${mode}.title`)
    const progressStyle: CSSProperties = {
      width: `${Math.min(100, Math.max(0, runProgress))}%`,
    }
    const runStepLabel = runSteps > 0 ? `${String(runStep).padStart(2, '0')} / ${runSteps}` : '—'
    const runQueueLabel = `${runCount} / ${runCount}`
    const runStageLabel = `${runStage} / ${runCount}`

    function autoGrow() {
      const area = textarea.current
      if (!area) return
      area.style.height = 'auto'
      area.style.height = `${Math.min(area.scrollHeight, 164)}px`
    }

    function commitAttachments(next: AttachedReferenceImage[]) {
      attachFilesRef.current = next
      setAttachFiles(next)
    }

    function clearAttach() {
      for (const item of attachFilesRef.current) URL.revokeObjectURL(item.url)
      commitAttachments([])
    }

    function removeAttach(index: number) {
      const current = attachFilesRef.current
      const removed = current[index]
      if (removed) URL.revokeObjectURL(removed.url)
      commitAttachments(current.filter((_, itemIndex) => itemIndex !== index))
    }

    useEffect(() => {
      const config = workspaceModes.find((item) => item.id === mode) ?? workspaceModes[0]!
      setCount(config.defaultCount)
      setRatioIndex(Math.max(0, ratioOptions.findIndex((item) => item.ratio === config.defaultRatio)))
      setAdvancedOpen(false)
      setNegativeOpen(false)
      if (!(mode === 'edit' || Boolean(customSkill?.analysis.imageInputId))) clearAttach()
      else if (mode !== 'edit' && attachFilesRef.current.length > 1) clearAttach()
      requestAnimationFrame(autoGrow)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode])

    useEffect(() => {
      requestAnimationFrame(autoGrow)
    }, [value])

    useEffect(() => {
      return () => {
        window.clearTimeout(shakeTimer.current)
        for (const item of attachFilesRef.current) URL.revokeObjectURL(item.url)
      }
    }, [])

    useImperativeHandle(ref, () => ({
      focusInput() {
        requestAnimationFrame(() => textarea.current?.focus())
      },
      clearAfterSend: clearAttach,
      negativeValue: () => negative,
      setNegativeText(text: string) {
        setNegative(text)
        setNegativeOpen(Boolean(text))
      },
    }))

    function insertPrompt(text: string): void {
      const insert = String(text ?? '')
      if (!insert) return
      const area = textarea.current
      const start = area?.selectionStart ?? value.length
      const end = area?.selectionEnd ?? start
      const next = `${value.slice(0, start)}${insert}${value.slice(end)}`
      onChange(next)
      requestAnimationFrame(() => {
        const target = textarea.current
        if (!target) return
        target.focus()
        const caret = start + insert.length
        target.setSelectionRange(caret, caret)
      })
    }

    function onRatioSelect(next: UiSelectValue) {
      const index = ratioOptions.findIndex((item) => item.ratio === next)
      if (index >= 0) setRatioIndex(index)
    }

    function changeCount(delta: number) {
      setCount((current) => Math.min(4, Math.max(1, current + delta)))
    }

    function toggleAdvanced() {
      setAdvancedOpen((current) => !current)
    }

    function toggleNegative() {
      setNegativeOpen((current) => {
        const next = !current
        if (next) {
          requestAnimationFrame(() => document.getElementById('workspace-negative')?.focus())
        }
        return next
      })
    }

    function clearNegative() {
      setNegative('')
      setNegativeOpen(false)
    }

    function applyFiles(files: File[]) {
      if (!supportsReference || maxReferenceCount === 0 || !files.length) return
      const current = attachFilesRef.current
      if (current.length >= maxReferenceCount) {
        showToast(t('composer.toasts.maxReferences', { max: maxReferenceCount }))
        return
      }
      const accepted = files.filter((file) => ['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
      if (accepted.length !== files.length) {
        showToast(t('composer.toasts.unsupportedType'))
      }
      const remaining = maxReferenceCount - current.length
      const selected = accepted.slice(0, remaining)
      if (accepted.length > remaining) {
        showToast(t('composer.toasts.maxReferences', { max: maxReferenceCount }))
      }
      if (!selected.length) return
      const next = selected.map((file) => ({ file, url: URL.createObjectURL(file) }))
      commitAttachments([...current, ...next])
      showToast(t('composer.toasts.attached'))
    }

    async function openFilePicker() {
      if (!supportsReference || maxReferenceCount === 0) return
      if (attachFilesRef.current.length >= maxReferenceCount) {
        showToast(t('composer.toasts.maxReferences', { max: maxReferenceCount }))
        return
      }
      try {
        const files = await pickImageFiles(maxReferenceCount > 1)
        applyFiles(files)
      } catch (error) {
        showToast(error instanceof Error ? error.message : t('toasts.filePickFailed'))
      }
    }

    function onDrop(event: DragEvent<HTMLDivElement>) {
      applyFiles(Array.from(event.dataTransfer?.files ?? []))
    }

    function shakeComposer() {
      setShake(true)
      window.clearTimeout(shakeTimer.current)
      shakeTimer.current = window.setTimeout(() => setShake(false), 420)
    }

    function submit() {
      if (running) {
        showToast(t('composer.toasts.running'))
        return
      }
      const text = value.trim()
      if (!text) {
        shakeComposer()
        showToast(t('composer.toasts.emptyPrompt'))
        textarea.current?.focus()
        return
      }
      if (isEdit && attachFiles.length === 0) {
        shakeComposer()
        showToast(t('composer.toasts.needReference'))
        void openFilePicker()
        return
      }

      const advanced = advancedRef.current?.buildPayload()

      onSubmit({
        mode,
        prompt: text,
        count: isCustom || isArchive ? 1 : count,
        ratio,
        negative: negative.trim(),
        seed: advanced?.seed ?? '',
        steps: advanced?.steps ?? '',
        cfg: advanced?.cfg ?? '',
        reference: !isEdit && supportsReference ? attachFiles[0]?.file : undefined,
        references: isEdit ? attachFiles.map((item) => item.file) : undefined,
        invocation,
        endpoint: comfyEndpointValue(),
        stagePrompts: advanced?.stagePrompts,
        stageSampling: advanced?.stageSampling,
        skillConfig,
        customParams: advanced?.customParams,
      })
    }

    /** 1071：面板开启时拦截 Enter/方向键/Esc，语义让位给技能选择 */
    function onTextareaKeydown(event: KeyboardEvent<HTMLTextAreaElement>) {
      if (paletteOpen && event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        closePalette()
        return
      }
      if (paletteOpen && paletteFiltered.length) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          const delta = event.key === 'ArrowDown' ? 1 : -1
          setPaletteIndex((current) => {
            const count = paletteFiltered.length
            return (current + delta + count) % count
          })
          return
        }
        if (event.key === 'Enter' && !event.shiftKey && !composing) {
          event.preventDefault()
          const target = paletteFiltered[paletteIndex]
          if (target) selectPaletteSkill(target.id)
          return
        }
      }
      if (event.key === 'Enter' && !event.shiftKey && !composing) {
        event.preventDefault()
        submit()
      }
    }

    return (
      <div className="composer-wrap">
        <div
          className={`composer${shake ? ' is-shake' : ''}${running ? ' is-running' : ''}`}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            onDrop(event)
          }}
        >
          {attachFiles.length > 0 && (
            <div className="attach-list">
              {attachFiles.map((item, index) => (
                <div className="attach-row" key={item.url}>
                  <span className="attach-thumb">
                    <img src={item.url} alt={t('composer.referencePreviewAlt')} />
                  </span>
                  <span className="attach-copy">
                    <b>{isEdit ? `REFERENCE ${index + 1}` : 'REFERENCE'}</b>
                    <small>{item.file.name}</small>
                  </span>
                  <button
                    className="attach-remove"
                    type="button"
                    aria-label={t('composer.removeReference')}
                    onClick={() => removeAttach(index)}
                  >
                    <svg className="icon" aria-hidden="true">
                      <use href="#i-close" />
                    </svg>
                  </button>
                </div>
              ))}
            </div>
          )}

          {negativeOpen && (
            <div className="neg-row">
              <svg className="icon" aria-hidden="true">
                <use href="#i-alert" />
              </svg>
              <input
                id="workspace-negative"
                value={negative}
                onChange={(event) => setNegative(event.target.value)}
                type="text"
                placeholder={t('composer.negativePlaceholder')}
              />
              <button type="button" onClick={clearNegative}>
                {t('composer.remove')}
              </button>
            </div>
          )}

          {/* 1071：技能芯片（当前技能常驻入口；点击重开面板，× 恢复默认） */}
          <div className="composer-skill-row">
            <button
              type="button"
              className={`composer-skill-chip${paletteOpen ? ' is-open' : ''}`}
              onClick={() => {
                if (paletteOpen) {
                  closePalette()
                } else {
                  setPaletteForceOpen(true)
                  requestAnimationFrame(() => textarea.current?.focus())
                }
              }}
              title={t('composer.skillChip.openTitle')}
            >
              <svg className="icon" aria-hidden="true">
                <use href={`#${modeIcon}`} />
              </svg>
              <b>{modeLabel}</b>
            </button>
            {mode !== 't2i' && (
              <button
                type="button"
                className="composer-skill-clear"
                aria-label={t('composer.skillChip.clearAria')}
                title={t('composer.skillChip.clearAria')}
                onClick={() => {
                  setPaletteForceOpen(false)
                  onModeChange('t2i')
                }}
              >
                <svg className="icon" aria-hidden="true">
                  <use href="#i-close" />
                </svg>
              </button>
            )}
          </div>

          {paletteOpen && (
            <div className="composer-skill-menu" role="listbox" aria-label={t('composer.palette.title')}>
              <div className="composer-skill-menu-title">{t('composer.palette.title')}</div>
              <ul>
                {paletteFiltered.map((item, index) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={index === paletteIndex}
                      className={`composer-skill-item${index === paletteIndex ? ' is-active' : ''}`}
                      onMouseEnter={() => setPaletteIndex(index)}
                      onClick={() => selectPaletteSkill(item.id)}
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href={`#${item.icon}`} />
                      </svg>
                      <b>/{item.id}</b>
                      <small>{item.description}</small>
                    </button>
                  </li>
                ))}
                {paletteFiltered.length === 0 && (
                  <li className="composer-skill-empty">{t('composer.palette.empty')}</li>
                )}
              </ul>
              <div className="composer-skill-menu-hint">
                <svg className="icon" aria-hidden="true">
                  <use href="#i-info" />
                </svg>
                <span>{t('composer.palette.hint')}</span>
              </div>
            </div>
          )}

          <textarea
            ref={textarea}
            value={value}
            rows={2}
            placeholder={placeholder}
            aria-label={t('composer.promptAria')}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onTextareaKeydown}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
          ></textarea>

          <div className="composer-bar">
            {running && (
              <span className="composer-progress" aria-hidden="true">
                <i style={progressStyle}></i>
              </span>
            )}
            <span className={`composer-hint${running ? ' is-running' : ''}`}>
              {running ? (
                <>
                  <span>
                    STEP <b>{runStepLabel}</b>
                  </span>
                  <span>
                    ETA <b>—</b>
                  </span>
                  <span>
                    {runArchive ? 'STAGE' : 'QUEUE'}{' '}
                    <b>{runArchive ? runStageLabel : runQueueLabel}</b>
                  </span>
                </>
              ) : (
                <>
                  <b>Enter</b> {t('composer.generate')} · <b>Shift + Enter</b> {t('composer.newline')}
                </>
              )}
            </span>
            <div className="composer-tools">
              {supportsReference && (
                <button
                  className="attach-btn"
                  type="button"
                  title={isEdit ? t('composer.attachTitle') : t('composer.customAttachTitle')}
                  aria-label={t('composer.addReference')}
                  onClick={() => void openFilePicker()}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-ws-paperclip" />
                  </svg>
                </button>
              )}

              {isArchive && (
                <span className="ctl ctl-fixed">
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-layers" />
                  </svg>
                  {t('composer.archiveFixed')}
                </span>
              )}

              {!isCustom && (
                <UiSelect
                  value={ratio.ratio}
                  className="ws-size-select"
                  size="small"
                  options={ratioSelectOptions}
                  onValueChange={onRatioSelect}
                  renderValue={() => (
                    <>
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-ws-crop" />
                      </svg>
                      <b>{ratio.ratio}</b>
                    </>
                  )}
                />
              )}
              {!isCustom && (
                <button
                  className="ctl"
                  type="button"
                  onClick={() => showToast(t('composer.toasts.megapixel'))}
                >
                  <span>{ratio.res}</span>
                </button>
              )}
              {!isArchive && !isCustom && (
                <span className="ctl ctl-count" title={t('composer.countTitle')}>
                  <button
                    type="button"
                    aria-label={t('composer.decreaseCount')}
                    onClick={() => changeCount(-1)}
                  >
                    <svg className="icon" aria-hidden="true">
                      <use href="#i-ws-minus" />
                    </svg>
                  </button>
                  <b>{count}</b>
                  <button
                    type="button"
                    aria-label={t('composer.increaseCount')}
                    onClick={() => changeCount(1)}
                  >
                    <svg className="icon" aria-hidden="true">
                      <use href="#i-plus" />
                    </svg>
                  </button>
                </span>
              )}

              <button className="ctl" type="button" onClick={toggleNegative}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-alert" />
                </svg>
                {t('composer.negative')}
              </button>
              <button
                className={`ctl${advancedOpen ? ' is-on' : ''}`}
                type="button"
                aria-pressed={advancedOpen}
                onClick={toggleAdvanced}
              >
                <svg className="icon" aria-hidden="true">
                  <use href="#i-ws-sliders" />
                </svg>
                {t('composer.advanced')}
              </button>
            </div>

            <SlotHost
              slot="workspace.composer.toolbar"
              context={{
                skillId: mode,
                prompt: value,
                disabled: running,
                insertPrompt,
              }}
            />

            <div className="composer-send">
              <SlotHost
                slot="workspace.composer.actions"
                context={{
                  skillId: mode,
                  running,
                  submit,
                  stop: () => onCancel(),
                }}
              />
              <UiSelect
                className="composer-model-select"
                size="small"
                value={configuredModel || MODEL_UNSET_VALUE}
                options={modelSelectOptions}
                onValueChange={onModelSelect}
                aria-label={t('composer.model.label')}
                renderValue={() => (
                  <>
                    <svg className="icon" aria-hidden="true">
                      <use href="#i-cpu" />
                    </svg>
                    <b>{configuredModel || t('composer.model.unsetShort')}</b>
                  </>
                )}
              />
              {running ? (
                <button
                  className="send-btn is-stop"
                  type="button"
                  onClick={onCancel}
                  aria-label={t('composer.stop')}
                  title={t('composer.stop')}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-stop" />
                  </svg>
                </button>
              ) : (
                <button
                  className="send-btn"
                  type="button"
                  onClick={submit}
                  aria-label={t('composer.generate')}
                  title={t('composer.generate')}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-arrow-up" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          <ComposerAdvancedDrawer
            ref={advancedRef}
            open={advancedOpen}
            mode={mode}
            onOpenChange={setAdvancedOpen}
          />
        </div>

        <div className="composer-context">
          <span className="composer-context__item is-local">
            <svg className="icon" aria-hidden="true">
              <use href="#i-ws-pc" />
            </svg>
            {t('composer.context.local')}
          </span>
          {environment?.name ? (
            <button
              className="composer-context__item"
              type="button"
              onClick={onOpenFolder}
              title={
                environment.path
                  ? t('composer.context.openFolderTitle', { path: environment.path })
                  : t('composer.context.openFolder')
              }
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-folder" />
              </svg>
              <span>{environment.name}</span>
            </button>
          ) : null}
          {environment?.branch ? (
            <button
              className="composer-context__item"
              type="button"
              onClick={onRefreshBranch}
              title={t('composer.context.refreshBranchTitle')}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-git-branch" />
              </svg>
              <span>{environment.branch}</span>
            </button>
          ) : null}
        </div>
      </div>
    )
  },
)