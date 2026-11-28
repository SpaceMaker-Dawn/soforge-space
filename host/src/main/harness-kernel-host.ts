import {
  createHarnessKernel,
  PROFILE_BUNDLES,
  type AssemblyIssue,
  type HarnessBundle,
  type HarnessKernel,
  type HarnessPluginId,
  type HarnessPluginTable,
} from '@spaceforge/harness-core'

const INFRA_PLUGIN_IDS: readonly HarnessPluginId[] = [
  'store-workspace-db',
  'auth-bridge',
  'audit-jsonl',
  'confirm-native',
]

export type KernelHostState = 'idle' | 'starting' | 'running' | 'failed' | 'stopped'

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
  pluginIds: readonly HarnessPluginId[] = INFRA_PLUGIN_IDS,
): HarnessKernelHost {
  let kernel: HarnessKernel | null = null
  let status: KernelHostStatus = IDLE
  let starting: Promise<KernelHostStatus> | null = null

  const bundles: HarnessBundle[] = PROFILE_BUNDLES.desktop.map((id) => ({
    id,
    plugins: id === 'desktop-core' ? pluginIds.map((pluginId) => ({ id: pluginId })) : [],
  }))

  const startOnce = async (): Promise<KernelHostStatus> => {
    status = { ...status, state: 'starting' }
    const next = await createHarnessKernel({ profile: 'desktop', bundles, plugins, settleMs: 200 })
    const failed = next.issues.some(
      (issue) => issue.code === 'plugin_failed' || issue.code === 'plugin_missing',
    )
    const snapshot: KernelHostStatus = {
      state: failed ? 'failed' : 'running',
      plugins: next.assembly.plugins.length,
      active: [...next.fibers.values()].filter((fiber) => fiber.state === 2).length,
      services: {
        store: Boolean(next.context.store),
        auth: Boolean(next.context.auth),
        audit: Boolean(next.context.audit),
        confirm: Boolean(next.context.confirm),
        skills: Boolean(next.context.skills),
        harness: Boolean(next.context.harness),
        tools: Boolean(next.context.tools),
        llm: Boolean(next.context.llm),
        comfy: Boolean(next.context.comfy),
        engine: Boolean(next.context.engine),
        mcp: Boolean(next.context.mcp),
        agents: Boolean(next.context.agents),
      },
      issues: next.issues,
    }
    if (failed) {
      await next.dispose()
      status = { ...snapshot, active: 0 }
      return status
    }
    kernel = next
    status = snapshot
    return status
  }

  return {
    status: () => status,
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
      if (status.state === 'running') return Promise.resolve(status)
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
