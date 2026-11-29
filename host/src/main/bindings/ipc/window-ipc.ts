import { IPC } from '@spaceforge/harness-protocol'
import type { WindowState } from '@spaceforge/harness-protocol'
import { activeWindow, type IpcHandle } from './transport'

export function registerWindowIpc(handle: IpcHandle): void {
  handle(IPC.windowMinimize, () => {
    activeWindow()?.minimize()
    return null
  })
  handle<WindowState>(IPC.windowToggleMaximize, () => {
    const win = activeWindow()
    if (!win) return { maximized: false, focused: false }
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
    return { maximized: win.isMaximized(), focused: win.isFocused() }
  })
  handle(IPC.windowClose, () => {
    activeWindow()?.close()
    return null
  })
  handle<WindowState>(IPC.windowState, () => {
    const win = activeWindow()
    return { maximized: Boolean(win?.isMaximized()), focused: Boolean(win?.isFocused()) }
  })
}
