#!/usr/bin/env node
/**
 * 1087 I-08：内置技能文档的包内检查入口。
 * 校验 harness-runtime/skills 下每个技能的 SKILL.md 与 harness-domain 的 BUILTIN_SKILL_SPECS 一致。
 * 根门禁只聚合与覆盖检查，不再 import 本包。
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkSkillDocs } from '../../../scripts/lib/ai-doc-checks.mjs'
import { BUILTIN_SKILL_SPECS, IMAGE_TOOL_IDS } from '@soforge/harness-domain'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
process.exitCode = checkSkillDocs({
  root,
  specs: BUILTIN_SKILL_SPECS,
  toolIds: Object.values(IMAGE_TOOL_IDS),
})
