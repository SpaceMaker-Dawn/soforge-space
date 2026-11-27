import {
  applyDesktopLocale,
  desktopLocaleOptions,
  isDesktopLocale,
  readDesktopLocale,
  translate,
  useLocale,
  type DesktopLocale,
} from '@/runtime/services/i18n'

export {
  applyDesktopLocale,
  desktopLocaleOptions,
  isDesktopLocale,
  readDesktopLocale,
  translate,
  type DesktopLocale,
}

export type TranslateParams = Record<string, unknown> | number

export interface I18nContext {
  t: (key: string, countOrNamed?: TranslateParams, named?: Record<string, unknown>) => string
  locale: DesktopLocale
  setLocale: (locale: DesktopLocale) => void
  options: typeof desktopLocaleOptions
}

/** 与 vue-i18n 的 useI18n 对齐：只取 t 与 locale；locale 变化触发重渲染 */
export function useI18n(): I18nContext {
  const locale = useLocale()
  return {
    t: translate,
    locale,
    setLocale: applyDesktopLocale,
    options: desktopLocaleOptions,
  }
}