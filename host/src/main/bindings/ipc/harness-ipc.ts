import type { HarnessInvokeArguments } from '@spaceforge/harness-runtime'
import { IPC } from '@desktop/shared/ipc'
import type { IpcHandle, IpcServices } from './transport'

export function registerHarnessIpc(handle: IpcHandle, services: IpcServices): void {
  const harnessContext = () => ({ client: 'desktop', signal: new AbortController().signal })

  handle(IPC.harnessSkills, () => services.harness().listSkills(harnessContext()))
  handle(IPC.harnessInvoke, (_event, args) =>
    services.harness().invoke(args as HarnessInvokeArguments, harnessContext()),
  )
  handle(IPC.harnessRunGet, (_event, runId) =>
    services.harness().getRun(String(runId), harnessContext()),
  )
  handle(IPC.harnessRunCancel, (_event, runId) =>
    services.harness().cancelRun(String(runId), harnessContext()),
  )
  handle(IPC.llmTest, () => services.llm().testConnection())
}
