import type { AgentPlanStep, AgentPreset } from '@spaceforge/harness-agent'

/**
 * 1078 内置视觉创作智能体：场景 / 怪物 / 武器 / 载具。
 *
 * 四个预设同构，统一五步计划（声明式，控制流不由模型决定）：
 * 1. 章节提取——有章节文本时提取对象设定，输出平铺 JSON 字段；
 * 2. 设定补全——基于提取结果或创作指令补全结构化信息（info）与提示词；
 * 3. 主体生成——固定调用 t2i；执行器在步骤边界强制校验技能 ∈ descriptor.skillScope
 *    （1079 移除角色档案技能后，智能体技能作用域收敛为文生图/参考图编辑）；
 * 4. 细节设定图——参考主图做 edit 局部细化（参考图 steps.generate.images[0]），
 *    无细节提示词时跳过，失败按可选步骤处理；
 * 5. 设定归档——运行与步骤快照落库（执行器内置语义）。
 *
 * 隔离红线：本包只产出编译期预设常量，不 import 宿主能力、不 import electron；
 * 技能调用经执行器 AgentGateway 收敛，预设拿不到任何宿主服务句柄（AGENTS.md §2/§3）。
 */

/** 静态技能作用域：generate 固定 t2i，detail 固定 edit；执行器在步骤边界强制校验。 */
const VISUAL_SKILL_SCOPE = ['t2i', 'edit'] as const

const JSON_ONLY = '除该 JSON 外不要输出任何其他文本。'

/** JSON 字段：key → 中文说明；数组顺序即 extract/create 输出与界面展示顺序（D-09）。 */
type FieldSpec = readonly [key: string, description: string]

function jsonFieldLines(fields: readonly FieldSpec[], indent: string): string {
  return fields
    .map(([key, description], index) => `${indent}"${key}": "${description}"${index === fields.length - 1 ? '' : ','}`)
    .join('\n')
}

/** 章节提取指令：平铺 JSON 字段词表；末尾引用章节文本模板。 */
function extractInstruction(topic: string, fields: readonly FieldSpec[]): string {
  return `请从下面的小说章节中提取${topic}设定，严格输出 JSON 对象，字段约定：
{
${jsonFieldLines(fields, '  ')}
}
${JSON_ONLY}

小说章节：
{{input.chapterText}}`
}

/** 设定补全指令：输出 { info, mainPrompt, detailPrompt, negativePrompt } 约定。 */
function createInstruction(
  topic: string,
  fields: readonly FieldSpec[],
  mainPromptHint: string,
  detailPromptHint: string,
): string {
  return `请完成${topic}设定补全，严格输出 JSON 对象，字段约定：
{
  "info": {
${jsonFieldLines(fields, '    ')}
  },
  "mainPrompt": "主图文生图提示词（中文）：${mainPromptHint}，具体可视化，60词以内",
  "detailPrompt": "细节图编辑提示词（中文）：${detailPromptHint}；无则输出空字符串",
  "negativePrompt": "负向提示词（中文，可选），无则输出空字符串"
}
要求：已有提取信息中的内容原样沿用，缺失项依据世界观与创作指令自行创作补全；mainPrompt 必须具体可视化，写清主体、构图、风格与光线。
${JSON_ONLY}

用户选择的预设提示词（必须原样放入提示词字段，不得改写或删减；为空则忽略）：
{{input.promptPresetText}}

已有提取信息（可能为空）：
{{steps.extract.parsed}}

创作指令：
{{input.instruction}}`
}

interface VisualPresetSpec {
  presetId: string
  name: string
  description: string
  /** 对象主题（场景/怪物/武器/载具），用于提示词中文措辞 */
  topic: string
  /** generate/detail 比例（工作流比例枚举内的值） */
  ratio: string
  extractSystem: string
  createSystem: string
  /** info 字段词表（顺序即展示顺序） */
  fields: readonly FieldSpec[]
  mainPromptHint: string
  detailPromptHint: string
  promptFallback: string
}

/** 四预设共用五步计划：仅提示词、字段词表与比例由 spec 注入。 */
function createVisualPreset(spec: VisualPresetSpec): AgentPreset {
  const steps: readonly AgentPlanStep[] = [
    {
      kind: 'llm',
      key: 'extract',
      title: '章节提取',
      system: spec.extractSystem,
      instruction: extractInstruction(spec.topic, spec.fields),
      expect: 'json',
      when: 'input.chapterText',
    },
    {
      kind: 'llm',
      key: 'create',
      title: '设定补全',
      system: spec.createSystem,
      instruction: createInstruction(spec.topic, spec.fields, spec.mainPromptHint, spec.detailPromptHint),
      expect: 'json',
    },
    {
      kind: 'skill',
      key: 'generate',
      title: '主体生成',
      skillId: 't2i',
      promptFrom: 'steps.create.mainPrompt',
      negativeFrom: 'steps.create.negativePrompt',
      promptFallback: spec.promptFallback,
      ratio: spec.ratio,
    },
    {
      kind: 'skill',
      key: 'detail',
      title: '细节设定图',
      skillId: 'edit',
      promptFrom: 'steps.create.detailPrompt',
      referenceFrom: 'steps.generate.images[0]',
      when: 'steps.create.detailPrompt',
      optional: true,
      ratio: spec.ratio,
    },
    { kind: 'persist', key: 'archive', title: '设定归档' },
  ]

  return {
    descriptor: {
      presetId: spec.presetId,
      name: spec.name,
      version: '1.0.0',
      capabilities: ['skills.invoke', 'llm.complete'],
      available: true,
      description: spec.description,
      skillScope: [...VISUAL_SKILL_SCOPE],
      toolWhitelist: [],
      inputModes: ['extract', 'create'],
      // 计划概要是界面展示契约（与 1070 IP 预设一致）：extract 可因无章节文本跳过、
      // detail 可因无细节提示词跳过或失败降级，均标注 optional；执行语义仍以 steps 为准。
      plan: [
        { key: 'extract', kind: 'llm', title: '章节提取', optional: true },
        { key: 'create', kind: 'llm', title: '设定补全' },
        { key: 'generate', kind: 'skill', title: '主体生成' },
        { key: 'detail', kind: 'skill', title: '细节设定图', optional: true },
        { key: 'archive', kind: 'persist', title: '设定归档' },
      ],
    },
    steps,
  }
}

// ---------------------------------------------------------------------------
// 场景智能体（agent-scene）：环境 / 时空 / 氛围 / 关键元素，16:9
// ---------------------------------------------------------------------------

const SCENE_FIELDS: readonly FieldSpec[] = [
  ['name', '场景名称，未知则输出空字符串'],
  ['type', '场景类型，如宫殿、街市、荒野、室内'],
  ['environment', '环境描述：地理、气候、建筑与陈设'],
  ['features', '关键特征：氛围、构图要点与标志性元素'],
  ['background', '背景故事：与剧情的关系及历史成因，120字以内'],
  ['worldview', '所属世界观要点，100字以内'],
  ['designNotes', '设计备注：配色、材质、光线与镜头建议'],
]

export const scenePreset: AgentPreset = createVisualPreset({
  presetId: 'agent-scene',
  name: '场景智能体',
  description: '从小说章节提取或从零创作场景设定，调用文生图生成场景主图，并按需生成细节设定图。',
  topic: '场景',
  ratio: '16:9',
  extractSystem: '你是资深的场景概念设计师与世界观设定师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  createSystem: '你是资深的场景概念设计师与 AI 绘画提示词工程师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  fields: SCENE_FIELDS,
  mainPromptHint: '主体景物、环境氛围、建筑陈设、构图视角、风格与光线',
  detailPromptHint: '在场景主图上强化的局部材质、建筑结构或氛围细节',
  promptFallback: '高质量场景概念设定图，恢弘环境与标志性建筑，电影感构图，体积光与丰富材质细节',
})

// ---------------------------------------------------------------------------
// 怪物智能体（agent-monster）：物种 / 体型 / 能力 / 习性 / 弱点，3:4
// ---------------------------------------------------------------------------

const MONSTER_FIELDS: readonly FieldSpec[] = [
  ['name', '怪物名称，未知则输出空字符串'],
  ['type', '物种与类别，如妖兽、亡灵、机械构造体'],
  ['appearance', '外观形态：体型、体表、器官与辨识特征'],
  ['features', '关键特征：习性、弱点与行动方式'],
  ['abilities', '能力/技能：攻击手段、特殊能力与战斗定位'],
  ['background', '背景故事：由来及与剧情的关系，120字以内'],
  ['worldview', '所属世界观要点，100字以内'],
]

export const monsterPreset: AgentPreset = createVisualPreset({
  presetId: 'agent-monster',
  name: '怪物智能体',
  description: '从小说章节提取或从零创作怪物设定，调用文生图生成怪物主图，并按需生成细节设定图。',
  topic: '怪物',
  ratio: '3:4',
  extractSystem: '你是资深的怪物概念设计师与生物设定师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  createSystem: '你是资深的怪物概念设计师与 AI 绘画提示词工程师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  fields: MONSTER_FIELDS,
  mainPromptHint: '怪物完整形态、体型比例、能力表现、姿态与背景、风格与光线',
  detailPromptHint: '怪物局部细节：头部、爪牙、体表纹理或能力特效',
  promptFallback: '高质量怪物概念设定图，完整生物形态，体型与辨识特征清晰，中立纯色背景，概念设计光影',
})

// ---------------------------------------------------------------------------
// 武器智能体（agent-weapon）：类型 / 材质 / 结构 / 特效 / 来历，4:3
// ---------------------------------------------------------------------------

const WEAPON_FIELDS: readonly FieldSpec[] = [
  ['name', '武器名称，未知则输出空字符串'],
  ['type', '武器类型，如长剑、弓弩、法器、枪械'],
  ['appearance', '外观形态：尺寸、材质、结构与装饰'],
  ['features', '结构特征：刃部、机括、纹饰与辨识点'],
  ['abilities', '能力/用途：战斗效果、特殊效果与使用方式'],
  ['background', '背景故事：铸造来历及与剧情的关系，120字以内'],
  ['designNotes', '设计备注：材质、配色、特效与展示角度'],
]

export const weaponPreset: AgentPreset = createVisualPreset({
  presetId: 'agent-weapon',
  name: '武器智能体',
  description: '从小说章节提取或从零创作武器设定，调用文生图生成武器主图，并按需生成细节设定图。',
  topic: '武器',
  ratio: '4:3',
  extractSystem: '你是资深的武器概念设计师与道具设定师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  createSystem: '你是资深的武器概念设计师与 AI 绘画提示词工程师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  fields: WEAPON_FIELDS,
  mainPromptHint: '武器完整结构、材质表现、纹饰特效、展示角度、风格与光线',
  detailPromptHint: '武器局部细节：刃面纹理、握柄、机括、铭文或发光特效',
  promptFallback: '高质量武器概念设定图，完整武器结构与材质表现，三分之四视角，纯净背景，棚拍光线，细节丰富',
})

// ---------------------------------------------------------------------------
// 载具智能体（agent-vehicle）：类型 / 结构 / 动力 / 性能 / 武装 / 来历，16:9
// ---------------------------------------------------------------------------

const VEHICLE_FIELDS: readonly FieldSpec[] = [
  ['name', '载具名称，未知则输出空字符串'],
  ['type', '载具类型，如飞空艇、机甲、战车、飞船'],
  ['appearance', '外观形态：体量、轮廓、结构与涂装'],
  ['features', '结构特征：动力舱、驾驶舱、武器挂载与辨识点'],
  ['abilities', '能力/性能：动力、速度、机动性、承载力或武装'],
  ['background', '背景故事：制造来历及与剧情的关系，120字以内'],
  ['designNotes', '设计备注：材质、配色、特效与展示角度'],
]

export const vehiclePreset: AgentPreset = createVisualPreset({
  presetId: 'agent-vehicle',
  name: '载具智能体',
  description: '从小说章节提取或从零创作载具设定，调用文生图生成载具主图，并按需生成细节设定图。',
  topic: '载具',
  ratio: '16:9',
  extractSystem: '你是资深的载具概念设计师与工业设定师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  createSystem: '你是资深的载具概念设计师与 AI 绘画提示词工程师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  fields: VEHICLE_FIELDS,
  mainPromptHint: '载具完整结构、工业设计细节、动力与武装表现、动态构图、风格与光线',
  detailPromptHint: '载具局部细节：驾驶舱、引擎、装甲、武器挂载或涂装标识',
  promptFallback: '高质量载具概念设定图，完整载具结构与工业设计细节，三分之四视角，纯净背景，棚拍光线，细节丰富',
})
