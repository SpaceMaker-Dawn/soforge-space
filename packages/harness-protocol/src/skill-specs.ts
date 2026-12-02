import { IMAGE_TOOL_IDS } from './tool-ids.ts'

/**
 * 内置技能声明（2026-12-02）：名称、描述、绑定工具、参考图要求与数量上限。
 *
 * 放在协议包而不是运行时：它是**契约数据**，运行时用来校验与分派，界面用来展示，
 * `scripts/check-ai-constraints.mjs` 用来比对 SKILL.md —— 三处共用一份，避免第二份事实源。
 * 参数校验与默认值仍由运行时的 prepare 负责。
 */
export interface BuiltinSkillSpec {
  skillId: 't2i' | 'edit' | 'archive'
  name: string
  description: string
  toolId: string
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
