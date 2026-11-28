import type { AuthSession } from '@desktop/shared/ipc'
import type { SecureStore } from '@client-core'
import { DesktopError } from '@client-core'
import { BRIDGE_UNAVAILABLE_MESSAGE, desktopBridge, normalizeBridgeError } from './bridge'

/** 令牌持久化只在主进程安全存储中；IPC 失败沿用旧行为（读取当无会话，保存当未持久化） */
export function createAuthStore(): SecureStore {
  return {
    async load() {
      const bridge = desktopBridge()
      if (!bridge) throw new DesktopError('bridge-unavailable', BRIDGE_UNAVAILABLE_MESSAGE)
      try {
        const result = await bridge.authLoad()
        return result.ok ? result.data : { session: null, persisted: false }
      } catch (error) {
        throw normalizeBridgeError(error)
      }
    },
    async save(session, persist = true) {
      const bridge = desktopBridge()
      if (!bridge) throw new DesktopError('bridge-unavailable', BRIDGE_UNAVAILABLE_MESSAGE)
      const payload: AuthSession = {
        token: session.token,
        refreshToken: session.refreshToken,
        expiresAt: session.expiresAt,
        user: { ...session.user },
      }
      try {
        const result = await bridge.authSave(payload, persist)
        return result.ok ? result.data.persisted : false
      } catch (error) {
        throw normalizeBridgeError(error)
      }
    },
    async clear() {
      const bridge = desktopBridge()
      if (!bridge) return
      try {
        await bridge.authClear()
      } catch {
        // 清理失败不阻断登出
      }
    },
  }
}
