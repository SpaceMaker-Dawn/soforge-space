import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, normalize, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, net, protocol, screen, safeStorage, session, shell } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'
import { AuthStore } from './auth-store'
import { WorkbenchLicenseManager, desktopApiBase } from './workbench-license'
import { ComfyBridge } from './comfy'
import { EngineManager } from './engine-manager'
import { HarnessStore } from './harness-store'
import { HarnessSkillCatalog } from './harness-skills'
import { HarnessRuntime, type HarnessConfirmationRequest } from './harness-runtime'
import { HarnessMcpServer } from './harness-mcp'
import { createHarnessKernelHost } from './harness-kernel-host'
import { createInfrastructurePlugins } from './harness-bindings'
import { resolveHarnessRuntimeMode } from './harness-mode'
import { effectiveComfyEndpoint } from '../shared/engine'
import { pickImages, pickWorkflow, saveImages } from './files'
import { SCHEMA_VERSION, WorkspaceDb, type WorkspaceStartupNotice } from './workspace-db'
import type { WorkspaceKeyProtector } from './workspace-snapshot'
import { isThumbnailName } from './workspace-assets'
import { mimeForPath, saveComfyOutput } from './workspace-output'
import { localWorkspaceUser, requireLocalWorkspaceSession } from './workspace-access'
import { setAppLocale, systemLocale, tNative } from './locale'
import { TrayController, defaultTrayPrefs, TRAY_PREFS_FILE } from './tray'
import { IPC, isAppLocale } from '../shared/ipc'
import type {
  AppInfo,
  ComfyEngineConfig,
  ComfyEnginePickKind,
  DataExportResult,
  DataImportResult,
  DataTidyResult,
  PluginDescriptor,
  PluginRelaunchOptions,
  SaveImageEntry,
  SaveWorkspaceOutputArgs,
  ThumbnailPutResult,
  TrayPrefs,
  WindowState,
} from '../shared/ipc'
import { pluginAssetMime, pluginsRoot, resolvePluginAsset, scanPlugins } from './plugins'
import type {
  CustomSkillRecord,
  SkillConfig,
  WorkspacePatch,
  WorkspaceDoc,
  WorkspaceSessionDoc,
} from '../shared/workspace'

const APP_SCHEME = 'app'
const MEDIA_SCHEME = 'sf-media'
const WINDOW_STATE_FILE = 'window-state.json'
const SAFE_MODE = process.argv.includes('--safe-mode')
const CSP = [
  "default-src 'self' app:",
  "script-src 'self' app:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: sf-media: app: https:",
  "font-src 'self' data:",
  "connect-src 'self' app: https: sf-media:",
  "media-src 'self' blob: sf-media:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
  {
    scheme: MEDIA_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
])

interface StoredWindowState {
  x?: number
  y?: number
  width: number
  height: number
  maximized: boolean
}

function stateFile() {
  return join(app.getPath('userData'), WINDOW_STATE_FILE)
}

function readWindowState(): StoredWindowState {
  try {
    const raw = JSON.parse(readFileSync(stateFile(), 'utf8')) as Partial<StoredWindowState>
    const width = Math.max(1024, Math.min(4096, Number(raw.width) || 1320))
    const height = Math.max(700, Math.min(2600, Number(raw.height) || 860))
    return {
      x: Number.isFinite(raw.x) ? raw.x : undefined,
      y: Number.isFinite(raw.y) ? raw.y : undefined,
      width,
      height,
      maximized: Boolean(raw.maximized),
    }
  } catch {
    return { width: 1320, height: 860, maximized: false }
  }
}

function writeWindowState(win: BrowserWindow) {
  if (win.isDestroyed()) return
  const bounds = win.getNormalBounds()
  const state: StoredWindowState = {
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    maximized: win.isMaximized(),
  }
  try {
    writeFileSync(stateFile(), JSON.stringify(state))
  } catch {
    // 状态写失败不影响窗口使用
  }
}

function isVisibleOnAnyDisplay(bounds: {
  x?: number
  y?: number
  width: number
  height: number
}) {
  if (bounds.x === undefined || bounds.y === undefined) return false
  const { x, y } = bounds
  return screen.getAllDisplays().some((display) => {
    const area = display.workArea
    return (
      x < area.x + area.width &&
      x + bounds.width > area.x &&
      y < area.y + area.height &&
      y + bounds.height > area.y
    )
  })
}

function registerAppProtocol() {
  const rendererRoot = resolve(__dirname, '../renderer')
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url)
    if (url.host !== 'spaceforge') return new Response('Not found', { status: 404 })
    if (url.pathname.startsWith('/plugins/')) {
      let segments: string[]
      try {
        segments = decodeURIComponent(url.pathname)
          .split('/')
          .filter(Boolean)
      } catch {
        return new Response('Not found', { status: 404 })
      }
      if (segments.length < 3 || segments[0] !== 'plugins') {
        return new Response('Not found', { status: 404 })
      }
      const asset = resolvePluginAsset(
        app.getPath('userData'),
        segments[1] ?? '',
        segments.slice(2).join('/'),
      )
      const mime = asset ? pluginAssetMime(asset) : null
      if (!asset || !mime) return new Response('Not found', { status: 404 })
      try {
        const data = readFileSync(asset)
        return new Response(new Uint8Array(data), {
          headers: { 'content-type': mime, 'cache-control': 'no-store' },
        })
      } catch {
        return new Response('Not found', { status: 404 })
      }
    }
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)
    const target = normalize(join(rendererRoot, pathname))
    if (!target.startsWith(`${rendererRoot}${sep}`) || !existsSync(target)) {
      return new Response('Not found', { status: 404 })
    }
    const response = await net.fetch(pathToFileURL(target).toString())
    if (!target.endsWith('.html')) return response
    const headers = new Headers(response.headers)
    headers.set('Content-Security-Policy', CSP)
    return new Response(response.body, { status: response.status, headers })
  })
}

function registerMediaProtocol(comfy: ComfyBridge, db: WorkspaceDb, auth: AuthStore) {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      if (url.host === 'workspace' && url.pathname === '/view') {
        const workspaceId = url.searchParams.get('id') ?? ''
        const relPath = url.searchParams.get('path') ?? ''
        const userId = auth.currentUserId()
        if (!userId) return new Response('Not found', { status: 404 })
        const root = workspaceId ? db.workspacePath(userId, workspaceId) : null
        if (!root || !relPath) return new Response('Not found', { status: 404 })
        const outputsRoot = resolve(root, 'outputs')
        const target = resolve(root, relPath)
        if (!target.startsWith(outputsRoot + sep) || !existsSync(target)) {
          return new Response('Not found', { status: 404 })
        }
        const data = readFileSync(target)
        return new Response(new Uint8Array(data), {
          headers: { 'content-type': mimeForPath(target), 'cache-control': 'no-store' },
        })
      }
      if (url.host === 'thumbnails' && url.pathname === '/view') {
        const name = url.searchParams.get('name') ?? ''
        if (!isThumbnailName(name)) return new Response('Bad request', { status: 400 })
        const data = db.readThumbnail(name)
        if (!data) return new Response('Not found', { status: 404 })
        return new Response(new Uint8Array(data), {
          headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' },
        })
      }
      if (url.host !== 'comfy' || url.pathname !== '/view') {
        return new Response('Not found', { status: 404 })
      }
      const filename = url.searchParams.get('filename') ?? ''
      const subfolder = url.searchParams.get('subfolder') ?? ''
      const type = url.searchParams.get('type') ?? 'output'
      if (!filename || filename.includes('..') || subfolder.includes('..') || !/^[\w-]+$/.test(type)) {
        return new Response('Bad request', { status: 400 })
      }
      const endpoint = comfy.endpointFor(url.searchParams.get('endpoint') ?? '')
      const params = new URLSearchParams({ filename, subfolder, type })
      const response = await net.fetch(`${endpoint}/view?${params.toString()}`)
      const headers = new Headers(response.headers)
      headers.set('Cache-Control', 'no-store')
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response('Media unavailable', { status: 404 })
    }
  })
}

function sendWindowState(win: BrowserWindow) {
  if (win.isDestroyed()) return
  const state: WindowState = { maximized: win.isMaximized(), focused: win.isFocused() }
  win.webContents.send(IPC.windowStateEvent, state)
}

function resourcePath(...parts: string[]) {
  return join(app.getAppPath(), 'resources', ...parts)
}

function appIcon() {
  const icon = nativeImage.createFromPath(resourcePath(process.platform === 'win32' ? 'icon.ico' : 'icon.png'))
  return icon.isEmpty() ? undefined : icon
}

let tray: TrayController | null = null

function showMainWindow() {
  tray?.show()
}

function trayIcon() {
  const icon = nativeImage.createFromPath(resourcePath(process.platform === 'win32' ? 'tray.ico' : 'tray.png'))
  return icon.isEmpty() ? (appIcon() ?? resourcePath('tray.png')) : icon
}

function createTray() {
  if (tray) return
  tray = new TrayController({
    icon: trayIcon(),
    prefsFile: join(app.getPath('userData'), TRAY_PREFS_FILE),
    getWindow: () => BrowserWindow.getAllWindows()[0] ?? null,
  })
  tray.create()
}

function createWindow(): BrowserWindow {
  const stored = readWindowState()
  const bounds = isVisibleOnAnyDisplay(stored) ? stored : { width: stored.width, height: stored.height }
  const win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: 'x' in bounds ? bounds.x : undefined,
    y: 'y' in bounds ? bounds.y : undefined,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    frame: false,
    titleBarStyle: 'hidden',
    icon: appIcon(),
    backgroundColor: '#08090c',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: false,
      // 隐藏到托盘后生成任务要继续推进，不能被 Chromium 后台节流拖慢
      backgroundThrottling: false,
    },
  })

  if (stored.maximized) win.maximize()

  win.once('ready-to-show', () => win.show())
  win.on('maximize', () => sendWindowState(win))
  win.on('unmaximize', () => sendWindowState(win))
  win.on('focus', () => sendWindowState(win))
  win.on('blur', () => sendWindowState(win))

  let saveTimer: NodeJS.Timeout | null = null
  const queueSave = () => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => writeWindowState(win), 400)
  }
  win.on('resize', queueSave)
  win.on('move', queueSave)
  win.on('show', () => tray?.refresh())
  win.on('hide', () => tray?.refresh())
  win.on('close', (event) => {
    if (saveTimer) clearTimeout(saveTimer)
    writeWindowState(win)
    tray?.handleWindowClose(event)
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL()
    if (url !== current) {
      event.preventDefault()
      if (url.startsWith('https://')) void shell.openExternal(url)
    }
  })
  win.webContents.on('will-attach-webview', (event) => event.preventDefault())

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadURL(`${APP_SCHEME}://spaceforge/index.html`)
  }
  return win
}

function registerIpc(
  win: BrowserWindow,
  auth: AuthStore,
  comfy: ComfyBridge,
  db: WorkspaceDb,
  license: WorkbenchLicenseManager,
  engine: EngineManager,
  onAccountChange?: (previousUserId: string) => void,
) {
  const handle = <T>(
    channel: string,
    fn: (event: IpcMainInvokeEvent, ...args: unknown[]) => T | Promise<T>,
  ) => {
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, async (event, ...args) => {
      try {
        return { ok: true, data: await fn(event, ...args) }
      } catch (error) {
        return {
          ok: false,
          error: {
            code: 'desktop_error',
            message: error instanceof Error ? error.message : '桌面操作失败',
          },
        }
      }
    })
  }

  const workspaceUser = (userId: unknown): string => localWorkspaceUser(() => auth.currentUserId(), userId)
  const localSessionUser = (): string => requireLocalWorkspaceSession(() => auth.currentUserId())
  const currentWorkspaceUser = (): string => license.requireAccess().userId

  handle<AppInfo>(IPC.appInfo, () => ({
    name: app.getName(),
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node ?? '',
    safeMode: SAFE_MODE,
  }))
  handle(IPC.windowMinimize, () => {
    win.minimize()
    return null
  })
  handle<WindowState>(IPC.windowToggleMaximize, () => {
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return { maximized: win.isMaximized(), focused: win.isFocused() }
  })
  handle(IPC.windowClose, () => {
    win.close()
    return null
  })
  handle<WindowState>(IPC.windowState, () => ({
    maximized: win.isMaximized(),
    focused: win.isFocused(),
  }))

  handle(IPC.authLoad, () => auth.load())
  handle(IPC.authSave, (_event, value, persist) => {
    const previousUserId = auth.currentUserId()
    const persisted = auth.save(value, persist !== false)
    const nextUserId = auth.currentUserId()
    if (previousUserId && previousUserId !== nextUserId) onAccountChange?.(previousUserId)
    return { persisted }
  })
  handle(IPC.authClear, () => {
    const previousUserId = auth.currentUserId()
    auth.clear()
    license.clear()
    if (previousUserId) onAccountChange?.(previousUserId)
    return null
  })
  handle(IPC.workbenchLicenseRefresh, () =>
    license.refresh(auth.currentAccessToken() ?? ''),
  )
  handle(IPC.workbenchLicenseStatus, () => license.status(auth.currentAccessToken() ?? ''))
  handle(IPC.appSetLocale, (_event, locale) => {
    if (!isAppLocale(locale)) throw new Error('unsupported locale')
    setAppLocale(locale)
    tray?.refresh()
    return null
  })

  handle<TrayPrefs>(IPC.trayPrefs, () => tray?.snapshot() ?? defaultTrayPrefs())
  handle<TrayPrefs>(IPC.traySetPrefs, (_event, patch) => {
    const candidate = patch as Partial<TrayPrefs> | null
    if (!candidate || typeof candidate !== 'object') throw new Error('托盘偏好不合法')
    return tray?.setPrefs(candidate) ?? defaultTrayPrefs()
  })
  handle(IPC.appTaskCount, (_event, count) => {
    tray?.setRunningTasks(count)
    return null
  })
  handle(IPC.appQuit, async () => {
    if (tray) await tray.requestQuit()
    else app.quit()
    return null
  })
  handle(IPC.appQuitReady, () => {
    tray?.notifyQuitReady()
    return null
  })

  handle(IPC.comfyConfigure, (_event, endpoint) => ({ endpoint: comfy.configure(endpoint) }))
  handle(IPC.comfyProbe, (_event, endpoint, timeoutMs) =>
    comfy.probe(endpoint, typeof timeoutMs === 'number' ? timeoutMs : undefined),
  )
  handle(IPC.comfyUpload, (_event, endpoint, filename, mimeType, bytes) => {
    currentWorkspaceUser()
    return comfy.upload(endpoint, filename, mimeType, bytes)
  })
  handle(IPC.comfyQueue, (_event, endpoint, workflow, clientId) => {
    currentWorkspaceUser()
    return comfy.queue(endpoint, workflow, clientId)
  })
  handle(IPC.comfyConnect, async (_event, endpoint, clientId) => {
    currentWorkspaceUser()
    await comfy.connect(endpoint, clientId)
    return null
  })
  handle(IPC.comfyDisconnect, (_event, clientId) => {
    if (typeof clientId === 'string') comfy.disconnect(clientId)
    return null
  })
  handle(IPC.comfyStop, (_event, endpoint, promptId) => {
    currentWorkspaceUser()
    return comfy.stop(endpoint, promptId)
  })
  handle(IPC.comfyHistory, (_event, endpoint, promptId) => {
    currentWorkspaceUser()
    return comfy.history(endpoint, promptId)
  })
  handle(IPC.comfyQueueState, (_event, endpoint, promptId) => {
    currentWorkspaceUser()
    return comfy.queueState(endpoint, promptId)
  })

  handle<ComfyEngineConfig>(IPC.engineGetConfig, () => engine.getConfig())
  handle(IPC.engineSaveConfig, (_event, config) => engine.saveConfig(config))
  handle(IPC.engineStatus, () => engine.getStatus())
  handle(IPC.engineStart, () => engine.start())
  handle(IPC.engineStop, () => engine.stop())
  handle(IPC.engineProbe, () => engine.probe())
  handle<string | null>(IPC.enginePickPath, async (_event, kind) => {
    const value = kind as ComfyEnginePickKind
    if (value === 'directory') {
      const picked = await dialog.showOpenDialog(win, {
        title: tNative('dialog.selectFolder'),
        properties: ['openDirectory', 'createDirectory'],
      })
      return picked.canceled ? null : picked.filePaths[0] ?? null
    }
    if (value === 'python') {
      const picked = await dialog.showOpenDialog(win, {
        title: tNative('dialog.pickPython'),
        properties: ['openFile'],
        filters: [
          { name: 'Python', extensions: ['exe'] },
          { name: 'All files', extensions: ['*'] },
        ],
      })
      return picked.canceled ? null : picked.filePaths[0] ?? null
    }
    if (value === 'main') {
      const picked = await dialog.showOpenDialog(win, {
        title: tNative('dialog.pickMainPy'),
        properties: ['openFile'],
        filters: [{ name: 'Python', extensions: ['py'] }],
      })
      return picked.canceled ? null : picked.filePaths[0] ?? null
    }
    throw new Error('不支持的路径选择类型')
  })

  handle(IPC.filesPickImages, (_event, multiple) => {
    currentWorkspaceUser()
    return pickImages(win, Boolean(multiple))
  })
  handle(IPC.filesSaveImages, (_event, suggestedName, images) => {
    currentWorkspaceUser()
    return saveImages(win, typeof suggestedName === 'string' ? suggestedName : 'spaceforge.png', images as SaveImageEntry[])
  })
  handle(IPC.workspaceList, (_event, userId, includeArchived) => {
    return db.listWorkspaces(workspaceUser(userId), Boolean(includeArchived))
  })
  handle(IPC.workspaceAdd, async (_event, userId) => {
    const owner = workspaceUser(userId)
    const picked = await dialog.showOpenDialog(win, {
      title: tNative('dialog.chooseWorkspace'),
      buttonLabel: tNative('dialog.selectFolder'),
      properties: ['openDirectory', 'createDirectory'],
    })
    const directory = picked.filePaths[0]
    if (picked.canceled || !directory) return null
    return db.addWorkspace(owner, directory)
  })
  handle(IPC.workspaceUpdate, (_event, userId, id, patch) => {
    const owner = workspaceUser(userId)
    if (typeof id !== 'string' || !id) throw new Error('缺少工作区标识')
    const candidate = patch as WorkspacePatch | null
    if (!candidate || typeof candidate !== 'object') throw new Error('工作区参数不合法')
    return db.updateWorkspace(owner, id, candidate)
  })
  handle(IPC.workspaceArchive, (_event, userId, id) => {
    const owner = workspaceUser(userId)
    if (typeof id !== 'string' || !id) throw new Error('缺少工作区标识')
    db.archiveWorkspace(owner, id)
    return null
  })
  handle(IPC.workspaceRestore, (_event, userId, id) => {
    const owner = workspaceUser(userId)
    if (typeof id !== 'string' || !id) throw new Error('缺少工作区标识')
    db.restoreWorkspace(owner, id)
    return null
  })
  handle(IPC.workspaceEnsureDefault, (_event, userId, name) => {
    const owner = workspaceUser(userId)
    const title = typeof name === 'string' && name.trim() ? name.trim().slice(0, 40) : '工作区'
    return db.ensureDefaultWorkspace(owner, title)
  })
  handle(IPC.workspaceListDocs, (_event, userId) => {
    return db.listWorkspaceDocs(workspaceUser(userId))
  })
  handle(IPC.workspacePutDoc, (_event, userId, doc) => {
    const owner = workspaceUser(userId)
    if (!doc || typeof doc !== 'object') throw new Error('工作区文档不合法')
    return db.putWorkspaceDoc(owner, doc as WorkspaceDoc)
  })
  handle(IPC.sessionList, (_event, userId) => {
    return db.listSessions(workspaceUser(userId))
  })
  handle(IPC.sessionListAll, (_event, userId) => {
    return db.listAllSessions(workspaceUser(userId))
  })
  handle(IPC.sessionPut, (_event, doc) => {
    if (!doc || typeof doc !== 'object') throw new Error('会话数据不合法')
    const session = doc as WorkspaceSessionDoc
    const owner = workspaceUser(session.userId)
    db.putSession(owner, session)
    return null
  })
  handle(IPC.sessionRemove, (_event, id, userId) => {
    if (typeof id !== 'string' || !id) throw new Error('会话标识不合法')
    const owner = workspaceUser(userId)
    db.removeSession(id, owner)
    return null
  })
  handle<ThumbnailPutResult>(IPC.assetPutThumbnail, (_event, dataUrl) => {
    localSessionUser()
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/jpeg;base64,')) {
      throw new Error('缩略图数据不合法')
    }
    if (dataUrl.length > 4 * 1024 * 1024) throw new Error('缩略图数据过大')
    return db.putThumbnail(dataUrl)
  })
  handle<DataExportResult>(IPC.dataExport, async () => {
    localSessionUser()
    const now = new Date()
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    const picked = await dialog.showSaveDialog(win, {
      title: tNative('dialog.exportArchive'),
      defaultPath: join(app.getPath('documents'), `workspace-v${SCHEMA_VERSION}-${stamp}.db`),
      filters: [{ name: tNative('dialog.archiveFilter'), extensions: ['db'] }],
    })
    if (picked.canceled || !picked.filePath) return { name: '', bytes: 0, canceled: true }
    try {
      return db.exportSnapshot(picked.filePath)
    } catch {
      throw new Error(tNative('workspace.exportFailed'))
    }
  })
  handle<DataImportResult>(IPC.dataImport, async () => {
    localSessionUser()
    const picked = await dialog.showOpenDialog(win, {
      title: tNative('dialog.importArchive'),
      properties: ['openFile'],
      filters: [{ name: tNative('dialog.archiveFilter'), extensions: ['db'] }],
    })
    const source = picked.filePaths[0]
    if (picked.canceled || !source) return { sessions: 0, bytes: 0, migrated: false, canceled: true }
    const confirm = await dialog.showMessageBox(win, {
      type: 'warning',
      title: tNative('workspace.importConfirmTitle'),
      message: tNative('workspace.importConfirmTitle'),
      detail: tNative('workspace.importConfirmBody'),
      buttons: [tNative('workspace.importConfirmOk'), tNative('quit.cancel')],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    })
    if (confirm.response !== 0) return { sessions: 0, bytes: 0, migrated: false, canceled: true }
    const result = db.importFrom(source)
    setTimeout(() => {
      if (!win.isDestroyed()) win.webContents.reload()
    }, 250)
    return result
  })
  handle<DataTidyResult>(IPC.dataTidy, () => {
    localSessionUser()
    return db.tidy()
  })
  handle(IPC.workspaceSaveOutput, (_event, args) =>
    saveComfyOutput(db, currentWorkspaceUser(), args as SaveWorkspaceOutputArgs),
  )
  handle(IPC.skillList, (_event, userId) => {
    return db.listSkills(workspaceUser(userId))
  })
  handle(IPC.skillPut, (_event, userId, skill) => {
    const owner = workspaceUser(userId)
    const candidate = skill as Partial<SkillConfig> | null
    if (!candidate || typeof candidate !== 'object' || typeof candidate.skillId !== 'string') {
      throw new Error('技能配置不合法')
    }
    db.putSkill(owner, skill as SkillConfig)
    return null
  })
  handle(IPC.skillListCustom, (_event, userId) => {
    return db.listCustomSkills(workspaceUser(userId))
  })
  handle(IPC.skillPutCustom, (_event, userId, skill) => {
    const owner = workspaceUser(userId)
    const candidate = skill as Partial<CustomSkillRecord> | null
    if (
      !candidate ||
      typeof candidate !== 'object' ||
      typeof candidate.skillId !== 'string' ||
      !candidate.skillId.startsWith('custom-') ||
      typeof candidate.name !== 'string' ||
      !candidate.name.trim() ||
      typeof candidate.workflow !== 'object' ||
      !candidate.workflow ||
      typeof candidate.analysis !== 'object' ||
      !candidate.analysis
    ) {
      throw new Error('自定义技能不合法')
    }
    const size = Buffer.byteLength(JSON.stringify(candidate), 'utf8')
    if (size > 10 * 1024 * 1024) throw new Error('自定义技能数据超过 10 MB 限制')
    db.putCustomSkill(owner, candidate as CustomSkillRecord)
    return null
  })
  handle(IPC.skillDeleteCustom, (_event, userId, skillId) => {
    const owner = workspaceUser(userId)
    if (typeof skillId !== 'string' || !skillId.startsWith('custom-')) throw new Error('技能标识不合法')
    db.deleteCustomSkill(owner, skillId)
    return null
  })
  handle(IPC.skillPickWorkflow, () => pickWorkflow(win))
  handle<PluginDescriptor[]>(IPC.pluginsList, () => scanPlugins(app.getPath('userData')))
  handle(IPC.pluginsOpenFolder, async () => {
    const root = pluginsRoot(app.getPath('userData'))
    mkdirSync(root, { recursive: true })
    const failure = await shell.openPath(root)
    if (failure) throw new Error(failure)
    return null
  })
  handle(IPC.appRelaunch, (_event, options) => {
    const candidate = options as PluginRelaunchOptions | null
    if (candidate !== undefined && candidate !== null && typeof candidate !== 'object') {
      throw new Error('重启参数不合法')
    }
    if (candidate?.safeMode !== undefined && typeof candidate.safeMode !== 'boolean') {
      throw new Error('safeMode 必须为布尔值')
    }
    const args = process.argv.slice(1).filter((arg) => arg !== '--safe-mode')
    if (candidate?.safeMode) args.push('--safe-mode')
    app.relaunch({ args })
    app.exit(0)
    return null
  })
  handle(IPC.clipboardWriteText, (_event, text) => {
    if (typeof text !== 'string' || text.length > 200_000) throw new Error('文本不合法')
    clipboard.writeText(text)
    return { written: true }
  })
  handle(IPC.externalOpen, async (_event, raw) => {
    if (typeof raw !== 'string') throw new Error('链接不合法')
    const url = new URL(raw)
    if (url.protocol !== 'https:') throw new Error('只允许打开 https 链接')
    await shell.openExternal(url.toString())
    return null
  })
}

function showStartupNotice(win: BrowserWindow, notice: WorkspaceStartupNotice) {
  const title =
    notice.kind === 'corrupted'
      ? tNative('notice.corruptedTitle')
      : notice.kind === 'backupFailed'
        ? tNative('notice.backupFailedTitle')
        : tNative('notice.migrateFailedTitle')
  const detail =
    notice.kind === 'corrupted'
      ? tNative('workspace.dbCorrupted', { backup: notice.backup ?? '' })
      : notice.kind === 'backupFailed'
        ? tNative('notice.backupFailedBody', { detail: notice.detail ?? '' })
        : tNative('notice.migrateFailedBody', { detail: notice.detail ?? '' })
  void dialog.showMessageBox(win, {
    type: notice.kind === 'corrupted' ? 'warning' : 'error',
    title,
    message: title,
    detail,
    buttons: [tNative('notice.dismiss')],
    noLink: true,
  })
}

async function confirmHarnessInvocation(request: HarnessConfirmationRequest): Promise<boolean> {
  const reference = request.referenceName
    ? tNative('harness.confirmReference', {
        name: request.referenceName,
        size: ((request.referenceBytes ?? 0) / (1024 * 1024)).toFixed(2),
      })
    : ''
  const options = {
    type: 'question' as const,
    title: tNative('harness.confirmTitle'),
    message: tNative('harness.confirmMessage', { client: request.client, skill: request.skillName }),
    detail: tNative('harness.confirmDetail', {
      prompt: request.prompt,
      count: request.count,
      ratio: request.ratio,
      seed: request.seed,
      steps: request.steps,
      cfg: request.cfg,
      reference,
    }),
    buttons: [tNative('harness.confirmAllow'), tNative('harness.confirmDeny')],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  }
  const parent = BrowserWindow.getAllWindows().find((window) => !window.isDestroyed())
  const result = parent ? await dialog.showMessageBox(parent, options) : await dialog.showMessageBox(options)
  return result.response === 0
}

const smokeLogPath = process.env.SOFORGE_SMOKE_LOG

/** 主进程日志在 Windows GUI 下不落到终端；冒烟时用环境变量指定文件。 */
function smokeLog(line: string): void {
  console.info(line)
  if (!smokeLogPath) return
  try {
    appendFileSync(smokeLogPath, `${new Date().toISOString()} ${line}\n`)
  } catch {
    // 冒烟日志写入失败不影响启动
  }
}

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('cn.krado.spaceforge.forge')
    setAppLocale(systemLocale(app.getLocale()))
    Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
    registerAppProtocol()

    const auth = new AuthStore(app.getPath('userData'))
    const license = new WorkbenchLicenseManager(
      app.getPath('userData'),
      desktopApiBase(app.isPackaged),
      () => auth.currentAccessToken(),
    )
    const workspaceKeyProtector: WorkspaceKeyProtector = {
      available: () => safeStorage.isEncryptionAvailable(),
      seal: (value) => safeStorage.encryptString(value).toString('base64'),
      open: (value) => safeStorage.decryptString(Buffer.from(value, 'base64')),
    }
    let db: WorkspaceDb
    try {
      db = new WorkspaceDb(app.getPath('userData'), workspaceKeyProtector)
    } catch (error) {
      dialog.showErrorBox(app.getName(), error instanceof Error ? error.message : String(error))
      app.quit()
      return
    }
    createTray()
    const win = createWindow()
    const comfy = new ComfyBridge(win)
    const engine = new EngineManager({
      userDataDir: app.getPath('userData'),
      configureEndpoint: (endpoint) => {
        try {
          comfy.configure(endpoint)
        } catch {
          // 端点不合法时保留旧配置，生成链路会给出可读错误
        }
      },
      sendStatus: (status) => {
        const target = BrowserWindow.getAllWindows()[0]
        if (target && !target.isDestroyed()) target.webContents.send(IPC.engineEvent, status)
      },
    })
    const harnessStore = new HarnessStore(app.getPath('userData'))
    const harnessCatalog = new HarnessSkillCatalog({
      db,
      currentUserId: () => auth.currentUserId(),
      requireAccess: (userId) => license.requireAccess(userId),
    })
    const harnessRuntime = new HarnessRuntime({
      catalog: harnessCatalog,
      comfy,
      store: harnessStore,
      endpoint: () => effectiveComfyEndpoint(engine.getConfig()),
      confirm: confirmHarnessInvocation,
    })
    const harnessServer = new HarnessMcpServer({
      store: harnessStore,
      api: harnessRuntime,
      serverVersion: app.getVersion(),
    })
    const cancelPreviousAccountRuns = (previousUserId: string) => harnessRuntime.cancelOwner(previousUserId)
    registerMediaProtocol(comfy, db, auth)
    registerIpc(win, auth, comfy, db, license, engine, cancelPreviousAccountRuns)
    void harnessServer.listen().catch((error) => {
      console.error('Harness MCP startup failed', error)
    })
    const kernelHost = createHarnessKernelHost(createInfrastructurePlugins({
      db,
      authStore: auth,
      license,
      auditStore: harnessStore,
      confirm: confirmHarnessInvocation,
    }))
    const runtimeMode = resolveHarnessRuntimeMode()
    smokeLog(`[harness] runtime mode=${runtimeMode}`)
    if (runtimeMode === 'cordis') {
      void kernelHost.start()
        .then((status) => {
          if (status.state === 'running') {
            smokeLog(`[harness] cordis kernel running ${JSON.stringify(status)}`)
          } else {
            smokeLog(`[harness] cordis kernel failed ${JSON.stringify(status.issues)}`)
          }
        })
        .catch((error) => smokeLog(`[harness] cordis kernel start failed ${String(error)}`))
    }
    engine.autoStart()
    if (!app.isPackaged) {
      const smokeQuitMs = Number(process.env.SOFORGE_SMOKE_QUIT_MS ?? '')
      if (Number.isFinite(smokeQuitMs) && smokeQuitMs > 0) {
        setTimeout(() => {
          smokeLog(`[harness] smoke quit after ${smokeQuitMs}ms`)
          app.quit()
        }, smokeQuitMs).unref()
      }
    }
    win.webContents.once('did-finish-load', () => {
      const notice = db.consumeStartupNotice()
      if (notice) showStartupNotice(win, notice)
    })

    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) {
        const next = createWindow()
        comfy.setWindow(next)
        registerIpc(next, auth, comfy, db, license, engine, cancelPreviousAccountRuns)
      } else {
        showMainWindow()
      }
    })

    let quitStarted = false
    app.on('before-quit', (event) => {
      if (quitStarted) return
      event.preventDefault()
      quitStarted = true
      tray?.beginQuit()
      void (async () => {
        smokeLog('[harness] quit: closing mcp')
        await harnessServer.close().catch(() => null)
        smokeLog('[harness] quit: disposing runs')
        await harnessRuntime.dispose()
        smokeLog('[harness] quit: disposing kernel')
        await kernelHost.stop()
        smokeLog('[harness] quit: disposing engine')
        if (engine.isRunning()) await engine.dispose().catch(() => null)
        smokeLog('[harness] quit: done')
        app.quit()
      })()
    })

    app.on('quit', () => {
      void harnessRuntime.dispose()
      void kernelHost.stop()
      comfy.dispose()
      tray?.destroy()
      license.flush()
      try {
        db.close()
      } catch {
        // 退出时数据库已关闭或不可用，忽略
      }
    })
  })

  app.on('window-all-closed', () => app.quit())
}
