import type { AgentRunInput, AgentRunPolicy } from '@soforge/harness-protocol'
import { AGENT_RUN_MODES, IPC } from '@soforge/harness-protocol'
import { createAuthGuards, type IpcHandle, type IpcServices } from './transport'

/**
 * 1089：`extract` 是只读历史别名，白名单不删旧值；未知值仍拒绝（1093 I-06：`'minimal'` 随档位轴退场）。
 * 1094 会话态可扩展轮（路线 (b)）：值集由协议元组 `AGENT_RUN_MODES` 派生，不再手抄第二份——协议增员即此处跟随。
 */
const VALID_MODES = new Set<string>(AGENT_RUN_MODES)

/**
 * 1089 别名归一化的两处收口之一（另一处是渲染层水合点）：历史调用方传来的 `extract` 在这里改写为
 * `analyze`，执行器与预设只见新值；不迁移、不改写已存快照——只在入参边界做一次内存态归一。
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
    const candidate = params as { presetId?: unknown; input?: unknown; policyOverride?: unknown; policyReason?: unknown } | null
    if (!candidate || typeof candidate.presetId !== 'string' || !candidate.presetId) {
      throw new Error('智能体标识不合法')
    }
    const input = (candidate.input ?? {}) as Partial<AgentRunInput>
    if (!VALID_MODES.has(String(input.mode))) throw new Error('运行输入形态不合法')
    // 1093 I-06：绑定即锁定——带会话归属的运行先把智能体落到 `agent/select` 事件
    // （首值权威；历史会话允许补齐，异值拒绝且不创建运行）。没有会话归属的调用面不受影响。
    const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : ''
    if (sessionId) {
      const owner = services.authStore.currentUserId()
      if (!owner) throw new Error('未登录，无法运行智能体')
      db.selectSessionAgent(owner, sessionId, candidate.presetId)
    }
    const snapshot = services.agents().run(
      {
        presetId: candidate.presetId,
        input: normalizeRunInput(input),
      },
      'desktop',
      // 1097 L2-②：档位解析出的策略覆盖随启动载荷进执行器（收口见本文件末尾 `runPolicyOf`）
      runPolicyOf(candidate),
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

/**
 * 1097 L2-②：运行载荷策略面的**宿主收口**——渲染层传来的值在这里过白名单，宿主不信上游。
 *
 * 两枚字段按各自的失败形状**分别**处置（第 7 轮 F2：旧注释写成「任一枚不合就整对丢」，与实现相反）：
 * ① `policyOverride` 只认既有闭集三值——非字符串或表外值 ⇒ 整对丢回 `undefined`，绝不产生半个覆盖；
 * ② `policyReason` 只认机器码形状（`[a-z0-9._-]` ≤ 64）——不合形 ⇒ 只丢 reason、策略值仍生效：
 *    reason 只是进审计行的说明串，丢它属安全降级；绝对路径 / 自由文本 / 凭据形状由此借不进协议面。
 *
 * 定义留在本文件末尾（函数声明提升 ⇒ 调用点在前不受影响）：1089 / 1090 的对接文档把本文件 handler 区的多枚单行锚钉死在上方，中间插行就是搬锚。
 */
const RUN_POLICY_VALUES = new Set(['allow', 'ask', 'deny'])
const RUN_POLICY_REASON = /^[a-z0-9._-]{1,64}$/

function runPolicyOf(
  params: { policyOverride?: unknown; policyReason?: unknown } | null,
): AgentRunPolicy | undefined {
  const value = params?.policyOverride
  if (typeof value !== 'string' || !RUN_POLICY_VALUES.has(value)) return undefined
  const reason = params?.policyReason
  return {
    policyOverride: value as AgentRunPolicy['policyOverride'],
    ...(typeof reason === 'string' && RUN_POLICY_REASON.test(reason) ? { policyReason: reason } : {}),
  }
}
