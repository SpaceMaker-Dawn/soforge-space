export type BootStepKey = 'shell' | 'secure' | 'auth' | 'sessions' | 'engine'
export type BootStepState = 'waiting' | 'active' | 'done' | 'failed'

export interface BootStep {
  key: BootStepKey
  state: BootStepState
}

export const BOOT_STAGES: readonly BootStepKey[] = ['shell', 'secure', 'auth', 'sessions', 'engine']

/** 进入上限与最短展示：任何单步降级都不拖垮整体启动 */
export const BOOT_ENTER_LIMIT_MS = 8000
export const BOOT_MIN_VISIBLE_MS = 900
export const BOOT_SETTLE_MS = 140
export const SHELL_STAGE_TIMEOUT_MS = 5000

export function buildBootSteps(): BootStep[] {
  return BOOT_STAGES.map((key) => ({ key, state: 'waiting' }))
}

export function stageProgress(key: BootStepKey): number {
  const index = BOOT_STAGES.indexOf(key)
  return Math.round(((index + 1) / BOOT_STAGES.length) * 100)
}

export type BootLanding = 'workspace' | 'signin'

export interface LandingInput {
  hasSession: boolean
  hasSessionStore: boolean
  restored: boolean
}

/** 有有效会话与会话库才进入工作台；恢复失败或未登录进入登录门 */
export function decideLanding(input: LandingInput): BootLanding {
  return input.hasSession && input.hasSessionStore && input.restored ? 'workspace' : 'signin'
}

export function remainingBootTime(deadline: number, now: number): number {
  return Math.max(0, deadline - now)
}
