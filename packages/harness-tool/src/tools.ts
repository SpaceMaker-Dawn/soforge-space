import { IMAGE_TOOL_IDS, type ImageToolId } from './tool-ids.ts'

/**
 * 能力工具目录（2026-12-02，AI 三件套的 tool 层；2026-12-03 正名，1087 I-05；
 * 1092 I-04 自 `harness-runtime` 迁入 `harness-tool`）。
 *
 * 三个概念各管一段，避免把「能力」埋进任何一个技能的分支里：
 * - **工具**：**能力标签 / 权限与观测单元**，同时是**工作流模板的绑定键**。它声明能力边界与绑定关系
 *   （id、名称、描述），并声明自己走哪张静态图——该绑定只在 `harness-workflow` 的 `TOOL_WORKFLOW_TEMPLATES`
 *   定义一次（1090 I-05 第五环；`image.custom` 显式为 `null` = 无静态模板，它的图由技能自身的
 *   `analysis` 节点表生成）。**工具声明用哪个工作流，但不持有编译器**：「请求 → ComfyUI 工作流」的
 *   唯一编译入口仍是 `harness-workflow` 的 `prepareWorkflow`（运行时分派按 `plan.toolId` 校验工具已登记，
 *   再直接调用该入口）。工具不碰账号、不做确认、不写审计、不决定步骤顺序。
 * - **技能**：调用契约与治理。参数校验、默认值、逐次确认、并发限额、审计、运行快照都归技能；
 *   参考图要求、产出上限、智能体可调用性与 skill→tool 映射在 `harness-skill` 的
 *   `BUILTIN_SKILL_SPECS` / `skillToolId` 中定义一次。
 * - **智能体**：编排。计划固定步骤，按 `skillBindings` 声明每个技能承担的职责。
 *
 * 分层：智能体 → 技能（治理）→ 工具（能力标签/权限单元）→ `comfy.*` 原语 → ComfyUI。
 *
 * 工具 id 定义在本包的 `tool-ids.ts`（运行时与智能体共用同一份内部词表）；实现留在 `harness-runtime`：
 * `imageToolOfSkill` 依赖技能层映射，属执行侧适配，不随目录迁入（§9 P-06）。
 */
export interface ImageToolDefinition {
  id: ImageToolId
  name: string
  description: string
}

export const IMAGE_TOOLS: readonly ImageToolDefinition[] = [
  {
    id: IMAGE_TOOL_IDS.t2i,
    name: '文生图工作流',
    description: '按提示词、比例与采样参数构建文生图工作流，单次产出 1–4 张图。',
  },
  {
    id: IMAGE_TOOL_IDS.edit,
    name: '参考图编辑工作流',
    description: '以 1–4 张参考图为基础构建编辑工作流，按提示词改造或局部重绘。',
  },
  {
    id: IMAGE_TOOL_IDS.archive,
    name: '角色档案工作流',
    description: '固定三阶段（主视觉 / 三视图 / 解构图）的工作流，比例固定 9:16。',
  },
  {
    id: IMAGE_TOOL_IDS.custom,
    name: '自定义工作流',
    description: '按账号自定义技能的参数模板构建工作流；参数封闭，不支持内置生成参数。',
  },
]

const BY_ID = new Map(IMAGE_TOOLS.map((tool) => [tool.id, tool]))

export function imageTool(id: string): ImageToolDefinition | undefined {
  return BY_ID.get(id as ImageToolId)
}
