import { IPC } from '@spaceforge/harness-protocol'
import type { ModelConnectionInput, ModelProbeRequest } from '@spaceforge/harness-protocol'
import type { IpcHandle, IpcServices } from './transport'

export function registerModelsIpc(handle: IpcHandle, services: IpcServices): void {
  const models = () => services.models()

  handle(IPC.modelsList, () => models().state())
  handle(IPC.modelsSave, (_event, input) =>
    models().save(input as ModelConnectionInput),
  )
  handle(IPC.modelsDelete, (_event, id) => models().remove(String(id)))
  handle(IPC.modelsActivate, (_event, id) =>
    models().activate(id === null || id === undefined ? null : String(id)),
  )
  handle(IPC.modelsProbe, (event, request) =>
    models().probe(request as ModelProbeRequest, event.signal),
  )
}
