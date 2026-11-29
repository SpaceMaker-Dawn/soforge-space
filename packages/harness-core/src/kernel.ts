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
  /** 按插件 id 卸载单个插件；cordis 在 provide 清理时会等待其依赖方先卸载。 */
  disposePlugin: (id: HarnessPluginId) => Promise<void>
  /** 按插件 id 卸载并重新装配（沿用装配期 config）；返回新 fiber 的状态值。 */
  reloadPlugin: (id: HarnessPluginId) => Promise<number>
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
  const settleMs = options.settleMs ?? 200
  /** 装配期就拍板的组件与配置；reloadPlugin 按它重入，不重新走 bundle/patch。 */
  const definitions = new Map<HarnessPluginId, HarnessPluginModule & { config: Record<string, unknown> }>()
  let lifecycle: Promise<unknown> = Promise.resolve()
  let disposed = false
  let disposePromise: Promise<void> | null = null

  const serialize = <T>(work: () => Promise<T>): Promise<T> => {
    const run = lifecycle.then(work, work)
    lifecycle = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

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
    const config = entry.config ?? plugin.config ?? {}
    definitions.set(entry.id, { ...plugin, config })
    try {
      const fiber = context.use(plugin.component, config)
      fibers.set(entry.id, fiber)
    } catch (error) {
      issues.push({
        code: 'plugin_failed',
        pluginId: entry.id,
        message: `插件装配失败：${entry.id}：${messageOf(error)}`,
      })
    }
  }

  await settle(fibers, settleMs)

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
    disposePlugin: (id) => serialize(async () => {
      if (disposed) throw new Error(`内核已停止，无法卸载：${id}`)
      const fiber = fibers.get(id)
      if (!fiber) throw new Error(`插件未装配，无法卸载：${id}`)
      // dispose 会等依赖方先卸载（cordis provide 清理语义），返回时依赖方已回 PENDING。
      await fiber.dispose()
      fibers.delete(id)
    }),
    reloadPlugin: (id) => serialize(async () => {
      if (disposed) throw new Error(`内核已停止，无法重载：${id}`)
      const definition = definitions.get(id)
      if (!definition) throw new Error(`插件无实现，无法重载：${id}`)
      const existing = fibers.get(id)
      if (existing) {
        await existing.dispose()
        fibers.delete(id)
      }
      const fiber = context.use(definition.component, definition.config)
      fibers.set(id, fiber)
      await settle(new Map([[id, fiber]]), settleMs)
      return fiber.state
    }),
    dispose: () => {
      if (disposePromise) return disposePromise
      disposed = true
      disposePromise = serialize(async () => {
        const ordered = [...fibers.values()].reverse()
        for (const fiber of ordered) {
          try {
            await fiber.dispose()
          } catch {
            // 单个插件清理失败不阻断其余插件；退出路径以尽量收敛为准。
          }
        }
        fibers.clear()
      })
      return disposePromise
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
