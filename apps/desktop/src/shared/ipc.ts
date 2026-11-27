import type {
  ComfyEngineConfig,
  ComfyEnginePickKind,
  ComfyEngineSaveResult,
  ComfyEngineStatus,
} from './engine'
import type {
  CustomSkillRecord,
  SkillConfig,
  WorkflowFilePick,
  WorkspaceDoc,
  WorkspacePatch,
  WorkspaceRecord,
  WorkspaceSessionDoc,
} from './workspace'

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } }

export interface HarnessSkillParameter {
  id: string
  kind: 'number' | 'text' | 'boolean' | 'image'
  label: string
  min?: number
  max?: number
  step?: number
  suggestions?: string[]
}

export interface HarnessSkillDescriptor {
  skillId: string
  kind: 'builtin' | 'custom'
  name: string
  description: string
  acceptsReference: boolean
  parameters: HarnessSkillParameter[]
}

export interface HarnessImageResult {
  index: number
  filename: string
  subfolder: string
  type: string
  mimeType: string
  url: string
}

export type HarnessRunStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'

export interface HarnessRunSnapshot {
  runId: string
  skillId: string
  status: HarnessRunStatus
  progress: number
  step: number
  steps: number
  stage?: 'upload' | 'generate' | 'main' | 'turnaround' | 'breakdown'
  stageIndex?: number
  promptId?: string
  images: HarnessImageResult[]
  error?: { code: string; message: string }
}

export interface HarnessInvokeArguments {
  skillId: string
  prompt: string
  negativePrompt?: string
  count?: number
  ratio?: string
  seed?: string
  steps?: number
  cfg?: number
  reference?: { name: string; mimeType: string; dataBase64: string }
  params?: Record<string, number | string | boolean>
  stagePrompts?: Record<string, { positive?: string; negative?: string }>
  stageSampling?: Record<string, {
    steps: number
    cfg: number
    seed?: number
    width?: number
    height?: number
    sampler?: string
    scheduler?: string
    denoise?: number
  }>
  skillConfig?: {
    steps?: number
    cfg?: number
    seed?: number | null
    width?: number
    height?: number
    sampler?: string
    scheduler?: string
    denoise?: number
  }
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

export interface TrayPrefs {
  closeToTray: boolean
}

export interface AuthUser {
  id: string
  email: string
  nickname: string
  avatarUrl: string
  role: string
  levelCode: string
  vipLevel: string
  /** VIP 到期时间（毫秒）；0 表示永久有效。 */
  vipExpireAt: number
}

export interface AuthSession {
  token: string
  refreshToken: string
  expiresAt: number
  user: AuthUser
}

export interface AuthLoadResult {
  session: AuthSession | null
  persisted: boolean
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


export interface ComfyProbeResult {
  online: boolean
  latencyMs: number
  status?: string
}

export interface ComfyImageRef {
  filename: string
  subfolder?: string
  type?: string
}

export interface ComfyQueueResult {
  promptId: string
  number: number
}

export interface ComfyStopResult {
  interrupted: boolean
  removed: boolean
}

export interface ComfyQueueSnapshot {
  running: boolean
  pending: boolean
}

export interface ComfyEvent {
  clientId: string
  type: string
  data: unknown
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
} from './engine'

export interface PickedFile {
  name: string
  mimeType: string
  bytes: ArrayBuffer
}

export interface SaveImageEntry {
  name: string
  bytes: ArrayBuffer
}

export interface SaveImagesResult {
  saved: boolean
  canceled: boolean
  directory?: string
}

export interface SaveWorkspaceOutputArgs {
  workspaceId: string
  sessionId: string
  endpoint: string
  image: ComfyImageRef
  name: string
}

export interface WorkspaceOutputSaved {
  workspaceId: string
  relPath: string
}

export interface ThumbnailPutResult {
  ref: string
  bytes: number
  reused: boolean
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

export interface DesktopBridge {
  info(): Promise<IpcResult<AppInfo>>
  windowMinimize(): Promise<IpcResult<null>>
  windowToggleMaximize(): Promise<IpcResult<WindowState>>
  windowClose(): Promise<IpcResult<null>>
  windowState(): Promise<IpcResult<WindowState>>
  onWindowState(listener: (state: WindowState) => void): () => void
  onCommand(listener: (command: AppCommand) => void): () => void

  authLoad(): Promise<IpcResult<AuthLoadResult>>
  authSave(session: AuthSession, persist?: boolean): Promise<IpcResult<AuthSaveResult>>
  authClear(): Promise<IpcResult<null>>
  workbenchLicenseRefresh(): Promise<IpcResult<WorkbenchLicenseStatus>>
  workbenchLicenseStatus(): Promise<IpcResult<WorkbenchLicenseStatus>>

  setLocale(locale: AppLocale): Promise<IpcResult<null>>

  appQuit(): Promise<IpcResult<null>>
  trayPrefs(): Promise<IpcResult<TrayPrefs>>
  setTrayPrefs(patch: Partial<TrayPrefs>): Promise<IpcResult<TrayPrefs>>
  reportRunningTasks(count: number): Promise<IpcResult<null>>
  quitReady(): Promise<IpcResult<null>>

  comfyConfigure(endpoint: string): Promise<IpcResult<{ endpoint: string }>>
  comfyProbe(endpoint: string, timeoutMs?: number): Promise<IpcResult<ComfyProbeResult>>
  comfyUpload(endpoint: string, filename: string, mimeType: string, bytes: ArrayBuffer): Promise<IpcResult<ComfyImageRef>>
  comfyQueue(endpoint: string, workflow: unknown, clientId: string): Promise<IpcResult<ComfyQueueResult>>
  comfyConnect(endpoint: string, clientId: string): Promise<IpcResult<null>>
  comfyDisconnect(clientId: string): Promise<IpcResult<null>>
  comfyStop(endpoint: string, promptId: string): Promise<IpcResult<ComfyStopResult>>
  comfyHistory(endpoint: string, promptId: string): Promise<IpcResult<unknown>>
  comfyQueueState(endpoint: string, promptId: string): Promise<IpcResult<ComfyQueueSnapshot>>
  harnessSkills(): Promise<IpcResult<HarnessSkillDescriptor[]>>
  harnessInvoke(args: HarnessInvokeArguments): Promise<IpcResult<HarnessRunSnapshot>>
  harnessRunGet(runId: string): Promise<IpcResult<HarnessRunSnapshot>>
  harnessRunCancel(runId: string): Promise<IpcResult<HarnessRunSnapshot>>
  onComfyEvent(listener: (event: ComfyEvent) => void): () => void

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
  authLoad: 'auth:load',
  authSave: 'auth:save',
  authClear: 'auth:clear',
  workbenchLicenseRefresh: 'workbench-license:refresh',
  workbenchLicenseStatus: 'workbench-license:status',
  appSetLocale: 'app:set-locale',
  comfyConfigure: 'comfy:configure',
  comfyProbe: 'comfy:probe',
  comfyUpload: 'comfy:upload',
  comfyQueue: 'comfy:queue',
  comfyConnect: 'comfy:connect',
  comfyDisconnect: 'comfy:disconnect',
  comfyStop: 'comfy:stop',
  comfyHistory: 'comfy:history',
  comfyQueueState: 'comfy:queue-state',
  comfyEvent: 'comfy:event',
  harnessSkills: 'harness:skills',
  harnessInvoke: 'harness:invoke',
  harnessRunGet: 'harness:run-get',
  harnessRunCancel: 'harness:run-cancel',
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
