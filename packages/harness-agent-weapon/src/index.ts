import { createVisualPreset, type FieldSpec } from '@spaceforge/harness-agent'

/**
 * 1078 内置智能体：武器智能体（agent-weapon 插件）。
 *
 * 五步骨架由 `@spaceforge/harness-agent` 的 `createVisualPreset` 提供（章节提取 → 设定补全 →
 * 主体生成 t2i → 细节设定图 edit → 设定归档）；本包只声明武器的字段词表、提示词与 4:3 比例。
 * 隔离红线：只产出编译期预设常量，不 import 宿主能力、不 import electron。
 */

const WEAPON_FIELDS: readonly FieldSpec[] = [
  ['name', '武器名称，未知则输出空字符串'],
  ['type', '武器类型，如长剑、弓弩、法器、枪械'],
  ['appearance', '外观形态：尺寸、材质、结构与装饰'],
  ['features', '结构特征：刃部、机括、纹饰与辨识点'],
  ['abilities', '能力/用途：战斗效果、特殊效果与使用方式'],
  ['background', '背景故事：铸造来历及与剧情的关系，120字以内'],
  ['designNotes', '设计备注：材质、配色、特效与展示角度'],
]

export const weaponPreset = createVisualPreset({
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
