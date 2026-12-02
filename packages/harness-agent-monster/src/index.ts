import { createVisualPreset, type FieldSpec } from '@spaceforge/harness-agent'

/**
 * 1078 内置智能体：怪物智能体（agent-monster 插件）。
 *
 * 五步骨架由 `@spaceforge/harness-agent` 的 `createVisualPreset` 提供（章节提取 → 设定补全 →
 * 主体生成 t2i → 细节设定图 edit → 设定归档）；本包只声明怪物的字段词表、提示词与 3:4 比例。
 * 隔离红线：只产出编译期预设常量，不 import 宿主能力、不 import electron。
 */

const MONSTER_FIELDS: readonly FieldSpec[] = [
  ['name', '怪物名称，未知则输出空字符串'],
  ['type', '物种与类别，如妖兽、亡灵、机械构造体'],
  ['appearance', '外观形态：体型、体表、器官与辨识特征'],
  ['features', '关键特征：习性、弱点与行动方式'],
  ['abilities', '能力/技能：攻击手段、特殊能力与战斗定位'],
  ['background', '背景故事：由来及与剧情的关系，120字以内'],
  ['worldview', '所属世界观要点，100字以内'],
]

export const monsterPreset = createVisualPreset({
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
