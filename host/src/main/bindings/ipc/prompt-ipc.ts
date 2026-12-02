import type { PromptOrganizeInput } from '@spaceforge/harness-protocol'
import { IPC } from '@spaceforge/harness-protocol'
import { organizePrompt } from '../../prompt-organize'
import type { IpcHandle, IpcServices } from './transport'

export function registerPromptIpc(handle: IpcHandle, services: IpcServices): void {
  handle(IPC.llmPromptOrganize, (event, input) =>
    organizePrompt(services.llm(), input as PromptOrganizeInput, event.signal),
  )
}
