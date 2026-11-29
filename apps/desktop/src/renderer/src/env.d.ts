/// <reference types="vite/client" />

import type { PublicAppConfig } from '@desktop/shared/config'
import type { DesktopBridge } from '@desktop/shared/ipc'

declare global {
  /** vite.web.config.ts（dev:web 浏览器预览）注入；electron-vite 产物不定义 */
  const __SF_WEB_PREVIEW__: boolean | undefined

  interface Window {
    readonly spaceforgeDesktop: DesktopBridge
    /** 主进程经 preload 注入的公共配置（不含密钥与 dev 段） */
    readonly sfConfig: PublicAppConfig
  }
}

declare module '*.json' {
  const value: Record<string, unknown>
  export default value
}

declare module '*.png' {
  const value: string
  export default value
}