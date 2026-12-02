import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, normalize, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, Menu, nativeImage, net, protocol, safeStorage, screen, session, shell } from 'electron'
import { AuthStore } from './auth-store'
import { WorkbenchLicenseManager, desktopApiBase } from './workbench-license'
import { ComfyBridge } from './comfy'
import { EngineManager } from './engine-manager'
import { HarnessAuditStore } from './audit-store'
import { McpTransportFileStore } from './mcp-transport-store'
import { ModelConnectionService } from './model-connection-service'
import { ModelConnectionStore } from './model-connection-store'
import { createHarnessKernelHost, type HarnessKernelHost } from './harness-kernel-host'
import { createHarnessPlugins } from './harness-plugins'
import type { HarnessPluginTable } from '@spaceforge/harness-core'
import { broadcastAgentStep } from './harness-agent-host'
import { createNativeConfirmBinding } from './bindings/confirm-native'
import { createDevHmrPlugin } from './bindings/dev-hmr'
import { createIpcTransportPlugin, type IpcModule } from './bindings/ipc/transport'
import { registerAppIpc } from './bindings/ipc/app-ipc'
import { registerWindowIpc } from './bindings/ipc/window-ipc'
import { registerAuthIpc } from './bindings/ipc/auth-ipc'
import { registerHarnessIpc } from './bindings/ipc/harness-ipc'
import { registerPromptIpc } from './bindings/ipc/prompt-ipc'
import { registerModelsIpc } from './bindings/ipc/models-ipc'
import { registerComfyIpc } from './bindings/ipc/comfy-ipc'
import { registerEngineIpc } from './bindings/ipc/engine-ipc'
import { registerFilesIpc } from './bindings/ipc/files-ipc'
import { registerWorkspaceIpc } from './bindings/ipc/workspace-ipc'
import { registerSessionIpc } from './bindings/ipc/session-ipc'
import { registerDataIpc } from './bindings/ipc/data-ipc'
import { registerSkillIpc } from './bindings/ipc/skill-ipc'
import { registerAgentIpc } from './bindings/ipc/agent-ipc'
import { registerPluginsIpc } from './bindings/ipc/plugins-ipc'
import { MEDIA_SCHEME, registerMediaProtocol } from './bindings/media-protocol'
import { WorkspaceDb, type WorkspaceStartupNotice } from './workspace-db'
import type { WorkspaceKeyProtector } from './workspace-snapshot'
import { pluginAssetMime, resolvePluginAsset } from './extensions'
import { setAppLocale, systemLocale, tNative } from './locale'
import { TrayController, TRAY_PREFS_FILE } from './tray'
import { NotificationController, NOTIFICATION_PREFS_FILE } from './notifications'
import { describeLoadedConfig, loadAppConfig, type LoadedAppConfig } from './config-loader'
import { IPC } from '@spaceforge/harness-protocol'
import type { WindowState } from '@spaceforge/harness-protocol'

const APP_SCHEME = 'app'
const WINDOW_STATE_FILE = 'window-state.json'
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
    const width = Math.max(1024, Math.min(4096, Number(raw.width) || 1366))
    const height = Math.max(700, Math.min(2600, Number(raw.height) || 768))
    return {
      x: Number.isFinite(raw.x) ? raw.x : undefined,
      y: Number.isFinite(raw.y) ? raw.y : undefined,
      width,
      height,
      maximized: Boolean(raw.maximized),
    }
  } catch {
    return { width: 1366, height: 768, maximized: false }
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
let notifications: NotificationController | null = null

function showMainWindow() {
  tray?.show()
}

function trayIcon() {
  // 任务栏窗口图标与系统托盘使用同一个托盘资源，避免出现两套品牌标识。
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
    icon: trayIcon(),
    backgroundColor: '#08090c',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      spellcheck: false,
      // 公共配置（已剥离密钥与 dev 段）经参数注入，preload 解析后暴露给渲染层
      additionalArguments: [
        `--sf-config=${encodeURIComponent(JSON.stringify(ensureAppConfig().publicConfig))}`,
      ],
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

/** 装配期加载统一配置（config/config.yaml → config/config.local.yaml）；打包态不读本地覆盖。 */
let loadedConfig: LoadedAppConfig | null = null
function ensureAppConfig(): LoadedAppConfig {
  if (!loadedConfig) {
    loadedConfig = loadAppConfig({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath(),
      env: process.env,
    })
    // 只报位置与元数据，不输出密钥
    console.info(`[config] ${describeLoadedConfig(loadedConfig)}`)
  }
  return loadedConfig
}

const singleInstance = app.requestSingleInstanceLock()
if (!singleInstance) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showMainWindow()
  })

  app.whenReady().then(() => {
    const appConfig = ensureAppConfig().config
    // 开发实例使用独立 AUMID，避免被历史/遗留的快捷方式劫持任务栏图标与身份
    app.setAppUserModelId(app.isPackaged ? 'cn.krado.spaceforge.forge' : 'cn.krado.spaceforge.forge.dev')
    setAppLocale(systemLocale(app.getLocale()))
    Menu.setApplicationMenu(null)
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
    registerAppProtocol()

    const auth = new AuthStore(app.getPath('userData'))
    const license = new WorkbenchLicenseManager(
      app.getPath('userData'),
      desktopApiBase(app.isPackaged, appConfig.backend.apiBase),
      () => auth.currentAccessToken(),
    )
    const workspaceKeyProtector: WorkspaceKeyProtector = {
      available: () => safeStorage.isEncryptionAvailable(),
      seal: (value) => safeStorage.encryptString(value).toString('base64'),
      open: (value) => safeStorage.decryptString(Buffer.from(value, 'base64')),
    }
    const models = new ModelConnectionService({
      store: new ModelConnectionStore(app.getPath('userData'), workspaceKeyProtector),
      fallback: {
        baseUrl: process.env.SOFORGE_LLM_BASE_URL?.trim() || appConfig.llm.baseUrl,
        apiKey: process.env.SOFORGE_LLM_API_KEY?.trim() || appConfig.llm.apiKey,
        model: process.env.SOFORGE_LLM_MODEL?.trim() || appConfig.llm.model,
      },
    })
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
    notifications = new NotificationController({
      prefsFile: join(app.getPath('userData'), NOTIFICATION_PREFS_FILE),
      getWindow: () => BrowserWindow.getAllWindows()[0] ?? null,
      showWindow: () => showMainWindow(),
    })
    const comfy = new ComfyBridge()
    const engine = new EngineManager({
      userDataDir: app.getPath('userData'),
      defaults: {
        attachEndpoint: appConfig.comfy.endpoint,
        managedPort: appConfig.comfy.managedPort,
      },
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
    const mcpStore = new McpTransportFileStore(app.getPath('userData'))
    const auditStore = new HarnessAuditStore(app.getPath('userData'), () => mcpStore.token)
    // IPC 投影按域拆分在 bindings/ipc/*；transport-ipc 插件装配并在卸载时撤销全部 handler。
    const ipcModules: IpcModule[] = [
      registerAppIpc,
      registerWindowIpc,
      registerAuthIpc,
      registerHarnessIpc,
      registerPromptIpc,
      registerModelsIpc,
      registerComfyIpc,
      registerEngineIpc,
      registerFilesIpc,
      registerWorkspaceIpc,
      registerSessionIpc,
      registerDataIpc,
      registerSkillIpc,
      registerAgentIpc,
      registerPluginsIpc,
    ]
    let kernelHostRef: HarnessKernelHost | null = null
    const pluginTable: HarnessPluginTable = {
      ...createHarnessPlugins({
        db,
        models,
        authStore: auth,
        license,
        auditStore,
        confirm: createNativeConfirmBinding({
          onPermissionRequest: (request) => {
            notifications?.notify(
              'permission-request',
              tNative('notifications.permissionTitle'),
              tNative('notifications.permissionBody', {
                client: request.client,
                skill: request.skillName,
              }),
            )
          },
        }),
        comfy,
        engine,
        transportStore: mcpStore,
        serverVersion: app.getVersion(),
        broadcastStep: broadcastAgentStep,
        notifyRunSettled: (snapshot) => {
          if (snapshot.status === 'cancelled') return
          const failed = snapshot.status === 'failed' || snapshot.status === 'interrupted'
          notifications?.notify(
            'turn-complete',
            tNative(failed ? 'notifications.runFailedTitle' : 'notifications.runCompleteTitle'),
            tNative(failed ? 'notifications.runFailedBody' : 'notifications.runCompleteBody'),
          )
        },
      }),
      'transport-ipc': createIpcTransportPlugin(
        {
          authStore: auth,
          license,
          db,
          tray: () => tray,
          notifications: () => notifications,
          kernelService: <T,>(name: string) => kernelHostRef?.getService<T>(name),
        },
        ipcModules,
      ),
    }
    if (!app.isPackaged) {
      // dev 诊断插件（B6）：装配 dump 与按插件重载/卸载入口，生产构建不含。
      pluginTable['dev-hmr'] = createDevHmrPlugin({ kernelHost: () => kernelHostRef })
    }
    const kernelHost = createHarnessKernelHost(pluginTable, {
      profile: app.isPackaged ? 'desktop' : 'dev',
    })
    kernelHostRef = kernelHost
    registerMediaProtocol(comfy, db, auth)
    void kernelHost.start()
      .then((status) => {
        if (status.state === 'running') {
          console.info(`[harness] kernel running ${JSON.stringify(status)}`)
        } else {
          console.error(`[harness] kernel failed ${JSON.stringify(status.issues)}`)
        }
      })
      .catch((error) => console.error('[harness] kernel start failed', error))
    engine.autoStart()
    win.webContents.once('did-finish-load', () => {
      const notice = db.consumeStartupNotice()
      if (notice) showStartupNotice(win, notice)
    })

    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) {
        createWindow()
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
        console.info('[harness] quit: stopping kernel (mcp → runs → skills → infra)')
        await kernelHost.stop()
        console.info('[harness] quit: disposing engine')
        if (engine.isRunning()) await engine.dispose().catch(() => null)
        console.info('[harness] quit: done')
        app.quit()
      })()
    })

    app.on('quit', () => {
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
