import { createVisualPreset, type FieldSpec } from '@spaceforge/harness-agent'

/**
 * 1070 内置智能体：角色智能体（agent-character 插件）。
 *
 * 五步骨架由 `@spaceforge/harness-agent` 的 `createVisualPreset` 提供，与场景/怪物/武器/载具完全同构
 * （章节提取 → 设定补全 → 主体生成 t2i → 细节设定图 edit → 设定归档）；本包只声明角色的字段词表、
 * 提示词与 3:4 比例。角色立绘即主体主图，细节设定图按 detailPrompt 局部细化（服饰纹样、配饰、武器结构）。
 *
 * 收敛说明：原独立计划（创作补全/角色立绘/武器设定图，输出 `character`/`portraitPrompt`/`weaponPrompt`）
 * 已改为共用骨架与 `info`/`mainPrompt`/`detailPrompt`/`negativePrompt` 约定，与另四个智能体同一规范。
 * 隔离红线：只产出编译期预设常量，不 import 宿主能力、不 import electron。
 */

const CHARACTER_FIELDS: readonly FieldSpec[] = [
  ['name', '角色名称，未知则输出空字符串'],
  ['type', '角色身份或类型，如剑修、祭司、机械师、妖族公主'],
  ['appearance', '外貌与形象：体型、五官、发型与气质'],
  ['clothing', '服饰描述：款式、材质、配色与纹饰'],
  ['weapons', '武器或法宝描述；没有则输出空字符串'],
  ['abilities', '能力/特长：战斗方式、技艺或特殊能力'],
  ['background', '背景故事：来历及与剧情的关系，120字以内'],
  ['worldview', '所属世界观要点，100字以内'],
]

export const characterPreset = createVisualPreset({
  presetId: 'agent-character',
  name: '角色智能体',
  description: '从小说章节提取或从零创作角色设定，调用文生图生成角色主图，并按需生成细节设定图。',
  topic: '角色',
  ratio: '3:4',
  extractSystem: '你是资深的角色概念设计师与人物设定师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  createSystem: '你是资深的角色概念设计师与 AI 绘画提示词工程师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。',
  fields: CHARACTER_FIELDS,
  mainPromptHint: '角色完整形象、五官与发型、服饰与气质、持握武器、构图视角、风格与光线',
  detailPromptHint: '在角色主图上强化的局部细节：面部特写、服饰纹样、配饰或武器结构',
  promptFallback: '高质量角色概念立绘，完整人物形象，清晰五官与服饰细节，纯色背景，概念设计光影',
})
