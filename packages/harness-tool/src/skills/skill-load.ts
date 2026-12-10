import type { ToolDefinition } from '../tool-registry.ts'

/**
 * 1093 I-03：模型可见的技能装载工具。
 *
 * 它只把磁盘技能包的正文交给模型，不执行脚本、不编译工作流；真正的装载校验
 * （根/包启停、可执行包信任、正文大小）在 `harness-skill` 的 provider 与 runtime 管道里。
 * 该工具不进入 MCP 四工具投影，也不改变 `skills.list` 的 11 字段基线。
 */
export const SKILL_LOAD_TOOL_ID = 'skill_load'

export interface SkillLoadInput {
  name: string
}

export const SKILL_LOAD_TOOL: ToolDefinition = {
  id: SKILL_LOAD_TOOL_ID,
  name: '加载技能',
  description: '按名称加载一个技能包的 SKILL.md 正文，用于在当前任务中遵循该技能的工作方式。',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: '技能 id（如 t2i 或自定义目录包 id）' },
    },
    required: ['name'],
    additionalProperties: false,
  },
  policy: 'allow',
  available: true,
}

export function isSkillLoadInput(value: unknown): value is SkillLoadInput {
  return Boolean(
    value
    && typeof value === 'object'
    && typeof (value as { name?: unknown }).name === 'string'
    && (value as { name: string }).name.trim().length > 0,
  )
}
