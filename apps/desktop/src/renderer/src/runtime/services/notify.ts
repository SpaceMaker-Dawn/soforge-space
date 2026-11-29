import type { Notifier, NotifyTone } from '@core'
import { createStore } from '../store'

export interface ToastState {
  visible: boolean
  message: string
}

export const toastStore = createStore<ToastState>({ visible: false, message: '' })

let timer: ReturnType<typeof setTimeout> | null = null

export function showToast(message: string, duration = 2400): void {
  if (timer !== null) clearTimeout(timer)
  toastStore.set({ message, visible: true })
  timer = setTimeout(() => {
    toastStore.set({ visible: false, message })
    timer = null
  }, duration)
}

/** 根服务：应用内顶部提示；桌面系统通知由宿主 NotificationController 投递。 */
export class NotifyService implements Notifier {
  notify(message: string, _tone: NotifyTone = 'info'): void {
    showToast(message)
  }
}

export const notifyService = new NotifyService()