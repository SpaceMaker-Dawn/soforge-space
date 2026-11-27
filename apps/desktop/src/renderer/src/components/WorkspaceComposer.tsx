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
import { isBuiltinSkillId } from '@/workspace/types'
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

export interface WorkspaceComposerHandle {
  focusInput: () => void
  clearAfterSend: () => void
  negativeValue: () => string
  setNegativeText: (text: string) => void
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
  onChange: (value: string) => void
  onModeChange: (mode: WorkspaceModeId) => void
  onSubmit: (request: GenerationRequest) => void
  onCancel: () => void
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
      onChange,
      onModeChange,
      onSubmit,
      onCancel,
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

    const [count, setCount] = useState(modeConfig.defaultCount)
    const [ratioIndex, setRatioIndex] = useState(
      Math.max(0, ratioOptions.findIndex((item) => item.ratio === modeConfig.defaultRatio)),
    )
    const [advancedOpen, setAdvancedOpen] = useState(false)
    const [negativeOpen, setNegativeOpen] = useState(false)
    const [negative, setNegative] = useState('')
    const [attachFile, setAttachFile] = useState<File | null>(null)
    const [attachName, setAttachName] = useState('')
    const [attachUrl, setAttachUrl] = useState('')
    const [shake, setShake] = useState(false)
    const [composing, setComposing] = useState(false)

    const advancedRef = useRef<ComposerAdvancedDrawerHandle | null>(null)
    const textarea = useRef<HTMLTextAreaElement | null>(null)
    const shakeTimer = useRef(0)
    const attachUrlRef = useRef('')

    const ratioSelectOptions: UiSelectOption[] = useMemo(
      () =>
        ratioOptions.map((item) => ({
          value: item.ratio,
          label: item.aspect,
          description: item.res,
        })),
      [],
    )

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
    const modeSelectOptions: UiSelectOption[] = useMemo(
      () =>
        enabledSkillEntries().map((entry) => ({
          value: entry.id,
          label: entry.record?.name ?? t(`modes.${entry.id}.title`),
        })),
      [customSkills, skillSettings, t],
    )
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

    function clearAttach() {
      if (attachUrlRef.current) URL.revokeObjectURL(attachUrlRef.current)
      attachUrlRef.current = ''
      setAttachFile(null)
      setAttachUrl('')
      setAttachName('')
    }

    useEffect(() => {
      const config = workspaceModes.find((item) => item.id === mode) ?? workspaceModes[0]!
      setCount(config.defaultCount)
      setRatioIndex(Math.max(0, ratioOptions.findIndex((item) => item.ratio === config.defaultRatio)))
      setAdvancedOpen(false)
      setNegativeOpen(false)
      if (!(mode === 'edit' || Boolean(customSkill?.analysis.imageInputId))) clearAttach()
      requestAnimationFrame(autoGrow)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode])

    useEffect(() => {
      requestAnimationFrame(autoGrow)
    }, [value])

    useEffect(() => {
      return () => {
        window.clearTimeout(shakeTimer.current)
        if (attachUrlRef.current) URL.revokeObjectURL(attachUrlRef.current)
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

    function onModeSelect(next: UiSelectValue) {
      const entry = enabledSkillEntries().find((item) => item.id === next)
      if (entry && entry.id !== mode) onModeChange(entry.id)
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

    async function openFilePicker() {
      try {
        const files = await pickImageFiles()
        applyFile(files[0])
      } catch (error) {
        showToast(error instanceof Error ? error.message : t('toasts.filePickFailed'))
      }
    }

    function applyFile(file: File | undefined) {
      if (!file || !(isEdit || Boolean(customSkill?.analysis.imageInputId))) return
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        showToast(t('composer.toasts.unsupportedType'))
        return
      }
      if (attachUrlRef.current) URL.revokeObjectURL(attachUrlRef.current)
      const url = URL.createObjectURL(file)
      attachUrlRef.current = url
      setAttachFile(file)
      setAttachUrl(url)
      setAttachName(file.name)
      showToast(t('composer.toasts.attached'))
    }

    function onDrop(event: DragEvent<HTMLDivElement>) {
      applyFile(event.dataTransfer?.files?.[0])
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
      if (isEdit && !attachFile) {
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
        reference: isEdit || Boolean(customSkill?.analysis.imageInputId) ? attachFile ?? undefined : undefined,
        invocation,
        endpoint: comfyEndpointValue(),
        stagePrompts: advanced?.stagePrompts,
        stageSampling: advanced?.stageSampling,
        skillConfig,
        customParams: advanced?.customParams,
      })
    }

    function onKeydown(event: KeyboardEvent<HTMLTextAreaElement>) {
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
          {attachUrl && (
            <div className="attach-row">
              <span className="attach-thumb">
                <img src={attachUrl} alt={t('composer.referencePreviewAlt')} />
              </span>
              <span className="attach-copy">
                <b>REFERENCE</b>
                <small>{attachName}</small>
              </span>
              <button
                className="attach-remove"
                type="button"
                aria-label={t('composer.removeReference')}
                onClick={clearAttach}
              >
                <svg className="icon" aria-hidden="true">
                  <use href="#i-close" />
                </svg>
              </button>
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

          <textarea
            ref={textarea}
            value={value}
            rows={2}
            placeholder={placeholder}
            aria-label={t('composer.promptAria')}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeydown}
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

              <UiSelect
                value={mode}
                className="ws-mode-select"
                size="small"
                options={modeSelectOptions}
                onValueChange={onModeSelect}
                renderValue={() => (
                  <>
                    <svg className="icon" aria-hidden="true">
                      <use href={`#${modeIcon}`} />
                    </svg>
                    <b>{modeLabel}</b>
                  </>
                )}
              />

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
              {running ? (
                <button className="send-btn is-stop" type="button" onClick={onCancel}>
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-stop" />
                  </svg>
                  {t('composer.stop')}
                </button>
              ) : (
                <button className="send-btn" type="button" onClick={submit}>
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-sparkles" />
                  </svg>
                  {t('composer.generate')}
                  <kbd>↵</kbd>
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
      </div>
    )
  },
)