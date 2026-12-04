import { IMAGE_TOOL_IDS } from '@soforge/harness-domain'
import { composeTieredPreset, createMinimalPlan, planSummaries, type AgentPlanStep, type AgentPreset } from './preset.ts'
import type { FieldSpec } from './preset-kit.ts'

/**
 * 1084 电商智能体骨架：商品识别 → 方案确认 → 主图 → 场景图 → 卖点图 → 归档。
 *
 * 与 1078 视觉创作骨架的区别：
 * 1. 输入不是小说章节，而是商品资料或投放需求（沿用既有 extract/create 两种输入形态，不改协议）；
 * 2. 风格由「平台档案 × 类目范式」两组编译期词表共同决定，LLM 只做识别与填充，不决定步骤；
 * 3. 主图/场景图比例随平台变化，经步骤 `ratioFrom` 在运行期解析（白名单兜底），步骤本身仍固定；
 * 4. 卖点图固定以主图为参考做局部强调（edit），保持与主图同一商品形态。
 *
 * 隔离红线：本文件只产出编译期预设常量与提示词拼装，不 import 宿主能力、不 import electron。
 */

/** 主图可选比例：方形为主流平台白底主图，竖版用于抖音/TikTok 与部分独立站 */
export const COMMERCE_HERO_RATIOS = ['1:1', '3:4', '9:16'] as const
/** 场景图可选比例：含 16:9 供独立站横幅与 A+ 模块 */
export const COMMERCE_SCENE_RATIOS = ['1:1', '3:4', '16:9', '9:16'] as const

/** 能力工具白名单：电商只用文生图与参考图编辑（与视觉创作一致） */
const COMMERCE_TOOL_WHITELIST = [IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit] as const

const JSON_ONLY = '除该 JSON 外不要输出任何其他文本。'

export interface CommerceCategory {
  id: string
  /** 一级类目名（须与界面展示一致） */
  name: string
  /** 视觉范式：决定「拍什么、看什么」，是有限的 12 种 */
  archetype: string
  /** 二级类目示例：供 LLM 归一，不为每个二级类目建预设 */
  subcategories: readonly string[]
  /** 拍摄与提示词指导 */
  guidance: string
}

export interface CommercePlatform {
  id: string
  name: string
  /** 主图比例，须在 COMMERCE_HERO_RATIOS 内 */
  heroRatio: string
  /** 场景图比例，须在 COMMERCE_SCENE_RATIOS 内 */
  sceneRatio: string
  /** 视觉基调 */
  tone: string
  /** 平台硬约束（合规红线，进提示词也进负向提示词） */
  hardRules: string
  /** 后期文案位（AI 不出字，但构图要让位） */
  copySpace: string
}

export interface CommercePresetSpec {
  presetId: string
  name: string
  description: string
  categories: readonly CommerceCategory[]
  platforms: readonly CommercePlatform[]
  /** 兜底比例：LLM 未给出或给出白名单外比例时使用 */
  heroRatio: string
  sceneRatio: string
  featureRatio: string
  /** 结构化信息字段词表（顺序即界面展示顺序） */
  infoFields: readonly FieldSpec[]
  heroPromptFallback: string
  /** 商品资料输入位的文案（预设自带，不走六语词条） */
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

function categoryLines(categories: readonly CommerceCategory[]): string {
  return categories
    .map(
      (item) =>
        `- ${item.name}（${item.id}）· 视觉范式：${item.archetype}｜二级示例：${item.subcategories.join('、')}｜拍摄要点：${item.guidance}`,
    )
    .join('\n')
}

function platformLines(platforms: readonly CommercePlatform[]): string {
  return platforms
    .map(
      (item) =>
        `- ${item.name}（${item.id}）· 主图 ${item.heroRatio} / 场景 ${item.sceneRatio}｜基调：${item.tone}｜硬约束：${item.hardRules}｜文案位：${item.copySpace}`,
    )
    .join('\n')
}

function infoFieldLines(fields: readonly FieldSpec[]): string {
  return fields
    .map(([key, description], index) => `    "${key}": "${description}"${index === fields.length - 1 ? '' : ','}`)
    .join('\n')
}

function analyzeInstruction(spec: CommercePresetSpec): string {
  return `你是资深电商视觉策划师与 AI 绘画提示词工程师。先识别投放平台与商品类目，再给出三张图的拍摄方案。

一、判断投放平台（用户指定则必须采用）
平台档案（平台 · 比例 · 基调 · 硬约束 · 文案位）：
${platformLines(spec.platforms)}
规则：需求里点名了平台就照做；没点名则按商品形态、价格带与目标人群推断一个最合适的平台，并在 confidence 里给出把握程度。

二、判断商品类目（先落一级，再给二级）
类目范式（一级类目 · 视觉范式 · 二级示例 · 拍摄要点）：
${categoryLines(spec.categories)}
规则：一级类目必须取自上面 12 个；二级类目可自由命名；不确定时给 alternatives（最多 2 个）。

三、严格输出 JSON 对象，字段约定：
{
  "summary": "一句话确认文案：平台 · 一级/二级类目 · 三张图的比例，例如「京东 · 3C数码/蓝牙耳机 · 主图 1:1 + 场景 3:4 + 卖点 1:1」",
  "platform": { "id": "取自平台档案的 id", "name": "平台名", "reason": "为什么选它，40字以内", "confidence": 0.9 },
  "category": { "level1": "一级类目名", "level2": "二级类目", "archetype": "视觉范式", "confidence": 0.9, "alternatives": ["备选一级类目"] },
  "heroRatio": "主图比例，只能取 ${COMMERCE_HERO_RATIOS.join(' / ')}",
  "sceneRatio": "场景图比例，只能取 ${COMMERCE_SCENE_RATIOS.join(' / ')}",
  "info": {
${infoFieldLines(spec.infoFields)}
  },
  "heroPrompt": "主图文生图提示词（中文，60词以内）：商品本体占画面主体，写清材质、结构、视角、背景与光线",
  "scenePrompt": "场景图提示词（中文，60词以内）：真实使用场景，写清环境、人物/道具、光线与情绪，商品仍是视觉中心",
  "featurePrompt": "卖点图编辑提示词（中文，40词以内）：在主图上强调哪一个局部卖点（材质、结构、工艺或使用瞬间），只改该局部",
  "negativePrompt": "负向提示词（中文）：该平台的禁用元素与常见缺陷"
}

四、硬约束（违反即方案不合格）
1. 画面里不出现价格、促销语、平台标识、品牌 logo、任何可读文字；文案与角标由设计后期添加，你要预留文案位而不是写字。
2. 亚马逊、沃尔玛：纯白背景、主体占比不低于 85%、画面内不得出现文字、水印、道具与装饰。
3. 平台差异必须体现在背景、光线、构图、道具与情绪上，不能只换色调。
4. 主图与卖点图的商品形态必须一致（卖点图在主图上改局部），场景图可以换环境但不能换商品。
${JSON_ONLY}

用户需求（可能为空；写了平台/类目/人群/卖点就必须遵守）：
{{input.instruction}}

商品资料（可能为空；标题、参数、卖点、评价都可作为识别依据）：
{{input.chapterText}}`
}

export function createCommercePreset(spec: CommercePresetSpec): AgentPreset {
  const steps: readonly AgentPlanStep[] = [
    {
      kind: 'llm',
      key: 'analyze',
      title: '商品识别',
      system: '你是电商视觉策划师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
      instruction: analyzeInstruction(spec),
      expect: 'json',
      retries: LLM_RETRIES,
      timeoutMs: LLM_TIMEOUT_MS,
    },
    {
      kind: 'gate',
      key: 'confirm',
      title: '方案确认',
      // 1084：把识别出的平台/类目/比例带给用户，避免"盲确认"后连出三张错图
      confirmTextFrom: 'steps.analyze.summary',
      confirmText: '确认平台、类目与三张图的方案后再出图；不确认可终止运行。',
    },
    {
      kind: 'skill',
      key: 'hero',
      title: '主图生成',
      skillId: 't2i',
      responsibility: 'main-visual',
      promptFrom: 'steps.analyze.heroPrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      promptFallback: spec.heroPromptFallback,
      ratio: spec.heroRatio,
      ratioFrom: 'steps.analyze.heroRatio',
      ratioOptions: COMMERCE_HERO_RATIOS,
      count: 1,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    {
      kind: 'skill',
      key: 'scene',
      title: '场景图生成',
      skillId: 't2i',
      responsibility: 'scene',
      promptFrom: 'steps.analyze.scenePrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      ratio: spec.sceneRatio,
      ratioFrom: 'steps.analyze.sceneRatio',
      ratioOptions: COMMERCE_SCENE_RATIOS,
      count: 1,
      optional: true,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    {
      kind: 'skill',
      key: 'feature',
      title: '卖点图生成',
      skillId: 'edit',
      responsibility: 'proof',
      promptFrom: 'steps.analyze.featurePrompt',
      negativeFrom: 'steps.analyze.negativePrompt',
      referenceFrom: 'steps.hero.images[0]',
      ratio: spec.featureRatio,
      count: 1,
      optional: true,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    { kind: 'persist', key: 'archive', title: '方案归档' },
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
      toolWhitelist: [...COMMERCE_TOOL_WHITELIST],
      inputModes: ['extract', 'create', 'analyze', 'minimal'], // 1090 I-06（Q-12=A + N-08）：极简档同样经智能体，形态白名单只增 'minimal'
      inputHints: spec.inputHints,
      plan: planSummaries(steps),
    },
    longPlan: steps,
    minimalPlan: createMinimalPlan({ title: '极简主图', ratio: spec.heroRatio, promptFallback: spec.heroPromptFallback }),
  })
}
