import {
  BOOT_ENTER_LIMIT_MS,
  BOOT_MIN_VISIBLE_MS,
  BOOT_SETTLE_MS,
  SHELL_STAGE_TIMEOUT_MS,
  buildBootSteps,
  decideLanding,
  remainingBootTime,
  stageProgress,
  type BootLanding,
  type BootStep,
  type BootStepKey,
  type LandingInput,
} from '../domain/boot'
import { DesktopError, toDesktopError } from '../errors'
import type { Clock } from '../ports/clock'
import { createStateSubject } from './state'

export interface BootPlanState {
  steps: BootStep[]
  activeKey: BootStepKey | null
  progress: number
  failed: boolean
  error: DesktopError | null
  landing: BootLanding | null
}

export type BootStageMap = Partial<Record<BootStepKey, () => Promise<void>>>

export interface BootRunOptions {
  /** 阶段结束后按账号、会话库与恢复结果判定进入工作台还是登录门 */
  resolveLanding: () => LandingInput
  shellTimeoutMessage?: string
}

export interface BootRunResult {
  landing: BootLanding | null
  error: DesktopError | null
}

/** 启动计划：外壳超时致命，其余阶段按全局截止时间降级，最短展示与沉降固定 */
export class BootPlan {
  private steps: BootStep[] = buildBootSteps()
  private activeKey: BootStepKey | null = null
  private progress = 0
  private failed = false
  private error: DesktopError | null = null
  private landing: BootLanding | null = null
  private runToken = 0
  private readonly subject

  constructor(private readonly clock: Clock) {
    this.subject = createStateSubject<BootPlanState>(() => this.snapshot())
  }

  getState(): BootPlanState {
    return this.subject.getState()
  }

  subscribe(listener: (state: BootPlanState) => void): () => void {
    return this.subject.subscribe(listener)
  }

  private snapshot(): BootPlanState {
    return {
      steps: this.steps.map((step) => ({ ...step })),
      activeKey: this.activeKey,
      progress: this.progress,
      failed: this.failed,
      error: this.error,
      landing: this.landing,
    }
  }

  private setStep(key: BootStepKey, state: BootStep['state']): void {
    this.steps = this.steps.map((step) => (step.key === key ? { ...step, state } : step))
  }

  private finishStage(key: BootStepKey): void {
    this.setStep(key, 'done')
    this.progress = Math.max(this.progress, stageProgress(key))
    this.activeKey = null
    this.subject.publish()
  }

  async run(stages: BootStageMap, options: BootRunOptions): Promise<BootRunResult> {
    const token = ++this.runToken
    this.steps = buildBootSteps()
    this.activeKey = null
    this.progress = 0
    this.failed = false
    this.error = null
    this.landing = null
    this.subject.publish()

    const startedMark = this.clock.mark()
    const deadline = this.clock.now() + BOOT_ENTER_LIMIT_MS

    this.activeKey = 'shell'
    this.setStep('shell', 'active')
    this.subject.publish()
    try {
      await this.raceWithTimeout(stages.shell, SHELL_STAGE_TIMEOUT_MS, options.shellTimeoutMessage)
      if (token !== this.runToken) return { landing: null, error: null }
      this.finishStage('shell')
    } catch (error) {
      if (token !== this.runToken) return { landing: null, error: null }
      this.steps = this.steps.map((step) =>
        step.key === 'shell' ? { ...step, state: 'failed' as const } : { ...step, state: 'waiting' as const },
      )
      this.activeKey = null
      this.failed = true
      this.error = toDesktopError(error)
      this.subject.publish()
      await this.waitMinVisible(startedMark)
      return { landing: null, error: this.error }
    }

    for (const key of ['secure', 'auth', 'sessions', 'engine'] as const) {
      if (token !== this.runToken) return { landing: null, error: null }
      this.activeKey = key
      this.setStep(key, 'active')
      this.subject.publish()
      const work = stages[key]
      if (work) {
        await Promise.race([
          work().catch(() => undefined),
          this.clock.sleep(remainingBootTime(deadline, this.clock.now())).then(() => undefined),
        ])
      }
      if (token !== this.runToken) return { landing: null, error: null }
      this.finishStage(key)
    }

    this.progress = 100
    this.subject.publish()
    await this.waitMinVisible(startedMark)
    if (token !== this.runToken) return { landing: null, error: null }
    await this.clock.sleep(BOOT_SETTLE_MS)
    if (token !== this.runToken) return { landing: null, error: null }

    this.landing = decideLanding(options.resolveLanding())
    this.subject.publish()
    return { landing: this.landing, error: null }
  }

  private async raceWithTimeout(
    work: (() => Promise<void>) | undefined,
    timeoutMs: number,
    timeoutMessage?: string,
  ): Promise<void> {
    if (!work) return
    await Promise.race([
      work(),
      this.clock.sleep(timeoutMs).then(() => {
        throw new DesktopError('bridge-failed', timeoutMessage || '启动超时')
      }),
    ])
  }

  private async waitMinVisible(startedMark: number): Promise<void> {
    const elapsed = this.clock.mark() - startedMark
    await this.clock.sleep(Math.max(0, BOOT_MIN_VISIBLE_MS - elapsed))
  }
}
