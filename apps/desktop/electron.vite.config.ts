import { fileURLToPath, URL } from 'node:url'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { devProxy } from '../../scripts/dev-proxy.mjs'

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@soforge/harness-core', '@soforge/harness-domain', '@soforge/harness-runtime', '@soforge/harness-llm', '@soforge/harness-protocol', '@soforge/harness-mode', '@soforge/harness-skill', '@soforge/harness-tool', '@soforge/harness-workflow'] })],
    resolve: {
      alias: [{ find: '@desktop/shared', replacement: resolve('./src/shared') }],
    },
    build: {
      rollupOptions: {
        // 宿主层源码位于仓库根目录 host/（B9）；desktop 仍是产品装配包。
        input: { index: resolve('../../host/src/main/index.ts') },
      },
    },
  },
  preload: {
    // 沙箱 preload 只能 require electron 等白名单模块；协议包是 ESM/TS 源码，必须打包进来
    plugins: [externalizeDepsPlugin({ exclude: ['@soforge/harness-protocol'] })],
    build: {
      rollupOptions: {
        input: { index: resolve('./src/preload/index.ts') },
      },
    },
  },
  renderer: {
    root: resolve('./src/renderer'),
    resolve: {
      alias: [
        { find: /^@\/runtime$/, replacement: resolve('./src/renderer/src/runtime/index.ts') },
        { find: '@core', replacement: resolve('../../core') },
        { find: '@desktop/shared', replacement: resolve('./src/shared') },
        { find: '@', replacement: resolve('./src/renderer/src') },
      ],
      dedupe: ['react', 'react-dom'],
    },
    plugins: [react()],
    server: {
      port: 5174,
      strictPort: true,
      host: '127.0.0.1',
      open: false,
      proxy: devProxy(),
    },
    build: {
      assetsInlineLimit: 0,
    },
  },
})
