import { IMAGE_TOOL_IDS } from '@soforge/harness-domain'
import { composeTieredPreset, createMinimalPlan, planSummaries, type AgentPlanStep, type AgentPreset } from './preset.ts'
import type { FieldSpec } from './preset-kit.ts'

/**
 * 1085 食品智能体骨架：菜品识别 → 方案确认 → 菜品主图 → 质感特写 → 套餐场景 → 归档。
 *
 * 与 1084 电商骨架的区别（不是重复造一套）：
 * 1. 识别段是**双主轴正交分类**——形态（14，决定怎么拍）× 风味（11，决定撒什么），
 *    外加器皿/食材/烹饪/口味/温度/份型六个属性轴；菜品名无限，词表只有 30 条；
 * 2. 交付段是「主图 + 质感特写 + 套餐场景」——质感特写以主图为参考做局部强化（edit），
 *    套餐场景用于堂食/海报渠道，二者都可降级；
 * 3. 食材白名单进硬约束：提示词只能出现菜品卡声明的食材，防止图文不符与过敏原风险。
 *
 * 隔离红线：本文件只产出编译期预设常量与提示词拼装，不 import 宿主能力、不 import electron。
 */

/** 主图比例：方形为菜单/外卖列表主流，4:3 用于详情首图，3:4 用于竖版与小程序，16:9 用于自助机与灯箱。 */
export const MENU_HERO_RATIOS = ['1:1', '4:3', '3:4', '16:9'] as const
/** 质感特写比例：只做局部放大，不做竖版长图。 */
export const MENU_TEXTURE_RATIOS = ['1:1', '4:3'] as const
/** 套餐场景比例：16:9 用于自助机/海报横幅，4:3 与 3:4 用于堂食菜单与团购。 */
export const MENU_COMBO_RATIOS = ['16:9', '4:3', '3:4'] as const

/** 能力工具白名单：点餐配图只用文生图与参考图编辑。 */
const MENU_TOOL_WHITELIST = [IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit] as const

const JSON_ONLY = '除该 JSON 外不要输出任何其他文本。'

export interface DishForm {
  id: string
  /** 形态名（须与界面展示一致） */
  name: string
  /** 默认器皿，须在 `vessels` 枚举内 */
  vessel: string
  /** 视角与构图 */
  framing: string
  /** 质感事件（食欲来源），2–4 个 */
  texture: string
  /** 常见误拍（进负向提示词） */
  pitfalls: string
  /** 二级示例：供 LLM 归一，不为每道菜建预设 */
  examples: readonly string[]
}

export interface FlavorZone {
  id: string
  name: string
  /** 专有元素与点缀：只决定撒什么、什么色、配什么器皿气质，不改变拍法 */
  elements: string
}

export interface MenuChannel {
  id: string
  name: string
  /** 三图比例，须分别在 MENU_HERO_RATIOS / MENU_TEXTURE_RATIOS / MENU_COMBO_RATIOS 内 */
  heroRatio: string
  textureRatio: string
  comboRatio: string
  /** 底色与台面 */
  background: string
  /** 构图与硬约束 */
  composition: string
  /** 后期文案位 */
  copySpace: string
}

export interface MenuPresetSpec {
  presetId: string
  name: string
  description: string
  forms: readonly DishForm[]
  flavors: readonly FlavorZone[]
  channels: readonly MenuChannel[]
  /** 属性轴枚举：只用于写准提示词，不参与分类判定 */
  vessels: readonly string[]
  ingredients: readonly string[]
  methods: readonly string[]
  tastes: readonly string[]
  servingTemps: readonly string[]
  portions: readonly string[]
  /** 兜底比例：LLM 未给出或给出白名单外比例时使用 */
  heroRatio: string
  textureRatio: string
  comboRatio: string
  /** 结构化信息字段词表（顺序即界面展示顺序） */
  infoFields: readonly FieldSpec[]
  heroPromptFallback: string
  /** 输入位文案（预设自带，不走六语词条） */
  inputHints: {
    /**
     * @deprecated 1089：历史书写面，与 analyzeLabel 同位。1089 第二批（O-B）后芯片文案一律取六语词条，
     * 该字段在渲染层**零消费者**（见 composerMode.composerModeName），保留只为「字段只增不删」。
     */
    extractLabel: string
    createLabel: string
    /** @deprecated 1089：历史书写面，仅在 analyzePlaceholder 缺省时回退读取（composerModePlaceholder） */
    extractPlaceholder: string
    instructionPlaceholder: string
    /**
     * @deprecated 1089：历史书写面，仅在 analyzeEmptyError 缺省时回退读取（composerModeEmptyError）。
     * 第五批（O-H）改准口径：两者**不同字**——存量值仍含退役的「提取」字样，本字段不再随 analyze* 更新文案。
     */
    extractEmptyError: string
    /**
     * 1089 只增：分析形态（1089 前称「工作模式」）输入位文案的**现行书写面**。
     * 第五批（O-H）：与 extract* 的「等价」只指同一输入位的回退读取关系，不是同文案——现行以本组为准。
     */
    analyzeLabel?: string
    analyzePlaceholder?: string
    analyzeEmptyError?: string
  }
}

const LLM_RETRIES = 1
const LLM_TIMEOUT_MS = 3 * 60 * 1000
const SKILL_TIMEOUT_MS = 20 * 60 * 1000

function formLines(forms: readonly DishForm[]): string {
  return forms
    .map(
      (item) =>
        `- ${item.name}（${item.id}）· 器皿：${item.vessel}｜视角：${item.framing}｜质感事件：${item.texture}｜常见误拍：${item.pitfalls}｜二级示例：${item.examples.join('、')}`,
    )
    .join('\n')
}

function flavorLines(flavors: readonly FlavorZone[]): string {
  return flavors.map((item) => `- ${item.name}（${item.id}）· 专有元素：${item.elements}`).join('\n')
}

function channelLines(channels: readonly MenuChannel[]): string {
  return channels
    .map(
      (item) =>
        `- ${item.name}（${item.id}）· 主图 ${item.heroRatio} / 特写 ${item.textureRatio} / 套餐 ${item.comboRatio}｜底色：${item.background}｜构图与硬约束：${item.composition}｜文案位：${item.copySpace}`,
    )
    .join('\n')
}

function axisLine(label: string, values: readonly string[]): string {
  return `- ${label}（${values.length}）：${values.join('、')}`
}

function infoFieldLines(fields: readonly FieldSpec[]): string {
  return fields
    .map(([key, description], index) => `    "${key}": "${description}"${index === fields.length - 1 ? '' : ','}`)
    .join('\n')
}

function analyzeInstruction(spec: MenuPresetSpec): string {
  return `你是资深餐饮视觉策划师与 AI 绘画提示词工程师。先判菜品形态，再判风味，再判点餐渠道，最后给出三张图的方案。

一、判形态（只能取下面 ${spec.forms.length} 个之一，按「最终上桌的主视觉容器与温度」判，不按菜名考据）
${formLines(spec.forms)}
规则：跨类时取主视觉容器——大盆红油的水煮鱼归炖烧蒸焖而不是汤羹，板前单件的寿司归米饭粥品而不是凉菜沙拉，干锅类归热炒小炒。二级示例只是提示，菜品名可以自由，但形态 id 必须取自上面。

二、判风味区（只能取下面 ${spec.flavors.length} 个之一，只决定点缀、色调与器皿气质，不得改变拍法）
${flavorLines(spec.flavors)}

三、判点餐渠道（只能取下面 ${spec.channels.length} 个之一，决定三张图的比例、底色与合规口径）
${channelLines(spec.channels)}

四、属性轴（每项取值必须来自下列清单，不得自造）
${axisLine('器皿', spec.vessels)}
${axisLine('主食材', spec.ingredients)}
${axisLine('烹饪方式', spec.methods)}
${axisLine('口味', spec.tastes)}
${axisLine('上桌温度', spec.servingTemps)}
${axisLine('份型', spec.portions)}
规则：上桌温度为热食才写热气，冰镇才写冷凝水或冰晶，常温不写蒸汽；份型决定器皿尺度锚点。

五、严格输出 JSON 对象，字段约定：
{
  "summary": "一句话确认文案：形态 · 风味 · 渠道 · 三图比例，例如「热炒小炒 · 川渝 · 外卖平台 · 主图 1:1 + 特写 1:1 + 套餐 4:3」",
  "form": { "id": "取自形态词表的 id", "name": "形态名", "vessel": "器皿", "framing": "视角", "confidence": 0.9, "alternatives": ["备选形态名，最多 2 个"] },
  "flavor": { "id": "取自风味词表的 id", "name": "风味名", "confidence": 0.9 },
  "channel": { "id": "取自渠道词表的 id", "name": "渠道名", "confidence": 0.9 },
  "heroRatio": "主图比例，只能取 ${MENU_HERO_RATIOS.join(' / ')}",
  "textureRatio": "特写比例，只能取 ${MENU_TEXTURE_RATIOS.join(' / ')}",
  "comboRatio": "套餐比例，只能取 ${MENU_COMBO_RATIOS.join(' / ')}",
  "info": {
${infoFieldLines(spec.infoFields)}
  },
  "heroPrompt": "主图文生图提示词（中文，60词以内）：主体与份量、容器与摆盘、质感事件、视角构图、光位色温、背景道具景深",
  "texturePrompt": "质感特写编辑提示词（中文，40词以内）：在主图上只强化一处质感（热气、油光、断面、拉丝、冷凝水或焦痕），只改该局部；渠道为外卖平台或小程序时输出空字符串",
  "comboPrompt": "套餐/场景图提示词（中文，50词以内）：主菜居中、小菜与主食环绕、整桌俯视、餐具成套；渠道为外卖平台时输出空字符串",
  "negativePrompt": "负向提示词（中文）：未声明的配料、生肉血水、文字价格 logo、人手、破损或塑料餐具、异物、糊状、荧光色"
}

六、硬约束（违反即方案不合格）
1. 食材白名单：三段提示词里只能出现 info.ingredients 列出的食材与调味，不得添加未声明的配料、配菜、装饰与酱汁。
2. 生食只允许出现在刺身、生腌、醉虾蟹这类菜品；其余菜品不得出现生肉、血水、粉红生芯。
3. 份量与器皿尺度一致：写清器皿规格（如深盘直径 22cm、汤碗 6 寸），不堆叠成小山、不放大主体。
4. 画面不出现任何可读文字：菜名、价格、辣度角标、二维码、店招、水印、品牌 logo；菜名与价格由设计后期添加。
5. 餐具与台面洁净完整，不出现破损餐具、一次性塑料餐具、毛发虫害、包装膜等异物。
6. 不添加非食用装饰（花瓣、生米、生豆、塑料草、干冰雾），不为好看改变菜品本色。
7. 不出现人手与正脸；套餐场景允许持筷或举杯的手部局部。
8. 渠道硬约束优先：外卖平台纯白或极浅灰底、主体占比不低于 70%、无道具；堂食菜单可带台面与餐具。
${JSON_ONLY}

用户需求（可能为空；写了菜名/口味/渠道/份量/器皿就必须遵守）：
{{input.instruction}}

菜单文本或菜品资料（可能为空；菜名、简介、价格行都可作为识别依据）：
{{input.chapterText}}`
}

export function createMenuPreset(spec: MenuPresetSpec): AgentPreset {
  const steps: readonly AgentPlanStep[] = [
    {
      kind: 'llm',
      key: 'analyze',
      title: '菜品识别',
      system: '你是餐饮视觉策划师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
      instruction: analyzeInstruction(spec),
      expect: 'json',
      retries: LLM_RETRIES,
      timeoutMs: LLM_TIMEOUT_MS,
    },
    {
      kind: 'gate',
      key: 'confirm',
      title: '方案确认',
      // 三张图耗时长，盲确认代价高；把识别出的形态/风味/渠道/比例带给用户
      confirmTextFrom: 'steps.analyze.summary',
      confirmText: '确认菜品形态、风味、渠道与三张图的方案后再出图；不确认可终止运行。',
    },
    {
      kind: 'skill',
      key: 'hero',
      title: '菜品主图',
      skillId: 't2i',
      responsibility: 'main-visual',
      promptFrom: 'steps.analyze.heroPrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      promptFallback: spec.heroPromptFallback,
      ratio: spec.heroRatio,
      ratioFrom: 'steps.analyze.heroRatio',
      ratioOptions: MENU_HERO_RATIOS,
      count: 1,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    {
      kind: 'skill',
      key: 'texture',
      title: '质感特写',
      skillId: 'edit',
      responsibility: 'detail',
      promptFrom: 'steps.analyze.texturePrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      referenceFrom: 'steps.hero.images[0]',
      ratio: spec.textureRatio,
      ratioFrom: 'steps.analyze.textureRatio',
      ratioOptions: MENU_TEXTURE_RATIOS,
      count: 1,
      when: 'steps.analyze.texturePrompt',
      optional: true,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    {
      kind: 'skill',
      key: 'combo',
      title: '套餐场景',
      skillId: 't2i',
      responsibility: 'scene',
      promptFrom: 'steps.analyze.comboPrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      ratio: spec.comboRatio,
      ratioFrom: 'steps.analyze.comboRatio',
      ratioOptions: MENU_COMBO_RATIOS,
      count: 1,
      when: 'steps.analyze.comboPrompt',
      optional: true,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    { kind: 'persist', key: 'archive', title: '菜品卡归档' },
  ]

  // 1090 I-03：三档计划由 `composeTieredPreset` 装配——analyze/create 本批共用上面这份长任务计划常量
  // （逐档文案差异属 I-15），极简档是单生成步短计划（N-08）；条件步 `when` 不等于档位（B-20）。
  return composeTieredPreset({
    descriptor: {
      presetId: spec.presetId,
      name: spec.name,
      version: '1.0.0',
      capabilities: ['skills.invoke', 'llm.complete'],
      available: true,
      description: spec.description,
      toolWhitelist: [...MENU_TOOL_WHITELIST],
      inputModes: ['extract', 'create', 'analyze', 'minimal'], // 1090 I-06（Q-12=A + N-08）：极简档同样经智能体，形态白名单只增 'minimal'
      inputHints: spec.inputHints,
      plan: planSummaries(steps),
    },
    longPlan: steps,
    minimalPlan: createMinimalPlan({ title: '极简菜品图', ratio: spec.heroRatio, promptFallback: spec.heroPromptFallback }),
  })
}
