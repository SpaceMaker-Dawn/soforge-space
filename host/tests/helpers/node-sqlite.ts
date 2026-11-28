import { createRequire } from 'node:module'

// vitest 的 vite 把 node:sqlite 当成裸包解析，这里转发给 Node 内置模块
const sqlite = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')

export const DatabaseSync = sqlite.DatabaseSync
export type DatabaseSync = InstanceType<typeof DatabaseSync>