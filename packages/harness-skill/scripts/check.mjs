#!/usr/bin/env node
/**
 * 1092 I-03（Q-01=B）：内置技能文档的包内检查入口。
 * 校验 harness-skill/skills 下每个技能的 SKILL.md 与本包 src/skill-specs.ts 的 BUILTIN_SKILL_SPECS 一致。
 * 根门禁只聚合与覆盖检查，不再 import 本包。
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSkillDocs } from '../../../scripts/lib/ai-doc-checks.mjs'
import { BUILTIN_SKILL_SPECS } from '../src/index.ts'
import { IMAGE_TOOL_IDS } from '@soforge/harness-tool'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
process.exitCode = checkSkillDocs({
  root,
  skillsDir: 'packages/harness-skill/skills',
  specs: BUILTIN_SKILL_SPECS,
  toolIds: Object.values(IMAGE_TOOL_IDS),
})
