#!/usr/bin/env node
/**
 * MCP 契约快照（1068 I-01/I-02）。
 *
 * 直接从 packages/harness-runtime/src/mcp.ts 的 toolDefinitions() 提取四工具定义，
 * 生成可 diff 的 JSON 快照。它证明的是「源码中的工具定义没变」，不是运行时行为；
 * 运行时行为仍需 AC-07 的真实调用样本。
 *
 * 用法：
 *   node scripts/contract-snapshot.mjs --write   写入基线
 *   node scripts/contract-snapshot.mjs --check   与基线比较，不一致时退出 1
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import ts from 'typescript'

const ROOT = process.cwd()
const SOURCE = join(ROOT, 'packages/harness-runtime/src/mcp.ts')
const SNAPSHOT = join(ROOT, 'docs/02-需求/1068/baseline/mcp-tools.snapshot.json')

function fail(message) {
  console.error(message)
  process.exit(2)
}

if (!existsSync(SOURCE)) fail(`未找到源文件：${SOURCE}`)

const sourceText = readFileSync(SOURCE, 'utf8')
const sourceFile = ts.createSourceFile(SOURCE, sourceText, ts.ScriptTarget.ES2022, true)

let body = null
for (const statement of sourceFile.statements) {
  if (ts.isFunctionDeclaration(statement) && statement.name?.text === 'toolDefinitions' && statement.body) {
    body = statement.body
    break
  }
}

if (!body) fail('未找到 toolDefinitions() 函数')

const inner = sourceText.slice(body.getStart(sourceFile) + 1, body.getEnd() - 1)
let tools
try {
  tools = new Function(inner)()
} catch (error) {
  fail(`无法求值 toolDefinitions()：${error instanceof Error ? error.message : String(error)}`)
}

if (!Array.isArray(tools)) fail('toolDefinitions() 未返回数组')

const snapshot = {
  source: 'packages/harness-runtime/src/mcp.ts',
  toolCount: tools.length,
  tools: tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  })),
}

const serialized = `${JSON.stringify(snapshot, null, 2)}\n`
const digest = createHash('sha256').update(serialized).digest('hex')
const payload = `${JSON.stringify({ ...snapshot, sha256: digest }, null, 2)}\n`

// 默认比对（B13）：覆写基线必须显式 --write，避免门禁误触发改基线。
const mode = process.argv.includes('--write') ? 'write' : 'check'

if (mode === 'check') {
  if (!existsSync(SNAPSHOT)) fail(`基线不存在：${SNAPSHOT}`)
  const current = readFileSync(SNAPSHOT, 'utf8')
  if (current !== payload) {
    console.error('MCP 契约快照不一致：工具名、描述或 inputSchema 发生变化。')
    console.error(`基线：${SNAPSHOT}`)
    process.exit(1)
  }
  console.log(`MCP 契约快照一致（${snapshot.toolCount} 个工具，sha256 ${digest.slice(0, 12)}…）。`)
} else {
  mkdirSync(dirname(SNAPSHOT), { recursive: true })
  writeFileSync(SNAPSHOT, payload, 'utf8')
  console.log(`已写入 ${SNAPSHOT}（${snapshot.toolCount} 个工具，sha256 ${digest.slice(0, 12)}…）。`)
}
