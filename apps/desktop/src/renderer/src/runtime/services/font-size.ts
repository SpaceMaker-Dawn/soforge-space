import type { FontSize } from '@client-core'
import { normalizeFontSize } from '@client-core'
import { prefsService, prefsStore } from './prefs'
import { createStore, useStore } from '../store'

/**
 * 会话文字档位（REQ-1062）。
 *
 * 根节点 `data-font-size` 只驱动会话正文与提示词输入框的字号变量，
 * 不缩放导航、设置界面、窗口或生成参数；语言与主题各有既有服务，不在此处重复。
 */
export function applyFontSize(size: FontSize): FontSize {
  const next = normalizeFontSize(size)
  if (typeof document !== 'undefined') document.documentElement.dataset.fontSize = next
  return next
}

/** 启动时按偏好恢复档位；非法或缺失值回落「小」。 */
export function initFontSize(): FontSize {
  const size = normalizeFontSize(prefsService.state.fontSize)
  if (prefsService.state.fontSize !== size) prefsService.update({ fontSize: size })
  return applyFontSize(size)
}

/** 选择后立即生效并尝试持久化；写入失败时仅本次运行生效。 */
export function setFontSize(size: FontSize): FontSize {
  const next = normalizeFontSize(size)
  prefsService.update({ fontSize: next })
  fontSizeStore.set(next)
  return applyFontSize(next)
}

export function currentFontSize(): FontSize {
  return normalizeFontSize(prefsService.state.fontSize)
}

export const fontSizeStore = createStore<FontSize>(currentFontSize())

export function useFontSize(): FontSize {
  return useStore(fontSizeStore)
}

export { prefsStore }