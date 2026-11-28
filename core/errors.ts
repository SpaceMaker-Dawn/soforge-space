export type DesktopErrorCode =
  | 'bridge-unavailable'
  | 'bridge-failed'
  | 'storage-unavailable'
  | 'session-expired'
  | 'session-owner-mismatch'
  | 'generation-running'
  | 'generation-limit'
  | 'generation-cancelled'
  | 'comfy-offline'
  | 'skill-missing'
  | 'plugin-invalid'
  | 'plugin-failed'
  | 'unknown'

export class DesktopError extends Error {
  readonly code: DesktopErrorCode

  constructor(code: DesktopErrorCode, message: string, options?: { cause?: unknown }) {
    super(message)
    this.name = 'DesktopError'
    this.code = code
    if (options?.cause !== undefined) this.cause = options.cause
  }
}

export function isDesktopError(error: unknown): error is DesktopError {
  return error instanceof DesktopError
}

export function toDesktopError(error: unknown, fallbackCode: DesktopErrorCode = 'unknown'): DesktopError {
  if (error instanceof DesktopError) return error
  const message = error instanceof Error && error.message ? error.message : String(error ?? '')
  return new DesktopError(fallbackCode, message || '桌面端操作失败', { cause: error })
}
