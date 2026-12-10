import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react'
import { useStore } from '@/runtime'
import { desktopBridge } from '@/runtime/adapters/electron/bridge'
import { useI18n } from '@/i18n'
import { getApiConfig } from '@core/api/request'
import { resolveMediaUrl } from '@core/api/media'
import * as workspaceApi from '@core/api/workspace'
import { createWorkspaceSync, type WorkspaceSyncSummary } from '@core/workspace/data/workspaceSync'
import { useAccountAvatar } from '@/services/avatar'
import { authService, authStore, currentRole } from '@/services/auth'
import {
  checkRunStart,
  formatDuration,
  isRunLive,
  MAX_CONCURRENT_RUNS,
  promptSummary,
  reconcileInterruptedMessages, sessionDocApplyMode,
  sanitizeFileName,
  sessionGroup,
  sortWorkspaces as sortWorkspaceRecords,
  visibleWorkspaceRecords,
} from '@core'
import {
  addWorkspace,
  archiveWorkspace,
  ensureDefaultWorkspace,
  hasDesktopBridge,
  listWorkspaces,
  openWorkspaceFolder,
  organizePromptDraft,
  putThumbnail,
  readWorkspaceEnv,
  reportRunningTasks,
  restoreWorkspace,
  saveImageUrls,
  saveWorkspaceOutput,
  showSystemNotification,
  updateWorkspace,
} from '@/services/desktop'
import { engineStateStore, probeEngine } from '@/services/engine'
import {
  prefsService,
  readLastSession,
  readLastWorkspace,
  readRailWidth,
  writeLastSession,
  writeLastWorkspace,
  writeRailWidth,
} from '@/services/prefs'
import {
  customSkillsStore,
  enabledSkillEntries,
  loadSkillSettings,
  skillSettingsStore,
  skillTitle,
  useCustomSkills,
  useSkillSettings,
} from '@/services/skills'
import { showToast } from '@/services/toast'
import {
  clearAgentContext,
  pruneAgentContext,
  pruneWorkspaceDefaults,
  readAgentContext,
  readAgentModeSource,
  readAgentSeatSource,
  readPromptOrganizeEnabled,
  resolveEffectiveMode,
  writeAgentContext,
  writePromptOrganizeEnabled,
  type AgentModeSource,
} from '@/services/agent-context-prefs'; import { pruneSessionTiers, pruneWorkspaceTierDefaults, resetAuthTierMemory, syncAuthTierMirror } from '@/services/auth-tier-prefs' // 1097 第 33 轮：档位的工作区默认档落盘，回收面同处收敛；第 34 轮 S-3：同一 specifier 的重复导入并进这一朵花括号（全仓唯一一处），M-2 顺手把 `syncAuthTierMirror` 也带进来
import { startAgentRunBridge, stopAgentRunBridge } from '@/services/agent-run-bridge'
import { readSessionProjection, writeSessionPlan } from '@/services/session-plan'
import {
  agentRunSnapshotOf, cancelAgentRun,
  loadAgentCatalog,
  startAgentRun,
  useAgentCatalog,
  useAgentRunState,
  useAgentSettings,
} from '@/services/agents'
import { loadPromptPresets } from '@/services/prompt-presets'
import { resolvePromptPresets, sessionProjectionMessages } from '@desktop/shared/workspace'
import { applyAgentSnapshot, beginAgentMessage, isTerminalAgentRun } from '@/workspace/agentCard'
import { lockedAgentOf, useAgentLockGuard } from '@/workspace/agentLock'
import {
  AGENT_SEAT_AUTO,
  AGENT_SEAT_GENERATE,
  type AgentSeatSource,
} from '@/workspace/agentRouting'
import {
  applyComposerMode,
  composerImportMode,
  composerInstructionMode,
  composerModeName,
  composerModeOf,
  composerRunPayload,
  composerSubmitWireMode,
  confirmComposerDispatch,
  defaultComposerMode, hydratedComposerMode,
  directDispatchMode,
  hydrateAgentMode,
  isDispatchReleasable,
  isMinimalSkillId,
  resolveComposerDispatch,
  resolveReplayDispatch,
  type AgentFormMode,
  type ComposerDispatchPlan,
  type ComposerModeUndo,
} from '@/workspace/composerMode'
import { ArchiveUploadModal } from '@/components/workspace/ArchiveUploadModal'
import { DeleteSessionModal } from '@/components/workspace/DeleteSessionModal'
import { AgentLockModal } from '@/components/workspace/AgentLockModal'
import { ImageLightbox, type LightboxItem } from '@/components/workspace/ImageLightbox'
import { ToolApprovalDialog, ToolApprovalOutcome, toolApprovalGrantState, type ToolApprovalGrantState } from '@/components/workspace/ToolApprovalDialog'
import { PlanReviewModal } from '@/components/workspace/PlanReviewModal'
import { SessionPlanCard } from '@/components/workspace/SessionPlanCard'
import { SessionTodoCard } from '@/components/workspace/SessionTodoCard'
import { WorkspaceEditModal, type WorkspaceEditPatch } from '@/components/workspace/WorkspaceEditModal'
import { WorkspaceStageHeader } from '@/components/workspace/WorkspaceStageHeader'
import { WorkspaceThread } from '@/components/workspace/WorkspaceThread'
import { WorkspaceWelcome } from '@/components/workspace/WorkspaceWelcome'
import {
  WorkspaceContextMenus,
  type SessionMenuState,
  type WorkspaceMenuState,
} from '@/components/workspace/WorkspaceContextMenus'
import {
  WorkspaceComposer,
  type ComposerEnvironment,
  type WorkspaceComposerHandle,
} from '@/components/WorkspaceComposer'
import { WorkspaceRail, type WorkspaceRailHandle } from '@/components/WorkspaceRail'
import { WorkspaceLayout } from '@/layouts'
import type {
  AgentRunSnapshot,
  HarnessInvokeArguments,
  HarnessSkillDescriptor,
  PromptIntent,
  PromptOrganizeUsage, SessionPlanSetInput, ToolApprovalDecision, ToolApprovalRequest,
  WorkspaceEnvInfo,
} from '@desktop/shared/ipc'
import { comfyViewUrl } from '@/workspace/data/comfyClient'
import { comfyEndpointValue } from '@/workspace/data/config'
import { runSkillInvocation } from '@core/workspace/data/harnessRun'
import { thumbnailUrl, workspaceFileUrl } from '@/workspace/data/media'
import type { WorkspaceSessionStore } from '@/workspace/data/sessionStore'
import {
  draftGenerationRequest,
  parsePromptDraftCommand,
  PromptDraftStore,
  type PendingPromptDraft,
} from '@/workspace/promptDraft'
import {
  clearAllUsage,
  clearSessionUsage,
  recordAiUsage,
  sessionContextUsage,
} from '@/workspace/contextUsage'
import { resolveSyncConflictNotice } from '@/workspace/syncNotice'
import { useModels } from '@/services/models'
import type {
  ComfyInvocationMode,
  GenerationRequest,
  StageState,
  WorkspaceAgentMessageDoc,
  WorkspaceFileSource,
  WorkspaceGenerationMessage,
  WorkspaceGenerationMessageDoc,
  WorkspaceImage,
  WorkspaceImageDoc,
  WorkspaceMessage,
  WorkspaceMessageDoc,
  SkillId,
  SessionProjection,
  WorkspacePlanMessageDoc,
  WorkspaceRecord,
  WorkspaceReference,
  WorkspaceRequestDoc,
  WorkspaceSession,
  WorkspaceSessionDoc,
  WorkspaceSyncState,
  WorkspaceUserMessageDoc,
} from '@/workspace/types'
import {
  copyPlainText,
  createImageThumbnail,
  createUlid,
  formatDate,
  imageAltText,
  imageLabelText,
} from '@/workspace/utils'
export interface WorkspaceViewHandle {
  newSession(): void
  stopForQuit(): Promise<void>
}

interface WorkspaceViewProps {
  /** 1069：未登录时不打开会话存储，store 为 null，工作台以未登录态展示 */
  store: WorkspaceSessionStore | null
  userId: string
  memberActive: boolean
  visible?: boolean
  onOpenSettings: (
    section?: 'profile' | 'general' | 'appearance' | 'skills' | 'connection' | 'model',
  ) => void
  onLogout: () => void
  onTitle: (title: string) => void
  onStats: (payload: { sessions: number; archived: number; bytes: number }) => void
  onMembershipRequired: () => void
  /** 1069：发起生成/同步/建工作区时未登录的提醒回调 */
  onLoginRequired: () => void
  /** 1069：左侧底部账号卡「登录」入口，直接打开登录页 */
  onSignIn: () => void
}

interface WorkspaceRun {
  sessionId: string
  harnessRunId: string | null
  workspaceId: string
  generationId: string
  controller: AbortController
  promptId: string | null
  labelKey: string
  /** 已结算：消息状态与登记表都已收敛，晚到的传输结果不再回写 */
  settled: boolean
}

async function toHarnessReference(source: WorkspaceFileSource) {
  const bytes = new Uint8Array(await source.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk))
  }
  return { name: source.name, mimeType: source.type, dataBase64: btoa(binary) }
}

interface UploadSource {
  src: string
  name?: string
}

function referencesOfMessage(message: WorkspaceMessage): WorkspaceReference[] {
  if (message.kind !== 'user') return []
  if (message.references?.length) return message.references
  return message.reference ? [message.reference] : []
}

function referenceDocsOfMessage(doc: WorkspaceUserMessageDoc): NonNullable<WorkspaceUserMessageDoc['references']> {
  if (doc.references?.length) return doc.references
  return doc.reference ? [doc.reference] : []
}

interface ViewHandlers {
  loadSessions: () => Promise<void>
  bindStageScroller: () => void
  updateScrollCue: () => void
  onDocumentPointerDown: (event: PointerEvent) => void
  onWindowResize: () => void
  onKeydown: (event: KeyboardEvent) => void
  onOnline: () => void
}

const SESSION_MENU_WIDTH = 168
const WORKSPACE_MENU_WIDTH = 176
const SCROLL_CUE_DISTANCE = 140

function useLive<T>(initial: T): [T, (next: T) => void, RefObject<T>] {
  const [value, setValue] = useState<T>(initial)
  const ref = useRef<T>(initial)
  const update = useCallback((next: T) => {
    ref.current = next
    setValue(next)
  }, [])
  return [value, update, ref]
}

export const WorkspaceView = forwardRef<WorkspaceViewHandle, WorkspaceViewProps>(
  function WorkspaceView(
    {
      store,
      userId,
      memberActive,
      visible = true,
      onOpenSettings,
      onLogout,
      onTitle,
      onStats,
      onMembershipRequired,
      onLoginRequired,
      onSignIn,
    },
    ref,
  ) {
    const { t } = useI18n()
    const auth = useStore(authStore)
    useSkillSettings()
    useCustomSkills()
    const models = useModels()
    const { avatarUrl: accountAvatar } = useAccountAvatar()

    const storeRef = useRef(store)
    storeRef.current = store
    const userIdRef = useRef(userId)
    userIdRef.current = userId
    const memberActiveRef = useRef(memberActive)
    memberActiveRef.current = memberActive

    const [messages, setMessages, messagesRef] = useLive<WorkspaceMessage[]>([])
    const [threadDate, setThreadDate] = useLive(formatDate())
    const [workspaces, setWorkspaces, workspacesRef] = useLive<WorkspaceRecord[]>([])
    const [activeWorkspaceId, setActiveWorkspaceId, activeWorkspaceIdRef] = useLive<string | null>(null)
    // 1074：活跃工作区环境（git 分支/目录名）；仅经宿主只读 IPC 获取
    const [workspaceEnv, setWorkspaceEnv] = useState<WorkspaceEnvInfo | null>(null)
    const [sessions, setSessions, sessionsRef] = useLive<WorkspaceSession[]>([])
    const [activeSessionId, setActiveSessionId, activeSessionIdRef] = useLive<string | null>(null)
    // 1093 I-05：规划投影只读缓存；卡片内容来自事件日志重折（不进 messages，不落消息表）
    const [projection, setProjection, projectionRef] = useLive<SessionProjection | null>(null)
    const projectionRequestRef = useRef(0)
    const [planBusy, setPlanBusy] = useState(false)
    const planBusyRef = useRef(false)
    planBusyRef.current = planBusy
    const [planReviewOpen, setPlanReviewOpen] = useState(false)

    // 默认工作区（系统自动创建）在用户已有目录工作区且自身无会话时从侧栏隐藏；
    // 数据仍保留在库中，云端/历史会话恢复后会自动重新出现。
    const railWorkspaces = useMemo(() => {
      const visibleIds = new Set(
        visibleWorkspaceRecords(
          workspaces,
          sessions.map((session) => session.workspaceId),
        ).map((item) => item.id),
      )
      return workspaces.filter((item) => item.archived || visibleIds.has(item.id))
    }, [sessions, workspaces])
    const [view, setView, viewRef] = useLive<'thread' | 'welcome'>('welcome')
    const [stageTitleText, setStageTitleText] = useLive<string | null>(null)
    const [stageState, setStageState] = useLive<StageState | null>(null)
    const [prompt, setPrompt, promptRef] = useLive('')
    const [mode, setMode, modeRef] = useLive<SkillId>('t2i')
    const [invocation] = useState<ComfyInvocationMode>('local')
    const [deleteTarget, setDeleteTarget, deleteTargetRef] = useLive<WorkspaceSession | null>(null)
    const [deleting, setDeleting, deletingRef] = useLive(false)
    // 1088：智能体在输入框内选中并发起，运行过程与结果以卡片形式留在会话流里
    const [activeAgentId, setActiveAgentId, activeAgentIdRef] = useLive<string | null>(null)
    /**
     * 1094 Q-05=A → 会话态轮（帧 17 已拍）：输入形态没有独立控件，取值走**生效默认值**——
     * 会话记忆 > 工作区层 `ws.<id>.defaultMode` > 内置层 `create` > 注册表首项（`resolveEffectiveMode`）。
     * 它仍是提交载荷与持久化字段（帧 8/11），且只有「+」里的会话态项与资料导入动作能改写它。
     */
    const [composerMode, setComposerMode, composerModeRef] = useLive<AgentFormMode>(defaultComposerMode(activeWorkspaceIdRef.current))
    /** 1096 第 3 轮 N3-01：会话态轴是否被用户真动过（三条用户动作都经 `rememberMode` 落账）；水合补算据此让位 */
    const modeTouchedRef = useRef(false)
    /**
     * 1096 第 3 轮 N3-01（P2）：`activeWorkspaceId` 自身也是异步恢复的（同文件上面那枚 `useLive<string | null>(null)`），
     * 首帧只能拿到内置层默认值 ⇒ 设了工作区默认的用户每次重启/刷新看到的第一个输入框仍是内置态，要点一次「新会话」才纠正。
     * 水合到位后按**同一条四层链**补算一次，且只补「本会话无记忆 + 用户没手选」那一档：手选过（`modeTouchedRef`）或会话行
     * 已记账（`resolveEffectiveMode` 的 `session` 层）都原样保留；取数口径仍只在链里，本文件不点名任何形态字面量。
     */
    useEffect(() => {
      const next = hydratedComposerMode(activeWorkspaceId, activeSessionIdRef.current, composerModeRef.current, modeTouchedRef.current)
      if (next) setComposerMode(next)
    }, [activeWorkspaceId])
    /** 帧 19 ② / C-20 ③：切态后的可撤销提示（TTL 自收，撤销 = 回原形态与原载荷字段） */
    const [modeUndo, setModeUndo] = useState<ComposerModeUndo | null>(null)
    const modeUndoTimerRef = useRef<number | null>(null)
    /** 1094 Q-08：座位来源（auto = 关键词分派 / manual = 用户手选）；锁定态徽章读它 */
    const [seatSource, setSeatSource, seatSourceRef] = useLive<AgentSeatSource>('auto')
    /**
     * 1095 B1：`agents:run` 在途窗口的会话号（请求已发、首条用户消息尚未落，无在途为 null）。这段窗口里输入框
     * 文本还没清空、投影也还没带回锁值，座位必须**先锁**——否则用户改选或再敲一次 Enter，本机就记下从未采纳过的归属。
     */
    const draftSubmitRef = useRef<string | null>(null) // 1096 第 5 轮 V4-01：直调链的同刻重入门闸——裸 ref 同步置位（`useLive` 走 state，同 tick 读不到），判据与释放见 `beginPromptDraft`
    const [agentRunStarting, setAgentRunStarting, agentRunStartingRef] = useLive<string | null>(null)
    /**
     * 1095 B2：本轮框里是否真挂着章节正文（只有「+」→「导入章节文本」写入，发送/回切后清）。
     * 形态记忆可以是 `analyze`（上一次导入过），但框里换成短指令后不该再按 `{chapterText}` 发。
     */
    const [chapterLoaded, setChapterLoaded, chapterLoadedRef] = useLive(false)
    /** 1089 Q-07：极简态是否用 LLM 整理——全局本机偏好，与按会话记忆的模式分开存 */
    const [organizePrompt, setOrganizePrompt] = useLive<boolean>(
      useMemo(readPromptOrganizeEnabled, []),
    )
    const agentCatalog = useAgentCatalog()
    const agentSettings = useAgentSettings()
    const agentRunState = useAgentRunState()
    // FE-15：已绑定会话不原地换智能体——先弹确认面，确认后新建会话再落目标 preset。
    // 锁值只读投影，写门禁仍在宿主；这里不新增任何锁定复检。
    const agentLock = useAgentLockGuard({
      projection: () => projectionRef.current,
      activeSessionId: () => activeSessionIdRef.current,
      createSessionWith: (presetId) => {
        if (newSession()) selectAgent(presetId)
      },
    })
    const [uploadOpen, setUploadOpen] = useLive(false)
    const [uploadSources, setUploadSources] = useLive<UploadSource[]>([])
    const [lightboxIndex, setLightboxIndex, lightboxIndexRef] = useLive<number | null>(null); const approvalPending = useToolApprovalState()
    const [showScrollCue, setShowScrollCue] = useLive(false)
    const [syncing, setSyncing] = useLive(false)
    const [editTarget, setEditTarget, editTargetRef] = useLive<WorkspaceRecord | null>(null)
    const [savingWorkspace, setSavingWorkspace, savingWorkspaceRef] = useLive(false)
    const [sessionMenu, setSessionMenu, sessionMenuRef] = useLive<SessionMenuState>({ open: false, x: 0, y: 0, session: null })
    const [workspaceMenu, setWorkspaceMenu, workspaceMenuRef] = useLive<WorkspaceMenuState>({ open: false, x: 0, y: 0, workspace: null })
    const [railWidth, setRailWidth] = useLive<number>(useMemo(readRailWidth, []))
    const [tick, setTick] = useState(0)

    const bump = useCallback(() => setTick((value) => value + 1), [])

    const runsRef = useRef(new Map<string, WorkspaceRun>())
    const skillsRef = useRef<HarnessSkillDescriptor[]>([])
    const sessionMessagesRef = useRef(new Map<string, WorkspaceMessage[]>())
    /** 1088：agentRunId → 卡片归属会话与消息；运行状态是账号级单槽，卡片按会话落地 */
    const agentClaimsRef = useRef(new Map<string, { sessionId: string; messageId: string }>())
    const requestsRef = useRef(new Map<string, GenerationRequest>())
    // 1080：按会话保存待确认提示词草稿（仅内存，不落库/不同步）
    const draftsRef = useRef(new PromptDraftStore())
    const objectUrlsRef = useRef(new Set<string>())
    const sessionRevisionsRef = useRef(new Map<string, number>())
    const sessionSyncStatesRef = useRef(new Map<string, WorkspaceSyncState>())
    const searchIndexRef = useRef<Record<string, string>>({})
    const saveQueueRef = useRef<Promise<void>>(Promise.resolve())
    const storageWarnedRef = useRef(false)
    const disposedRef = useRef(false)
    const syncEngineRef = useRef<ReturnType<typeof createWorkspaceSync> | null>(null)
    const manualSyncRef = useRef(false) // 1090 I-07b：手动同步的提示走 reportSync 单出口，后台轮次不叠第二条 toast
    const initialSyncTimerRef = useRef<number | null>(null)
    const scrollListenElementRef = useRef<HTMLElement | null>(null)
    const stageBodyRef = useRef<HTMLDivElement | null>(null)
    const railRef = useRef<WorkspaceRailHandle | null>(null)
    const composerRef = useRef<WorkspaceComposerHandle | null>(null)
    const envRequestRef = useRef(0)

    /**
     * 1088/1094：座位落到某个智能体（或压成纯生成）——只切换本会话归属，不弹窗、不立即运行。
     * 归属控件唯一入口在 hero 行座位；composer 内不再有智能体入口（帧 0 归属判据）。
     *
     * 帧 19 ③ / C-20 ①（两轴正交）：座位轴的三个动作（自动命中 / 手选 preset / 改回自动）
     * **都不写会话态轴**——形态与形态来源原样透传，不复位、不清正文位。
     */
    function selectAgent(presetId: string | null) {
      // FE-15：会话已绑定时不原地改归属；弹确认面，由确认动作新建会话后再进来。
      if (agentLock.intercept(presetId)) return
      setActiveAgentId(presetId)
      // Q-08：座位一动即记为手动改选，锁定态据此显「手动改选」徽章
      setSeatSource('manual')
      const sessionId = activeSessionIdRef.current
      const modeSource = sessionId ? readAgentModeSource(sessionId) : 'auto'
      if (!presetId) {
        // 1094：手选「直接生成」与「从未判定」要分得开——这里留 manual + 空 presetId 的行
        if (sessionId) {
          writeAgentContext(sessionId, {
            presetId: '',
            mode: composerModeRef.current,
            source: 'manual',
            modeSource,
          })
        }
        // Q-05：直调只暴露 t2i/edit，归档与自定义技能会话回到文生图
        if (!isMinimalSkillId(modeRef.current)) selectMode('t2i')
        return
      }
      // Q-05=A：形态不再由面板待落值决定，沿用当前值（记忆面已由水合恢复）。
      // 1095 B2：换智能体不复位形态，粘滞的退路在「+」→「会话态」子菜单（帧 19 ③ 同一条正交规则）。
      // 1095 C-20 ①：这里原先还 `setComposerMode(当前值)` 自赋一次——值没变，但它是「座位轴调形态轴写入口」
      // 的唯一残留现场，会让本文件的两轴正交静态锁只能靠白名单放行。删调用，形态只读不写。
      const mode = composerModeRef.current
      if (sessionId) writeAgentContext(sessionId, { presetId, mode, source: 'manual', modeSource })
      requestAnimationFrame(() => composerRef.current?.focusInput())
    }

    /**
     * 1094 帧 1/6/7：座位下拉的三种取值。
     * `AGENT_SEAT_AUTO` = 恢复关键词自动分派（清按会话记忆）；`AGENT_SEAT_GENERATE` = 手选纯生成；
     * 其余即 presetId，走 FE-15 的改选确认链路。
     */
    function pickSeat(value: string) {
      if (value === AGENT_SEAT_AUTO) {
        const sessionId = activeSessionIdRef.current
        // 帧 19 ③：回到自动分派只清「归属」。用户显式改过会话态时 `writeAgentContext` 保留该行
        // （只增的 `modeSource` 例外），没改过才整条清掉——原先无条件 `clearAgentContext` 会把形态一起忘掉，
        // 那是一次跨轴写；1095 B4 登记的「auto + 空 presetId」死分支因此变为可达。
        if (sessionId) {
          writeAgentContext(sessionId, {
            presetId: '',
            mode: composerModeRef.current,
            source: 'auto',
            modeSource: readAgentModeSource(sessionId),
          })
        }
        setActiveAgentId(null)
        setSeatSource('auto')
        requestAnimationFrame(() => composerRef.current?.focusInput())
        return
      }
      if (value === AGENT_SEAT_GENERATE) {
        selectAgent(null)
        return
      }
      selectAgent(value)
    }

    /** 会话态轴的落账：写按会话记忆行，并把来源记成 `manual`（帧 19 ③：只有形态动作写 manual） */
    function rememberMode(mode: AgentFormMode, modeSource: AgentModeSource = 'manual') {
      modeTouchedRef.current = true // 1096 第 3 轮 N3-01：三条用户形态动作都经本函数落账，「用户动过形态」与记账同处置位（欢迎态无会话行也要置位）
      const sessionId = activeSessionIdRef.current; if (!sessionId) return
      writeAgentContext(sessionId, {
        presetId: activeAgentIdRef.current ?? '',
        mode,
        source: seatSourceRef.current,
        modeSource,
      })
    }

    /** C-20 ③：撤销条 TTL 自收；再次切态会重置计时，切会话/清空线程时由 `dismissModeUndo` 收掉 */
    const MODE_UNDO_TTL_MS = 6000

    function dismissModeUndo() {
      if (modeUndoTimerRef.current !== null) window.clearTimeout(modeUndoTimerRef.current)
      modeUndoTimerRef.current = null
      setModeUndo(null)
    }

    function armModeUndo(undo: ComposerModeUndo | null) {
      if (modeUndoTimerRef.current !== null) window.clearTimeout(modeUndoTimerRef.current)
      if (!undo) {
        setModeUndo(null)
        return
      }
      setModeUndo(undo)
      modeUndoTimerRef.current = window.setTimeout(dismissModeUndo, MODE_UNDO_TTL_MS)
    }

    /**
     * 帧 19 ①②③ / C-20：会话态轴的**唯一**写入口——「+」→「会话态」子菜单、资料导入、撤销条都走它。
     * 只在真的变化时落值并记账（`applyComposerMode`），形态与载荷字段一起按表切换，原状态交给 TTL 撤销条。
     * 座位轴不得调它（C-20 ①）。
     */
    function switchComposerMode(next: unknown, opts: { chapterLoaded?: boolean; undo?: boolean } = {}) {
      const plan = applyComposerMode(next, {
        mode: composerModeRef.current,
        chapterLoaded: chapterLoadedRef.current,
      })
      if (!plan.mode) return null
      setComposerMode(plan.mode)
      setChapterLoaded(opts.chapterLoaded ?? plan.chapterLoaded)
      rememberMode(plan.mode)
      if (opts.undo !== false) armModeUndo(plan.undo)
      requestAnimationFrame(() => composerRef.current?.focusInput())
      return plan
    }

    /** C-20 ③：撤销一次 = 回原形态与原载荷字段；两向切档都不碰 `prompt`，故正文原样在场（来源仍记 manual） */
    function undoComposerMode() {
      const undo = modeUndo
      dismissModeUndo()
      if (!undo) return
      setComposerMode(undo.mode)
      setChapterLoaded(undo.chapterLoaded)
      rememberMode(undo.mode)
      requestAnimationFrame(() => composerRef.current?.focusInput())
    }

    useEffect(() => dismissModeUndo, [])

    /**
     * 1094 Q-05=A → 帧 19 ②：「+」→「导入章节文本」仍会写形态，但目标形态由注册表的
     * `importAction` 回答（`composerImportMode('chapter')`），本文件不再点名形态字面量。
     * 1096 第 3 轮 N3-05（P2）：本腿**会替换框里已有草稿**，故不再静默——点击前菜单项说明已写明「替换框里内容」，导入后再播一次结果。
     */
    function importChapter(text: string) {
      const target = composerImportMode('chapter')
      if (!target) return
      setPrompt(text)
      const plan = switchComposerMode(target, { chapterLoaded: true })
      if (!plan) {
        // 已是目标形态：只把「框里挂着资料」这件事补上（同一形态重复导入不该重写记忆行）
        setChapterLoaded(true)
        rememberMode(target)
      }
      requestAnimationFrame(() => composerRef.current?.focusInput())
    }

    /**
     * 1095 B2 的对称回切：帧 19 之后「切形态」这件事并进了「+」→「会话态」子菜单，
     * 本函数只做另一半——**把框里的正文从资料文本位退回指令文本位**。目标形态由表回答
     * （`composerInstructionMode()` = 第一个不吃资料文本位的可选项），不点名 `'create'`。
     * 1095 验收第 2 轮 N1：这里**不得** `setPrompt('')`——单框模型下「清资料」等于销毁用户正文，
     * 撤销条那句「正文仍保留」与 C-20 ②（切走不得清空）都以本行为准：带文过去后，撤销（`undoComposerMode`）即对称回到切前形态与载荷字段位，正文原样在场。
     */
    function clearChapter() {
      const target = composerInstructionMode()
      if (!target) return
      switchComposerMode(target, { chapterLoaded: false })
    }

    /** 1089 Q-07：极简态 LLM 整理开关——全局本机偏好，切会话/账号都不受影响 */
    function toggleOrganizePrompt(enabled: boolean) {
      setOrganizePrompt(enabled)
      writePromptOrganizeEnabled(enabled)
    }

    /** 1088：把在途运行的快照并入所属会话的卡片；快照可能先于卡片登记到达，按运行号补登记 */
    function syncAgentCard(snapshot: AgentRunSnapshot): void {
      const claim = claimOfAgentRun(agentClaimsRef.current, sessionMessagesRef.current, snapshot.agentRunId)
      if (!claim) return
      const list = sessionMessagesRef.current.get(claim.sessionId)
      if (!list) {
        agentClaimsRef.current.delete(snapshot.agentRunId)
        return
      }
      const index = list.findIndex((item) => item.id === claim.messageId)
      const current = index >= 0 ? list[index] : undefined
      if (!current || current.kind !== 'agent') return
      const next = applyAgentSnapshot(current, snapshot)
      if (next === current) return
      list[index] = next
      if (claim.sessionId === activeSessionIdRef.current) commitMessages()
      if (isTerminalAgentRun(snapshot.status)) void queueSave(claim.sessionId)
    }

    /** 1088：从输入框发起智能体运行——用户气泡 + 运行卡片一起进入会话流 */
    async function startAgentFromComposer(
      presetId: string,
      mode: AgentFormMode,
      text: string,
      source: AgentSeatSource = 'manual',
    ): Promise<void> {
      if (!authStore.get().session) {
        onLoginRequired()
        return
      }
      if (!memberActiveRef.current) {
        onMembershipRequired()
        return
      }
      const workspace = activeWorkspace()
      if (!workspace) {
        showToast(t('workspace.toasts.needWorkspace'))
        return
      }
      let descriptor = agentCatalog.find((item) => item.presetId === presetId) ?? null
      if (!descriptor) {
        descriptor = (await loadAgentCatalog().catch(() => [] as typeof agentCatalog)).find(
          (item) => item.presetId === presetId,
        ) ?? null
      }
      if (!descriptor) {
        showToast(t('agents.error.noAgent'))
        return
      }
      if (agentSettings[presetId] === false) {
        showToast(t('agents.error.disabled'))
        return
      }
      const input = text.trim()
      if (!input) return
      const resolved = resolvePromptPresets(input, loadPromptPresets(userIdRef.current))
      const presetInput = resolved.prompt
        ? {
            promptPresetText: resolved.prompt,
            ...(resolved.negativePrompt ? { promptPresetNegative: resolved.negativePrompt } : {}),
            promptPresetIds: resolved.presetIds,
          }
        : {}
      const session = ensureActiveSession({ mode: modeRef.current, prompt: input }, workspace.id)
      // 1096 第 3 轮 N3-03（P2）：守卫窗口起点前移到**首个 await 之前**。旧写法把 `await queueSave(session.id)` 与本句同行，
      // 让出时在途标记还没置位，同一 tick 的第二次 Enter 因此穿过守卫（实测 `msg-user`=2 / `agent-card`=2，两条都进了队列）。
      if (agentRunStartingRef.current === session.id) { showToast(t('composer.toasts.running')); return }
      setAgentRunStarting(session.id); const seatPrev: readonly [string | null, AgentSeatSource] = [activeAgentIdRef.current, seatSourceRef.current]; setActiveAgentId(presetId); setSeatSource(source) // V4-02：锁座的同时把本轮归属写进内存投影（在途窗口的座位读它），运行没起来再由两处 catch 退回
      try { await queueSave(session.id) } catch (cause) { setAgentRunStarting(null); setActiveAgentId(seatPrev[0]); setSeatSource(seatPrev[1]); showToast(describeError(cause)); return }
      // 自本行起座位按锁定渲染（`seatLocked` 读这一枚标记）；V4-02 的内存投影落在这行之前，运行失败由 queueSave 与 `startAgentRun` 两处 catch 退回；1095 B1 的两处清标记一字未退。
      let snapshot: AgentRunSnapshot
      try {
        snapshot = await startAgentRun(descriptor.presetId, {
          // 1095 评审建议 2：表外值不再原样发出（旧写法的右腿等于把未认领的形态丢给宿主去拒）——
          // 提交面的兜底改由注册表的内置层给，本文件仍不点名任何形态字面量。
          mode: composerSubmitWireMode(mode),
          sessionId: session.id,
          // 1089：书写面统一 analyze（历史 extract 别名已在宿主边界归一）
          // 帧 16 注册表：文本装进哪个载荷字段由 `payloadField` 决定，本文件不再按形态名分支
          ...composerRunPayload(mode, input),
          ...presetInput,
        })
      } catch (cause) {
        setAgentRunStarting(null); setActiveAgentId(seatPrev[0]); setSeatSource(seatPrev[1]) // V4-02：运行没成，本轮座位投影一并退回提交前的值，不留假归属
        showToast(describeError(cause))
        return
      }
      // 1095 B1（记账移到运行成功之后）+ Q-08：本轮归属与来源一起落账，锁定态的徽章读这一行。
      // 原先写在 `startAgentRun` 之前：运行失败（含窗口内改选后宿主按锁值拒写）只留一条假账，
      // 下次水合出的徽章与该会话的投影互相矛盾，且 `syncLockedAgent` 只在有锁值时才纠正——不自愈。
      // 窗口收口与下面的落消息同处一个同步任务（React 批量渲染），故先清标志位也不会露出空档。
      setAgentRunStarting(null)
      writeAgentContext(session.id, {
        presetId,
        mode,
        source,
        // 帧 19 ③：提交只是落「这一轮归属了谁」，形态来源沿用既有值（提交不是用户改态）
        modeSource: readAgentModeSource(session.id),
      })
      const thread = sessionMessagesRef.current.get(session.id) ?? messagesRef.current
      const time = timeLabel()
      // I-06：会话锁由 `agent/select` 事件承载（宿主侧），用户消息不再内嵌锁定字段
      thread.push({ kind: 'user', id: createId(), text: input, time })
      thread.push(
        beginAgentMessage(
          {
            id: createId(),
            time,
            presetId: descriptor.presetId,
            agentName: descriptor.name,
            mode,
            input,
            ...(resolved.presetIds.length ? { promptPresetIds: resolved.presetIds } : {}),
          },
          snapshot,
        ),
      )
      agentClaimsRef.current.set(snapshot.agentRunId, {
        sessionId: session.id,
        messageId: thread[thread.length - 1]!.id,
      })
      syncAgentCard(agentRunSnapshotOf(snapshot.agentRunId) ?? snapshot)
      touchSession(session)
      setView('thread')
      setStageTitleText(session.title)
      setPrompt('')
      // 1095 B2：正文已随本轮发出，框里不再有章节内容——下一轮短指令不该再冒充 `{chapterText}`
      setChapterLoaded(false)
      composerRef.current?.clearAfterSend()
      scrollThreadToBottom()
      bump()
      void queueSave(session.id)
      if (snapshot.status === 'queued' && snapshot.queuePosition) {
        showToast(t('agents.queue.enqueued', { position: snapshot.queuePosition }))
      }
    }

    async function cancelAgentRunById(agentRunId: string): Promise<void> {
      try {
        await cancelAgentRun(agentRunId)
        showToast(t('workspace.toasts.aborted'))
      } catch (cause) {
        showToast(describeError(cause))
      }
    }

    // 1088：运行状态是账号级单槽（当前 + 队列），卡片按会话归属逐条回写
    useEffect(() => {
      for (const snapshot of [agentRunState.active, ...agentRunState.queue]) {
        if (snapshot) syncAgentCard(snapshot)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [agentRunState])

    const attentionRef = useRef({ title: '', body: '' })
    attentionRef.current = {
      title: t('settings.general.permissionRequest'),
      body: t('settings.general.permissionRequestDesc'),
    }

    // 1088：原先寄生在运行弹窗 effect 里的生命周期改由桥持有，弹窗删除后运行仍能收敛
    useEffect(() => {
      startAgentRunBridge({
        onNeedsAttention: (snapshot) => {
          const session = sessionMessagesRef.current.get(
            agentClaimsRef.current.get(snapshot.agentRunId)?.sessionId ?? '',
          )
          if (!session) {
            // 卡片不在当前工作台（会话已被移除），不再打扰用户
            return
          }
          void showSystemNotification({
            category: 'permission-request', title: attentionRef.current.title,
            body: attentionRef.current.body,
          }).catch(() => undefined)
        },
        // 1093 I-05：智能体的 plan 工具落在事件日志里，步骤事件到达即重读投影。
        onStep: () => {
          const sessionId = activeSessionIdRef.current
          if (sessionId) void refreshProjection(sessionId)
        },
      })
      return () => stopAgentRunBridge()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // 1093 I-05：切换会话即重读规划投影；没有会话时清空卡片（不伪造空计划）。
    useEffect(() => {
      if (!activeSessionId) {
        setProjection(null)
        setPlanReviewOpen(false)
        return
      }
      void refreshProjection(activeSessionId)
      setPlanReviewOpen(false)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeSessionId])

    // 若当前活动工作区因默认空工作区隐藏规则而不可见（例如刚删掉默认工作区最后一个会话），
    // 自动切到第一个可见工作区并收敛线程状态，避免停在被隐藏工作区的空壳里。
    useEffect(() => {
      if (!activeWorkspaceId) return
      const visible = visibleWorkspaceRecords(
        workspaces,
        sessions.map((session) => session.workspaceId),
      )
      if (visible.some((workspace) => workspace.id === activeWorkspaceId)) return
      const next = visible[0]?.id ?? null
      setActiveWorkspaceId(next)
      writeLastWorkspace(userIdRef.current, next); syncAuthTierMirror() // 1097 第 34 轮 M-2：指针就是档位作用域——写它必须同批重镜像默认层，否则从配了 `full-access` 的工作区自动回落到未配的工作区时，界面说「逐次确认」而宿主位还停在 `allow`（外部链继续免应答）
      const session = activeSessionIdRef.current
        ? sessionsRef.current.find((item) => item.id === activeSessionIdRef.current)
        : undefined
      if (!session || session.workspaceId !== next) {
        setActiveSessionId(null)
        setMessages([])
        setView('welcome')
        setStageTitleText(null)
        setStageState(null)
      }
    }, [activeWorkspaceId, sessions, workspaces, setActiveSessionId, setActiveWorkspaceId, setMessages, setStageState, setStageTitleText, setView])

    useEffect(() => {
      const owner = userId
      const workspaceId = activeWorkspaceId
      const requestId = ++envRequestRef.current
      setWorkspaceEnv(null)
      if (!owner || !workspaceId || !hasDesktopBridge()) return
      let cancelled = false
      readWorkspaceEnv(owner, workspaceId)
        .then((info) => {
          if (cancelled || requestId !== envRequestRef.current) return
          if (owner !== userIdRef.current || workspaceId !== activeWorkspaceIdRef.current) return
          setWorkspaceEnv(info)
        })
        .catch(() => {
          if (!cancelled && requestId === envRequestRef.current) setWorkspaceEnv(null)
        })
      return () => {
        cancelled = true
      }
    }, [userId, activeWorkspaceId])

    function commitMessages() {
      setMessages([...messagesRef.current])
    }

    function commitSessions() {
      setSessions([...sessionsRef.current])
    }

    /**
     * FE-15：投影带回锁值时，界面照锁值显示并同步按会话记忆。
     * 只覆盖「当前会话且目标不同」的情形；本地旧偏好不得压过 `agent/select` 的首值。
     */
    function syncLockedAgent(sessionId: string, next: SessionProjection) {
      const locked = lockedAgentOf(next)
      if (!locked || sessionId !== activeSessionIdRef.current) return
      const already = activeAgentIdRef.current === locked
      const remembered = readAgentContext(sessionId, activeWorkspaceIdRef.current)
      const mode = already
        ? composerModeRef.current
        : remembered?.presetId === locked
          ? remembered.mode
          : defaultComposerMode(activeWorkspaceIdRef.current)
      if (!already) {
        setActiveAgentId(locked)
        setComposerMode(mode)
      }
      // Q-08：投影把归属钉回锁值时，来源也按本机记忆重读（缺字段的老记录读作 manual）
      const source = readAgentSeatSource(sessionId)
      setSeatSource(source)
      // 帧 19 ③：锁值水合只纠「归属」，形态来源原样透传。
      // 1095 评审建议 3：但只有「这枚形态是本会话自己的」才配落账——走 `defaultComposerMode()`
      // 那一档时，库里躺着的是**别的归属**或**已失效**的 mode 原值（`readAgentContext` 把它降级成
      // 生效默认值只发生在内存态），连带写盘等于用工作区默认值冒充用户选过，而 `writeAgentContext`
      // 的去重比的是归一后的值，拦不住这次改写。故：默认值补的那一档只纠界面、不写盘，
      // 归属与形态由下一次真用户动作（提交 / 切档 / 手选座位）记账。
      const ownsMode = already || remembered?.presetId === locked
      if (ownsMode) {
        writeAgentContext(sessionId, { presetId: locked, mode, source, modeSource: readAgentModeSource(sessionId) })
      }
    }

    /** 读路径只有 `session:projection`：切会话、计划写入、智能体步骤后都重折一次。 */
    async function refreshProjection(sessionId: string | null) {
      const requestId = ++projectionRequestRef.current
      if (!sessionId || !userIdRef.current || !hasDesktopBridge()) {
        if (sessionId === activeSessionIdRef.current) setProjection(null)
        return
      }
      try {
        const next = await readSessionProjection(userIdRef.current, sessionId)
        // 切走后晚到的旧响应不能覆盖当前会话的卡片。
        if (requestId === projectionRequestRef.current && sessionId === activeSessionIdRef.current) {
          setProjection(next)
          syncLockedAgent(sessionId, next)
        }
      } catch {
        if (requestId === projectionRequestRef.current && sessionId === activeSessionIdRef.current) {
          setProjection(null)
        }
      }
    }

    async function runPlanAction(action: SessionPlanSetInput['action'], body?: string) {
      const sessionId = activeSessionIdRef.current
      if (!sessionId || !userIdRef.current || planBusyRef.current) return
      setPlanBusy(true)
      try {
        const next = await writeSessionPlan(userIdRef.current, {
          sessionId,
          action,
          ...(typeof body === 'string' ? { body } : {}),
        })
        if (sessionId === activeSessionIdRef.current) {
          setProjection(next)
          // 写计划也会带回整份投影；锁值同样以投影为准。
          syncLockedAgent(sessionId, next)
        }
        if (action === 'approve' || action === 'keep-planning' || action === 'submit') {
          setPlanReviewOpen(false)
        }
      } catch (error) {
        showToast(describeError(error))
      } finally {
        setPlanBusy(false)
      }
    }

    const accountName =
      auth.profile?.nickname ||
      auth.session?.user.nickname ||
      auth.profile?.email?.split('@')[0] ||
      auth.session?.user.email?.split('@')[0] ||
      'FORGE'
    const accountEmail = auth.profile?.email || auth.session?.user.email || ''
    const accountRole = currentRole()
    const operator = accountName.toUpperCase()
    const canUploadArchive = accountRole === 'operator'
    const stageTitle = stageTitleText ?? skillTitle(mode)
    const stageCrumb =
      view === 'welcome' ? 'WORKSPACE / NEW SESSION' : `WORKSPACE / ${modeTag(mode)}`
    // 1093 I-05：两张投影卡同源于一次折叠，共用同一 `watermark`；未知态不产出卡片。
    const projectionCards = projection && activeSessionId
      ? sessionProjectionMessages(projection, { sessionId: activeSessionId, time: timeLabel() })
      : []
    const planCard = projectionCards.find(
      (item): item is WorkspacePlanMessageDoc => item.kind === 'plan',
    )
    const projectionWatermark = projection?.watermark ?? 0
    /**
     * 1094 帧 2：座位锁的界面口径 = 本会话已存在用户消息（首条落库即锁，刷新/回看同样只读）。
     * 不用 `lockedAgentOf(projection)` 当锁——它只表达「绑定了智能体」，表达不了
     * 「纯生成会话也要锁座位」。写门禁仍在宿主 `assertSessionLock`，这里只管渲染。
     * 1095 B1：再并上「`agents:run` 在途」这一段窗口——首条用户消息此刻还没进消息流，
     * 只按消息判锁会让窗口内的改选/重敲 Enter 拿到一条从未成功运行过的归属记录。
     * 1095 D-01：在途判据必须排除 null 同值——欢迎态里 `agentRunStarting` 与 `activeSessionId`
     * 同为 `null`，直接 `===` 会让首帧即锁座（输入框停读、投影块不渲染），自动分派在真实界面上从未出现。
     */
    const seatLocked =
      messages.some((item) => item.kind === 'user') ||
      (agentRunStarting !== null && agentRunStarting === activeSessionId)
    // FE-15 确认面：把 preset 换成界面可读名；目录未就绪时回退 presetId。
    const lockPrompt = agentLock.prompt
    const agentNameOf = (presetId: string) =>
      agentCatalog.find((item) => item.presetId === presetId)?.name ?? presetId
    const lockCurrentName = lockPrompt ? agentNameOf(lockPrompt.lockedPresetId) : ''
    const lockTargetName = lockPrompt
      ? lockPrompt.targetPresetId
        ? agentNameOf(lockPrompt.targetPresetId)
        : t('agents.lock.none')
      : ''

    const liveRunCountValue = useMemo(() => countLiveRuns(), [tick])
    const runningIds = useMemo(
      () =>
        [...runsRef.current.values()]
          .filter((run) => runIsLive(run))
          .map((run) => run.sessionId),
      [tick],
    )
    const activeRun = useMemo(
      () => liveRunOf(activeSessionId),
      [tick, activeSessionId],
    )
    const running = Boolean(activeRun)

    const activeGeneration = useMemo(() => {
      for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index]
        if (message?.kind === 'generation' && message.status === 'running') return message
      }
      return null
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messages, tick])
    const runProgress = activeGeneration?.progress ?? 0
    const runStep = activeGeneration?.step ?? 0
    const runSteps = activeGeneration?.steps ?? 0
    const runCount = activeGeneration?.count ?? 0
    const runStage = (activeGeneration?.stageIndex ?? 0) + 1
    const runArchive = activeGeneration?.mode === 'archive'
    const gallery = useMemo<LightboxItem[]>(() => buildGallery(messages), [messages, tick])

    const styleVars = useMemo<CSSProperties>(() => {
      const vars = { '--rail-w': `${railWidth}px` } as CSSProperties
      return visible === false ? { ...vars, display: 'none' } : vars
    }, [railWidth, visible])

    const enabledSignature = enabledSkillEntries()
      .map((entry) => entry.id)
      .join('|')
    const enabledSignatureRef = useRef(enabledSignature)

    const reportedRunsRef = useRef(liveRunCountValue)
    const memberActivePrevRef = useRef(memberActive)

    useEffect(() => {
      onTitle(stageTitle)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stageTitle])

    useEffect(() => {
      if (reportedRunsRef.current === liveRunCountValue) return
      reportedRunsRef.current = liveRunCountValue
      void reportRunningTasks(liveRunCountValue)
    }, [liveRunCountValue])

    useEffect(() => {
      const frame = requestAnimationFrame(() => {
        bindStageScroller()
        updateScrollCue()
      })
      return () => cancelAnimationFrame(frame)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [view])

    useEffect(() => {
      const frame = requestAnimationFrame(updateScrollCue)
      return () => cancelAnimationFrame(frame)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messages.length])

    useEffect(() => {
      const previous = memberActivePrevRef.current
      memberActivePrevRef.current = memberActive
      if (previous === memberActive) return
      if (!hasDesktopBridge() || !storeRef.current?.persistent) return
      if (memberActive) {
        if (!syncEngineRef.current) openSyncEngine()
        return
      }
      closeSyncEngine()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [memberActive])

    useEffect(() => {
      if (enabledSignatureRef.current === enabledSignature) return
      enabledSignatureRef.current = enabledSignature
      const entries = enabledSkillEntries()
      if (!entries.length) return
      if (!entries.some((entry) => entry.id === modeRef.current)) {
        // 1089 第三批（A2）：entries[0] 可能是 archive/custom-*，selectMode 内的夹取负责拉回 t2i
        selectMode(entries[0]!.id)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabledSignature])

    const handlersRef = useRef<ViewHandlers | null>(null)
    handlersRef.current = {
      loadSessions,
      bindStageScroller,
      updateScrollCue,
      onDocumentPointerDown,
      onWindowResize,
      onKeydown,
      onOnline,
    }

    // 1069：登录/登出/账号切换会改变 store（null ↔ 打开），据此重载或重置工作台数据
    const storeSignature = store ? userId : ''
    const storeSignaturePrevRef = useRef<string | null>(null)
    useEffect(() => {
      if (storeSignaturePrevRef.current === storeSignature) return
      storeSignaturePrevRef.current = storeSignature
      resetAuthTierMemory(); void handlersRef.current?.loadSessions() // 1097 第 29 轮 A1：`authSave` 换账号不登出也会让宿主侧 `previousUserId !== nextUserId` 广播 `auth/account-changed`，而渲染层此前只有挂载/登出/过期三处复位、渲染层自身也没有任何自发的整页重载（宿主侧唯一一处在归档导入收尾的 `host/src/main/bindings/ipc/data-ipc.ts:60` 的 `reload()`，而那枚重载之后接住档位内存的正是 `apps/desktop/src/renderer/src/App.tsx:575` 的挂载复位；`authSave` 换账号这条路径上没有重载）⇒ 上一账号留在内存的档位会被 `services/agents.ts` 的运行载荷与这里的 `pruneSessionTiers()` 各自复活；signature 变化即先清内存再重载会话（首挂载一并复位，与 `App.tsx` 挂载 effect 同源同向）
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [storeSignature])

    const pointerListenerRef = useRef((event: PointerEvent) => {
      handlersRef.current?.onDocumentPointerDown(event)
    })
    const keyListenerRef = useRef((event: KeyboardEvent) => {
      handlersRef.current?.onKeydown(event)
    })
    const resizeListenerRef = useRef(() => {
      handlersRef.current?.onWindowResize()
    })
    const onlineListenerRef = useRef(() => {
      handlersRef.current?.onOnline()
    })
    const scrollListenerRef = useRef(() => {
      handlersRef.current?.updateScrollCue()
    })

    useEffect(() => {
      disposedRef.current = false
      document.addEventListener('pointerdown', pointerListenerRef.current, true)
      window.addEventListener('keydown', keyListenerRef.current)
      window.addEventListener('resize', resizeListenerRef.current)
      window.addEventListener('online', onlineListenerRef.current)
      const unsubscribeSession = authService.onSessionChange(() => closeSyncEngine())
      const frame = requestAnimationFrame(() => handlersRef.current?.bindStageScroller())
      return () => {
        disposedRef.current = true
        cancelAnimationFrame(frame)
        scrollListenElementRef.current?.removeEventListener('scroll', scrollListenerRef.current)
        scrollListenElementRef.current = null
        document.removeEventListener('pointerdown', pointerListenerRef.current, true)
        window.removeEventListener('keydown', keyListenerRef.current)
        window.removeEventListener('resize', resizeListenerRef.current)
        window.removeEventListener('online', onlineListenerRef.current)
        unsubscribeSession()
        closeSyncEngine()
        abortAllRuns()
        void reportRunningTasks(0)
        objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url))
        objectUrlsRef.current.clear()
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useImperativeHandle(ref, () => ({ newSession, stopForQuit }))

    function createId() {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID()
      }
      return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    }

    function apiMediaOrigin() {
      const base = getApiConfig().baseURL ?? ''
      return /^https?:\/\//i.test(base) ? new URL(base).origin : ''
    }

    function remoteMediaUrl(url: string) {
      return resolveMediaUrl(url, apiMediaOrigin())
    }

    function workspaceByRemoteId(remoteId: string) {
      return workspacesRef.current.find((item) => item.remoteId === remoteId) ?? null
    }

    function workspaceByLocalId(localId: string) {
      return workspacesRef.current.find((item) => item.id === localId) ?? null
    }

    function uiWorkspaceId(remoteId: string) {
      return workspaceByRemoteId(remoteId)?.id ?? remoteId
    }

    function docWorkspaceId(localId: string) {
      return workspaceByLocalId(localId)?.remoteId ?? localId
    }

    function imageSourceUrl(image: WorkspaceImageDoc) {
      if (image.source.kind === 'comfy') return comfyViewUrl(image.source)
      if (image.source.kind === 'file') return workspaceFileUrl(image.source)
      return remoteMediaUrl(image.source.url)
    }

    function sessionFromDoc(doc: WorkspaceSessionDoc): WorkspaceSession {
      return {
        id: doc.id,
        workspaceId: uiWorkspaceId(doc.workspaceId),
        title: doc.title,
        thumb: doc.cover ? imageSourceUrl(doc.cover) : '',
        imageCount: doc.imageCount,
        group: sessionGroup(doc.updatedAt),
        mode: doc.skill,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      }
    }

    function toLiveRequest(doc: WorkspaceRequestDoc): GenerationRequest {
      return {
        ...doc,
        seed: normalizeSeed(doc.seed),
        ratio: { ...doc.ratio },
        stagePrompts: doc.stagePrompts ? { ...doc.stagePrompts } : undefined,
        stageSampling: doc.stageSampling ? { ...doc.stageSampling } : undefined,
        skillConfig: doc.skillConfig ? { ...doc.skillConfig } : undefined,
        customParams: doc.customParams ? { ...doc.customParams } : undefined,
        invocation: 'local',
        endpoint: comfyEndpointValue(),
      }
    }

    function hydrateMessages(docs: WorkspaceMessageDoc[]): WorkspaceMessage[] {
      return docs.filter(isPersistedMessageDoc).map((doc) => {
        if (doc.kind === 'user') {
          const references: WorkspaceReference[] = []
          for (const reference of referenceDocsOfMessage(doc)) {
            const thumbUrl = reference.thumbUrl ? remoteMediaUrl(reference.thumbUrl) : ''
            const src =
              thumbUrl ||
              (reference.thumbRef ? thumbnailUrl(reference.thumbRef) : reference.thumbDataUrl)
            if (!src) continue
            references.push({
              src,
              alt: reference.alt,
              label: reference.label,
              note: reference.note,
              ...(reference.thumbRef ? { thumbRef: reference.thumbRef } : {}),
              ...(reference.thumbDataUrl ? { thumbDataUrl: reference.thumbDataUrl } : {}),
              ...(reference.thumbUrl ? { thumbUrl: reference.thumbUrl } : {}),
            })
          }
          return {
            kind: 'user',
            id: doc.id,
            text: doc.text,
            time: doc.time,
            references: references.length ? references : undefined,
          }
        }

        // 1088：智能体卡片按引用还原；产物图 URL 在渲染时用当前引擎端点重新解析
        if (doc.kind === 'agent') {
          return {
            kind: 'agent',
            id: doc.id,
            time: doc.time,
            agentRunId: doc.agentRunId,
            presetId: doc.presetId,
            agentName: doc.agentName,
            // 1089：历史 `extract` 快照不改写、不迁移，只在水合内存态归一为 `analyze`
            // 1094 Q-18：认不出的历史值取「生效默认值」（工作区层 > 内置层），不再恒为分析形态
            mode: hydrateAgentMode(doc.mode, activeWorkspaceIdRef.current),
            input: doc.input,
            status: doc.status,
            steps: doc.steps.map((step) => ({ ...step })),
            images: doc.images.map((image) => ({ ...image })),
            ...(doc.gateHint ? { gateHint: doc.gateHint } : {}),
            ...(doc.structured ? { structured: { ...doc.structured } } : {}),
            ...(doc.promptPresetIds?.length ? { promptPresetIds: [...doc.promptPresetIds] } : {}),
            ...(doc.error ? { error: doc.error } : {}),
          }
        }

        if (doc.request) requestsRef.current.set(doc.id, toLiveRequest(doc.request))
        return {
          kind: 'generation',
          id: doc.id,
          batch: doc.batch,
          mode: doc.mode,
          prompt: doc.prompt,
          status: doc.status === 'running' ? 'cancelled' : doc.status,
          time: doc.time,
          duration: doc.duration,
          count: doc.count,
          ratio: doc.ratio,
          ratioCss: doc.ratioCss,
          resolution: doc.resolution,
          seed: doc.seed,
          steps: doc.steps,
          cfg: doc.cfg,
          progress: doc.status === 'done' ? 100 : 0,
          step: 0,
          error: doc.error,
          images: doc.images.map((image) => ({
            id: image.id,
            src: imageSourceUrl(image),
            label: { ...image.label },
            archived: image.archived,
            ratioCss: image.ratioCss,
            source: { ...image.source },
          })),
        }
      })
    }

    function refreshSearchIndex(sessionId: string) {
      const session = sessionsRef.current.find((item) => item.id === sessionId)
      if (!session) {
        delete searchIndexRef.current[sessionId]
        bump()
        return
      }
      const items = sessionMessagesRef.current.get(sessionId) ?? []
      const parts = [session.title]
      for (const message of items) {
        if (message.kind === 'user') parts.push(message.text)
        else if (message.kind === 'agent') parts.push(message.input)
        else parts.push(message.prompt)
      }
      searchIndexRef.current[sessionId] = parts.join(' ')
      bump()
    }

    function trackMessages(sessionId: string, list: WorkspaceMessage[]) {
      sessionMessagesRef.current.set(sessionId, list)
      return list
    }

    /** 1088：仍有在途智能体运行的会话（卡片不能被存档回读覆盖或删掉） */
    function liveAgentSessionIds(): string[] {
      const ids: string[] = []
      for (const snapshot of [agentRunState.active, ...agentRunState.queue]) {
        if (!snapshot || isTerminalAgentRun(snapshot.status)) continue
        const claim = agentClaimsRef.current.get(snapshot.agentRunId)
        if (claim) ids.push(claim.sessionId)
      }
      return ids
    }

    function applySessionDocs(docs: WorkspaceSessionDoc[], initial: boolean) {
      // 运行中的会话以内存消息为准：磁盘上那条生成还是 running，读回来会被归一为已取消
      const live = new Set([
        ...[...runsRef.current.values()].filter((run) => runIsLive(run)).map((run) => run.sessionId),
        ...liveAgentSessionIds(),
      ])
      const previous = new Map(sessionsRef.current.map((item) => [item.id, item]))
      setSessions(docs.map(
        (doc) => (live.has(doc.id) ? previous.get(doc.id) : undefined) ?? sessionFromDoc(doc),
      ))
      for (const doc of docs) {
        const mode = sessionDocApplyMode({ initial, live: live.has(doc.id), loaded: sessionMessagesRef.current.has(doc.id) })
        if (mode === 'skip') continue
        if (mode === 'preserve') { sessionSyncStatesRef.current.set(doc.id, { ...doc.sync }); refreshSearchIndex(doc.id); continue } // 刷新：只同步元数据，不覆盖内存、不改判、不写回
        const reconciled = reconcileInterruptedMessages(doc)
        const sync: WorkspaceSyncState = reconciled.interrupted
          ? { ...doc.sync, state: doc.sync.state === 'local' ? 'local' : 'pending' }
          : { ...doc.sync }
        sessionRevisionsRef.current.set(doc.id, reconciled.revision)
        trackMessages(doc.id, hydrateMessages(reconciled.messages))
        sessionSyncStatesRef.current.set(doc.id, sync)
        refreshSearchIndex(doc.id)

        if (reconciled.interrupted) {
          const nextDoc: WorkspaceSessionDoc = {
            ...doc,
            messages: reconciled.messages,
            revision: reconciled.revision,
            sync,
          }
          const currentStore = storeRef.current
          if (currentStore) void currentStore.put(nextDoc).catch((cause) => warnStorageFailure(cause))
        }
      }
      reapDeadRuns()
      // 1088：本机记忆只保留仍存在的会话（换账号后旧条目自然消失）
      pruneAgentContext(docs.map((doc) => doc.id)); pruneSessionTiers(docs.map((doc) => doc.id)) // 1097 第 23b 轮 P1-1 渲染层腿③：会话面与档位面同源收敛（同一份 `docs` 清单），删掉的会话若正是镜像给宿主那一档则由 `pruneSessionTiers()` 自己重推默认层
      bump()
    }

    function resetWorkspaceState() {
      setWorkspaces([])
      setActiveWorkspaceId(null)
      setWorkspaceEnv(null)
      setSessions([])
      sessionMessagesRef.current.clear()
      agentClaimsRef.current.clear()
      setActiveAgentId(null)
      // 帧 17：本函数上面已把活跃工作区置 null（`useLive` 同步写 ref），所以这里读到的是「无工作区」
      // 那一层 = 内置兜底，正是换账号 / 退出工作区时该落的位；`clearThreadState` 同函数名但工作区仍在，读工作区层。
      setComposerMode(defaultComposerMode(activeWorkspaceIdRef.current))
      setSeatSource('auto')
      dismissModeUndo()
      // 1095 B1/B2：会话与线程都要归零，在途窗口与「框里有章节正文」都不该跟到下一个会话
      setAgentRunStarting(null)
      setChapterLoaded(false)
      // 1089 第三批（A2 自查）：解除智能体归属即落到极简，技能位也要经夹取，
      // 否则「极简 + archive」会在环 3 断开，提交只会得到 draft.chainBlocked
      applySkillSlot(modeRef.current)
      requestsRef.current.clear()
      draftsRef.current.clearAll()
      clearAllUsage()
      sessionRevisionsRef.current.clear()
      sessionSyncStatesRef.current.clear()
      searchIndexRef.current = {}
      setSyncing(false)
      setActiveSessionId(null)
      setMessages([])
      setView('welcome')
      setStageTitleText(null)
      setStageState(null)
      setLightboxIndex(null)
      setPrompt('')
      setDeleteTarget(null)
      setUploadOpen(false)
      storageWarnedRef.current = false
      setThreadDate(formatDate())
      composerRef.current?.clearAfterSend()
      scrollThreadToTop()
      bump()
    }

    async function loadSessions() {
      resetWorkspaceState()
      const targetStore = storeRef.current
      const targetUserId = userIdRef.current
      // 1069：未登录（无存储）时保持未登录空态，不触发任何账号作用域加载
      if (!targetStore || !targetUserId) return
      try {
        const hasBridge = hasDesktopBridge()
        if (hasBridge) {
          await ensureDefaultWorkspace(
            targetUserId,
            t('workspace.defaultWorkspace.name'),
          ).catch(() => null)
        }
        const [workspaceRecords, docs] = await Promise.all([
          hasBridge ? listWorkspaces(targetUserId, true) : Promise.resolve([] as WorkspaceRecord[]),
          targetStore.list(),
          loadSkillSettings(targetUserId),
        ])
        if (disposedRef.current || targetStore !== storeRef.current || targetUserId !== userIdRef.current) return
        const sorted = sortWorkspaceRecords(workspaceRecords)
        setWorkspaces(sorted)
        // 帧 17：默认会话态按工作区存，换账号后旧账号的 `ws.*` 必须靠 prune 收敛（不能靠「ULID 不相撞」搪塞）
        pruneWorkspaceDefaults(workspaceRecords.flatMap((item) => [item.id, item.remoteId])); pruneWorkspaceTierDefaults(workspaceRecords.flatMap((item) => [item.id, item.remoteId])) // 1097 第 33 轮：档位用户层与工作区的绑定与模式轴同一条 prune 口径
        const known = new Set(workspaceRecords.map((item) => item.remoteId))
        const localIdByRemote = new Map(workspaceRecords.map((item) => [item.remoteId, item.id]))
        const visibleRecords = visibleWorkspaceRecords(
          sorted,
          docs.map((doc) => localIdByRemote.get(doc.workspaceId) ?? doc.workspaceId),
        )
        const stored = readLastWorkspace(targetUserId)
        const activeId =
          visibleRecords.find((item) => item.id === stored)?.id ??
          visibleRecords[0]?.id ??
          sorted.find((item) => item.isDefault)?.id ??
          null
        setActiveWorkspaceId(activeId)
        if (activeId) { writeLastWorkspace(targetUserId, activeId); syncAuthTierMirror() } // 1097 第 36 轮 R-1：换账号重载后指针被重设 ⇒ 同批重镜像。载盘不排在这条腿后面：`resetAuthTierMemory` 那条复位腿（调用点在 `:1100`，这里故意不带括器写——`tests/renderer/auth-tier-host-mirror-reset.test.ts:186` 是按整文件串计数 WV 调用点的，注释里出现同名带括号的串会把它算成第二处）同步跑完「清内存 → 按新归属载盘 → 推镜像」才轮到 `loadSessions`，且用户层读侧 `rawWorkspaceTier()` 每次实时读盘（`services/auth-tier-prefs.ts:290-294`）⇒ 这里挂重镜像不会推一个「尚未载盘」的默认值
        applySessionDocs(docs.filter((doc) => known.has(doc.workspaceId)), true)
        const lastId = prefsService.state.restoreLastSession
          ? readLastSession(targetUserId)
          : null
        const last = lastId
          ? sessionsRef.current.find(
              (item) => item.id === lastId && item.workspaceId === activeId,
            )
          : undefined
        if (last && !liveRunOf(activeSessionIdRef.current)) selectSession(last, true)
        if (viewRef.current === 'welcome') applySkillDefaults(modeRef.current)
        void emitStats()
        if (hasBridge && targetStore.persistent && memberActiveRef.current) openSyncEngine()
        if (!targetStore.persistent) showToast(t('workspace.toasts.storageUnavailable'))
      } catch {
        warnStorageFailure()
      }
    }

    function warnStorageFailure(cause?: unknown) {
      if (disposedRef.current) return
      // 1090 I-07c（评审 H2）：原因不得吞掉。once 门只限「提示」次数，日志每次都要留一条，
      // 否则第二次、第三次失败在诊断面上与成功无差别。
      if (cause) console.warn('[workspace-storage]', cause)
      if (storageWarnedRef.current) return
      storageWarnedRef.current = true
      showToast(t('workspace.toasts.storageFailed'))
    }

    function syncCursorKey(id: string) {
      return `spaceforge.workspace.sync.cursor.${id}`
    }

    function readSyncCursor(id: string) {
      try {
        const value = Number(localStorage.getItem(syncCursorKey(id)) ?? 0)
        return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0
      } catch {
        return 0
      }
    }

    function writeSyncCursor(id: string, value: number) {
      try {
        localStorage.setItem(syncCursorKey(id), String(value))
      } catch {
        // 本地存储不可写时，本轮同步仍以内存游标推进
      }
    }

    async function fetchImageBlob(source: WorkspaceImageDoc['source']): Promise<Blob | null> {
      if (source.kind === 'remote') return null
      const url = source.kind === 'comfy' ? comfyViewUrl(source) : workspaceFileUrl(source)
      try {
        const response = await fetch(url)
        return response.ok ? await response.blob() : null
      } catch {
        return null
      }
    }

    async function fetchThumbnailBlob(reference: {
      thumbRef?: string
      thumbDataUrl?: string
      note: string
    }): Promise<Blob | null> {
      const url = reference.thumbRef ? thumbnailUrl(reference.thumbRef) : reference.thumbDataUrl
      if (!url) return null
      try {
        const response = await fetch(url)
        return response.ok ? await response.blob() : null
      } catch {
        return null
      }
    }

    async function refreshAfterSync() {
      await saveQueueRef.current
      const target = storeRef.current
      const targetUserId = userIdRef.current
      if (disposedRef.current || !target?.persistent || !targetUserId || countLiveRuns() > 0) return
      let docs: WorkspaceSessionDoc[]
      let records: WorkspaceRecord[]
      try {
        ;[records, docs] = await Promise.all([listWorkspaces(targetUserId, true), target.list()])
      } catch {
        return
      }
      if (
        disposedRef.current ||
        target !== storeRef.current ||
        targetUserId !== userIdRef.current ||
        countLiveRuns() > 0
      ) return

      const known = new Set(records.map((item) => item.remoteId))
      const sorted = sortWorkspaceRecords(records)
      setWorkspaces(sorted)
      // 帧 17：同步刷新后同样收敛一次工作区层的默认值
      pruneWorkspaceDefaults(records.flatMap((item) => [item.id, item.remoteId])); pruneWorkspaceTierDefaults(records.flatMap((item) => [item.id, item.remoteId])) // 1097 第 33 轮：同上，同步刷新那条腿也收敛
      const localIdByRemote = new Map(records.map((item) => [item.remoteId, item.id]))
      const visibleRecords = visibleWorkspaceRecords(
        sorted,
        docs.map((doc) => localIdByRemote.get(doc.workspaceId) ?? doc.workspaceId),
      )
      const currentWorkspace = visibleRecords.find((item) => item.id === activeWorkspaceIdRef.current)
      if (!currentWorkspace) {
        const next =
          visibleRecords[0] ??
          sorted.find((item) => item.isDefault && !item.archived) ??
          null
        setActiveWorkspaceId(next?.id ?? null)
        writeLastWorkspace(targetUserId, next?.id ?? null); syncAuthTierMirror() // 1097 第 36 轮 R-1：可见集重排后的回落（含落空成 `null`）同样是换作用域——上面那条 prune 只在「删掉当下作用域那枚」时重镜像，指针自己挪走它管不着；落成 `null` 时生效链退回进程内标量，不重推就把上一个区的 `allow` 留在宿主位
      }

      const currentId = activeSessionIdRef.current
      const keepThread = viewRef.current === 'thread'
      applySessionDocs(docs.filter((doc) => known.has(doc.workspaceId)), false)
      if (!currentId) return
      const current = sessionsRef.current.find((item) => item.id === currentId)
      if (!current || current.workspaceId !== activeWorkspaceIdRef.current) {
        setActiveSessionId(null)
        setMessages([])
        setView('welcome')
        setStageTitleText(null)
        setStageState(null)
        writeLastSession(targetUserId, null)
        return
      }
      setActiveSessionId(current.id)
      setMessages(sessionMessagesRef.current.get(current.id) ?? [])
      // 1089 第三批（A2）：远端/会话刷新回来的技能位也要过夹取，越界即回文生图
      applySkillSlot(current.mode)
      setStageTitleText(current.title)
      if (keepThread) setView('thread')
    }

    function closeSyncEngine() {
      if (initialSyncTimerRef.current !== null) {
        window.clearTimeout(initialSyncTimerRef.current)
        initialSyncTimerRef.current = null
      }
      syncEngineRef.current?.dispose()
      syncEngineRef.current = null
    }

    function openSyncEngine() {
      const targetStore = storeRef.current
      const syncUserId = userIdRef.current
      if (!targetStore || !syncUserId) return
      closeSyncEngine()
      const syncController = new AbortController()
      syncEngineRef.current = createWorkspaceSync({
        userId: syncUserId,
        signal: syncController.signal,
        store: {
          listAll: () => targetStore.listAll(),
          put: (doc) => targetStore.put(doc),
          listWorkspaces: () => targetStore.listWorkspaces(),
          putWorkspace: (doc) => targetStore.putWorkspace(doc),
        },
        api: {
          push: (id, body) => workspaceApi.pushSession(id, body, syncController.signal),
          pull: (cursor, limit) => workspaceApi.pullSessionChanges(cursor, limit, syncController.signal),
          uploadMedia: (blob, filename) => workspaceApi.uploadWorkspaceMedia(blob, filename, syncController.signal),
          listWorkspaces: () => workspaceApi.listWorkspaces(syncController.signal),
          pushWorkspace: (id, body) => workspaceApi.pushWorkspace(id, body, syncController.signal),
        },
        fetchImage: fetchImageBlob,
        fetchThumbnail: fetchThumbnailBlob,
        resolveRemoteUrl: remoteMediaUrl,
        copySuffix: () => t('workspace.sync.copySuffix'),
        cursor: {
          read: () => readSyncCursor(syncUserId),
          write: (value) => writeSyncCursor(syncUserId, value),
          reset: () => writeSyncCursor(syncUserId, 0),
        },
        isGenerating: () => countLiveRuns() > 0,
        syncMedia: false,
        onProgress: () => {
          if (!disposedRef.current && targetStore === storeRef.current) setSyncing(true)
        },
        onComplete: (summary) => {
          if (disposedRef.current || targetStore !== storeRef.current) return
          setSyncing(false)
          void refreshAfterSync()
          // 1090 I-07b（AC-30 ③）：后台自动同步同样会「本机覆盖对端」，副本出现在列表里不等于用户知道发生过冲突。
          // 手动 / 后台两条出口的分配集中在 resolveSyncConflictNotice，避免一次冲突叠出两条 toast。
          const conflict = resolveSyncConflictNotice(summary, manualSyncRef.current ? 'manual' : 'auto')
          if (conflict?.exit === 'complete') {
            showToast(t(conflict.key, conflict.params))
          }
          if (summary.error && summary.error.reason !== 'generating') {
            console.warn('[workspace-sync]', summary.error.reason, summary.error.message)
          }
        },
      })
      initialSyncTimerRef.current = window.setTimeout(() => {
        initialSyncTimerRef.current = null
        if (!disposedRef.current && targetStore === storeRef.current) void syncNow(false)
      }, 1000)
    }

    function reportSync(summary: WorkspaceSyncSummary) {
      if (summary.compatibility) showToast(t('workspace.toasts.syncAppUnavailable'))
      const reason = summary.error?.reason
      // 1090 I-07b（AC-30 ③）：「本机覆盖了谁」放在所有早退之前说——手动轮即使后续报错，
      // 已发生的本地优先覆盖也不能静默；后台轮由 onComplete 出口负责（分配见 resolveSyncConflictNotice）。
      const conflictNotice = resolveSyncConflictNotice(summary, manualSyncRef.current ? 'manual' : 'auto')
      if (conflictNotice?.exit === 'report') {
        showToast(t(conflictNotice.key, conflictNotice.params))
      }
      if (reason === 'generating') {
        showToast(t('workspace.toasts.syncGenerating'))
        return
      }
      if (reason === 'workspaceUnknown') {
        showToast(t('workspace.toasts.syncWorkspaceUnknown'))
        return
      }
      if (reason === 'workspaceId') {
        showToast(t('workspace.toasts.syncWorkspaceInvalid'))
        return
      }
      if (reason === 'defaultWorkspace') {
        showToast(t('workspace.toasts.syncDefaultWorkspace'))
        return
      }
      if (reason === 'sessionQuota') {
        showToast(t('workspace.toasts.syncQuotaSession'))
        return
      }
      if (reason === 'mediaQuota') {
        showToast(t('workspace.toasts.syncQuotaMedia'))
        return
      }
      if (reason === 'mediaTooLarge') {
        showToast(t('workspace.toasts.syncMediaTooLarge'))
        return
      }
      if (reason === 'documentTooLarge') {
        showToast(t('workspace.toasts.syncDocTooLarge'))
        return
      }
      if (reason === 'membershipRequired') {
        onMembershipRequired()
        closeSyncEngine()
        return
      }
      if (reason) {
        showToast(t('workspace.toasts.syncFailed'))
        return
      }
      const sessionChanges = summary.pushed + summary.pulled
      const workspaceChanges = summary.workspacesPushed + summary.workspacesPulled
      if (sessionChanges > 0) {
        showToast(t('workspace.toasts.syncDone', { pushed: summary.pushed, pulled: summary.pulled }))
      } else if (workspaceChanges > 0) {
        showToast(t('workspace.toasts.syncMetaDone'))
      }
      // 会话冲突提示已上移到 reportSync 开头（1090 I-07b：早退分支也不能静默覆盖）
      if (summary.workspaceConflicts > 0) {
        showToast(t('workspace.toasts.syncWorkspaceConflict', { count: summary.workspaceConflicts }))
      }
      if (
        sessionChanges === 0 &&
        workspaceChanges === 0 &&
        summary.conflicts === 0 &&
        summary.workspaceConflicts === 0
      ) {
        showToast(t('workspace.toasts.syncNoChange'))
      }
    }

    async function syncNow(manual: boolean) {
      if (!authStore.get().session) {
        if (manual) onLoginRequired()
        return
      }
      if (!memberActiveRef.current) {
        if (manual) onMembershipRequired()
        return
      }
      const engine = syncEngineRef.current
      if (!engine) {
        if (manual) showToast(t('workspace.toasts.syncFailed'))
        return
      }
      if (manual && syncing) {
        showToast(t('workspace.toasts.syncBusy'))
        return
      }
      if (countLiveRuns() > 0) {
        if (manual) showToast(t('workspace.toasts.syncGenerating'))
        return
      }
      await saveQueueRef.current
      if (disposedRef.current || engine !== syncEngineRef.current) return
      manualSyncRef.current = manual // 后台轮次的冲突提示改由 onComplete 出口负责
      try {
        const summary = await engine.sync()
        if (
          !disposedRef.current &&
          (manual || summary.error?.reason === 'membershipRequired')
        ) {
          reportSync(summary)
        }
      } finally {
        manualSyncRef.current = false
        if (engine === syncEngineRef.current) setSyncing(false)
      }
    }

    function onOnline() {
      void syncNow(false)
    }

    function findGeneration(sessionId: string, generationId: string) {
      const list = sessionMessagesRef.current.get(sessionId)
      if (!list) return null
      for (let index = list.length - 1; index >= 0; index -= 1) {
        const message = list[index]
        if (message.kind === 'generation' && message.id === generationId) return message
      }
      return null
    }

    function runIsLive(run: WorkspaceRun | null | undefined): boolean {
      if (!run) return false
      const generation = findGeneration(run.sessionId, run.generationId)
      return isRunLive(run.settled, generation?.status ?? null)
    }

    function liveRunOf(sessionId: string | null): WorkspaceRun | null {
      const run = sessionId ? runsRef.current.get(sessionId) ?? null : null
      return run && runIsLive(run) ? run : null
    }

    function countLiveRuns() {
      let count = 0
      for (const run of runsRef.current.values()) {
        if (runIsLive(run)) count += 1
      }
      return count
    }

    function touchSession(session: WorkspaceSession) {
      session.updatedAt = Date.now()
      session.group = sessionGroup(session.updatedAt)
      const list = sessionsRef.current
      const index = list.indexOf(session)
      if (index > 0) {
        list.splice(index, 1)
        list.unshift(session)
      } else if (index === -1) {
        list.unshift(session)
      }
      commitSessions()
    }

    function ensureActiveSession(
      request: Pick<GenerationRequest, 'mode' | 'prompt'>,
      workspaceId: string,
    ) {
      const current = activeSessionIdRef.current
        ? sessionsRef.current.find((item) => item.id === activeSessionIdRef.current)
        : undefined
      if (current) return current

      const now = Date.now()
      const session: WorkspaceSession = {
        id: createUlid(now),
        workspaceId,
        title: promptSummary(request.prompt, t('workspace.untitled')),
        thumb: '',
        imageCount: 0,
        group: sessionGroup(now),
        mode: request.mode,
        createdAt: now,
        updatedAt: now,
      }
      setSessions([session, ...sessionsRef.current])
      trackMessages(session.id, messagesRef.current)
      setActiveSessionId(session.id)
      setThreadDate(formatDate(new Date(now)))
      writeLastSession(userIdRef.current, session.id)
      return session
    }

    function persistActiveSession() {
      const id = activeSessionIdRef.current
      if (!id) return
      const session = sessionsRef.current.find((item) => item.id === id)
      if (!session) return
      touchSession(session)
      void queueSave(id)
    }

    /**
     * 结算一条运行：先把生成消息收敛为已取消、把条目移出登记表，再中止传输。
     * 停止不能等传输层自己 reject——历史轮询等 IPC 无法被打断。
     */
    function abortRun(run: WorkspaceRun) {
      if (run.settled) return
      run.settled = true
      const generation = findGeneration(run.sessionId, run.generationId)
      if (generation && generation.status === 'running') {
        generation.status = 'cancelled'
        generation.progress = 0
        generation.stage = undefined
        generation.stageIndex = undefined
        generation.error = undefined
        if (activeSessionIdRef.current === run.sessionId) commitMessages()
      }
      if (runsRef.current.get(run.sessionId) === run) runsRef.current.delete(run.sessionId)
      if (activeSessionIdRef.current === run.sessionId) setStageState(null)
      if (run.harnessRunId && desktopBridge()) void desktopBridge()!.harnessRunCancel(run.harnessRunId).catch(() => undefined)
      run.controller.abort()
      bump()
    }

    function abortAllRuns(persist = true) {
      const affected = [...runsRef.current.keys()]
      for (const run of [...runsRef.current.values()]) abortRun(run)
      if (!persist) return
      for (const sessionId of affected) {
        const session = sessionsRef.current.find((item) => item.id === sessionId)
        if (!session) continue
        touchSession(session)
        void queueSave(sessionId)
      }
    }

    function hasLiveRun(sessionId: string) {
      return liveRunOf(sessionId) !== null
    }

    function reapDeadRuns() {
      for (const run of [...runsRef.current.values()]) {
        if (!runIsLive(run)) abortRun(run)
      }
    }

    function queueSave(sessionId: string) {
      saveQueueRef.current = saveQueueRef.current
        .then(async () => {
          const targetStore = storeRef.current
          if (!targetStore) return
          const session = sessionsRef.current.find((item) => item.id === sessionId)
          const sessionMessageList = sessionMessagesRef.current.get(sessionId)
          if (!session || !sessionMessageList) return
          const revision = (sessionRevisionsRef.current.get(sessionId) ?? 0) + 1
          refreshSearchIndex(sessionId)
          const doc = buildSessionDoc(session, sessionMessageList, revision)
          try {
            await targetStore.put(doc)
          } catch (cause) {
            // 1090 I-07c（评审 H2）：**被拒写入不得递增修订号**，也不得把原因吞掉。
            // 1093 I-06：会话锁迁到事件面后，写拒不再是「档位已定格」这一类；
            // 失败沿用存储异常口径（一次失败最多提示一条），日志每次保留。
            warnStorageFailure(cause)
            return
          }
          sessionRevisionsRef.current.set(sessionId, revision)
          if (!disposedRef.current) syncEngineRef.current?.schedule()
        })
        .catch((cause) => warnStorageFailure(cause))
      return saveQueueRef.current
    }

    function queueDelete(sessionId: string) {
      const task = saveQueueRef.current
        .then(async () => {
          const targetStore = storeRef.current
          if (!targetStore) return
          await targetStore.remove(sessionId)
          if (!disposedRef.current) syncEngineRef.current?.schedule()
        })
      saveQueueRef.current = task.catch((cause) => warnStorageFailure(cause))
      return task // 1096 第 5 轮轻②：链上仍吃异常（否则后续 `queueSave` 被整条跳过），但把真实结果交给调用方——旧写法只落 console.warn，界面照报「会话已删除」
    }

    function toImageDoc(image: WorkspaceImage): WorkspaceImageDoc | null {
      if (!image.source) return null
      return {
        id: image.id,
        label: { ...image.label },
        archived: image.archived,
        ratioCss: image.ratioCss,
        source: { ...image.source },
      }
    }

    function toRequestDoc(request: GenerationRequest): WorkspaceRequestDoc {
      return {
        mode: request.mode,
        prompt: request.prompt,
        count: request.count,
        ratio: { ...request.ratio },
        negative: request.negative,
        seed: request.seed,
        steps: request.steps,
        cfg: request.cfg,
        stagePrompts: request.stagePrompts ? { ...request.stagePrompts } : undefined,
        stageSampling: request.stageSampling ? { ...request.stageSampling } : undefined,
        skillConfig: request.skillConfig ? { ...request.skillConfig } : undefined,
        customParams: request.customParams ? { ...request.customParams } : undefined,
      }
    }

    function toMessageDoc(message: WorkspaceMessage): WorkspaceMessageDoc | null {
      if (message.kind === 'user') {
        const doc: WorkspaceUserMessageDoc = {
          kind: 'user',
          id: message.id,
          text: message.text,
          time: message.time,
        }
        const references = referencesOfMessage(message)
        if (references.length === 1) {
          const source = references[0]!
          const reference: NonNullable<WorkspaceUserMessageDoc['reference']> = {
            alt: source.alt,
            label: source.label,
            note: source.note,
          }
          if (source.thumbRef) reference.thumbRef = source.thumbRef
          if (source.thumbDataUrl) reference.thumbDataUrl = source.thumbDataUrl
          if (source.thumbUrl) reference.thumbUrl = source.thumbUrl
          doc.reference = reference
        } else if (references.length > 1) {
          doc.references = references.map((source) => ({
            alt: source.alt,
            label: source.label,
            note: source.note,
            ...(source.thumbRef ? { thumbRef: source.thumbRef } : {}),
            ...(source.thumbDataUrl ? { thumbDataUrl: source.thumbDataUrl } : {}),
            ...(source.thumbUrl ? { thumbUrl: source.thumbUrl } : {}),
          }))
        }
        return doc
      }

      // 1088：智能体卡片存档只写图引用，不写 URL 与端点
      if (message.kind === 'agent') {
        const doc: WorkspaceAgentMessageDoc = {
          kind: 'agent',
          id: message.id,
          time: message.time,
          agentRunId: message.agentRunId,
          presetId: message.presetId,
          agentName: message.agentName,
          mode: message.mode,
          input: message.input,
          status: message.status,
          steps: message.steps.map((step) => ({ ...step })),
          images: message.images.map((image) => ({ ...image })),
          ...(message.gateHint ? { gateHint: message.gateHint } : {}),
          ...(message.structured ? { structured: { ...message.structured } } : {}),
          ...(message.promptPresetIds?.length ? { promptPresetIds: [...message.promptPresetIds] } : {}),
          ...(message.error ? { error: message.error } : {}),
        }
        return doc
      }

      const images = message.images
        .map((image) => toImageDoc(image))
        .filter((image): image is WorkspaceImageDoc => image !== null)
      const request = requestsRef.current.get(message.id)
      const doc: WorkspaceGenerationMessageDoc = {
        kind: 'generation',
        id: message.id,
        batch: message.batch,
        mode: message.mode,
        prompt: message.prompt,
        status: message.status,
        time: message.time,
        duration: message.duration,
        count: message.count,
        ratio: message.ratio,
        ratioCss: message.ratioCss,
        resolution: message.resolution,
        seed: message.seed,
        steps: message.steps,
        cfg: message.cfg,
        error: message.error,
        images,
        request: request ? toRequestDoc(request) : undefined,
      }
      return doc
    }

    function findCover(items: WorkspaceMessage[]): WorkspaceImageDoc | null {
      for (const message of items) {
        if (message.kind !== 'generation') continue
        for (const image of message.images) {
          const doc = toImageDoc(image)
          if (doc) return doc
        }
      }
      return null
    }

    function buildSessionDoc(
      session: WorkspaceSession,
      sessionMessageList: WorkspaceMessage[],
      revision: number,
    ): WorkspaceSessionDoc {
      const workspaceId = docWorkspaceId(session.workspaceId)
      const previous = sessionSyncStatesRef.current.get(session.id)
      const sync: WorkspaceSyncState = previous
        ? { ...previous, state: previous.state === 'local' ? 'local' : 'pending' }
        : { state: 'pending', lastSyncedAt: null, remoteRevision: null }
      sessionSyncStatesRef.current.set(session.id, sync)
      return {
        schemaVersion: 1,
        id: session.id,
        userId: userIdRef.current,
        workspaceId,
        skill: session.mode, // I-07c M1：会话级 `mode` 缓存已删（零读者、不入列），档位权威只在首条用户消息内嵌值
        title: session.title,
        cover: findCover(sessionMessageList),
        imageCount: session.imageCount,
        messages: sessionMessageList
          .map((message) => toMessageDoc(message))
          .filter((doc): doc is WorkspaceMessageDoc => doc !== null),
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        revision,
        deletedAt: null,
        sync,
      }
    }

    function timeLabel() {
      const now = new Date()
      return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    }

    function normalizeSeed(seed: string): string {
      return /^\d*$/.test(seed.trim()) ? seed.trim() : ''
    }

    function createBatchId() {
      return `SF-${Date.now().toString(36).toUpperCase()}`
    }

    function modeTag(id: SkillId) {
      if (id === 't2i') return 'T2I'
      if (id === 'edit') return 'REFERENCE EDIT'
      if (id === 'archive') return 'CHARACTER SHEET'
      const custom = customSkillsStore.get().find((item) => item.skillId === id)
      return custom ? custom.name.toUpperCase().slice(0, 18) : 'CUSTOM'
    }

    function describeError(error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return t('workspace.errors.cancelled')
      }
      if (error instanceof TypeError) return t('workspace.errors.connect')
      return error instanceof Error && error.message ? error.message : t('workspace.errors.generic')
    }

    async function createReference(
      file: WorkspaceFileSource,
      label = 'REFERENCE',
    ): Promise<WorkspaceReference> {
      const src = file instanceof Blob ? URL.createObjectURL(file) : ''
      if (src) objectUrlsRef.current.add(src)
      const thumbDataUrl = file instanceof Blob ? await createImageThumbnail(file) : ''
      let thumbRef: string | undefined
      let inline = thumbDataUrl || undefined
      if (thumbDataUrl && hasDesktopBridge()) {
        try {
          thumbRef = (await putThumbnail(thumbDataUrl)).ref
          inline = undefined
        } catch {
          showToast(t('workspace.reference.storeFailed'))
        }
      }
      return {
        src,
        alt: t('workspace.reference.alt'),
        label,
        note: file.name,
        thumbRef,
        thumbDataUrl: inline,
      }
    }

    async function createReferences(files: WorkspaceFileSource[]): Promise<WorkspaceReference[]> {
      return Promise.all(
        files.map((file, index) =>
          createReference(file, files.length > 1 ? `REFERENCE ${index + 1}` : 'REFERENCE'),
        ),
      )
    }

    function stageScroller(): HTMLElement | null {
      const body = stageBodyRef.current
      if (!body) return null
      const scroller = body.closest('.stage-scroll')
      return scroller instanceof HTMLElement ? scroller : body
    }

    function updateScrollCue() {
      const element = stageScroller()
      const distance = element
        ? element.scrollHeight - element.scrollTop - element.clientHeight
        : 0
      setShowScrollCue(viewRef.current === 'thread' && distance > SCROLL_CUE_DISTANCE)
    }

    function bindStageScroller() {
      const element = stageScroller()
      if (element === scrollListenElementRef.current) {
        updateScrollCue()
        return
      }
      scrollListenElementRef.current?.removeEventListener('scroll', scrollListenerRef.current)
      scrollListenElementRef.current = element
      scrollListenElementRef.current?.addEventListener('scroll', scrollListenerRef.current, {
        passive: true,
      })
      updateScrollCue()
    }

    function scrollThreadToBottom() {
      requestAnimationFrame(() => {
        const element = stageScroller()
        if (element) element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' })
      })
    }

    function scrollThreadToTop() {
      requestAnimationFrame(() => {
        const element = stageScroller()
        if (element) element.scrollTo({ top: 0 })
      })
    }

    async function emitStats() {
      const archived = [...sessionMessagesRef.current.values()].reduce(
        (sum, items) =>
          sum +
          items.reduce(
            (count, message) =>
              count +
              (message.kind === 'generation'
                ? message.images.filter((image) => image.archived).length
                : 0),
            0,
          ),
        0,
      )
      let bytes = 0
      try {
        const estimate = await navigator.storage?.estimate?.()
        bytes = estimate?.usage ?? 0
      } catch {
        bytes = 0
      }
      onStats({ sessions: sessionsRef.current.length, archived, bytes })
    }

    function onSessionSync() {
      closeSessionMenu()
      void syncNow(true)
    }

    function onSessionUploadArchive() {
      const session = sessionMenuRef.current.session
      closeSessionMenu()
      if (!session || session.mode !== 'archive' || !canUploadArchive) return
      const items = sessionMessagesRef.current.get(session.id) ?? []
      for (let index = items.length - 1; index >= 0; index -= 1) {
        const message = items[index]
        if (message?.kind === 'generation' && message.mode === 'archive' && message.images.length) {
          openUpload(message)
          return
        }
      }
      openUpload(null)
    }

    function openUpload(message: WorkspaceGenerationMessage | null) {
      setUploadSources(
        message
          ? message.images.map((image, index) => ({
              src: image.src,
              name: `${message.batch}-${String(index + 1).padStart(2, '0')}.png`,
            }))
          : [],
      )
      setUploadOpen(true)
      closeSessionMenu()
    }

    function requestDeleteSession(session: WorkspaceSession) {
      if (hasLiveRun(session.id) || liveAgentSessionIds().includes(session.id)) { // 轻②：排队中的智能体运行同样在入口给原因，不让确认框白弹一次
        showToast(t('workspace.toasts.deleteRunningBlocked'))
        return
      }
      setDeleteTarget(session)
    }

    function closeDeleteDialog() {
      if (deletingRef.current) return
      setDeleteTarget(null)
    }

    function removeSessionLocally(session: WorkspaceSession) {
      const list = sessionsRef.current
      const index = list.findIndex((item) => item.id === session.id)
      if (index >= 0) list.splice(index, 1)
      setSessions([...list])
      delete searchIndexRef.current[session.id]

      for (const message of sessionMessagesRef.current.get(session.id) ?? []) {
        if (message.kind === 'generation') {
          requestsRef.current.delete(message.id)
        } else {
          for (const reference of referencesOfMessage(message)) {
            if (!reference.src || !objectUrlsRef.current.has(reference.src)) continue
            URL.revokeObjectURL(reference.src)
            objectUrlsRef.current.delete(reference.src)
          }
        }
      }
      sessionMessagesRef.current.delete(session.id)
      sessionRevisionsRef.current.delete(session.id)
      sessionSyncStatesRef.current.delete(session.id)
      draftsRef.current.remove(session.id)
      clearSessionUsage(session.id)
      // 1088：会话没了，输入框的智能体记忆与卡片归属一起清掉
      clearAgentContext(session.id)
      for (const [agentRunId, claim] of [...agentClaimsRef.current]) {
        if (claim.sessionId === session.id) agentClaimsRef.current.delete(agentRunId)
      }

      if (activeSessionIdRef.current === session.id) {
        setActiveSessionId(null)
        setMessages([])
        setView('welcome')
        setStageTitleText(null)
        setStageState(null)
        setThreadDate(formatDate())
        setPrompt('')
        writeLastSession(userIdRef.current, null)
        composerRef.current?.clearAfterSend()
        scrollThreadToTop()
      }
      void emitStats()
      bump()
    }

    async function confirmDeleteSession() {
      const session = deleteTargetRef.current
      if (!session || deletingRef.current) return
      if (hasLiveRun(session.id) || liveAgentSessionIds().includes(session.id)) {
        setDeleteTarget(null)
        showToast(t('workspace.toasts.deleteRunningBlocked'))
        return
      }
      setDeleting(true)
      try {
        await queueDelete(session.id) // 抛错即跳出：下面那句「会话已删除」只在真删掉后才说出口
        if (disposedRef.current) return
        removeSessionLocally(session)
        setDeleteTarget(null)
        showToast(t('workspace.toasts.sessionDeleted'))
      } finally {
        setDeleting(false)
      }
    }

    async function copyMessage(text: string) {
      const copied = await copyPlainText(text)
      showToast(copied ? t('workspace.toasts.copied') : t('workspace.toasts.copyFailed'))
    }

    async function checkComfyLink(): Promise<boolean> {
      showToast(t('workspace.toasts.checkingLink'))
      const online = await probeEngine(3000)
      showToast(
        online
          ? t('workspace.toasts.linkOnline', {
              endpoint: comfyEndpointValue().replace(/^https?:\/\//, ''),
            })
          : t('workspace.toasts.linkOffline'),
      )
      return online
    }

    function clearThreadState() {
      setActiveSessionId(null)
      // 锁定载体随会话走：清空线程同时丢掉旧投影，避免确认后新会话沿用上一会话的锁值。
      setProjection(null)
      setMessages([])
      setPrompt('')
      setActiveAgentId(null)
      // 清空线程仍留在本工作区：形态回到**该工作区**配的默认会话态（帧 17 的用户层）
      setComposerMode(defaultComposerMode(activeWorkspaceIdRef.current))
      setSeatSource('auto')
      dismissModeUndo()
      // 1095 B1/B2：与 `resetWorkspaceState` 同口径——在途窗口与章节正文位一起归零
      setAgentRunStarting(null)
      setChapterLoaded(false)
      // 1089 第三批（A2 自查）：清空线程回到欢迎页时形态变极简，技能位同步夹取一次，
      // 让下面 applySkillDefaults 读到的就是落位的技能
      applySkillSlot(modeRef.current)
      setView('welcome')
      setThreadDate(formatDate())
      setStageTitleText(null)
      setStageState(null)
      writeLastSession(userIdRef.current, null)
      scrollThreadToTop()
      composerRef.current?.clearAfterSend()
      requestAnimationFrame(() => applySkillDefaults(modeRef.current))
    }

    function newSession(): boolean {
      if (!activeWorkspace()) {
        showToast(t('workspace.toasts.needWorkspace'))
        return false
      }
      clearThreadState()
      composerRef.current?.focusInput()
      showToast(t('workspace.toasts.newSession'))
      return true
    }

    async function stopForQuit() {
      abortAllRuns()
      await saveQueueRef.current
    }

    function activeWorkspace(): WorkspaceRecord | null {
      return (
        workspacesRef.current.find((item) => item.id === activeWorkspaceIdRef.current) ?? null
      )
    }

    async function refreshWorkspaceBranch() {
      const owner = userIdRef.current
      const workspaceId = activeWorkspaceIdRef.current
      if (!owner || !workspaceId || !hasDesktopBridge()) return
      const requestId = ++envRequestRef.current
      try {
        const info = await readWorkspaceEnv(owner, workspaceId)
        if (disposedRef.current || requestId !== envRequestRef.current) return
        if (owner !== userIdRef.current || workspaceId !== activeWorkspaceIdRef.current) return
        setWorkspaceEnv(info)
      } catch {
        showToast(t('workspace.toasts.branchRefreshFailed'))
      }
    }

    async function openActiveWorkspaceFolder() {
      const owner = userIdRef.current
      const workspaceId = activeWorkspaceIdRef.current
      if (!owner || !workspaceId || !hasDesktopBridge()) return
      try {
        await openWorkspaceFolder(owner, workspaceId)
      } catch {
        showToast(t('workspace.toasts.openFolderFailed'))
      }
    }

    const composerEnvironment = useMemo<ComposerEnvironment | null>(() => {
      const record = workspaces.find((item) => item.id === activeWorkspaceId) ?? null
      if (!record) return null
      // 1096 第 5 轮 V4-03：可见记录名优先——目录名可能是 36 位账号 UUID，只在记录名为空时才回退它；默认工作区的目录名仍先排除
      const directoryName = record.isDefault ? '' : workspaceEnv?.name ?? ''
      return {
        name: record.name || directoryName || null,
        path: workspaceEnv?.path ?? record.path ?? null,
        branch: workspaceEnv?.branch ?? null,
      }
    }, [activeWorkspaceId, workspaceEnv, workspaces])

    // 1081：会话上下文用量按内存 Map 现算（随 bump 重渲染刷新，不做 memo）
    const contextUsage = sessionContextUsage(activeSessionId, models.state.effective.model)

    function selectWorkspace(workspace: WorkspaceRecord) {
      if (workspace.archived) {
        showToast(t('workspace.toasts.workspaceArchivedSelect'))
        return
      }
      setActiveWorkspaceId(workspace.id)
      writeLastWorkspace(userIdRef.current, workspace.id); syncAuthTierMirror() // 1097 第 34 轮 M-2：换工作区 = 换档位作用域，同指针写入处重镜像（与 `:824` 那条同源；模式轴的同一形制是 `clearThreadState` 里 `setComposerMode(defaultComposerMode(activeWorkspaceIdRef.current))`）
      closeSessionMenu()
      closeWorkspaceMenu()
      const current = activeSessionIdRef.current
        ? sessionsRef.current.find((item) => item.id === activeSessionIdRef.current)
        : undefined
      if (!current || current.workspaceId !== workspace.id) clearThreadState()
      showToast(t('workspace.toasts.workspaceSwitched', { name: workspace.name }))
    }

    async function handleAddWorkspace() {
      if (!hasDesktopBridge()) {
        showToast(t('workspace.toasts.storageUnavailable'))
        return
      }
      // 1069：工作区按账号归属，未登录时引导登录而非触发必然失败的 IPC
      if (!authStore.get().session) {
        onLoginRequired()
        return
      }
      try {
        const record = await addWorkspace(userIdRef.current)
        if (disposedRef.current || !record) return
        const existing = workspacesRef.current.find((item) => item.id === record.id)
        if (existing) {
          existing.lastOpenedAt = record.lastOpenedAt
          setActiveWorkspaceId(record.id)
        } else {
          setWorkspaces([...workspacesRef.current, record])
          setActiveWorkspaceId(record.id)
        }
        sortWorkspaces()
        writeLastWorkspace(userIdRef.current, record.id); syncAuthTierMirror() // 1097 第 36 轮 R-1：新建并切入的工作区必然没有 `ws.<id>` 行 ⇒ 默认层当场落回内置档，不重推就还是上一个区的值（回收方向的 fail-open）
        closeSessionMenu()
        closeWorkspaceMenu()
        const current = activeSessionIdRef.current
          ? sessionsRef.current.find((item) => item.id === activeSessionIdRef.current)
          : undefined
        if (!current || current.workspaceId !== record.id) clearThreadState()
        composerRef.current?.focusInput()
        showToast(t('workspace.toasts.workspaceAdded', { name: record.name }))
      } catch (error) {
        showToast(describeError(error))
      }
    }

    function applyWorkspaceUpdate(record: WorkspaceRecord) {
      setWorkspaces(
        workspacesRef.current.map((item) => (item.id === record.id ? record : item)),
      )
    }

    function sortWorkspaces() {
      setWorkspaces(sortWorkspaceRecords(workspacesRef.current))
    }

    function isWorkspaceRunning(workspace: WorkspaceRecord) {
      for (const run of runsRef.current.values()) {
        if (run.workspaceId === workspace.id && runIsLive(run)) return true
      }
      return false
    }

    async function toggleWorkspacePin() {
      const workspace = workspaceMenuRef.current.workspace
      closeWorkspaceMenu()
      if (!workspace) return
      try {
        const updated = await updateWorkspace(userIdRef.current, workspace.id, {
          pinned: !workspace.pinned,
        })
        applyWorkspaceUpdate(updated)
        sortWorkspaces()
        showToast(
          t(updated.pinned ? 'workspace.toasts.workspacePinned' : 'workspace.toasts.workspaceUnpinned', {
            name: updated.name,
          }),
        )
      } catch (error) {
        showToast(describeError(error))
      }
    }

    function openWorkspaceEdit() {
      const workspace = workspaceMenuRef.current.workspace
      closeWorkspaceMenu()
      if (workspace) setEditTarget(workspace)
    }

    function closeWorkspaceEdit() {
      if (savingWorkspaceRef.current) return
      setEditTarget(null)
    }

    async function saveWorkspaceEdit(patch: WorkspaceEditPatch) {
      const workspace = editTargetRef.current
      if (!workspace || savingWorkspaceRef.current) return
      setSavingWorkspace(true)
      try {
        const updated = await updateWorkspace(userIdRef.current, workspace.id, patch)
        applyWorkspaceUpdate(updated)
        setEditTarget(null)
        showToast(t('workspace.toasts.workspaceSaved', { name: updated.name }))
      } catch (error) {
        showToast(describeError(error))
      } finally {
        setSavingWorkspace(false)
      }
    }

    async function reloadWorkspaceRecords(preferredId?: string) {
      const records = sortWorkspaceRecords(await listWorkspaces(userIdRef.current, true))
      if (disposedRef.current) return
      setWorkspaces(records)
      const visibleRecords = visibleWorkspaceRecords(
        records,
        sessionsRef.current.map((session) => session.workspaceId),
      )
      const preferred = preferredId
        ? visibleRecords.find((item) => item.id === preferredId)
        : undefined
      const current = visibleRecords.find((item) => item.id === activeWorkspaceIdRef.current)
      if (preferred) {
        setActiveWorkspaceId(preferred.id)
      } else if (!current) {
        const next =
          visibleRecords[0] ??
          records.find((item) => item.isDefault && !item.archived)
        setActiveWorkspaceId(next?.id ?? null)
      }
      writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current); syncAuthTierMirror() // 1097 第 36 轮 R-1：`reloadWorkspaceRecords` 的指针写点（归档 `:2587` 与恢复 `:2597` 两条腿都走这里）——`activeWorkspaceIdRef` 由 `:324` 的 `useLive` 同步更新，写进去的就是新作用域 ⇒ 与档位作用域同批落；恢复那条还能把区上配过的档抬回去，方向是双向的
      const session = activeSessionIdRef.current
        ? sessionsRef.current.find((item) => item.id === activeSessionIdRef.current)
        : undefined
      if (!session || session.workspaceId !== activeWorkspaceIdRef.current) clearThreadState()
    }

    async function performArchiveWorkspace(workspace: WorkspaceRecord) {
      if (workspace.isDefault) {
        showToast(t('workspace.toasts.defaultWorkspaceLocked'))
        return
      }
      await archiveWorkspace(userIdRef.current, workspace.id)
      setEditTarget(null)
      await reloadWorkspaceRecords()
      showToast(t('workspace.toasts.workspaceArchived', { name: workspace.name }))
    }

    async function restoreWorkspaceFromMenu() {
      const workspace = workspaceMenuRef.current.workspace
      closeWorkspaceMenu()
      if (!workspace) return
      try {
        await restoreWorkspace(userIdRef.current, workspace.id)
        await reloadWorkspaceRecords(workspace.id)
        showToast(t('workspace.toasts.workspaceRestored', { name: workspace.name }))
      } catch (error) {
        showToast(describeError(error))
      }
    }

    async function archiveWorkspaceFromMenu() {
      const workspace = workspaceMenuRef.current.workspace
      closeWorkspaceMenu()
      if (!workspace) return
      if (isWorkspaceRunning(workspace)) {
        showToast(t('workspace.toasts.archiveRunningBlocked'))
        return
      }
      try {
        await performArchiveWorkspace(workspace)
      } catch (error) {
        showToast(describeError(error))
      }
    }

    async function archiveWorkspaceFromEdit() {
      const workspace = editTargetRef.current
      if (!workspace || savingWorkspaceRef.current) return
      if (isWorkspaceRunning(workspace)) {
        showToast(t('workspace.toasts.archiveRunningBlocked'))
        return
      }
      setSavingWorkspace(true)
      try {
        await performArchiveWorkspace(workspace)
      } catch (error) {
        showToast(describeError(error))
      } finally {
        setSavingWorkspace(false)
      }
    }

    function selectSession(session: WorkspaceSession, silent = false) {
      if (session.workspaceId !== activeWorkspaceIdRef.current) {
        setActiveWorkspaceId(session.workspaceId)
        writeLastWorkspace(userIdRef.current, session.workspaceId); syncAuthTierMirror() // 1097 第 36 轮 R-1：`selectSession` 跨工作区点会话（`:2637` 的守卫保证真换区才走到）是用户最常走的指针写点，`:2443` 只挂了「点工作区列表」那条 ⇒ 从会话列表进配过档的区此前不抬、出去此前不收
      }
      setActiveSessionId(session.id)
      setMessages(sessionMessagesRef.current.get(session.id) ?? [])
      setPlanReviewOpen(false)
      // FE-15：先丢掉上一会话的投影再读新的，避免切换瞬间拿旧锁值/旧计划卡做判断。
      setProjection(null)
      // 1093 I-05：同一会话再次点选也要重读，避免卡片停在旧水位。
      void refreshProjection(session.id)
      // 1088：输入框的智能体选择按会话记忆，切回会话时恢复上次的选择
      const workspaceId = activeWorkspaceIdRef.current
      const remembered = readAgentContext(session.id, workspaceId)
      // 1089 第五批（R-08）：记着的 presetId 可能已被停用/删除。B6 只降级坏 mode、保留 presetId，
      // 于是芯片会挂着一个不存在的智能体，确认时永远只剩「链路已变化」而无处兑底。目录已加载（非空）
      // 时夹一次命中判断：未命中即回退默认会话态；目录还没回来时不动，避免首屏误清用户的选择。
      const staleAgent = Boolean(remembered?.presetId)
        && agentCatalog.length > 0
        && !agentCatalog.some((item) => item.presetId === remembered?.presetId)
      if (staleAgent) clearAgentContext(session.id)
      setActiveAgentId(staleAgent ? null : remembered?.presetId ?? null)
      // 1094 会话态可扩展轮（帧 17 Q-18 已拍）：形态取值收进唯一入口 `resolveEffectiveMode`——
      // 会话记忆 > 工作区层 > 内置层 > 注册表首项；坏 preset 清行后自然落到下面的层。
      // 原「无记忆即默认创作」的口径由「内置层 = create」继续承载，不再是函数恒值。
      const resolved = resolveEffectiveMode(session.id, workspaceId)
      const restoredMode = resolved.mode
      setComposerMode(restoredMode)
      // 1095 B2 + 帧 16：正文位跟着形态的 `payloadField` 走（记忆写着资料形态 = 框里挂过正文），不点名形态 id
      setChapterLoaded(composerModeOf(restoredMode)?.payloadField === 'chapterText')
      // Q-18：历史值认不出来时按生效默认值打开，并给一次软提示（不改写已存值、不迁移）
      if (resolved.stale && resolved.staleValue) {
        showToast(t('composer.toasts.unknownMode', {
          value: resolved.staleValue,
          name: composerModeName(restoredMode, t),
        }))
      }
      // 1094 Q-08：来源随会话记忆一起恢复（无记录 = 从未手选 = auto；老行缺字段 = manual）。
      // 必须排在 `clearAgentContext` 之后读——坏 preset 清行后应回到自动座位。
      setSeatSource(readAgentSeatSource(session.id))
      // Q-05 + 1089 第三批（A2）：极简报有历史越界技能的会话回到文生图，夹取只在 applySkillSlot 一处判
      applySkillSlot(session.mode)
      setView('thread')
      setThreadDate(formatDate(new Date(session.createdAt)))
      setStageTitleText(session.title)
      const run = liveRunOf(session.id)
      setStageState(run ? { labelKey: run.labelKey, tone: 'run' } : null)
      writeLastSession(userIdRef.current, session.id)
      scrollThreadToTop()
      bump()
      if (!silent) showToast(t('workspace.toasts.sessionLoaded', { title: session.title }))
    }

    function applySkillDefaults(id: SkillId, previous?: SkillId) {
      const settings = skillSettingsStore.get()
      const setting = settings[id]
      const previousDefaults = previous ? settings[previous] : null
      const nextPrompt = setting?.prompt.trim() ?? ''
      const currentPrompt = promptRef.current.trim()
      const previousPrompt = previousDefaults?.prompt.trim() ?? ''
      if (!currentPrompt || (previousPrompt && currentPrompt === previousPrompt)) {
        setPrompt(nextPrompt)
      }
      const composer = composerRef.current
      if (!composer) return
      const nextNegative = setting?.negativePrompt.trim() ?? ''
      const currentNegative = composer.negativeValue().trim()
      const previousNegative = previousDefaults?.negativePrompt.trim() ?? ''
      if (!currentNegative || (previousNegative && currentNegative === previousNegative)) {
        composer.setNegativeText(nextNegative)
      }
    }

    /**
     * 1089 第三批（A2）：无智能体直调时越界技能位的唯一判定处（Q-05 只开放 `t2i`/`edit`）。
     * 不夹取会让芯片显示「文生图」而提交仍带 `archive`——环 3 断链后既出不了图也选不回来。
     */
    function clampSkillSlot(id: SkillId): SkillId {
      return !activeAgentIdRef.current && !isMinimalSkillId(id) ? 't2i' : id
    }

    /** 技能位的**唯一写入者**：会话复原、远端刷新、技能启停、工具下拉都必须经它。 */
    function applySkillSlot(id: SkillId): SkillId {
      const clamped = clampSkillSlot(id)
      setMode(clamped)
      return clamped
    }

    function selectMode(id: SkillId) {
      const clamped = clampSkillSlot(id)
      if (clamped === modeRef.current) return
      const previous = modeRef.current
      applySkillSlot(clamped)
      setStageTitleText(null)
      setStageState(null)
      composerRef.current?.focusInput()
      requestAnimationFrame(() => applySkillDefaults(clamped, previous))
      showToast(t('workspace.toasts.skillSelected', { title: skillTitle(clamped) }))
    }

    function updateSessionAfterSuccess(session: WorkspaceSession, images: WorkspaceImage[]) {
      const first = images[0]
      if (!session.thumb && first) session.thumb = first.src
      session.imageCount = images.length
    }

    /**
     * 1089 第五批（R-12）：把「这次能不能起 run」的判据收成一个查询函数。
     * 确认卡原先先 `drafts.remove` 再 `startGeneration`，而后者有多个**静默早退**
     * （未登录 / 非会员 / 空提示词 / edit 无参考图 / 无工作台 / 运行中 / 并发上限）——
     * 早退时卡已被吞，用户只能从历史卡重进，重放面还会因 paramsReleased 彻底失去入口。
     * 返回 null 表示可以起；否则返回拦截类别，由 reportRunStartBlock 决定反馈形态。
     */
    function runStartBlocker(request: GenerationRequest): string | null {
      if (!authStore.get().session) return 'login'
      if (!memberActiveRef.current) return 'membership'
      if (!request.prompt.trim()) return 'emptyPrompt'
      const referenceFiles = request.references?.length
        ? request.references
        : request.reference
          ? [request.reference]
          : []
      if (request.mode === 'edit' && referenceFiles.length === 0) return t('workspace.toasts.editNeedsReference')
      if (!activeWorkspace()) return t('workspace.toasts.needWorkspace')
      reapDeadRuns()
      const decision = checkRunStart(Boolean(liveRunOf(activeSessionIdRef.current)), countLiveRuns())
      if (decision === 'session-running') return t('workspace.toasts.running')
      if (decision === 'limit') return t('workspace.toasts.runLimit', { max: MAX_CONCURRENT_RUNS })
      return null
    }

    /** 拦截类别 → 用户可见反馈。提交面的空提示词原本静默（输入框空时不该弹提示），确认面必须说话。 */
    function reportRunStartBlock(block: string, emptyAsSilent = false) {
      if (block === 'login') {
        onLoginRequired()
        return
      }
      if (block === 'membership') {
        onMembershipRequired()
        return
      }
      if (block === 'emptyPrompt') {
        if (!emptyAsSilent) showToast(t('workspace.draft.emptyBlocked'))
        return
      }
      showToast(block)
    }

    async function startGeneration(
      incomingRequest: GenerationRequest,
      addUserMessage: boolean,
      labelKeyOverride?: string,
    ) {
      // 1080：种子只接受非负整数字符串；展示值「自动」等不进入请求与 IPC
      const seed = normalizeSeed(incomingRequest.seed)
      const request = seed === incomingRequest.seed ? incomingRequest : { ...incomingRequest, seed }
      // 1069：登录后置后未登录可达工作台，发起生成前先于会员检查拦截（1089 第五批 R-12 收口为 runStartBlocker）
      const blocker = runStartBlocker(request)
      if (blocker) {
        reportRunStartBlock(blocker, true)
        return
      }
      const workspace = activeWorkspace()
      if (!workspace) return
      // 1089 第五批（R-12）：参考图列表既供守卫判 edit，也供下面的消息落库取用，故在守卫之后再算一次同源值
      const referenceFiles = request.references?.length
        ? request.references
        : request.reference
          ? [request.reference]
          : []

      const session = ensureActiveSession(request, workspace.id)
      const generationId = createId()
      const labelKey =
        labelKeyOverride ??
        (addUserMessage ? 'workspace.stageState.generating' : 'workspace.stageState.regenerating')
      const controller = new AbortController()
      const run: WorkspaceRun = {
        sessionId: session.id,
        workspaceId: workspace.id,
        generationId,
        controller,
        promptId: null,
        harnessRunId: null,
        labelKey,
        settled: false,
      }
      runsRef.current.set(session.id, run)
      bump()
      const isCurrent = () => activeSessionIdRef.current === session.id

      try {
        if (engineStateStore.get().state !== 'online') {
          const online = await checkComfyLink()
          if (disposedRef.current || controller.signal.aborted) return
          if (!online) return
        }

        if (skillsRef.current.length === 0) {
          if (!desktopBridge()) throw new Error('桌面桥接不可用')
          const listed = await desktopBridge()!.harnessSkills()
          if (listed.ok) skillsRef.current = listed.data
        }
        const descriptor = skillsRef.current.find((item) => item.skillId === request.mode)
        const count = request.mode === 'archive' ? 3 : request.count
        const labels = descriptor?.imageLabels?.length
          ? descriptor.imageLabels.map((stage) => ({ kind: 'stage' as const, stage }))
          : Array.from({ length: count }, (_, index) => ({
              kind: 'mode' as const,
              mode: request.mode,
              index,
            }))
        const imageRatios = descriptor?.imageRatios?.length
          ? descriptor.imageRatios
          : Array.from({ length: count }, () => request.ratio.css)
        const meta = {
          count,
          ratio: request.ratio.ratio,
          ratioCss: request.ratio.css,
          resolution: request.ratio.res,
          seed: request.seed || '自动',
          steps: request.steps,
          cfg: request.cfg,
          labels,
          imageRatios,
        }
        const now = timeLabel()
        const references = referenceFiles.length ? await createReferences(referenceFiles) : undefined
        if (disposedRef.current || controller.signal.aborted) return
        const thread = sessionMessagesRef.current.get(session.id) ?? messagesRef.current

        if (addUserMessage) {
          thread.push({
            kind: 'user',
            id: createId(),
            text: request.prompt,
            time: now,
            references: references?.length ? references : undefined,
          })
          if (isCurrent()) {
            setPrompt('')
            composerRef.current?.clearAfterSend()
          }
        }

        const generation: WorkspaceGenerationMessage = {
          kind: 'generation',
          id: generationId,
          batch: createBatchId(),
          mode: request.mode,
          prompt: request.prompt,
          status: 'running',
          time: now,
          count: meta.count,
          ratio: meta.ratio,
          ratioCss: meta.ratioCss,
          resolution: meta.resolution,
          seed: meta.seed,
          steps: Number(meta.steps) || 0,
          cfg: meta.cfg,
          progress: 0,
          step: 0,
          stage: request.mode === 'archive' ? 'main' : 'generate',
          stageIndex: 0,
          images: [],
        }
        thread.push(generation)
        requestsRef.current.set(generationId, request)

        if (isCurrent()) {
          setView('thread')
          setStageTitleText(session.title)
          setStageState({ labelKey, tone: 'run' })
          scrollThreadToBottom()
        }
        // 1090 I-07（R-07）：档位与智能体在会话创建时定格进首条用户消息，此后任何路径不得改写
        touchSession(session)
        void queueSave(session.id)
        bump()

        const startedAt = performance.now()

        try {
          generation.stage = request.mode === 'archive' ? 'main' : 'generate'
          const args: HarnessInvokeArguments = {
            skillId: request.mode,
            prompt: request.prompt,
            ...(request.negative.trim() ? { negativePrompt: request.negative } : {}),
            count: request.count,
            ratio: request.ratio.ratio,
            ...(request.seed ? { seed: request.seed } : {}),
            ...(Number(request.steps) > 0 ? { steps: Number(request.steps) } : {}),
            ...(Number(request.cfg) > 0 ? { cfg: Number(request.cfg) } : {}),
            ...(request.references?.length
              ? { references: await Promise.all(request.references.map(toHarnessReference)) }
              : request.reference
                ? { reference: await toHarnessReference(request.reference) }
                : {}),
            ...(request.customParams ? { params: request.customParams } : {}),
            ...(request.stagePrompts ? { stagePrompts: request.stagePrompts } : {}),
            ...(request.stageSampling ? { stageSampling: request.stageSampling } : {}),
            ...(request.skillConfig ? { skillConfig: request.skillConfig } : {}),
          }
          if (!desktopBridge()) throw new Error('桌面桥接不可用')
          const snapshot = await runSkillInvocation(desktopBridge()!, args, {
            signal: controller.signal,
            onSnapshot: (current) => {
              run.harnessRunId = current.runId
              run.promptId = current.promptId ?? run.promptId
              Object.assign(generation, {
                progress: current.progress,
                step: current.step,
                steps: current.steps,
                stage: current.stage,
                stageIndex: current.stageIndex,
              })
              generation.images = current.images.map((image) => ({
                id: `${generationId}-${image.index}`,
                src: comfyViewUrl(image),
                label: meta.labels[image.index] ?? { kind: 'mode', mode: request.mode, index: image.index },
                archived: false,
                ratioCss: meta.imageRatios[image.index] ?? meta.ratioCss,
                source: {
                  kind: 'comfy' as const,
                  filename: image.filename,
                  subfolder: image.subfolder,
                  type: image.type,
                },
              }))
              bump()
            },
          })
          const result = { promptId: snapshot.promptId ?? generationId, images: snapshot.images }

          if (disposedRef.current || run.settled) return
          const saved = await Promise.all(
            result.images.map((image, index) =>
              saveWorkspaceOutput({
                workspaceId: session.workspaceId,
                sessionId: session.id,
                endpoint: request.endpoint || comfyEndpointValue(),
                image: { filename: image.filename, subfolder: image.subfolder, type: image.type },
                name: `sf-${result.promptId.slice(0, 8)}-${String(index + 1).padStart(2, '0')}`,
              }).catch(() => null),
            ),
          )
          if (disposedRef.current || run.settled) return
          const images: WorkspaceImage[] = result.images.map((image, index) => {
            const file = saved[index]
            return {
              id: `${result.promptId}-${index}`,
              src: file ? workspaceFileUrl(file) : comfyViewUrl(image),
              label: meta.labels[index] ?? { kind: 'mode', mode: request.mode, index },
              archived: false,
              ratioCss: meta.imageRatios[index] ?? meta.ratioCss,
              source: file
                ? { kind: 'file' as const, workspaceId: file.workspaceId, relPath: file.relPath }
                : {
                    kind: 'comfy' as const,
                    filename: image.filename,
                    subfolder: image.subfolder,
                    type: image.type,
                  },
            }
          })
          if (saved.some((item) => item === null)) {
            showToast(t('workspace.toasts.outputSaveFailed'))
          }

          generation.images = images
          generation.count = images.length
          generation.status = 'done'
          generation.progress = 100
          generation.stage = undefined
          generation.stageIndex = undefined
          generation.duration = formatDuration((performance.now() - startedAt) / 1000)
          engineStateStore.set({ ...engineStateStore.get(), state: 'online', phase: 'online' })
          updateSessionAfterSuccess(session, images)
          touchSession(session)
          void queueSave(session.id)
          void emitStats()
          bump()
          if (isCurrent()) {
            setStageState({ labelKey: 'workspace.stageState.done', tone: 'done' })
            scrollThreadToBottom()
            showToast(
              t('workspace.toasts.done', {
                n: images.length,
                duration: generation.duration ?? '',
              }),
            )
          } else {
            showToast(
              t('workspace.toasts.doneBackground', {
                title: session.title,
                count: images.length,
                duration: generation.duration ?? '',
              }),
            )
          }
        } catch (error) {
          if (
            disposedRef.current ||
            run.settled ||
            runsRef.current.get(session.id) !== run
          ) {
            return
          }
          generation.progress = 0
          generation.stage = undefined
          generation.stageIndex = undefined
          if (isCurrent()) setStageState(null)
          if (error instanceof DOMException && error.name === 'AbortError') {
            generation.status = 'cancelled'
            showToast(t('workspace.toasts.aborted'))
          } else {
            const message = describeError(error)
            generation.status = 'error'
            generation.error = message
            if (
              countLiveRuns() <= 1 &&
              (error instanceof TypeError || (error instanceof Error && /HTTP 5\d\d/.test(error.message)))
            ) {
              engineStateStore.set({
                ...engineStateStore.get(),
                state: 'offline',
                phase: 'offline',
              })
            }
            if (isCurrent()) showToast(t('workspace.toasts.failed', { message }))
            else showToast(t('workspace.toasts.failedBackground', { title: session.title, message }))
          }
          touchSession(session)
          void queueSave(session.id)
          bump()
        }
      } catch (error) {
        if (!disposedRef.current && !run.settled) showToast(describeError(error))
      } finally {
        run.settled = true
        if (runsRef.current.get(session.id) === run) runsRef.current.delete(session.id)
        bump()
      }
    }

    /** 1080：确认/直接生成前的同步门禁；返回 false 时已提示且草稿保留 */
    function canStartDraftGeneration(sessionId: string): boolean {
      if (!authStore.get().session) {
        onLoginRequired()
        return false
      }
      if (!memberActiveRef.current) {
        onMembershipRequired()
        return false
      }
      reapDeadRuns()
      const decision = checkRunStart(Boolean(liveRunOf(sessionId)), countLiveRuns())
      if (decision === 'session-running') {
        showToast(t('workspace.toasts.running'))
        return false
      }
      if (decision === 'limit') {
        showToast(t('workspace.toasts.runLimit', { max: MAX_CONCURRENT_RUNS }))
        return false
      }
      if (!activeWorkspace()) {
        showToast(t('workspace.toasts.needWorkspace'))
        return false
      }
      return true
    }

    async function organizeIntoDraft(draft: PendingPromptDraft) {
      const owner = userIdRef.current
      let outcome:
        | {
            prompt: string
            negative?: string
            intent?: PromptIntent
            model: string
            usage?: PromptOrganizeUsage
          }
        | { error: { code: string; message: string } }
      if (!desktopBridge()) {
        outcome = {
          error: { code: 'desktop_error', message: t('workspace.draft.bridgeUnavailable') },
        }
      } else {
        try {
          const result = await organizePromptDraft({
            text: draft.request.prompt,
            mode: draft.request.mode,
            ...(draft.request.negative.trim() ? { negative: draft.request.negative } : {}),
          })
          outcome = result.ok
            ? {
                prompt: result.data.prompt,
                ...(result.data.negative ? { negative: result.data.negative } : {}),
                ...(result.data.intent ? { intent: result.data.intent } : {}),
                model: result.data.model,
                ...(result.data.usage ? { usage: result.data.usage } : {}),
              }
            : { error: result.error }
        } catch (error) {
          outcome = { error: { code: 'desktop_error', message: describeError(error) } }
        }
      }
      if (disposedRef.current || owner !== userIdRef.current) return
      const applied =
        'error' in outcome
          ? draftsRef.current.fail(draft.sessionId, draft.seq, outcome.error)
          : draftsRef.current.succeed(draft.sessionId, draft.seq, outcome)
      if (!applied) return
      // 1081：被采纳的成功响应才累计会话 AI 用量；失败/过期响应不计
      if (!('error' in outcome)) {
        recordAiUsage(draft.sessionId, outcome.model, outcome.usage, draft.source, outcome.prompt)
      }
      bump()
      if (activeSessionIdRef.current === draft.sessionId) scrollThreadToBottom()
    }

    /**
     * 1089 Q-06：未开启 LLM 时也要过确认门——草稿由用户原文与命中的现成预设直接成型。
     * `model: ''` 让确认卡不显示模型行；未调用 LLM，因此不计会话 AI 用量。
     */
    function seedDraftFromSource(draft: PendingPromptDraft) {
      const applied = draftsRef.current.succeed(draft.sessionId, draft.seq, {
        prompt: draft.request.prompt,
        negative: draft.request.negative,
        model: '',
      })
      if (!applied) return
      bump()
      if (activeSessionIdRef.current === draft.sessionId) scrollThreadToBottom()
    }

    async function beginPromptDraft(
      request: GenerationRequest,
      organize: boolean,
      chain: ComposerDispatchPlan,
    ) {
      if (!canStartDraftGeneration(activeSessionIdRef.current ?? '')) return
      const workspace = activeWorkspace()
      if (!workspace) return
      const session = ensureActiveSession(request, workspace.id)
      const isCurrent = () => activeSessionIdRef.current === session.id
      // V4-01（第 5 轮）：门闸盖住「气泡 append 本身」，不只盖 run 启动。同 tick 的第二次 Enter 旧写法必穿——
      // `canStartDraftGeneration` 只看 live run，而 live run 要等下面的 `queueSave` 之后才存在，`createReferences`
      // 又排在 push 之前就先让出。裸 ref 同步置位（`useLive` 走 state，同 tick 读不到），释放推迟一个微任务：
      // 同一 tick 的连打全吃下、真实键距（下一个任务）照常放行，异常与提前返回统一由 finally 收口。
      if (draftSubmitRef.current === session.id) return
      draftSubmitRef.current = session.id
      try {
        const referenceFiles = request.references?.length ? request.references : request.reference ? [request.reference] : []
        const references = referenceFiles.length ? await createReferences(referenceFiles) : undefined
        if (disposedRef.current) return
        const thread = sessionMessagesRef.current.get(session.id) ?? messagesRef.current
        thread.push({ kind: 'user', id: createId(), text: request.prompt, time: timeLabel(), references: references?.length ? references : undefined })
        // 1089 第五批（R-11）：槽位已被整理中/已成型的卡占用时先提示再替换，不静默吞掉成果
        if (draftsRef.current.hasOccupiedSlot(session.id)) showToast(t('workspace.draft.replaced'))
        const draft = draftsRef.current.begin(session.id, request, chain)
        // 1090 I-07（R-07）：落卡不再改写会话档位——首条消息已定格，会话复用期间保持不变
        touchSession(session)
        void queueSave(session.id)
        if (isCurrent()) {
          setView('thread')
          setStageTitleText(session.title)
          setPrompt('')
          composerRef.current?.clearAfterSend()
          scrollThreadToBottom()
        }
        bump()
        // 1089 Q-07：是否先经 LLM 整理由全局开关决定；两种路径都停在同一张确认卡上
        if (organize) void organizeIntoDraft(draft)
        else seedDraftFromSource(draft)
      } finally {
        queueMicrotask(() => { if (draftSubmitRef.current === session.id) draftSubmitRef.current = null })
      }
    }

    /**
     * 1089 第四批（O-P，用户拍板「重生成也过确认卡」）：卡片「重新生成」不再一次点击直调工具，
     * 改为把**原始请求回放**装进同一张确认卡，放行统一走 `settleDraftGeneration`。
     * 与提交面 `beginPromptDraft` 的三处刻意差异：
     * ① 不重拼 1079 预设——请求取自 `requestsRef` 登记表、提示词取自 `message.prompt`，
     *    绕开输入框（预设拼接只发生在 `WorkspaceComposer` 组请求时），故回放不会漂移；
     * ② 不开 LLM 整理——恒走 `seedDraftFromSource`，不新增 AI 用量、不计会话用量（D-16 口径）；
     * ③ 不追加用户气泡、不清空输入框——重放是对既有结果的再执行，不是新一轮用户输入。
     */
    function beginReplayDraft(request: GenerationRequest, chain: ComposerDispatchPlan) {
      if (!canStartDraftGeneration(activeSessionIdRef.current ?? '')) return
      const workspace = activeWorkspace()
      if (!workspace) return
      const session = ensureActiveSession(request, workspace.id)
      // 1089 第五批（R-11）：重放同样会顶掉当前卡，先提示再替换
      if (draftsRef.current.hasOccupiedSlot(session.id)) showToast(t('workspace.draft.replaced'))
      const draft = draftsRef.current.begin(session.id, request, chain)
      // 1089 第五批（R-10）：**不在落卡时写会话技能位**——「确认后才是用户的选择」。
      // 原先这里就 `session.mode = request.mode` + 落盘，用户随后点取消会把会话留在
      // 历史请求的技能位上（`archive`/custom 值）。写入点后移到 startGeneration 的守卫之后，
      // 取消即无残值；芯片与工具下拉仍按 draft.request 呈现，不受影响。
      if (activeSessionIdRef.current === session.id) {
        setView('thread')
        setStageTitleText(session.title)
        scrollThreadToBottom()
      }
      bump()
      seedDraftFromSource(draft)
    }

    function settleDraftGeneration(draft: PendingPromptDraft, kind: 'organized' | 'source') {
      if (!canStartDraftGeneration(draft.sessionId)) return
      // 1089 第二批（O-B）：确认卡放行是链上唯一的 confirmed 事件；harness:invoke 的放行依据
      // 只有这条链复算出的 mayInvoke——断过环（无智能体 / 越界技能 / 未注册技能）的草稿不放行。
      // 第四批（O-P）后，`face` 随草稿一起复算：提交链仍受极简白名单约束，重放链按已注册技能放宽。
      if (!confirmComposerDispatch(draft.chain).mayInvoke) {
        showToast(t('workspace.draft.chainBlocked'))
        return
      }
      // 1089 第五批（R-12）：先问守卫再收卡——被拦时卡留在原位、按钮仍可再点，不再出现「卡没了、图也没起」
      const request = draftGenerationRequest(draft, kind)
      const blocked = runStartBlocker(request)
      if (blocked) {
        reportRunStartBlock(blocked)
        return
      }
      draftsRef.current.remove(draft.sessionId)
      bump()
      void startGeneration(
        request,
        false,
        // 1089 第四批（O-P）：阶段文案跟着入口面走——重放仍显示「重新生成中」，不因改走确认卡而改口
        draft.chain.face === 'replay'
          ? 'workspace.stageState.regenerating'
          : 'workspace.stageState.generating',
      )
    }

    function confirmDraft(draft: PendingPromptDraft) {
      if (draft.status !== 'ready') {
        showToast(
          t(
            draft.status === 'organizing'
              ? 'workspace.draft.organizingBlocked'
              : 'workspace.draft.failedBlocked',
          ),
        )
        return
      }
      settleDraftGeneration(draft, 'organized')
    }

    function directGenerateDraft(draft: PendingPromptDraft) {
      settleDraftGeneration(draft, 'source')
    }

    function retryDraft(draft: PendingPromptDraft) {
      // 1089 第二批（O-B）：重试沿用同一条决策链，不按当前输入框状态重解析
      const next = draftsRef.current.begin(draft.sessionId, draft.request, draft.chain)
      bump()
      // 1089：重试沿用的若是已关掉的 LLM 整理，则直接按原文重新成型，避免卡在失败态
      if (organizePrompt) void organizeIntoDraft(next)
      else seedDraftFromSource(next)
    }

    function cancelDraft(draft: PendingPromptDraft) {
      if (!draftsRef.current.remove(draft.sessionId)) return
      bump()
      showToast(t('workspace.draft.discarded'))
    }

    function handleSubmit(request: GenerationRequest) {
      const draft = draftsRef.current.get(activeSessionIdRef.current)
      const command = parsePromptDraftCommand(request.prompt)
      if (draft && command) {
        setPrompt('')
        composerRef.current?.clearAfterSend()
        if (command === 'cancel') cancelDraft(draft)
        else confirmDraft(draft)
        return
      }
      // 1089 第二批（O-B）：提交即解析唯一决策链「模式 → 智能体 → 技能 → 工具」，快照随草稿走。
      // 此刻尚未确认 ⇒ chain.mayInvoke 必为 false ⇒ 本次提交只能落确认卡，不会触达 harness:invoke；
      // 放行只发生在 settleDraftGeneration 用同一条链复算出的 mayInvoke（智能体归属由 onRunAgent 另走 agents:run）。
      const chain = resolveComposerDispatch({
        // I-06：无智能体即直调链（内部标记由注册表的 `runsAgent: false` 行回答），有智能体才按输入形态派发
        mode: activeAgentIdRef.current ? composerModeRef.current : directDispatchMode(),
        agentId: activeAgentIdRef.current,
        skillId: request.mode,
        confirmed: false,
      })
      void beginPromptDraft(request, organizePrompt, chain)
    }

    function cancelGeneration() {
      const run = liveRunOf(activeSessionIdRef.current)
      if (!run) return
      abortRun(run)
      const session = sessionsRef.current.find((item) => item.id === run.sessionId)
      if (session) {
        touchSession(session)
        void queueSave(session.id)
      }
      showToast(t('workspace.toasts.aborted'))
    }

    function regenerate(message: WorkspaceGenerationMessage) {
      if (liveRunOf(activeSessionIdRef.current)) {
        showToast(t('workspace.toasts.running'))
        return
      }
      const request = requestsRef.current.get(message.id)
      if (!request) {
        showToast(t('workspace.toasts.paramsReleased'))
        return
      }
      if (request.mode === 'edit' && !request.references?.length && !request.reference) {
        showToast(t('workspace.toasts.regenerateNeedsReference'))
        return
      }
      // 1080：message.seed 为展示值（可能为「自动」），重试时沿用登记表中的请求种子
      // 1089 第四批（O-P）：重放改走「解析链 → 落确认卡 → 确认后放行」，与提交面共用
      // settleDraftGeneration 这唯一的 harness:invoke 放行点；链形状仍由 resolveReplayDispatch
      // 决定（环 3 放宽到「技能已注册」，历史 archive / custom-* 仍可重放）。
      // 这里只自检「确认后放不放得行」——此刻尚未确认，mayInvoke 恒为 false，不能拿来拦死卡。
      const chain = resolveReplayDispatch({ skillId: request.mode })
      if (!isDispatchReleasable(chain)) {
        showToast(t('workspace.draft.chainBlocked'))
        return
      }
      beginReplayDraft({ ...request, prompt: message.prompt }, chain)
    }

    function zoomImage(image: WorkspaceImage) {
      const index = buildGallery(messagesRef.current).findIndex((item) => item.src === image.src)
      setLightboxIndex(index >= 0 ? index : 0)
    }

    /** 1088：智能体卡片只存图引用，看图时按引用解析出的 src 定位 */
    function zoomAgentImage(src: string) {
      const index = buildGallery(messagesRef.current).findIndex((item) => item.src === src)
      setLightboxIndex(index >= 0 ? index : 0)
    }

    async function saveImages(base: string, urls: string[]) {
      if (!urls.length) return
      try {
        const result = await saveImageUrls(base, urls)
        if (result.canceled) showToast(t('toasts.downloadCanceled'))
        else if (result.saved) showToast(t('toasts.downloadSaved'))
      } catch {
        showToast(t('toasts.downloadFailed'))
      }
    }

    function handleDownload(image: WorkspaceImage) {
      const caption = sanitizeFileName(imageLabelText(image.label))
      void saveImages(`spaceforge-${caption}`, [image.src])
    }

    function toggleArchive(image: WorkspaceImage) {
      const nextArchived = !image.archived
      for (const message of messagesRef.current) {
        if (message.kind !== 'generation') continue
        const index = message.images.indexOf(image)
        if (index === -1) continue
        message.images = message.images.map((item, position) =>
          position === index ? { ...item, archived: nextArchived } : item,
        )
        break
      }
      commitMessages()
      persistActiveSession()
      void emitStats()
      showToast(
        nextArchived ? t('workspace.toasts.archived') : t('workspace.toasts.unarchived'),
      )
    }

    function copyPrompt(message: WorkspaceGenerationMessage) {
      void copyMessage(message.prompt)
    }

    function downloadAll(message: WorkspaceGenerationMessage) {
      if (!message.images.length) return
      void saveImages(
        `spaceforge-${message.batch}`,
        message.images.map((image) => image.src),
      )
    }

    function archiveAll(message: WorkspaceGenerationMessage) {
      message.images = message.images.map((image) =>
        image.archived ? image : { ...image, archived: true },
      )
      commitMessages()
      persistActiveSession()
      void emitStats()
      showToast(t('workspace.toasts.archiveAll'))
    }

    function iterate(message: WorkspaceGenerationMessage) {
      setPrompt(message.prompt)
      composerRef.current?.focusInput()
      showToast(message.mode === 'edit' ? t('workspace.toasts.iterateEdit') : t('workspace.toasts.iterate'))
    }

    function stepLightbox(direction: number) {
      const current = lightboxIndexRef.current
      if (current === null) return
      const next = Math.min(gallery.length - 1, Math.max(0, current + direction))
      setLightboxIndex(next)
    }

    function openWorkspaceMenu(workspace: WorkspaceRecord, anchor: HTMLElement) {
      const rect = anchor.getBoundingClientRect()
      const heightEstimate = 120
      const x = Math.min(
        window.innerWidth - WORKSPACE_MENU_WIDTH - 10,
        Math.max(10, rect.right - WORKSPACE_MENU_WIDTH),
      )
      let y = rect.bottom + 6
      if (y + heightEstimate > window.innerHeight - 10) {
        y = Math.max(10, rect.top - heightEstimate - 6)
      }
      closeSessionMenu()
      setWorkspaceMenu({ open: true, x, y, workspace })
    }

    function closeWorkspaceMenu() {
      setWorkspaceMenu({ ...workspaceMenuRef.current, open: false, workspace: null })
    }

    function openSessionMenu(session: WorkspaceSession, anchor: HTMLElement) {
      const rect = anchor.getBoundingClientRect()
      const heightEstimate = 132
      const x = Math.min(
        window.innerWidth - SESSION_MENU_WIDTH - 10,
        Math.max(10, rect.right - SESSION_MENU_WIDTH),
      )
      let y = rect.bottom + 6
      if (y + heightEstimate > window.innerHeight - 10) {
        y = Math.max(10, rect.top - heightEstimate - 6)
      }
      closeWorkspaceMenu()
      setSessionMenu({ open: true, x, y, session })
    }

    function closeSessionMenu() {
      setSessionMenu({ ...sessionMenuRef.current, open: false, session: null })
    }

    function onDocumentPointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null
      if (sessionMenuRef.current.open) {
        if (!target?.closest('.proto-session-menu') && !target?.closest('.session-more')) {
          closeSessionMenu()
        }
      }
      if (workspaceMenuRef.current.open) {
        if (!target?.closest('.ws-workspace-menu') && !target?.closest('.ws-more')) {
          closeWorkspaceMenu()
        }
      }
    }

    function onWindowResize() {
      if (sessionMenuRef.current.open) closeSessionMenu()
      if (workspaceMenuRef.current.open) closeWorkspaceMenu()
      updateScrollCue()
    }

    function onKeydown(event: KeyboardEvent) {
      if (lightboxIndexRef.current !== null) return
      if (event.key === 'Escape') {
        if (sessionMenuRef.current.open) {
          closeSessionMenu()
          return
        }
        if (workspaceMenuRef.current.open) {
          closeWorkspaceMenu()
          return
        }
        if (editTargetRef.current) {
          closeWorkspaceEdit()
          return
        }
        if (deleteTargetRef.current) {
          closeDeleteDialog()
          return
        }
        if (uploadOpen) {
          setUploadOpen(false)
          return
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key === ',') {
        event.preventDefault()
        onOpenSettings('general')
        return
      }
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        Boolean(target?.isContentEditable)
      if (typing) return
      if (deleteTargetRef.current || editTargetRef.current || uploadOpen) return
      if (event.key === 'n' || event.key === 'N') {
        event.preventDefault()
        newSession()
        return
      }
      if (event.key === '/') {
        event.preventDefault()
        requestAnimationFrame(() => railRef.current?.focusSearch())
      }
    }

    async function handleLogout() {
      abortAllRuns()
      await saveQueueRef.current
      onLogout()
    }

    return (
      <WorkspaceLayout
        styleVars={styleVars}
        openSettings={() => onOpenSettings('general')}
        sidebar={
          <WorkspaceRail
            ref={railRef}
            workspaces={railWorkspaces}
            activeWorkspaceId={activeWorkspaceId}
            sessions={sessions}
            activeId={activeSessionId}
            runningIds={runningIds}
            searchIndex={searchIndexRef.current}
            accountName={accountName}
            accountEmail={accountEmail}
            accountRole={accountRole}
            railWidth={railWidth}
            onResizeRail={setRailWidth}
            onCommitRail={writeRailWidth}
            onNewSession={newSession}
            onAddWorkspace={() => void handleAddWorkspace()}
            onSelectWorkspace={selectWorkspace}
            onWorkspaceMenu={openWorkspaceMenu}
            onSelect={selectSession}
            onSessionMenu={openSessionMenu}
            onSettings={(section) => onOpenSettings(section)}
            onLogout={() => void handleLogout()}
            onSignIn={onSignIn}
          />
        }
        stageHeader={(
          <WorkspaceStageHeader
            title={stageTitle}
            crumb={stageCrumb}
            state={approvalPending.active ? { labelKey: 'workspace.stageState.awaitingApproval', tone: 'await' } : stageState}
            {...(view === 'thread' && activeSessionId
              ? {
                  plan: {
                    phase: planCard?.phase ?? null,
                    onEnter: () => void runPlanAction('enter'),
                    onExit: () => void runPlanAction('exit'),
                    onReview: () => setPlanReviewOpen(true),
                    onReplan: () => void runPlanAction('enter'),
                  },
                }
              : {})}
          />
        )}
        thread={
          <div ref={stageBodyRef} className="stage-body">
            {showScrollCue ? (
              <div className="stage-scroll-cue-anchor">
                <button
                  type="button"
                  className="stage-scroll-cue"
                  aria-label={t('workspace.scrollToLatest')}
                  onClick={scrollThreadToBottom}
                >
                  <span aria-hidden="true"></span>
                  <span aria-hidden="true"></span>
                  <span aria-hidden="true"></span>
                </button>
              </div>
            ) : null}
            {view === 'thread' && projectionCards.length ? (
              <div className="ws-plan-stack" data-testid="session-plan-stack">
                {projectionCards.map((item) =>
                  item.kind === 'plan' ? (
                    <SessionPlanCard
                      key={item.id}
                      plan={item}
                      watermark={projectionWatermark}
                      busy={planBusy}
                      onSave={(body) => void runPlanAction('write', body)}
                      onSubmit={(body) => void runPlanAction('submit', body)}
                      onOpenReview={() => setPlanReviewOpen(true)}
                    />
                  ) : (
                    <SessionTodoCard key={item.id} todo={item} watermark={projectionWatermark} />
                  ),
                )}
              </div>
            ) : null}
            {view === 'welcome' ? (
              <WorkspaceWelcome
                createSession={newSession}
                openSettings={() => onOpenSettings('general')}
                onAgentRun={() => composerRef.current?.openAgentSeat()}
              />
            ) : (
              <WorkspaceThread
                messages={messages}
                date={threadDate}
                operator={operator}
                avatarUrl={accountAvatar}
                canUploadArchive={canUploadArchive}
                draft={draftsRef.current.get(activeSessionId)}
                liveAgentRunId={
                  agentRunState.active && !isTerminalAgentRun(agentRunState.active.status)
                    ? agentRunState.active.agentRunId
                    : null
                }
                onCopy={copyMessage}
                onZoom={zoomImage}
                onDownload={handleDownload}
                onArchive={toggleArchive}
                onCopyPrompt={copyPrompt}
                onDownloadAll={downloadAll}
                onArchiveAll={archiveAll}
                onIterate={iterate}
                onRegenerate={regenerate}
                onUpload={openUpload}
                onSettings={() => onOpenSettings('connection')}
                onAgentCancel={(agentRunId) => void cancelAgentRunById(agentRunId)}
                onAgentZoom={zoomAgentImage}
                onDraftConfirm={confirmDraft}
                onDraftCancel={cancelDraft}
                onDraftRetry={retryDraft}
                onDraftDirect={directGenerateDraft}
                onDraftCopy={(draft) => void copyMessage(draft.prompt)}
                onDraftCopyNegative={(draft) => void copyMessage(draft.negative)}
              />
            )}
          </div>
        }
        composer={
          <WorkspaceComposer
            ref={composerRef}
            authTierSessionId={activeSessionId}
            value={prompt}
            mode={mode}
            running={running}
            runProgress={runProgress}
            runStep={runStep}
            runSteps={runSteps}
            runCount={runCount}
            runStage={runStage}
            runArchive={runArchive}
            invocation={invocation}
            environment={composerEnvironment}
            contextUsage={contextUsage}
            onChange={setPrompt}
            onModeChange={selectMode}
            onSubmit={handleSubmit}
            activeAgentId={activeAgentId}
            seatSource={seatSource}
            seatLocked={seatLocked}
            onSeatPick={pickSeat}
            agentMode={composerMode}
            onModeSwitch={switchComposerMode}
            modeUndo={modeUndo}
            onModeUndo={undoComposerMode}
            onChapterImport={importChapter}
            chapterLoaded={chapterLoaded}
            onChapterClear={clearChapter}
            organizePrompt={organizePrompt}
            onOrganizePromptChange={toggleOrganizePrompt}
            onRunAgent={(input) => {
              // Q-08：本轮来源随运行一起记账，锁定态才分得出自动分派与手动改选
              setSeatSource(input.source)
              void startAgentFromComposer(input.presetId, input.mode, input.text, input.source)
            }}
            onCancel={cancelGeneration}
            onOpenFolder={() => void openActiveWorkspaceFolder()}
            onRefreshBranch={() => void refreshWorkspaceBranch()}
            onOpenModelSettings={() => onOpenSettings('model')}
            onPlanCommand={
              activeSessionId
                ? (command) => {
                    setPrompt('')
                    void runPlanAction(command)
                  }
                : undefined
            }
            planPhase={planCard?.phase ?? null}
            planBusy={planBusy}
            onTogglePlan={
              activeSessionId
                ? () => {
                    // FE-03 / R-04：规划态由智能体自主循环承载，未选 preset 时给出原因而不是静默失败
                    if (!activeAgentIdRef.current) {
                      showToast(t('agents.error.noAgent'))
                      return
                    }
                    const phase = planCard?.phase
                    void runPlanAction(phase === 'planning' || phase === 'review' ? 'exit' : 'enter')
                  }
                : undefined
            }
            isDraftCommand={(text) =>
              Boolean(draftsRef.current.get(activeSessionId) && parsePromptDraftCommand(text))
            }
          />
        }
        overlay={
          <>
            {planReviewOpen && planCard ? (
              <PlanReviewModal
                plan={planCard}
                busy={planBusy}
                onClose={() => setPlanReviewOpen(false)}
                onApprove={(body) => void runPlanAction('approve', body)}
                onKeepPlanning={(body) => void runPlanAction('keep-planning', body)}
              />
            ) : null}
            <WorkspaceContextMenus
              workspaceMenu={workspaceMenu}
              sessionMenu={sessionMenu}
              syncing={syncing}
              canUploadArchive={canUploadArchive}
              closeSessionMenu={closeSessionMenu}
              onRestoreWorkspace={() => void restoreWorkspaceFromMenu()}
              onTogglePin={toggleWorkspacePin}
              onEditWorkspace={openWorkspaceEdit}
              onArchiveWorkspace={() => void archiveWorkspaceFromMenu()}
              onSync={onSessionSync}
              onUploadArchive={onSessionUploadArchive}
              onDeleteSession={requestDeleteSession}
            />
          </>
        }
      >
        {editTarget ? (
          <WorkspaceEditModal
            workspace={editTarget}
            saving={savingWorkspace}
            onClose={closeWorkspaceEdit}
            onSave={(patch) => void saveWorkspaceEdit(patch)}
            onArchive={() => void archiveWorkspaceFromEdit()}
          />
        ) : null}

        {deleteTarget ? (
          <DeleteSessionModal
            title={deleteTarget.title}
            deleting={deleting}
            onClose={closeDeleteDialog}
            onConfirm={() => void confirmDeleteSession().catch((cause) => showToast(describeError(cause)))}
          />
        ) : null}

        {lockPrompt ? (
          <AgentLockModal
            currentName={lockCurrentName}
            targetName={lockTargetName}
            onCancel={agentLock.cancel}
            onConfirm={agentLock.confirm}
          />
        ) : null}

        {/* 1097 第 11 轮 P1-A：审批遮罩不再挂这里——本子树在 visible === false 时被 `display: none`
            整棵隐藏，遮罩改由 `App.tsx` 顶层的 `ToolApprovalOverlay` 挂载。 */}
        <ArchiveUploadModal
          open={uploadOpen}
          sourceImages={uploadSources}
          onClose={() => setUploadOpen(false)}
          onSubmitted={() => setUploadOpen(false)}
        />

        <ImageLightbox
          items={gallery}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onStep={stepLightbox}
        />
      </WorkspaceLayout>
    )
  },
)

function buildGallery(messages: WorkspaceMessage[]): LightboxItem[] {
  return messages.flatMap((message) => {
    if (message.kind === 'generation') {
      return message.images.map((image) => ({
        src: image.src,
        caption: imageLabelText(image.label),
        alt: imageAltText(image.label),
      }))
    }
    // 1088：智能体产物图与生成图共用看图器，标题用文件名（卡片只存引用）
    if (message.kind !== 'agent') return []
    return message.images.map((image) => {
      const src = comfyViewUrl({
        filename: image.filename,
        subfolder: image.subfolder,
        type: image.type,
      })
      return {
        src,
        caption: `${message.agentName} · ${String(image.index + 1).padStart(2, '0')}`,
        alt: image.filename,
      }
    })
  })
}

/**
 * 1093 I-01（D-14=B）：消息文档联合里只有这三类是**持久运行记录**。
 *
 * `plan` / `todo` 是投影卡片——由 `session:projection` 从事件日志现算，不写进
 * `messages_json`，故水合时按类型谓词跳过（读到也不伪造成运行记录；卡片渲染随前端批次接入）。
 * 本函数落在文件末尾是刻意的：`1089/1091` 文档按行锚引用本文件上千行位置，
 * 插入中段会让整批锚点位移（并行批次纪律要求渲染层改动零行位位移，只在尾部加行）。
 */
function isPersistedMessageDoc(
  doc: WorkspaceMessageDoc,
): doc is WorkspaceUserMessageDoc | WorkspaceGenerationMessageDoc | WorkspaceAgentMessageDoc {
  return doc.kind === 'user' || doc.kind === 'generation' || doc.kind === 'agent'
}
/**
 * 1097 第 11 轮 P1-A：审批遮罩本体搬出工作台，这里只回传「存在待审批」那一位。
 *
 * 原实现把订阅与 JSX 都留在工作台子树内，随 `view` 取值有两种失真：
 * ① `view === 'signin' / 'boot'`（或 store 未就绪）时 `App.tsx` 根本不挂载 `WorkspaceView`
 *    ⇒ 审批面完全不存在，宿主推的事件没人接，只能静默等满 `APPROVAL_WAIT_MS` 落 `unavailable`；
 * ② 切到设置页时 `visible === false` 给 `<main className="ws-page">` 打上 `display: none`，
 *    对话框经 `UiModal` 的 `Portal` 落 `document.body` 逃过这层隐藏，但**不 portal** 的
 *    `ToolApprovalOutcome` 于是不可见——「已拒绝」这条可见终态没了落点。
 * 两种失真都由「提到 App 顶层、与 `SettingsScreen` 同级挂载」（见导出的 `ToolApprovalOverlay`）收口。
 * 后台唤回照旧受「主窗隐藏/最小化/未聚焦」判据（`tool-ipc.ts:45-49`）限制，本批按派发口径不动宿主侧。
 * 阶段头 `awaitingApproval` 仍要读这一位，故订阅面留在这里。
 *
 * 这一位走模块级单槽而不是给 `WorkspaceView` 加 prop：props 接口以上加行会顶移 `1089/1091`
 * 的行锚，且消费点只有阶段头一处，单槽 + 一个 setter 足够（卸载时只清自己的订阅）。
 */
let approvalPendingValue = false
let approvalPendingSetter: ((pending: boolean) => void) | null = null

function publishApprovalPending(pending: boolean): void {
  approvalPendingValue = pending
  approvalPendingSetter?.(pending)
}

/** 阶段头用的「存在待审批」位：随 `ToolApprovalOverlay` 的请求进出翻转 */
export function useToolApprovalState(): { active: boolean } {
  const [active, setActive] = useState(approvalPendingValue)
  useEffect(() => {
    approvalPendingSetter = setActive
    setActive(approvalPendingValue)
    return () => {
      if (approvalPendingSetter === setActive) approvalPendingSetter = null
    }
  }, [])
  return { active }
}

/** 与组件内 `describeError` 同一批词条、同一判据，抽成模块级供 `ToolApprovalOverlay` 复用（零新词条） */
function describeApprovalError(
  t: (key: string) => string,
  error: unknown,
): string {
  if (error instanceof DOMException && error.name === 'AbortError') return t('workspace.errors.cancelled')
  if (error instanceof TypeError) return t('workspace.errors.connect')
  return error instanceof Error && error.message ? error.message : t('workspace.errors.generic')
}

/**
 * 1097 第 11 轮 P1-A：工具审批遮罩（挂在 App 顶层，`view` 取任意值都可见可交互）。
 *
 * 订阅、三值决策与可见终态逐字搬自原 `useToolApprovalOverlay`——决策词表仍只有
 * `allow-once / allow-session / reject`，`allow-once` 不落持久授予，Esc / 关闭 = `reject`。
 */
export function ToolApprovalOverlay() {
  const { t } = useI18n()
  const [request, setRequest] = useState<ToolApprovalRequest | null>(null)
  const [busy, setBusy] = useState(false)
  const [rejected, setRejected] = useState(false)
  // 1097 第 18d 轮 D-16-02：档位判定随请求一起快照，存进这条请求自己的状态位。
  // 之后在别处改档（芯片菜单 / 高危档确认框）不得重算已经挂着的这张框。
  const [grant, setGrant] = useState<ToolApprovalGrantState | null>(null)
  // 审批请求从宿主推来；决策后对话框立即关闭，拒绝留可见终态。
  useEffect(() => {
    const bridge = desktopBridge()
    if (!bridge) return
    return bridge.onToolApprovalEvent((next) => {
      setRejected(false)
      // 取的是**收到事件那一刻**的生效链，与 runScopedHint「新档位自下一次工具调用起生效」同口径
      setGrant(toolApprovalGrantState(next.sessionId))
      setRequest(next)
      publishApprovalPending(true)
    })
  }, [])
  // 三值决策回宿主；Esc / 关闭 = reject。`allow-once` 不落持久态。
  async function decide(decision: ToolApprovalDecision): Promise<void> {
    const bridge = desktopBridge()
    if (!request || !bridge || busy) return
    setBusy(true)
    try {
      await bridge.toolApprovalDecide(request.requestId, decision)
      setRequest(null)
      setGrant(null)
      publishApprovalPending(false)
      if (decision === 'reject') setRejected(true)
    } catch (cause) {
      showToast(describeApprovalError(t, cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {request ? (
        <ToolApprovalDialog request={request} grant={grant} busy={busy} onDecide={(decision) => void decide(decision)} />
      ) : null}
      {rejected ? <ToolApprovalOutcome /> : null}
    </>
  )
}

/**
 * fix-02（1093 B1）：运行快照可能先于卡片登记到达（队列推进早于 claim 注册）。
 * 与 `isPersistedMessageDoc` 同理落在文件末尾：组件体内只留一行调用，避免位移 1089/1091 文档的行锚。
 * 找不到 claim 时按运行号在已加载会话里找回卡片并补登记；补登记后由调用方把快照并入卡片。
 */
function claimOfAgentRun(
  claims: Map<string, { sessionId: string; messageId: string }>,
  sessions: Map<string, WorkspaceMessage[]>,
  agentRunId: string,
): { sessionId: string; messageId: string } | undefined {
  const known = claims.get(agentRunId)
  if (known) return known
  for (const [sessionId, list] of sessions) {
    const message = list.find((item) => item.kind === 'agent' && item.agentRunId === agentRunId)
    if (!message) continue
    const claim = { sessionId, messageId: message.id }
    claims.set(agentRunId, claim)
    return claim
  }
  return undefined
}
