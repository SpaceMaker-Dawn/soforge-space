import type { AgentPreset } from '@spaceforge/harness-agent'

/**
 * 1070 内置智能体：IP 角色创作（agent-ip-character 插件）。
 *
 * 计划固定五步（声明式，控制流不由模型决定）：
 * 1. 章节提取——从小说章节提取形象/服饰/种族/基础信息/武器/背景故事/世界观；
 * 2. 创作补全——基于提取结果或从零创作指令，产出完整角色档案与图片提示词；
 * 3. 角色立绘——文生图（t2i）；
 * 4. 武器设定图——参考图编辑（edit），无武器描述时自动跳过；
 * 5. 归档——运行与步骤快照落库。
 */

const EXTRACT_SYSTEM = '你是资深的 IP 角色设定师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。'

const EXTRACT_INSTRUCTION = `请从下面的小说章节中提取角色设定，严格输出 JSON 对象，字段约定：
{
  "name": "角色姓名，未知则输出空字符串",
  "appearance": "外貌与形象描述，50字以内",
  "clothing": "服饰描述，50字以内",
  "race": "种族或物种，未知则给出最合理推断",
  "basicInfo": "基础信息：年龄、身份、性格要点",
  "weapons": "武器或法宝描述；没有则输出空字符串",
  "backstory": "背景故事摘要，120字以内",
  "worldview": "世界观要点，100字以内"
}
除该 JSON 外不要输出任何其他文本。

小说章节：
{{input.chapterText}}`

const CREATE_SYSTEM = '你是资深的 IP 角色设定师与插画提示词工程师。严格输出一个 JSON 对象，不要输出解释、前言或 Markdown 代码块。'

const CREATE_INSTRUCTION = `请完成 IP 角色创作补全，严格输出 JSON 对象，字段约定：
{
  "character": {
    "name": "角色姓名",
    "appearance": "外貌与形象描述",
    "clothing": "服饰描述",
    "race": "种族或物种",
    "basicInfo": "年龄、身份、性格要点",
    "weapons": "武器或法宝描述；确无武器则输出空字符串",
    "backstory": "背景故事摘要，120字以内",
    "worldview": "世界观要点，100字以内"
  },
  "portraitPrompt": "角色立绘的文生图提示词：外貌、服饰、气质、武器与构图，具体可视化，60词以内",
  "weaponPrompt": "在立绘基础上绘制武器设定图的编辑提示词；仅当角色确有武器时给出，否则输出空字符串"
}
要求：已有提取信息中的内容原样沿用；缺失项依据世界观与创作指令自行创作补全。除该 JSON 外不要输出任何其他文本。

用户选择的预设提示词（必须原样放入提示词字段，不得改写或删减；为空则忽略）：
{{input.promptPresetText}}

已有提取信息（可能为空）：
{{steps.extract.parsed}}

创作指令：
{{input.instruction}}`

export const ipCharacterPreset: AgentPreset = {
  descriptor: {
    presetId: 'agent-ip-character',
    name: 'IP 角色创作',
    version: '1.0.0',
    capabilities: ['skills.invoke', 'llm.complete'],
    available: true,
    description: '从小说章节提取角色设定，或从零创作补全；并调用文生图与参考图编辑技能生成角色立绘与武器设定图。',
    skillScope: ['t2i', 'edit'],
    toolWhitelist: [],
    inputModes: ['extract', 'create'],
    plan: [
      { key: 'extract', kind: 'llm', title: '章节提取', optional: true },
      { key: 'create', kind: 'llm', title: '创作补全' },
      { key: 'portrait', kind: 'skill', title: '角色立绘' },
      { key: 'weapon', kind: 'skill', title: '武器设定图', optional: true },
      { key: 'archive', kind: 'persist', title: '角色档案归档' },
    ],
  },
  steps: [
    {
      kind: 'llm',
      key: 'extract',
      title: '章节提取',
      system: EXTRACT_SYSTEM,
      instruction: EXTRACT_INSTRUCTION,
      expect: 'json',
      when: 'input.chapterText',
    },
    {
      kind: 'llm',
      key: 'create',
      title: '创作补全',
      system: CREATE_SYSTEM,
      instruction: CREATE_INSTRUCTION,
      expect: 'json',
    },
    {
      kind: 'skill',
      key: 'portrait',
      title: '角色立绘',
      skillId: 't2i',
      promptFrom: 'steps.create.portraitPrompt',
      promptFallback: 'IP 角色概念立绘，高质量角色插画，清晰面部与服装细节',
      ratio: '3:4',
    },
    {
      kind: 'skill',
      key: 'weapon',
      title: '武器设定图',
      skillId: 'edit',
      promptFrom: 'steps.create.weaponPrompt',
      referenceFrom: 'steps.portrait.images[0]',
      when: 'steps.create.weaponPrompt',
      optional: true,
      ratio: '3:4',
    },
    { kind: 'persist', key: 'archive', title: '角色档案归档' },
  ],
}
