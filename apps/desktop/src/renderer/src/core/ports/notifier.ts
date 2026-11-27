export type NotifyTone = 'info' | 'success' | 'error'

/** 顶部提示；系统通知属于 P1，由运行时决定是否落地 */
export interface Notifier {
  notify(message: string, tone?: NotifyTone): void
}
