#!/usr/bin/env node
/**
 * 1087 I-08：harness-agent-character 的包内 AI 约束检查入口。
 *
 * 校验本包 AGENT.md 与编译期预设常量一致（frontmatter/步骤/职责/系统提示词/比例表）。
 * 根门禁 `scripts/check-ai-constraints.mjs` 只负责聚合与覆盖检查，不再 import 本包。
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkAgentPackage } from '../../../scripts/lib/ai-doc-checks.mjs'
import { BUILTIN_SKILL_SPECS, IMAGE_TOOL_IDS, ratioOptions, skillToolId } from '@soforge/harness-domain'
import { characterPreset } from '../src/index.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
process.exitCode = checkAgentPackage({
  root,
  pkg: 'harness-agent-character',
  preset: characterPreset,
  knownSkills: new Set(BUILTIN_SKILL_SPECS.map((spec) => spec.skillId)),
  knownTools: new Set(Object.values(IMAGE_TOOL_IDS)),
  allowedRatios: ratioOptions.map((option) => option.ratio),
  toolIdOf: skillToolId,
})
