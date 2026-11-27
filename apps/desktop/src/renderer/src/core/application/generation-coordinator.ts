import type { ComfyImageRef } from '@desktop/shared/ipc'
import type {
  WorkflowStage,
  WorkspaceFileSource,
  WorkspaceImageLabel,
  WorkspaceModeId,
} from '@desktop/shared/workspace'
import {
  applyProgressEvent,
  checkRunStart,
  type GenerationProgressState,
} from '../domain/generation'
import { toDesktopError, type DesktopError } from '../errors'
import { createCancelSource, type CancelSource } from '../ports/cancellation'
import type { Clock } from '../ports/clock'
import type { ComfyGateway, ComfyRunHandlers, ComfyWorkflow } from '../ports/comfy-gateway'
import type { IdGenerator } from '../ports/id-generator'
import { createStateSubject } from './state'

export type GenerationRunStatus = 'running' | 'done' | 'error' | 'cancelled'

export interface GenerationPlan {
  build(referenceName?: string, runId?: string): ComfyWorkflow
  outputNodes: string[]
  progressNodes: Record<string, [number, number]>
  progressLabels: Record<string, WorkflowStage>
  labels: WorkspaceImageLabel[]
  ratios: string[]
  acceptsReference: boolean
  initialStage?: WorkflowStage
}

export interface GenerationStartInput {
  endpoint: string
  sessionId: string
  workspaceId: string
  mode: WorkspaceModeId
  prompt: string
  plan: GenerationPlan
  reference?: WorkspaceFileSource
}

export type GenerationStartResult =
  | { ok: true; runId: string }
  | { ok: false; reason: 'session-running' | 'limit' }

export interface GenerationImage {
  index: number
  image: ComfyImageRef
}

export interface GenerationRunSnapshot {
  runId: string
  sessionId: string
  workspaceId: string
  mode: WorkspaceModeId
  prompt: string
  promptId: string | null
  status: GenerationRunStatus
  progress: GenerationProgressState
  labels: WorkspaceImageLabel[]
  ratios: string[]
  images: GenerationImage[]
  startedAt: number
  durationMs?: number
  error?: DesktopError
}

export interface GenerationCoordinatorState {
  runs: GenerationRunSnapshot[]
}

interface GenerationCoordinatorDeps {
  gateway: ComfyGateway
  clock: Clock
  ids: IdGenerator
}

interface RunRecord {
  input: GenerationStartInput
  runId: string
  source: CancelSource
  snapshot: GenerationRunSnapshot
  startedMark: number
  settled: boolean
}

/** 生成协调器：沿用 1048 的并发上限与拒绝语义，负责排队、进度、停止与错误收敛 */
export class GenerationCoordinator {
  private readonly runs = new Map<string, RunRecord>()
  private readonly subject

  constructor(private readonly deps: GenerationCoordinatorDeps) {
    this.subject = createStateSubject<GenerationCoordinatorState>(() => this.snapshot())
  }

  getState(): GenerationCoordinatorState {
    return this.subject.getState()
  }

  subscribe(listener: (state: GenerationCoordinatorState) => void): () => void {
    return this.subject.subscribe(listener)
  }

  private snapshot(): GenerationCoordinatorState {
    return {
      runs: [...this.runs.values()].map((record) => ({
        ...record.snapshot,
        progress: { ...record.snapshot.progress },
        labels: [...record.snapshot.labels],
        ratios: [...record.snapshot.ratios],
        images: record.snapshot.images.map((item) => ({ ...item })),
        error: record.snapshot.error,
      })),
    }
  }

  getRun(sessionId: string): GenerationRunSnapshot | null {
    return this.snapshot().runs.find((run) => run.sessionId === sessionId) ?? null
  }

  activeCount(): number {
    return [...this.runs.values()].filter((record) => record.snapshot.status === 'running').length
  }

  start(input: GenerationStartInput): GenerationStartResult {
    const current = this.runs.get(input.sessionId)
    const decision = checkRunStart(
      current?.snapshot.status === 'running',
      this.activeCount(),
    )
    if (decision !== 'ok') return { ok: false, reason: decision }

    const runId = this.deps.ids.next()
    const startedAt = this.deps.clock.now()
    const snapshot: GenerationRunSnapshot = {
      runId,
      sessionId: input.sessionId,
      workspaceId: input.workspaceId,
      mode: input.mode,
      prompt: input.prompt,
      promptId: null,
      status: 'running',
      progress: {
        progress: 0,
        step: 0,
        steps: 0,
        stage: input.plan.initialStage,
        stageIndex: input.plan.initialStage ? 0 : undefined,
      },
      labels: [...input.plan.labels],
      ratios: [...input.plan.ratios],
      images: [],
      startedAt,
    }
    const record: RunRecord = {
      input,
      runId,
      source: createCancelSource(),
      snapshot,
      startedMark: this.deps.clock.mark(),
      settled: false,
    }
    this.runs.set(input.sessionId, record)
    this.subject.publish()
    void this.execute(record)
    return { ok: true, runId }
  }

  stop(sessionId: string): boolean {
    const record = this.runs.get(sessionId)
    if (!record || record.snapshot.status !== 'running') return false
    record.source.cancel()
    this.settleCancelled(record)
    if (record.snapshot.promptId) {
      void this.deps.gateway
        .stop(record.input.endpoint, record.snapshot.promptId)
        .catch(() => undefined)
    }
    return true
  }

  stopAll(): void {
    for (const record of [...this.runs.values()]) {
      if (record.snapshot.status === 'running') this.stop(record.input.sessionId)
    }
  }

  clear(sessionId: string): void {
    const record = this.runs.get(sessionId)
    if (!record || record.snapshot.status === 'running') return
    this.runs.delete(sessionId)
    this.subject.publish()
  }

  reset(): void {
    this.stopAll()
    this.runs.clear()
    this.subject.publish()
  }

  private settleCancelled(record: RunRecord): void {
    if (record.settled) return
    record.settled = true
    record.snapshot.status = 'cancelled'
    record.snapshot.progress = { ...record.snapshot.progress, progress: 0, stage: undefined, stageIndex: undefined }
    this.subject.publish()
  }

  private handlersFor(record: RunRecord): ComfyRunHandlers {
    const live = () => !record.settled && !record.source.token.aborted
    return {
      onQueued: (promptId) => {
        if (!live()) return
        record.snapshot.promptId = promptId
        this.subject.publish()
      },
      onProgress: (event) => {
        if (!live()) return
        record.snapshot.progress = applyProgressEvent(
          record.snapshot.progress,
          event,
          record.input.plan.progressLabels,
        )
        this.subject.publish()
      },
      onImage: (image, index) => {
        if (!live() || !Number.isInteger(index) || index < 0) return
        record.snapshot.images = [
          ...record.snapshot.images.filter((item) => item.index !== index),
          { index, image },
        ].sort((left, right) => left.index - right.index)
        this.subject.publish()
      },
    }
  }

  private async execute(record: RunRecord): Promise<void> {
    const { input } = record
    try {
      let referenceName: string | undefined
      if (input.plan.acceptsReference && input.reference) {
        if (!record.source.token.aborted) {
          record.snapshot.progress = {
            ...record.snapshot.progress,
            stage: 'upload',
            stageIndex: undefined,
          }
          this.subject.publish()
        }
        referenceName = (await this.deps.gateway.upload(input.endpoint, input.reference)).filename
      }
      if (record.settled || record.source.token.aborted) return
      if (input.plan.initialStage) {
        record.snapshot.progress = {
          ...record.snapshot.progress,
          stage: input.plan.initialStage,
          stageIndex: record.snapshot.progress.stageIndex ?? 0,
        }
        this.subject.publish()
      }
      const workflow = input.plan.build(referenceName, record.runId)
      const result = await this.deps.gateway.run(
        input.endpoint,
        {
          workflow,
          outputNodes: input.plan.outputNodes,
          progressNodes: input.plan.progressNodes,
          progressLabels: input.plan.progressLabels,
          signal: record.source.token,
        },
        this.handlersFor(record),
      )
      if (record.settled || record.source.token.aborted) return
      record.settled = true
      record.snapshot.status = 'done'
      record.snapshot.promptId = result.promptId
      record.snapshot.images = result.images.map((image, index) => ({ index, image }))
      record.snapshot.progress = { ...record.snapshot.progress, progress: 100, stage: undefined, stageIndex: undefined }
      record.snapshot.durationMs = Math.max(0, this.deps.clock.mark() - record.startedMark)
      this.subject.publish()
    } catch (error) {
      if (record.settled) return
      if (record.source.token.aborted) {
        this.settleCancelled(record)
        return
      }
      record.settled = true
      record.snapshot.status = 'error'
      record.snapshot.progress = { ...record.snapshot.progress, progress: 0, stage: undefined, stageIndex: undefined }
      record.snapshot.error = toDesktopError(error)
      record.snapshot.durationMs = Math.max(0, this.deps.clock.mark() - record.startedMark)
      this.subject.publish()
    }
  }
}
