import type { WorkflowStage, WorkspaceGenerationStatus } from '@soforge/harness-domain'

/**
 * 同时进行的**生成执行**上限：第 3 个生成请求直接拒绝而不是排队（1048 定案）。
 * 1093 I-04：自主循环同一轮内的多个工具调用按序执行，不消耗本额度；
 * 本常量不被 loop 用作并行度，也不得为并行调用而绕过 runtime 的并发限制。
 */
export const MAX_CONCURRENT_RUNS = 2

export const MAX_OUTPUT_COUNT = 4

export type RunStartDecision = 'ok' | 'session-running' | 'limit'

export function checkRunStart(hasActiveSessionRun: boolean, runningCount: number): RunStartDecision {
  if (hasActiveSessionRun) return 'session-running'
  if (runningCount >= MAX_CONCURRENT_RUNS) return 'limit'
  return 'ok'
}

/**
 * 运行登记的存活判据：登记表只认「未结算、且生成消息仍在运行」的条目。
 * 已结算条目立即失效；生成消息已经落到终态（已取消/已完成/失败）的条目同样视为失效——
 * 例如存档读回把遗留的 running 归一为 cancelled，此时登记表若继续保留条目，
 * 输入区会永远停在「停止」，重新生成也被「生成中」挡回。
 * 消息尚未上屏（探活、上传参考图的准备阶段）按存活处理，保留停止入口。
 */
export function isRunLive(settled: boolean, messageStatus: WorkspaceGenerationStatus | null): boolean {
  if (settled) return false
  if (messageStatus === null) return true
  return messageStatus === 'running'
}

export function clampCount(value: number, fallback: number, max = MAX_OUTPUT_COUNT): number {
  const count = Number.isFinite(value) ? Math.round(value) : fallback
  return Math.min(max, Math.max(1, count))
}

export function clampNumber(value: string, fallback: number, min: number, max: number): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback
}

export const clampSteps = (value: number, fallback = 40) => Math.min(150, Math.max(1, Math.round(value || fallback)))

export const clampCfg = (value: number, fallback = 5) => Math.min(30, Math.max(0, value || fallback))

/** 解析用户填写的种子；非法或空值时随机派生，不修改输入展示 */
export function resolveSeed(input: string, random = Math.random): number {
  const parsed = Number.parseInt(input.replace(/\s+/g, ''), 10)
  const limit = Number.MAX_SAFE_INTEGER - 2
  if (Number.isFinite(parsed) && parsed >= 0) return Math.min(parsed, limit)
  return Math.floor(random() * 1_000_000_000_000_000)
}

/** 角色档案后两段由主种子派生，保证同一次提交可复现 */
export function deriveStageSeed(base: number, offset: number): number {
  return (base + offset) % 1_000_000_000_000_000
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds.toFixed(1)}s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${String(Math.round(seconds % 60)).padStart(2, '0')}s`
}

export function sanitizeFileName(text: string): string {
  return text.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-')
}

export interface GenerationProgressState {
  progress: number
  step: number
  steps: number
  stage?: WorkflowStage
  stageIndex?: number
}

export interface ProgressEventLike {
  overall: number
  value: number
  max: number
  stage?: WorkflowStage
}

/** 进度合并：只放大到 99.5 以内，阶段按 progressLabels 的声明顺序取序号 */
export function applyProgressEvent(
  current: GenerationProgressState,
  event: ProgressEventLike,
  progressLabels: Record<string, WorkflowStage>,
): GenerationProgressState {
  const next: GenerationProgressState = {
    ...current,
    progress: Math.min(99.5, Math.max(0, event.overall)),
  }
  if (event.max > 0) {
    next.step = event.value
    next.steps = event.max
  }
  if (event.stage) {
    next.stage = event.stage
    const stageIndex = Object.keys(progressLabels).findIndex(
      (key) => progressLabels[key] === event.stage,
    )
    if (stageIndex >= 0) next.stageIndex = stageIndex
  }
  return next
}
