import { ipcMain } from 'electron'
import { HARNESS_PLUGIN_IDS, type HarnessContext, type HarnessPluginId } from '@spaceforge/harness-core'
import type { HarnessKernelHost } from '../harness-kernel-host'

export interface DevHmrBindings {
  kernelHost(): HarnessKernelHost | null
}

/** dev 诊断通道：不属于产品协议（shared/ipc），仅开发构建注册。 */
const CHANNEL_DUMP = 'harness:debug-dump'
const CHANNEL_RELOAD = 'harness:reload-plugin'
const CHANNEL_DISPOSE = 'harness:dispose-plugin'

/**
 * dev-hmr 插件（ARC-07 §15；B6）——仅 dev（未打包）装配。
 *
 * 价值 = 重载 API 实证 + 诊断面：装配树与逐插件 Fiber 状态 dump、按 id
 * 重载/卸载插件。重载 runtime-core 等承载在途运行的插件时，dispose 会先
 * drain（等在途 run 收敛）再撤销副作用（cordis 语义）。
 *
 * 限制：主进程代码编译期打入单 bundle，源码级自动热替换需动态 import
 * 架构，本期不做；该限制登记于 1068 实施方案。
 */
/** dev 通道只允许操作编译期插件表内的已知插件（红线：只动已知插件）。 */
function knownPluginId(id: unknown): HarnessPluginId {
  const value = String(id)
  const known = HARNESS_PLUGIN_IDS.find((candidate) => candidate === value)
  if (!known) throw new Error(`未知插件 id：${value}`)
  return known
}

export function createDevHmrPlugin(bindings: DevHmrBindings) {
  return {
    component: {
      name: 'dev-hmr',
      apply(ctx: HarnessContext) {
        const channels = [CHANNEL_DUMP, CHANNEL_RELOAD, CHANNEL_DISPOSE]
        const requireHost = (): HarnessKernelHost => {
          const host = bindings.kernelHost()
          if (!host) throw new Error('内核宿主尚未就绪')
          return host
        }

        ipcMain.removeHandler(CHANNEL_DUMP)
        ipcMain.handle(CHANNEL_DUMP, () => {
          const host = requireHost()
          return { status: host.status(), plugins: host.pluginStates() }
        })
        ipcMain.removeHandler(CHANNEL_RELOAD)
        ipcMain.handle(CHANNEL_RELOAD, (_event, id) => requireHost().reloadPlugin(knownPluginId(id)))
        ipcMain.removeHandler(CHANNEL_DISPOSE)
        ipcMain.handle(CHANNEL_DISPOSE, async (_event, id) => {
          await requireHost().disposePlugin(knownPluginId(id))
          return null
        })

        // 插件卸载即撤销诊断通道；重载后重新注册。
        ctx.effect(() => () => {
          for (const channel of channels) ipcMain.removeHandler(channel)
        })
      },
    },
  }
}
