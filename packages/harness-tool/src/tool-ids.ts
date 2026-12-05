/**
 * 2026-12-03（1087 I-06）：能力工具标识（AI 三件套的 tool 层）。
 *
 * 归属从 `harness-protocol` 迁到 `harness-domain`，1092 I-04 再迁入 `harness-tool`：这是运行时与智能体共用的**内部词表**，
 * 不是客户端↔宿主线上契约。协议包只保留 IPC/DTO 类型，避免继续充当「全局词表桶」（评审 A-06）。
 *
 * 工具是**能力标签 / 权限与观测单元**：声明能力边界与绑定关系，不编译工作流；
 * 技能负责参数契约与治理（确认、限额、审计）；智能体负责编排。
 * 工具 id 不出现在 MCP 四工具与桌面 IPC 的线上形状里；
 * 技能经 `toolId` 绑定工具，智能体经 `skillBindings` 声明每个技能用于哪种职责。
 */
export const IMAGE_TOOL_IDS = {
  /** 文生图工作流：提示词 → 采样 → 出图 */
  t2i: 'image.t2i',
  /** 参考图编辑工作流：提示词 + 1–4 张参考图 → 出图 */
  edit: 'image.edit',
  /** 三阶段角色档案工作流：主视觉 → 三视图 → 解构图 */
  archive: 'image.archive',
  /** 自定义工作流：参数由 custom_skills 的 analysis 决定 */
  custom: 'image.custom',
} as const

export type ImageToolId = (typeof IMAGE_TOOL_IDS)[keyof typeof IMAGE_TOOL_IDS]
