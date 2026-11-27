import type {
  AppCommand,
  AppInfo,
  AppLocale,
  PluginDescriptor,
  PluginRelaunchOptions,
  TrayPrefs,
  WindowState,
} from '@desktop/shared/ipc'
import { callBridge, desktopBridge, hasDesktopBridge } from '../adapters/electron/bridge'

/** 根服务：应用信息、窗口、托盘、外链与本机语言通知 */
export class PlatformService {
  get available(): boolean {
    return hasDesktopBridge()
  }

  appInfo(): Promise<AppInfo> {
    return callBridge((bridge) => bridge.info())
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
    if (!this.available) return { closeToTray: true }
    return callBridge((bridge) => bridge.trayPrefs())
  }

  async setTrayPrefs(patch: Partial<TrayPrefs>): Promise<TrayPrefs> {
    if (!this.available) return { closeToTray: true }
    return callBridge((bridge) => bridge.setTrayPrefs(patch))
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
