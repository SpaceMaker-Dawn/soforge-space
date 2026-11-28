/** 六语言词条入口；核心层只面向键，不持有文案 */
export interface Translator {
  locale(): string
  t(key: string, params?: Record<string, unknown>): string
}
