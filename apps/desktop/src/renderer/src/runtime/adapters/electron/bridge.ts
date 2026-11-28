import type { DesktopBridge, IpcResult } from '@desktop/shared/ipc'
import type { DesktopErrorCode } from '@client-core'
import { DesktopError, toDesktopError } from '@client-core'

export const BRIDGE_UNAVAILABLE_MESSAGE = '桌面桥接不可用，请在桌面客户端内使用'

const KNOWN_CODES = new Set<DesktopErrorCode>([
  'bridge-unavailable',
  'bridge-failed',
  'storage-unavailable',
  'session-expired',
  'session-owner-mismatch',
  'generation-running',
  'generation-limit',
  'generation-cancelled',
  'comfy-offline',
  'skill-missing',
  'plugin-invalid',
  'plugin-failed',
  'unknown',
])

/** 渲染层唯一的桥接取值点；其余模块只能通过这里访问 preload 暴露的对象 */
export function desktopBridge(): DesktopBridge | null {
  if (typeof window === 'undefined') return null
  return window.spaceforgeDesktop ?? null
}

export function hasDesktopBridge(): boolean {
  return desktopBridge() !== null
}

export function requireDesktopBridge(): DesktopBridge {
  const bridge = desktopBridge()
  if (!bridge) throw new DesktopError('bridge-unavailable', BRIDGE_UNAVAILABLE_MESSAGE)
  return bridge
}

export function normalizeBridgeError(error: unknown): DesktopError {
  return error instanceof DesktopError ? error : toDesktopError(error, 'bridge-failed')
}

function bridgeErrorCode(code: string): DesktopErrorCode {
  return KNOWN_CODES.has(code as DesktopErrorCode) ? (code as DesktopErrorCode) : 'bridge-failed'
}

/** 调用桥接并按 IpcResult 解包；无桥或失败统一抛 DesktopError */
export async function callBridge<T>(work: (bridge: DesktopBridge) => Promise<IpcResult<T>>): Promise<T> {
  const bridge = requireDesktopBridge()
  let result: IpcResult<T>
  try {
    result = await work(bridge)
  } catch (error) {
    throw normalizeBridgeError(error)
  }
  if (!result.ok) {
    throw new DesktopError(
      bridgeErrorCode(result.error.code),
      result.error.message || '桌面服务调用失败',
    )
  }
  return result.data
}
