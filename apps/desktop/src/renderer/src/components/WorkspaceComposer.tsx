import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
} from 'react'
import { UiSelect } from '@soforge/react-ui'
import type { UiSelectOption, UiSelectValue } from '@soforge/react-ui'
import { pickImageFiles } from '@/services/desktop'
import {
  MINIMAL_SKILL_IDS,
  agentFormOf,
  composerModeEmptyError,
  composerModeOf,
  composerModePlaceholder,
  composerSubmitPlan,
  composeMinimalNegative,
  composeMinimalPrompt,
  selectableComposerModes,
  type AgentFormMode,
  type ComposerModeUndo,
  type MinimalSkillId,
} from '@/workspace/composerMode'
import {
  AGENT_SEAT_AUTO,
  AGENT_SEAT_GENERATE,
  resolveAgentSeat,
  type AgentSeatSource,
} from '@/workspace/agentRouting'
import {
  skillIcon,
  skillTitle,
  useCustomSkills,
  useSkillSettings,
} from '@/services/skills'
import {
  agentRunInFlight, currentUserId,
  loadAgentCatalog,
  loadAgentSettings,
  useAgentCatalog,
  useAgentSettings,
} from '@/services/agents'
import { showToast } from '@/services/toast'
import { loadPromptPresets, usePromptPresets } from '@/services/prompt-presets'
import { resolvePromptPresets } from '@desktop/shared/workspace'
import type { WorkspacePlanPhase } from '@desktop/shared/workspace'
import { enabledAgentEntries } from '@desktop/shared/agents'
import {
  ComposerAdvancedDrawer,
  type ComposerAdvancedDrawerHandle,
} from '@/components/workspace/ComposerAdvancedDrawer'
import { AuthTierAnnounce, AuthTierChip, useAuthTierMenu } from '@/components/workspace/AuthTierChip'
import { AuthTierMenu } from '@/components/workspace/AuthTierMenu'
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
  /** 1094 Q-03：`/` 面板退场后，欢迎页与「+」入口改为把焦点交给 hero 行座位 */
  openAgentSeat: () => void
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
  /** 1094：座位当前落位的 presetId（原「本框归属智能体」）；null = 未落位 */
  activeAgentId: string | null
  /** 1094 Q-08：座位来源——auto = 关键词分派，manual = 用户手选 */
  seatSource: AgentSeatSource
  /** 1094 帧 2 / 1090 AC-40：首条用户消息落库即锁，座位渲染为只读标签且不出任何可写回控件 */
  seatLocked: boolean
  /** 1094：座位改选（`AGENT_SEAT_AUTO` / presetId / `AGENT_SEAT_GENERATE`） */
  onSeatPick: (value: string) => void
  /** 帧 16/19：当前会话态（注册表 id）；菜单项与占位文案都由表决定，组件不点名形态 */
  agentMode: AgentFormMode
  /** 帧 19 ① / Q-17=B：「+」→「会话态」子菜单的唯一写入口（只回传注册表 id） */
  onModeSwitch: (id: AgentFormMode) => void
  /** 帧 19 ② / C-20 ③：切态后的撤销载荷（null = 无撤销条，TTL 由视图侧收） */
  modeUndo?: ComposerModeUndo | null
  /** C-20 ③：撤销 = 回原形态与原载荷字段 */
  onModeUndo?: () => void
  /** 1094 Q-05=A：导入资料文本成功即落该导入项在表里对应的会话态（载荷仍走 `payloadField` 映射） */
  onChapterImport: (text: string) => void
  /** 1095 B2：框里此刻是否真挂着资料正文（只有导入动作写入，发送/清正文后复位）；形态记忆可以是资料形态而正文早已发走——提交面据此不再把短指令冒充资料载荷。 */
  chapterLoaded: boolean
  /** 1095 B2：清掉框里的资料正文（切形态已归「会话态」子菜单） */
  onChapterClear: () => void
  /** 1097 L1-3 / L1-7：档位芯片的作用域 = 会话 id（本批一律不落盘，档位只活在本机内存；提供即渲染芯片） */
  authTierSessionId?: string | null
  /** 1093 I-06：规划态投影相位（null = 本会话还没有计划事件） */
  planPhase?: WorkspacePlanPhase | null
  /** 1093 I-06：规划写入在途（session:plan-set 一次往返） */
  planBusy?: boolean
  /** 1093 I-06：规划态开关——进入/退出规划各走一次 `session:plan-set` */
  onTogglePlan?: () => void
  /** 1089 Q-06/Q-07：极简态是否用 LLM 整理提示词（全局本机偏好，由 WorkspaceView 读写） */
  organizePrompt: boolean
  onOrganizePromptChange: (enabled: boolean) => void
  /** 1088/1094：以座位落位的智能体发起运行；`source` 供视图按 Q-08 记账 */
  onRunAgent: (input: {
    presetId: string
    mode: AgentFormMode
    text: string
    source: AgentSeatSource
  }) => void
  /** 1080：确认/取消文字指令可跳过编辑模式的参考图前置校验 */
  isDraftCommand?: (text: string) => boolean
  /** 1093 I-05：`/plan` 与 `/plan off` 由视图落到规划态写通道；提供即接管这两个整句命令 */
  onPlanCommand?: (command: 'enter' | 'exit') => void
  onCancel: () => void
  onOpenFolder: () => void
  onRefreshBranch: () => void
  onOpenModelSettings: () => void
}

const MODEL_UNSET_VALUE = '__sf_model_unset__'
const MODEL_SETTINGS_VALUE = '__sf_model_settings__'

/** 1093 I-05：规划命令只认整句（前后空白允许），不做前缀/模糊匹配。 */
function planCommandOf(text: string): 'enter' | 'exit' | null {
  const command = text.trim()
  if (command === '/plan') return 'enter'
  if (command === '/plan off') return 'exit'
  return null
}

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
      seatSource,
      seatLocked,
      onSeatPick,
      agentMode,
      onModeSwitch,
      modeUndo,
      onModeUndo,
      onChapterImport,
      chapterLoaded,
      onChapterClear,
      planPhase,
      planBusy,
      onTogglePlan,
      organizePrompt,
      onOrganizePromptChange,
      onRunAgent,
      isDraftCommand,
      onPlanCommand,
      onCancel,
      onOpenFolder,
      onRefreshBranch,
      onOpenModelSettings,
      authTierSessionId,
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
    // 1094：「+」菜单（附件 / 指令 / 归属指针）与座位下拉；1097 L1-3：档位菜单与它互斥开合
    const [addOpen, setAddOpen] = useState(false)
    const tier = useAuthTierMenu(authTierSessionId ?? null)
    const agentCatalog = useAgentCatalog()
    const agentSettings = useAgentSettings()
    const promptPresets = usePromptPresets()
    /**
     * 1094 帧 6/7：座位显示态由纯函数折算（来源 × 手选值 × 关键词预测 × 是否锁定）。
     * 提交链路的分叉只认这里的 `runsAgent`。
     */
    const seat = useMemo(
      () =>
        resolveAgentSeat({
          source: seatSource,
          presetId: activeAgentId,
          text: value,
          locked: seatLocked,
        }),
      [activeAgentId, seatLocked, seatSource, value],
    )
    /** 座位落位的 preset 描述符；目录未加载完则为空，本轮按纯生成走（不硬塞默认） */
    const activeAgent = useMemo(
      () => (seat.presetId ? agentCatalog.find((item) => item.presetId === seat.presetId) ?? null : null),
      [agentCatalog, seat.presetId],
    )
    /** 1094：本轮是否走智能体链路；false = 直调基础工具并必过确认草稿 */
    const runsAgent = seat.runsAgent && Boolean(activeAgent)
    /** 1089：本框不归属智能体时走直调基础工具（I-06 起不再有独立的「极简形态」） */
    const direct = !runsAgent
    /**
     * 帧 16/19（Q-17=B）：会话态子菜单与资料导入项都取自注册表——
     * 加一个形态 = `composerModes.ts` 加一行，本文件不需要新分支（C-17 的靶）。
     */
    const modeRows = selectableComposerModes()
    const importRows = modeRows.flatMap((row) =>
      row.importAction ? [{ mode: row.id, action: row.importAction }] : [],
    )
    /** 当前形态（归一后比较：别名行不显，历史 `extract` 记忆也要能标出「当前」） */
    const currentMode = agentFormOf(agentMode)
    /** 本框此刻是否吃资料文本位（`chapterOff` 那一项的出现条件，不点名形态 id） */
    const holdsPayload = composerModeOf(agentMode)?.payloadField === 'chapterText'
    // 1089：命中预设的提示在两种归属下都会真正参与出图（智能体注入 / 直调合并），故都要可见
    const presetResolution = useMemo(
      () => resolvePromptPresets(value, promptPresets),
      [promptPresets, value],
    )
    const agentPresetHits = presetResolution.matched
    /** I-06：规划态开关只表达「当前是否有计划事件」，label/动作由相位决定 */
    const planKnown = planPhase != null
    const planToggleActive = planPhase === 'planning' || planPhase === 'review'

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

    /** 座位名单仍取 `enabledAgentEntries`（帧 1「不新写第二份名单」），与账号启停同源 */
    const seatAgents = useMemo(
      () =>
        enabledAgentEntries(agentCatalog, agentSettings).map((agent) => ({
          presetId: agent.presetId,
          name: agent.name,
          description: agent.description ?? agent.unavailableReason ?? '',
          icon: agent.icon ?? 'i-sparkles',
          disabled: !agent.available,
        })),
      [agentCatalog, agentSettings],
    )
    /** presetId → 名称：提示条与锁定标签都从这份名单取名（帧 5「已分派给 X」） */
    const seatNames = useMemo(() => {
      const map = new Map<string, string>()
      for (const item of seatAgents) map.set(item.presetId, item.name)
      for (const item of agentCatalog) if (!map.has(item.presetId)) map.set(item.presetId, item.name)
      return map
    }, [agentCatalog, seatAgents])

    // 座位常驻（不再是按需展开的面板）：目录与账号启停改为挂载后补拉一次，失败静默降级
    useEffect(() => {
      void (async () => {
        try {
          await loadAgentCatalog()
          const userId = currentUserId()
          if (userId) await loadAgentSettings(userId)
        } catch {
          /* 无桥/未登录/切号竞态：座位名单退化为空，「自动」与「纯生成」两项仍可用 */
        }
      })()
    }, [])

    /**
     * 座位下拉的取值域：自动（默认）+ preset 名单 + 纯生成（帧 1）。
     * 两处硬约束：
     * - `UiSelect` 对不在 options 内的值会直显原始值（`renderValue` 失效），所以受控值
     *   必须恒为表内项——`resolveAgentSeat` 的 `value` 即按此约束给出；
     * - preset 行**不显图标**（8 条 preset 的 `descriptor.icon` 恒未赋值），行内说明取
     *   「手动」，避免与自动项的说明混成两句。
     */
    const seatSelectOptions: UiSelectOption[] = useMemo(() => {
      const listed = new Set(seatAgents.map((agent) => agent.presetId))
      const options: UiSelectOption[] = [
        {
          value: AGENT_SEAT_AUTO,
          label: (
            <span className="composer-mode-option">
              <svg className="icon" aria-hidden="true">
                <use href="#i-sparkles" />
              </svg>
              <b>{t('composer.agentSeat.auto')}</b>
            </span>
          ),
          description: t('composer.agentSeat.autoHint'),
        },
        ...seatAgents.map((agent) => ({
          value: agent.presetId,
          label: <b>{agent.name}</b>,
          description: agent.disabled ? agent.description : t('composer.agentSeat.pickManual'),
          disabled: agent.disabled,
        })),
        {
          value: AGENT_SEAT_GENERATE,
          label: (
            <span className="composer-mode-option">
              <svg className="icon" aria-hidden="true">
                <use href="#i-image" />
              </svg>
              <b>{t('composer.agentSeat.generate')}</b>
            </span>
          ),
          description: t('composer.agentSeat.generateHint'),
        },
      ]
      // 锁定/复原出的 preset 可能不在启用名单里（切号、停用），补一枚只读项让受控值始终有归属
      if (seat.presetId && !listed.has(seat.presetId)) {
        options.splice(1, 0, {
          value: seat.presetId,
          label: <b>{seatNames.get(seat.presetId) ?? seat.presetId}</b>,
          description: t('composer.agentSeat.pickManual'),
        })
      }
      return options
    }, [seat.presetId, seatAgents, seatNames, t])

    /** 座位触发器与锁定标签的显示值（帧 5/6/7 的四种文本）与图标 */
    const seatLabel = !seat.presetId
      ? seat.state === 'ambiguous'
        ? t('composer.agentSeat.pending')
        : seat.state === 'auto'
          ? t('composer.agentSeat.auto')
          : t('composer.agentSeat.generate')
      : seatNames.get(seat.presetId) ?? seat.presetId
    const seatIcon = seat.locked
      ? 'i-lock'
      : seat.presetId
        ? 'i-sparkles'
        : seat.state === 'ambiguous'
          ? 'i-info'
          : seat.state === 'auto'
            ? 'i-sparkles'
            : 'i-image'
    const seatBadgeText = seat.badge === 'auto'
      ? t('composer.agentSeat.badgeAuto')
      : seat.badge === 'manual'
        ? t('composer.agentSeat.badgeManual')
        : seat.badge === 'unassigned'
          ? t('composer.agentSeat.badgeUnassigned')
          : ''
    /** 帧 9：可访问名恒为「智能体座位 · 当前值 · 来源」，窄屏截断不丢语义 */
    const seatAriaLabel = seatBadgeText
      ? `${t('composer.agentSeat.label')} · ${seatLabel} · ${seatBadgeText}`
      : `${t('composer.agentSeat.label')} · ${seatLabel}`
    /** 窄屏徽章退成提示（帧 9），故 title 里带上来源，不把语义藏没 */
    const seatTitle = seatBadgeText ? `${seatLabel} · ${seatBadgeText}` : seatLabel
    /** 撤销条的播报对象 = 切**后**那一档，名字取自注册表行（1095 D-02/D-05；表外值不给本条） */
    const modeUndoRow = modeUndo ? composerModeOf(modeUndo.switchedTo) : null
    /** 当前会话态的注册表行（1095 D-04 的 hero 徽章与占位符共读这一枚，不另立值集） */
    const agentModeRow = composerModeOf(agentMode)

    /** 越界值（含锁定态的误触发）一律不认领；名单外的 presetId 由锁定标签直显 */
    function onSeatSelect(next: UiSelectValue) {
      if (seatLocked) return
      const picked = String(next)
      if (picked === AGENT_SEAT_AUTO || picked === AGENT_SEAT_GENERATE) {
        onSeatPick(picked)
        return
      }
      if (seatAgents.some((item) => item.presetId === picked && !item.disabled)) onSeatPick(picked)
    }

    /**
     * 1094 Q-03：`/` 面板退场后归属只有座位一个入口。`UiSelect` 没有受控展开开关
     * （`ui/react-ui/src/components/UiSelect.tsx` 的 `open` 是内部 state），
     * 故「指定智能体」= 聚焦并触发座位自身，键盘后续走 UiSelect 既有契约。
     */
    function openAgentSeat() {
      const trigger = seatShellRef.current?.querySelector<HTMLButtonElement>('[role="combobox"]')
      if (!trigger) return
      trigger.focus()
      if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click()
    }

    /** 「+」菜单项统一出口：先收菜单再执行动作（含聚焦座位） */
    function addAction(action: () => void) {
      setAddOpen(false)
      action()
    }

    const addBtnRef = useRef<HTMLButtonElement | null>(null)
    const chapterInput = useRef<HTMLInputElement | null>(null)

    // 「+」菜单的点外与 Esc 关闭：菜单渲染在 composer 盒内，容器判定用 composer 盒本身
    useEffect(() => {
      if (!addOpen) return
      function onPointerDown(event: MouseEvent) {
        if (!composerBox.current?.contains(event.target as Node | null)) setAddOpen(false)
      }
      function onKeyDown(event: globalThis.KeyboardEvent) {
        if (event.key !== 'Escape') return
        setAddOpen(false)
        // 焦点从菜单项/输入框回到「+」，不让 Esc 把光标丢到 body 上
        addBtnRef.current?.focus()
      }
      document.addEventListener('mousedown', onPointerDown)
      document.addEventListener('keydown', onKeyDown)
      return () => {
        document.removeEventListener('mousedown', onPointerDown)
        document.removeEventListener('keydown', onKeyDown)
      }
    }, [addOpen])

    /**
     * 导入动作 → 隐藏 input。这里的分支属**动作轴**（一个 id 一枚文件选择器），
     * 与会话态轴无关：新形态复用既有 `importAction` 时不必动本函数（C-17 的假态不带导入项）。
     */
    function pickImport(id: string) {
      if (id === 'chapter') chapterInput.current?.click()
    }

    /**
     * 1094 Q-05=A → 帧 19 ②：导入是会话态的一种写入方式。
     * 文件在渲染层本地读（`File.text()`），不新开 IPC；正文交给视图并入输入框并落形态。
     */
    async function onChapterFile(event: ChangeEvent<HTMLInputElement>) {
      const file = event.target.files?.[0]
      event.target.value = ''
      if (!file) return
      try {
        const text = (await file.text()).trim()
        if (!text) {
          showToast(t('toasts.filePickFailed'))
          return
        }
        onChapterImport(text)
        showToast(t('composer.addMenu.chapterDone', { name: file.name }))
      } catch {
        showToast(t('toasts.filePickFailed'))
      }
    }

    const advancedRef = useRef<ComposerAdvancedDrawerHandle | null>(null)
    const textarea = useRef<HTMLTextAreaElement | null>(null)
    const composerBox = useRef<HTMLDivElement | null>(null)
    const seatShellRef = useRef<HTMLSpanElement | null>(null)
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

    /** 1089 Q-05 / 1094 帧 3：工具位只暴露 t2i / edit 两个基础工具，迁到 hero 行右端 */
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
    /**
     * 1095 D-04：占位符也要随会话态轴改写。归属已定（命中 / 手选智能体）时本就读注册表 + 预设
     * `inputHints`；净态（座位=自动分派、本轮还没判定）此前一律落 `skills.<mode>.placeholder`，
     * 于是切档在输入框上零反馈。现在净态按表的 `placeholderKey` 取句（表外值与归档、自定义技能不接管）。
     */
    const pendingDispatch =
      seat.state === 'auto' && !isArchive && composerModeOf(agentMode)?.runsAgent === true
    const placeholder = (activeAgent && runsAgent) || pendingDispatch
      ? composerModePlaceholder(agentMode, activeAgent?.inputHints, t)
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
      openAgentSeat,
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
      // 1093 I-05：规划命令先于智能体归属、生成中门禁、空值与参考图校验。
      const planCommand = planCommandOf(value)
      if (planCommand && onPlanCommand) {
        onPlanCommand(planCommand)
        return
      }
      // 1094：只有座位判定为「走智能体」的态才发起运行（命中 / 手动指定）；
      // 未命中与同分待定都落回 onSubmit(GenerationRequest)——Q-06 的「不猜」即落在这里。
      // 1095 B1 复核：本分支排在 `running` 门禁之前是有意为之——`running` 只跟踪直调出图（`runsRef`），
      // 一条在途的铸造任务并不构成会话归属锁定，此时发智能体指令仍是合法入口；把顺序调过来会掐断它。
      // 窗口内的重复 Enter 由视图侧 `startAgentFromComposer` 的在途守卫拦下，不在这里判。
      if (runsAgent && activeAgent) {
        const agentText = value.trim()
        if (!agentText) {
          shakeComposer()
          // 形态轴无用户面控件（Q-05=A），空值提示仍按当前形态取预设自带文案
          showToast(composerModeEmptyError(agentFormOf(agentMode), activeAgent.inputHints, t))
          textarea.current?.focus()
          return
        }
        // 1095 B2 + 帧 16：载荷字段由注册表 `payloadField` 决定——资料形态在框里没有资料时
        // 落到表里的指令位形态（`composerSubmitPlan`），并明说本轮不跑资料提取步（手工退路见「+」菜单）。
        const plan = composerSubmitPlan(agentMode, { chapterLoaded })
        if (plan && plan.mode !== currentMode) {
          showToast(t('composer.toasts.noChapterStep'))
        }
        onRunAgent({
          presetId: activeAgent.presetId,
          mode: plan?.mode ?? currentMode,
          text: agentText,
          // Q-08：来源随本轮记账，锁定态才分得出「自动分派 / 手动改选」
          source: seat.source,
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
      // 1089 Q-06：直调（无智能体）把命中的现成预设（1079）并进正/负向串——草稿卡展示什么就发什么。
      // 确认/取消这类文字指令按原文走，不能把预设串拼进去（1080 的指令匹配是整句比对）。
      const draftCommand = isDraftCommand?.(text) ?? false
      const prompt = direct && !draftCommand ? composeMinimalPrompt(text, presetResolution.prompt) : text
      const negativeText =
        direct && !draftCommand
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

    /**
     * 1094 Q-03：`/` 面板退场后本框只剩两条键盘语义——规划命令与提交。
     * 座位是 `UiSelect`（自带 ↑↓/Enter/Esc 契约），「+」菜单的 Esc 由容器监听兜下，
     * 都不需要从 textarea 里截。
     */
    function onTextareaKeydown(event: KeyboardEvent<HTMLTextAreaElement>) {
      // 1093 I-05：规划命令的 Enter 先于其它分支（`/` 面板已退场，无需再让位）。
      if (
        event.key === 'Enter'
        && !event.shiftKey
        && !composing
        && onPlanCommand
        && planCommandOf(value)
      ) {
        event.preventDefault()
        submit()
        return
      }
      if (event.key === 'Enter' && !event.shiftKey && !composing) {
        event.preventDefault()
        submit()
      }
    }

    return (
      <div className="composer-wrap">
        {/* 1094 帧 1/2：hero 行——只读工作区名 + 智能体座位（会话开始即转只读标签，1090 AC-40） */}
        <div className="composer-hero">
          {environment?.name ? (
            <span
              className="composer-hero-workspace"
              title={t('composer.context.local')}
            >
              <svg className="icon" aria-hidden="true">
                <use href="#i-folder" />
              </svg>
              <span>{environment.name}</span>
            </span>
          ) : null}
          <div className="composer-hero-end">
            {seatLocked ? (
              <span
                className="composer-seat-label"
                data-testid="agent-seat-locked"
                title={seatTitle}
              >
                <svg className="icon" aria-hidden="true">
                  <use href="#i-lock" />
                </svg>
                <b>{seatLabel}</b>
              </span>
            ) : (
              <span ref={seatShellRef} className="composer-agent-seat" data-testid="agent-seat" title={seatTitle}>
                <UiSelect
                  className={`composer-seat-select${seat.presetId ? '' : ' is-soft'}`}
                  size="small"
                  value={seat.value}
                  options={seatSelectOptions}
                  onValueChange={onSeatSelect}
                  aria-label={seatAriaLabel}
                  renderValue={() => (
                    <>
                      <svg className="icon" aria-hidden="true">
                        <use href={`#${seatIcon}`} />
                      </svg>
                      <b>{seatLabel}</b>
                    </>
                  )}
                />
              </span>
            )}
            {seatBadgeText ? (
              <span className={`composer-seat-badge is-${seat.badge}`}>{seatBadgeText}</span>
            ) : null}
            {/* 1095 D-04（承接帧 17 hero 带「badge soft」与 Q-17=B「锁后仅按需显示形态名」）：
                会话态只读徽章——是信息位不是控件（C-05 的 combobox 计数、C-06 的写回判据都不受影响），
                名字取注册表 `labelKey`；只在**本轮确实走智能体链**时显（已判定 / 待判定），
                直调链（未命中、待定、手选纯生成、锁定未分派）形态不参与提交，故不显（帧 19 ③ 末段）。 */}
            {agentModeRow?.runsAgent && (runsAgent || pendingDispatch) ? (
              <span
                className="composer-seat-badge is-mode"
                data-testid="composer-mode-badge"
                title={t(agentModeRow.hintKey)}
              >
                {t(agentModeRow.labelKey)}
              </span>
            ) : null}
            {/* 帧 3/6 + Q-06 裁决：工具位承载单次运行的出图入参，不是会话归属，锁定态仍可点 */}
            {seat.showToolSlot ? (
              <span className="composer-tool-slot" data-testid="composer-tool-slot">
                <UiSelect
                  className="composer-tool-select"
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
            ) : null}
          </div>
        </div>
        <div
          ref={composerBox}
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

          {/* 1094 帧 5/6/7：分派提示条——只在提交前出现，锁定（会话已开始）即整条退场。
              c+ 二级命中（只有共享弱词支持）必须在文案上区别于一级（帧 5 / C-16），故按 seat.tier 分档 */}
          {!seatLocked && seat.state !== 'auto' && (
            <div
              className="composer-routing"
              data-testid="composer-routing"
              data-tier={seat.tier}
              aria-live="polite"
            >
              <span>
                {seat.state === 'hit'
                  ? t(seat.tier === 2 ? 'composer.routing.hitWeak' : 'composer.routing.hit', {
                      name: seatLabel,
                    })
                  : seat.state === 'manualPreset'
                    ? t('composer.routing.manual', { name: seatLabel })
                    : seat.state === 'ambiguous'
                      ? t(seat.tier === 2 ? 'composer.routing.tieWeak' : 'composer.routing.tie', {
                          name: seat.candidates.map((id) => seatNames.get(id) ?? id).join(' · '),
                        })
                      : seat.state === 'manualGenerate'
                        ? t('composer.routing.manualGenerate')
                        : t('composer.routing.miss')}
              </span>
              {seat.state === 'hit' && seat.words.length > 0 ? (
                <span
                  className={
                    seat.tier === 2
                      ? 'composer-routing-words composer-routing-weak'
                      : 'composer-routing-words'
                  }
                >
                  {t(seat.tier === 2 ? 'composer.routing.weakWords' : 'composer.routing.words', {
                    words: seat.words.join(' / '),
                  })}
                </span>
              ) : null}
              <div className="composer-routing-actions">
                {seat.state === 'ambiguous'
                  ? seat.candidates.map((id) => (
                      <button
                        type="button"
                        key={id}
                        onClick={() => onSeatPick(id)}
                      >
                        {seatNames.get(id) ?? id}
                      </button>
                    ))
                  : null}
                {seat.state === 'hit' || seat.state === 'ambiguous' ? (
                  <button type="button" onClick={openAgentSeat}>
                    {t('composer.routing.switchAgent')}
                  </button>
                ) : null}
                {seat.state === 'hit' ? (
                  <button type="button" onClick={() => onSeatPick(AGENT_SEAT_GENERATE)}>
                    {t('composer.routing.useGenerate')}
                  </button>
                ) : null}
                {seat.state === 'manualPreset' || seat.state === 'manualGenerate' ? (
                  <button type="button" onClick={() => onSeatPick(AGENT_SEAT_AUTO)}>
                    {t('composer.routing.restoreAuto')}
                  </button>
                ) : null}
                {seat.state === 'miss' ? (
                  <button type="button" onClick={openAgentSeat}>
                    {t('composer.routing.pickAgent')}
                  </button>
                ) : null}
              </div>
            </div>
          )}

          {/* 帧 19 ② / C-20 ③：切会话态后的可撤销条。文案只说「切到了哪一态 + 原正文仍在」，
              撤销回原形态与原载荷字段；TTL 由视图侧收（组件不计时），无载荷字段变化时视图不给本条。
              1095 D-02 + D-05：文案喂 `switchedTo`（切后那档），动作仍由视图读 `mode`（切前那档），
              模式名一律走注册表 `labelKey`——注册表外的那枚取名函数在本文件的计数归零（C-08）。 */}
          {modeUndoRow && (
            <div className="composer-mode-undo" data-testid="composer-mode-undo" aria-live="polite">
              <span>{t('composer.modeUndo.text', { name: t(modeUndoRow.labelKey) })}</span>
              <div className="composer-mode-undo-actions">
                <button type="button" onClick={() => onModeUndo?.()}>
                  {t('composer.modeUndo.undo')}
                </button>
              </div>
            </div>
          )}

          {/* 1097 L1-4 / F-05：高危档选中后的一次播报（5s 自动收起，形制对齐上面的可撤销条与
              `ToolApprovalOutcome` 的 `role="status"`）——不叠模态、不常驻横幅。 */}
          {tier.announce && <AuthTierAnnounce text={tier.announce} />}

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
                  <b>Enter</b> {runsAgent ? t('agents.action.run') : t('composer.generate')} ·{' '}
                  <b>Shift + Enter</b> {t('composer.newline')}
                </>
              )}
            </span>
            <div className="composer-tools">
              {/* 1094 帧 4：圆形「+」= 动作聚合（附件 / 指令），永不列 preset 名单，避免与座位打架 */}
              <span className="composer-add-shell">
                <button
                  ref={addBtnRef}
                  className={`composer-add${addOpen ? ' is-open' : ''}`}
                  type="button"
                  aria-expanded={addOpen}
                  aria-haspopup="menu"
                  aria-label={t('composer.addMenu.title')}
                  title={t('composer.addMenu.title')}
                  onClick={() => {
                    setAddOpen((current) => !current)
                    tier.close()
                  }}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-plus" />
                  </svg>
                </button>
                <input
                  ref={chapterInput}
                  type="file"
                  accept=".txt,.md,.markdown,text/plain"
                  hidden
                  onChange={(event) => void onChapterFile(event)}
                />
              </span>

              {/* 1097 L1-3 / F-01：授权档位芯片紧跟「+」与回形针之后，26px 与同行等高、不改 bar 行高；
                  档位轴只在会话内存里（L2-② 未授权），故 `authTierSessionId` 缺省时整枚不渲染。 */}
              {authTierSessionId ? (
                <AuthTierChip
                  state={tier}
                  onToggle={() => {
                    setAddOpen(false)
                    tier.toggle()
                  }}
                />
              ) : null}

              {/* 1093 I-06 / 1094 帧 3：规划态开关迁入工具位，紧跟「+」 */}
              {onTogglePlan ? (
                <button
                  type="button"
                  className={`composer-plan-toggle${planKnown ? ' chip-plan' : ''}${planToggleActive ? ' is-on' : ''}`}
                  data-testid="composer-plan-toggle"
                  aria-pressed={planToggleActive}
                  disabled={planBusy}
                  title={t(planToggleActive ? 'workspace.plan.exit' : 'workspace.plan.enter')}
                  onClick={onTogglePlan}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-clock" />
                  </svg>
                  <b>{t(planToggleActive ? 'workspace.plan.exit' : 'workspace.plan.enter')}</b>
                </button>
              ) : null}

              {isArchive && !runsAgent && (
                <span className="ctl ctl-fixed">
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-layers" />
                  </svg>
                  {t('composer.archiveFixed')}
                </span>
              )}

              {/* 比例、尺寸、张数与负向提示词统一收进高级抽屉，输入区只留入口；智能体运行由计划固定这些参数 */}
              {!runsAgent && (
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
                  aria-label={runsAgent ? t('agents.action.run') : t('composer.generate')}
                  title={runsAgent ? t('agents.action.run') : t('composer.generate')}
                >
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-arrow-up" />
                  </svg>
                </button>
              )}
            </div>
          {/* 1097 L1-3：档位弹层与「+」菜单同层——都挂在 `.composer-bar` 之下，
              因为 `.composer-tools` 是 `overflow-x:auto`，向上开的弹层会被裁掉（见 desktop.css 的同名注释）。 */}
          {tier.open && <AuthTierMenu state={tier} running={agentRunInFlight()} />}
          {addOpen && (
            <div className="composer-add-menu" role="menu" aria-label={t('composer.addMenu.title')}>
              <div className="composer-add-menu-title">{t('composer.addMenu.title')}</div>
              <ul>
                {/* 附件即引用（本仓无独立 @ 引用）：只在直调且当前技能吃图时出现 */}
                {supportsReference && !runsAgent && (
                  <>
                    <li className="composer-add-group" role="presentation">
                      {t('composer.addMenu.referenceGroup')}
                    </li>
                    <li role="none">
                      <button
                        type="button"
                        role="menuitem"
                        className="composer-add-item"
                        onClick={() => addAction(() => void openFilePicker())}
                      >
                        <svg className="icon" aria-hidden="true">
                          <use href="#i-ws-paperclip" />
                        </svg>
                        <b>{t('composer.addMenu.attach')}</b>
                        <small>
                          {isEdit ? t('composer.attachTitle') : t('composer.customAttachTitle')}
                        </small>
                      </button>
                    </li>
                  </>
                )}
                <li className="composer-add-group" role="presentation">
                  {t('composer.addMenu.commandGroup')}
                </li>
                {/* 帧 19 ②：导入项来自注册表的 `importAction` 列（落哪个形态由表回答），不再点名「导入即 analyze」 */}
                {importRows.map((row) => (
                  <li key={row.action.id} role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className="composer-add-item"
                      onClick={() => addAction(() => pickImport(row.action.id))}
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href={`#${row.action.icon}`} />
                      </svg>
                      <b>{t(row.action.labelKey)}</b>
                      <small>{t(row.action.hintKey)}</small>
                    </button>
                  </li>
                ))}
                {/* 1095 B2：清掉框里的资料正文（切形态本身已归下面的「会话态」子菜单） */}
                {holdsPayload && (
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className="composer-add-item"
                      onClick={() => addAction(() => onChapterClear())}
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-close" />
                      </svg>
                      <b>{t('composer.addMenu.chapterOff')}</b>
                      <small>
                        {chapterLoaded
                          ? t('composer.addMenu.chapterOffHint')
                          : t('composer.addMenu.chapterOffIdle')}
                      </small>
                    </button>
                  </li>
                )}
                {/* 帧 17 Q-17=B（已拍）：会话态切换入口收在「+」里，项数、图标、文案全取注册表 */}
                <li className="composer-add-group" role="presentation">
                  {t('composer.addMenu.modeGroup')}
                </li>
                {modeRows.map((row) => {
                  const current = agentFormOf(row.id) === currentMode
                  return (
                    <li key={row.id} role="none">
                      <button
                        type="button"
                        role="menuitem"
                        className="composer-add-item"
                        data-composer-mode={row.id}
                        aria-current={current ? 'true' : undefined}
                        onClick={() => addAction(() => onModeSwitch(agentFormOf(row.id)))}
                      >
                        {row.icon && (
                          <svg className="icon" aria-hidden="true">
                            <use href={`#${row.icon}`} />
                          </svg>
                        )}
                        <b>{t(row.labelKey)}</b>
                        <small>{current ? t('composer.addMenu.modeCurrent') : t(row.hintKey)}</small>
                      </button>
                    </li>
                  )
                })}
                {/* Q-03：`/` 面板退场后的二次决策入口——只把焦点交给座位，不列名单。
                    1095 D-03 / AC-40：会话锁定后座位本身已成只读标签（:910 的 `agent-seat-locked`），
                    「跳到上方座位改选」按下去什么也不会发生——锁定即控件不存在，本项直接从菜单移除 */}
                {!seatLocked && (
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className="composer-add-item"
                      onClick={() => addAction(openAgentSeat)}
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-user" />
                      </svg>
                      <b>{t('composer.addMenu.pickAgent')}</b>
                      <small>{t('composer.addMenu.pickAgentHint')}</small>
                    </button>
                  </li>
                )}
                {/* 1089 Q-06/Q-07：LLM 整理只服务直调草稿，归属智能体时本轮没有草稿 */}
                {direct && (
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className={`composer-add-item${organizePrompt ? ' is-on' : ''}`}
                      aria-pressed={organizePrompt}
                      onClick={() =>
                        addAction(() => onOrganizePromptChange(!organizePrompt))
                      }
                    >
                      <svg className="icon" aria-hidden="true">
                        <use href="#i-sparkles" />
                      </svg>
                      <b>{t('agents.minimal.organize')}</b>
                      <small>{t('composer.addMenu.organizeHint')}</small>
                    </button>
                  </li>
                )}
              </ul>
              <div className="composer-add-menu-hint">
                <svg className="icon" aria-hidden="true">
                  <use href="#i-info" />
                </svg>
                <span>{t('composer.addMenu.hint')}</span>
              </div>
            </div>
          )}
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
                // 1096 第 3 轮 N3-02：本机绝对路径不进 DOM——`title` 与无障碍树一样可被采集，与协议/审计/日志同一红线；
                environment.name ? t('composer.context.openFolderTitle', { path: environment.name }) : t('composer.context.openFolder')
                // 目录名已由按钮正文显示，故提示只喂 `name`，不再插值 `environment.path`。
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