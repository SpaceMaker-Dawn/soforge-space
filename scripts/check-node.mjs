#!/usr/bin/env node
/**
 * Node 运行时检查（1068 I-01）。
 *
 * `apps/desktop/src/main/workspace-db.ts` 依赖 `node:sqlite` 的 serialize/deserialize，
 * 该 API 在 Node 22.23 上不存在，会让 7 个既有测试以难以理解的方式失败。
 * 这里提前给出可读结论，而不是让 vitest 抛 TypeError。
 */
import { DatabaseSync } from 'node:sqlite'

const required = '24.16.0'
const version = process.versions.node
const [major = 0, minor = 0] = version.split('.').map(Number)

let serialize = false
try {
  const db = new DatabaseSync(':memory:')
  serialize = typeof db.serialize === 'function' && typeof db.deserialize === 'function'
  db.close()
} catch {
  serialize = false
}

const tooOld = major < 24 || (major === 24 && minor < 16)
if (tooOld || !serialize) {
  console.error(`[check-node] 需要 Node >= ${required}，当前 ${version}。`)
  console.error('[check-node] 当前运行时的 node:sqlite 缺少 serialize/deserialize，桌面测试会失败。')
  console.error('[check-node] 请切换到 Node 24（例如 C:\\Program Files\\nodejs\\node.exe）后重试。')
  process.exit(1)
}

console.log(`[check-node] Node ${version} 满足要求（>= ${required}）。`)
