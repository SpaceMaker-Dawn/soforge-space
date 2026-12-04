#!/usr/bin/env node
/**
 * 1090 I-03：`AGENT_PRESET_MANIFEST` 的包内检查入口。
 *
 * 校验对象是**编译期数据本身**（动态求值后比对），不是文档措辞：
 * 1. 每条 manifest 的 `stepsByMode` 三个档位键齐备，键集恰为档位轴（B-19：不得出现 `extract` 等输入形态键）；
 * 2. `stepsByMode.minimal` 含且仅含 1 个 `kind: 'skill'` 生成步、且 0 个 `kind: 'gate'` 步（N-08 反转口径）。
 *    旧基线「每份 kit `kind: 'gate'` 计数 = 1」自本批起只按长任务档（analyze/create）断言，不再当全档基线。
 * 附三条同源判据：宿主表键 == `descriptor.presetId`；`steps` 是当前档派生量；
 * `descriptor.skillScope` 覆盖三档并集且不把运行期占位当技能；以及 AC-31 的档位表等式。
 *
 * 根门禁 `scripts/check-ai-constraints.mjs` 不 import 产品包（第二轮评审 A-05），故本入口由它 spawn 执行。
 */
import { MODE_AGENT_IDS, PRODUCT_MODES } from '@soforge/harness-domain'
import { currentTierSteps } from '../src/preset.ts'
import { AGENT_PRESET_MANIFEST, agentIdsWithPlan } from '../src/presets/index.ts'

const TIER_IDS = PRODUCT_MODES.map((mode) => mode.id)
const LONG_TIERS = TIER_IDS.filter((tier) => tier !== 'minimal')
const problems = []
const fail = (subject, text) => problems.push(`${subject}: ${text}`)
const kindCount = (steps, kind) => steps.filter((step) => step.kind === kind).length
const skillIds = (steps) => steps.filter((step) => step.kind === 'skill').map((step) => step.skillId)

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
