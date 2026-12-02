import { contextBridge, ipcRenderer, webFrame } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { IPC } from '../shared/ipc'
import { normalizePublicAppConfig, type PublicAppConfig } from '../shared/config'
import type {
  AppCommand,
  AuthSession,
  ComfyEngineStatus,
  DesktopBridge,
  WindowState,
} from '../shared/ipc'

const bridge: DesktopBridge = {
  info: () => ipcRenderer.invoke(IPC.appInfo),
  windowMinimize: () => ipcRenderer.invoke(IPC.windowMinimize),
  windowToggleMaximize: () => ipcRenderer.invoke(IPC.windowToggleMaximize),
  windowClose: () => ipcRenderer.invoke(IPC.windowClose),
  windowState: () => ipcRenderer.invoke(IPC.windowState),
  onWindowState: (listener) => {
    const handler = (_event: IpcRendererEvent, state: WindowState) => listener(state)
    ipcRenderer.on(IPC.windowStateEvent, handler)
    return () => ipcRenderer.removeListener(IPC.windowStateEvent, handler)
  },
  onCommand: (listener) => {
    const handler = (_event: IpcRendererEvent, command: AppCommand) => listener(command)
    ipcRenderer.on(IPC.appCommand, handler)
    return () => ipcRenderer.removeListener(IPC.appCommand, handler)
  },
  setUiScale: (factor) => {
    if (typeof factor === 'number' && Number.isFinite(factor) && factor > 0) {
      webFrame.setZoomFactor(factor)
    }
  },

  authLoad: () => ipcRenderer.invoke(IPC.authLoad),
  authSave: (session: AuthSession, persist?: boolean) =>
    ipcRenderer.invoke(IPC.authSave, session, persist),
  authClear: () => ipcRenderer.invoke(IPC.authClear),
  workbenchLicenseRefresh: () => ipcRenderer.invoke(IPC.workbenchLicenseRefresh),
  workbenchLicenseStatus: () => ipcRenderer.invoke(IPC.workbenchLicenseStatus),

  setLocale: (locale) => ipcRenderer.invoke(IPC.appSetLocale, locale),

  appQuit: () => ipcRenderer.invoke(IPC.appQuit),
  trayPrefs: () => ipcRenderer.invoke(IPC.trayPrefs),
  setTrayPrefs: (patch) => ipcRenderer.invoke(IPC.traySetPrefs, patch),
  notificationPrefs: () => ipcRenderer.invoke(IPC.notificationPrefs),
  setNotificationPrefs: (patch) => ipcRenderer.invoke(IPC.notificationSetPrefs, patch),
  notificationCapabilities: () => ipcRenderer.invoke(IPC.notificationCapabilities),
  showSystemNotification: (payload) => ipcRenderer.invoke(IPC.notificationShow, payload),
  openNotificationSettings: () => ipcRenderer.invoke(IPC.notificationOpenSettings),
  reportRunningTasks: (count) => ipcRenderer.invoke(IPC.appTaskCount, count),
  quitReady: () => ipcRenderer.invoke(IPC.appQuitReady),

  comfyConfigure: (endpoint) => ipcRenderer.invoke(IPC.comfyConfigure, endpoint),
  comfyProbe: (endpoint, timeoutMs) => ipcRenderer.invoke(IPC.comfyProbe, endpoint, timeoutMs),
  harnessSkills: () => ipcRenderer.invoke(IPC.harnessSkills),
  harnessInvoke: (args) => ipcRenderer.invoke(IPC.harnessInvoke, args),
  harnessRunGet: (runId) => ipcRenderer.invoke(IPC.harnessRunGet, runId),
  harnessRunCancel: (runId) => ipcRenderer.invoke(IPC.harnessRunCancel, runId),
  llmTest: () => ipcRenderer.invoke(IPC.llmTest),
  llmPromptOrganize: (input) => ipcRenderer.invoke(IPC.llmPromptOrganize, input),
  modelsList: () => ipcRenderer.invoke(IPC.modelsList),
  modelsSave: (input) => ipcRenderer.invoke(IPC.modelsSave, input),
  modelsDelete: (id) => ipcRenderer.invoke(IPC.modelsDelete, id),
  modelsActivate: (id) => ipcRenderer.invoke(IPC.modelsActivate, id),
  modelsProbe: (request) => ipcRenderer.invoke(IPC.modelsProbe, request),

  agentsList: () => ipcRenderer.invoke(IPC.agentsList),
  agentsRun: (params) => ipcRenderer.invoke(IPC.agentsRun, params),
  agentsRunGet: (agentRunId) => ipcRenderer.invoke(IPC.agentsRunGet, agentRunId),
  agentsRunCancel: (agentRunId) => ipcRenderer.invoke(IPC.agentsRunCancel, agentRunId),
  agentsRunConfirm: (agentRunId, decision) => ipcRenderer.invoke(IPC.agentsRunConfirm, agentRunId, decision),
  agentsRunResume: (agentRunId) => ipcRenderer.invoke(IPC.agentsRunResume, agentRunId),
  agentSettingsList: (userId) => ipcRenderer.invoke(IPC.agentSettingsList, userId),
  agentSettingsPut: (userId, agentId, enabled) => ipcRenderer.invoke(IPC.agentSettingsPut, userId, agentId, enabled),
  agentRunsList: (userId, agentId) => ipcRenderer.invoke(IPC.agentRunsList, userId, agentId),
  onAgentStepEvent: (listener) => {
    const handler = (_event: IpcRendererEvent, payload: { agentRunId: string; step: unknown }) => listener(payload as never)
    ipcRenderer.on(IPC.agentStepEvent, handler)
    return () => ipcRenderer.removeListener(IPC.agentStepEvent, handler)
  },

  engineGetConfig: () => ipcRenderer.invoke(IPC.engineGetConfig),
  engineSaveConfig: (config) => ipcRenderer.invoke(IPC.engineSaveConfig, config),
  engineStatus: () => ipcRenderer.invoke(IPC.engineStatus),
  engineStart: () => ipcRenderer.invoke(IPC.engineStart),
  engineStop: () => ipcRenderer.invoke(IPC.engineStop),
  engineProbe: () => ipcRenderer.invoke(IPC.engineProbe),
  enginePickPath: (kind) => ipcRenderer.invoke(IPC.enginePickPath, kind),
  onEngineEvent: (listener) => {
    const handler = (_event: IpcRendererEvent, payload: ComfyEngineStatus) => listener(payload)
    ipcRenderer.on(IPC.engineEvent, handler)
    return () => ipcRenderer.removeListener(IPC.engineEvent, handler)
  },

  filesPickImages: (multiple) => ipcRenderer.invoke(IPC.filesPickImages, multiple),
  filesSaveImages: (suggestedName, images) =>
    ipcRenderer.invoke(IPC.filesSaveImages, suggestedName, images),

  workspaceList: (userId, includeArchived) => ipcRenderer.invoke(IPC.workspaceList, userId, includeArchived),
  workspaceAdd: (userId) => ipcRenderer.invoke(IPC.workspaceAdd, userId),
  workspaceUpdate: (userId, id, patch) => ipcRenderer.invoke(IPC.workspaceUpdate, userId, id, patch),
  workspaceArchive: (userId, id) => ipcRenderer.invoke(IPC.workspaceArchive, userId, id),
  workspaceRestore: (userId, id) => ipcRenderer.invoke(IPC.workspaceRestore, userId, id),
  workspaceEnsureDefault: (userId, name) => ipcRenderer.invoke(IPC.workspaceEnsureDefault, userId, name),
  workspaceEnv: (userId, id) => ipcRenderer.invoke(IPC.workspaceEnv, userId, id),
  workspaceOpenFolder: (userId, id) => ipcRenderer.invoke(IPC.workspaceOpenFolder, userId, id),
  workspaceListDocs: (userId) => ipcRenderer.invoke(IPC.workspaceListDocs, userId),
  workspacePutDoc: (userId, doc) => ipcRenderer.invoke(IPC.workspacePutDoc, userId, doc),
  sessionList: (userId) => ipcRenderer.invoke(IPC.sessionList, userId),
  sessionListAll: (userId) => ipcRenderer.invoke(IPC.sessionListAll, userId),
  sessionPut: (doc) => ipcRenderer.invoke(IPC.sessionPut, doc),
  sessionRemove: (id, userId) => ipcRenderer.invoke(IPC.sessionRemove, id, userId),
  workspaceSaveOutput: (args) => ipcRenderer.invoke(IPC.workspaceSaveOutput, args),
  skillList: (userId) => ipcRenderer.invoke(IPC.skillList, userId),
  skillPut: (userId, skill) => ipcRenderer.invoke(IPC.skillPut, userId, skill),
  skillListCustom: (userId) => ipcRenderer.invoke(IPC.skillListCustom, userId),
  skillPutCustom: (userId, skill) => ipcRenderer.invoke(IPC.skillPutCustom, userId, skill),
  skillDeleteCustom: (userId, skillId) => ipcRenderer.invoke(IPC.skillDeleteCustom, userId, skillId),
  skillPickWorkflow: () => ipcRenderer.invoke(IPC.skillPickWorkflow),
  pluginsList: () => ipcRenderer.invoke(IPC.pluginsList),
  pluginsOpenFolder: () => ipcRenderer.invoke(IPC.pluginsOpenFolder),
  appRelaunch: (options) => ipcRenderer.invoke(IPC.appRelaunch, options),
  assetPutThumbnail: (dataUrl) => ipcRenderer.invoke(IPC.assetPutThumbnail, dataUrl),
  dataExport: () => ipcRenderer.invoke(IPC.dataExport),
  dataImport: () => ipcRenderer.invoke(IPC.dataImport),
  dataTidy: () => ipcRenderer.invoke(IPC.dataTidy),

  clipboardWriteText: (text) => ipcRenderer.invoke(IPC.clipboardWriteText, text),
  externalOpen: (url) => ipcRenderer.invoke(IPC.externalOpen, url),
}

contextBridge.exposeInMainWorld('spaceforgeDesktop', bridge)

/**
 * 主进程经 additionalArguments 注入的公共配置（已剥离密钥与 dev 段）。
 * 缺失或格式非法时回落内置默认；解析失败不阻断 preload 其余桥接。
 */
function injectedPublicConfig(): PublicAppConfig {
  try {
    const flag = process.argv.find((value) => value.startsWith('--sf-config='))
    if (!flag) return normalizePublicAppConfig(null)
    return normalizePublicAppConfig(JSON.parse(decodeURIComponent(flag.slice('--sf-config='.length))))
  } catch {
    return normalizePublicAppConfig(null)
  }
}

contextBridge.exposeInMainWorld('sfConfig', injectedPublicConfig())
