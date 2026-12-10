#!/usr/bin/env node
/**
 * 1093 I-03：内置技能包的包内检查入口。
 *
 * 判据（与门禁同批；根脚本只聚合，不 import 本包）：
 * 1. 内置声明 `BUILTIN_SKILL_SPECS` 与磁盘扫描 `scanSkillRoot()` 的并集 = 技能列表；
 * 2. 两侧各自无重复 id，且并集不膨胀（扫描 ⊆ 内置、内置 ⊆ 扫描）；
 * 3. 每个 `SKILL.md` 的 frontmatter 键落在 `SKILL_FRONTMATTER_KEYS` 闭集内；
 * 4. `archive` 的 `agentCallable` 归属收口：只能是 false，且 `image.archive` 只属于它。
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSkillDocs } from '../../../scripts/lib/ai-doc-checks.mjs'
import {
  BUILTIN_SKILL_SPECS,
  SKILL_FRONTMATTER_KEYS,
  scanSkillRoot,
} from '../src/index.ts'
import { IMAGE_TOOL_IDS } from '@soforge/harness-tool'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const skillsDirRel = 'packages/harness-skill/skills'
const problems = []

const specIds = new Set()
for (const spec of BUILTIN_SKILL_SPECS) {
  if (specIds.has(spec.skillId)) problems.push(`内置声明重复 id：${spec.skillId}`)
  specIds.add(spec.skillId)
}

const scanned = scanSkillRoot('project', join(root, skillsDirRel))
const scannedIds = new Set()
for (const record of scanned) {
  if (scannedIds.has(record.id)) problems.push(`扫描结果重复 id：${record.id}`)
  scannedIds.add(record.id)
  if (record.error) problems.push(`${record.entryPath}：${record.error}`)
}

for (const id of specIds) {
  if (!scannedIds.has(id)) problems.push(`内置技能 ${id} 缺少磁盘 SKILL.md`)
}
for (const id of scannedIds) {
  if (!specIds.has(id)) problems.push(`磁盘技能 ${id} 未登记到 BUILTIN_SKILL_SPECS`)
}

const union = new Set([...specIds, ...scannedIds])
if (union.size !== specIds.size || union.size !== scannedIds.size) {
  problems.push(`扫描 ∪ 内置未收敛：内置 ${specIds.size}、扫描 ${scannedIds.size}、并集 ${union.size}`)
}

const archive = BUILTIN_SKILL_SPECS.find((spec) => spec.skillId === 'archive')
if (!archive) problems.push('内置声明缺少 archive')
else if (archive.agentCallable !== false) {
  problems.push('archive 只属于工作台直连链路，agentCallable 必须为 false')
}
const archiveOwners = BUILTIN_SKILL_SPECS
  .filter((spec) => spec.toolId === IMAGE_TOOL_IDS.archive)
  .map((spec) => spec.skillId)
if (archiveOwners.join(',') !== 'archive') {
  problems.push(`image.archive 只允许绑定 archive，当前绑定：${archiveOwners.join(', ') || '无'}`)
}

if (problems.length) {
  console.error(`内置技能检查失败（${problems.length} 项）：`)
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}

console.log(
  `内置技能扫描通过：扫描 ${scannedIds.size} ∪ 内置 ${specIds.size} = ${union.size}（${[...union].join('/')}），无重复 id；archive agentCallable=false。`,
)
process.exitCode = checkSkillDocs({
  root,
  skillsDir: skillsDirRel,
  specs: BUILTIN_SKILL_SPECS,
  toolIds: Object.values(IMAGE_TOOL_IDS),
  frontmatterKeys: SKILL_FRONTMATTER_KEYS,
})
