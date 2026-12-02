import type {
  AppCommand,
  AppInfo,
  ComfyEngineConfig,
  ComfyEnginePickKind,
  ComfyEngineSaveResult,
  ComfyEngineStatus,
  ComfyImageRef,
  ComfyProbeResult,
  DataExportResult,
  DataImportResult,
  DataTidyResult,
  IpcResult,
  LlmProbeResult,
  ModelConnectionInput,
  ModelProbeRequest,
  NotificationCapabilities,
  NotificationPrefs,
  ModelState,
  PromptOrganizeInput,
  PromptOrganizeResult,
  SaveImageEntry,
  SaveImagesResult,
  SystemNotificationPayload,
  ThumbnailPutResult,
  TrayPrefs,
  WindowState,
  WorkspaceEnvInfo,
  WorkspaceOutputSaved,
  WorkbenchLicenseStatus,
} from '@desktop/shared/ipc'
import type {
  CustomSkillRecord,
  SkillConfig,
  WorkflowFilePick,
  WorkspaceDoc,
  WorkspacePatch,
  WorkspaceRecord,
} from '@desktop/shared/workspace'
import { callBridge, requireDesktopBridge } from '@/runtime/adapters/electron/bridge'
import { filesService } from '@/runtime/services/files'
import { platformService } from '@/runtime/services/platform'

export function hasDesktopBridge(): boolean {
  return platformService.available
}

export function appInfo(): Promise<AppInfo> {
  return platformService.appInfo()
}

export function windowState(): Promise<WindowState> {
  return platformService.windowState()
}

export function onWindowState(listener: (state: WindowState) => void): () => void {
  return platformService.onWindowState(listener)
}

export function onAppCommand(listener: (command: AppCommand) => void): () => void {
  return platformService.onAppCommand(listener)
}

export function minimizeWindow(): Promise<void> {
  return platformService.minimizeWindow()
}

export function toggleMaximizeWindow(): Promise<WindowState> {
  return platformService.toggleMaximizeWindow()
}

export function closeWindow(): Promise<void> {
  return platformService.closeWindow()
}

export function appQuit(): Promise<boolean> {
  return platformService.appQuit()
}

export function trayPrefs(): Promise<TrayPrefs> {
  return platformService.trayPrefs()
}

export function setTrayPrefs(patch: Partial<TrayPrefs>): Promise<TrayPrefs> {
  return platformService.setTrayPrefs(patch)
}

export function notificationPrefs(): Promise<NotificationPrefs> {
  return platformService.notificationPrefs()
}

export function setNotificationPrefs(patch: Partial<NotificationPrefs>): Promise<NotificationPrefs> {
  return platformService.setNotificationPrefs(patch)
}

export function notificationCapabilities(): Promise<NotificationCapabilities> {
  return platformService.notificationCapabilities()
}

export function showSystemNotification(payload: SystemNotificationPayload): Promise<boolean> {
  return platformService.showSystemNotification(payload)
}

export function openNotificationSettings(): Promise<boolean> {
  return platformService.openNotificationSettings()
}

export function reportRunningTasks(count: number): Promise<void> {
  return platformService.reportRunningTasks(count)
}

export function quitReady(): Promise<void> {
  return platformService.quitReady()
}

export function refreshWorkbenchLicense(): Promise<WorkbenchLicenseStatus> {
  return callBridge((bridge) => bridge.workbenchLicenseRefresh())
}

export function workbenchLicenseStatus(): Promise<WorkbenchLicenseStatus> {
  return callBridge((bridge) => bridge.workbenchLicenseStatus())
}

export function writeClipboard(text: string): Promise<void> {
  return filesService.writeClipboard(text)
}

export function openExternal(url: string): Promise<void> {
  return platformService.openExternal(url)
}

export function pickImageFiles(multiple = false): Promise<File[]> {
  return filesService.pickImageFiles(multiple)
}

export async function saveImageUrls(
  suggestedName: string,
  urls: string[],
): Promise<SaveImagesResult> {
  const images: SaveImageEntry[] = []
  for (const [index, url] of urls.entries()) {
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`图片读取失败（HTTP ${response.status}）`)
    const bytes = await response.arrayBuffer()
    const suffix = urls.length > 1 ? `-${String(index + 1).padStart(2, '0')}` : ''
    images.push({ name: `${suggestedName}${suffix}.png`, bytes })
  }
  return filesService.saveImages(suggestedName, images)
}

export function listWorkspaces(userId: string, includeArchived = false): Promise<WorkspaceRecord[]> {
  return callBridge((bridge) => bridge.workspaceList(userId, includeArchived))
}

export function addWorkspace(userId: string): Promise<WorkspaceRecord | null> {
  return callBridge((bridge) => bridge.workspaceAdd(userId))
}

export function updateWorkspace(
  userId: string,
  id: string,
  patch: WorkspacePatch,
): Promise<WorkspaceRecord> {
  return callBridge((bridge) => bridge.workspaceUpdate(userId, id, patch))
}

export function ensureDefaultWorkspace(userId: string, name: string): Promise<WorkspaceRecord> {
  return callBridge((bridge) => bridge.workspaceEnsureDefault(userId, name))
}

export function readWorkspaceEnv(userId: string, id: string): Promise<WorkspaceEnvInfo> {
  return callBridge((bridge) => bridge.workspaceEnv(userId, id))
}

export async function openWorkspaceFolder(userId: string, id: string): Promise<void> {
  await callBridge((bridge) => bridge.workspaceOpenFolder(userId, id))
}

export function listWorkspaceDocs(userId: string): Promise<WorkspaceDoc[]> {
  return callBridge((bridge) => bridge.workspaceListDocs(userId))
}

export function putWorkspaceDoc(userId: string, doc: WorkspaceDoc): Promise<WorkspaceRecord> {
  return callBridge((bridge) => bridge.workspacePutDoc(userId, doc))
}

export async function archiveWorkspace(userId: string, id: string): Promise<void> {
  await callBridge((bridge) => bridge.workspaceArchive(userId, id))
}

export async function restoreWorkspace(userId: string, id: string): Promise<void> {
  await callBridge((bridge) => bridge.workspaceRestore(userId, id))
}

export function saveWorkspaceOutput(args: {
  workspaceId: string
  sessionId: string
  endpoint: string
  image: ComfyImageRef
  name: string
}): Promise<WorkspaceOutputSaved> {
  return callBridge((bridge) => bridge.workspaceSaveOutput(args))
}

export function listSkills(userId: string): Promise<SkillConfig[]> {
  return callBridge((bridge) => bridge.skillList(userId))
}

export async function putSkill(userId: string, skill: SkillConfig): Promise<void> {
  await callBridge((bridge) => bridge.skillPut(userId, skill))
}

export function listCustomSkills(userId: string): Promise<CustomSkillRecord[]> {
  return callBridge((bridge) => bridge.skillListCustom(userId))
}

export async function putCustomSkill(userId: string, skill: CustomSkillRecord): Promise<void> {
  await callBridge((bridge) => bridge.skillPutCustom(userId, skill))
}

export async function deleteCustomSkill(userId: string, skillId: string): Promise<void> {
  await callBridge((bridge) => bridge.skillDeleteCustom(userId, skillId))
}

export function pickWorkflowFile(): Promise<WorkflowFilePick> {
  return filesService.pickWorkflowFile()
}

export function putThumbnail(dataUrl: string): Promise<ThumbnailPutResult> {
  return callBridge((bridge) => bridge.assetPutThumbnail(dataUrl))
}

export function exportArchive(): Promise<DataExportResult> {
  return callBridge((bridge) => bridge.dataExport())
}

export function importArchive(): Promise<DataImportResult> {
  return callBridge((bridge) => bridge.dataImport())
}

export function tidyArchive(): Promise<DataTidyResult> {
  return callBridge((bridge) => bridge.dataTidy())
}

export function configureComfyEndpoint(endpoint: string): Promise<string> {
  return callBridge((bridge) => bridge.comfyConfigure(endpoint)).then((result) => result.endpoint)
}

export function probeComfyEndpoint(endpoint: string, timeoutMs?: number): Promise<ComfyProbeResult> {
  return callBridge((bridge) => bridge.comfyProbe(endpoint, timeoutMs))
}

export function testLlmConnection(): Promise<LlmProbeResult> {
  return callBridge((bridge) => bridge.llmTest())
}

/** 1080：保留 IpcResult 原样，供草稿卡片区分 not_configured 等降级分支 */
export async function organizePromptDraft(input: PromptOrganizeInput): Promise<IpcResult<PromptOrganizeResult>> {
  const bridge = requireDesktopBridge()
  return bridge.llmPromptOrganize(input)
}

export function listModelConnections(): Promise<ModelState> {
  return callBridge((bridge) => bridge.modelsList())
}

export function saveModelConnection(input: ModelConnectionInput): Promise<ModelState> {
  return callBridge((bridge) => bridge.modelsSave(input))
}

export function deleteModelConnection(id: string): Promise<ModelState> {
  return callBridge((bridge) => bridge.modelsDelete(id))
}

export function activateModelConnection(id: string | null): Promise<ModelState> {
  return callBridge((bridge) => bridge.modelsActivate(id))
}

export function probeModelConnection(request: ModelProbeRequest): Promise<LlmProbeResult> {
  return callBridge((bridge) => bridge.modelsProbe(request))
}

export function getEngineConfig(): Promise<ComfyEngineConfig> {
  return callBridge((bridge) => bridge.engineGetConfig())
}

export function saveEngineConfig(config: ComfyEngineConfig): Promise<ComfyEngineSaveResult> {
  return callBridge((bridge) => bridge.engineSaveConfig(config))
}

export function getEngineStatus(): Promise<ComfyEngineStatus> {
  return callBridge((bridge) => bridge.engineStatus())
}

export function startComfyEngine(): Promise<ComfyEngineStatus> {
  return callBridge((bridge) => bridge.engineStart())
}

export function stopComfyEngine(): Promise<ComfyEngineStatus> {
  return callBridge((bridge) => bridge.engineStop())
}

export function probeComfyEngine(): Promise<ComfyEngineStatus> {
  return callBridge((bridge) => bridge.engineProbe())
}

export function pickEnginePath(kind: ComfyEnginePickKind): Promise<string | null> {
  return callBridge((bridge) => bridge.enginePickPath(kind))
}

export function onEngineEvent(listener: (status: ComfyEngineStatus) => void): () => void {
  return requireDesktopBridge().onEngineEvent(listener)
}
