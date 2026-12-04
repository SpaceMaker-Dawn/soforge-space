import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  AgentRegistry,
  type AgentLlmStep,
  type AgentPlanStep,
  type AgentPreset,
  type AgentSkillStep,
} from '@soforge/harness-agent'
import { characterPreset } from '@soforge/harness-agent-character'
import { monsterPreset } from '@soforge/harness-agent-monster'
import { scenePreset } from '@soforge/harness-agent-scene'
import { vehiclePreset } from '@soforge/harness-agent-vehicle'
import { weaponPreset } from '@soforge/harness-agent-weapon'

/**
 * 内置视觉创作智能体预设结构测试（不依赖宿主）。
 *
 * 1078 定式（2026-12-02 起五个智能体一致）：统一五步、统一 { info, mainPrompt, detailPrompt, negativePrompt } 输出约定；
 * 2026-12-02 起五个智能体各自独立成包（`harness-agent-character/-scene/-monster/-weapon/-vehicle`），
 * 五步骨架上提到 `@soforge/harness-agent` 的 `createVisualPreset`，本测试从各包入口取预设校验。
 * 断言口径对齐 docs/02-需求/1078 实施方案 §4.4 与 D-08/D-09。
 */

const PRESETS: readonly AgentPreset[] = [
  characterPreset,
  scenePreset,
  monsterPreset,
  weaponPreset,
  vehiclePreset,
]

const EXPECTED = [
  {
    preset: characterPreset,
    presetId: 'agent-character',
    name: '角色智能体',
    ratio: '3:4',
    infoFields: ['name', 'type', 'appearance', 'clothing', 'weapons', 'abilities', 'background', 'worldview'],
  },
  {
    preset: scenePreset,
    presetId: 'agent-scene',
    name: '场景智能体',
    ratio: '16:9',
    infoFields: ['name', 'type', 'environment', 'features', 'background', 'worldview', 'designNotes'],
  },
  {
    preset: monsterPreset,
    presetId: 'agent-monster',
    name: '怪物智能体',
    ratio: '3:4',
    infoFields: ['name', 'type', 'appearance', 'features', 'abilities', 'background', 'worldview'],
  },
  {
    preset: weaponPreset,
    presetId: 'agent-weapon',
    name: '武器智能体',
    ratio: '4:3',
    infoFields: ['name', 'type', 'appearance', 'features', 'abilities', 'background', 'designNotes'],
  },
  {
    preset: vehiclePreset,
    presetId: 'agent-vehicle',
    name: '载具智能体',
    ratio: '16:9',
    infoFields: ['name', 'type', 'appearance', 'features', 'abilities', 'background', 'designNotes'],
  },
] as const

// 2026-12-02：设定补全后插入人工确认门（gate），计划由五步变六步
const STEP_KEYS = ['extract', 'create', 'confirm', 'generate', 'detail', 'archive'] as const

const EXPECTED_PLAN = [
  { key: 'extract', kind: 'llm', title: '章节提取', optional: true },
  { key: 'create', kind: 'llm', title: '设定补全' },
  { key: 'confirm', kind: 'gate', title: '设定确认' },
  { key: 'generate', kind: 'skill', title: '主体生成', responsibility: 'main-visual' },
  { key: 'detail', kind: 'skill', title: '细节设定图', optional: true, responsibility: 'detail' },
  { key: 'archive', kind: 'persist', title: '设定归档' },
] as const

const VALID_RATIOS = new Set(['3:4', '4:3', '16:9'])

/** 模板占位符语法与执行器 renderTemplate 一致 */
const PLACEHOLDER = /\{\{\s*([\w.[\]]+?)\s*\}\}/g

function stepOf(preset: AgentPreset, key: string): AgentPlanStep {
  const step = preset.steps.find((item) => item.key === key)
  if (!step) throw new Error(`${preset.descriptor.presetId} 缺少步骤 ${key}`)
  return step
}

function llmStepOf(preset: AgentPreset, key: string): AgentLlmStep {
  const step = stepOf(preset, key)
  expect(step.kind).toBe('llm')
  return step as AgentLlmStep
}

function skillStepOf(preset: AgentPreset, key: string): AgentSkillStep {
  const step = stepOf(preset, key)
  expect(step.kind).toBe('skill')
  return step as AgentSkillStep
}

/** 步骤内参与模板渲染的文本（system/instruction/promptFallback）。 */
function templateTextsOf(step: AgentPlanStep): string[] {
  if (step.kind === 'llm') return [step.system ?? '', step.instruction]
  if (step.kind === 'skill') return [step.promptFallback ?? '']
  return []
}

/** 步骤内作为路径引用的字段（when/promptFrom/negativeFrom/referenceFrom）。 */
function pathFieldsOf(step: AgentPlanStep): string[] {
  if (step.kind === 'llm') return step.when ? [step.when] : []
  if (step.kind === 'skill') {
    return [step.promptFrom, step.negativeFrom, step.referenceFrom, step.when].filter(
      (value): value is string => typeof value === 'string',
    )
  }
  return []
}

/** 校验路径根只能是 input/steps；steps 引用必须指向已存在的先前步骤。 */
function assertReferencePath(preset: AgentPreset, stepIndex: number, path: string): void {
  const parts = path.split('.')
  const root = parts[0]
  expect(root === 'input' || root === 'steps', `${preset.descriptor.presetId} 路径 ${path} 只能引用 input/steps`).toBe(true)
  expect(parts.length, `${preset.descriptor.presetId} 路径 ${path} 缺少字段`).toBeGreaterThanOrEqual(2)
  if (root !== 'steps') return
  const referencedKey = parts[1]
  const keys = preset.steps.map((step) => step.key)
  expect(keys, `${preset.descriptor.presetId} 路径 ${path} 引用了不存在的步骤`).toContain(referencedKey)
  expect(keys.indexOf(referencedKey!), `${preset.descriptor.presetId} 路径 ${path} 只能引用先前步骤`).toBeLessThan(stepIndex)
}

describe('内置视觉智能体预设结构', () => {
  it('五个预设 presetId 正确且唯一，可注册进智能体注册表', () => {
    expect(PRESETS.map((preset) => preset.descriptor.presetId)).toEqual(EXPECTED.map((item) => item.presetId))
    expect(new Set(PRESETS.map((preset) => preset.descriptor.presetId)).size).toBe(5)

    const registry = new AgentRegistry()
    const unregister = registry.registerSource({ list: () => [...PRESETS] })
    expect(registry.list().length).toBe(5)
    expect(registry.descriptorOf('agent-vehicle').presetId).toBe('agent-vehicle')
    unregister()
    expect(registry.list().length, '撤销预设来源后注册表应回基线').toBe(0)
  })

  it('描述符字段完整：名称/版本/能力/可用性/描述/技能作用域/工具白名单/输入形态/六步计划（含确认门）', () => {
    for (const { preset, presetId, name } of EXPECTED) {
      const { descriptor } = preset
      expect(descriptor.presetId).toBe(presetId)
      expect(descriptor.name).toBe(name)
      expect(descriptor.version).toBe('1.0.0')
      expect(descriptor.capabilities).toEqual(['skills.invoke', 'llm.complete'])
      expect(descriptor.available).toBe(true)
      expect(typeof descriptor.description).toBe('string')
      expect(descriptor.description!.trim().length, `${presetId} description 不能为空`).toBeGreaterThan(0)
      expect(descriptor.description).not.toMatch(/档案技能/)
      expect(descriptor.skillScope).toEqual(['t2i', 'edit'])
      // 2026-12-02：技能经 skillBindings 绑定能力工具，白名单不再是空数组
      expect(descriptor.toolWhitelist).toEqual(['image.t2i', 'image.edit'])
      expect(descriptor.skillBindings).toEqual([
        { skillId: 't2i', toolId: 'image.t2i', responsibilities: ['main-visual'] },
        { skillId: 'edit', toolId: 'image.edit', responsibilities: ['detail'] },
      ])
      expect(descriptor.inputModes).toEqual(['extract', 'create', 'analyze', 'minimal']) // 1090 I-06（Q-12=A）：只增 'minimal'，历史别名 extract 仍在
      expect(descriptor.plan?.length).toBe(6)
    }
  })

  it('plan 概要六步与 steps 的 key/kind/title 一致且顺序固定，条件步骤标注 optional', () => {
    for (const { preset } of EXPECTED) {
      const { presetId } = preset.descriptor
      expect(preset.steps.map((step) => step.key)).toEqual([...STEP_KEYS])
      expect(preset.steps.map((step) => step.kind)).toEqual(['llm', 'llm', 'gate', 'skill', 'skill', 'persist'])
      const plan = preset.descriptor.plan ?? []
      expect(plan).toEqual([...EXPECTED_PLAN])
      expect(plan.length).toBe(preset.steps.length)
      preset.steps.forEach((step, index) => {
        const summary = plan[index]!
        expect(summary.key).toBe(step.key)
        expect(summary.kind).toBe(step.kind)
        expect(summary.title).toBe(step.title)
      })
      // 计划概要多出的 optional 只用于展示「可跳过」；extract 跳过靠 when，detail 靠 when/optional
      const optionalOf = (key: string) => plan.find((item) => item.key === key)?.optional
      expect(optionalOf('extract'), `${presetId} extract 计划概要应标注 optional`).toBe(true)
      expect(optionalOf('detail'), `${presetId} detail 计划概要应标注 optional`).toBe(true)
      expect(optionalOf('create')).toBeUndefined()
      expect(optionalOf('generate')).toBeUndefined()
      expect(optionalOf('archive')).toBeUndefined()
    }
  })

  it('extract 步骤：when 章节文本、JSON 输出、末尾引用 {{input.chapterText}} 且含字段词表', () => {
    for (const { preset, infoFields } of EXPECTED) {
      const { presetId } = preset.descriptor
      const step = llmStepOf(preset, 'extract')
      expect(step.when).toBe('input.chapterText')
      expect(step.expect).toBe('json')
      // 跳过走 when；extract 失败不应被静默降级（optional 仅 detail 步骤声明）
      expect(step.optional).toBeUndefined()
      expect(step.system, `${presetId} extract system 应要求 JSON 输出`).toContain('JSON')
      expect(step.instruction, `${presetId} extract 指令末尾应引用章节模板`).toMatch(/\{\{input\.chapterText\}\}\s*$/)
      for (const field of infoFields) {
        expect(step.instruction, `${presetId} extract 缺少字段 ${field}`).toContain(`"${field}":`)
      }
    }
  })

  it('create 步骤：引用提取结果、创作指令与预设提示词，输出 info/主图/细节/负向提示词约定', () => {
    for (const { preset, infoFields } of EXPECTED) {
      const { presetId } = preset.descriptor
      const step = llmStepOf(preset, 'create')
      expect(step.expect).toBe('json')
      expect(step.instruction, `${presetId} create 应引用提取结果`).toContain('{{steps.extract.parsed}}')
      expect(step.instruction, `${presetId} create 应引用创作指令`).toContain('{{input.instruction}}')
      expect(step.instruction, `${presetId} create 输出应含 info 对象`).toMatch(/"info":\s*\{/)
      for (const field of ['mainPrompt', 'detailPrompt', 'negativePrompt']) {
        expect(step.instruction, `${presetId} create 输出应含 ${field}`).toContain(`"${field}":`)
      }
      expect(step.instruction).not.toContain('"skillId":')
      expect(step.instruction, `${presetId} create 应注入预设提示词`).toContain('{{input.promptPresetText}}')
      // info 字段顺序即展示顺序（D-09）
      const infoKeys = [...step.instruction.matchAll(/^ {4}"([^"]+)":/gm)].map((match) => match[1])
      expect(infoKeys, `${presetId} create info 字段顺序不符`).toEqual([...infoFields])
      expect(step.instruction).toMatch(/mainPrompt[^。]*具体可视化/)
    }
  })

  it('静态技能步骤都在 descriptor.skillScope 内，generate 固定 t2i、detail 固定 edit', () => {
    for (const { preset } of EXPECTED) {
      const { presetId, skillScope } = preset.descriptor
      const scope = skillScope ?? []
      for (const step of preset.steps) {
        if (step.kind !== 'skill') continue
        expect(scope, `${presetId} 步骤 ${step.key} 的 skillId ${step.skillId} 越界`).toContain(step.skillId)
      }
      expect(skillStepOf(preset, 'generate').skillId).toBe('t2i')
      expect(skillStepOf(preset, 'detail').skillId).toBe('edit')
    }
  })

  it('generate 步骤：t2i 缺省回退、提示词/负向提示词来自 create、比例符合预设', () => {
    for (const { preset, ratio } of EXPECTED) {
      const { presetId } = preset.descriptor
      const step = skillStepOf(preset, 'generate')
      expect(step.skillId).toBe('t2i')
      expect(step.promptFrom).toBe('steps.create.mainPrompt')
      expect(step.negativeFrom).toBe('steps.create.negativePrompt')
      expect(step.ratio).toBe(ratio)
      expect(VALID_RATIOS.has(step.ratio!), `${presetId} generate 比例 ${step.ratio} 不在工作流枚举内`).toBe(true)
      expect(typeof step.promptFallback).toBe('string')
      expect(step.promptFallback!.trim().length, `${presetId} generate 缺少中文回退提示词`).toBeGreaterThan(0)
      expect(step.referenceFrom).toBeUndefined()
      expect(step.optional).toBeUndefined()
    }
  })

  it('detail 步骤：edit + 主图参考 + 条件执行 + optional，比例与主体生成一致', () => {
    for (const { preset, ratio } of EXPECTED) {
      const { presetId } = preset.descriptor
      const step = skillStepOf(preset, 'detail')
      const generate = skillStepOf(preset, 'generate')
      expect(step.skillId).toBe('edit')
      expect(step.promptFrom).toBe('steps.create.detailPrompt')
      expect(step.referenceFrom).toBe('steps.generate.images[0]')
      expect(step.when).toBe('steps.create.detailPrompt')
      expect(step.optional).toBe(true)
      expect(step.ratio).toBe(generate.ratio)
      expect(step.ratio).toBe(ratio)
      expect(VALID_RATIOS.has(step.ratio!), `${presetId} detail 比例 ${step.ratio} 不在工作流枚举内`).toBe(true)
    }
  })

  it('模板占位符只使用 {{input.*}}/{{steps.*}}，路径引用指向已存在的先前步骤', () => {
    for (const { preset } of EXPECTED) {
      const { presetId } = preset.descriptor
      preset.steps.forEach((step, index) => {
        for (const text of templateTextsOf(step)) {
          for (const match of text.matchAll(PLACEHOLDER)) {
            const path = match[1]
            expect(path, `${presetId}.${step.key} 占位符为空`).toBeTruthy()
            assertReferencePath(preset, index, path!)
          }
        }
        for (const path of pathFieldsOf(step)) {
          assertReferencePath(preset, index, path)
        }
      })
    }
  })

  it('五个智能体包源码不引用 electron、不深路径 import 其他包（能力包边界）', () => {
    const packagesDir = fileURLToPath(new URL('../../../packages/', import.meta.url))
    const owners = [
      'harness-agent-character',
      'harness-agent-scene',
      'harness-agent-monster',
      'harness-agent-weapon',
      'harness-agent-vehicle',
    ]
    for (const owner of owners) {
      const sourceDir = join(packagesDir, owner, 'src')
      const files = readdirSync(sourceDir).filter((name) => name.endsWith('.ts'))
      expect(files.length, `${owner} 的 src 目录应至少有一个 TypeScript 源文件`).toBeGreaterThan(0)
      for (const file of files) {
        const text = readFileSync(join(sourceDir, file), 'utf8')
        expect(text, `${owner}/${file} 不得 import electron`).not.toMatch(/from\s+['"]electron['"]/)
        expect(text, `${owner}/${file} 不得 require electron`).not.toMatch(/require\(\s*['"]electron['"]\s*\)/)
        expect(text, `${owner}/${file} 不得深路径 import 其他包`).not.toMatch(/['"]@(?:soforge|spaceforge)\/[a-z0-9-]+\/[^'"]+['"]/)
      }
    }
  })
})
