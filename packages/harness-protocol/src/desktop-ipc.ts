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
  WorkflowFilePick,
  WorkspaceDoc,
  WorkspaceModeId,
  WorkspacePatch,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from '@spaceforge/harness-domain'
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

/** 1070：智能体启停设置条目（按账号持久化） */
export interface AgentSettingEntry {
  agentId: string
  enabled: boolean
  updatedAt: number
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

/** 1080：会话内提示词整理请求（宿主 LLM 网关执行，渲染层不持密钥） */
export interface PromptOrganizeInput {
  /** 用户原始创作要求，1–100000 字符 */
  text: string
  /** 当前技能，仅用于整理口径提示 */
  mode: WorkspaceModeId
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
  pluginsList: 'plugins:list',
  pluginsOpenFolder: 'plugins:open-folder',
  appRelaunch: 'app:relaunch',
  clipboardWriteText: 'clipboard:write-text',
  externalOpen: 'external:open',
} as const
