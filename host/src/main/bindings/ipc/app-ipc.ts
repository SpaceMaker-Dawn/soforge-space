import { app, clipboard, shell } from 'electron'
import { setAppLocale } from '../../locale'
import { defaultTrayPrefs } from '../../tray'
import { IPC, isAppLocale } from '@spaceforge/harness-protocol'
import type {
  NotificationCapabilities,
  NotificationPrefs,
  PluginRelaunchOptions,
  SystemNotificationPayload,
  TrayPrefs,
} from '@spaceforge/harness-protocol'
import { defaultNotificationPrefs, isSystemNotificationCategory } from '../../notifications'
import type { IpcHandle, IpcServices } from './transport'

const SAFE_MODE = process.argv.includes('--safe-mode')

export function registerAppIpc(handle: IpcHandle, services: IpcServices): void {
  handle(IPC.appInfo, () => ({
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
  handle(IPC.appSetLocale, (_event, locale) => {
    if (!isAppLocale(locale)) throw new Error('unsupported locale')
    setAppLocale(locale)
    services.tray()?.refresh()
    return null
  })
  handle<TrayPrefs>(IPC.trayPrefs, () => services.tray()?.snapshot() ?? defaultTrayPrefs())
  handle<TrayPrefs>(IPC.traySetPrefs, (_event, patch) => {
    const candidate = patch as Partial<TrayPrefs> | null
    if (!candidate || typeof candidate !== 'object') throw new Error('托盘偏好不合法')
    return services.tray()?.setPrefs(candidate) ?? defaultTrayPrefs()
  })
  handle<NotificationPrefs>(IPC.notificationPrefs, () =>
    services.notifications()?.snapshot() ?? defaultNotificationPrefs(),
  )
  handle<NotificationPrefs>(IPC.notificationSetPrefs, (_event, patch) => {
    const candidate = patch as Partial<NotificationPrefs> | null
    if (!candidate || typeof candidate !== 'object') throw new Error('通知偏好不合法')
    return services.notifications()?.setPrefs(candidate) ?? defaultNotificationPrefs()
  })
  handle<NotificationCapabilities>(IPC.notificationCapabilities, () =>
    services.notifications()?.capabilities() ?? { supported: false, systemSettings: false },
  )
  handle<{ shown: boolean }>(IPC.notificationShow, (_event, payload) => {
    const candidate = payload as SystemNotificationPayload | null
    if (!candidate || typeof candidate !== 'object' || !isSystemNotificationCategory(candidate.category)) {
      throw new Error('系统通知参数不合法')
    }
    if (candidate.title !== undefined && typeof candidate.title !== 'string') {
      throw new Error('系统通知标题不合法')
    }
    if (candidate.body !== undefined && typeof candidate.body !== 'string') {
      throw new Error('系统通知正文不合法')
    }
    return { shown: services.notifications()?.notify(candidate.category, candidate.title, candidate.body) ?? false }
  })
  handle<{ opened: boolean }>(IPC.notificationOpenSettings, async () => ({
    opened: (await services.notifications()?.openSystemSettings()) ?? false,
  }))
  handle(IPC.appTaskCount, (_event, count) => {
    services.tray()?.setRunningTasks(count)
    return null
  })
  handle(IPC.appQuit, async () => {
    const tray = services.tray()
    if (tray) await tray.requestQuit()
    else app.quit()
    return null
  })
  handle(IPC.appQuitReady, () => {
    services.tray()?.notifyQuitReady()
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
