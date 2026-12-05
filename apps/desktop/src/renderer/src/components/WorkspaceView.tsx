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
  reconcileInterruptedMessages,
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
  readAgentContext,
  readPromptOrganizeEnabled,
  writeAgentContext,
  writePromptOrganizeEnabled,
} from '@/services/agent-context-prefs'
import { startAgentRunBridge, stopAgentRunBridge } from '@/services/agent-run-bridge'
import {
  cancelAgentRun,
  confirmAgentRun,
  loadAgentCatalog,
  resumeAgentRun,
  startAgentRun,
  useAgentCatalog,
  useAgentRunState,
  useAgentSettings,
} from '@/services/agents'
import { loadPromptPresets } from '@/services/prompt-presets'
import { assertSessionLock, deriveSessionTier, resolvePromptPresets, sessionLockCarrier, tierOfInputForm } from '@desktop/shared/workspace'
import { applyAgentSnapshot, beginAgentMessage, isTerminalAgentRun } from '@/workspace/agentCard'
import {
  agentModeAfterPick,
  confirmComposerDispatch,
  defaultComposerMode,
  hydrateAgentMode,
  isDispatchReleasable,
  isMinimalSkillId,
  planComposerMode,
  resolveComposerDispatch,
  resolveReplayDispatch,
  type AgentFormMode,
  type ComposerDispatchPlan,
  type ComposerInputForm,
} from '@/workspace/composerMode'
import { ArchiveUploadModal } from '@/components/workspace/ArchiveUploadModal'
import { DeleteSessionModal } from '@/components/workspace/DeleteSessionModal'
import { ImageLightbox, type LightboxItem } from '@/components/workspace/ImageLightbox'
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
  PromptOrganizeUsage,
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
     * 1089：输入框三态模式（分析 / 创作 / 极简）。默认极简——未选智能体即可直接出图，
     * 不再强制先挑智能体（Q-02=A，收口需求清单 B-19）。
     */
    const [composerMode, setComposerMode, composerModeRef] = useLive<ComposerInputForm>(
      defaultComposerMode(false),
    )
    /** 1089 Q-04=A：选了分析/创作但还没有智能体时待落的形态，面板选定后生效（只读 ref） */
    const [, setPendingAgentMode, pendingAgentModeRef] = useLive<AgentFormMode | null>(null)
    /** 1089 Q-07：极简态是否用 LLM 整理——全局本机偏好，与按会话记忆的模式分开存 */
    const [organizePrompt, setOrganizePrompt] = useLive<boolean>(
      useMemo(readPromptOrganizeEnabled, []),
    )
    const agentCatalog = useAgentCatalog()
    const agentSettings = useAgentSettings()
    const agentRunState = useAgentRunState()
    const [uploadOpen, setUploadOpen] = useLive(false)
    const [uploadSources, setUploadSources] = useLive<UploadSource[]>([])
    const [lightboxIndex, setLightboxIndex, lightboxIndexRef] = useLive<number | null>(null)
    const [showScrollCue, setShowScrollCue] = useLive(false)
    const [syncing, setSyncing] = useLive(false)
    const [editTarget, setEditTarget, editTargetRef] = useLive<WorkspaceRecord | null>(null)
    const [savingWorkspace, setSavingWorkspace, savingWorkspaceRef] = useLive(false)
    const [sessionMenu, setSessionMenu, sessionMenuRef] = useLive<SessionMenuState>({
      open: false,
      x: 0,
      y: 0,
      session: null,
    })
    const [workspaceMenu, setWorkspaceMenu, workspaceMenuRef] = useLive<WorkspaceMenuState>({
      open: false,
      x: 0,
      y: 0,
      workspace: null,
    })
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

    /** 1088：选中/取消输入框的智能体——只切换本框归属，不弹窗、不立即运行 */
    function selectAgent(presetId: string | null) {
      setActiveAgentId(presetId)
      const sessionId = activeSessionIdRef.current
      if (!presetId) {
        if (sessionId) clearAgentContext(sessionId)
        // 1089：本框不再归属智能体，三态互斥下唯一合法态是极简
        setComposerMode(defaultComposerMode(false))
        setPendingAgentMode(null)
        // Q-05：极简态只暴露 t2i/edit，归档与自定义技能会话回到文生图
        if (!isMinimalSkillId(modeRef.current)) selectMode('t2i')
        return
      }
      // 1089 Q-04=A：面板里选定智能体后，才落此前待选的形态
      const mode = agentModeAfterPick(pendingAgentModeRef.current, composerModeRef.current)
      setPendingAgentMode(null)
      setComposerMode(mode)
      if (sessionId) writeAgentContext(sessionId, { presetId, mode })
      requestAnimationFrame(() => composerRef.current?.focusInput())
    }

    /**
     * 1089 Q-03/Q-04：模式芯片切换。三态互斥——分析/创作必须有智能体，
     * 无智能体时先唤起既有 `/` 面板，选定后才生效；极简则解除归属。
     */
    function selectComposerMode(next: ComposerInputForm) {
      const plan = planComposerMode(next, Boolean(activeAgentIdRef.current))
      if (plan.openAgentPalette) {
        setPendingAgentMode(plan.pendingAgentMode)
        composerRef.current?.openAgentPalette()
        return
      }
      if (plan.clearAgent) {
        selectAgent(null)
        return
      }
      if (!plan.mode || plan.mode === 'minimal') return
      setComposerMode(plan.mode)
      const sessionId = activeSessionIdRef.current
      const presetId = activeAgentIdRef.current
      // 1090 I-07c（评审 H3，只做一件最小事，不动 band 交互——改版属 I-08a）：
      // 档位已定格的会话不再把「中途改的形态」写进按会话记忆。`ensureActiveSession:1505` 的早退
      // 口径是会话一旦开始即锁定、本次请求的档位不参与改写，而这条写入会在下次进入该会话时
      // 呈现一个会话文档里根本不存在的档位（记忆面与权威载体对不上，且推不回云端）。
      // 芯片本身照旧切换：本次调用的执行面形态仍随输入框（`resolveRunTier` 读入参，属 I-06/I-15）。
      const tierLocked = sessionId
        ? sessionsRef.current.find((item) => item.id === sessionId)?.productMode
        : undefined
      if (sessionId && presetId && !tierLocked) writeAgentContext(sessionId, { presetId, mode: plan.mode })
      requestAnimationFrame(() => composerRef.current?.focusInput())
    }

    /** 1089 第三批（B2）：`/` 面板未选智能体就关闭（Esc / 再点芯片 / 删掉行首斜杠）时清掉待落形态 */
    function cancelAgentPalette() {
      setPendingAgentMode(null)
    }

    /** 1089 Q-07：极简态 LLM 整理开关——全局本机偏好，切会话/账号都不受影响 */
    function toggleOrganizePrompt(enabled: boolean) {
      setOrganizePrompt(enabled)
      writePromptOrganizeEnabled(enabled)
    }

    /** 1088：把在途运行的快照并入所属会话的卡片 */
    function syncAgentCard(snapshot: AgentRunSnapshot): void {
      const claim = agentClaimsRef.current.get(snapshot.agentRunId)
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
      let snapshot: AgentRunSnapshot
      try {
        snapshot = await startAgentRun(descriptor.presetId, {
          mode,
          // 1089：书写面统一 analyze（历史 extract 别名已在宿主边界归一）
          ...(mode === 'analyze' ? { chapterText: input } : { instruction: input }),
          ...presetInput,
        })
      } catch (cause) {
        showToast(describeError(cause))
        return
      }
      const session = ensureActiveSession({ mode: modeRef.current, prompt: input }, workspace.id, { agentPresetId: descriptor.presetId })
      const thread = sessionMessagesRef.current.get(session.id) ?? messagesRef.current
      const time = timeLabel()
      // 1090 I-07（N-01）：首条用户消息是锁定值的权威载体，沿用会话缓存而不是当时的输入框状态
      thread.push({ kind: 'user', id: createId(), text: input, time, productMode: session.productMode, agentPresetId: session.agentPresetId })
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
      touchSession(session)
      setView('thread')
      setStageTitleText(session.title)
      setPrompt('')
      composerRef.current?.clearAfterSend()
      scrollThreadToBottom()
      bump()
      void queueSave(session.id)
      if (snapshot.status === 'queued' && snapshot.queuePosition) {
        showToast(t('agents.queue.enqueued', { position: snapshot.queuePosition }))
      }
    }

    async function decideAgentRun(agentRunId: string, decision: 'approve' | 'reject'): Promise<void> {
      try {
        await confirmAgentRun(agentRunId, decision)
      } catch (cause) {
        showToast(describeError(cause))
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

    async function resumeAgentRunById(agentRunId: string): Promise<void> {
      try {
        const snapshot = await resumeAgentRun(agentRunId)
        syncAgentCard(snapshot)
        bump()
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
            category: 'permission-request',
            title: attentionRef.current.title,
            body: attentionRef.current.body,
          }).catch(() => undefined)
        },
      })
      return () => stopAgentRunBridge()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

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
      writeLastWorkspace(userIdRef.current, next)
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
      void handlersRef.current?.loadSessions()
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
        mode: doc.skill, productMode: deriveSessionTier(doc) ?? undefined, agentPresetId: sessionLockCarrier(doc).agentPresetId,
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
      return docs.map((doc) => {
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
            time: doc.time, productMode: doc.productMode, agentPresetId: doc.agentPresetId,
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
            mode: hydrateAgentMode(doc.mode),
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

    function applySessionDocs(docs: WorkspaceSessionDoc[]) {
      // 运行中的会话以内存消息为准：磁盘上那条生成还是 running，读回来会被归一为已取消
      const live = new Set([
        ...[...runsRef.current.values()].filter((run) => runIsLive(run)).map((run) => run.sessionId),
        ...liveAgentSessionIds(),
      ])
      const previous = new Map(sessionsRef.current.map((item) => [item.id, item]))
      setSessions(
        docs.map(
          (doc) => (live.has(doc.id) ? previous.get(doc.id) : undefined) ?? sessionFromDoc(doc),
        ),
      )
      for (const doc of docs) {
        if (live.has(doc.id) && sessionMessagesRef.current.has(doc.id)) continue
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
      pruneAgentContext(docs.map((doc) => doc.id))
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
      setComposerMode(defaultComposerMode(false))
      setPendingAgentMode(null)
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
        if (activeId) writeLastWorkspace(targetUserId, activeId)
        applySessionDocs(docs.filter((doc) => known.has(doc.workspaceId)))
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

    /**
     * 1090 I-07c（评审 H2）：写会话被拒必须让用户看见，并说清是「档位已定格」这一类。
     *
     * 原路径只有一个静默出口（`catch(() => warnStorageFailure())`）＋ once 门，锁定拒绝于是表现为
     * 「点了没反应」，而内容确实没落库。渲染层拿不到可区分的错误码：宿主 `putSession` 抛本地化
     * Error，IPC 统一包成 `code: 'desktop_error'`，`sessionStore.ts` 的 `unwrap` 又把码丢了
     * （实测两处），所以这里对**已存文档**用同一个 `assertSessionLock` 复算一次来归因——
     * 判定入口仍只有 domain 那一个（不新增规则、不放宽护栏、不跨层比对宿主文案）。
     * 只有确认是锁定拒绝才单独提示，其余失败沿用存储异常口径，一次失败最多提示一条。
     */
    async function reportSaveFailure(cause: unknown, attempt: WorkspaceSessionDoc, targetStore: WorkspaceSessionStore) {
      try {
        const stored = (await targetStore.listAll()).find((doc) => doc.id === attempt.id)
        if (stored && assertSessionLock(stored, attempt)) {
          showToast(t('workspace.toasts.sessionLocked'))
          return
        }
      } catch {
        // 复核自身失败不改口径：按存储异常提示
      }
      warnStorageFailure(cause)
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
        writeLastWorkspace(targetUserId, next?.id ?? null)
      }

      const currentId = activeSessionIdRef.current
      const keepThread = viewRef.current === 'thread'
      applySessionDocs(docs.filter((doc) => known.has(doc.workspaceId)))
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
      lock: Partial<Pick<WorkspaceSession, 'productMode' | 'agentPresetId'>> = {}, // I-07 R-07：新建时定格，缺省取当前 band 与已绑定智能体
    ) {
      const current = activeSessionIdRef.current
        ? sessionsRef.current.find((item) => item.id === activeSessionIdRef.current)
        : undefined
      if (current) return current // 1090 I-07（R-07）：会话一旦开始即锁定，本次请求的档位/智能体不参与改写

      const now = Date.now()
      const session: WorkspaceSession = {
        id: createUlid(now),
        workspaceId,
        title: promptSummary(request.prompt, t('workspace.untitled')),
        thumb: '',
        imageCount: 0,
        group: sessionGroup(now),
        mode: request.mode, productMode: lock.productMode ?? tierOfInputForm(composerModeRef.current), agentPresetId: lock.agentPresetId ?? activeAgentIdRef.current, // I-07c S1：档位一律经 INPUT_FORM_TIERS 换算，不裸取形态值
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
            // 宿主侧本就安全——`workspace-db.ts` 的锁定门禁在 `BEGIN IMMEDIATE` 之前抛，库里的
            // `revision` 一步没动；会错位的是这里内存里的基线：先 +1 再写，写失败后基线凭空进一位，
            // 下一轮拿一个从未存在的修订号反复撞门禁。`saveQueueRef` 串行排队，故把记账挪到写成功之后
            // 不会与其他保存互相覆盖（失败的这一轮原样重试同一个 revision）。
            void reportSaveFailure(cause, doc, targetStore)
            return
          }
          sessionRevisionsRef.current.set(sessionId, revision)
          if (!disposedRef.current) syncEngineRef.current?.schedule()
        })
        .catch((cause) => warnStorageFailure(cause))
      return saveQueueRef.current
    }

    function queueDelete(sessionId: string) {
      saveQueueRef.current = saveQueueRef.current
        .then(async () => {
          const targetStore = storeRef.current
          if (!targetStore) return
          await targetStore.remove(sessionId)
          if (!disposedRef.current) syncEngineRef.current?.schedule()
        })
        .catch((cause) => warnStorageFailure(cause))
      return saveQueueRef.current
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
          time: message.time, productMode: message.productMode, agentPresetId: message.agentPresetId,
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
      if (hasLiveRun(session.id)) {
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
        await queueDelete(session.id)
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
      setMessages([])
      setPrompt('')
      setActiveAgentId(null)
      setComposerMode(defaultComposerMode(false))
      setPendingAgentMode(null)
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

    function newSession() {
      if (!activeWorkspace()) {
        showToast(t('workspace.toasts.needWorkspace'))
        return
      }
      clearThreadState()
      composerRef.current?.focusInput()
      showToast(t('workspace.toasts.newSession'))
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
      // 默认工作区目录名是账号 id，无展示意义，回退工作区记录名
      const directoryName = record.isDefault ? '' : workspaceEnv?.name ?? ''
      return {
        name: directoryName || record.name,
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
      writeLastWorkspace(userIdRef.current, workspace.id)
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
        writeLastWorkspace(userIdRef.current, record.id)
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
      writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current)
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
        writeLastWorkspace(userIdRef.current, session.workspaceId)
      }
      setActiveSessionId(session.id)
      setMessages(sessionMessagesRef.current.get(session.id) ?? [])
      // 1088：输入框的智能体选择按会话记忆，切回会话时恢复上次的选择
      const remembered = readAgentContext(session.id)
      setPendingAgentMode(null)
      // 1089 第五批（R-08）：记着的 presetId 可能已被停用/删除。B6 只降级坏 mode、保留 presetId，
      // 于是芯片会挂着一个不存在的智能体，确认时永远只剩「链路已变化」而无处兑底。目录已加载（非空）
      // 时夹一次命中判断：未命中即回退默认极简态；目录还没回来时不动，避免首屏误清用户的选择。
      const staleAgent = Boolean(remembered?.presetId)
        && agentCatalog.length > 0
        && !agentCatalog.some((item) => item.presetId === remembered?.presetId)
      if (staleAgent) clearAgentContext(session.id)
      setActiveAgentId(staleAgent ? null : remembered?.presetId ?? null)
      // 1089：无记忆即默认态（未选智能体 ⇒ 极简）；历史 extract 已在读边界归一为 analyze
      const restoredMode = staleAgent
        ? defaultComposerMode(false)
        : remembered?.mode ?? defaultComposerMode(Boolean(remembered?.presetId))
      setComposerMode(restoredMode)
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
     * 1089 第三批（A2）：极简态越界技能位的唯一判定处（Q-05 只开放 `t2i`/`edit`）。
     * 不夹取会让芯片显示「文生图」而提交仍带 `archive`——环 3 断链后既出不了图也选不回来。
     */
    function clampSkillSlot(id: SkillId): SkillId {
      return composerModeRef.current === 'minimal' && !isMinimalSkillId(id) ? 't2i' : id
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
            time: now, productMode: session.productMode, agentPresetId: session.agentPresetId,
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
      const referenceFiles = request.references?.length
        ? request.references
        : request.reference
          ? [request.reference]
          : []
      const references = referenceFiles.length ? await createReferences(referenceFiles) : undefined
      if (disposedRef.current) return
      const thread = sessionMessagesRef.current.get(session.id) ?? messagesRef.current
      thread.push({
        kind: 'user',
        id: createId(),
        text: request.prompt,
        time: timeLabel(), productMode: session.productMode, agentPresetId: session.agentPresetId,
        references: references?.length ? references : undefined,
      })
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
        mode: composerModeRef.current,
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
        stageHeader={<WorkspaceStageHeader title={stageTitle} crumb={stageCrumb} state={stageState} />}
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
            {view === 'welcome' ? (
              <WorkspaceWelcome
                createSession={newSession}
                openSettings={() => onOpenSettings('general')}
                onAgentRun={() => composerRef.current?.openAgentPalette()}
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
                onAgentConfirm={(agentRunId) => void decideAgentRun(agentRunId, 'approve')}
                onAgentReject={(agentRunId) => void decideAgentRun(agentRunId, 'reject')}
                onAgentCancel={(agentRunId) => void cancelAgentRunById(agentRunId)}
                onAgentResume={(agentRunId) => void resumeAgentRunById(agentRunId)}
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
            agentMode={composerMode}
            onSelectAgent={selectAgent}
            onAgentModeChange={selectComposerMode}
            onAgentPaletteCancel={cancelAgentPalette}
            organizePrompt={organizePrompt}
            onOrganizePromptChange={toggleOrganizePrompt}
            onRunAgent={(input) => void startAgentFromComposer(input.presetId, input.mode, input.text)}
            onCancel={cancelGeneration}
            onOpenFolder={() => void openActiveWorkspaceFolder()}
            onRefreshBranch={() => void refreshWorkspaceBranch()}
            onOpenModelSettings={() => onOpenSettings('model')}
            isDraftCommand={(text) =>
              Boolean(draftsRef.current.get(activeSessionId) && parsePromptDraftCommand(text))
            }
          />
        }
        overlay={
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
            onConfirm={confirmDeleteSession}
          />
        ) : null}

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