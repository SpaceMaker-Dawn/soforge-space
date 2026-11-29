import type { HarnessInvokeArguments } from '@spaceforge/harness-runtime'
import { IPC } from '@spaceforge/harness-protocol'
import type { IpcHandle, IpcInvokeEvent, IpcServices } from './transport'

export function registerHarnessIpc(handle: IpcHandle, services: IpcServices): void {
  const harnessContext = (event: IpcInvokeEvent) => ({ client: 'desktop', signal: event.signal })

  handle(IPC.harnessSkills, (event) => services.harness().listSkills(harnessContext(event)))
  handle(IPC.harnessInvoke, (event, args) =>
    services.harness().invoke(args as HarnessInvokeArguments, harnessContext(event)),
  )
  handle(IPC.harnessRunGet, (event, runId) =>
    services.harness().getRun(String(runId), harnessContext(event)),
  )
  handle(IPC.harnessRunCancel, (event, runId) =>
    services.harness().cancelRun(String(runId), harnessContext(event)),
  )
  handle(IPC.llmTest, () => services.llm().testConnection())
}
