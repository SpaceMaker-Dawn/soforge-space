import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { IPC } from '../shared/ipc'
import type {
  AppCommand,
  AuthSession,
  ComfyEngineStatus,
  ComfyEvent,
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
  reportRunningTasks: (count) => ipcRenderer.invoke(IPC.appTaskCount, count),
  quitReady: () => ipcRenderer.invoke(IPC.appQuitReady),

  comfyConfigure: (endpoint) => ipcRenderer.invoke(IPC.comfyConfigure, endpoint),
  comfyProbe: (endpoint, timeoutMs) => ipcRenderer.invoke(IPC.comfyProbe, endpoint, timeoutMs),
  comfyUpload: (endpoint, filename, mimeType, bytes) =>
    ipcRenderer.invoke(IPC.comfyUpload, endpoint, filename, mimeType, bytes),
  comfyQueue: (endpoint, workflow, clientId) =>
    ipcRenderer.invoke(IPC.comfyQueue, endpoint, workflow, clientId),
  comfyConnect: (endpoint, clientId) => ipcRenderer.invoke(IPC.comfyConnect, endpoint, clientId),
  comfyDisconnect: (clientId) => ipcRenderer.invoke(IPC.comfyDisconnect, clientId),
  comfyStop: (endpoint, promptId) => ipcRenderer.invoke(IPC.comfyStop, endpoint, promptId),
  comfyHistory: (endpoint, promptId) => ipcRenderer.invoke(IPC.comfyHistory, endpoint, promptId),
  comfyQueueState: (endpoint, promptId) =>
    ipcRenderer.invoke(IPC.comfyQueueState, endpoint, promptId),
  harnessSkills: () => ipcRenderer.invoke(IPC.harnessSkills),
  harnessInvoke: (args) => ipcRenderer.invoke(IPC.harnessInvoke, args),
  harnessRunGet: (runId) => ipcRenderer.invoke(IPC.harnessRunGet, runId),
  harnessRunCancel: (runId) => ipcRenderer.invoke(IPC.harnessRunCancel, runId),
  onComfyEvent: (listener) => {
    const handler = (_event: IpcRendererEvent, payload: ComfyEvent) => listener(payload)
    ipcRenderer.on(IPC.comfyEvent, handler)
    return () => ipcRenderer.removeListener(IPC.comfyEvent, handler)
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
