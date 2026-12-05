import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { IMAGE_TOOL_IDS } from '@desktop/shared/workspace'
import { MODE_AGENT_IDS, PRODUCT_MODES, type ProductModeId } from '@desktop/shared/workspace'
import { MINIMAL_TOOL_REF } from '@soforge/harness-agent'
import { AGENT_PRESET_MANIFEST, agentIdsWithPlan } from '@soforge/harness-agent/presets'

/**
 * 1090 I-03 门禁用例：8 个 preset 携带三套步骤计划（`stepsByMode`）+ 编译期 `AGENT_PRESET_MANIFEST`。
 *
 * 覆盖 AC-31（清单条数 = 档位表条数 = 8，等式 `preset ∈ MODE_AGENT_IDS[tier] ⟺ stepsByMode[tier]` 非空）
 * 与 AC-32（极简短任务：含且仅含 1 个 skill 步、0 个 gate 步；旧「每份 kit gate 计数 = 1」只按长任务档断言）。
 * 键轴判据（B-19）：三档键必须来自 `ProductModeId`，不得混入输入形态轴的 `extract`。
 * 宿主内置表判据：`['agent-<id>', preset]` 手写八行撤除，改由清单展开。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const TIERS = PRODUCT_MODES.map((mode) => mode.id)
const LONG_TIERS: ProductModeId[] = TIERS.filter((tier) => tier !== 'minimal')

function source(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8')
}

/** 剥掉块注释与行注释：判「代码里到底写了什么」，别把文档口径当成命中 */
function codeOnly(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

const kindCount = (steps: readonly { kind: string }[], kind: string) => steps.filter((step) => step.kind === kind).length

describe('1090 I-03 内置智能体清单', () => {
  test('清单恰 8 条，表键与 descriptor.presetId 同值同序（Q-11=A）', () => {
    expect(AGENT_PRESET_MANIFEST).toHaveLength(8)
    expect(AGENT_PRESET_MANIFEST.map((entry) => entry.pluginId)).toEqual([
      'agent-character',
      'agent-scene',
      'agent-monster',
      'agent-weapon',
      'agent-vehicle',
      'agent-ecommerce',
      'agent-food',
      'agent-furniture',
    ])
    for (const entry of AGENT_PRESET_MANIFEST) {
      expect(entry.preset.descriptor.presetId).toBe(entry.pluginId)
    }
    expect(new Set(AGENT_PRESET_MANIFEST.map((entry) => entry.pluginId)).size).toBe(8)
  })

  test('每条 preset 的 stepsByMode 三档键齐备，且键轴不含输入形态的 extract（B-19）', () => {
    for (const entry of AGENT_PRESET_MANIFEST) {
      expect(Object.keys(entry.preset.stepsByMode).sort()).toEqual([...TIERS].sort())
      expect(entry.preset.stepsByMode).not.toHaveProperty('extract')
      for (const tier of TIERS) expect(Array.isArray(entry.preset.stepsByMode[tier])).toBe(true)
    }
  })

  test('极简档含且仅含 1 个生成步、不含确认门；工具走运行入参占位（AC-32 / N-08）', () => {
    for (const entry of AGENT_PRESET_MANIFEST) {
      const minimal = entry.preset.stepsByMode.minimal
      expect(kindCount(minimal, 'skill'), `${entry.pluginId} 极简档生成步数`).toBe(1)
      expect(kindCount(minimal, 'gate'), `${entry.pluginId} 极简档确认门数`).toBe(0)
      const step = minimal.find((item) => item.kind === 'skill')!
      expect(step.skillId).toBe(MINIMAL_TOOL_REF)
      expect(step.key).toBe('minimal')
    }
  })

  test('长任务档保留清单确认门（Q-13=A），旧基线只在这两档成立', () => {
    for (const entry of AGENT_PRESET_MANIFEST) {
      for (const tier of LONG_TIERS) {
        expect(kindCount(entry.preset.stepsByMode[tier], 'gate'), `${entry.pluginId} ${tier} 档`).toBe(1)
      }
    }
  })

  test('steps 是当前档（本批恒 analyze）的只读派生量，宿主与执行器的既有读法零漂移', () => {
    for (const entry of AGENT_PRESET_MANIFEST) {
      expect(entry.preset.steps).toBe(entry.preset.stepsByMode.analyze)
      expect(entry.preset.descriptor.plan?.map((step) => step.key)).toEqual(entry.preset.steps.map((step) => step.key))
    }
  })

  test('技能作用域取三档并集且不含占位，能力工具白名单仍是一份', () => {
    const whitelist = [IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit]
    for (const entry of AGENT_PRESET_MANIFEST) {
      const descriptor = entry.preset.descriptor
      expect(descriptor.skillScope).toEqual(['t2i', 'edit'])
      expect(descriptor.skillScope?.some((skillId) => skillId.includes('{{'))).toBe(false)
      expect(descriptor.toolWhitelist).toEqual(whitelist)
      expect(descriptor.skillBindings?.map((binding) => binding.skillId)).toEqual(['t2i', 'edit'])
    }
  })

  test('档位表等式：preset ∈ MODE_AGENT_IDS[tier] ⟺ 该 preset 的该档计划非空（AC-31）', () => {
    for (const tier of TIERS) {
      expect([...agentIdsWithPlan(tier)].sort()).toEqual([...MODE_AGENT_IDS[tier]].sort())
    }
    // 本批三档都非空（N-04/N-08）：不存在「某档整档为空」的预设
    for (const entry of AGENT_PRESET_MANIFEST) {
      for (const tier of TIERS) expect(entry.preset.stepsByMode[tier].length).toBeGreaterThan(0)
    }
  })
})

describe('1090 I-03 骨架与宿主接线面', () => {
  test('四套骨架都经 composeTieredPreset 产出三档计划（不是 8×3 个预设）', () => {
    const kits = [
      'packages/harness-agent/src/preset-kit.ts',
      'packages/harness-agent/src/commerce-preset-kit.ts',
      'packages/harness-agent/src/menu-preset-kit.ts',
      'packages/harness-agent/src/furniture-preset-kit.ts',
    ]
    for (const kit of kits) {
      const code = codeOnly(source(kit))
      expect(code, `${kit} 未装配三档计划`).toContain('composeTieredPreset({')
      expect(code, `${kit} 缺极简短计划`).toContain('createMinimalPlan({')
      expect(code.match(/export function create[A-Za-z]+Preset\(/g), `${kit} 预设工厂数`).toHaveLength(1)
    }
  })

  test('stepsByMode 已是可执行面（不再只有注释），键轴是 ProductModeId', () => {
    const contract = codeOnly(source('packages/harness-agent/src/preset.ts'))
    expect(contract).toContain('stepsByMode: AgentStepsByMode')
    expect(contract).toContain('Record<ProductModeId, readonly AgentPlanStep[]>')
    expect(contract).not.toMatch(/stepsByMode[^;]*Record<\s*(string|AgentRunInputMode)\s*,/)
    // 判据复算：`grep -rn "stepsByMode" --include=*.ts packages` 的命中必须落在代码里，而不是只在注释里
    const codeHits = readdirSync(join(ROOT, 'packages/harness-agent/src'), { recursive: true })
      .filter((name) => String(name).endsWith('.ts'))
      .reduce((total, name) => total + (codeOnly(readFileSync(join(ROOT, 'packages/harness-agent/src', String(name)), 'utf8')).match(/stepsByMode/g) ?? []).length, 0)
    expect(codeHits).toBeGreaterThanOrEqual(6)
  })

  test('宿主内置表由清单展开：手写八行已撤，agent-runtime 表键保留', () => {
    const host = source('host/src/main/harness-agent-host.ts')
    expect(host.match(/\['agent-/g) ?? []).toHaveLength(0)
    expect(codeOnly(host)).toContain('AGENT_PRESET_MANIFEST')
    expect(codeOnly(host)).toContain("for (const { pluginId, preset } of AGENT_PRESET_MANIFEST)")
    expect(codeOnly(host)).toContain("'agent-runtime'")
    expect(host).toContain("@soforge/harness-agent/presets")
    for (const entry of AGENT_PRESET_MANIFEST) expect(host).not.toContain(entry.pluginId)
  })
})
