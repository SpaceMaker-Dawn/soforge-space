import type { ToolDefinition } from '@soforge/harness-tool'

/**
 * 1093 I-05：模型可见的规划态工具。
 *
 * 两个工具都不执行生成，只把「进入规划」「提交计划并退出规划态」表达给宿主；
 * 真正的落账在 `host/src/main/session-plan.ts`（事件 + 投影），本包只提供能力面词表。
 * `exit_plan_mode` 成功即结束当前自主循环，后续调用不再执行（见 `loop.ts`）。
 */

export const PLAN_ENTER_TOOL_ID = 'enter_plan'
export const PLAN_EXIT_TOOL_ID = 'exit_plan_mode'

/** 规划工具 id 闭集：宿主 `callTool` 与循环能力面共用同一份词表。 */
export const PLAN_TOOL_IDS = [PLAN_ENTER_TOOL_ID, PLAN_EXIT_TOOL_ID] as const

export type PlanToolId = (typeof PLAN_TOOL_IDS)[number]

export function isPlanToolId(value: string): value is PlanToolId {
  return (PLAN_TOOL_IDS as readonly string[]).includes(value)
}

export const ENTER_PLAN_TOOL: ToolDefinition = {
  id: PLAN_ENTER_TOOL_ID,
  name: '进入规划态',
  description:
    '进入规划态：在动手生成前先与用户梳理可评审的计划。仅当用户明确要求先做规划时调用；已经在规划中时不要重复调用。',
  inputSchema: {
    type: 'object',
    properties: {},
    additionalProperties: false,
  },
  policy: 'allow',
  available: true,
}

export interface ExitPlanModeInput {
  /** 完整计划正文（Markdown，首行必须是 `# 标题`） */
  plan: string
}

export const EXIT_PLAN_TOOL: ToolDefinition = {
  id: PLAN_EXIT_TOOL_ID,
  name: '提交计划并退出规划态',
  description:
    '提交一份完整计划（`# 标题` + Markdown 正文，可含 `- [ ]` 清单）并把会话切到待评审；仅在当前处于规划态、计划已可评审时调用。',
  inputSchema: {
    type: 'object',
    properties: {
      plan: {
        type: 'string',
        description: '完整计划正文；首行必须是 `# 标题`',
      },
    },
    required: ['plan'],
    additionalProperties: false,
  },
  policy: 'allow',
  available: true,
}

export const PLAN_TOOLS: readonly ToolDefinition[] = [ENTER_PLAN_TOOL, EXIT_PLAN_TOOL]

export interface ParsedPlanMarkdown {
  /** 去掉首尾空白后的完整正文（首行 `# 标题`） */
  body: string
  title: string
  /** 未完成/已完成清单项；顺序即正文顺序，key 为 `item-1`… */
  todos: { key: string; title: string; done: boolean }[]
}

const PLAN_TITLE_LINE = /^#\s+(\S.*)$/
const CHECKLIST_LINE = /^\s*[-*]\s+\[([ xX])\]\s+(.+?)\s*$/

/**
 * 解析计划 Markdown：默认首行必须是 `# 标题`，否则抛错（宿主据此回「缺少标题」）。
 * 「继续规划」允许标题暂缺的草稿，此时传 `{ requireTitle: false }`，`title` 返回空串。
 * 清单只认 `- [ ]` / `- [x]`（含 `*` 与大小写 X），顺序即正文顺序。
 */
export function parsePlanMarkdown(
  markdown: string,
  options: { requireTitle?: boolean } = {},
): ParsedPlanMarkdown {
  const requireTitle = options.requireTitle ?? true
  const body = markdown.trim()
  const firstLine = body.split(/\r?\n/, 1)[0] ?? ''
  const match = PLAN_TITLE_LINE.exec(firstLine)
  const title = match?.[1]?.trim() ?? ''
  if (requireTitle && !title) {
    throw new Error('计划缺少标题：正文首行必须是「# 标题」')
  }
  const todos: ParsedPlanMarkdown['todos'] = []
  for (const line of body.split(/\r?\n/)) {
    const item = CHECKLIST_LINE.exec(line)
    if (!item) continue
    todos.push({
      key: `item-${todos.length + 1}`,
      title: item[2]!.trim(),
      done: item[1]!.toLowerCase() === 'x',
    })
  }
  return { body, title, todos }
}
