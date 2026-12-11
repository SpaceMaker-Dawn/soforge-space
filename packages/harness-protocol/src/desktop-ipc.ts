import type {
  ComfyEngineConfig,
  ComfyEnginePickKind,
  ComfyEngineSaveResult,
  ComfyEngineStatus,
} from './desktop-engine'
import type {
  ModelConnectionInput,
  ModelProbeRequest,
  ModelState,
} from './desktop-models'
import type {
  CustomSkillRecord,
  SkillConfig,
  SessionEventRecord,
  SessionPlanProjection,
  SessionTodoProjection,
  WorkflowFilePick,
  WorkspaceDoc,
  SkillId,
  WorkspacePatch,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from '@soforge/harness-domain'
import type {
  AuthLoadResult,
  AuthSession,
  IpcResult,
  PickedFile,
  SaveImageEntry,
  SaveImagesResult,
  ThumbnailPutResult,
  WorkspaceOutputSaved,
} from './desktop-types'

export type {
  AuthLoadResult,
  AuthSession,
  AuthUser,
  IpcResult,
  PickedFile,
  SaveImageEntry,
  SaveImagesResult,
  ThumbnailPutResult,
  WorkspaceOutputSaved,
} from './desktop-types'

// Harness 线上类型以 harness-protocol 为唯一定义源（B7 单源接线）；
// IPC channel 常量与桌面专属类型（IpcResult/LlmProbeResult/ComfyQueueSnapshot）留在本文件。
import type {
  AgentListResult,
  AgentRunParams,
  AgentRunSnapshot,
  AgentStepSnapshot,
  ComfyImageRef,
  ComfyProbeResult,
  HarnessInvokeArguments,
  HarnessRunSnapshot,
  HarnessSkillDescriptor,
} from './index'

// 1093 I-01：会话事件与三投影的类型单源在 harness-domain，此处只做协议面转发（返回形状对齐
// 唯一的读通道 `session:projection`），不复制定义。写法受五层闸门规则 7 约束：
// harness-protocol → harness-domain 只认 statement-level `import type`，`export type … from`
// 虽同为类型边却不计为 type-only（1092 I-08 口径），故先按类型语句引入、再裸 `export type {}` 转发。
import type { SessionGoalProjection, SessionProjection } from '@soforge/harness-domain'

export type {
  SessionEventRecord,
  SessionGoalProjection,
  SessionPlanProjection,
  SessionProjection,
  SessionTodoProjection,
}

/** 1093 I-05：规划态写通道入参；`body` 为完整 Markdown（首行 `# 标题`）。 */
export interface SessionPlanSetInput {
  sessionId: string
  action: 'enter' | 'write' | 'submit' | 'approve' | 'keep-planning' | 'exit'
  body?: string
}

/** 1070：智能体启停设置条目（按账号持久化） */
export interface AgentSettingEntry {
  agentId: string
  enabled: boolean
  updatedAt: number
}

/**
 * 1093 I-02：工具策略与调用级审批的桌面契约。
 *
 * - 策略三值 `allow` / `ask` / `deny` 与 `@soforge/harness-tool` 同值；协议侧单列一份是为了
 *   不让协议包依赖能力包（五层闸门规则 7 的类型边）。
 * - 决策通道只有三值 `allow-once` / `allow-session` / `reject`；旧 `agents:run-confirm` 的
 *   `approve` / `reject` 不扩值（两个通道语义不同：一个批「计划门」，一个批「本次工具调用」）。
 */
export type ToolPolicy = 'allow' | 'ask' | 'deny'

export type ToolApprovalDecision = 'allow-once' | 'allow-session' | 'reject'

/** 一次调用级审批请求（推送载荷）：工具名 + 本地化理由的来源 */
export interface ToolApprovalRequest {
  requestId: string
  toolId: string
  toolName: string
  /** 机器原因码；渲染层按 `tools.approval.reason.<code>` 本地化。当前取值：`policy.ask` */
  reason: string
  sessionId?: string
  agentRunId?: string
}

/** 工具调用记录（事件与审计共用的观测形状；不承载凭据与提示词正文） */
export interface ToolCallRecord {
  callId: string
  toolId: string
  toolName: string
  policy: ToolPolicy
  client: string
  status: 'pending' | 'running' | 'succeeded' | 'failed' | 'rejected' | 'cancelled' | 'unavailable'
  startedAt: string
  sessionId?: string
  agentRunId?: string
  errorCode?: string
}

/** 1093 I-03：技能包来源（四类根；builtin 为编译期声明） */
export type SkillPackageSource = 'builtin' | 'project' | 'custom' | 'user'

/** 1093 I-03：可写的目录根（project 固定，custom/user 由用户显式开启） */
export type SkillRootSource = 'project' | 'custom' | 'user'

/**
 * 1093 I-03：磁盘技能包的桌面投影。
 *
 * `path` 为包的真实路径（内置为 `builtin:<id>` 虚拟路径）；`hash` 是内容哈希，
 * 可执行包首次启用时由信任确认回传，同包同哈希不再重复询问。
 */
export interface SkillPackageDescriptor {
  id: string
  name: string
  description: string
  source: SkillPackageSource
  path: string
  enabled: boolean
  executable: boolean
  trusted: boolean
  hash: string
  resourceCount: number
  editable: boolean
  error?: string
}

export interface SkillRootDescriptor {
  source: SkillRootSource
  path: string
  enabled: boolean
  editable: boolean
  exists: boolean
}

/** 1070：智能体历史运行摘要（产物图引用含预览所需字段） */
export interface AgentRunRecordSummary {
  agentRunId: string
  agentId: string
  status: string
  input: Record<string, unknown>
  outputs?: Record<string, unknown>
  error?: { code: string; message: string }
  createdAt: number
  updatedAt: number
}

export type {
  AgentListResult,
  AgentPresetDescriptor,
  AgentRunInput,
  AgentRunParams,
  AgentRunSnapshot,
  AgentRunStatus,
  AgentStepKind,
  AgentStepSnapshot,
  ComfyEvent,
  ComfyImageRef,
  ComfyProbeResult,
  ComfyQueueResult,
  ComfyStopResult,
  HarnessImageResult,
  HarnessInvokeArguments,
  HarnessRunSnapshot,
  HarnessRunStatus,
  HarnessSkillDescriptor,
  HarnessSkillParameter,
} from './index'

export interface LlmProbeResult {
  ok: boolean
  latencyMs: number
  model: string | null
  sample?: string
  error?: { code: string; message: string }
}

export type AppLocale = 'zh-CN' | 'zh-TW' | 'en-US' | 'ja-JP' | 'ko-KR' | 'de-DE'

export const APP_LOCALES: readonly AppLocale[] = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE']

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (APP_LOCALES as readonly string[]).includes(value)
}

export interface AppInfo {
  name: string
  version: string
  platform: string
  arch: string
  isPackaged: boolean
  electron: string
  chrome: string
  node: string
  safeMode: boolean
}

export type PluginPermission =
  | 'ui.slot'
  | 'ui.settings'
  | 'ui.shell'
  | 'commands.register'
  | 'workspace.read'
  | 'notify'
  | 'prefs'
  | 'files.save'
  | 'ui.style'

export const PLUGIN_PERMISSIONS: readonly PluginPermission[] = [
  'ui.slot',
  'ui.settings',
  'ui.shell',
  'commands.register',
  'workspace.read',
  'notify',
  'prefs',
  'files.save',
  'ui.style',
]

export function isPluginPermission(value: unknown): value is PluginPermission {
  return typeof value === 'string' && (PLUGIN_PERMISSIONS as readonly string[]).includes(value)
}

export interface PluginDescriptor {
  id: string
  name: string
  version: string
  apiVersion: number
  main: string
  description?: string
  permissions: PluginPermission[]
  status: 'ready' | 'invalid'
  error?: string
}

export interface PluginRelaunchOptions {
  safeMode?: boolean
}

export interface WindowState {
  maximized: boolean
  focused: boolean
}

export type AppCommand = 'new-session' | 'open-settings' | 'stop-tasks'

export type TrayCloseBehavior = 'ask' | 'minimize-to-tray' | 'quit'

export const TRAY_CLOSE_BEHAVIORS: readonly TrayCloseBehavior[] = [
  'ask',
  'minimize-to-tray',
  'quit',
]

export interface TrayPrefs {
  /** Legacy boolean kept for compatibility; always derived from closeBehavior. */
  closeToTray: boolean
  /** What happens when the last main window is closed. */
  closeBehavior: TrayCloseBehavior
}

export const DEFAULT_TRAY_PREFS: TrayPrefs = {
  closeToTray: true,
  closeBehavior: 'minimize-to-tray',
}

export type NotificationDelivery = 'always' | 'unfocused' | 'never'

export const NOTIFICATION_DELIVERIES: readonly NotificationDelivery[] = [
  'always',
  'unfocused',
  'never',
]

export type SystemNotificationCategory = 'turn-complete' | 'permission-request' | 'waiting-answer'

export interface NotificationPrefs {
  turnComplete: NotificationDelivery
  permissionRequest: boolean
  waitingAnswer: boolean
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  turnComplete: 'unfocused',
  permissionRequest: true,
  waitingAnswer: true,
}

export interface NotificationCapabilities {
  supported: boolean
  systemSettings: boolean
}

export interface SystemNotificationPayload {
  category: SystemNotificationCategory
  title?: string
  body?: string
}

export interface AuthSaveResult {
  persisted: boolean
}
export type WorkbenchLicenseFailureReason =
  | 'notAuthenticated'
  | 'membershipRequired'
  | 'licenseExpired'
  | 'licenseInvalid'
  | 'deviceMismatch'
  | 'clockRollback'
  | 'offline'

export interface WorkbenchLicenseStatus {
  valid: boolean
  userId: string
  vipLevel: string
  vipExpireAt: number
  expiresAt: number
  reason?: WorkbenchLicenseFailureReason
}


export interface ComfyQueueSnapshot {
  running: boolean
  pending: boolean
}

export type {
  ComfyEngineConfig,
  ComfyEngineManagedConfig,
  ComfyEngineMode,
  ComfyEngineOwner,
  ComfyEnginePhase,
  ComfyEnginePickKind,
  ComfyEngineSaveResult,
  ComfyEngineStatus,
} from './desktop-engine'

export interface SaveWorkspaceOutputArgs {
  workspaceId: string
  sessionId: string
  endpoint: string
  image: ComfyImageRef
  name: string
}

/** 工作区环境标识：目录由宿主按 workspaceId 解析，渲染层不回传路径。 */
export interface WorkspaceEnvInfo {
  path: string
  /** 目录名（basename）；默认工作区由渲染层回退工作区记录名 */
  name: string
  /** 分支名；detached 为 7 位短哈希；非 git/不可读为 null */
  branch: string | null
}

export interface DataExportResult {
  name: string
  bytes: number
  canceled?: boolean
}

export interface DataImportResult {
  sessions: number
  bytes: number
  migrated: boolean
  canceled?: boolean
}

export interface DataTidyResult {
  updated: number
  filesRemoved: number
  missing: number
  skipped: number
  freed: number
}

/**
 * 1093 IX-09 / 第二批必修#5：启动期存档告知的**只读投影**。
 *
 * 宿主在取库时把「本轮是否重建/隔离/留了残留」交出来一份，界面首屏取一次即可——
 * 动盘前的同步告知已由 `confirmWorkspaceRebuild()` 落下，这里只是事后可见的回执，
 * 因此通道**只读**：不携带任何存档内容、密钥或路径，只有件名、件数与状态分类。
 * 第四批应修#5 起它是**现读**（`WorkspaceDb.startupNoticeState()`）而不是启动期快照，
 * 所以同一轮启动里稍后才暴露的落盘失败（`kind:'flush'` / `flushFailed`）也能被取到。
 * 消费批 = `I-03`（首屏告知条）/ `I-05`（设置页存档状态行）；宿主面已就绪，渲染端消费者当前为 0。
 */
export interface StartupNoticeProjection {
  /** `rebuilt` = 旧结构已隔离重建，`corrupted` = 存档读不出可信结构，`flush` = 仅快照写盘失败 */
  kind: 'rebuilt' | 'corrupted' | 'flush'
  /** 隔离件名（仅件名，无路径）；安全存储不可用时为空，UI 需按「无留底件」呈现 */
  backup?: string
  /** 原存档结构版本；读不出即缺省 */
  from?: number
  /** 未能移走/封装/清理的残留件名（DEF-19 的「有备份」分支与第四批必修#1 的「不封不删」集合并） */
  residue?: string[]
  /** 解不开的成因：`header` = 容器框架不是本机格式，`auth` = 与本机密钥不成对 */
  unsealable?: 'header' | 'auth'
  /** 与主件同批封入的侧件件数（WAL 现场的 `-wal`/`-shm`）；件名 = `{backup}` 加原后缀，恢复须同批取 */
  sidecars?: number
  /** 本轮快照写盘失败的次数（内存库仍是权威，磁盘可能落后） */
  flushFailed?: number
}

/** 1080：会话内提示词整理请求（宿主 LLM 网关执行，渲染层不持密钥） */
export interface PromptOrganizeInput {
  /** 用户原始创作要求，1–100000 字符 */
  text: string
  /** 当前技能，仅用于整理口径提示 */
  mode: SkillId
  /** 2026-12-02：输入区已有的反向提示词；整理时保留并与模型结果合并 */
  negative?: string
}

/** 2026-12-02：意图分析投影；字段可缺失，只做展示，不参与工作流参数计算 */
export interface PromptIntent {
  subject?: string
  appearance?: string
  scene?: string
  composition?: string
  lighting?: string
  style?: string
  quality?: string
}

export interface PromptOrganizeResult {
  /** 整理后的正向提示词；不含引号与解释 */
  prompt: string
  /** 2026-12-02：整理后的反向提示词；缺失按输入框已有值处理 */
  negative?: string
  /** 2026-12-02：模型对用户意图的结构化理解，供会话内确认时展示 */
  intent?: PromptIntent
  /** 实际使用的模型名 */
  model: string
  /** 1081：供应商返回的 token 用量；缺失表示未返回，由消费方估算 */
  usage?: PromptOrganizeUsage
}

/** 1081：上下文用量投影；字段只增，语义与 LLM 插件 LlmUsage 一致 */
export interface PromptOrganizeUsage {
  promptTokens?: number
  completionTokens?: number
}

export interface DesktopBridge {
  info(): Promise<IpcResult<AppInfo>>
  windowMinimize(): Promise<IpcResult<null>>
  windowToggleMaximize(): Promise<IpcResult<WindowState>>
  windowClose(): Promise<IpcResult<null>>
  windowState(): Promise<IpcResult<WindowState>>
  onWindowState(listener: (state: WindowState) => void): () => void
  onCommand(listener: (command: AppCommand) => void): () => void
  /** 1077：界面整体缩放（0.9 / 1 / 1.1），同步生效；非法值保持当前缩放 */
  setUiScale(factor: number): void

  authLoad(): Promise<IpcResult<AuthLoadResult>>
  authSave(session: AuthSession, persist?: boolean): Promise<IpcResult<AuthSaveResult>>
  authClear(): Promise<IpcResult<null>>
  workbenchLicenseRefresh(): Promise<IpcResult<WorkbenchLicenseStatus>>
  workbenchLicenseStatus(): Promise<IpcResult<WorkbenchLicenseStatus>>

  setLocale(locale: AppLocale): Promise<IpcResult<null>>

  appQuit(): Promise<IpcResult<null>>
  trayPrefs(): Promise<IpcResult<TrayPrefs>>
  setTrayPrefs(patch: Partial<TrayPrefs>): Promise<IpcResult<TrayPrefs>>
  notificationPrefs(): Promise<IpcResult<NotificationPrefs>>
  setNotificationPrefs(patch: Partial<NotificationPrefs>): Promise<IpcResult<NotificationPrefs>>
  notificationCapabilities(): Promise<IpcResult<NotificationCapabilities>>
  showSystemNotification(payload: SystemNotificationPayload): Promise<IpcResult<{ shown: boolean }>>
  openNotificationSettings(): Promise<IpcResult<{ opened: boolean }>>
  reportRunningTasks(count: number): Promise<IpcResult<null>>
  quitReady(): Promise<IpcResult<null>>
  /** 1093 IX-09：读本轮启动的存档告知（只读、每轮一份；无告知返回 `null`） */
  appStartupNotice(): Promise<IpcResult<StartupNoticeProjection | null>>

  comfyConfigure(endpoint: string): Promise<IpcResult<{ endpoint: string }>>
  comfyProbe(endpoint: string, timeoutMs?: number): Promise<IpcResult<ComfyProbeResult>>
  harnessSkills(): Promise<IpcResult<HarnessSkillDescriptor[]>>
  harnessInvoke(args: HarnessInvokeArguments): Promise<IpcResult<HarnessRunSnapshot>>
  harnessRunGet(runId: string): Promise<IpcResult<HarnessRunSnapshot>>
  harnessRunCancel(runId: string): Promise<IpcResult<HarnessRunSnapshot>>
  llmTest(): Promise<IpcResult<LlmProbeResult>>
  /** 1080：把用户创作要求整理成可填入工作流的提示词 */
  llmPromptOrganize(input: PromptOrganizeInput): Promise<IpcResult<PromptOrganizeResult>>

  /** 1076：用户手动添加的模型连接（密钥只写入，不回读） */
  modelsList(): Promise<IpcResult<ModelState>>
  modelsSave(input: ModelConnectionInput): Promise<IpcResult<ModelState>>
  modelsDelete(id: string): Promise<IpcResult<ModelState>>
  modelsActivate(id: string | null): Promise<IpcResult<ModelState>>
  modelsProbe(request: ModelProbeRequest): Promise<IpcResult<LlmProbeResult>>

  /** 1070：智能体管理与会话内运行 */
  agentsList(): Promise<IpcResult<AgentListResult>>
  agentsRun(params: AgentRunParams): Promise<IpcResult<AgentRunSnapshot>>
  agentsRunGet(agentRunId: string): Promise<IpcResult<AgentRunSnapshot>>
  agentsRunCancel(agentRunId: string): Promise<IpcResult<AgentRunSnapshot>>
  /** 2026-12-02：人工确认门裁决（approve 继续 / reject 终止） */
  agentsRunConfirm(agentRunId: string, decision: 'approve' | 'reject'): Promise<IpcResult<AgentRunSnapshot>>
  /** 2026-12-02：失败/中断运行从第一个未成功步骤续跑 */
  agentsRunResume(agentRunId: string): Promise<IpcResult<AgentRunSnapshot>>
  agentSettingsList(userId: string): Promise<IpcResult<AgentSettingEntry[]>>
  agentSettingsPut(userId: string, agentId: string, enabled: boolean): Promise<IpcResult<null>>
  agentRunsList(userId: string, agentId?: string): Promise<IpcResult<AgentRunRecordSummary[]>>
  onAgentStepEvent(listener: (payload: { agentRunId: string; step: AgentStepSnapshot }) => void): () => void
  /**
   * 1093 I-02：调用级审批决策（`allow-once` / `allow-session` / `reject`）。
   *
   * 返回 `true` = 该 `requestId` 仍在等待并已被本次决策消费；`false` = 请求已失效
   * （窗口重建、重复提交），不会产生第二条决策。
   */
  toolApprovalDecide(
    requestId: string,
    decision: ToolApprovalDecision,
  ): Promise<IpcResult<boolean>>
  /** 1093 I-02：审批请求推送（第 5 条推送通道）；返回退订函数 */
  onToolApprovalEvent(listener: (request: ToolApprovalRequest) => void): () => void

  engineGetConfig(): Promise<IpcResult<ComfyEngineConfig>>
  engineSaveConfig(config: ComfyEngineConfig): Promise<IpcResult<ComfyEngineSaveResult>>
  engineStatus(): Promise<IpcResult<ComfyEngineStatus>>
  engineStart(): Promise<IpcResult<ComfyEngineStatus>>
  engineStop(): Promise<IpcResult<ComfyEngineStatus>>
  engineProbe(): Promise<IpcResult<ComfyEngineStatus>>
  enginePickPath(kind: ComfyEnginePickKind): Promise<IpcResult<string | null>>
  onEngineEvent(listener: (status: ComfyEngineStatus) => void): () => void

  filesPickImages(multiple: boolean): Promise<IpcResult<PickedFile[]>>
  filesSaveImages(suggestedName: string, images: SaveImageEntry[]): Promise<IpcResult<SaveImagesResult>>

  workspaceList(userId: string, includeArchived?: boolean): Promise<IpcResult<WorkspaceRecord[]>>
  workspaceAdd(userId: string): Promise<IpcResult<WorkspaceRecord | null>>
  workspaceUpdate(userId: string, id: string, patch: WorkspacePatch): Promise<IpcResult<WorkspaceRecord>>
  workspaceArchive(userId: string, id: string): Promise<IpcResult<null>>
  workspaceRestore(userId: string, id: string): Promise<IpcResult<null>>
  workspaceEnsureDefault(userId: string, name: string): Promise<IpcResult<WorkspaceRecord>>
  workspaceEnv(userId: string, id: string): Promise<IpcResult<WorkspaceEnvInfo>>
  workspaceOpenFolder(userId: string, id: string): Promise<IpcResult<null>>
  workspaceListDocs(userId: string): Promise<IpcResult<WorkspaceDoc[]>>
  workspacePutDoc(userId: string, doc: WorkspaceDoc): Promise<IpcResult<WorkspaceRecord>>
  sessionList(userId: string): Promise<IpcResult<WorkspaceSessionDoc[]>>
  sessionListAll(userId: string): Promise<IpcResult<WorkspaceSessionDoc[]>>
  sessionPut(doc: WorkspaceSessionDoc): Promise<IpcResult<null>>
  sessionRemove(id: string, userId: string): Promise<IpcResult<null>>
  /**
   * 1093 I-01（评审应修#8）：会话三投影的**唯一**读通道。
   *
   * 原先 `session:events` / `session:plan` / `session:todo` 三条通道各自全表扫 + 全量折叠，
   * 两张卡同屏就是两份重复工作；合并成一条后一次折叠同时给出计划 / 目标 / 清单与 `watermark`，
   * 行数上界由 `SESSION_EVENT_MAX_PER_SESSION` 兜住。事件日志本身不再单独外抛（无消费方）。
   */
  sessionProjection(userId: string, sessionId: string): Promise<IpcResult<SessionProjection>>
  /** 1093 I-05：规划态写入（进入/保存/提交评审/批准/继续规划/退出），返回最新投影。 */
  sessionPlanSet(userId: string, input: SessionPlanSetInput): Promise<IpcResult<SessionProjection>>
  workspaceSaveOutput(args: SaveWorkspaceOutputArgs): Promise<IpcResult<WorkspaceOutputSaved>>

  assetPutThumbnail(dataUrl: string): Promise<IpcResult<ThumbnailPutResult>>
  dataExport(): Promise<IpcResult<DataExportResult>>
  dataImport(): Promise<IpcResult<DataImportResult>>
  dataTidy(): Promise<IpcResult<DataTidyResult>>

  skillList(userId: string): Promise<IpcResult<SkillConfig[]>>
  skillPut(userId: string, skill: SkillConfig): Promise<IpcResult<null>>
  skillListCustom(userId: string): Promise<IpcResult<CustomSkillRecord[]>>
  skillPutCustom(userId: string, skill: CustomSkillRecord): Promise<IpcResult<null>>
  skillDeleteCustom(userId: string, skillId: string): Promise<IpcResult<null>>
  skillPickWorkflow(): Promise<IpcResult<WorkflowFilePick>>
  /** 1093 I-03：内置 + 三类目录根的并集（目录包为权威载体，`custom_skills` 表退为 legacy） */
  skillListPackages(userId: string): Promise<IpcResult<SkillPackageDescriptor[]>>
  /** 1093 I-03：三类根的路径与启停（只读） */
  skillRoots(userId: string): Promise<IpcResult<SkillRootDescriptor[]>>
  skillSetRoot(
    userId: string,
    source: SkillRootSource,
    patch: { enabled?: boolean; path?: string },
  ): Promise<IpcResult<SkillRootDescriptor[]>>
  /** 选择 custom/user 根目录（原生目录对话框）；取消返回 null */
  skillPickRoot(userId: string): Promise<IpcResult<string | null>>
  skillSetPackageEnabled(
    userId: string,
    id: string,
    enabled: boolean,
  ): Promise<IpcResult<SkillPackageDescriptor[]>>
  /** 首次启用可执行包的一次性信任确认；`hash` 必须是当前内容哈希 */
  skillConfirmTrust(
    userId: string,
    id: string,
    hash: string,
  ): Promise<IpcResult<SkillPackageDescriptor[]>>
  /** 撤销信任并停用；再次启用必须重新确认 */
  skillRevokeTrust(userId: string, id: string): Promise<IpcResult<SkillPackageDescriptor[]>>
  /** 技能目录热更新推送（根/包已变化，客户端重新拉取列表即可） */
  onSkillChanged(listener: () => void): () => void

  pluginsList(): Promise<IpcResult<PluginDescriptor[]>>
  pluginsOpenFolder(): Promise<IpcResult<null>>
  appRelaunch(options?: PluginRelaunchOptions): Promise<IpcResult<null>>

  clipboardWriteText(text: string): Promise<IpcResult<{ written: boolean }>>
  externalOpen(url: string): Promise<IpcResult<null>>
}

export const IPC = {
  appInfo: 'app:info',
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowState: 'window:state',
  windowStateEvent: 'window:state-event',
  appCommand: 'app:command',
  appQuit: 'app:quit',
  appQuitReady: 'app:quit-ready',
  appStartupNotice: 'app:startup-notice',
  appTaskCount: 'app:task-count',
  trayPrefs: 'tray:prefs',
  traySetPrefs: 'tray:set-prefs',
  notificationPrefs: 'notifications:prefs',
  notificationSetPrefs: 'notifications:set-prefs',
  notificationCapabilities: 'notifications:capabilities',
  notificationShow: 'notifications:show',
  notificationOpenSettings: 'notifications:open-settings',
  authLoad: 'auth:load',
  authSave: 'auth:save',
  authClear: 'auth:clear',
  workbenchLicenseRefresh: 'workbench-license:refresh',
  workbenchLicenseStatus: 'workbench-license:status',
  appSetLocale: 'app:set-locale',
  comfyConfigure: 'comfy:configure',
  comfyProbe: 'comfy:probe',
  harnessSkills: 'harness:skills',
  harnessInvoke: 'harness:invoke',
  harnessRunGet: 'harness:run-get',
  harnessRunCancel: 'harness:run-cancel',
  llmTest: 'llm:test',
  llmPromptOrganize: 'llm:prompt-organize',
  modelsList: 'models:list',
  modelsSave: 'models:save',
  modelsDelete: 'models:delete',
  modelsActivate: 'models:activate',
  modelsProbe: 'models:probe',
  agentsList: 'agents:list',
  agentsRun: 'agents:run',
  agentsRunGet: 'agents:run-get',
  agentsRunCancel: 'agents:run-cancel',
  agentsRunConfirm: 'agents:run-confirm',
  agentsRunResume: 'agents:run-resume',
  agentSettingsList: 'agents:settings-list',
  agentSettingsPut: 'agents:settings-put',
  agentRunsList: 'agents:runs-list',
  agentStepEvent: 'agents:step-event',
  toolApprovalDecide: 'tool:approval-decide',
  toolApprovalEvent: 'tools:approval-event',
  engineGetConfig: 'engine:get-config',
  engineSaveConfig: 'engine:save-config',
  engineStatus: 'engine:status',
  engineStart: 'engine:start',
  engineStop: 'engine:stop',
  engineProbe: 'engine:probe',
  enginePickPath: 'engine:pick-path',
  engineEvent: 'engine:event',
  filesPickImages: 'files:pick-images',
  filesSaveImages: 'files:save-images',
  workspaceList: 'workspace:list',
  workspaceAdd: 'workspace:add',
  workspaceUpdate: 'workspace:update',
  workspaceArchive: 'workspace:archive',
  workspaceRestore: 'workspace:restore',
  workspaceEnsureDefault: 'workspace:ensure-default',
  workspaceEnv: 'workspace:env',
  workspaceOpenFolder: 'workspace:open-folder',
  workspaceListDocs: 'workspace:list-docs',
  workspacePutDoc: 'workspace:put-doc',
  sessionList: 'session:list',
  sessionListAll: 'session:list-all',
  sessionPut: 'session:put',
  sessionRemove: 'session:remove',
  // 1093 I-01：会话三投影（只读；每次从 `session_events` 折叠，投影不落库）
  sessionProjection: 'session:projection',
  // 1093 I-05：规划态写通道（事件唯一权威，返回重折后的投影）
  sessionPlanSet: 'session:plan-set',
  workspaceSaveOutput: 'workspace:save-output',
  assetPutThumbnail: 'asset:put-thumbnail',
  dataExport: 'data:export',
  dataImport: 'data:import',
  dataTidy: 'data:tidy',
  skillList: 'skill:list',
  skillPut: 'skill:put',
  skillListCustom: 'skill:list-custom',
  skillPutCustom: 'skill:put-custom',
  skillDeleteCustom: 'skill:delete-custom',
  skillPickWorkflow: 'skill:pick-workflow',
  skillListPackages: 'skill:list-packages',
  skillRoots: 'skill:roots',
  skillSetRoot: 'skill:set-root',
  skillPickRoot: 'skill:pick-root',
  skillSetPackageEnabled: 'skill:set-package-enabled',
  skillConfirmTrust: 'skill:trust-confirm',
  skillRevokeTrust: 'skill:trust-revoke',
  skillChangedEvent: 'skill:changed',
  pluginsList: 'plugins:list',
  pluginsOpenFolder: 'plugins:open-folder',
  appRelaunch: 'app:relaunch',
  clipboardWriteText: 'clipboard:write-text',
  externalOpen: 'external:open',
  // 1097 第 14 轮：外部确认（MCP 等非应用内来源）的等待形态偏好。写在字面量末尾而不上移到
  // `notification*` 那一族旁边：原理由是 `docs/test-report.md` 在本文件若干处钉了行锚（该台账
  // 2026-12-11 已清理出仓，`git log --oneline -- docs/test-report.md` 可回溯），现保持形制不插行。
  confirmPrefs: 'confirm:prefs',
  confirmSetPrefs: 'confirm:set-prefs',
  // 1097 第 18a 轮：外部技能链的确认形态镜像位（宿主进程内位，写侧单通道）。
  // 同样写在字面量末尾：上方几枚通道键曾被文档行锚钉住（台账已清理出仓），保持形制不插行。
  externalConfirmPolicySet: 'confirm:set-external-policy',
} as const

/**
 * 1097 第 14 轮：外部确认的等待形态（`externalConfirmWait`）。
 *
 * 事实源场景：`host/src/main/bindings/confirm-native.ts` 对 MCP 等非应用内来源弹 OS 原生确认框。
 * 1093 起整框有界（到点 `cancelled`），HEAD 那版是无上限永等；两种形态各有代价——
 * 有界会让长时间离开的用户丢一次确认，永等会把宿主队列占住。本批把它交给用户选。
 *
 * 本块刻意写在文件末尾，`DesktopBridge` 用接口合并（declaration merging）扩两枚方法：
 * 上方 `:483-485` 一带有文档行锚，在接口原处插行会把锚搬红。
 */
export const EXTERNAL_CONFIRM_WAITS = ['never', '5m', '2m'] as const

export type ExternalConfirmWait = (typeof EXTERNAL_CONFIRM_WAITS)[number]

/** 默认档与工具审批 `APPROVAL_WAIT_MS` 同量级（5 分钟）；常量各归各面，刻意不共享 */
export const DEFAULT_EXTERNAL_CONFIRM_WAIT: ExternalConfirmWait = '5m'

export interface ConfirmPrefs {
  externalConfirmWait: ExternalConfirmWait
}

export const DEFAULT_CONFIRM_PREFS: ConfirmPrefs = { externalConfirmWait: DEFAULT_EXTERNAL_CONFIRM_WAIT }

export function isExternalConfirmWait(value: unknown): value is ExternalConfirmWait {
  return typeof value === 'string' && (EXTERNAL_CONFIRM_WAITS as readonly string[]).includes(value)
}

/** 合并后的桥面：新增两枚方法，不动上方 `DesktopBridge` 原声明的行位 */
export interface DesktopBridge {
  confirmPrefs(): Promise<IpcResult<ConfirmPrefs>>
  setConfirmPrefs(patch: Partial<ConfirmPrefs>): Promise<IpcResult<ConfirmPrefs>>
}

/**
 * 1097 第 18a 轮：外部技能链（MCP 等非应用内来源）的确认形态位。
 *
 * 事实源场景：这条链的载荷里没有会话 id——`packages/harness-runtime/src/mcp.ts` 的
 * `HarnessRequestContext` 只有 `client / protocolVersion / signal`，故渲染层解析出的策略覆盖
 * 无处随载荷进宿主；而它弹的是 OS 原生框（`host/src/main/bindings/confirm-native.ts:23` 之后
 * 的分支），主窗口被 disable、无人应答即挂死。本批的取档路径是一枚**只活在本机进程内**的宿主位，
 * 由渲染层档位写侧推送。三条形状约束：
 * ① 值集仍是既有 `ToolPolicy` 的两枚子集（不抬枚举、不新增策略值，`policyReason` 沿用运行载荷那一族）；
 * ② 缺省 `ask` = 逐次确认 = 冷启动、推送失败与复位三处的共同形态，与接线前一字不差；
 *    宿主只认表内值，非法值整对丢回缺省 ⇒ 界面上不存在「半个覆盖」；
 * ③ 不落盘：不写 `confirm-prefs.json`（那枚文件是等待形态偏好，与本位无关）、不进 DB、不抬
 *    `SCHEMA_VERSION`——「档位不落盘」是已签口径（`AGENTS.md` 红线 + `docs/CONTRACTS.md` 首段）。
 *
 * 通道名与本块字段名刻意不含档名串：协议包出现档名 = 词表越界，由
 * `apps/desktop/tests/renderer/protocol-auth-tier-terms.test.ts` 读源码拦。本块写在文件末尾并用
 * 接口合并扩 `DesktopBridge`：上方有文档行锚，中间插行会把锚搬红。
 */
export const EXTERNAL_CONFIRM_POLICIES = ['ask', 'allow'] as const

export type ExternalConfirmPolicyValue = (typeof EXTERNAL_CONFIRM_POLICIES)[number]

export interface ExternalConfirmPolicy {
  policyOverride: ExternalConfirmPolicyValue
  /** 覆盖的可读原因位，只认机器码形状（绝对路径 / 自由文本 / 凭据由此挡在协议面之外） */
  policyReason?: string
}

/** 缺省形态 = 逐次确认：冷启动时宿主位就是它，渲染层推不推都不改变既有行为 */
export const DEFAULT_EXTERNAL_CONFIRM_POLICY: ExternalConfirmPolicy = { policyOverride: 'ask' }

export function isExternalConfirmPolicyValue(value: unknown): value is ExternalConfirmPolicyValue {
  return typeof value === 'string' && (EXTERNAL_CONFIRM_POLICIES as readonly string[]).includes(value)
}

/** 桥面第二增补块：外部链免应答位只有写侧一枚方法（读侧不经协议，宿主现取） */
export interface DesktopBridge {
  setExternalConfirmPolicy(value: ExternalConfirmPolicy | null): Promise<IpcResult<null>>
}

