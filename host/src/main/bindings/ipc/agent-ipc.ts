import type { AgentRunInput } from '@spaceforge/harness-protocol'
import { IPC } from '@spaceforge/harness-protocol'
import { createAuthGuards, type IpcHandle, type IpcServices } from './transport'

const VALID_MODES = new Set(['extract', 'create'])

export function registerAgentIpc(handle: IpcHandle, services: IpcServices): void {
  const { workspaceUser } = createAuthGuards(services)
  const db = services.db

  handle(IPC.agentsList, () => services.agents().list())

  handle(IPC.agentsRun, (_event, params) => {
    const candidate = params as { presetId?: unknown; input?: unknown } | null
    if (!candidate || typeof candidate.presetId !== 'string' || !candidate.presetId) {
      throw new Error('智能体标识不合法')
    }
    const input = (candidate.input ?? {}) as Partial<AgentRunInput>
    if (!VALID_MODES.has(String(input.mode))) throw new Error('运行输入形态不合法')
    const snapshot = services.agents().run(
      {
        presetId: candidate.presetId,
        input: input as AgentRunInput,
      },
      'desktop',
    )
    return snapshot
  })

  handle(IPC.agentsRunGet, (_event, agentRunId) => services.agents().getRun(String(agentRunId)))
  handle(IPC.agentsRunCancel, (_event, agentRunId) => services.agents().cancelRun(String(agentRunId)))
  handle(IPC.agentsRunConfirm, (_event, agentRunId, decision) => {
    if (decision !== 'approve' && decision !== 'reject') throw new Error('确认决策不合法')
    return services.agents().confirmGate(String(agentRunId), decision)
  })
  handle(IPC.agentsRunResume, (_event, agentRunId) => services.agents().resumeRun(String(agentRunId)))

  handle(IPC.agentSettingsList, (_event, userId) => db.listAgentSettings(workspaceUser(userId)))
  handle(IPC.agentSettingsPut, (_event, userId, agentId, enabled) => {
    const owner = workspaceUser(userId)
    if (typeof agentId !== 'string' || !agentId.startsWith('agent-')) throw new Error('智能体标识不合法')
    db.putAgentSetting(owner, agentId, enabled === true)
    return null
  })

  handle(IPC.agentRunsList, (_event, userId, agentId) => {
    const owner = workspaceUser(userId)
    const runs = db.listAgentRuns(owner)
    const filtered = typeof agentId === 'string' && agentId ? runs.filter((run) => run.agentId === agentId) : runs
    return filtered as never
  })
}
