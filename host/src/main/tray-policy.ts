import {
  DEFAULT_TRAY_PREFS,
  TRAY_CLOSE_BEHAVIORS,
  type TrayCloseBehavior,
  type TrayPrefs,
} from '@spaceforge/harness-protocol'

export type CloseAction = 'hide' | 'ask' | 'confirm' | 'quit'

export function isTrayCloseBehavior(value: unknown): value is TrayCloseBehavior {
  return typeof value === 'string' && (TRAY_CLOSE_BEHAVIORS as readonly string[]).includes(value)
}

/** 旧版只有 closeToTray；读取时补齐 closeBehavior，并始终让两个字段保持一致。 */
export function normalizeTrayPrefs(value: unknown): TrayPrefs {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ...DEFAULT_TRAY_PREFS }
  }
  const raw = value as Partial<Record<keyof TrayPrefs, unknown>>
  const closeBehavior = isTrayCloseBehavior(raw.closeBehavior)
    ? raw.closeBehavior
    : raw.closeToTray === false
      ? 'quit'
      : DEFAULT_TRAY_PREFS.closeBehavior
  return { closeBehavior, closeToTray: closeBehavior === 'minimize-to-tray' }
}

export const MAX_TRAY_TASK_COUNT = 99

export function normalizeTaskCount(value: unknown): number {
  const count = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(count) || count <= 0) return 0
  return Math.min(MAX_TRAY_TASK_COUNT, Math.floor(count))
}

export function resolveCloseAction(
  prefs: TrayPrefs,
  quitting: boolean,
  hasTray: boolean,
  runningTasks: number,
): CloseAction {
  if (quitting) return 'quit'
  // 没有托盘宿主时不能隐藏，否则窗口将无法再次唤起。
  if (!hasTray) return shouldConfirmQuit(runningTasks) ? 'confirm' : 'quit'
  // 兼容旧渲染层或旧实现只传 closeToTray 的调用方。
  const closeBehavior = prefs.closeBehavior ?? (prefs.closeToTray ? 'minimize-to-tray' : 'quit')
  if (closeBehavior === 'minimize-to-tray') return 'hide'
  if (closeBehavior === 'ask') return 'ask'
  return shouldConfirmQuit(runningTasks) ? 'confirm' : 'quit'
}

export function shouldConfirmQuit(runningTasks: number): boolean {
  return runningTasks > 0
}
