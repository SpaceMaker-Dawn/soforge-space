import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { devProxy } from '../../scripts/dev-proxy.mjs'

// 仅用于在浏览器里核对渲染层与设计稿状态；产品运行入口是 electron-vite。
export default defineConfig({
  root: fileURLToPath(new URL('./src/renderer', import.meta.url)),
  resolve: {
    alias: [
      {
        find: /^@\/runtime$/,
        replacement: fileURLToPath(new URL('./src/renderer/src/runtime/index.ts', import.meta.url)),
      },
      {
        find: '@core',
        replacement: fileURLToPath(new URL('../../core', import.meta.url)),
      },
      { find: '@desktop/shared', replacement: fileURLToPath(new URL('./src/shared', import.meta.url)) },
      { find: '@', replacement: fileURLToPath(new URL('./src/renderer/src', import.meta.url)) },
    ],
    dedupe: ['react', 'react-dom'],
  },
  plugins: [react()],
  define: {
    // 浏览器预览没有 preload 宿主；显式声明 web 形态，启动门按降级处理
    __SF_WEB_PREVIEW__: JSON.stringify(true),
  },
  server: {
    port: 5199,
    strictPort: true,
    host: '127.0.0.1',
    open: false,
    proxy: devProxy(),
  },
})