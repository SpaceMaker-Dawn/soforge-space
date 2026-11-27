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
    mcp: boolean
  }
  issues: readonly AssemblyIssue[]
}

export interface HarnessKernelHost {
  start(): Promise<KernelHostStatus>
  stop(): Promise<void>
  status(): KernelHostStatus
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
    mcp: false,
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
        mcp: Boolean(next.context.mcp),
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
