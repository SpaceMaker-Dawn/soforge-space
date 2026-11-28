import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))
// 注意：import.meta.url 相对的是本配置文件所在目录（apps/desktop），到仓库根目录需要两级上跳。
// glob 库不认 Windows 反斜杠，先统一为正斜杠再匹配。
const hostTests = fileURLToPath(new URL('../../host/tests/**/*.test.ts', import.meta.url)).split('\\').join('/')
const clientCoreTests = fileURLToPath(new URL('../../client-core/tests/**/*.test.ts', import.meta.url)).split('\\').join('/')

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/runtime$/, replacement: `${root}src/renderer/src/runtime/index.ts` },
      { find: '@client-core', replacement: `${root}../../client-core` },
      { find: '@desktop/shared', replacement: `${root}src/shared` },
      { find: '@host', replacement: `${root}../../host/src` },
      { find: '@', replacement: `${root}src/renderer/src` },
      { find: /^node:sqlite$/, replacement: `${root}../../host/tests/helpers/node-sqlite.ts` },
    ],
  },
  test: {
    include: ['tests/**/*.test.ts', hostTests, clientCoreTests],
    environment: 'node',
  },
})
