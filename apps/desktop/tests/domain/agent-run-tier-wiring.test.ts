import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { IMAGE_TOOL_IDS } from '@desktop/shared/workspace'
import {
  MODE_AGENT_IDS,
  PRODUCT_MODES,
  resolveLlmSlot,
} from '@desktop/shared/workspace'
import { skillIdOfTool, skillToolId } from '@desktop/shared/workspace'
import { MINIMAL_TOOL_REF, isMinimalForm, resolveRunTier } from '@soforge/harness-agent'
import { AGENT_PRESET_MANIFEST } from '@soforge/harness-agent/presets'

/**
 * 1090 I-06 门禁用例：档位进执行面的**接线面**核对（运行期行为见
 * `packages/harness-agent/test/run-tier.test.ts`，宿主槽位注入见 `host/tests/main/harness-agent-model-slot.test.ts`）。
 *
 * 本批最容易漏的是「三处同步」：Q-12=A 把 `'minimal'` 加进输入形态轴，必须同时落在
 * ① 协议的 `AgentRunInputMode`、② 宿主 IPC 的 `VALID_MODES`、③ 每个 preset 的 `descriptor.inputModes`
 * ——前两处改、第三处不改，IPC 放行后仍会被执行器的形态白名单拒掉（实施方案 §10 P-21 的反例）。
 * 三条断言写在一个用例里，任一处回退即转红。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const TIERS = PRODUCT_MODES.map((mode) => mode.id)

function source(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8')
}

function lineMatching(relativePath: string, needle: string): string {
  const line = source(relativePath)
    .split(/\r?\n/)
    .find((item) => item.includes(needle))
  expect(line, `${relativePath} 未找到含 ${needle} 的行`).toBeDefined()
  return line as string
}

describe('1090 I-06 Q-12=A：形态轴只增 minimal，三处同步', () => {
  test('协议 / 宿主 IPC / 8 条预设声明同时含 minimal（缺一即链断）', () => {
    expect(lineMatching('packages/harness-protocol/src/index.ts', 'export type AgentRunInputMode =')).toContain("'minimal'")
    expect(lineMatching('host/src/main/bindings/ipc/agent-ipc.ts', 'const VALID_MODES =')).toContain("'minimal'")
    expect(AGENT_PRESET_MANIFEST).toHaveLength(8)
    for (const entry of AGENT_PRESET_MANIFEST) {
      expect(entry.preset.descriptor.inputModes, `${entry.preset.descriptor.presetId} 未放行极简形态`).toContain('minimal')
    }
    // 四份骨架的声明点各自只有一处（不是逐预设复制粘贴）
    for (const kit of ['preset-kit.ts', 'commerce-preset-kit.ts', 'menu-preset-kit.ts', 'furniture-preset-kit.ts']) {
      const text = source(`packages/harness-agent/src/${kit}`)
      expect(text.match(/inputModes: \[[^\]]*'minimal'[^\]]*\]/g), `${kit} 的 inputModes 声明处数不符`).toHaveLength(1)
    }
  })

  test('extract→analyze 归一分支未被顺手合并，minimal 原样透给执行器定档', () => {
    const ipc = source('host/src/main/bindings/ipc/agent-ipc.ts')
    expect(ipc).toContain("if (input.mode === 'extract') return { ...input, mode: 'analyze' }")
    expect(ipc.match(/input\.mode === '/g)).toHaveLength(1)
    expect(resolveRunTier({ mode: 'extract' })).not.toBe(resolveRunTier({ mode: 'minimal' }))
    expect(isMinimalForm({ mode: 'extract' })).toBe(false)
  })

  test('AgentRunInput 只增字段：既有字段名与可选性不动', () => {
    const protocol = source('packages/harness-protocol/src/index.ts')
    const block = /export interface AgentRunInput \{([\s\S]*?)\n\}/.exec(protocol)
    expect(block, '未找到 AgentRunInput 定义').not.toBeNull()
    const body = block as unknown as { 1: string }
    for (const field of ['mode: AgentRunInputMode', 'chapterText?', 'instruction?', 'promptPresetText?', 'promptPresetNegative?', 'promptPresetIds?']) {
      expect(body[1], `字段 ${field} 被改动`).toContain(field)
    }
    // 新增的出图工具入参可选（其它形态忽略），且只此一处
    expect(body[1].match(/toolId\?: string/g)).toHaveLength(1)
  })
})

describe('1090 I-06：工具 ↔ 技能反查与执行面取值域', () => {
  test('skillIdOfTool 是 skillToolId 的同一张表反读法，custom 无唯一技能', () => {
    for (const toolId of [IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit, IMAGE_TOOL_IDS.archive]) {
      const skillId = skillIdOfTool(toolId)
      expect(skillId, `${toolId} 反查不到技能`).toBeTruthy()
      expect(skillToolId(skillId as string), `${skillId} 正向读法与反查不同值`).toBe(toolId)
    }
    expect(skillIdOfTool(IMAGE_TOOL_IDS.custom)).toBeUndefined()
    expect(skillIdOfTool('image.nope')).toBeUndefined()
    expect(skillIdOfTool('')).toBeUndefined()
  })

  test('极简档 offered 工具的占位可解析：反查技能落在本预设作用域内', () => {
    for (const entry of AGENT_PRESET_MANIFEST) {
      const minimal = entry.preset.stepsByMode.minimal
      expect(minimal, `${entry.pluginId} 无极简档计划`).toHaveLength(1)
      const step = minimal[0] as { kind: string; skillId: string }
      expect(step.kind).toBe('skill')
      // 计划里写的是占位，不是某个具体技能——工具由运行入参决定（N-08）
      expect(step.skillId).toBe(MINIMAL_TOOL_REF)
      const whitelist = entry.preset.descriptor.toolWhitelist ?? []
      expect(whitelist, `${entry.pluginId} 极简档要靠能力工具白名单把关`).toContain(IMAGE_TOOL_IDS.t2i)
      for (const toolId of [IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit]) {
        if (!whitelist.includes(toolId)) continue
        const skillId = skillIdOfTool(toolId)
        expect(skillId, `${entry.pluginId} 的 ${toolId} 运行期会解析不出技能`).toBeTruthy()
        expect(entry.preset.descriptor.skillScope, `${entry.pluginId} 未把 ${skillId} 纳入作用域`).toContain(skillId)
      }
    }
  })

  test('八条内置预设 × 三档都有可用模型槽位（执行面注入不会空转）', () => {
    for (const tier of TIERS) {
      for (const entry of AGENT_PRESET_MANIFEST) {
        expect(resolveLlmSlot(tier, entry.preset.descriptor.presetId), `${tier}/${entry.pluginId}`).toBe('user.active')
      }
      expect(MODE_AGENT_IDS[tier]).toHaveLength(8)
    }
  })
})
