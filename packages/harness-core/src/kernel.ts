import { Context } from 'cordis'
import type { Component, Fiber } from 'cordis'
import {
  enabledPlugins,
  resolveAssembly,
  type AssemblyIssue,
  type AssemblyResult,
  type HarnessBundle,
  type HarnessPatch,
  type HarnessPluginId,
  type HarnessProfile,
} from './assembly.ts'

/** Cordis 的 FiberState 是 const enum，运行时不可导入；这里按数值镜像。 */
const FIBER_STATE = {
  PENDING: 0,
  LOADING: 1,
  ACTIVE: 2,
  FAILED: 3,
  DISPOSED: 4,
  UNLOADING: 5,
} as const

export interface HarnessPluginModule {
  component: Component<any>
  config?: Readonly<Record<string, unknown>>
}

export type HarnessPluginTable = Partial<Record<HarnessPluginId, HarnessPluginModule>>

export interface HarnessKernelOptions {
  profile: HarnessProfile
  bundles: readonly HarnessBundle[]
  patch?: HarnessPatch
  plugins: HarnessPluginTable
  /** 等待插件脱离 LOADING 的上限；PENDING（缺依赖）不等待。 */
  settleMs?: number
}

export interface HarnessKernel {
  context: Context
  assembly: AssemblyResult
  fibers: ReadonlyMap<HarnessPluginId, Fiber>
  issues: readonly AssemblyIssue[]
  states: () => Readonly<Record<string, number>>
  dispose: () => Promise<void>
}

/**
 * 建立根上下文并装配插件。
 *
 * 事实源：ARC-07 第 3、10 章；1068 I-03。
 * 不在这里执行具体能力：插件由宿主传入，缺少插件只记 issue，不静默跳过。
 */
export async function createHarnessKernel(options: HarnessKernelOptions): Promise<HarnessKernel> {
  const assembly = resolveAssembly(options.profile, options.bundles, options.patch)
  const issues: AssemblyIssue[] = [...assembly.issues]
  const context = new Context()
  const fibers = new Map<HarnessPluginId, Fiber>()

  for (const entry of enabledPlugins(assembly)) {
    const plugin = options.plugins[entry.id]
    if (!plugin) {
      issues.push({
        code: 'plugin_missing',
        pluginId: entry.id,
        message: `插件未提供实现：${entry.id}`,
      })
      continue
    }
    try {
      const fiber = context.use(plugin.component, entry.config ?? plugin.config ?? {})
      fibers.set(entry.id, fiber)
    } catch (error) {
      issues.push({
        code: 'plugin_failed',
        pluginId: entry.id,
        message: `插件装配失败：${entry.id}：${messageOf(error)}`,
      })
    }
  }

  await settle(fibers, options.settleMs ?? 200)

  for (const [id, fiber] of fibers) {
    if (fiber.state === FIBER_STATE.FAILED) {
      issues.push({ code: 'plugin_failed', pluginId: id, message: `插件加载失败：${id}` })
    } else if (fiber.state === FIBER_STATE.PENDING) {
      issues.push({ code: 'plugin_pending', pluginId: id, message: `插件等待依赖：${id}` })
    }
  }

  const withIssues: AssemblyResult = { ...assembly, issues, ok: issues.length === 0 }

  return {
    context,
    assembly: withIssues,
    fibers,
    issues,
    states: () => Object.fromEntries([...fibers].map(([id, fiber]) => [id, fiber.state])),
    dispose: async () => {
      const ordered = [...fibers.values()].reverse()
      for (const fiber of ordered) {
        try {
          await fiber.dispose()
        } catch {
          // 单个插件清理失败不阻断其余插件；退出路径以尽量收敛为准。
        }
      }
    },
  }
}

async function settle(fibers: ReadonlyMap<HarnessPluginId, Fiber>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const loading = [...fibers.values()].some((fiber) => fiber.state === FIBER_STATE.LOADING)
    if (!loading) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
