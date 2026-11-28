import { mkdirSync } from 'node:fs'
import { app, shell } from 'electron'
import { IPC } from '@desktop/shared/ipc'
import type { PluginDescriptor } from '@desktop/shared/ipc'
import { pluginsRoot, scanPlugins } from '../../extensions'
import type { IpcHandle } from './transport'

export function registerPluginsIpc(handle: IpcHandle): void {
  handle<PluginDescriptor[]>(IPC.pluginsList, () => scanPlugins(app.getPath('userData')))
  handle(IPC.pluginsOpenFolder, async () => {
    const root = pluginsRoot(app.getPath('userData'))
    mkdirSync(root, { recursive: true })
    const failure = await shell.openPath(root)
    if (failure) throw new Error(failure)
    return null
  })
}
