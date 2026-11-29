import { IPC } from '@spaceforge/harness-protocol'
import type { IpcHandle, IpcServices } from './transport'

export function registerComfyIpc(handle: IpcHandle, services: IpcServices): void {
  // 网关接口签名收窄为 string；合法性仍由网关内 normalizeEndpoint 校验，与原 IPC 行为一致
  handle(IPC.comfyConfigure, (_event, endpoint) => ({ endpoint: services.comfy().configure(endpoint as string) }))
  handle(IPC.comfyProbe, (_event, endpoint, timeoutMs) =>
    services.comfy().probe(endpoint as string, typeof timeoutMs === 'number' ? timeoutMs : undefined),
  )
}
