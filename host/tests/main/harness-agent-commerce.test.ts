import { describe, expect, it } from 'vitest'
import {
  AgentRegistry,
  COMMERCE_HERO_RATIOS,
  COMMERCE_SCENE_RATIOS,
  type AgentGateStep,
  type AgentLlmStep,
  type AgentSkillStep,
} from '@soforge/harness-agent'
import { ratioOptions } from '@soforge/harness-workflow'
import { ECOMMERCE_CATEGORIES, ECOMMERCE_PLATFORMS, ecommercePreset } from '@soforge/harness-agent/presets'

/**
 * 1084 电商智能体预设结构测试（不依赖宿主）。
 *
 * 与 1078 视觉创作骨架的差异是本测试的重点：输入是商品资料/需求、风格由
 * 「平台档案 × 类目范式」决定、主图与场景图比例按平台在运行期解析。
 */

const STEP_KEYS = ['analyze', 'confirm', 'hero', 'scene', 'feature', 'archive'] as const

function stepOf(key: string): AgentSkillStep | AgentLlmStep | AgentGateStep {
  const step = ecommercePreset.steps.find((item) => item.key === key)
  if (!step) throw new Error(`电商智能体缺少步骤 ${key}`)
  return step as AgentSkillStep | AgentLlmStep | AgentGateStep
}

describe('1084 电商智能体预设结构', () => {
  it('描述符：id/名称/能力/技能作用域/输入形态/输入位文案齐备，可注册进注册表', () => {
    const { descriptor } = ecommercePreset
    expect(descriptor.presetId).toBe('agent-ecommerce')
    expect(descriptor.name).toBe('电商智能体')
    expect(descriptor.version).toBe('1.0.0')
    expect(descriptor.capabilities).toEqual(['skills.invoke', 'llm.complete'])
    expect(descriptor.available).toBe(true)
    expect(descriptor.skillScope).toEqual(['t2i', 'edit'])
    expect(descriptor.toolWhitelist).toEqual(['image.t2i', 'image.edit'])
    // 1095 A1（方案 ②，用户 2026-12-08 授权）：退场的是「按预设的形态白名单」本身——descriptor 不再携带该键，
    expect('inputModes' in descriptor).toBe(false) // 形态一律由 src/run-modes.ts 声明表判定，frontmatter 侧同口径见 scripts/lib/ai-doc-checks.mjs
    // 输入位文案不能沿用「小说章节」措辞，否则商品资料粘贴入口会误导
    expect(descriptor.inputHints?.extractLabel).toBe('粘贴商品资料')
    expect(descriptor.inputHints?.extractPlaceholder).not.toMatch(/小说|章节/)
    expect(descriptor.inputHints?.extractEmptyError).toMatch(/商品资料/)
    // 1089 第二批（O-C）：分析形态提示语保留业务对象、不再复用已退役的「提取」模式名
    expect(descriptor.inputHints?.analyzeEmptyError).toMatch(/商品资料/)
    expect(descriptor.inputHints?.analyzeEmptyError).not.toMatch(/提取/)

    const registry = new AgentRegistry()
    const unregister = registry.registerSource({ list: () => [ecommercePreset] })
    expect(registry.descriptorOf('agent-ecommerce').presetId).toBe('agent-ecommerce')
    unregister()
    expect(registry.list()).toHaveLength(0)
  })

  it('固定六步：识别→确认→主图→场景→卖点→归档，plan 与 steps 一一对应', () => {
    expect(ecommercePreset.steps.map((step) => step.key)).toEqual([...STEP_KEYS])
    expect(ecommercePreset.steps.map((step) => step.kind)).toEqual([
      'llm',
      'gate',
      'skill',
      'skill',
      'skill',
      'persist',
    ])

    const plan = ecommercePreset.descriptor.plan ?? []
    expect(plan).toHaveLength(ecommercePreset.steps.length)
    plan.forEach((summary, index) => {
      const step = ecommercePreset.steps[index]!
      expect(summary.key).toBe(step.key)
      expect(summary.kind).toBe(step.kind)
      expect(summary.title).toBe(step.title)
    })
    // 场景图与卖点图允许失败降级，仍产出主图
    expect(plan.find((item) => item.key === 'scene')?.optional).toBe(true)
    expect(plan.find((item) => item.key === 'feature')?.optional).toBe(true)
    expect(plan.find((item) => item.key === 'hero')?.optional).toBeUndefined()
  })

  it('识别步骤：JSON 输出、注入类目与平台词表、引用 {{input.instruction}} 与 {{input.chapterText}}', () => {
    const step = stepOf('analyze') as AgentLlmStep
    expect(step.expect).toBe('json')
    expect(step.instruction).toContain('{{input.instruction}}')
    expect(step.instruction).toContain('{{input.chapterText}}')
    // 词表必须真的进提示词，否则 LLM 无法按 12 类目/10 平台归一
    for (const category of ECOMMERCE_CATEGORIES) expect(step.instruction).toContain(category.name)
    for (const platform of ECOMMERCE_PLATFORMS) expect(step.instruction).toContain(platform.name)
    // 硬约束：不出字、平台禁项、商品形态一致
    expect(step.instruction).toMatch(/不出现价格|任何可读文字/)
    expect(step.instruction).toMatch(/85%/)
  })

  it('确认门：文案取自识别摘要（confirmTextFrom），并有静态兜底', () => {
    const step = stepOf('confirm') as AgentGateStep
    expect(step.confirmTextFrom).toBe('steps.analyze.summary')
    expect(step.confirmText?.trim().length).toBeGreaterThan(0)
  })

  it('技能步骤：主图/场景图比例按平台解析且受白名单约束，卖点图以主图为参考', () => {
    const hero = stepOf('hero') as AgentSkillStep
    expect(hero.skillId).toBe('t2i')
    expect(hero.promptFrom).toBe('steps.analyze.heroPrompt')
    expect(hero.ratioFrom).toBe('steps.analyze.heroRatio')
    expect(hero.ratioOptions).toEqual([...COMMERCE_HERO_RATIOS])
    expect(hero.ratio).toBe('1:1')

    const scene = stepOf('scene') as AgentSkillStep
    expect(scene.skillId).toBe('t2i')
    expect(scene.ratioFrom).toBe('steps.analyze.sceneRatio')
    expect(scene.ratioOptions).toEqual([...COMMERCE_SCENE_RATIOS])

    const feature = stepOf('feature') as AgentSkillStep
    expect(feature.skillId).toBe('edit')
    expect(feature.referenceFrom).toBe('steps.hero.images[0]')
    expect(feature.promptFrom).toBe('steps.analyze.featurePrompt')
  })

  it('词表自洽：类目 12 类、平台 10 个，id 唯一，比例都在执行器白名单内且是 ComfyUI 支持的比例', () => {
    expect(ECOMMERCE_CATEGORIES).toHaveLength(12)
    expect(new Set(ECOMMERCE_CATEGORIES.map((item) => item.id)).size).toBe(12)
    for (const category of ECOMMERCE_CATEGORIES) {
      expect(category.name.trim()).not.toBe('')
      expect(category.archetype.trim()).not.toBe('')
      expect(category.subcategories.length).toBeGreaterThanOrEqual(4)
    }

    expect(ECOMMERCE_PLATFORMS).toHaveLength(10)
    expect(new Set(ECOMMERCE_PLATFORMS.map((item) => item.id)).size).toBe(10)
    const supported = new Set(ratioOptions.map((option) => option.ratio))
    for (const platform of ECOMMERCE_PLATFORMS) {
      expect(COMMERCE_HERO_RATIOS as readonly string[]).toContain(platform.heroRatio)
      expect(COMMERCE_SCENE_RATIOS as readonly string[]).toContain(platform.sceneRatio)
      // 白名单内的比例必须真实被引擎支持，否则运行期会被技能参数校验拒绝
      expect(supported.has(platform.heroRatio), `${platform.name} 主图比例 ${platform.heroRatio}`).toBe(true)
      expect(supported.has(platform.sceneRatio), `${platform.name} 场景比例 ${platform.sceneRatio}`).toBe(true)
    }
  })
})
