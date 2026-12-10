import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// 与 ui/react-ui/src/test/setup.ts 对齐：清理 DOM 与设备上的主题/偏好残留。
afterEach(() => {
  if (typeof document !== 'undefined') {
    cleanup()
    document.documentElement.removeAttribute('data-theme-style')
    document.documentElement.removeAttribute('data-theme-mode')
    document.documentElement.removeAttribute('data-ui-theme')
    document.documentElement.removeAttribute('color-scheme')
  }
  if (typeof localStorage !== 'undefined') localStorage.clear()
})
