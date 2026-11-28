import type { TrayPrefs } from '@desktop/shared/ipc'

export type CloseAction = 'hide' | 'confirm' | 'quit'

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
  if (hasTray && prefs.closeToTray) return 'hide'
  return shouldConfirmQuit(runningTasks) ? 'confirm' : 'quit'
}

export function shouldConfirmQuit(runningTasks: number): boolean {
  return runningTasks > 0
}
