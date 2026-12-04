import { IMAGE_TOOL_IDS } from '@soforge/harness-domain'
import { composeTieredPreset, createMinimalPlan, planSummaries, type AgentPlanStep, type AgentPreset } from './preset.ts'

/**
 * 预设骨架：五步视觉创作契约（1078 定式，2026-12-02 起由本包统一提供）。
 *
 * 场景 / 怪物 / 武器 / 载具 / 角色五个内置智能体共用同一控制流，内容差异只在：
 * 1. 章节提取——有章节文本时提取对象设定，输出平铺 JSON 字段；
 * 2. 设定补全——基于提取结果或创作指令补全结构化信息（info）与提示词；
 * 3. 主体生成——固定调用 t2i；执行器在步骤边界强制校验技能 ∈ descriptor.skillScope；
 * 4. 细节设定图——参考主图做 edit 局部细化（参考图 steps.generate.images[0]），
 *    无细节提示词时跳过，失败按可选步骤处理；
 * 5. 设定归档——运行与步骤快照落库（执行器内置语义）。
 *
 * 放在预设契约包而非各内容包：五步顺序、技能绑定与 JSON 约定是智能体域的契约，
 * 内容包只声明自己的字段词表、提示词与比例。骨架不 import 宿主能力、不 import electron。
 */

/** 静态技能作用域由步骤派生（generate 固定 t2i，detail 固定 edit）；执行器在步骤边界强制校验。 */
const VISUAL_TOOL_WHITELIST = [IMAGE_TOOL_IDS.t2i, IMAGE_TOOL_IDS.edit] as const

const JSON_ONLY = '除该 JSON 外不要输出任何其他文本。'

/** JSON 字段：key → 中文说明；数组顺序即 extract/create 输出与界面展示顺序（1078 D-09）。 */
export type FieldSpec = readonly [key: string, description: string]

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

export interface VisualPresetSpec {
  presetId: string
  name: string
  description: string
  /** 对象主题（场景/怪物/武器/载具/角色），用于提示词中文措辞 */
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
  /** 出图前是否插入人工确认门（默认 true：设定补全后暂停，用户确认再生成） */
  confirmBeforeGenerate?: boolean
}

/** 单步可靠性默认值：LLM 可重试一次、上限 3 分钟；技能给足出图时间，生成类失败重试一次。 */
const LLM_RETRIES = 1
const LLM_TIMEOUT_MS = 3 * 60 * 1000
const SKILL_TIMEOUT_MS = 20 * 60 * 1000

/** 五步计划：仅提示词、字段词表与比例由 spec 注入；可选在出图前插入人工确认门。 */
export function createVisualPreset(spec: VisualPresetSpec): AgentPreset {
  const gate = spec.confirmBeforeGenerate !== false
  const steps: readonly AgentPlanStep[] = [
    {
      kind: 'llm',
      key: 'extract',
      title: '章节提取',
      system: spec.extractSystem,
      instruction: extractInstruction(spec.topic, spec.fields),
      expect: 'json',
      when: 'input.chapterText',
      retries: LLM_RETRIES,
      timeoutMs: LLM_TIMEOUT_MS,
    },
    {
      kind: 'llm',
      key: 'create',
      title: '设定补全',
      system: spec.createSystem,
      instruction: createInstruction(spec.topic, spec.fields, spec.mainPromptHint, spec.detailPromptHint),
      expect: 'json',
      retries: LLM_RETRIES,
      timeoutMs: LLM_TIMEOUT_MS,
    },
    ...(gate
      ? [
          {
            kind: 'gate',
            key: 'confirm',
            title: '设定确认',
            confirmText: `确认${spec.topic}设定与提示词后再生成主图；不确认可终止运行。`,
          } satisfies AgentPlanStep,
        ]
      : []),
    {
      kind: 'skill',
      key: 'generate',
      title: '主体生成',
      skillId: 't2i',
      responsibility: 'main-visual',
      promptFrom: 'steps.create.mainPrompt',
      negativeFrom: 'steps.create.negativePrompt',
      promptFallback: spec.promptFallback,
      ratio: spec.ratio,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    {
      kind: 'skill',
      key: 'detail',
      title: '细节设定图',
      skillId: 'edit',
      responsibility: 'detail',
      promptFrom: 'steps.create.detailPrompt',
      referenceFrom: 'steps.generate.images[0]',
      when: 'steps.create.detailPrompt',
      optional: true,
      ratio: spec.ratio,
      retries: 1,
      backoffMs: 2000,
      timeoutMs: SKILL_TIMEOUT_MS,
    },
    { kind: 'persist', key: 'archive', title: '设定归档' },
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
      toolWhitelist: [...VISUAL_TOOL_WHITELIST],
      inputModes: ['extract', 'create', 'analyze', 'minimal'], // 1090 I-06（Q-12=A + N-08）：极简档同样经智能体，形态白名单只增 'minimal'
      // 计划摘要由步骤派生（含 optional 与技能职责），不再手写第二份，避免与执行语义漂移。
      plan: planSummaries(steps),
    },
    longPlan: steps,
    minimalPlan: createMinimalPlan({ title: '极简出图', ratio: spec.ratio, promptFallback: spec.promptFallback }),
  })
}
