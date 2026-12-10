import { describe, expect, it } from 'vitest'
import {
  AgentRegistry,
  FURNITURE_DETAIL_RATIOS,
  FURNITURE_HERO_RATIOS,
  FURNITURE_SCENE_RATIOS,
  FURNITURE_SET_RATIOS,
  type AgentGateStep,
  type AgentLlmStep,
  type AgentSkillStep,
} from '@soforge/harness-agent'
import { ratioOptions } from '@soforge/harness-workflow'
import {
  FURNITURE_AUDIENCES,
  FURNITURE_CHANNELS,
  FURNITURE_COMPOSITIONS,
  FURNITURE_FORMS,
  FURNITURE_HARDWARES,
  FURNITURE_INSTALLS,
  FURNITURE_MATERIALS,
  FURNITURE_PALETTES,
  FURNITURE_ROOMS,
  FURNITURE_SIZES,
  FURNITURE_STYLES,
  furniturePreset,
} from '@soforge/harness-agent/presets'

/**
 * 1086 家具智能体预设结构测试（不依赖宿主）。
 *
 * 重点不是「跑通七步」，而是固定分类体系的四条硬性质：
 * 1. 形态 14 × 空间 11 × 风格 12 × 材质 14 × 渠道 6 各自自洽，id 不串轴；
 * 2. 四组比例既在预设白名单内，又被 ComfyUI 真实支持（越界会被技能参数校验拒绝）；
 * 3. 落类样例覆盖全部 14 形态与 11 空间——任何一类归不进去，说明词表有洞；
 * 4. 结构白名单、尺度锚、材质不可替换这三条家具红线必须真的进提示词。
 */

const STEP_KEYS = ['analyze', 'confirm', 'hero', 'scene', 'detail', 'set', 'archive'] as const

function stepOf(key: string): AgentSkillStep | AgentLlmStep | AgentGateStep {
  const step = furniturePreset.steps.find((item) => item.key === key)
  if (!step) throw new Error(`家具智能体缺少步骤 ${key}`)
  return step as AgentSkillStep | AgentLlmStep | AgentGateStep
}

/** 落类样例：真实产品 → 期望形态 / 空间。既是判据也是后续回归用的固定数据。 */
const FURNITURE_SAMPLES: readonly (readonly [string, string, string])[] = [
  ['三人位布艺沙发', 'sofa', 'living'],
  ['L 型转角真皮沙发', 'sofa', 'living'],
  ['电动功能沙发', 'sofa', 'living'],
  ['模块组合沙发', 'sofa', 'public'],
  ['曲木餐椅', 'chair', 'dining'],
  ['藤编休闲椅', 'chair', 'living'],
  ['人体工学办公椅', 'chair', 'office'],
  ['温莎椅', 'chair', 'dining'],
  ['长条餐凳', 'bench', 'dining'],
  ['床尾凳', 'bench', 'bedroom'],
  ['吧凳', 'bench', 'kitchen'],
  ['岩板餐桌', 'table', 'dining'],
  ['实木书桌', 'table', 'study'],
  ['梳妆台', 'table', 'bedroom'],
  ['升降办公桌', 'table', 'office'],
  ['圆形茶几', 'lowtable', 'living'],
  ['玻璃边几', 'lowtable', 'living'],
  ['实木床架', 'bed', 'bedroom'],
  ['软包床屏床', 'bed', 'bedroom'],
  ['独立袋装弹簧床垫', 'mattress', 'bedroom'],
  ['四门衣柜', 'cabinet', 'bedroom'],
  ['悬空电视柜', 'cabinet', 'living'],
  ['餐边柜', 'cabinet', 'dining'],
  ['五斗柜', 'cabinet', 'bedroom'],
  ['百叶门鞋柜', 'cabinet', 'entry'],
  ['浴室柜', 'cabinet', 'bath'],
  ['开放书架', 'shelf', 'study'],
  ['金属玻璃展示架', 'shelf', 'living'],
  ['L 型橱柜', 'custom', 'kitchen'],
  ['到顶衣柜', 'custom', 'bedroom'],
  ['榻榻米地台', 'custom', 'secondbed'],
  ['户外藤编沙发组', 'outdoor', 'balcony'],
  ['铝制户外餐桌椅', 'outdoor', 'balcony'],
  ['儿童高低床', 'kids', 'secondbed'],
  ['儿童书桌', 'kids', 'secondbed'],
  ['餐厅吊灯', 'lighting', 'dining'],
  ['落地灯', 'lighting', 'living'],
  ['羊毛地毯', 'decor', 'living'],
  ['纱帘', 'decor', 'bedroom'],
]

describe('1086 家具智能体预设结构', () => {
  it('描述符：id/名称/能力/技能作用域/输入形态/输入位文案齐备，可注册进注册表', () => {
    const { descriptor } = furniturePreset
    expect(descriptor.presetId).toBe('agent-furniture')
    expect(descriptor.name).toBe('家具智能体')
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
    expect(descriptor.description).toMatch(/家具商品系统/)

    const registry = new AgentRegistry()
    const unregister = registry.registerSource({ list: () => [furniturePreset] })
    expect(registry.descriptorOf('agent-furniture').presetId).toBe('agent-furniture')
    unregister()
    expect(registry.list()).toHaveLength(0)
  })

  it('固定七步：识别→确认→白底→场景→细节→成套→归档，plan 与 steps 一一对应', () => {
    expect(furniturePreset.steps.map((step) => step.key)).toEqual([...STEP_KEYS])
    expect(furniturePreset.steps.map((step) => step.kind)).toEqual([
      'llm',
      'gate',
      'skill',
      'skill',
      'skill',
      'skill',
      'persist',
    ])

    const plan = furniturePreset.descriptor.plan ?? []
    expect(plan).toHaveLength(furniturePreset.steps.length)
    plan.forEach((summary, index) => {
      const step = furniturePreset.steps[index]!
      expect(summary.key).toBe(step.key)
      expect(summary.kind).toBe(step.kind)
      expect(summary.title).toBe(step.title)
    })
    // 场景可因渠道（工程经销）跳过，因此计划概要标 optional（展示层「可跳过」）；
    // 但执行层没有 optional 标记，失败即整跑失败——家具没有场景图就没有尺度感。
    // 细节与成套可跳过、可失败降级；白底主图不可降级。
    expect(plan.find((item) => item.key === 'scene')?.optional).toBe(true)
    expect(plan.find((item) => item.key === 'detail')?.optional).toBe(true)
    expect(plan.find((item) => item.key === 'set')?.optional).toBe(true)
    expect(plan.find((item) => item.key === 'hero')?.optional).toBeUndefined()
  })

  it('识别步骤：JSON 输出、四轴词表与属性轴全部进提示词、引用两种输入位', () => {
    const step = stepOf('analyze') as AgentLlmStep
    expect(step.expect).toBe('json')
    expect(step.instruction).toContain('{{input.instruction}}')
    expect(step.instruction).toContain('{{input.chapterText}}')

    // 词表必须真的进提示词，否则 LLM 无法按 14/11/12/14/6 归一
    for (const form of FURNITURE_FORMS) expect(step.instruction).toContain(form.name)
    for (const room of FURNITURE_ROOMS) expect(step.instruction).toContain(room.name)
    for (const style of FURNITURE_STYLES) expect(step.instruction).toContain(style.name)
    for (const material of FURNITURE_MATERIALS) expect(step.instruction).toContain(material.name)
    for (const channel of FURNITURE_CHANNELS) expect(step.instruction).toContain(channel.name)

    // 属性轴取值域同样要进提示词，避免 LLM 自造尺寸、五金与安装形态
    for (const size of FURNITURE_SIZES) expect(step.instruction).toContain(size)
    expect(step.instruction).toContain(FURNITURE_COMPOSITIONS.join('、'))
    expect(step.instruction).toContain(FURNITURE_INSTALLS.join('、'))
    expect(step.instruction).toContain(FURNITURE_AUDIENCES.join('、'))
    expect(step.instruction).toContain(FURNITURE_PALETTES.join('、'))
    expect(step.instruction).toContain(FURNITURE_HARDWARES.join('、'))

    // 家具红线：结构白名单、尺度参照、材质不可替换、无字、白底占比、定制分缝、儿童安全
    expect(step.instruction).toMatch(/结构白名单/)
    expect(step.instruction).toMatch(/尺度真实/)
    expect(step.instruction).toMatch(/门高 2\.1m/)
    expect(step.instruction).toMatch(/材质不得替换/)
    expect(step.instruction).toMatch(/任何可读文字/)
    expect(step.instruction).toMatch(/75%–85%/)
    expect(step.instruction).toMatch(/分缝/)
    expect(step.instruction).toMatch(/护栏/)
    // 归类规则：按结构核对项判，不按房间判
    expect(step.instruction).toMatch(/结构核对项最接近/)
  })

  it('确认门：文案取自识别摘要（confirmTextFrom），并有静态兜底', () => {
    const step = stepOf('confirm') as AgentGateStep
    expect(step.confirmTextFrom).toBe('steps.analyze.summary')
    expect(step.confirmText?.trim().length).toBeGreaterThan(0)
  })

  it('技能步骤：四图比例各自受白名单约束，细节以白底主图为参考图，场景按渠道可跳过', () => {
    const hero = stepOf('hero') as AgentSkillStep
    expect(hero.skillId).toBe('t2i')
    expect(hero.promptFrom).toBe('steps.analyze.heroPrompt')
    expect(hero.negativeFrom).toBe('steps.analyze.negativePrompt')
    expect(hero.ratioFrom).toBe('steps.analyze.heroRatio')
    expect(hero.ratioOptions).toEqual([...FURNITURE_HERO_RATIOS])
    expect(hero.ratio).toBe('1:1')
    expect(hero.optional).toBeUndefined()

    const scene = stepOf('scene') as AgentSkillStep
    expect(scene.skillId).toBe('t2i')
    expect(scene.promptFrom).toBe('steps.analyze.scenePrompt')
    expect(scene.ratioFrom).toBe('steps.analyze.sceneRatio')
    expect(scene.ratioOptions).toEqual([...FURNITURE_SCENE_RATIOS])
    expect(scene.when).toBe('steps.analyze.scenePrompt')
    expect(scene.optional).toBeUndefined()

    const detail = stepOf('detail') as AgentSkillStep
    expect(detail.skillId).toBe('edit')
    expect(detail.referenceFrom).toBe('steps.hero.images[0]')
    expect(detail.promptFrom).toBe('steps.analyze.detailPrompt')
    expect(detail.ratioFrom).toBe('steps.analyze.detailRatio')
    expect(detail.ratioOptions).toEqual([...FURNITURE_DETAIL_RATIOS])
    expect(detail.when).toBe('steps.analyze.detailPrompt')
    expect(detail.optional).toBe(true)

    const set = stepOf('set') as AgentSkillStep
    expect(set.skillId).toBe('t2i')
    expect(set.promptFrom).toBe('steps.analyze.setPrompt')
    expect(set.ratioFrom).toBe('steps.analyze.setRatio')
    expect(set.ratioOptions).toEqual([...FURNITURE_SET_RATIOS])
    expect(set.when).toBe('steps.analyze.setPrompt')
    expect(set.optional).toBe(true)
  })

  it('词表自洽：形态 14 / 空间 11 / 风格 12 / 材质 14 / 渠道 6，id 唯一且不串轴', () => {
    expect(FURNITURE_FORMS).toHaveLength(14)
    expect(new Set(FURNITURE_FORMS.map((item) => item.id)).size).toBe(14)
    for (const form of FURNITURE_FORMS) {
      expect(form.name.trim()).not.toBe('')
      expect(form.structure.trim()).not.toBe('')
      expect(form.framing.trim()).not.toBe('')
      expect(form.texture.trim()).not.toBe('')
      expect(form.pitfalls.trim()).not.toBe('')
      expect(form.examples.length).toBeGreaterThanOrEqual(4)
    }

    expect(FURNITURE_ROOMS).toHaveLength(11)
    expect(new Set(FURNITURE_ROOMS.map((item) => item.id)).size).toBe(11)
    for (const room of FURNITURE_ROOMS) {
      // 空间必须给尺度锚：没有参照物，场景图里的家具就没有大小
      expect(room.surfaces.trim()).not.toBe('')
      expect(room.anchors.trim()).not.toBe('')
      expect(room.props.trim()).not.toBe('')
      expect(room.light.trim()).not.toBe('')
      expect(room.avoid.trim()).not.toBe('')
    }

    expect(FURNITURE_STYLES).toHaveLength(12)
    expect(new Set(FURNITURE_STYLES.map((item) => item.id)).size).toBe(12)
    for (const style of FURNITURE_STYLES) {
      expect(style.language.trim()).not.toBe('')
      expect(style.details.trim()).not.toBe('')
      expect(style.palette.trim()).not.toBe('')
      expect(style.forbid.trim()).not.toBe('')
    }

    expect(FURNITURE_MATERIALS).toHaveLength(14)
    expect(new Set(FURNITURE_MATERIALS.map((item) => item.id)).size).toBe(14)
    for (const material of FURNITURE_MATERIALS) {
      expect(material.grain.trim()).not.toBe('')
      expect(material.failure.trim()).not.toBe('')
    }

    expect(FURNITURE_CHANNELS).toHaveLength(6)
    expect(new Set(FURNITURE_CHANNELS.map((item) => item.id)).size).toBe(6)

    // 五轴 id 不得互串：把风格 id 填进形态字段会让归类与提示词同时失准
    const allIds = [
      ...FURNITURE_FORMS.map((item) => item.id),
      ...FURNITURE_ROOMS.map((item) => item.id),
      ...FURNITURE_STYLES.map((item) => item.id),
      ...FURNITURE_MATERIALS.map((item) => item.id),
      ...FURNITURE_CHANNELS.map((item) => item.id),
    ]
    expect(new Set(allIds).size).toBe(allIds.length)

    // 属性轴枚举不得有重复项
    for (const axis of [
      FURNITURE_SIZES,
      FURNITURE_COMPOSITIONS,
      FURNITURE_INSTALLS,
      FURNITURE_AUDIENCES,
      FURNITURE_PALETTES,
      FURNITURE_HARDWARES,
    ]) {
      expect(new Set(axis).size).toBe(axis.length)
    }
  })

  it('比例白名单：渠道四比例在预设白名单内，且都被 ComfyUI 真实支持', () => {
    const supported = new Set(ratioOptions.map((option) => option.ratio))
    for (const channel of FURNITURE_CHANNELS) {
      expect(FURNITURE_HERO_RATIOS as readonly string[]).toContain(channel.heroRatio)
      expect(FURNITURE_SCENE_RATIOS as readonly string[]).toContain(channel.sceneRatio)
      expect(FURNITURE_DETAIL_RATIOS as readonly string[]).toContain(channel.detailRatio)
      expect(FURNITURE_SET_RATIOS as readonly string[]).toContain(channel.setRatio)
      // 白名单内的比例必须真实被引擎支持，否则运行期会被技能参数校验拒绝
      for (const ratio of [channel.heroRatio, channel.sceneRatio, channel.detailRatio, channel.setRatio]) {
        expect(supported.has(ratio), `${channel.name} 的比例 ${ratio}`).toBe(true)
      }
    }
  })

  it('落类样例：39 条真实产品全部可归入词表，且覆盖全部 14 形态与 11 空间', () => {
    const formIds = new Set(FURNITURE_FORMS.map((item) => item.id))
    const roomIds = new Set(FURNITURE_ROOMS.map((item) => item.id))
    const coveredForms = new Set<string>()
    const coveredRooms = new Set<string>()

    for (const [product, formId, roomId] of FURNITURE_SAMPLES) {
      expect(formIds.has(formId), `${product} 的形态 ${formId}`).toBe(true)
      expect(roomIds.has(roomId), `${product} 的空间 ${roomId}`).toBe(true)
      coveredForms.add(formId)
      coveredRooms.add(roomId)
    }

    // 有洞就说明词表不完备：出现新品类时不是加类，而是先确认能否归入既有范式
    const uncoveredForms = [...formIds].filter((id) => !coveredForms.has(id))
    expect(uncoveredForms, `未被样例覆盖的形态：${uncoveredForms.join('、')}`).toEqual([])
    const uncoveredRooms = [...roomIds].filter((id) => !coveredRooms.has(id))
    expect(uncoveredRooms, `未被样例覆盖的空间：${uncoveredRooms.join('、')}`).toEqual([])
  })
})
