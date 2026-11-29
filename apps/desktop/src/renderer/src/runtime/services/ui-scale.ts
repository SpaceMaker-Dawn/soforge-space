import type { UiFontSize } from '@core'
import { UI_FONT_SCALES, normalizeUiFontSize } from '@core'
import { prefsService, prefsStore } from './prefs'
import { createStore, useStore } from '../store'

/**
 * 界面整体缩放（REQ-1077）：除会话文字外的全部界面按档位等比缩放。
 *
 * 缩放经 preload 的 `setUiScale` 交给 Chromium 窗口缩放；`--ui-zoom` 只在
 * 缩放实际生效时写入，供会话字号做反向补偿（浏览器预览无桥时不得写入，
 * 否则会话文字会被错误缩小/放大）。
 */
export function applyUiFontSize(size: UiFontSize): UiFontSize {
  const next = normalizeUiFontSize(size)
  const factor = UI_FONT_SCALES[next]
  const bridge = typeof window === 'undefined' ? undefined : window.spaceforgeDesktop
  if (bridge?.setUiScale) {
    bridge.setUiScale(factor)
    document.documentElement.style.setProperty('--ui-zoom', String(factor))
  } else if (typeof document !== 'undefined') {
    document.documentElement.style.removeProperty('--ui-zoom')
  }
  return next
}

/** 启动时按偏好恢复档位；非法或缺失值回落「中」（100%）。 */
export function initUiFontSize(): UiFontSize {
  const size = normalizeUiFontSize(prefsService.state.uiFontSize)
  if (prefsService.state.uiFontSize !== size) prefsService.update({ uiFontSize: size })
  return applyUiFontSize(size)
}

/** 选择后立即生效并尝试持久化；写入失败时仅本次运行生效。 */
export function setUiFontSize(size: UiFontSize): UiFontSize {
  const next = normalizeUiFontSize(size)
  prefsService.update({ uiFontSize: next })
  uiFontSizeStore.set(next)
  return applyUiFontSize(next)
}

export function currentUiFontSize(): UiFontSize {
  return normalizeUiFontSize(prefsService.state.uiFontSize)
}

export const uiFontSizeStore = createStore<UiFontSize>(currentUiFontSize())

export function useUiFontSize(): UiFontSize {
  return useStore(uiFontSizeStore)
}

export { prefsStore }
