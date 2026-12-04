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
import { UiSelect } from '@soforge/react-ui'
import type { UiSelectOption, UiSelectValue } from '@soforge/react-ui'
import { pickImageFiles } from '@/services/desktop'
import {
  COMPOSER_INPUT_FORMS,
  COMPOSER_RUN_MODE_ICONS,
  MINIMAL_SKILL_IDS,
  agentFormOf,
  composerModeEmptyError,
  composerModeHintKey,
  composerModeName,
  composerModePlaceholder,
  composeMinimalNegative,
  composeMinimalPrompt,
  type ComposerInputForm,
  type MinimalSkillId,
} from '@/workspace/composerMode'
import {
  skillIcon,
  skillTitle,
  useCustomSkills,
  useSkillSettings,
} from '@/services/skills'
import {
  currentUserId,
  loadAgentCatalog,
  loadAgentSettings,
  useAgentCatalog,
  useAgentSettings,
} from '@/services/agents'
import { showToast } from '@/services/toast'
import { loadPromptPresets, usePromptPresets } from '@/services/prompt-presets'
import { resolvePromptPresets } from '@desktop/shared/workspace'
import { enabledAgentEntries } from '@desktop/shared/agents'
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
import type { AiContextUsage } from '@/workspace/contextUsage'
import type {
  ComfyInvocationMode,
  CustomSkillRecord,
  GenerationRequest,
  RatioOption,
  SkillGenerationConfig,
  SkillGenerationDefaults,
  SkillId,
} from '@/workspace/types'
import { SlotHost } from '@/ui'
import { useI18n } from '@/i18n'
import { ensureModelsLoaded, useModels } from '@/services/models'
import { matchModelBrand, modelDisplayName } from '@desktop/shared/model-brand'
import { ModelBrandIcon } from '@/components/ModelBrandIcon'

export interface WorkspaceComposerHandle {
  focusInput: () => void
  clearAfterSend: () => void
  negativeValue: () => string
  setNegativeText: (text: string) => void
  /** 1088：欢迎页「运行智能体」入口——直接展开输入框内的智能体面板 */
  openAgentPalette: () => void
}

/** 输入区下方环境标识：由 WorkspaceView 加载，组件只做展示与事件上抛 */
export interface ComposerEnvironment {
  name: string | null
  path: string | null
  branch: string | null
}

interface WorkspaceComposerProps {
  value: string
  mode: SkillGenerationDefaults['id']
  running: boolean
  runProgress: number
  runStep: number
  runSteps: number
  runCount: number
  runStage: number
  runArchive: boolean
  invocation: ComfyInvocationMode
  environment: ComposerEnvironment | null
  /** 1081：本会话 AI 上下文用量快照；由 WorkspaceView 组装，组件只做展示 */
  contextUsage: AiContextUsage
  onChange: (value: string) => void
  onModeChange: (mode: SkillId) => void
  onSubmit: (request: GenerationRequest) => void
  /** 1088：输入框内选中的智能体（空表示本框不归属智能体） */
  activeAgentId: string | null
  /** 1089：输入框三态模式（分析 / 创作 / 极简）——极简态不归属智能体 */
  agentMode: ComposerInputForm
  /** 1088：选中/取消智能体（不弹窗，只切换输入框归属） */
  onSelectAgent: (presetId: string | null) => void
  /** 1089：切换三态模式 */
  onAgentModeChange: (mode: ComposerInputForm) => void
  /** 1089 第三批（B2）：`/` 面板未选智能体即关闭时通知视图清掉待落形态 */
  onAgentPaletteCancel?: () => void
  /** 1089 Q-06/Q-07：极简态是否用 LLM 整理提示词（全局本机偏好，由 WorkspaceView 读写） */
  organizePrompt: boolean
  onOrganizePromptChange: (enabled: boolean) => void
  /** 1088：以当前选中的智能体发起运行 */
  onRunAgent: (input: { presetId: string; mode: 'analyze' | 'create'; text: string }) => void
  /** 1080：确认/取消文字指令可跳过编辑模式的参考图前置校验 */
  isDraftCommand?: (text: string) => boolean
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
      contextUsage,
      onChange,
      onModeChange,
      onSubmit,
      activeAgentId,
      agentMode,
      onSelectAgent,
      onAgentModeChange,
      onAgentPaletteCancel,
      organizePrompt,
      onOrganizePromptChange,
      onRunAgent,
      isDraftCommand,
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
    const [negative, setNegative] = useState('')
    const [attachFiles, setAttachFiles] = useState<AttachedReferenceImage[]>([])
    const [shake, setShake] = useState(false)
    const [composing, setComposing] = useState(false)
    // 1082：'/' 智能体面板（value 行首斜杠推导开启；芯片点击可强制开启）
    const [paletteForceOpen, setPaletteForceOpen] = useState(false)
    const [paletteIndex, setPaletteIndex] = useState(0)
    const [paletteLoading, setPaletteLoading] = useState(false)
    const agentCatalog = useAgentCatalog()
    const agentSettings = useAgentSettings()
    const promptPresets = usePromptPresets()
    /** 1089：极简态——本框不归属智能体，直调基础工具，且必过确认草稿 */
    const isMinimal = agentMode === 'minimal'
    /** 1088：智能体在输入框内选中后，本框只负责发起运行，不再拼生成参数 */
    const activeAgent = useMemo(
      () => agentCatalog.find((item) => item.presetId === activeAgentId) ?? null,
      [activeAgentId, agentCatalog],
    )
    // 1089：命中预设的提示在两种归属下都会真正参与出图（智能体注入 / 极简合并），故都要可见
    const presetResolution = useMemo(
      () => resolvePromptPresets(value, promptPresets),
      [promptPresets, value],
    )
    const agentPresetHits = activeAgent || isMinimal ? presetResolution.matched : []

    // 会话记忆恢复出的智能体可能早于目录加载：补一次拉取，避免芯片显示为空
    useEffect(() => {
      if (!activeAgentId || agentCatalog.some((item) => item.presetId === activeAgentId)) return
      void (async () => {
        try {
          await loadAgentCatalog()
          const userId = currentUserId()
          if (userId) {
            await loadAgentSettings(userId)
            loadPromptPresets(userId)
          }
        } catch {
          /* 无桥/未登录：保留选中态，提交时由工作台校验 */
        }
      })()
    }, [activeAgentId, agentCatalog])

    const paletteOpen = (value.startsWith('/') || paletteForceOpen) && !composing
    const paletteQuery = value.startsWith('/') ? value.slice(1) : ''

    const paletteEntries = useMemo(
      () =>
        enabledAgentEntries(agentCatalog, agentSettings).map((agent) => ({
          id: agent.presetId,
          name: agent.name,
          description: agent.description ?? agent.unavailableReason ?? '',
          icon: agent.icon ?? 'i-sparkles',
          disabled: !agent.available,
        })),
      [agentCatalog, agentSettings],
    )

    // 面板打开时刷新目录与账号启停设置；失败静默降级为空态，不阻断普通发送。
    useEffect(() => {
      if (!paletteOpen) return
      let cancelled = false
      setPaletteLoading(true)
      void (async () => {
        try {
          await loadAgentCatalog()
          const userId = currentUserId()
          if (userId) await loadAgentSettings(userId)
        } catch {
          /* 无桥/未登录/切号竞态：保留空态 */
        } finally {
          if (!cancelled) setPaletteLoading(false)
        }
      })()
      return () => {
        cancelled = true
      }
    }, [paletteOpen])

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

    function openPalette() {
      setPaletteForceOpen(true)
      requestAnimationFrame(() => textarea.current?.focus())
    }

    function selectPaletteAgent(presetId: string) {
      const target = paletteEntries.find((item) => item.id === presetId)
      if (!target || target.disabled) return
      setPaletteForceOpen(false)
      // 移除行首 '/' 令牌（含筛选词），保留其余输入；不追加会话消息、不发起运行
      if (value.startsWith('/')) stripSlashToken()
      onSelectAgent(presetId)
      requestAnimationFrame(() => textarea.current?.focus())
    }

    function closePalette() {
      setPaletteForceOpen(false)
      // 派生开启态要求清掉行首令牌，否则面板会立即重开
      if (value.startsWith('/')) stripSlashToken()
    }

    // 1089 第三批（B2）：面板关闭即「取消选择」——待落形态不能留到下一次选智能体时静默生效。
    // 按派生开启态的翻转判定，覆盖 Esc、再点芯片与删掉行首斜杠三条关闭路径；选定智能体的路径
    // 里视图已先清掉 pendingAgentMode，这里再清一次是幂等的。
    const paletteWasOpen = useRef(false)
    useEffect(() => {
      if (paletteWasOpen.current && !paletteOpen) onAgentPaletteCancel?.()
      paletteWasOpen.current = paletteOpen
    }, [paletteOpen, onAgentPaletteCancel])

    const advancedRef = useRef<ComposerAdvancedDrawerHandle | null>(null)
    const textarea = useRef<HTMLTextAreaElement | null>(null)
    const shakeTimer = useRef(0)
    const attachFilesRef = useRef<AttachedReferenceImage[]>([])

    // 只读展示当前生效模型；换模型走设置页，不在本控件切换
    const models = useModels()
    const configuredModel = models.state.effective.model ?? ''
    const configuredModelName = modelDisplayName(configuredModel)
    const configuredBrand = matchModelBrand(configuredModel)
    useEffect(() => {
      void ensureModelsLoaded()
    }, [])
    const modelSelectOptions: UiSelectOption[] = useMemo(() => {
      const options: UiSelectOption[] = configuredModel
        ? [
            {
              value: configuredModel,
              label: (
                <span className="model-option-label">
                  <ModelBrandIcon brand={configuredBrand} />
                  <span>{configuredModelName}</span>
                </span>
              ),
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
    }, [configuredModel, configuredModelName, configuredBrand, models.state.effective, t])

    function onModelSelect(next: UiSelectValue) {
      if (next === MODEL_SETTINGS_VALUE) onOpenModelSettings()
    }

    /** 1089 Q-03：模式下拉三行——图标 / 名称 / 一行说明；键盘与 ARIA 契约由 UiSelect 提供 */
    const modeSelectOptions: UiSelectOption[] = useMemo(
      () =>
        COMPOSER_INPUT_FORMS.map((item) => ({
          value: item,
          label: (
            <span className="composer-mode-option">
              <svg className="icon" aria-hidden="true">
                <use href={`#${COMPOSER_RUN_MODE_ICONS[item]}`} />
              </svg>
              <b>{composerModeName(item, t)}</b>
            </span>
          ),
          description: t(composerModeHintKey(item)),
        })),
      [t],
    )

    /** 1089 Q-04=A：分析/创作且未选智能体时，由 WorkspaceView 唤起 `/` 面板，选择后才落形态 */
    function onModeSelect(next: UiSelectValue) {
      const target = COMPOSER_INPUT_FORMS.find((item) => item === next)
      if (!target) return
      onAgentModeChange(target)
    }

    /** 1089 Q-05：极简态只暴露 t2i / edit 两个基础工具，不含归档分段与自定义技能 */
    const minimalTool: MinimalSkillId = mode === 'edit' ? 'edit' : 't2i'
    const toolSelectOptions: UiSelectOption[] = useMemo(
      () =>
        MINIMAL_SKILL_IDS.map((id) => ({
          value: id,
          label: (
            <span className="composer-mode-option">
              <svg className="icon" aria-hidden="true">
                <use href={`#${skillIcon(id)}`} />
              </svg>
              <b>{skillTitle(id)}</b>
            </span>
          ),
          description: t(`skills.${id}.desc`),
        })),
      [t],
    )

    /**
     * 极简工具下拉：任何一次选择都交给视图（`onModeChange` → `applySkillSlot`）。
     * 第三批（A2）去掉原先 `target === minimalTool` 的提前 return——技能位越界（历史
     * archive/custom-*）时芯片显示的正是 t2i，拦掉这次点击会让用户点不回原值。
     * 注意 `UiSelect` 受控且同值不触发 onChange（`ui/react-ui/src/utils.ts:35`），
     * 所以真正堵住死路的是视图写入侧的夹取，这里只是不再额外拦一道。
     */
    function onToolSelect(next: UiSelectValue) {
      const target = MINIMAL_SKILL_IDS.find((id) => id === next)
      if (!target) return
      onModeChange(target)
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
    const placeholder = activeAgent
      ? composerModePlaceholder(agentMode, activeAgent.inputHints, t)
      : customSkill
        ? t('composer.customPlaceholder', { name: customSkill.name })
        : t(`skills.${mode}.placeholder`)
    const progressStyle: CSSProperties = {
      width: `${Math.min(100, Math.max(0, runProgress))}%`,
    }
    const runStepLabel = runSteps > 0 ? `${String(runStep).padStart(2, '0')} / ${runSteps}` : '—'
    const runQueueLabel = `${runCount} / ${runCount}`
    const runStageLabel = `${runStage} / ${runCount}`
    const usageTone =
      contextUsage.percent >= 90 ? ' is-danger' : contextUsage.percent >= 65 ? ' is-warn' : ''
    const usageFill = contextUsage.usedTokens > 0 ? Math.max(6, contextUsage.percent) : 0
    const usageTitle = t(
      contextUsage.estimated
        ? 'composer.context.usageTitleEstimated'
        : 'composer.context.usageTitle',
      {
        percent: contextUsage.percent,
        used: contextUsage.usedTokens,
        window: contextUsage.windowTokens,
        model: modelDisplayName(contextUsage.model) || t('composer.model.unsetShort'),
      },
    )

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
      },
      openAgentPalette: openPalette,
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
      // 1088：选中智能体时本框只发起运行；普通生成的「生成中不可提交」门禁不适用于此分支
      if (activeAgent) {
        const agentText = value.trim()
        if (!agentText) {
          shakeComposer()
          showToast(composerModeEmptyError(agentFormOf(agentMode), activeAgent.inputHints, t))
          textarea.current?.focus()
          return
        }
        onRunAgent({
          presetId: activeAgent.presetId,
          mode: agentFormOf(agentMode),
          text: agentText,
        })
        return
      }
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
      if (isEdit && attachFiles.length === 0 && !isDraftCommand?.(text)) {
        shakeComposer()
        showToast(t('composer.toasts.needReference'))
        void openFilePicker()
        return
      }

      const advanced = advancedRef.current?.buildPayload()
      // 1089 Q-06：极简态把命中的现成预设（1079）并进正/负向串——草稿卡展示什么就发什么。
      // 确认/取消这类文字指令按原文走，不能把预设串拼进去（1080 的指令匹配是整句比对）。
      const draftCommand = isDraftCommand?.(text) ?? false
      const prompt = isMinimal && !draftCommand ? composeMinimalPrompt(text, presetResolution.prompt) : text
      const negativeText =
        isMinimal && !draftCommand
          ? composeMinimalNegative(negative.trim(), presetResolution.negativePrompt)
          : negative.trim()

      onSubmit({
        mode,
        prompt,
        count: isCustom || isArchive ? 1 : count,
        ratio,
        negative: negativeText,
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

    /** 1071/1082：面板开启时拦截 Enter/方向键/Esc，语义让位给智能体选择 */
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
          if (target) selectPaletteAgent(target.id)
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

          {/* 1082/1088：智能体入口芯片——选中后就地成为「本框归属」，不再弹窗 */}
          <div className="composer-skill-row">
            {activeAgent ? (
              <span className="composer-agent-chip">
                <button
                  type="button"
                  className={`composer-agent-pick${paletteOpen ? ' is-open' : ''}`}
                  onClick={() => (paletteOpen ? closePalette() : openPalette())}
                  title={activeAgent.description ?? undefined}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href={`#${activeAgent.icon ?? 'i-sparkles'}`} />
                  </svg>
                  <b>{activeAgent.name}</b>
                </button>
                <button
                  type="button"
                  className="composer-agent-clear"
                  aria-label={t('composer.agentChip.clear')}
                  title={t('composer.agentChip.clear')}
                  onClick={() => onSelectAgent(null)}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-close" />
                  </svg>
                </button>
              </span>
            ) : (
              <button
                type="button"
                className={`composer-skill-chip${paletteOpen ? ' is-open' : ''}`}
                onClick={() => (paletteOpen ? closePalette() : openPalette())}
                title={t('composer.agentChip.openTitle')}
              >
                <svg className="icon" aria-hidden="true">
                  <use href="#i-sparkles" />
                </svg>
                <b>{t('composer.agentChip.label')}</b>
              </button>
            )}
            {/* 1089 Q-03：两枚并排胶囊换成单枚常驻模式芯片（分析/创作/极简），复用 UiSelect 的下拉与键盘契约 */}
            <span className="composer-mode-shell">
              <UiSelect
                className="composer-mode-select"
                size="small"
                value={agentMode}
                options={modeSelectOptions}
                onValueChange={onModeSelect}
                /*
                 * 1089 第四批（B3）：UiSelect 已透传 aria-label 到触发器，可访问名会**覆盖**按钮内的可见文本，
                 * 故这里把当前值一起写进名字（否则只念「输入形态」，听不出现在是哪个模式）。「 · 」沿用本需求
                 * 既有分隔风格（确认卡标题同款），六语词条自身已本地化。
                 */
                aria-label={`${t('agents.card.formTitle')} · ${composerModeName(agentMode, t)}`}
                renderValue={() => (
                  <>
                    <svg className="icon" aria-hidden="true">
                      <use href={`#${COMPOSER_RUN_MODE_ICONS[agentMode]}`} />
                    </svg>
                    <b>{composerModeName(agentMode, t)}</b>
                  </>
                )}
              />
            </span>
            {isMinimal && (
              <span className="composer-mode-shell">
                <UiSelect
                  className="composer-mode-select composer-tool-select"
                  size="small"
                  value={minimalTool}
                  options={toolSelectOptions}
                  onValueChange={onToolSelect}
                  aria-label={`${t('agents.minimal.toolTitle')} · ${skillTitle(minimalTool)}`}
                  renderValue={() => (
                    <>
                      <svg className="icon" aria-hidden="true">
                        <use href={`#${skillIcon(minimalTool)}`} />
                      </svg>
                      <b>{skillTitle(minimalTool)}</b>
                    </>
                  )}
                />
              </span>
            )}
            {mode !== 't2i' && !activeAgent && (
              <button
                type="button"
                className="composer-skill-clear"
                aria-label={t('composer.agentChip.resetSkill')}
                title={t('composer.agentChip.resetSkill')}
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
              {paletteLoading && paletteEntries.length === 0 ? (
                <div className="composer-skill-empty">{t('composer.palette.loading')}</div>
              ) : (
                <ul>
                  {paletteFiltered.map((item, index) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={index === paletteIndex}
                        aria-disabled={item.disabled || undefined}
                        disabled={item.disabled}
                        className={`composer-skill-item${index === paletteIndex ? ' is-active' : ''}`}
                        onMouseEnter={() => setPaletteIndex(index)}
                        onClick={() => selectPaletteAgent(item.id)}
                      >
                        <svg className="icon" aria-hidden="true">
                          <use href={`#${item.icon}`} />
                        </svg>
                        <b>{item.name}</b>
                        <small>{item.description}</small>
                      </button>
                    </li>
                  ))}
                  {paletteFiltered.length === 0 && (
                    <li className="composer-skill-empty">
                      {paletteEntries.length === 0
                        ? t('composer.palette.noAgents')
                        : t('composer.palette.empty')}
                    </li>
                  )}
                </ul>
              )}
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

          {/* 1089：命中提示在智能体归属与极简态下都可能生效，条件已收在 agentPresetHits 里 */}
          {agentPresetHits.length > 0 && (
            <div className="composer-agent-presets" aria-live="polite">
              <span>{t('agents.input.presetHint')}</span>
              <div>
                {agentPresetHits.map((preset) => (
                  <em key={preset.id}>{preset.name}</em>
                ))}
              </div>
            </div>
          )}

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
                  <b>Enter</b> {activeAgent ? t('agents.action.run') : t('composer.generate')} ·{' '}
                  <b>Shift + Enter</b> {t('composer.newline')}
                </>
              )}
            </span>
            <div className="composer-tools">
              {supportsReference && !activeAgent && (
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

              {/* 1089 Q-06/Q-07：极简态的 LLM 整理开关（全局本机偏好）；关闭时草稿只由原文与预设构成 */}
              {isMinimal && (
                <button
                  className={`ctl composer-organize${organizePrompt ? ' is-on' : ''}`}
                  type="button"
                  aria-pressed={organizePrompt}
                  title={t('agents.minimal.organizeTitle')}
                  onClick={() => onOrganizePromptChange(!organizePrompt)}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-sparkles" />
                  </svg>
                  {t('agents.minimal.organize')}
                </button>
              )}

              {isArchive && !activeAgent && (
                <span className="ctl ctl-fixed">
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-layers" />
                  </svg>
                  {t('composer.archiveFixed')}
                </span>
              )}

              {/* 比例、尺寸、张数与负向提示词统一收进高级抽屉，输入区只留入口；智能体运行由计划固定这些参数 */}
              {!activeAgent && (
                <button
                  className={`ctl${advancedOpen ? ' is-on' : ''}`}
                  type="button"
                  aria-pressed={advancedOpen}
                  aria-label={t('composer.advanced')}
                  onClick={toggleAdvanced}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-ws-sliders" />
                  </svg>
                  <span className="composer-advanced-label">{t('composer.advanced')}</span>
                </button>
              )}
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
              <span
                className="composer-model-shell"
                title={configuredModel || undefined}
              >
                <UiSelect
                  className="composer-model-select"
                  size="small"
                  value={configuredModel || MODEL_UNSET_VALUE}
                  options={modelSelectOptions}
                  onValueChange={onModelSelect}
                  // 1089 第四批（B3）：同模式芯片——透传生效后名字会盖掉可见值，故把当前模型一起写进去
                  aria-label={`${t('composer.model.label')} · ${
                    configuredModelName || t('composer.model.unsetShort')
                  }`}
                  renderValue={() => (
                    <>
                      <ModelBrandIcon brand={configuredBrand} />
                      <b>{configuredModelName || t('composer.model.unsetShort')}</b>
                    </>
                  )}
                />
              </span>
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
                  aria-label={activeAgent ? t('agents.action.run') : t('composer.generate')}
                  title={activeAgent ? t('agents.action.run') : t('composer.generate')}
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
            ratio={ratio}
            onRatioChange={onRatioSelect}
            count={count}
            onCountChange={changeCount}
            negative={negative}
            onNegativeChange={setNegative}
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
          <span
            className="composer-context__item composer-context__usage"
            title={usageTitle}
            aria-label={usageTitle}
          >
            <span className={`context-battery${usageTone}`} aria-hidden="true">
              <i style={{ width: `${usageFill}%` }}></i>
            </span>
            <b>{contextUsage.percent}%</b>
          </span>
        </div>
      </div>
    )
  },
)