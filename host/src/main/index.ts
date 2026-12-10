import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, normalize, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, Menu, nativeImage, net, protocol, safeStorage, screen, session, shell } from 'electron'
import type { MessageBoxSyncOptions } from 'electron'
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
import type { HarnessPluginTable } from '@soforge/harness-core'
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
import { createToolApprovalBridge, registerToolIpc } from './bindings/ipc/tool-ipc'
import { registerPluginsIpc } from './bindings/ipc/plugins-ipc'
import { MEDIA_SCHEME, registerMediaProtocol } from './bindings/media-protocol'
import {
  WorkspaceDb,
  WorkspaceRebuildDeclinedError,
  type WorkspaceRebuildGateInfo,
  type WorkspaceStartupNotice,
} from './workspace-db'
import type { WorkspaceKeyProtector } from './workspace-snapshot'
import { pluginAssetMime, resolvePluginAsset } from './extensions'
import { setAppLocale, systemLocale, tNative } from './locale'
import { TrayController, TRAY_PREFS_FILE } from './tray'
import { NotificationController, NOTIFICATION_PREFS_FILE } from './notifications'
import { describeLoadedConfig, loadAppConfig, type LoadedAppConfig } from './config-loader'
import { IPC } from '@soforge/harness-protocol'
import type { WindowState } from '@soforge/harness-protocol'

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

/** 同步弹框的最小投影：与 `dialog.showMessageBoxSync` 同形，测试注入桩函数即可取证钮序与默认项。 */
export type AskSync = (options: MessageBoxSyncOptions) => number

/**
 * 重建前告知的弹框参数（纯函数，1093 第二批必修#1/#2/#5）。
 *
 * 返回「弹什么」与「哪个钮算放行」两件事。**第五批必修#2（DEF-28）后四类判据同形**：
 * 钮 0 一律是安全项（`取消（退出程序）` / `保留原件并退出`），`defaultId` 与 `cancelId` 同指钮 0，
 * 于是 Enter / ESC / × 三种"不假思索"的输入都落在不动盘那一侧；「继续重建」一律是钮 1，
 * 放行只认 `proceedAt: 1`。
 *
 * 为什么推翻上一轮的「安全项在 `unsealable` 之外都放钮 0」：那一轮把「安全项恒在 0」当成既有前提，
 * 实测之前就先拍了——而真实存档被两次就地重建说明"顺手按下 Enter"是会发生的，风险不再是假设。
 * 对称化之后还有一条附带好处：告知框之间不再互相教坏肌肉记忆。
 * 第四批必修#2（DEF-23）补的侧件告知一行照旧：WAL 现场要三件同搬，只报主件名会让用户按名恢复时
 * 拿到一份解不开的半套件。
 * 应修#7（DEF-24 文面）：`backup` 为空时按 `backupAbsent` 分三句实话，不再一律写「本机安全存储不可用」。
 */
export function rebuildDialogPlan(info: WorkspaceRebuildGateInfo): {
  options: MessageBoxSyncOptions
  proceedAt: number
} {
  const absentKey =
    info.backupAbsent === 'empty'
      ? 'notice.emptyOriginal'
      : info.backupAbsent === 'unmovable'
        ? 'notice.unmovableOriginal'
        : 'notice.noBackup'
  const backup = info.backup ?? tNative(absentKey)
  if (info.reason === 'unsealable') {
    const title = tNative('notice.unsealableTitle')
    const detail = info.keyFile
      ? `${tNative('notice.unsealableBody', { backup })}\n${tNative('notice.keyFileNote')}`
      : tNative('notice.unsealableBody', { backup })
    return {
      options: {
        type: 'warning',
        title,
        message: title,
        detail,
        buttons: [tNative('notice.unsealableKeep'), tNative('notice.rebuildProceed')],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      },
      proceedAt: 1,
    }
  }
  const corrupt = info.reason === 'corrupt'
  const title = corrupt ? tNative('notice.corruptedTitle') : tNative('notice.rebuiltTitle')
  let detail = corrupt
    ? tNative('workspace.dbCorrupted', { backup })
    : tNative('notice.rebuiltBody', { backup, from: String(info.from) })
  // 隔离件名保留 `-wal`/`-shm` 后缀映射（同名的 `{backup}-wal`、`{backup}-shm`），弹框只报件数：
  // 件名可由主件名推出来，而逐件罗列会把本就该一句说完的事拖成一段清单。
  if (info.sidecars) {
    detail = `${detail}\n${tNative('notice.sidecarsNote', { count: String(info.sidecars) })}`
  }
  return {
    options: {
      type: 'warning',
      title,
      message: title,
      detail,
      // 钮序与 `unsealable` 同形：0 = 安全项，1 = 继续重建。
      buttons: [tNative('notice.rebuildCancel'), tNative('notice.rebuildProceed')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    },
    proceedAt: 1,
  }
}

/**
 * 1093 I-09（授权-13 / R-17 / AC-61 / IX-09）：整库重建**前**的同步告知闸门。
 *
 * 时机即判据：`WorkspaceDb` 在算定隔离件名之后、任何 `snapshot.save/saveTo`、改名与
 * `-wal`/`-shm` 清理之前调用本函数——「取消」因此不是中间态：**除 `workspace.key.bin` 外不动你的存档**，
 * 程序直接退出。唯一的例外是构造期 `loadOrCreateKey()` 在本机没有密钥件时新建的
 * `workspace.key.bin`（`WorkspaceRebuildGateInfo.keyFile` 如实回报，取消也不撤回）。
 *
 * 这句承诺收回例外的过程记在案（DEF-21 / 2026-12-07 第四批必修#2）：上一轮的形状判定把「只读探测」
 * 开在**原件**上，SQLite 打开 WAL 库时会顺手回写 `-shm`——真机实测同一份孤儿 WAL 现场，探测前后
 * 主件与 `-wal` 逐字节相同，只有 `-shm` 的 sha 变了、mtime 前进约 41 ms，所以那一批只能把 `-shm`
 * 一并写进例外清单。现在探测改在 `mkdtemp` 临时副本上做（`WorkspaceDb.inspectArchiveCopy()`：
 * 三边件逐字节复制 → 副本上 `readOnly` 打开 + `quick_check` → 删临时件），原件全程零触碰，
 * **`-shm` 已从例外清单划销**；判据面由 `host/tests/main/startup-notice.test.ts` 的整件哈希 + mtime 钉住。
 * 第五批必修#1 把这句承诺补成**全仓口径**：导入侧的 `inspectArchive()` 过去仍在用户手选的原件上开只读连接
 * （同一枚孤儿 WAL 现场本轮复算 `38def753→c3a813ab`、mtime +1.1 ms），现在同样走这枚副本探针，
 * 且副本**不再带 `-shm`**（应修#3：带上它反而读出一张空库）。全仓 `readOnly: true` 只剩「副本」与
 * 「本轮 `VACUUM INTO` 临时件」两类命中，口径与反证式见 `docs/CONTRACTS.md` 的存档探测面条目。
 * 不提供一键回退：授权-6 的下限是「允许丢弃、不允许静默」，本框把「丢弃」变成「知情同意」。
 */
export function confirmWorkspaceRebuild(ask: AskSync, info: WorkspaceRebuildGateInfo): void {
  const plan = rebuildDialogPlan(info)
  if (ask(plan.options) !== plan.proceedAt) {
    throw new WorkspaceRebuildDeclinedError(tNative('workspace.rebuildDeclined'))
  }
}

/**
 * 一次性启动告知（改造后**只剩残留与落盘失败两支**）。
 *
 * 重建与损坏的告知都已按授权-13 上提到 `confirmWorkspaceRebuild()`：动盘前同步问一次、
 * 同意才动件，这里再弹一遍就是把同一条信息弹两次。三态记录仍然暂存（件名与实际产物同名），
 * 由只读通道 `app:startup-notice` 投给界面首屏（§10.5 / IX-09）。
 * 留下同步弹框的是两支可见性兜底：
 * 1. DEF-19 的「有备份」分支——闸门放行后仍有件移不走（Windows 占用），数据没丢但磁盘上多了残留；
 * 2. 第四批应修#5 的落盘失败——`flushWrites()` 写容器报错时脏标记仍在、后续会重试，
 *    但「内存库领先于磁盘」这件事不能再只躺在 `console.error` 里（`kind: 'flush'` / `flushFailed`）。
 * 两支可以合并成一次弹框：同一轮启动里同时发生并不罕见（存档目录被占用正是共同成因）。
 */
export function showStartupNotice(ask: AskSync, notice: WorkspaceStartupNotice): void {
  const residue = notice.residue ?? []
  const details: string[] = []
  if (residue.length) details.push(tNative('notice.residueBody', { files: residue.join('、') }))
  if (notice.flushFailed) {
    details.push(tNative('notice.flushBody', { count: String(notice.flushFailed) }))
  }
  if (!details.length) return
  const title = residue.length ? tNative('notice.residueTitle') : tNative('notice.flushTitle')
  ask({
    type: 'warning',
    title,
    message: title,
    detail: details.join('\n'),
    buttons: [tNative('notice.dismiss')],
    noLink: true,
  })
}

/**
 * 1093 第二批必修#5 / 收口判据 (b)：启动期存档的**唯一**取用入口。
 *
 * 过去这段 try/catch 直接摊在 `app.whenReady()` 里：闸门、报错、退出、告知消费各管一截，
 * 「取消即除 `workspace.key.bin` 外不动盘」这条承诺没有单点可断言。现在四类判据都从 `WorkspaceDb` 的注入闸门进来，
 * 本函数只负责三件事：弹框（`ask`）、失败时退出（`quit`/`showError`）、消费一次重建期告知。
 * 返回 `null` 即「本轮不继续启动」，调用方必须立刻 `return`。
 * `app:startup-notice` 不在这里取值：告知改由 `db.startupNoticeState()` 现读（应修#5 要把启动之后
 * 才发生的落盘失败也算进来，模块级暂存的那个快照做不到）。
 */
export function pickWorkspaceArchive(input: {
  userDataDir: string
  keyProtector: WorkspaceKeyProtector
  ask: AskSync
  quit: () => void
  showError: (message: string) => void
}): WorkspaceDb | null {
  let db: WorkspaceDb
  try {
    // 授权-13：闸门在「即将动盘」的那一刻生效——旧结构存档要先经用户确认才会被隔离重建。
    db = new WorkspaceDb(input.userDataDir, input.keyProtector, (info) =>
      confirmWorkspaceRebuild(input.ask, info),
    )
  } catch (error) {
    if (error instanceof WorkspaceRebuildDeclinedError) {
      // 用户已在重建前告知框里选「取消」，此刻存档字节未动；不再二次弹错，直接退出（AC-61 / IX-09）。
      input.quit()
      return null
    }
    // DEF-19 的「无备份」分支与其余启动失败：报错退出（fail-visible），绝不静默换库。
    input.showError(error instanceof Error ? error.message : String(error))
    input.quit()
    return null
  }
  const notice = db.consumeStartupNotice()
  if (notice) showStartupNotice(input.ask, notice)
  return db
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
    // 1093 I-09 / 第二批必修#5：存档取用、闸门弹框、失败退出与告知暂存收口到一个入口。
    const db = pickWorkspaceArchive({
      userDataDir: app.getPath('userData'),
      keyProtector: workspaceKeyProtector,
      ask: (options) => dialog.showMessageBoxSync(options),
      quit: () => app.quit(),
      showError: (message) => dialog.showErrorBox(app.getName(), message),
    })
    // 取消或启动失败：存档原样留着，本轮不建窗也不装配内核（AC-61 / IX-09）。
    if (!db) return
    // 1093 I-09（IX-09）：残留告知必须在建窗之前同步落下——窗口一开就渲染会话列表，
    // 之后再弹就成了先做空态再解释；重建/损坏的告知已在闸门里落下，不再二次弹框。
    createTray()
    createWindow()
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
    // 1093 I-02 前置二：落盘脱敏名单 = 已配置 apiKey（连接 + 回落）+ MCP token，现取只读。
    const auditStore = new HarnessAuditStore(app.getPath('userData'), () => [
      ...models.secretApiKeys(),
      mcpStore.token,
    ])
    // 1093 I-02：桌面审批面（渲染层对话框）；与 `tool:approval-decide` 共用一张等待表。
    const requestDesktopApproval = createToolApprovalBridge({
      // 1097 第 9 轮 N1：V5-04 后智能体链不再落原生框，`onPermissionRequest` 那条通知对 `agent` 失效
      // ⇒ 应用切到后台时审批只在等待表里静默到点。这里补一条 waiting-answer 唤回（正文复用既有六语，
      // 不新增词条）；`waitingAnswer` 偏好开关与「点击把工作区带到前台」都在 `NotificationController` 里。
      onApprovalPending: () => notifications?.notify('waiting-answer'),
    })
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
      registerToolIpc,
      registerPluginsIpc,
    ]
    let kernelHostRef: HarnessKernelHost | null = null
    // 1093 I-03：目录扫描/信任状态变化推送到渲染层；热更新不重启即可见。
    const broadcastSkillChanged = () => {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed()) win.webContents.send(IPC.skillChangedEvent)
      }
    }
    const pluginTable: HarnessPluginTable = {
      ...createHarnessPlugins({
        db,
        models,
        authStore: auth,
        license,
        auditStore,
        skillRoots: {
          // project：随应用资源携带；custom/user：用户数据目录，默认关闭须显式开启。
          project: resourcePath('skills'),
          custom: join(app.getPath('userData'), 'skills', 'custom'),
          user: join(app.getPath('userData'), 'skills', 'user'),
        },
        skillStatePath: join(app.getPath('userData'), 'skill-packages.json'),
        broadcastSkillChanged,
        confirm: createNativeConfirmBinding({
          requestDesktopApproval,
          onPermissionRequest: (request) => {
            notifications?.notify(
              'permission-request',
              tNative('notifications.permissionTitle'),
              tNative('notifications.permissionBody', {
                // V5-04：发起方枚值不进文案（locale 的 permissionBody 已去掉该占位符），只说「有技能待确认」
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
          // 1093 IX-09：`app:startup-notice` 的取数口（现读 `WorkspaceDb`，不在装配期取值）。
          // 第四批应修#9 记账：本通道**当前 0 个渲染端消费者**（`apps/desktop` 搜 `app:startup-notice`
          // 与 `startupNotice` 均无命中），宿主面已就绪；消费批排在 `I-03`（首屏一次性告知条）与
          // `I-05`（设置页「本地存档」状态行）——取一次、可关闭、三态含义与 `residue` 措辞见前端对接文档 §10。
          startupNotice: () => db.startupNoticeState(),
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
