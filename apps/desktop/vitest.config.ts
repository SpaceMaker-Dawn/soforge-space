import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/core$/, replacement: `${root}src/renderer/src/core/index.ts` },
      { find: /^@\/runtime$/, replacement: `${root}src/renderer/src/runtime/index.ts` },
      { find: '@desktop/shared', replacement: `${root}src/shared` },
      { find: '@', replacement: `${root}src/renderer/src` },
      { find: /^node:sqlite$/, replacement: `${root}tests/helpers/node-sqlite.ts` },
    ],
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
})