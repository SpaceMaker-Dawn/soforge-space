import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AgentRegistry } from '@spaceforge/harness-agent'
import type {
  AgentLlmStep,
  AgentPlanStep,
  AgentPreset,
  AgentSkillStep,
} from '@spaceforge/harness-agent'
import { monsterPreset, scenePreset, vehiclePreset, weaponPreset } from '../src/index.ts'

/**
 * 1078 视觉创作智能体预设结构测试（不依赖宿主）。
 *
 * 断言口径对齐 [实施方案](../../../docs/02-需求/1078-场景怪物武器载具智能体/1078-场景怪物武器载具智能体-实施方案.md)
 * §4.4/D-08/D-09：四预设统一五步、描述符字段、技能作用域、模板占位、比例与字段词表。
 */

const PRESETS: readonly AgentPreset[] = [scenePreset, monsterPreset, weaponPreset, vehiclePreset]

const EXPECTED = [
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

const STEP_KEYS = ['extract', 'create', 'generate', 'detail', 'archive'] as const

const EXPECTED_PLAN = [
  { key: 'extract', kind: 'llm', title: '章节提取', optional: true },
  { key: 'create', kind: 'llm', title: '设定补全' },
  { key: 'generate', kind: 'skill', title: '主体生成' },
  { key: 'detail', kind: 'skill', title: '细节设定图', optional: true },
  { key: 'archive', kind: 'persist', title: '设定归档' },
] as const

const VALID_RATIOS = new Set(['3:4', '4:3', '16:9'])

/** 模板占位符语法与执行器 renderTemplate 一致 */
const PLACEHOLDER = /\{\{\s*([\w.[\]]+?)\s*\}\}/g

function stepOf(preset: AgentPreset, key: string): AgentPlanStep {
  const step = preset.steps.find((item) => item.key === key)
  assert.ok(step, `${preset.descriptor.presetId} 缺少步骤 ${key}`)
  return step
}

function llmStepOf(preset: AgentPreset, key: string): AgentLlmStep {
  const step = stepOf(preset, key)
  assert.equal(step.kind, 'llm', `${preset.descriptor.presetId}.${key} 应为 llm 步骤`)
  return step as AgentLlmStep
}

function skillStepOf(preset: AgentPreset, key: string): AgentSkillStep {
  const step = stepOf(preset, key)
  assert.equal(step.kind, 'skill', `${preset.descriptor.presetId}.${key} 应为 skill 步骤`)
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
  assert.ok(root === 'input' || root === 'steps', `${preset.descriptor.presetId} 路径 ${path} 只能引用 input/steps`)
  assert.ok(parts.length >= 2, `${preset.descriptor.presetId} 路径 ${path} 缺少字段`)
  if (root !== 'steps') return
  const referencedKey = parts[1]
  const keys = preset.steps.map((step) => step.key)
  assert.ok(keys.includes(referencedKey), `${preset.descriptor.presetId} 路径 ${path} 引用了不存在的步骤`)
  assert.ok(keys.indexOf(referencedKey) < stepIndex, `${preset.descriptor.presetId} 路径 ${path} 只能引用先前步骤`)
}

// ---------------------------------------------------------------------------

test('四个预设 presetId 正确且唯一，可注册进智能体注册表', () => {
  assert.deepEqual(
    PRESETS.map((preset) => preset.descriptor.presetId),
    EXPECTED.map((item) => item.presetId),
  )
  assert.equal(new Set(PRESETS.map((preset) => preset.descriptor.presetId)).size, 4)

  const registry = new AgentRegistry()
  const unregister = registry.registerSource({ list: () => [...PRESETS] })
  assert.equal(registry.list().length, 4)
  assert.equal(registry.descriptorOf('agent-vehicle').presetId, 'agent-vehicle')
  unregister()
  assert.equal(registry.list().length, 0, '撤销预设来源后注册表应回基线')
})

test('描述符字段完整：名称/版本/能力/可用性/描述/技能作用域/工具白名单/输入形态/五步计划', () => {
  for (const { preset, presetId, name } of EXPECTED) {
    const { descriptor } = preset
    assert.equal(descriptor.presetId, presetId)
    assert.equal(descriptor.name, name)
    assert.equal(descriptor.version, '1.0.0')
    assert.deepEqual(descriptor.capabilities, ['skills.invoke', 'llm.complete'])
    assert.equal(descriptor.available, true)
    assert.equal(typeof descriptor.description, 'string')
    assert.ok(descriptor.description!.trim().length > 0, `${presetId} description 不能为空`)
    assert.doesNotMatch(descriptor.description!, /档案技能/)
    assert.deepEqual(descriptor.skillScope, ['t2i', 'edit'])
    assert.deepEqual(descriptor.toolWhitelist, [])
    assert.deepEqual(descriptor.inputModes, ['extract', 'create'])
    assert.equal(descriptor.plan?.length, 5)
  }
})

test('plan 概要五步与 steps 的 key/kind/title 一致且顺序固定，条件步骤标注 optional', () => {
  for (const { preset } of EXPECTED) {
    const { presetId } = preset.descriptor
    assert.deepEqual(preset.steps.map((step) => step.key), [...STEP_KEYS])
    assert.deepEqual(
      preset.steps.map((step) => step.kind),
      ['llm', 'llm', 'skill', 'skill', 'persist'],
    )
    const plan = preset.descriptor.plan ?? []
    assert.deepEqual(plan, EXPECTED_PLAN)
    assert.equal(plan.length, preset.steps.length)
    preset.steps.forEach((step, index) => {
      const summary = plan[index]!
      assert.equal(summary.key, step.key)
      assert.equal(summary.kind, step.kind)
      assert.equal(summary.title, step.title)
    })
    // 计划概要多出的 optional 只用于展示「可跳过」；extract 跳过靠 when，detail 靠 when/optional
    const optionalOf = (key: string) => (preset.descriptor.plan ?? []).find((item) => item.key === key)?.optional
    assert.equal(optionalOf('extract'), true, `${presetId} extract 计划概要应标注 optional`)
    assert.equal(optionalOf('detail'), true, `${presetId} detail 计划概要应标注 optional`)
    assert.equal(optionalOf('create'), undefined)
    assert.equal(optionalOf('generate'), undefined)
    assert.equal(optionalOf('archive'), undefined)
  }
})

test('extract 步骤：when 章节文本、JSON 输出、末尾引用 {{input.chapterText}} 且含字段词表', () => {
  for (const { preset, infoFields } of EXPECTED) {
    const { presetId } = preset.descriptor
    const step = llmStepOf(preset, 'extract')
    assert.equal(step.when, 'input.chapterText')
    assert.equal(step.expect, 'json')
    // 跳过走 when；extract 失败不应被静默降级（optional 仅 detail 步骤声明）
    assert.equal(step.optional, undefined)
    assert.ok(step.system?.includes('JSON'), `${presetId} extract system 应要求 JSON 输出`)
    assert.match(step.instruction, /\{\{input\.chapterText\}\}\s*$/, `${presetId} extract 指令末尾应引用章节模板`)
    for (const field of infoFields) {
      assert.ok(step.instruction.includes(`"${field}":`), `${presetId} extract 缺少字段 ${field}`)
    }
  }
})

test('create 步骤：引用提取结果、创作指令与预设提示词，输出 info/主图/细节/负向提示词约定', () => {
  for (const { preset, infoFields } of EXPECTED) {
    const { presetId } = preset.descriptor
    const step = llmStepOf(preset, 'create')
    assert.equal(step.expect, 'json')
    assert.ok(step.instruction.includes('{{steps.extract.parsed}}'), `${presetId} create 应引用提取结果`)
    assert.ok(step.instruction.includes('{{input.instruction}}'), `${presetId} create 应引用创作指令`)
    assert.match(step.instruction, /"info":\s*\{/, `${presetId} create 输出应含 info 对象`)
    for (const field of ['mainPrompt', 'detailPrompt', 'negativePrompt']) {
      assert.match(step.instruction, new RegExp(`"${field}":`), `${presetId} create 输出应含 ${field}`)
    }
    assert.doesNotMatch(step.instruction, /"skillId":/)
    assert.ok(step.instruction.includes('{{input.promptPresetText}}'), `${presetId} create 应注入预设提示词`)
    // info 字段顺序即展示顺序（D-09）
    const infoKeys = [...step.instruction.matchAll(/^ {4}"([^"]+)":/gm)].map((match) => match[1])
    assert.deepEqual(infoKeys, [...infoFields], `${presetId} create info 字段顺序不符`)
    assert.match(step.instruction, /mainPrompt[^。]*具体可视化/)
  }
})

test('静态技能步骤都在 descriptor.skillScope 内，generate 固定 t2i、detail 固定 edit', () => {
  for (const { preset } of EXPECTED) {
    const { presetId, skillScope } = preset.descriptor
    const scope = skillScope ?? []
    for (const step of preset.steps) {
      if (step.kind !== 'skill') continue
      assert.ok(scope.includes(step.skillId), `${presetId} 步骤 ${step.key} 的 skillId ${step.skillId} 越界`)
    }
    assert.equal(skillStepOf(preset, 'generate').skillId, 't2i')
    assert.equal(skillStepOf(preset, 'detail').skillId, 'edit')
  }
})

test('generate 步骤：t2i 缺省回退、提示词/负向提示词来自 create、比例符合预设', () => {
  for (const { preset, ratio } of EXPECTED) {
    const { presetId } = preset.descriptor
    const step = skillStepOf(preset, 'generate')
    assert.equal(step.skillId, 't2i')
    assert.equal(step.promptFrom, 'steps.create.mainPrompt')
    assert.equal(step.negativeFrom, 'steps.create.negativePrompt')
    assert.equal(step.ratio, ratio)
    assert.ok(VALID_RATIOS.has(step.ratio!), `${presetId} generate 比例 ${step.ratio} 不在工作流枚举内`)
    assert.equal(typeof step.promptFallback, 'string')
    assert.ok(step.promptFallback!.trim().length > 0, `${presetId} generate 缺少中文回退提示词`)
    assert.equal(step.referenceFrom, undefined)
    assert.equal(step.optional, undefined)
  }
})

test('detail 步骤：edit + 主图参考 + 条件执行 + optional，比例与主体生成一致', () => {
  for (const { preset, ratio } of EXPECTED) {
    const { presetId } = preset.descriptor
    const step = skillStepOf(preset, 'detail')
    const generate = skillStepOf(preset, 'generate')
    assert.equal(step.skillId, 'edit')
    assert.equal(step.promptFrom, 'steps.create.detailPrompt')
    assert.equal(step.referenceFrom, 'steps.generate.images[0]')
    assert.equal(step.when, 'steps.create.detailPrompt')
    assert.equal(step.optional, true)
    assert.equal(step.ratio, generate.ratio)
    assert.equal(step.ratio, ratio)
    assert.ok(VALID_RATIOS.has(step.ratio!), `${presetId} detail 比例 ${step.ratio} 不在工作流枚举内`)
  }
})

test('模板占位符只使用 {{input.*}}/{{steps.*}}，路径引用指向已存在的先前步骤', () => {
  for (const { preset } of EXPECTED) {
    const { presetId } = preset.descriptor
    preset.steps.forEach((step, index) => {
      for (const text of templateTextsOf(step)) {
        for (const match of text.matchAll(PLACEHOLDER)) {
          const path = match[1]
          assert.ok(path, `${presetId}.${step.key} 占位符为空`)
          assertReferencePath(preset, index, path)
        }
      }
      for (const path of pathFieldsOf(step)) {
        assertReferencePath(preset, index, path)
      }
    })
  }
})

test('源码不引用 electron、不深路径 import 其他包（能力包边界）', () => {
  const sourceDir = fileURLToPath(new URL('../src/', import.meta.url))
  const files = readdirSync(sourceDir).filter((name) => name.endsWith('.ts'))
  assert.ok(files.length > 0, 'src 目录应至少有一个 TypeScript 源文件')
  for (const file of files) {
    const text = readFileSync(join(sourceDir, file), 'utf8')
    assert.doesNotMatch(text, /from\s+['"]electron['"]/, `${file} 不得 import electron`)
    assert.doesNotMatch(text, /require\(\s*['"]electron['"]\s*\)/, `${file} 不得 require electron`)
    assert.doesNotMatch(text, /['"]@spaceforge\/[a-z0-9-]+\/[^'"]+['"]/, `${file} 不得深路径 import 其他包`)
  }
})
