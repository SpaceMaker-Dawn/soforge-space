import { createVisualPreset, type FieldSpec } from '@spaceforge/harness-agent'

/**
 * 1078 内置智能体：场景智能体（agent-scene 插件）。
 *
 * 五步骨架由 `@spaceforge/harness-agent` 的 `createVisualPreset` 提供（章节提取 → 设定补全 →
 * 主体生成 t2i → 细节设定图 edit → 设定归档）；本包只声明场景的字段词表、提示词与 16:9 比例。
 * 隔离红线：只产出编译期预设常量，不 import 宿主能力、不 import electron。
 */

const SCENE_FIELDS: readonly FieldSpec[] = [
  ['name', '场景名称，未知则输出空字符串'],
  ['type', '场景类型，如宫殿、街市、荒野、室内'],
  ['environment', '环境描述：地理、气候、建筑与陈设'],
  ['features', '关键特征：氛围、构图要点与标志性元素'],
  ['background', '背景故事：与剧情的关系及历史成因，120字以内'],
  ['worldview', '所属世界观要点，100字以内'],
  ['designNotes', '设计备注：配色、材质、光线与镜头建议'],
]

export const scenePreset = createVisualPreset({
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
