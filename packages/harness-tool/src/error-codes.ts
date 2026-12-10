/**
 * 1093 I-02：工具调用失败的错误码分类（对齐 DSH `packages/core/tools/src/error-codes.ts`）。
 *
 * 一次工具调用失败必须能分清五种来源，界面才能给出不同文案（FE-14）：
 * - 审批被拒 / 取消 / 无应答者（approval-*）；
 * - 调用方主动中止（ABORTED）；
 * - 工具未登记（UNKNOWN）；
 * - 入参不合法（ARGS_INVALID）；
 * - 运行环境不可用，如引擎离线（ENVIRONMENT_UNAVAILABLE）。
 *
 * 技能侧两枚错误码同表登记：`invoke` 前的技能查找与技能正文体积校验同属调用失败面。
 * 词表只增不改义；宿主与渲染层按字符串匹配，不在协议层收窄。
 */
export const TOOL_ERROR_CODES = {
  approvalRejected: 'TOOL_APPROVAL_REJECTED',
  approvalCancelled: 'TOOL_APPROVAL_CANCELLED',
  approvalUnavailable: 'TOOL_APPROVAL_UNAVAILABLE',
  aborted: 'TOOL_ABORTED',
  unknown: 'TOOL_UNKNOWN',
  argsInvalid: 'TOOL_ARGS_INVALID',
  environmentUnavailable: 'TOOL_ENVIRONMENT_UNAVAILABLE',
  skillNotFound: 'SKILL_NOT_FOUND',
  skillBodyTooLarge: 'SKILL_BODY_TOO_LARGE',
} as const

export type ToolErrorCode = (typeof TOOL_ERROR_CODES)[keyof typeof TOOL_ERROR_CODES]

export function isToolErrorCode(value: unknown): value is ToolErrorCode {
  return typeof value === 'string' && (Object.values(TOOL_ERROR_CODES) as string[]).includes(value)
}
