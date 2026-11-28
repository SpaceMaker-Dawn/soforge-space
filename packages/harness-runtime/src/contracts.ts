import type { HarnessErrorCode, HarnessRunStatus } from '@spaceforge/harness-protocol'

/**
 * 当前代线上契约的类型唯一定义源在 harness-protocol（B7 单源接线）；
 * 本文件 re-export 供运行时与 MCP 传输使用，并保留运行时自有形状：
 * 协议版本串、审计条目与 HarnessToolError。
 * 冻结的发射面（10 类错误码）是 protocol 错误分类的子集。
 */
export type {
  ComfyEvent,
  ComfyImageRef,
  ComfyProbeResult,
  ComfyQueueResult,
  ComfyStopResult,
  HarnessErrorCode,
  HarnessImageResult,
  HarnessInvokeArguments,
  HarnessReferenceInput,
  HarnessRunError,
  HarnessRunSnapshot,
  HarnessRunStatus,
  HarnessSkillDescriptor,
  HarnessSkillKind,
  HarnessSkillParameter,
} from '@spaceforge/harness-protocol'

export const HARNESS_PROTOCOL_VERSIONS = [
  '2025-03-26',
  '2025-06-18',
  '2025-11-25',
  '2026-07-28',
] as const

export type HarnessProtocolVersion = (typeof HARNESS_PROTOCOL_VERSIONS)[number]

export interface HarnessAuditEntry {
  time: string
  client: string
  tool: string
  skillId?: string
  runId?: string
  confirmation?: 'allowed' | 'denied'
  status?: HarnessRunStatus
  errorCode?: HarnessErrorCode
}

export class HarnessToolError extends Error {
  readonly code: HarnessErrorCode

  constructor(code: HarnessErrorCode, message: string) {
    super(message)
    this.name = 'HarnessToolError'
    this.code = code
  }
}
