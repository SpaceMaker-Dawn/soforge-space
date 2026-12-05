import { skillToolId } from '@soforge/harness-skill'
import { imageTool, type ImageToolDefinition } from '@soforge/harness-tool'

/**
 * 执行侧工具适配（1092 I-04：`IMAGE_TOOLS` / `imageTool` 已迁入 `harness-tool`）。
 *
 * 技能 → 工具（委托 `harness-skill` 的唯一映射，本文件不维护第二份）。
 * 内置技能一一对应；`custom-*` 统一落到自定义工作流工具；未知技能返回 undefined。
 *
 * 本函数留 `harness-runtime` 而非 `harness-tool`：它依赖 `skillToolId`（技能层），
 * 迁入会造出 `tool → skill` 禁止边（1092 §9 P-06），故工具包保持零业务依赖。
 */
export function imageToolOfSkill(skillId: string): ImageToolDefinition | undefined {
  const toolId = skillToolId(skillId)
  return toolId ? imageTool(toolId) : undefined
}
