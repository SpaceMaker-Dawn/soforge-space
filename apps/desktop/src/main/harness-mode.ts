export type HarnessRuntimeMode = 'legacy' | 'cordis'

/**
 * 运行时选择（1068 I-03）。
 * 默认 legacy，迁移期只认显式 `cordis`，避免生产环境被环境变量意外切换。
 */
export function resolveHarnessRuntimeMode(
  value: string | undefined = process.env.SOFORGE_HARNESS_RUNTIME,
): HarnessRuntimeMode {
  return value === 'cordis' ? 'cordis' : 'legacy'
}
