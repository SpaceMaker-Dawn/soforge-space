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
        find: /^@\/core$/,
        replacement: fileURLToPath(new URL('./src/renderer/src/core/index.ts', import.meta.url)),
      },
      {
        find: /^@\/runtime$/,
        replacement: fileURLToPath(new URL('./src/renderer/src/runtime/index.ts', import.meta.url)),
      },
      { find: '@', replacement: fileURLToPath(new URL('./src/renderer/src', import.meta.url)) },
      { find: '@desktop/shared', replacement: fileURLToPath(new URL('./src/shared', import.meta.url)) },
    ],
    dedupe: ['react', 'react-dom'],
  },
  plugins: [react()],
  server: {
    port: 5199,
    strictPort: true,
    host: '127.0.0.1',
    open: false,
    proxy: devProxy(),
  },
})