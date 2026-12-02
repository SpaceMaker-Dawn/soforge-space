#!/usr/bin/env node
/**
 * 1087 I-08：harness-agent-ecommerce 的包内 AI 约束检查入口。
 *
 * 校验本包 AGENT.md 与编译期预设常量一致（frontmatter/步骤/职责/系统提示词/比例表）。
 * 根门禁 `scripts/check-ai-constraints.mjs` 只负责聚合与覆盖检查，不再 import 本包。
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkAgentPackage } from '../../../scripts/lib/ai-doc-checks.mjs'
import { BUILTIN_SKILL_SPECS, IMAGE_TOOL_IDS, ratioOptions, skillToolId } from '@soforge/harness-domain'
import { ECOMMERCE_CATEGORIES, ECOMMERCE_PLATFORMS, ecommercePreset } from '../src/index.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
process.exitCode = checkAgentPackage({
  root,
  pkg: 'harness-agent-ecommerce',
  preset: ecommercePreset,
  knownSkills: new Set(BUILTIN_SKILL_SPECS.map((spec) => spec.skillId)),
  knownTools: new Set(Object.values(IMAGE_TOOL_IDS)),
  allowedRatios: ratioOptions.map((option) => option.ratio),
  toolIdOf: skillToolId,
  domainTables: [
    {
      title: '平台适配',
      label: '平台适配表',
      rows: ECOMMERCE_PLATFORMS.map((platform) => [
        platform.name,
        platform.id,
        platform.heroRatio,
        platform.sceneRatio,
        platform.tone,
        platform.hardRules,
        platform.copySpace,
      ]),
    },
    {
      title: '类目范式',
      label: '类目范式表',
      rows: ECOMMERCE_CATEGORIES.map((category) => [
        category.name,
        category.id,
        category.archetype,
        category.subcategories.join('、'),
        category.guidance,
      ]),
    },
  ],
})
