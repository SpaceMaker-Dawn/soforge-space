#!/usr/bin/env node
/**
 * 1090 I-03 / 1092 I-07 / 1093 I-06：`harness-agent` 的包内 AI 约束检查入口。
 *
 * 两部分：
 * 1. 校验 `AGENT_PRESET_MANIFEST` 的编译期数据不变量——**单计划 + 能力面派生**（档位轴已退场）：
 *    `pluginId` 与预设身份同源、计划非空且键唯一、`descriptor.plan/skillScope/toolWhitelist/
 *    skillBindings/suggestedCalls` 与 `composePreset` 的派生结果逐项相等、长任务计划恰含 1 个确认门；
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
import {
  planSummaries,
  skillBindingsOf,
  skillScopeOf,
  suggestedCallsFromSteps,
  toolWhitelistOf,
} from '../src/preset.ts'
// 1095 A1（方案 ②）：此处的 run-modes.ts 导入随按预设的形态白名单一起退场——表与元组的同集性由 test/run-modes.test.ts 复算。
import {
  AGENT_PRESET_MANIFEST,
  ECOMMERCE_CATEGORIES,
  ECOMMERCE_PLATFORMS,
  FOOD_CHANNELS,
  FURNITURE_CHANNELS,
} from '../src/presets/index.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const agentsDir = join(root, 'packages', 'harness-agent', 'agents')

const problems = []
const fail = (subject, text) => problems.push(`${subject}: ${text}`)
const kindCount = (steps, kind) => steps.filter((step) => step.kind === kind).length
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b)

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

const knownSkills = new Set(BUILTIN_SKILL_SPECS.map((spec) => spec.skillId))
const knownTools = new Set(Object.values(IMAGE_TOOL_IDS))

// ---------- 第一部分：清单数据不变量（单计划 + 能力面派生） ----------

for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
  const descriptor = preset.descriptor
  const steps = preset.steps

  // 判据 0：宿主内置表的键与预设身份同源（表自 1090 I-03 起由本清单展开）
  if (pluginId !== descriptor.presetId) {
    fail(pluginId, `表键与 descriptor.presetId 不同名（实际 ${descriptor.presetId}）`)
  }

  // 判据 1：计划非空、步骤键唯一——控制流唯一真值是一份 `steps`
  if (!Array.isArray(steps) || steps.length === 0) {
    fail(pluginId, 'preset.steps 为空（控制流缺少唯一真值）')
    continue
  }
  const stepKeys = steps.map((step) => step.key)
  if (new Set(stepKeys).size !== stepKeys.length) {
    fail(pluginId, `preset.steps 存在重复步骤键（${stepKeys.join('/')}）`)
  }

  // 判据 2：展示面计划与执行面同序同形（descriptor.plan = planSummaries(steps)）
  if (!sameJson(descriptor.plan, planSummaries(steps))) {
    fail(pluginId, 'descriptor.plan 与 planSummaries(steps) 不一致')
  }

  // 判据 3：技能作用域 = 计划里技能步的并集（去重保序）
  if (!sameJson(descriptor.skillScope, skillScopeOf(steps))) {
    fail(pluginId, 'descriptor.skillScope 不是技能步并集')
  }

  // 判据 4：工具白名单 = 技能步经唯一映射得到的工具集
  if (!sameJson(descriptor.toolWhitelist, toolWhitelistOf(steps))) {
    fail(pluginId, 'descriptor.toolWhitelist 不是计划派生集')
  }

  // 判据 5：技能—工具绑定与技能步同源（按技能汇总职责）
  if (!sameJson(descriptor.skillBindings, skillBindingsOf(steps))) {
    fail(pluginId, 'descriptor.skillBindings 与计划派生结果不一致')
  }

  // 判据 6：建议调用序列由技能步派生（只进提示词，不构成控制流）
  if (!sameJson(preset.suggestedCalls, suggestedCallsFromSteps(steps))) {
    fail(pluginId, 'preset.suggestedCalls 不是技能步派生物')
  }

  // 判据 7：每个技能步都在内置技能表内且能映射到能力工具（派生面不静默漏项）
  for (const step of steps) {
    if (step.kind !== 'skill') continue
    if (!knownSkills.has(step.skillId)) fail(pluginId, `步骤 ${step.key} 使用了未声明的技能 ${step.skillId}`)
    if (!skillToolId(step.skillId)) fail(pluginId, `步骤 ${step.key} 的技能 ${step.skillId} 无能力工具映射`)
  }

  // 判据 8：自主循环计划恰含 1 个确认门（1093 I-05：approve/reject 仍是唯一门动作）
  const gates = kindCount(steps, 'gate')
  if (gates !== 1) fail(pluginId, `计划应恰含 1 个确认门，实际 ${gates}`)

  // 判据 9：档位轴退场负探针——预设不得再声明档位计划表（1093 I-06）
  if ('stepsByMode' in preset) fail(pluginId, 'preset 仍携带档位计划表 stepsByMode')
  /**
   * 1095 A1（方案 ②，用户 2026-12-08 授权）：`descriptor.inputModes`（按预设的形态白名单）连同 8 份
   * frontmatter 副本一并退场——形态的唯一事实源是 `run-modes.ts` 声明表，`validateInput` 只查这张表，
   * 任何已注册预设都接受表内形态。探针因此回到负向：描述符再带该键就是把已退场的第二份事实源加回来。
   * frontmatter 侧的同一断言在 `scripts/lib/ai-doc-checks.mjs:238`（出现即按未知键失败）；表外形态
   * （含随 1093 I-06 退役的 `minimal`）由 `host/src/main/bindings/ipc/agent-ipc.ts` 的 `VALID_MODES`
   * 在 IPC 边界拒，声明表与协议元组的同集性由 `test/run-modes.test.ts` 复算。
   * 代价（「某个智能体只吃创作指令」自此无处表达）原登记在 `docs/变更说明-2026-12-08-*.md`，
   * 该批文档 2026-12-11 清理出仓，需要原文按提交回溯：`git log --oneline --stat -- docs/`。
   */
  if ('inputModes' in descriptor) fail(pluginId, 'descriptor 不得携带 inputModes（1095 A1 方案 ②：按预设的形态白名单已退场）')
}

// 判据 1/2 未过时先落地报告：后续比对会在空计划上抛 TypeError，
// 把「哪条断言被破坏」淹在栈里（实测负探针见 1090 I-03 交付说明）。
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

/** 有问题 → 逐条打印并以 1 退出；没问题 → 打印每条智能体的能力面摘要 */
function report() {
  if (!problems.length) {
    const shapes = AGENT_PRESET_MANIFEST.map((entry) => {
      const { preset } = entry
      const skills = kindCount(preset.steps, 'skill')
      return `${entry.pluginId}(steps:${preset.steps.length},skills:${skills},tools:${preset.descriptor.toolWhitelist.length},calls:${preset.suggestedCalls?.length ?? 0})`
    }).join(' ')
    console.log(
      `AGENT_PRESET_MANIFEST 检查通过：${AGENT_PRESET_MANIFEST.length} 条；单计划非空且键唯一；`
      + `计划/作用域/白名单/绑定/建议调用均由 composePreset 派生；每条计划恰 1 个确认门。\n  ${shapes}`,
    )
    return
  }
  console.error(`AGENT_PRESET_MANIFEST 检查失败（${problems.length} 项）：`)
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}
