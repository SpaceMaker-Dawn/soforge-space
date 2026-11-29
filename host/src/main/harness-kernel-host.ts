import {
  createHarnessKernel,
  type AssemblyIssue,
  type HarnessBundle,
  type HarnessKernel,
  type HarnessPluginId,
  type HarnessPluginTable,
  type HarnessProfile,
} from '@spaceforge/harness-core'
import { HARNESS_BUNDLES } from './harness-bundles'

export interface HarnessKernelHostOptions {
  profile?: HarnessProfile
  bundles?: readonly HarnessBundle[]
}

export type KernelHostState = 'idle' | 'starting' | 'running' | 'degraded' | 'failed' | 'stopped'

export interface KernelHostStatus {
  state: KernelHostState
  plugins: number
  active: number
  services: {
    store: boolean
    auth: boolean
    audit: boolean
    confirm: boolean
    skills: boolean
    harness: boolean
    tools: boolean
    llm: boolean
    comfy: boolean
    engine: boolean
    mcp: boolean
    /** 1070：智能体执行器 */
    agents: boolean
  }
  issues: readonly AssemblyIssue[]
}

export interface HarnessKernelHost {
  start(): Promise<KernelHostStatus>
  stop(): Promise<void>
  status(): KernelHostStatus
  /** 逐插件 Fiber 状态（kernel.states()）；未运行时返回 null。 */
  pluginStates(): Record<string, number> | null
  /** 按 id 卸载并重新装配插件（仅内核运行中可用）。 */
  reloadPlugin(id: HarnessPluginId): Promise<number>
  /** 按 id 卸载插件（不重装）；仅内核运行中可用。 */
  disposePlugin(id: HarnessPluginId): Promise<void>
  getService<T>(name: string): T | undefined
}

const IDLE: KernelHostStatus = {
  state: 'idle',
  plugins: 0,
  active: 0,
  services: {
    store: false,
    auth: false,
    audit: false,
    confirm: false,
    skills: false,
    harness: false,
    tools: false,
    llm: false,
    comfy: false,
    engine: false,
    mcp: false,
    agents: false,
  },
  issues: [],
}

/**
 * 内核宿主（1068 I-03 / AC-05、AC-06）。
 *
 * 只负责内核的启动与卸载，不接管业务运行时：
 * - start 装配基础设施插件并保持存活；
 * - 关键插件失败时整体卸载，状态置 failed，让应用继续走既有路径；
 * - stop 幂等，可重复调用，供退出与异常路径复用。
 */
export function createHarnessKernelHost(
  plugins: HarnessPluginTable,
  options: HarnessKernelHostOptions = {},
): HarnessKernelHost {
  const profile = options.profile ?? 'desktop'
  const bundles = options.bundles ?? HARNESS_BUNDLES
  let kernel: HarnessKernel | null = null
  let status: KernelHostStatus = IDLE
  let starting: Promise<KernelHostStatus> | null = null

  const describe = (current: HarnessKernel, failClosed = false): KernelHostStatus => {
    const issues: AssemblyIssue[] = current.issues.filter(
      (issue) => issue.code !== 'plugin_pending' && issue.code !== 'plugin_failed',
    )
    for (const [pluginId, fiber] of current.fibers) {
      if (fiber.state === 0 && !issues.some((issue) => issue.code === 'plugin_pending' && issue.pluginId === pluginId)) {
        issues.push({ code: 'plugin_pending', pluginId, message: `插件等待依赖：${pluginId}` })
      }
      if (fiber.state === 3 && !issues.some((issue) => issue.code === 'plugin_failed' && issue.pluginId === pluginId)) {
        issues.push({ code: 'plugin_failed', pluginId, message: `插件加载失败：${pluginId}` })
      }
    }
    const failed = issues.some((issue) => issue.code === 'plugin_failed' || issue.code === 'plugin_missing')
    const pending = issues.some((issue) => issue.code === 'plugin_pending')
    return {
      state: failed || (failClosed && pending) ? 'failed' : pending ? 'degraded' : 'running',
      plugins: current.assembly.plugins.length,
      active: [...current.fibers.values()].filter((fiber) => fiber.state === 2).length,
      services: {
        store: Boolean(current.context.store),
        auth: Boolean(current.context.auth),
        audit: Boolean(current.context.audit),
        confirm: Boolean(current.context.confirm),
        skills: Boolean(current.context.skills),
        harness: Boolean(current.context.harness),
        tools: Boolean(current.context.tools),
        llm: Boolean(current.context.llm),
        comfy: Boolean(current.context.comfy),
        engine: Boolean(current.context.engine),
        mcp: Boolean(current.context.mcp),
        agents: Boolean(current.context.agents),
      },
      issues,
    }
  }

  const startOnce = async (): Promise<KernelHostStatus> => {
    status = { ...status, state: 'starting' }
    const next = await createHarnessKernel({ profile, bundles, plugins, settleMs: 200 })
    const snapshot = describe(next, true)
    if (snapshot.state === 'failed') {
      await next.dispose()
      status = { ...snapshot, active: 0 }
      return status
    }
    kernel = next
    status = snapshot
    return status
  }

  return {
    status: () => (kernel ? describe(kernel) : status),
    pluginStates: () => (kernel ? kernel.states() : null),
    async reloadPlugin(id) {
      if (!kernel) throw new Error('内核未运行，无法重载插件')
      if (starting) throw new Error('内核启动中，暂不能重载插件')
      return kernel.reloadPlugin(id)
    },
    async disposePlugin(id) {
      if (!kernel) throw new Error('内核未运行，无法卸载插件')
      if (starting) throw new Error('内核启动中，暂不能卸载插件')
      await kernel.disposePlugin(id)
    },
    getService: <T,>(name: string) => (kernel ? (kernel.context.get(name) as T | undefined) : undefined),
    start() {
      if (kernel) return Promise.resolve(describe(kernel))
      if (starting) return starting
      starting = startOnce().finally(() => {
        starting = null
      })
      return starting
    },
    async stop() {
      // 启动仍在进行时先等它落地，避免 stop 后 start 又把内核挂回来。
      if (starting) await starting.catch(() => null)
      const current = kernel
      kernel = null
      if (current) await current.dispose()
      status = { ...status, state: 'stopped', active: 0 }
    },
  }
}
