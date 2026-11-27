import { fileURLToPath, URL } from 'node:url'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { devProxy } from '../../scripts/dev-proxy.mjs'

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: ['@spaceforge/harness-core', '@spaceforge/harness-domain', '@spaceforge/harness-runtime', '@spaceforge/harness-llm'] })],
    build: {
      rollupOptions: {
        input: { index: resolve('./src/main/index.ts') },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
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
        { find: /^@\/core$/, replacement: resolve('./src/renderer/src/core/index.ts') },
        { find: /^@\/runtime$/, replacement: resolve('./src/renderer/src/runtime/index.ts') },
        { find: '@', replacement: resolve('./src/renderer/src') },
        { find: '@desktop/shared', replacement: resolve('./src/shared') },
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