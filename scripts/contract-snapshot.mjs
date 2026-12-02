#!/usr/bin/env node
/**
 * MCP 契约快照（1068 I-01/I-02；1087 I-03 扩展返回体形状）。
 *
 * 直接从源码提取两类冻结面，生成可 diff 的 JSON 快照：
 * 1. `tools/list`：`packages/harness-runtime/src/mcp.ts` 的 `toolDefinitions()` 四工具定义；
 * 2. `skills.list` 返回体字段集：`packages/harness-protocol/src/index.ts` 的
 *    `HARNESS_SKILL_DESCRIPTOR_FIELDS`（与 `HarnessSkillDescriptor` 由类型级断言绑定）。
 *
 * 它证明的是「源码中的契约形状没变」，不是运行时行为；运行时行为仍需真实调用样本与单测。
 * 四工具段保留独立 `toolsSha256`，便于沿用 1068 基线的 sha 复算。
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
const PROTOCOL_INDEX = join(ROOT, 'packages/harness-protocol/src/index.ts')
const SNAPSHOT = join(ROOT, 'gates/mcp-tools.snapshot.json')

function fail(message) {
  console.error(message)
  process.exit(2)
}

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

if (!existsSync(SOURCE)) fail(`未找到源文件：${SOURCE}`)
if (!existsSync(PROTOCOL_INDEX)) fail(`未找到源文件：${PROTOCOL_INDEX}`)

/** 从 TS 源码中取 `export const NAME = [ ... ]` 的字面量字符串数组（不执行产品代码）。 */
function extractStringArray(file, name) {
  const sourceText = readFileSync(file, 'utf8')
  const sourceFile = ts.createSourceFile(file, sourceText, ts.ScriptTarget.ES2022, true)
  const unwrap = (node) => {
    let current = node
    while (
      current &&
      (ts.isAsExpression(current) ||
        ts.isParenthesizedExpression(current) ||
        (typeof ts.isSatisfiesExpression === 'function' && ts.isSatisfiesExpression(current)))
    ) {
      current = current.expression
    }
    return current
  }
  let values = null
  const visit = (node) => {
    if (values) return
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      const initializer = unwrap(node.initializer)
      if (initializer && ts.isArrayLiteralExpression(initializer)) {
        values = initializer.elements.map((element) => {
          const literal = unwrap(element)
          return literal && ts.isStringLiteral(literal) ? literal.text : null
        })
        if (values.some((value) => value === null)) fail(`${name} 含非字符串字面量元素`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  if (!values) fail(`未找到 ${name} 的字符串数组定义：${file}`)
  return values
}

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

const toolSnapshot = {
  source: 'packages/harness-runtime/src/mcp.ts',
  toolCount: tools.length,
  tools: tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  })),
}
// 与 1068 基线同一序列化方式，保证原四工具 sha 可继续复算
const toolsSha256 = sha256(`${JSON.stringify(toolSnapshot, null, 2)}\n`)

const skillDescriptorFields = extractStringArray(PROTOCOL_INDEX, 'HARNESS_SKILL_DESCRIPTOR_FIELDS')
const skillsListSnapshot = {
  source: 'packages/harness-protocol/src/index.ts',
  interface: 'HarnessSkillDescriptor',
  fields: skillDescriptorFields,
  sha256: sha256(`${JSON.stringify(skillDescriptorFields)}\n`),
}

const snapshot = {
  source: toolSnapshot.source,
  toolCount: toolSnapshot.toolCount,
  tools: toolSnapshot.tools,
  toolsSha256,
  skillsList: skillsListSnapshot,
}

const digest = sha256(`${JSON.stringify(snapshot, null, 2)}\n`)
const payload = `${JSON.stringify({ ...snapshot, sha256: digest }, null, 2)}\n`

// 默认比对（B13）：覆写基线必须显式 --write，避免门禁误触发改基线。
const mode = process.argv.includes('--write') ? 'write' : 'check'

if (mode === 'check') {
  if (!existsSync(SNAPSHOT)) fail(`基线不存在：${SNAPSHOT}`)
  const current = readFileSync(SNAPSHOT, 'utf8')
  if (current !== payload) {
    console.error('MCP 契约快照不一致：工具定义或 skills.list 描述符字段集发生变化。')
    console.error(`基线：${SNAPSHOT}`)
    process.exit(1)
  }
  console.log(
    `MCP 契约快照一致（${snapshot.toolCount} 个工具，tools sha256 ${toolsSha256.slice(0, 12)}…；`
    + `skills.list 字段 ${skillDescriptorFields.length} 个，sha256 ${skillsListSnapshot.sha256.slice(0, 12)}…）。`,
  )
} else {
  mkdirSync(dirname(SNAPSHOT), { recursive: true })
  writeFileSync(SNAPSHOT, payload, 'utf8')
  console.log(
    `已写入 ${SNAPSHOT}（${snapshot.toolCount} 个工具，tools sha256 ${toolsSha256.slice(0, 12)}…；`
    + `skills.list 字段 ${skillDescriptorFields.length} 个）。`,
  )
}
