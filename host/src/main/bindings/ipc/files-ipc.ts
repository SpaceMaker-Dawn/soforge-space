import { IPC } from '@desktop/shared/ipc'
import type { SaveImageEntry } from '@desktop/shared/ipc'
import { pickImages, pickWorkflow, saveImages } from '../../files'
import { activeWindow, createAuthGuards, type IpcHandle, type IpcServices } from './transport'

export function registerFilesIpc(handle: IpcHandle, services: IpcServices): void {
  const { currentWorkspaceUser } = createAuthGuards(services)
  const requireWindow = () => {
    const win = activeWindow()
    if (!win) throw new Error('窗口不可用')
    return win
  }

  handle(IPC.filesPickImages, (_event, multiple) => {
    currentWorkspaceUser()
    return pickImages(requireWindow(), Boolean(multiple))
  })
  handle(IPC.filesSaveImages, (_event, suggestedName, images) => {
    currentWorkspaceUser()
    return saveImages(
      requireWindow(),
      typeof suggestedName === 'string' ? suggestedName : 'spaceforge.png',
      images as SaveImageEntry[],
    )
  })
  handle(IPC.skillPickWorkflow, () => pickWorkflow(requireWindow()))
}
