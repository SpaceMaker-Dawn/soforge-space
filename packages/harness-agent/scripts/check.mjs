#!/usr/bin/env node
/**
 * 1090 I-03 / 1092 I-07：`harness-agent` 的包内 AI 约束检查入口。
 *
 * 两部分：
 * 1. 校验 `AGENT_PRESET_MANIFEST` 的编译期数据不变量（档位键、极简档形状、档位表等式等）；
 * 2. 校验 8 份 `agents/<short>/AGENT.md` 与各自 preset 一致，并断言清单与目录一一配对。
 *
 * 根门禁 `scripts/check-ai-constraints.mjs` 只做聚合与覆盖检查，不 import 产品包；
 * 本入口按清单顺序逐份调用 `checkAgentPackage`，任一失败即非 0 退出。
 */
import { readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkAgentPackage } from '../../../scripts/lib/ai-doc-checks.mjs'
import { BUILTIN_SKILL_SPECS, skillToolId } from '@soforge/harness-skill'
import { IMAGE_TOOL_IDS } from '@soforge/harness-tool'
// 1092 复核修正：ratioOptions 属工作流编译词表；本入口是包内文档门禁（非运行时代码），
// 用相对源码导入，避免 agent → workflow 的未声明包依赖（五层允许矩阵不含该边）。
import { ratioOptions } from '../../harness-workflow/src/config.ts'
import { MODE_AGENT_IDS, PRODUCT_MODES } from '@soforge/harness-mode'
import { currentTierSteps } from '../src/preset.ts'
import {
  AGENT_PRESET_MANIFEST,
  ECOMMERCE_CATEGORIES,
  ECOMMERCE_PLATFORMS,
  FOOD_CHANNELS,
  FURNITURE_CHANNELS,
  agentIdsWithPlan,
} from '../src/presets/index.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const agentsDir = join(root, 'packages', 'harness-agent', 'agents')

const TIER_IDS = PRODUCT_MODES.map((mode) => mode.id)
const LONG_TIERS = TIER_IDS.filter((tier) => tier !== 'minimal')
const problems = []
const fail = (subject, text) => problems.push(`${subject}: ${text}`)
const kindCount = (steps, kind) => steps.filter((step) => step.kind === kind).length
const skillIds = (steps) => steps.filter((step) => step.kind === 'skill').map((step) => step.skillId)

/** 各智能体的领域词表（1092 I-07 自原垂直包 check.mjs 吸收；其余智能体无领域表）。 */
const DOMAIN_TABLES = {
  ecommerce: [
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
  food: [
    {
      title: '点餐渠道',
      label: '点餐渠道表',
      rows: FOOD_CHANNELS.map((channel) => [
        channel.name,
        channel.id,
        channel.heroRatio,
        channel.textureRatio,
        channel.comboRatio,
        channel.background,
        channel.composition,
        channel.copySpace,
      ]),
    },
  ],
  furniture: [
    {
      title: '发布渠道',
      label: '发布渠道表',
      rows: FURNITURE_CHANNELS.map((channel) => [
        channel.name,
        channel.id,
        channel.heroRatio,
        channel.sceneRatio,
        channel.detailRatio,
        channel.setRatio,
        channel.background,
        channel.composition,
        channel.copySpace,
      ]),
    },
  ],
}

// ---------- 第一部分：清单数据不变量 ----------

for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
  // 判据 0：宿主内置表的键与预设身份同源（表自本批起由本清单展开）
  if (pluginId !== preset.descriptor.presetId) {
    fail(pluginId, `表键与 descriptor.presetId 不同名（实际 ${preset.descriptor.presetId}）`)
  }

  const byMode = preset.stepsByMode
  const keys = Object.keys(byMode)
  // 判据 1：三档位键齐备
  if (keys.length !== TIER_IDS.length || TIER_IDS.some((tier) => !keys.includes(tier))) {
    fail(pluginId, `stepsByMode 档位键不齐备（应为 ${TIER_IDS.join('/')}，实际 ${keys.join('/')}）`)
  }
  // 键轴必须是档位轴：输入形态轴的 `extract` 不得成为键（B-19）
  if (keys.includes('extract')) fail(pluginId, 'stepsByMode 出现输入形态键 extract（档位轴禁用）')

  // 判据 2：极简档 = 含且仅含 1 个生成步、0 个确认门
  const minimal = byMode.minimal ?? []
  if (kindCount(minimal, 'skill') !== 1) {
    fail(pluginId, `stepsByMode.minimal 的 skill 步应为 1，实际 ${kindCount(minimal, 'skill')}`)
  }
  if (kindCount(minimal, 'gate') !== 0) {
    fail(pluginId, `stepsByMode.minimal 不得含 gate 步，实际 ${kindCount(minimal, 'gate')}`)
  }
  // 长任务档保留清单确认门（Q-13=A 仍只 approve/reject）
  for (const tier of LONG_TIERS) {
    const count = kindCount(byMode[tier] ?? [], 'gate')
    if (count !== 1) fail(pluginId, `${tier} 档应恰含 1 个 gate 步，实际 ${count}`)
  }

  // 附判据 A：steps 是「当前档解析结果」的派生量（同引用），既有消费方读它不会读到极简计划
  if (preset.steps !== currentTierSteps(byMode)) {
    fail(pluginId, 'preset.steps 与当前档计划不是同一引用')
  }
  // 附判据 B：技能作用域取三档并集；运行期占位（{{input.toolId}}）不得被当成技能广播
  const scope = preset.descriptor.skillScope ?? []
  const placeholders = skillIds(minimal).filter((skillId) => skillId.includes('{{'))
  if (placeholders.some((skillId) => scope.includes(skillId))) {
    fail(pluginId, `descriptor.skillScope 混入运行期占位（${placeholders.join('/')}）`)
  }
  if (!skillIds(minimal).some((skillId) => skillId.includes('{{'))) {
    fail(pluginId, '极简档生成步未使用运行期工具占位（工具不应写死在计划常量里，N-08）')
  }
  for (const tier of LONG_TIERS) {
    for (const skillId of skillIds(byMode[tier] ?? [])) {
      if (!scope.includes(skillId)) fail(pluginId, `${tier} 档技能 ${skillId} 不在 skillScope 并集内`)
    }
  }
}

// 判据 1/2 未过时先落地报告：档位键缺失会让下面的等式复算在 `stepsByMode[tier]` 上抛 TypeError，
// 把「哪条断言被破坏」淹在栈里（实测负探针见 1090 I-03 交付说明）。
if (problems.length) report()

// 判据 3（AC-31 等式）：preset ∈ MODE_AGENT_IDS[tier] ⟺ 该 preset 声明了非空的 stepsByMode[tier]
for (const tier of TIER_IDS) {
  const fromTable = [...(MODE_AGENT_IDS[tier] ?? [])].sort().join(',')
  const fromManifest = [...agentIdsWithPlan(tier)].sort().join(',')
  if (fromTable !== fromManifest) {
    problems.push(`${tier} 档等式不成立：MODE_AGENT_IDS=[${fromTable}] vs manifest=[${fromManifest}]`)
  }
}

if (problems.length) report()

// ---------- 第二部分：清单 ↔ agents/ 目录配对 ----------

const expectedShorts = AGENT_PRESET_MANIFEST.map((entry) => entry.pluginId.replace(/^agent-/, '')).sort()
const actualShorts = readdirSync(agentsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
const missing = expectedShorts.filter((short) => !actualShorts.includes(short))
const extra = actualShorts.filter((short) => !expectedShorts.includes(short))
for (const short of missing) {
  problems.push(`packages/harness-agent/agents/${short}/AGENT.md: 清单条目缺少对应文档目录`)
}
for (const short of extra) {
  problems.push(`packages/harness-agent/agents/${short}: 目录不在 AGENT_PRESET_MANIFEST 中`)
}
if (problems.length) report()

// ---------- 第三部分：逐份 AGENT.md 与 preset 比对 ----------

const knownSkills = new Set(BUILTIN_SKILL_SPECS.map((spec) => spec.skillId))
const knownTools = new Set(Object.values(IMAGE_TOOL_IDS))
const allowedRatios = ratioOptions.map((option) => option.ratio)
const failed = []
for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
  const short = pluginId.replace(/^agent-/, '')
  const status = checkAgentPackage({
    root,
    pkg: `harness-agent/${short}`,
    docPath: `packages/harness-agent/agents/${short}/AGENT.md`,
    packageName: '@soforge/harness-agent',
    preset,
    knownSkills,
    knownTools,
    allowedRatios,
    toolIdOf: skillToolId,
    domainTables: DOMAIN_TABLES[short] ?? [],
  })
  if (status !== 0) failed.push(short)
}
if (failed.length) {
  console.error(`AGENT.md 检查失败（${failed.length}/${AGENT_PRESET_MANIFEST.length} 份）：${failed.join(' / ')}`)
  process.exit(1)
}

report()

/** 有问题 → 逐条打印并以 1 退出；没问题 → 打印每档步数摘要 */
function report() {
  if (!problems.length) {
    const shapes = AGENT_PRESET_MANIFEST.map((entry) => {
      const byMode = entry.preset.stepsByMode
      return `${entry.pluginId}(${TIER_IDS.map((tier) => `${tier}:${byMode[tier].length}`).join(',')})`
    }).join(' ')
    console.log(
      `AGENT_PRESET_MANIFEST 检查通过：${AGENT_PRESET_MANIFEST.length} 条 × ${TIER_IDS.length} 档；`
      + `三档位键齐备；极简档恰 1 个生成步且无确认门；长任务档各含 1 个确认门；档位表等式成立。\n  ${shapes}`,
    )
    return
  }
  console.error(`AGENT_PRESET_MANIFEST 检查失败（${problems.length} 项）：`)
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}
