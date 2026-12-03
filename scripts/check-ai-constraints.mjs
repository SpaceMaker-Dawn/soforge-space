#!/usr/bin/env node
/**
 * AI 约束门禁（docs/AI-CONSTRAINTS.md）——1087 I-08 起为**聚合与覆盖检查**。
 *
 * 设计变更：本脚本不再 import 任何产品包，也不做逐格比对。
 * 每个受约束的包自带 `scripts/check.mjs` 入口，校验自己的 `AGENT.md` / `SKILL.md` / `RESOLUTION.md`；
 * 本脚本只做两件事：
 * 1. 覆盖检查：`packages/harness-agent-*` 都必须登记检查入口，入口文件必须存在；
 * 2. 聚合：逐个执行包内检查入口，任一失败则整体失败。
 *
 * 这样门禁不再是「import 被测实现再自证」的中心校验器（第二轮评审 A-05）：
 * 校验逻辑与被测代码同包，但根脚本不持有产品知识，新增智能体只需加一行登记与包内入口。
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

const CHECKS = [
  { pkg: 'harness-agent-character', script: 'packages/harness-agent-character/scripts/check.mjs' },
  { pkg: 'harness-agent-scene', script: 'packages/harness-agent-scene/scripts/check.mjs' },
  { pkg: 'harness-agent-monster', script: 'packages/harness-agent-monster/scripts/check.mjs' },
  { pkg: 'harness-agent-weapon', script: 'packages/harness-agent-weapon/scripts/check.mjs' },
  { pkg: 'harness-agent-vehicle', script: 'packages/harness-agent-vehicle/scripts/check.mjs' },
  { pkg: 'harness-agent-ecommerce', script: 'packages/harness-agent-ecommerce/scripts/check.mjs' },
  { pkg: 'harness-agent-food', script: 'packages/harness-agent-food/scripts/check.mjs' },
  { pkg: 'harness-agent-furniture', script: 'packages/harness-agent-furniture/scripts/check.mjs' },
  { pkg: 'harness-runtime', script: 'packages/harness-runtime/scripts/check.mjs' },
  { pkg: 'harness-domain', script: 'packages/harness-domain/scripts/check.mjs' },
]

const problems = []

// 覆盖检查：新增智能体包必须登记检查入口
const agentDirs = readdirSync(join(ROOT, 'packages'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name.startsWith('harness-agent-') && entry.name !== 'harness-agent')
  .map((entry) => entry.name)
for (const dir of agentDirs) {
  if (!CHECKS.some((check) => check.pkg === dir)) {
    problems.push(`packages/${dir}: 未登记 AI 约束检查入口（新增智能体必须补 AGENT.md 与包内 check.mjs）`)
  }
}
for (const check of CHECKS) {
  if (!existsSync(join(ROOT, check.script))) {
    problems.push(`${check.script}: 包内检查入口不存在`)
  }
}

// 根脚本不得持有产品知识：静态断言自身没有产品包 import
const selfSource = readFileSync(fileURLToPath(import.meta.url), 'utf8')
if (/from\s+['"]@(?:soforge|spaceforge)\//.test(selfSource)) {
  problems.push('scripts/check-ai-constraints.mjs: 根门禁不得 import 产品包（应下沉到包内检查入口）')
}

if (problems.length) {
  console.error(`AI 约束检查未执行（${problems.length} 项覆盖问题）：`)
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}

// 聚合：逐个执行包内检查入口（各自输出自己的通过/失败原因）
const failures = []
for (const check of CHECKS) {
  const result = spawnSync(process.execPath, [join(ROOT, check.script)], { cwd: ROOT, stdio: 'inherit' })
  if (result.status !== 0) failures.push(`${check.pkg}（exit ${result.status ?? 'unknown'}）`)
}

if (failures.length) {
  console.error(`AI 约束检查失败（${failures.length}/${CHECKS.length} 个包内入口未通过）：`)
  for (const failure of failures) console.error('  - ' + failure)
  process.exit(1)
}

console.log(
  `AI 约束检查通过：${CHECKS.length} 个包内检查入口（${agentDirs.length} 个智能体 + 内置技能 + 分辨率词表）；`
  + '根脚本只做聚合与覆盖检查，不 import 产品包。',
)
