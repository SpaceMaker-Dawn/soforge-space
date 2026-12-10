import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
}))

import { createAgentGateway } from '@host/main/harness-agent-host'
import {
  BuiltinSkillSource,
  CustomSkillSource,
  HarnessRuntime,
  HarnessSkillCatalog,
  type HarnessAuditEntry,
  type ToolApprovalOutcome,
} from '@soforge/harness-runtime'
import type { SkillPackageProvider } from '@soforge/harness-skill'

/**
 * 1097 第 20 轮（R2 修复）：装载支的**档位挂载点**。
 *
 * 前一批（18b）把 `policyOverride`/`policyReason` 的透传与 `consent` 端口补在了运行时侧
 * （`packages/harness-runtime/src/runtime.ts` 的 `loadSkill`），并把拒绝留痕并轨；但应用链唯一
 * 的生产调用点——`host/src/main/harness-agent-host.ts` 的 `skill_load` 分支——当时只组了
 * `client/signal/sessionId/agentRunId`，档位两枚没递进去 ⇒ 已签口径「最严档也要问技能装载」
 * 在应用链上是空的，只有直接调 `runtime.loadSkill` 的用例是绿的（典型的「写了但没挂上」）。
 *
 * 本文件的分层因此是刻意的：
 * - **形制层（假 runtime）**：证明网关确实把 `token` 的档位覆盖并进 `loadSkill` 的 context，
 *   含「缺省 = 两枚键都不存在」的反证（防出现半个覆盖）。
 * - **效力层（真 runtime + 真管道 + 假应答面）**：证明挂上之后判定核真的按档位分叉——
 *   `ask` 真的问一次、拒绝真的落 `denied` 行、`allow` 与缺省真的不问。
 *   效力层入口是 `gateway.callTool`，不是运行时直调，所以它同时充当装配锁（撤掉挂载点即转红）。
 *
 * 语义边界（Leader 已拍）：装载支**不**进 `planReadOnly()`。规划态今天允许装载，且装载只读
 * `SKILL.md` 正文、不执行不写盘；叠 `deny` 等于静默扩大 R-07 的语义面并把「带技能的计划」做坏。
 */

const packageBody = {
  id: 'demo',
  name: 'Demo',
  source: 'custom' as const,
  path: '/tmp/demo',
  hash: 'h1',
  content: 'body',
}

const runtimes: HarnessRuntime[] = []
afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.dispose()
})

const token = () => ({ signal: new AbortController().signal, sessionId: 'session-load' })

/** 真 runtime：装载走完整管道（policy → approval → execute），应答面/事件/审计都是生产实现 */
function liveGateway(options: {
  confirm: (request: never) => Promise<ToolApprovalOutcome>
  audit: HarnessAuditEntry[]
  kinds?: string[]
}) {
  const db = { listSkills: () => [], listCustomSkills: () => [] }
  const catalog = new HarnessSkillCatalog({
    currentUserId: () => 'user-1',
    requireAccess: (ownerId: string) => ({ userId: ownerId }),
  })
  catalog.registerSource(new BuiltinSkillSource(db as never))
  catalog.registerSource(new CustomSkillSource(db as never))
  const runtime = new HarnessRuntime({
    catalog,
    comfy: {} as never,
    store: {
      audit: (entry: HarnessAuditEntry) => options.audit.push(entry),
      auditRequired: (entry: HarnessAuditEntry) => options.audit.push(entry),
    },
    endpoint: () => 'http://127.0.0.1:8188',
    confirm: options.confirm,
    skillPackages: { load: () => packageBody } as unknown as SkillPackageProvider,
    ...(options.kinds ? { events: (event: { kind: string }) => options.kinds?.push(event.kind) } : {}),
  })
  runtimes.push(runtime)
  return createAgentGateway(
    runtime,
    {} as never,
    { currentUserId: () => 'user-1' } as never,
    { write: (entry: HarnessAuditEntry) => options.audit.push(entry) },
    { db: { projectSession: () => ({ plan: { known: false } }) }, broadcastStep: vi.fn() } as never,
  )
}

/** 假 runtime：只捕获 `loadSkill` 收到的 context，不参与判定 */
function captureGateway() {
  const seen: Record<string, unknown>[] = []
  const runtime = {
    loadSkill: async (_args: unknown, context: Record<string, unknown>) => {
      seen.push(context)
      return packageBody
    },
  } as never
  return { seen, gateway: createAgentGateway(runtime, {} as never, { currentUserId: () => 'user-1' } as never, { write: () => {} }, { db: { projectSession: () => ({ plan: { known: false } }) }, broadcastStep: vi.fn() } as never) }
}

describe('装载支的档位形制：网关把覆盖并进 loadSkill 的 context（1097 第 20 轮 R2）', () => {
  it('注入 ask ⇒ loadSkill 收到 policyOverride:ask，policyReason 同行带过', async () => {
    const { seen, gateway } = captureGateway()
    await gateway.callTool('skill_load', { name: 'demo' }, {
      ...token(),
      policyOverride: 'ask',
      policyReason: 'tier:ask-every-time',
    })
    expect(seen[0]).toMatchObject({
      client: 'agent',
      sessionId: 'session-load',
      policyOverride: 'ask',
      policyReason: 'tier:ask-every-time',
    })
  })

  it('注入 allow ⇒ loadSkill 收到 policyOverride:allow', async () => {
    const { seen, gateway } = captureGateway()
    await gateway.callTool('skill_load', { name: 'demo' }, { ...token(), policyOverride: 'allow' })
    expect(seen[0]?.policyOverride).toBe('allow')
  })

  it('缺省 ⇒ 档位两枚键都不存在（零注入，与接线前逐字同形）', async () => {
    const { seen, gateway } = captureGateway()
    await gateway.callTool('skill_load', { name: 'demo' }, token())
    const carried = Object.keys(seen[0] ?? {}).filter((key) => key.startsWith('policy'))
    expect(carried).toEqual([])
    expect(seen[0]?.client).toBe('agent')
  })
})

describe('装载支的档位效力：真管道下最严档真的问，其余两形制真的不问', () => {
  it('ask 档经网关装载弹一次确认：应答面被调、审批事件落一枚、审计记 allowed', async () => {
    const audit: HarnessAuditEntry[] = []
    const kinds: string[] = []
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const gateway = liveGateway({ confirm, audit, kinds })

    const invocation = await gateway.callTool('skill_load', { name: 'demo' }, { ...token(), policyOverride: 'ask' })
    const outcome = await invocation.wait()
    expect(outcome.status).toBe('succeeded')
    expect(outcome.content).toBe(packageBody.content)
    expect(confirm, '装载挂上档位后必须被问一次').toHaveBeenCalledTimes(1)
    expect(kinds.filter((kind) => kind === 'tool/approval')).toHaveLength(1)
    expect(audit.filter((entry) => entry.tool === 'skills.load' && entry.confirmation === 'allowed')).toHaveLength(1)
  })

  it('ask 档应答拒绝 ⇒ 抛 TOOL_APPROVAL_REJECTED，审计只留一行 denied（无硬编 allowed）', async () => {
    const audit: HarnessAuditEntry[] = []
    const gateway = liveGateway({ confirm: async () => 'rejected' as ToolApprovalOutcome, audit })
    await expect(
      gateway.callTool('skill_load', { name: 'demo' }, { ...token(), policyOverride: 'ask' }),
    ).rejects.toMatchObject({ code: 'TOOL_APPROVAL_REJECTED' })
    const rows = audit.filter((entry) => entry.tool === 'skills.load')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ confirmation: 'denied', skillId: 'demo', client: 'agent' })
  })

  it('allow 档与缺省档都不问自走（SKILL_LOAD_TOOL 声明值仍是 allow）', async () => {
    const audit: HarnessAuditEntry[] = []
    const confirm = vi.fn(async () => 'rejected' as ToolApprovalOutcome)
    const gateway = liveGateway({ confirm, audit })
    const allowed = await gateway.callTool('skill_load', { name: 'demo' }, {
      ...token(),
      policyOverride: 'allow',
      policyReason: 'tier:full-access',
    })
    expect((await allowed.wait()).status).toBe('succeeded')
    const quiet = await gateway.callTool('skill_load', { name: 'demo' }, token())
    expect((await quiet.wait()).status).toBe('succeeded')
    expect(confirm, '免应答与零注入都不该进应答面（进了就说明档位被写成 ask）').not.toHaveBeenCalled()
  })
})
