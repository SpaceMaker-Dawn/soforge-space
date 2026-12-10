import { describe, expect, it } from 'vitest'
import {
  AgentRegistry,
  MENU_COMBO_RATIOS,
  MENU_HERO_RATIOS,
  MENU_TEXTURE_RATIOS,
  type AgentGateStep,
  type AgentLlmStep,
  type AgentSkillStep,
} from '@soforge/harness-agent'
import { ratioOptions } from '@soforge/harness-workflow'
import {
  FOOD_CHANNELS,
  FOOD_FLAVORS,
  FOOD_FORMS,
  FOOD_INGREDIENTS,
  FOOD_METHODS,
  FOOD_PORTIONS,
  FOOD_SERVING_TEMPS,
  FOOD_TASTES,
  FOOD_VESSELS,
  foodPreset,
} from '@soforge/harness-agent/presets'

/**
 * 1085 食品智能体预设结构测试（不依赖宿主）。
 *
 * 重点不是「跑通六步」，而是固定分类体系的三条硬性质：
 * 1. 形态 14 × 风味 11 × 渠道 5 三条轴各自自洽，取值互不串轴；
 * 2. 三组比例既在预设白名单内，又被 ComfyUI 真实支持（越界会被技能参数校验拒绝）；
 * 3. 落类样例覆盖全部 14 类形态——任何一条归不进去，说明词表有洞。
 */

const STEP_KEYS = ['analyze', 'confirm', 'hero', 'texture', 'combo', 'archive'] as const

function stepOf(key: string): AgentSkillStep | AgentLlmStep | AgentGateStep {
  const step = foodPreset.steps.find((item) => item.key === key)
  if (!step) throw new Error(`食品智能体缺少步骤 ${key}`)
  return step as AgentSkillStep | AgentLlmStep | AgentGateStep
}

/** 落类样例：真实菜名 → 期望形态 / 风味。既是判据也是给后续回归用的固定数据。 */
const DISH_SAMPLES: readonly (readonly [string, string, string])[] = [
  ['宫保鸡丁', 'stirfry', 'sichuan'],
  ['麻婆豆腐', 'braise', 'sichuan'],
  ['水煮鱼', 'braise', 'sichuan'],
  ['清蒸鲈鱼', 'braise', 'canton'],
  ['酸辣汤', 'soup', 'sichuan'],
  ['牛肉面', 'noodle', 'north'],
  ['螺蛳粉', 'noodle', 'southwest'],
  ['煲仔饭', 'rice', 'canton'],
  ['皮蛋瘦肉粥', 'rice', 'canton'],
  ['寿司拼盘', 'rice', 'japan'],
  ['小笼包', 'dimsum', 'jiangzhe'],
  ['九宫格火锅', 'hotpot', 'sichuan'],
  ['麻辣烫', 'hotpot', 'sichuan'],
  ['羊肉串', 'grill', 'northwest'],
  ['万州烤鱼', 'grill', 'sichuan'],
  ['炸鸡', 'fried', 'western'],
  ['天妇罗', 'fried', 'japan'],
  ['白切鸡', 'cold', 'canton'],
  ['夫妻肺片', 'cold', 'sichuan'],
  ['凯撒沙拉', 'cold', 'western'],
  ['三文鱼刺身', 'cold', 'japan'],
  ['卤猪蹄', 'braised', 'north'],
  ['提拉米苏', 'dessert', 'western'],
  ['珍珠奶茶', 'drink', 'fusion'],
  ['日式定食', 'combo', 'japan'],
]

describe('1085 食品智能体预设结构', () => {
  it('描述符：id/名称/能力/技能作用域/输入形态/输入位文案齐备，可注册进注册表', () => {
    const { descriptor } = foodPreset
    expect(descriptor.presetId).toBe('agent-food')
    expect(descriptor.name).toBe('食品智能体')
    expect(descriptor.version).toBe('1.0.0')
    expect(descriptor.capabilities).toEqual(['skills.invoke', 'llm.complete'])
    expect(descriptor.available).toBe(true)
    expect(descriptor.skillScope).toEqual(['t2i', 'edit'])
    expect(descriptor.toolWhitelist).toEqual(['image.t2i', 'image.edit'])
    // 1095 A1（方案 ②，用户 2026-12-08 授权）：退场的是「按预设的形态白名单」本身——descriptor 不再携带该键，
    expect('inputModes' in descriptor).toBe(false) // 形态一律由 src/run-modes.ts 声明表判定，frontmatter 侧同口径见 scripts/lib/ai-doc-checks.mjs
    // 输入位文案不能沿用「小说章节」措辞，否则菜单文本粘贴入口会误导
    expect(descriptor.inputHints?.extractLabel).toBe('粘贴菜单文本')
    expect(descriptor.inputHints?.extractPlaceholder).not.toMatch(/小说|章节/)
    expect(descriptor.inputHints?.extractEmptyError).toMatch(/菜单文本/)
    // 1089 第二批（O-C）：分析形态提示语保留业务对象、不再复用已退役的「提取」模式名
    expect(descriptor.inputHints?.analyzeEmptyError).toMatch(/菜单文本/)
    expect(descriptor.inputHints?.analyzeEmptyError).not.toMatch(/提取/)
    expect(descriptor.description).toMatch(/点餐系统/)

    const registry = new AgentRegistry()
    const unregister = registry.registerSource({ list: () => [foodPreset] })
    expect(registry.descriptorOf('agent-food').presetId).toBe('agent-food')
    unregister()
    expect(registry.list()).toHaveLength(0)
  })

  it('固定六步：识别→确认→主图→特写→套餐→归档，plan 与 steps 一一对应', () => {
    expect(foodPreset.steps.map((step) => step.key)).toEqual([...STEP_KEYS])
    expect(foodPreset.steps.map((step) => step.kind)).toEqual([
      'llm',
      'gate',
      'skill',
      'skill',
      'skill',
      'persist',
    ])

    const plan = foodPreset.descriptor.plan ?? []
    expect(plan).toHaveLength(foodPreset.steps.length)
    plan.forEach((summary, index) => {
      const step = foodPreset.steps[index]!
      expect(summary.key).toBe(step.key)
      expect(summary.kind).toBe(step.kind)
      expect(summary.title).toBe(step.title)
    })
    // 特写与套餐可因提示词为空跳过、可失败降级；主图不可降级
    expect(plan.find((item) => item.key === 'texture')?.optional).toBe(true)
    expect(plan.find((item) => item.key === 'combo')?.optional).toBe(true)
    expect(plan.find((item) => item.key === 'hero')?.optional).toBeUndefined()
  })

  it('识别步骤：JSON 输出、三轴词表与属性轴全部进提示词、引用两种输入位', () => {
    const step = stepOf('analyze') as AgentLlmStep
    expect(step.expect).toBe('json')
    expect(step.instruction).toContain('{{input.instruction}}')
    expect(step.instruction).toContain('{{input.chapterText}}')

    // 词表必须真的进提示词，否则 LLM 无法按 14/11/5 归一
    for (const form of FOOD_FORMS) expect(step.instruction).toContain(form.name)
    for (const flavor of FOOD_FLAVORS) expect(step.instruction).toContain(flavor.name)
    for (const channel of FOOD_CHANNELS) expect(step.instruction).toContain(channel.name)
    // 属性轴取值域同样要进提示词，避免 LLM 自造器皿与份量
    for (const vessel of FOOD_VESSELS) expect(step.instruction).toContain(vessel)
    expect(step.instruction).toContain(FOOD_SERVING_TEMPS.join('、'))
    expect(step.instruction).toContain(FOOD_PORTIONS.join('、'))
    expect(step.instruction).toContain(FOOD_INGREDIENTS.join('、'))
    expect(step.instruction).toContain(FOOD_METHODS.join('、'))
    expect(step.instruction).toContain(FOOD_TASTES.join('、'))

    // 食品红线：食材白名单、生食限制、无字、白底占比、不堆叠
    expect(step.instruction).toMatch(/食材白名单/)
    expect(step.instruction).toMatch(/生肉|生食/)
    expect(step.instruction).toMatch(/任何可读文字/)
    expect(step.instruction).toMatch(/70%/)
    expect(step.instruction).toMatch(/不堆叠/)
    // 归类规则：按主视觉容器判，不是按菜名考据
    expect(step.instruction).toMatch(/主视觉容器/)
  })

  it('确认门：文案取自识别摘要（confirmTextFrom），并有静态兜底', () => {
    const step = stepOf('confirm') as AgentGateStep
    expect(step.confirmTextFrom).toBe('steps.analyze.summary')
    expect(step.confirmText?.trim().length).toBeGreaterThan(0)
  })

  it('技能步骤：主图/特写/套餐比例各自受白名单约束，特写以主图为参考图', () => {
    const hero = stepOf('hero') as AgentSkillStep
    expect(hero.skillId).toBe('t2i')
    expect(hero.promptFrom).toBe('steps.analyze.heroPrompt')
    expect(hero.negativeFrom).toBe('steps.analyze.negativePrompt')
    expect(hero.ratioFrom).toBe('steps.analyze.heroRatio')
    expect(hero.ratioOptions).toEqual([...MENU_HERO_RATIOS])
    expect(hero.ratio).toBe('1:1')
    expect(hero.optional).toBeUndefined()

    const texture = stepOf('texture') as AgentSkillStep
    expect(texture.skillId).toBe('edit')
    expect(texture.referenceFrom).toBe('steps.hero.images[0]')
    expect(texture.promptFrom).toBe('steps.analyze.texturePrompt')
    expect(texture.ratioFrom).toBe('steps.analyze.textureRatio')
    expect(texture.ratioOptions).toEqual([...MENU_TEXTURE_RATIOS])
    expect(texture.when).toBe('steps.analyze.texturePrompt')
    expect(texture.optional).toBe(true)

    const combo = stepOf('combo') as AgentSkillStep
    expect(combo.skillId).toBe('t2i')
    expect(combo.promptFrom).toBe('steps.analyze.comboPrompt')
    expect(combo.ratioFrom).toBe('steps.analyze.comboRatio')
    expect(combo.ratioOptions).toEqual([...MENU_COMBO_RATIOS])
    expect(combo.when).toBe('steps.analyze.comboPrompt')
    expect(combo.optional).toBe(true)
  })

  it('词表自洽：形态 14 / 风味 11 / 渠道 5，id 唯一，器皿与属性轴不越界', () => {
    expect(FOOD_FORMS).toHaveLength(14)
    expect(new Set(FOOD_FORMS.map((item) => item.id)).size).toBe(14)
    const vessels = new Set(FOOD_VESSELS)
    for (const form of FOOD_FORMS) {
      expect(form.name.trim()).not.toBe('')
      expect(form.framing.trim()).not.toBe('')
      expect(form.texture.trim()).not.toBe('')
      expect(form.pitfalls.trim()).not.toBe('')
      // 形态默认器皿必须落在属性轴枚举内，否则提示词会自造器皿
      expect(vessels.has(form.vessel), `${form.name} 的器皿 ${form.vessel}`).toBe(true)
      expect(form.examples.length).toBeGreaterThanOrEqual(4)
    }

    expect(FOOD_FLAVORS).toHaveLength(11)
    expect(new Set(FOOD_FLAVORS.map((item) => item.id)).size).toBe(11)
    for (const flavor of FOOD_FLAVORS) expect(flavor.elements.trim()).not.toBe('')

    expect(FOOD_CHANNELS).toHaveLength(5)
    expect(new Set(FOOD_CHANNELS.map((item) => item.id)).size).toBe(5)

    // 三轴 id 不得互串：把风味 id 填进形态字段会让归类与提示词同时失准
    const formIds = new Set(FOOD_FORMS.map((item) => item.id))
    for (const flavor of FOOD_FLAVORS) expect(formIds.has(flavor.id)).toBe(false)
    for (const channel of FOOD_CHANNELS) expect(formIds.has(channel.id)).toBe(false)

    // 独粒度：属性轴枚举不得有重复项
    for (const axis of [FOOD_VESSELS, FOOD_INGREDIENTS, FOOD_METHODS, FOOD_TASTES, FOOD_SERVING_TEMPS, FOOD_PORTIONS]) {
      expect(new Set(axis).size).toBe(axis.length)
    }
  })

  it('比例白名单：渠道三比例在预设白名单内，且都被 ComfyUI 真实支持', () => {
    const supported = new Set(ratioOptions.map((option) => option.ratio))
    for (const channel of FOOD_CHANNELS) {
      expect(MENU_HERO_RATIOS as readonly string[]).toContain(channel.heroRatio)
      expect(MENU_TEXTURE_RATIOS as readonly string[]).toContain(channel.textureRatio)
      expect(MENU_COMBO_RATIOS as readonly string[]).toContain(channel.comboRatio)
      // 白名单内的比例必须真实被引擎支持，否则运行期会被技能参数校验拒绝
      for (const ratio of [channel.heroRatio, channel.textureRatio, channel.comboRatio]) {
        expect(supported.has(ratio), `${channel.name} 的比例 ${ratio}`).toBe(true)
      }
    }
  })

  it('落类样例：25 条真实菜名全部可归入词表，且覆盖全部 14 类形态', () => {
    const formIds = new Set(FOOD_FORMS.map((item) => item.id))
    const flavorIds = new Set(FOOD_FLAVORS.map((item) => item.id))
    const covered = new Set<string>()

    for (const [dish, formId, flavorId] of DISH_SAMPLES) {
      expect(formIds.has(formId), `${dish} 的形态 ${formId}`).toBe(true)
      expect(flavorIds.has(flavorId), `${dish} 的风味 ${flavorId}`).toBe(true)
      covered.add(formId)
    }

    // 有洞就说明词表不完备：出现新品类时不是加类，而是先确认能否归入既有范式
    const uncovered = [...formIds].filter((id) => !covered.has(id))
    expect(uncovered, `未被样例覆盖的形态：${uncovered.join('、')}`).toEqual([])
  })
})
