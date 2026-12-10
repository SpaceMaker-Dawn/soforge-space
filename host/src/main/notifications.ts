import { readFileSync, writeFileSync } from 'node:fs'
import { Notification as ElectronNotification, shell } from 'electron'
import type { BrowserWindow } from 'electron'
import {
  DEFAULT_NOTIFICATION_PREFS,
  NOTIFICATION_DELIVERIES,
  type NotificationCapabilities,
  type NotificationDelivery,
  type NotificationPrefs,
  type SystemNotificationCategory,
} from '@soforge/harness-protocol'
import { tNative } from './locale'

export const NOTIFICATION_PREFS_FILE = 'notification-prefs.json'

const SYSTEM_NOTIFICATION_CATEGORIES: readonly SystemNotificationCategory[] = [
  'turn-complete',
  'permission-request',
  'waiting-answer',
]

export function defaultNotificationPrefs(): NotificationPrefs {
  return { ...DEFAULT_NOTIFICATION_PREFS }
}

export function isNotificationDelivery(value: unknown): value is NotificationDelivery {
  return typeof value === 'string' && (NOTIFICATION_DELIVERIES as readonly string[]).includes(value)
}

export function isSystemNotificationCategory(value: unknown): value is SystemNotificationCategory {
  return typeof value === 'string'
    && (SYSTEM_NOTIFICATION_CATEGORIES as readonly string[]).includes(value)
}

/** 缺字段、旧文件与非法值一律回到稳定默认值。 */
export function normalizeNotificationPrefs(value: unknown): NotificationPrefs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return defaultNotificationPrefs()
  }
  const raw = value as Partial<Record<keyof NotificationPrefs, unknown>>
  return {
    turnComplete: isNotificationDelivery(raw.turnComplete)
      ? raw.turnComplete
      : DEFAULT_NOTIFICATION_PREFS.turnComplete,
    permissionRequest:
      typeof raw.permissionRequest === 'boolean'
        ? raw.permissionRequest
        : DEFAULT_NOTIFICATION_PREFS.permissionRequest,
    waitingAnswer:
      typeof raw.waitingAnswer === 'boolean'
        ? raw.waitingAnswer
        : DEFAULT_NOTIFICATION_PREFS.waitingAnswer,
  }
}

/**
 * 轮次完成可配置投递时机；权限请求与等待回答是独立开关。
 * 用户在前台时，仅 always 模式仍会弹出系统通知。
 */
export function shouldDeliverNotification(
  prefs: NotificationPrefs,
  category: SystemNotificationCategory,
  focused: boolean,
): boolean {
  if (category === 'turn-complete') {
    if (prefs.turnComplete === 'always') return true
    if (prefs.turnComplete === 'unfocused') return !focused
    return false
  }
  if (category === 'permission-request') return prefs.permissionRequest
  return prefs.waitingAnswer
}

export function defaultNotificationText(category: SystemNotificationCategory): { title: string; body: string } {
  if (category === 'permission-request') {
    return {
      title: tNative('notifications.permissionTitle'),
      // 兜底位没有技能名可填（`{skill}` 传空串会漏出「请求执行技能 ，」这样的破句），
      // 故正文复用无占位符的等待回答句；带技能名的正文由调用方显式给出。
      body: tNative('notifications.waitingBody'),
    }
  }
  if (category === 'waiting-answer') {
    return {
      title: tNative('notifications.waitingTitle'),
      body: tNative('notifications.waitingBody'),
    }
  }
  return {
    title: tNative('notifications.runCompleteTitle'),
    body: tNative('notifications.runCompleteBody'),
  }
}

export interface NotificationControllerDeps {
  prefsFile: string
  getWindow: () => BrowserWindow | null
  showWindow: () => void
}

export class NotificationController {
  private prefs: NotificationPrefs
  private readonly active = new Set<ElectronNotification>()

  constructor(private readonly deps: NotificationControllerDeps) {
    this.prefs = readPrefs(deps.prefsFile)
  }

  snapshot(): NotificationPrefs {
    return { ...this.prefs }
  }

  setPrefs(patch: Partial<NotificationPrefs>): NotificationPrefs {
    if (!patch || typeof patch !== 'object') return this.snapshot()
    this.prefs = normalizeNotificationPrefs({ ...this.prefs, ...patch })
    try {
      writeFileSync(this.deps.prefsFile, JSON.stringify(this.prefs))
    } catch {
      // 偏好写入失败只影响下次启动，当前会话仍然生效。
    }
    return this.snapshot()
  }

  capabilities(): NotificationCapabilities {
    return {
      supported: ElectronNotification.isSupported(),
      systemSettings: process.platform === 'win32' || process.platform === 'darwin',
    }
  }

  notify(
    category: SystemNotificationCategory,
    title?: string,
    body?: string,
  ): boolean {
    if (!ElectronNotification.isSupported()) return false
    const focused = Boolean(this.deps.getWindow()?.isFocused())
    if (!shouldDeliverNotification(this.prefs, category, focused)) return false
    const fallback = defaultNotificationText(category)
    try {
      const notification = new ElectronNotification({
        title: cleanText(title) || fallback.title,
        body: cleanText(body) || fallback.body,
      })
      const release = () => this.active.delete(notification)
      notification.once('close', release)
      notification.once('failed', release)
      notification.on('click', () => {
        this.deps.showWindow()
        release()
      })
      this.active.add(notification)
      notification.show()
      return true
    } catch {
      return false
    }
  }

  async openSystemSettings(): Promise<boolean> {
    const target = process.platform === 'win32'
      ? 'ms-settings:notifications'
      : process.platform === 'darwin'
        ? 'x-apple.systempreferences:com.apple.Notifications-Settings.extension'
        : null
    if (!target) return false
    try {
      await shell.openExternal(target)
      return true
    } catch {
      return false
    }
  }
}

function cleanText(value: string | undefined): string {
  return typeof value === 'string' ? value.trim().slice(0, 500) : ''
}

function readPrefs(file: string): NotificationPrefs {
  try {
    return normalizeNotificationPrefs(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return defaultNotificationPrefs()
  }
}