import { IMAGE_TOOL_IDS, type ImageToolId } from '@spaceforge/harness-protocol'
import {
  prepareWorkflow,
  type CustomSkillRecord,
  type GenerationRequest,
  type PreparedWorkflow,
} from '@spaceforge/harness-domain'

/**
 * 能力工具目录（2026-12-02，AI 三件套的 tool 层）。
 *
 * 三个概念各管一段，避免把「能力」埋进任何一个技能的分支里：
 * - **工具**：能力执行单元。它拥有「这次能力怎么落地」的知识——把规范化请求编译成
 *   ComfyUI 工作流，并声明是否需要参考图、产出什么。工具不碰账号、不做确认、不写审计、
 *   不决定步骤顺序。
 * - **技能**：调用契约与治理。参数校验、默认值、逐次确认、并发限额、审计、运行快照都归技能。
 * - **智能体**：编排。计划固定步骤，按 `skillBindings` 声明每个技能承担的职责。
 *
 * 分层：智能体 → 技能（治理）→ 工具（能力）→ `comfy.*` 原语 → ComfyUI。
 *
 * 工具 id 定义在 `harness-protocol`（两端共用同一份词表），实现留在本包：
 * 运行时不 import 智能体，智能体只经计划里的 `skillId` 与描述符里的 `toolId` 引用工具。
 */
export interface ImageToolDefinition {
  id: ImageToolId
  /** 该工具对应的技能 id；自定义工具对应运行时生成的 `custom-*` id */
  skillId: string
  name: string
  description: string
  /** 是否需要参考图（决定运行快照的 upload 阶段与参数校验） */
  acceptsReference: boolean
  /**
   * 把请求编译成工作流。这是工具层真正拥有的知识：
   * 文生图、参考图编辑、三阶段档案、自定义工作流各自的模板选择都在这里收口。
   */
  prepare(request: GenerationRequest, customSkills: CustomSkillRecord[]): PreparedWorkflow
}

const prepare = (request: GenerationRequest, customSkills: CustomSkillRecord[]) =>
  prepareWorkflow(request, customSkills)

export const IMAGE_TOOLS: readonly ImageToolDefinition[] = [
  {
    id: IMAGE_TOOL_IDS.t2i,
    skillId: 't2i',
    name: '文生图工作流',
    description: '按提示词、比例与采样参数构建文生图工作流，单次产出 1–4 张图。',
    acceptsReference: false,
    prepare,
  },
  {
    id: IMAGE_TOOL_IDS.edit,
    skillId: 'edit',
    name: '参考图编辑工作流',
    description: '以 1–4 张参考图为基础构建编辑工作流，按提示词改造或局部重绘。',
    acceptsReference: true,
    prepare,
  },
  {
    id: IMAGE_TOOL_IDS.archive,
    skillId: 'archive',
    name: '角色档案工作流',
    description: '固定三阶段（主视觉 / 三视图 / 解构图）的工作流，比例固定 9:16。',
    acceptsReference: false,
    prepare,
  },
  {
    id: IMAGE_TOOL_IDS.custom,
    skillId: 'custom',
    name: '自定义工作流',
    description: '按账号自定义技能的参数模板构建工作流；参数封闭，不支持内置生成参数。',
    acceptsReference: true,
    prepare,
  },
]

const BY_ID = new Map(IMAGE_TOOLS.map((tool) => [tool.id, tool]))
const BY_SKILL = new Map(IMAGE_TOOLS.map((tool) => [tool.skillId, tool]))

export function imageTool(id: string): ImageToolDefinition | undefined {
  return BY_ID.get(id as ImageToolId)
}

/**
 * 技能 → 工具。内置技能一一对应；`custom-*` 统一落到自定义工作流工具。
 * 技能目录与执行器都经此解析，避免各层各自维护一份 skill→tool 映射。
 */
export function imageToolOfSkill(skillId: string): ImageToolDefinition | undefined {
  return BY_SKILL.get(skillId) ?? (skillId.startsWith('custom-') ? BY_SKILL.get('custom') : undefined)
}
