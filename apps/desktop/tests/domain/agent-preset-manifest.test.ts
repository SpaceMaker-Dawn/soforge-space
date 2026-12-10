import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import {
  planSummaries,
  skillBindingsOf,
  skillScopeOf,
  suggestedCallsFromSteps,
  toolWhitelistOf,
} from '@soforge/harness-agent'
import { BUILTIN_SKILL_SPECS, skillToolId } from '@soforge/harness-skill'
import { AGENT_PRESET_MANIFEST } from '@soforge/harness-agent/presets'

/**
 * 1093 I-06：内置智能体清单的**单计划 + 能力面派生**判据。
 *
 * 档位轴退场后每个 preset 只有一份计划（`AgentPreset.steps`），展示面/作用域/白名单/绑定/
 * 建议调用全部由 `composePreset` 从计划派生。本文件复算 `packages/harness-agent/scripts/check.mjs`
 * 的数据不变量：契约漂移时 `npm run check:ai` 与 `npm test` 都会转红。
 * 旧的「三档计划 × 档位表等式」断言随档位轴一并删除（B-19 的键轴判据不再适用）。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

function source(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8')
}

/** 剥掉块注释与行注释：判「代码里到底写了什么」，别把文档口径当成命中 */
function codeOnly(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

const kindCount = (steps: readonly { kind: string }[], kind: string) => steps.filter((step) => step.kind === kind).length
const knownSkills = new Set(BUILTIN_SKILL_SPECS.map((spec) => spec.skillId))

describe('1093 I-06 内置智能体清单：单计划', () => {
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

  test('每条预设的计划非空且步骤键唯一——控制流唯一真值是一份 steps', () => {
    for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
      expect(preset.steps.length, `${pluginId} 的计划为空`).toBeGreaterThan(0)
      const keys = preset.steps.map((step) => step.key)
      expect(new Set(keys).size, `${pluginId} 计划步骤键重复：${keys.join('/')}`).toBe(keys.length)
    }
  })

  test('每条计划恰含 1 个确认门（approve/reject 仍是唯一门动作）', () => {
    for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
      expect(kindCount(preset.steps, 'gate'), `${pluginId} 确认门数`).toBe(1)
    }
  })

  test('每个技能步都在内置技能表内且能映射到能力工具（派生面不静默漏项）', () => {
    for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
      for (const step of preset.steps) {
        if (step.kind !== 'skill') continue
        expect(knownSkills.has(step.skillId), `${pluginId}/${step.key} 使用了未声明的技能 ${step.skillId}`).toBe(true)
        expect(skillToolId(step.skillId), `${pluginId}/${step.key} 的技能 ${step.skillId} 无能力工具映射`).toBeTruthy()
      }
    }
  })
})

describe('1093 I-06 能力面由 composePreset 派生（不手写第二份）', () => {
  test('descriptor.plan 与 planSummaries(steps) 同序同形', () => {
    for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
      expect(preset.descriptor.plan, `${pluginId} 的展示面计划不是派生量`).toEqual(planSummaries(preset.steps))
    }
  })

  test('skillScope / toolWhitelist / skillBindings 全部是计划派生集', () => {
    for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
      const descriptor = preset.descriptor
      expect(descriptor.skillScope, `${pluginId} 的作用域不是技能步并集`).toEqual(skillScopeOf(preset.steps))
      expect(descriptor.toolWhitelist, `${pluginId} 的白名单不是计划派生集`).toEqual(toolWhitelistOf(preset.steps))
      expect(descriptor.skillBindings, `${pluginId} 的技能绑定与派生结果不一致`).toEqual(skillBindingsOf(preset.steps))
      // 8 条内置预设的技能面在编译期就收敛到 t2i / edit 两件工具
      expect(descriptor.skillScope).toEqual(['t2i', 'edit'])
      expect(descriptor.toolWhitelist).toEqual(['image.t2i', 'image.edit'])
    }
  })

  test('suggestedCalls 只由技能步派生（进提示词，不构成控制流）', () => {
    for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
      expect(preset.suggestedCalls, `${pluginId} 的建议调用不是派生物`).toEqual(suggestedCallsFromSteps(preset.steps))
    }
  })
})

describe('1093 I-06 档位轴退场：预设不再声明档位计划表（形态白名单按 1095 A1 方案 ② 一并退场）', () => {
  test('全部预设都没有 stepsByMode，也不再声明 inputModes（1095 A1 方案 ②）；preset.ts 不再引用档位类型', () => {
    for (const { pluginId, preset } of AGENT_PRESET_MANIFEST) {
      expect('stepsByMode' in preset, `${pluginId} 仍携带档位计划表`).toBe(false)
      expect('inputModes' in preset.descriptor, `${pluginId} 仍声明已退场的形态白名单`).toBe(false)
    }
    const contract = codeOnly(source('packages/harness-agent/src/preset.ts'))
    expect(contract).not.toMatch(/stepsByMode|AgentStepsByMode|ProductModeId|PRODUCT_MODES|MODE_AGENT_IDS/)
  })

  test('四套预设骨架只经 composePreset 组装，不再有三档组装器与极简短计划', () => {
    const kits = [
      'packages/harness-agent/src/preset-kit.ts',
      'packages/harness-agent/src/commerce-preset-kit.ts',
      'packages/harness-agent/src/menu-preset-kit.ts',
      'packages/harness-agent/src/furniture-preset-kit.ts',
    ]
    for (const kit of kits) {
      const code = codeOnly(source(kit))
      expect(code, `${kit} 未装配单计划`).toContain('composePreset({')
      expect(code, `${kit} 仍有三档组装器或形态白名单`).not.toMatch(/composeTieredPreset|createMinimalPlan|inputModes/)
      expect(code.match(/export function create[A-Za-z]+Preset\(/g), `${kit} 预设工厂数`).toHaveLength(1)
    }
  })

  test('宿主内置表由清单展开：手写八行已撤，agent-runtime 表键保留', () => {
    const host = source('host/src/main/harness-agent-host.ts')
    expect(host.match(/\['agent-/g) ?? []).toHaveLength(0)
    expect(codeOnly(host)).toContain('AGENT_PRESET_MANIFEST')
    expect(codeOnly(host)).toContain("for (const { pluginId, preset } of AGENT_PRESET_MANIFEST)")
    expect(codeOnly(host)).toContain("'agent-runtime'")
    expect(host).toContain('@soforge/harness-agent/presets')
    for (const entry of AGENT_PRESET_MANIFEST) expect(host).not.toContain(entry.pluginId)
  })
})
