import { tNative } from '../../locale'
import { IPC, type ComfyEngineConfig, type ComfyEnginePickKind } from '@spaceforge/harness-protocol'
import { showOpenDialog, type IpcHandle, type IpcServices } from './transport'

export function registerEngineIpc(handle: IpcHandle, services: IpcServices): void {
  const engine = () => services.engine()

  handle<ComfyEngineConfig>(IPC.engineGetConfig, () => engine().getConfig())
  handle(IPC.engineSaveConfig, (_event, config) => engine().saveConfig(config))
  handle(IPC.engineStatus, () => engine().getStatus())
  handle(IPC.engineStart, () => engine().start())
  handle(IPC.engineStop, () => engine().stop())
  handle(IPC.engineProbe, () => engine().probe())
  handle<string | null>(IPC.enginePickPath, async (_event, kind) => {
    const value = kind as ComfyEnginePickKind
    if (value === 'directory') {
      const picked = await showOpenDialog({
        title: tNative('dialog.selectFolder'),
        properties: ['openDirectory', 'createDirectory'],
      })
      return picked.canceled ? null : picked.filePaths[0] ?? null
    }
    if (value === 'python') {
      const picked = await showOpenDialog({
        title: tNative('dialog.pickPython'),
        properties: ['openFile'],
        filters: [
          { name: 'Python', extensions: ['exe'] },
          { name: 'All files', extensions: ['*'] },
        ],
      })
      return picked.canceled ? null : picked.filePaths[0] ?? null
    }
    if (value === 'main') {
      const picked = await showOpenDialog({
        title: tNative('dialog.pickMainPy'),
        properties: ['openFile'],
        filters: [{ name: 'Python', extensions: ['py'] }],
      })
      return picked.canceled ? null : picked.filePaths[0] ?? null
    }
    throw new Error('不支持的路径选择类型')
  })
}
