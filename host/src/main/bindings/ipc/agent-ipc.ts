import type { AgentRunInput } from '@soforge/harness-protocol'
import { IPC } from '@soforge/harness-protocol'
import { createAuthGuards, type IpcHandle, type IpcServices } from './transport'

/** 1089：`extract` 保留为只读历史别名，白名单不删旧值；未知值仍拒绝。1090 I-06（Q-12=A + N-04）只增 `'minimal'`：极简档的提交同样进 `agents:run`。 */
const VALID_MODES = new Set(['analyze', 'create', 'extract', 'minimal'])

/**
 * 1089 别名归一化的两处收口之一（另一处是渲染层水合点）：历史调用方传来的 `extract` 在这里改写为
 * `analyze`，执行器与预设只见新值；不迁移、不改写已存快照——只在入参边界做一次内存态归一。
 * 1090 I-06 的 `'minimal'` 不参与归一（原样透给执行器定档），与本分支互不干扰，两个分支不要合并。
 */
function normalizeRunInput(input: Partial<AgentRunInput>): AgentRunInput {
  if (input.mode === 'extract') return { ...input, mode: 'analyze' } as AgentRunInput
  return input as AgentRunInput
}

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
        input: normalizeRunInput(input),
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
