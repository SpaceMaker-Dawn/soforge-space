import { IPC } from '@spaceforge/harness-protocol'
import type { IpcHandle, IpcServices } from './transport'

export function registerAuthIpc(handle: IpcHandle, services: IpcServices): void {
  const { authStore, license } = services
  // 账号切换经 ctx.auth 广播（B2）；内核未就绪时跳过，与原 getService 可选链语义一致。
  const notifyAccountChange = (previousUserId: string) => {
    try {
      services.auth().notifyAccountChanged(previousUserId)
    } catch {
      // 内核尚未就绪：跳过广播，登录流程不因此失败
    }
  }

  handle(IPC.authLoad, () => authStore.load())
  handle(IPC.authSave, (_event, value, persist) => {
    const previousUserId = authStore.currentUserId()
    const persisted = authStore.save(value, persist !== false)
    const nextUserId = authStore.currentUserId()
    if (previousUserId && previousUserId !== nextUserId) notifyAccountChange(previousUserId)
    return { persisted }
  })
  handle(IPC.authClear, () => {
    const previousUserId = authStore.currentUserId()
    authStore.clear()
    license.clear()
    if (previousUserId) notifyAccountChange(previousUserId)
    return null
  })
  handle(IPC.workbenchLicenseRefresh, () => license.refresh(authStore.currentAccessToken() ?? ''))
  handle(IPC.workbenchLicenseStatus, () => license.status(authStore.currentAccessToken() ?? ''))
}
