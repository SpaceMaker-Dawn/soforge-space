import { createVisualPreset, type FieldSpec } from '@spaceforge/harness-agent'

/**
 * 1078 内置智能体：载具智能体（agent-vehicle 插件）。
 *
 * 五步骨架由 `@spaceforge/harness-agent` 的 `createVisualPreset` 提供（章节提取 → 设定补全 →
 * 主体生成 t2i → 细节设定图 edit → 设定归档）；本包只声明载具的字段词表、提示词与 16:9 比例。
 * 隔离红线：只产出编译期预设常量，不 import 宿主能力、不 import electron。
 */

const VEHICLE_FIELDS: readonly FieldSpec[] = [
  ['name', '载具名称，未知则输出空字符串'],
  ['type', '载具类型，如飞空艇、机甲、战车、飞船'],
  ['appearance', '外观形态：体量、轮廓、结构与涂装'],
  ['features', '结构特征：动力舱、驾驶舱、武器挂载与辨识点'],
  ['abilities', '能力/性能：动力、速度、机动性、承载力或武装'],
  ['background', '背景故事：制造来历及与剧情的关系，120字以内'],
  ['designNotes', '设计备注：材质、配色、特效与展示角度'],
]

export const vehiclePreset = createVisualPreset({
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
