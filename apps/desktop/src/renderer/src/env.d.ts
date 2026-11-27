/// <reference types="vite/client" />

import type { DesktopBridge } from '@desktop/shared/ipc'

declare global {
  interface Window {
    readonly spaceforgeDesktop: DesktopBridge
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