import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))
// 注意：import.meta.url 相对的是本配置文件所在目录（apps/desktop），到仓库根目录需要两级上跳。
// glob 库不认 Windows 反斜杠，先统一为正斜杠再匹配。
const hostTests = fileURLToPath(new URL('../../host/tests/**/*.test.ts', import.meta.url)).split('\\').join('/')
const coreTests = fileURLToPath(new URL('../../core/tests/**/*.test.ts', import.meta.url)).split('\\').join('/')

/**
 * 1093 DEF-11：node 项目保持既有逻辑测试；dom 项目按 react-ui 的基线跑 react-ui 组件树。
 * 两个项目都要各自声明 alias（vitest projects 不继承根级 resolve）。
 */
const aliases = [
  { find: /^@\/runtime$/, replacement: `${root}src/renderer/src/runtime/index.ts` },
  { find: '@core', replacement: `${root}../../core` },
  { find: '@desktop/shared', replacement: `${root}src/shared` },
  { find: '@host', replacement: `${root}../../host/src` },
  { find: '@', replacement: `${root}src/renderer/src` },
  { find: /^node:sqlite$/, replacement: `${root}../../host/tests/helpers/node-sqlite.ts` },
]

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias: aliases },
        test: {
          name: 'node',
          include: ['tests/**/*.test.ts', hostTests, coreTests],
          environment: 'node',
          restoreMocks: true,
          clearMocks: true,
        },
      },
      {
        plugins: [react()],
        resolve: { alias: aliases },
        test: {
          name: 'dom',
          include: ['tests/renderer/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['./tests/renderer/setup.ts'],
          restoreMocks: true,
          clearMocks: true,
        },
      },
    ],
  },
})
