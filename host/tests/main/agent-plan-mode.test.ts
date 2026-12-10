import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

import { AgentExecutor, AgentRegistry, type AgentPreset } from '@soforge/harness-agent'
import type { ConfirmOutcome } from '@soforge/harness-core'
import {
  BuiltinSkillSource,
  CustomSkillSource,
  HarnessRuntime,
  HarnessSkillCatalog,
  type HarnessComfyGateway,
  type ToolPipelineEvent,
} from '@soforge/harness-runtime'
import type { SkillPackageProvider } from '@soforge/harness-skill'
import type { ComfyEvent } from '@desktop/shared/ipc'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'
import { createAgentGateway } from '@host/main/harness-agent-host'
import { appendToolObservation } from '@host/main/harness-plugins'
import { applySessionPlanAction, sessionPlanPhaseOf } from '@host/main/session-plan'
import { WorkspaceDb } from '@host/main/workspace-db'
import type { WorkspaceKeyProtector } from '@host/main/workspace-snapshot'

/**
 * 1093 I-05：规划工具与「规划态只读」的宿主判据（真实网关 + 临时 WorkspaceDb）。
 *
 * 四条可独立转红的断言：
 * 1. `enter_plan` 成功进入规划态；`skill_load` 在规划态仍可读（只读不等于全禁）；
 * 2. 规划态图像工具被策略拒绝：拒绝原因可见，事件谱只有 `tool/call` + 拒绝审批，**没有** `tool/result`；
 * 3. `exit_plan_mode` 把最终计划写成 `plan/set` + `todo/write` + `plan/mode` 并立即收口循环；
 * 4. 缺标题的 `exit_plan_mode` 以 `invalid_arguments` 失败，不写半成品事件；
 * 5. 返修：`exit_plan_mode` 只在规划态可用——未知/待评审/已批准相位一律拒绝且零事件增长。
 */

class FakeComfy implements HarnessComfyGateway {
  configure(endpoint: string): string { return endpoint }
  async probe(): Promise<{ online: boolean; latencyMs: number }> {
    return { online: true, latencyMs: 1 }
  }
  async upload() {
    return { filename: 'uploaded.png', subfolder: '', type: 'input' }
  }
  async connect(): Promise<void> {}
  async queue(): Promise<{ promptId: string; number: number }> {
    return { promptId: 'prompt-1', number: 1 }
  }
  disconnect(): void {}
  async stop(): Promise<{ interrupted: boolean; removed: boolean }> {
    return { interrupted: true, removed: true }
  }
  async history(): Promise<unknown> {
    return { 'prompt-1': { outputs: { '461': { images: [{ filename: 'result.png', subfolder: '', type: 'output' }] } } } }
  }
  async readImage(): Promise<ArrayBuffer> {
    return new Uint8Array([137, 80, 78, 71]).buffer
  }
  onEvent(_listener: (event: ComfyEvent) => void): () => void {
    return () => {}
  }
}

const USER = 'user-1'
const SESSION = '01K000000000000000000000P1'
const roots: string[] = []
const runtimes: HarnessRuntime[] = []

const testKeyProtector: WorkspaceKeyProtector = {
  available: () => true,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

function makeSession(): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: SESSION,
    userId: USER,
    workspaceId: 'cloud',
    skill: 't2i',
    title: '规划态会话',
    cover: null,
    imageCount: 0,
    messages: [{ kind: 'user', id: 'msg-1', text: '先做计划', time: '10:00' }],
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
  }
}

function makePreset(): AgentPreset {
  const unused = { kind: 'llm' as const, key: 'unused', title: '不再索引', instruction: 'x' }
  return {
    descriptor: {
      presetId: 'agent-plan',
      name: '规划测试智能体',
      version: '1.0.0',
      capabilities: ['skills.invoke'],
      available: true,
      toolWhitelist: ['image.t2i'],
      skillBindings: [{ skillId: 't2i', toolId: 'image.t2i', responsibilities: ['main-visual'] }],
    },
    steps: [unused],
    stepsByMode: { analyze: [unused], create: [unused], minimal: [unused] },
  }
}

function llmWith(replies: readonly string[]) {
  let calls = 0
  return {
    configured: true,
    model: 'test-model',
    get calls() {
      return calls
    },
    async complete() {
      const text = replies[calls] ?? '{"calls":[]}'
      calls += 1
      return { text, usage: { promptTokens: 1, completionTokens: 1 } }
    },
    async testConnection() {
      return { ok: true, latencyMs: 1, model: 'test-model' }
    },
  }
}

function open() {
  const root = mkdtempSync(join(tmpdir(), 'sf-agent-plan-'))
  roots.push(root)
  const db = new WorkspaceDb(join(root, 'data'), testKeyProtector)
  db.putSession(USER, makeSession())
  return db
}

function makeRuntime(
  db: WorkspaceDb,
  // 1097 V5-05 接线用证要把审批应答换成计数替身，故开一枚可选注入口（缺省仍按 `allowed-once`，上方既有用例逐字不变）
  options: {
    events?: (event: ToolPipelineEvent) => void
    loadedContent?: string
    confirm?: () => Promise<ConfirmOutcome>
  } = {},
) {
  const catalog = new HarnessSkillCatalog({
    currentUserId: () => USER,
    requireAccess: (ownerId) => ({ userId: ownerId }),
  })
  catalog.registerSource(new BuiltinSkillSource(db))
  catalog.registerSource(new CustomSkillSource(db))
  const runtime = new HarnessRuntime({
    catalog,
    comfy: new FakeComfy(),
    store: { audit: () => {}, auditRequired: () => {} },
    endpoint: () => 'http://127.0.0.1:8188',
    confirm: options.confirm ?? (async () => 'allowed-once'),
    events:
      options.events ??
      ((event: ToolPipelineEvent) => appendToolObservation(db, USER, event, { sessionId: SESSION })),
    skillPackages: {
      load: () => ({
        id: 'demo',
        name: 'Demo',
        source: 'custom' as const,
        path: '/tmp/demo',
        hash: 'h1',
        content: options.loadedContent ?? '技能正文',
      }),
    } as unknown as SkillPackageProvider,
  })
  runtimes.push(runtime)
  return runtime
}

function makeGateway(db: WorkspaceDb, runtime: HarnessRuntime, llm: unknown) {
  return createAgentGateway(
    runtime,
    llm as never,
    { currentUserId: () => USER } as never,
    { write: vi.fn() },
    { db, broadcastStep: vi.fn() } as never,
  )
}

async function settled(executor: AgentExecutor, agentRunId: string) {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const snapshot = executor.getRun(agentRunId)
    if (snapshot.status !== 'queued' && snapshot.status !== 'running') return snapshot
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error('agent run did not settle')
}

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.dispose()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('1093 I-05 规划工具与规划态只读', () => {
  it('enter_plan 进入规划态，skill_load 仍可读', async () => {
    const db = open()
    const runtime = makeRuntime(db)
    const gateway = makeGateway(db, runtime, llmWith([]))
    const token = { signal: new AbortController().signal, sessionId: SESSION, agentRunId: 'run-enter' }

    const entered = await gateway.callTool('enter_plan', {}, token)
    await expect(entered.wait()).resolves.toMatchObject({ status: 'succeeded', images: [] })
    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBe('planning')

    const loaded = await gateway.callTool('skill_load', { name: 'demo' }, token)
    await expect(loaded.wait()).resolves.toMatchObject({ status: 'succeeded', content: '技能正文' })
    // 技能装载自己走管道（tool/call + tool/result）并落 `skill/load`；规划态不拦它。
    const kinds = db.listSessionEvents(USER, SESSION).map((event) => event.kind)
    expect(kinds[0]).toBe('plan/mode')
    expect(kinds).toContain('skill/load')
  })

  it('规划态图像工具被策略拒绝：原因可见、只有 tool/call 与拒绝审批，没有 tool/result', async () => {
    const db = open()
    const observed: ToolPipelineEvent[] = []
    const runtime = makeRuntime(db, {
      events: (event) => {
        observed.push(event)
        appendToolObservation(db, USER, event, { sessionId: SESSION })
      },
    })
    const gateway = makeGateway(db, runtime, llmWith([]))
    const token = { signal: new AbortController().signal, sessionId: SESSION, agentRunId: 'run-deny' }
    await gateway.callTool('enter_plan', {}, token)

    await expect(gateway.callTool('image.t2i', { prompt: 'a' }, token)).rejects.toThrow(
      '规划态只读：只允许读取技能与改写/评审计划',
    )

    const kinds = db.listSessionEvents(USER, SESSION).map((event) => event.kind)
    expect(kinds).toEqual(['plan/mode', 'tool/call'])
    expect(observed.map((event) => event.kind)).toEqual(['tool/call', 'tool/approval'])
    expect(observed[1]!.payload).toMatchObject({
      decision: 'deny',
      reason: '规划态只读：只允许读取技能与改写/评审计划',
    })
  })

  it('exit_plan_mode 写入 plan/todo/mode 并立即收口循环（后续调用不执行）', async () => {
    const db = open()
    const runtime = makeRuntime(db)
    const llm = llmWith([
      '{"calls":[{"tool":"enter_plan","args":{}}]}',
      '{"calls":[{"tool":"exit_plan_mode","args":{"plan":"# 海报计划\\n- [ ] 收集参考\\n- [x] 定色调"}}]}',
      '{"calls":[{"tool":"image.t2i","args":{"prompt":"不该执行"}}]}',
    ])
    const gateway = makeGateway(db, runtime, llm)
    const registry = new AgentRegistry()
    registry.registerSource({ list: () => [makePreset()] })
    const executor = new AgentExecutor({ gateway, registry, policy: { assertCanRun() {} } })

    const run = executor.run(
      { presetId: 'agent-plan', input: { mode: 'create', instruction: '先做计划', sessionId: SESSION } },
      'desktop',
    )
    const final = await settled(executor, run.agentRunId)
    expect(final.status).toBe('succeeded')

    const events = db.listSessionEvents(USER, SESSION)
    expect(events.map((event) => event.kind)).toEqual(['plan/mode', 'plan/set', 'todo/write', 'plan/mode'])
    const projection = db.projectSession(USER, SESSION)
    expect(projection.plan).toMatchObject({ title: '海报计划', review: 'pending', planning: false })
    expect(projection.todo.items.map((item) => ({ key: item.key, done: item.done }))).toEqual([
      { key: 'item-1', done: false },
      { key: 'item-2', done: true },
    ])
    // 立即收口：第三轮回复（图像调用）从未被请求，也没有落任何工具事件。
    expect(llm.calls).toBe(2)
    expect(events.some((event) => event.kind === 'tool/call')).toBe(false)
  })

  it('缺标题的 exit_plan_mode 以 invalid_arguments 失败，不写半成品事件', async () => {
    const db = open()
    const runtime = makeRuntime(db)
    const gateway = makeGateway(db, runtime, llmWith([]))
    const token = { signal: new AbortController().signal, sessionId: SESSION, agentRunId: 'run-bad-exit' }
    await gateway.callTool('enter_plan', {}, token)
    const before = db.listSessionEvents(USER, SESSION).length

    await expect(gateway.callTool('exit_plan_mode', { plan: '没有标题的正文' }, token)).rejects.toMatchObject({
      code: 'invalid_arguments',
      message: expect.stringContaining('标题'),
    })
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(before)
    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBe('planning')
  })

  it('exit_plan_mode 只在规划态可用：未知/待评审/已批准相位一律拒绝且零事件增长', async () => {
    const db = open()
    const runtime = makeRuntime(db)
    const gateway = makeGateway(db, runtime, llmWith([]))
    const token = { signal: new AbortController().signal, sessionId: SESSION, agentRunId: 'run-exit-guard' }
    const rejected = { code: 'invalid_arguments', message: expect.stringContaining('只在规划态可提交计划') }

    // 未先 enter：未知态直接提交被拒，事件表仍为空、投影仍是 unknown。
    await expect(
      gateway.callTool('exit_plan_mode', { plan: '# 计划\n- [ ] 步骤' }, token),
    ).rejects.toMatchObject(rejected)
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(0)
    expect(db.projectSession(USER, SESSION).plan.known).toBe(false)
    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBeNull()

    // 待评审相位（IPC 路径写入）：exit 被拒，事件不增长、相位不变。
    applySessionPlanAction(db, USER, { sessionId: SESSION, action: 'enter' }, { runId: 'run-ipc' })
    applySessionPlanAction(
      db,
      USER,
      { sessionId: SESSION, action: 'submit', body: '# 计划\n- [ ] 步骤' },
      { runId: 'run-ipc' },
    )
    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBe('review')
    const reviewEvents = db.listSessionEvents(USER, SESSION).length
    await expect(
      gateway.callTool('exit_plan_mode', { plan: '# 另一版计划\n- [ ] 步骤' }, token),
    ).rejects.toMatchObject(rejected)
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(reviewEvents)
    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBe('review')

    // 已批准（锁定）相位：同样拒绝。
    applySessionPlanAction(db, USER, { sessionId: SESSION, action: 'approve' }, { runId: 'run-ipc' })
    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBe('locked')
    const lockedEvents = db.listSessionEvents(USER, SESSION).length
    await expect(
      gateway.callTool('exit_plan_mode', { plan: '# 第三版计划\n- [ ] 步骤' }, token),
    ).rejects.toMatchObject(rejected)
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(lockedEvents)
    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBe('locked')
  })
})

/**
 * 1097 L2-②（已授权 2026-12-09）：档位解析出的策略覆盖经 `callTool` token 进**同一条管道**，
 * 并复核红线 R-07——规划态的 `deny` 由 `planReadOnly()` 现取现改写，压过任何档位（含 full-access）。
 *
 * 这三例都跑真实 `HarnessRuntime` + `WorkspaceDb`，不 mock 判定核：证明的是接线后
 * 「界面能选 = 判定核认账」，以及「没带字段时行为与接线前逐事件一致」。
 */
describe('1097 L2-② 档位策略进管道与 R-07 优先级', () => {
  function observing(db: WorkspaceDb) {
    const observed: ToolPipelineEvent[] = []
    const runtime = makeRuntime(db, {
      events: (event) => {
        observed.push(event)
        appendToolObservation(db, USER, event, { sessionId: SESSION })
      },
    })
    return { observed, gateway: makeGateway(db, runtime, llmWith([])) }
  }

  it('非规划态 + 覆盖 `allow`：声明 ask 的图像工具不再弹审批，直接执行', async () => {
    const db = open()
    const { observed, gateway } = observing(db)
    const invocation = await gateway.callTool('image.t2i', { prompt: 'a' }, {
      signal: new AbortController().signal,
      sessionId: SESSION,
      agentRunId: 'run-tier-allow',
      policyOverride: 'allow',
      policyReason: 'auth.tier.full-access',
    })
    await expect(invocation.wait()).resolves.toMatchObject({ status: 'succeeded' })
    expect(observed.map((event) => event.kind)).toEqual(['tool/call', 'tool/result'])
  })

  it('非规划态 + 不带策略字段：仍按工具声明弹审批（未接线 = 行为零变化）', async () => {
    const db = open()
    const { observed, gateway } = observing(db)
    const invocation = await gateway.callTool('image.t2i', { prompt: 'a' }, {
      signal: new AbortController().signal,
      sessionId: SESSION,
      agentRunId: 'run-tier-none',
    })
    await expect(invocation.wait()).resolves.toMatchObject({ status: 'succeeded' })
    expect(observed.map((event) => event.kind)).toEqual(['tool/call', 'tool/approval', 'tool/result'])
    expect(observed[1]?.payload).toMatchObject({ decision: 'allowed-once', policy: 'ask' })
  })

  it('规划态 + 覆盖 `allow`：仍被改写为 `deny`，拒绝原因取规划态那句（R-07 压过档位）', async () => {
    const db = open()
    const { observed, gateway } = observing(db)
    const base = { signal: new AbortController().signal, sessionId: SESSION, agentRunId: 'run-tier-plan' }
    await gateway.callTool('enter_plan', {}, base)
    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBe('planning')

    await expect(
      gateway.callTool('image.t2i', { prompt: 'a' }, {
        ...base,
        agentRunId: 'run-tier-plan-2',
        policyOverride: 'allow',
        policyReason: 'auth.tier.full-access',
      }),
    ).rejects.toThrow('规划态只读：只允许读取技能与改写/评审计划')
    expect(observed.map((event) => event.kind)).toEqual(['tool/call', 'tool/approval'])
    expect(observed[1]?.payload).toMatchObject({
      decision: 'deny',
      reason: '规划态只读：只允许读取技能与改写/评审计划',
    })
    // `plan/mode` 是会话事件、不是管道事件：相位与拒绝都可在事件谱上复盘
    const kinds = db.listSessionEvents(USER, SESSION).map((event) => event.kind)
    expect(kinds[0]).toBe('plan/mode')
    expect(kinds).toEqual(['plan/mode', 'tool/call'])
    expect(kinds).not.toContain('tool/result')
  })
})

/**
 * 1097 第 13 轮 V5-05 接线用证：**工作台提交的那次运行**带来的档位 → 工具审批次数（逐档差异）。
 *
 * 这条链共五段：`services/agents.ts` 的 `startAgentRun` 载荷 → `host/src/main/bindings/ipc/agent-ipc.ts`
 * 的 `runPolicyOf` → `packages/harness-agent/src/executor.ts` 的 `record.policy` →
 * `packages/harness-agent/src/loop.ts` 的调用 token → `host/src/main/harness-agent-host.ts` 的
 * `invokeRuntime` context。前三段此前只在各自的边界单测里被切开验（`agent-ipc` 验到执行器第三参、
 * `auth-tier-run-payload` 验到载荷字段），而 `harness-agent-host` 侧的两例只从 `gateway.callTool`
 * **直调**进入——不经执行器、不经自主循环 ⇒ 「提交的那次运行」到判定核之间从来没有一条端到端判据，
 * V5-05 就是这么留下的。本块跑真实 `AgentExecutor` + 循环 + 网关 + 管道，唯一替身是审批应答面。
 *
 * 判据一律是**问了几次**而不是 reason：管道 ask 分支的 `reason` 恒为 `policy.ask`
 * （`tool-pipeline.ts` 里那枚串与覆盖值无关），所以「档位有没有进管道」在 reason 面上不可见。
 * 应答一律取 `allowed-session`——这是三档唯一都能消费、又能把差异折成次数的决策值
 * （`allowed-once` 下默认档与 `ask` 档都是问两次，分不开）。闭集仍五枚，本块不新增第六值。
 */
describe('1097 V5-05 提交档位经执行器与循环进管道', () => {
  /** 一轮两枚 `image.t2i` 调用（该工具在 `packages/harness-tool/src/tools.ts` 声明 `policy:'ask'`），第二轮空载收口 */
  const TWO_CALLS = [
    '{"calls":[{"tool":"image.t2i","args":{"prompt":"a"}},{"tool":"image.t2i","args":{"prompt":"b"}}]}',
    '{"calls":[]}',
  ]

  function submitRun(policy?: { policyOverride?: 'allow' | 'ask' | 'deny'; policyReason?: string }) {
    const db = open()
    const observed: ToolPipelineEvent[] = []
    const asked: string[] = []
    const runtime = makeRuntime(db, {
      events: (event) => {
        observed.push(event)
        appendToolObservation(db, USER, event, { sessionId: SESSION })
      },
      confirm: async () => {
        asked.push('ask')
        return 'allowed-session'
      },
    })
    const gateway = makeGateway(db, runtime, llmWith(TWO_CALLS))
    const registry = new AgentRegistry()
    registry.registerSource({ list: () => [makePreset()] })
    const executor = new AgentExecutor({ gateway, registry, policy: { assertCanRun() {} } })
    const run = executor.run(
      { presetId: 'agent-plan', input: { mode: 'create', instruction: '出两张图', sessionId: SESSION } },
      'desktop',
      policy,
    )
    return { asked, db, executor, observed, run }
  }

  it('不带策略字段（内置默认档 `policy:null` 的产物）：两枚调用只问 1 次——会话级放行在第二次生效', async () => {
    const { asked, executor, observed, run } = submitRun()
    const final = await settled(executor, run.agentRunId)
    expect(final.status).toBe('succeeded')
    expect(asked).toHaveLength(1)
    expect(observed.map((event) => event.kind)).toEqual([
      'tool/call',
      'tool/approval',
      'tool/result',
      'tool/call',
      'tool/result',
    ])
  })

  it('覆盖 `ask`（每次都问档）：同工具第二次照问——判定核不消费会话级放行', async () => {
    const { asked, executor, observed, run } = submitRun({
      policyOverride: 'ask',
      policyReason: 'auth.tier.ask-every-time',
    })
    const final = await settled(executor, run.agentRunId)
    expect(final.status).toBe('succeeded')
    expect(asked).toHaveLength(2)
    expect(observed.filter((event) => event.kind === 'tool/approval')).toHaveLength(2)
    expect(observed.filter((event) => event.kind === 'tool/result')).toHaveLength(2)
  })

  it('覆盖 `allow`（完全访问档）：审批零次，两枚调用直接执行（0 张工具审批框）', async () => {
    const { asked, executor, observed, run } = submitRun({
      policyOverride: 'allow',
      policyReason: 'auth.tier.full-access',
    })
    const final = await settled(executor, run.agentRunId)
    expect(final.status).toBe('succeeded')
    expect(asked).toHaveLength(0)
    expect(observed.some((event) => event.kind === 'tool/approval')).toBe(false)
    expect(observed.map((event) => event.kind)).toEqual([
      'tool/call',
      'tool/result',
      'tool/call',
      'tool/result',
    ])
  })

  it('R-07 不挂：规划态 + 覆盖 `allow` 仍被 `planReadOnly()` 改写成 deny（审批零次、零 tool/result、运行不以 succeeded 收口）', async () => {
    const db = open()
    const observed: ToolPipelineEvent[] = []
    const asked: string[] = []
    const runtime = makeRuntime(db, {
      events: (event) => {
        observed.push(event)
        appendToolObservation(db, USER, event, { sessionId: SESSION })
      },
      confirm: async () => {
        asked.push('ask')
        return 'allowed-session'
      },
    })
    const gateway = makeGateway(
      db,
      runtime,
      llmWith([
        '{"calls":[{"tool":"enter_plan","args":{}}]}',
        '{"calls":[{"tool":"image.t2i","args":{"prompt":"规划态里不该执行"}}]}',
        '{"calls":[]}',
      ]),
    )
    const registry = new AgentRegistry()
    registry.registerSource({ list: () => [makePreset()] })
    const executor = new AgentExecutor({ gateway, registry, policy: { assertCanRun() {} } })
    const run = executor.run(
      { presetId: 'agent-plan', input: { mode: 'create', instruction: '先做计划', sessionId: SESSION } },
      'desktop',
      { policyOverride: 'allow', policyReason: 'auth.tier.full-access' },
    )
    const final = await settled(executor, run.agentRunId)

    expect(sessionPlanPhaseOf(db.projectSession(USER, SESSION).plan)).toBe('planning')
    expect(final.status).not.toBe('succeeded')
    // 拒绝来自 `planReadOnly()` 的 deny，不是审批：ask 面一次都没被问到
    expect(asked).toHaveLength(0)
    expect(observed.filter((event) => event.kind === 'tool/result')).toHaveLength(0)
    expect(observed.map((event) => event.payload)).toContainEqual({
      callId: expect.any(String),
      decision: 'deny',
      policy: 'ask',
      reason: '规划态只读：只允许读取技能与改写/评审计划',
    })
  })
})
