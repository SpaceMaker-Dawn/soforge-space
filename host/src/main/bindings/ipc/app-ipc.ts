import { app, clipboard, shell } from 'electron'
import { setAppLocale } from '../../locale'
import { defaultTrayPrefs } from '../../tray'
import { IPC, isAppLocale } from '@soforge/harness-protocol'
import type {
  ConfirmPrefs,
  NotificationCapabilities,
  NotificationPrefs,
  PluginRelaunchOptions,
  SystemNotificationPayload,
  TrayPrefs,
} from '@soforge/harness-protocol'
import { defaultNotificationPrefs, isSystemNotificationCategory } from '../../notifications'
// 1097 第 14 轮：外部确认等待形态偏好（落 `confirm-prefs.json`，与通知/托盘偏好同族、各自一份文件）
import { confirmPrefsSnapshot, setConfirmPrefs } from '../../confirm-prefs'; import { setExternalConfirmPolicy } from '../../external-confirm-policy'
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
  // 1093 IX-09：启动告知的只读投影。件名以外的存档内容、路径与密钥一律不出宿主，
  // 且这里不清空暂存——界面重渲染/重载时同一条告知仍可读（每轮启动一份，不是取一次就没）。
  handle(IPC.appStartupNotice, () => services.startupNotice?.() ?? null)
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
  // 1097 第 14 轮：外部确认的等待形态（`never` / `5m` / `2m`）。「读当前值 + 写一档」两枚通道，
  // 非法或表外档位经 `setConfirmPrefs` 落回默认档 `5m`——不给半个档位进盘面，也不抬审批结果闭集。
  handle(IPC.confirmPrefs, () => confirmPrefsSnapshot())
  handle(IPC.confirmSetPrefs, (_event, patch) => setConfirmPrefs(patch as Partial<ConfirmPrefs> | null))
  // 1097 第 18a 轮：外部技能链的确认形态位（宿主**进程内**位，不落盘、不进 DB、不抬 schema 版本）。
  // 只开写侧一枚通道：读侧不经协议（宿主在调用边界现取，见 `harness-plugins.ts` 的装饰器）。
  // 非法载荷与 `null` 一律经 `setExternalConfirmPolicy` 整对丢回缺省 `ask` ⇒ 冷启动、推送失败、
  // 复位三处同一形态（逐次确认），界面上不存在「半个覆盖」。追加在本函数末尾是为不动 `:84` 的行锚。
  handle(IPC.externalConfirmPolicySet, (_event, value) => {
    setExternalConfirmPolicy(value as { policyOverride?: unknown; policyReason?: unknown } | null)
    return null
  })
}
