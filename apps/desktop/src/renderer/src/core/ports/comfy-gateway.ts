import type { ComfyImageRef, ComfyProbeResult } from '@desktop/shared/ipc'
import type { WorkflowStage, WorkspaceFileSource } from '@desktop/shared/workspace'
import type { ProgressEventLike } from '../domain/generation'
import type { CancelToken } from './cancellation'

export interface ComfyWorkflowNode {
  class_type: string
  inputs: Record<string, unknown>
}

export type ComfyWorkflow = Record<string, ComfyWorkflowNode>

export interface ComfyRunInput {
  workflow: ComfyWorkflow
  outputNodes: string[]
  progressNodes: Record<string, [number, number]>
  progressLabels: Record<string, WorkflowStage>
  signal: CancelToken
}

export interface ComfyRunHandlers {
  onQueued?(promptId: string): void
  onProgress?(event: ProgressEventLike): void
  onImage?(image: ComfyImageRef, index: number): void
}

export interface ComfyRunResult {
  promptId: string
  images: ComfyImageRef[]
}

/** 探活、上传、排队与事件都由运行时适配器承接，核心协调器只编排生命周期 */
export interface ComfyGateway {
  probe(endpoint: string, timeoutMs?: number): Promise<ComfyProbeResult>
  upload(endpoint: string, file: WorkspaceFileSource): Promise<ComfyImageRef>
  run(endpoint: string, input: ComfyRunInput, handlers?: ComfyRunHandlers): Promise<ComfyRunResult>
  stop(endpoint: string, promptId: string): Promise<void>
  viewUrl(image: ComfyImageRef): string
}
