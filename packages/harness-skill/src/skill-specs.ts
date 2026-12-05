import { IMAGE_TOOL_IDS, type ImageToolId } from '@soforge/harness-tool'

export type BuiltinSkillId = 't2i' | 'edit' | 'archive'

/**
 * 内置技能声明（2026-12-03 由协议包迁入 domain，1087 I-06；1092 I-03 迁入 `harness-skill`）。
 *
 * 它是**技能契约的唯一事实源**：技能→工具映射、参考图要求、产出上限、智能体可调用性
 * 都在这里定义一次，运行时参数校验、智能体执行器、界面与门禁都从这里派生。
 * 协议包不再承载该词表（评审 A-06：协议不做全局词表桶）。
 */
export interface BuiltinSkillSpec {
  skillId: 't2i' | 'edit' | 'archive'
  name: string
  description: string
  /** 绑定的能力工具（1090 I-05：值域收成 `ImageToolId`，第五环的「工具→模板」表据此建键）。 */
  toolId: ImageToolId
  acceptsReference: boolean
  /** 单次调用最多产出张数；archive 固定 3 */
  maxCount: number
  /** 智能体是否可调用（archive 只属于工作台直连链路） */
  agentCallable: boolean
}

export const BUILTIN_SKILL_SPECS: readonly BuiltinSkillSpec[] = [
  {
    skillId: 't2i',
    name: '文生图',
    description: '从提示词直接生成概念立绘',
    toolId: IMAGE_TOOL_IDS.t2i,
    acceptsReference: false,
    maxCount: 4,
    agentCallable: true,
  },
  {
    skillId: 'edit',
    name: '参考图编辑',
    description: '挂载参考图，按提示词重绘与改造',
    toolId: IMAGE_TOOL_IDS.edit,
    acceptsReference: true,
    maxCount: 4,
    agentCallable: true,
  },
  {
    skillId: 'archive',
    name: '角色档案',
    description: '依次生成主视觉、三视图与解构图',
    toolId: IMAGE_TOOL_IDS.archive,
    acceptsReference: false,
    maxCount: 3,
    agentCallable: false,
  },
]

export function builtinSkillSpecOf(skillId: string): BuiltinSkillSpec | undefined {
  return BUILTIN_SKILL_SPECS.find((spec) => spec.skillId === skillId)
}

/** 内置技能沿用固定 id，自定义技能使用 `custom-` 前缀的运行时 id（1092 I-03 自 domain `workspace.ts` 拆出） */
export function isBuiltinSkillId(id: string): id is BuiltinSkillId {
  return id === 't2i' || id === 'edit' || id === 'archive'
}

/**
 * 技能 → 能力工具映射（**全仓唯一映射定义**，1087 I-04）。
 *
 * 内置技能查声明表；`custom-*` 统一落到自定义工作流工具；未知技能返回 undefined
 * ——调用方在白名单存在时按失败处理（fail closed）。
 * 1090 I-05：返回类型由 `string` 收紧为 `ImageToolId`——第五环的 `TOOL_WORKFLOW_TEMPLATES`
 * 以工具 id 为键，调用方不再需要自己把字符串当工具身份校验一遍。
 */
export function skillToolId(skillId: string): ImageToolId | undefined {
  const spec = builtinSkillSpecOf(skillId)
  if (spec) return spec.toolId
  return skillId.startsWith('custom-') ? IMAGE_TOOL_IDS.custom : undefined
}

/**
 * 能力工具 → 内置技能（1090 I-06：`skillToolId` 同一张声明表的反向读法）。
 *
 * 极简档把出图工具写成运行入参（`AgentRunInput.toolId`，N-08），执行前要还原成技能身份
 * 才能进既有技能运行链。**不是第二份 `if` 链**：只读 `BUILTIN_SKILL_SPECS` 的 `toolId`。
 * 返回 undefined 的两种情况都由调用方 fail closed：`image.custom` 没有唯一技能
 * （`custom-*` 是一族），未登记的工具 id 更不是技能。`image.archive` 能反查到 `archive`，
 * 但它 `agentCallable: false`——智能体侧的可调用性检查会拒掉，不在此处另立口径。
 */
export function skillIdOfTool(toolId: string): BuiltinSkillSpec['skillId'] | undefined {
  return BUILTIN_SKILL_SPECS.find((spec) => spec.toolId === toolId)?.skillId
}
