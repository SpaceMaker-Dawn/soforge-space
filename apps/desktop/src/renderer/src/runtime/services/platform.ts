import {
  DEFAULT_NOTIFICATION_PREFS,
  DEFAULT_TRAY_PREFS,
  type AppCommand,
  type AppInfo,
  type AppLocale,
  type NotificationCapabilities,
  type NotificationPrefs,
  type PluginDescriptor,
  type PluginRelaunchOptions,
  type SystemNotificationPayload,
  type TrayCloseBehavior,
  type TrayPrefs,
  type WindowState,
} from '@desktop/shared/ipc'
import { DesktopError } from '@core'
import { callBridge, desktopBridge, hasDesktopBridge } from '../adapters/electron/bridge'

/** 浏览器预览（dev:web）没有宿主进程：声明为 web 形态，其余能力由各服务按缺失降级 */
const WEB_APP_INFO: AppInfo = {
  name: 'SoForge Harness',
  version: '0.1.1',
  platform: 'web',
  arch: 'preview',
  isPackaged: false,
  electron: '',
  chrome: '',
  node: '',
  safeMode: false,
}

/** 仅 vite.web.config.ts 的构建注入该标记；electron-vite 产物与测试环境为 undefined */
function isWebPreview(): boolean {
  return typeof __SF_WEB_PREVIEW__ !== 'undefined' && __SF_WEB_PREVIEW__ === true
}

/** 根服务：应用信息、窗口、托盘、外链与本机语言通知 */
export class PlatformService {
  private readonly webTrayPrefs: TrayPrefs = { ...DEFAULT_TRAY_PREFS }
  private readonly webNotificationPrefs: NotificationPrefs = { ...DEFAULT_NOTIFICATION_PREFS }

  get available(): boolean {
    return hasDesktopBridge()
  }

  appInfo(): Promise<AppInfo> {
    if (this.available) return callBridge((bridge) => bridge.info())
    if (isWebPreview()) return Promise.resolve(WEB_APP_INFO)
    // 桌面构建缺 preload 属于安装/启动故障，不按浏览器预览降级
    return Promise.reject(
      new DesktopError('bridge-unavailable', '桌面桥接未注入，请重启应用；若仍失败请重新安装'),
    )
  }

  windowState(): Promise<WindowState> {
    return callBridge((bridge) => bridge.windowState())
  }

  onWindowState(listener: (state: WindowState) => void): () => void {
    const bridge = desktopBridge()
    return bridge ? bridge.onWindowState(listener) : () => {}
  }

  onAppCommand(listener: (command: AppCommand) => void): () => void {
    const bridge = desktopBridge()
    return bridge ? bridge.onCommand(listener) : () => {}
  }

  async minimizeWindow(): Promise<void> {
    await callBridge((bridge) => bridge.windowMinimize())
  }

  toggleMaximizeWindow(): Promise<WindowState> {
    return callBridge((bridge) => bridge.windowToggleMaximize())
  }

  async closeWindow(): Promise<void> {
    await callBridge((bridge) => bridge.windowClose())
  }

  async appQuit(): Promise<boolean> {
    if (!this.available) return false
    await callBridge((bridge) => bridge.appQuit())
    return true
  }

  async trayPrefs(): Promise<TrayPrefs> {
    if (!this.available) return { ...this.webTrayPrefs }
    return callBridge((bridge) => bridge.trayPrefs())
  }

  async setTrayPrefs(patch: Partial<TrayPrefs>): Promise<TrayPrefs> {
    if (!this.available) {
      const closeBehavior: TrayCloseBehavior = patch.closeBehavior
        ?? (patch.closeToTray === false ? 'quit' : this.webTrayPrefs.closeBehavior)
      this.webTrayPrefs.closeBehavior = closeBehavior
      this.webTrayPrefs.closeToTray = closeBehavior === 'minimize-to-tray'
      return { ...this.webTrayPrefs }
    }
    return callBridge((bridge) => bridge.setTrayPrefs(patch))
  }

  async notificationPrefs(): Promise<NotificationPrefs> {
    if (!this.available) return { ...this.webNotificationPrefs }
    return callBridge((bridge) => bridge.notificationPrefs())
  }

  async setNotificationPrefs(patch: Partial<NotificationPrefs>): Promise<NotificationPrefs> {
    if (!this.available) {
      Object.assign(this.webNotificationPrefs, patch)
      return { ...this.webNotificationPrefs }
    }
    return callBridge((bridge) => bridge.setNotificationPrefs(patch))
  }

  async notificationCapabilities(): Promise<NotificationCapabilities> {
    if (!this.available) return { supported: false, systemSettings: false }
    return callBridge((bridge) => bridge.notificationCapabilities())
  }

  async showSystemNotification(payload: SystemNotificationPayload): Promise<boolean> {
    if (!this.available) return false
    const result = await callBridge((bridge) => bridge.showSystemNotification(payload))
    return result.shown
  }

  async openNotificationSettings(): Promise<boolean> {
    if (!this.available) return false
    const result = await callBridge((bridge) => bridge.openNotificationSettings())
    return result.opened
  }

  async reportRunningTasks(count: number): Promise<void> {
    if (!this.available) return
    await callBridge((bridge) => bridge.reportRunningTasks(count)).catch(() => null)
  }

  async quitReady(): Promise<void> {
    if (!this.available) return
    await callBridge((bridge) => bridge.quitReady()).catch(() => null)
  }

  async openExternal(url: string): Promise<void> {
    await callBridge((bridge) => bridge.externalOpen(url))
  }

  pluginsList(): Promise<PluginDescriptor[]> {
    return callBridge((bridge) => bridge.pluginsList())
  }

  async pluginsOpenFolder(): Promise<void> {
    await callBridge((bridge) => bridge.pluginsOpenFolder())
  }

  async relaunch(options: PluginRelaunchOptions = {}): Promise<void> {
    await callBridge((bridge) => bridge.appRelaunch(options))
  }

  /** 语言切换只需通知主进程；无桥时静默跳过 */
  setLocale(locale: AppLocale): void {
    if (!this.available) return
    void callBridge((bridge) => bridge.setLocale(locale)).catch(() => null)
  }
}

export const platformService = new PlatformService()
