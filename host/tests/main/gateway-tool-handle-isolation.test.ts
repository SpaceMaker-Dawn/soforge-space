import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
}))

import { createAgentGateway } from '@host/main/harness-agent-host'
import type { AgentGateway } from '@soforge/harness-agent'
import {
  BuiltinSkillSource,
  CustomSkillSource,
  HarnessRuntime,
  HarnessSkillCatalog,
  type HarnessComfyGateway,
  type ToolApprovalOutcome,
} from '@soforge/harness-runtime'
import type { ComfyEvent } from '@desktop/shared/ipc'

/**
 * 1093 I-02b：执行面持有面放宽后的封闭性断言。
 *
 * 放宽的是**工具调用**（`callTool`），不是凭据面：接口面与生产构造面都必须是 9 枚闭集，
 * 且仍无 `secrets` / `store` / `comfy` / `llm` 句柄；`callTool` 的调用必须真的从
 * `ToolExecutionPipeline` 进入（审批拒绝即 `TOOL_APPROVAL_REJECTED`，不直调成功）。
 */

const EXPECTED_KEYS = [
  'audit',
  'callTool',
  'completeText',
  'currentUser',
  'invokeSkill',
  'onStep',
  'persistRun',
  'persistStep',
  'readArtifact',
] as const

type ExpectedKey = (typeof EXPECTED_KEYS)[number]
type MissingKey = Exclude<ExpectedKey, keyof AgentGateway>
type ExtraKey = Exclude<keyof AgentGateway, ExpectedKey>
type ForbiddenHandle = Extract<keyof AgentGateway, 'store' | 'secrets' | 'comfy' | 'llm' | 'ctx'>

// 编译期闭集：多一枚或少一枚都会在该赋值处失败。
const missingKeys: never[] = [] as MissingKey[]
const extraKeys: never[] = [] as ExtraKey[]
const forbiddenHandles: never[] = [] as ForbiddenHandle[]

class FakeComfy implements HarnessComfyGateway {
  queueCalls: unknown[] = []

  configure(endpoint: string): string { return endpoint }
  async probe(): Promise<{ online: boolean; latencyMs: number }> {
    return { online: true, latencyMs: 1 }
  }
  async upload() {
    return { filename: 'uploaded.png', subfolder: '', type: 'input' }
  }
  async connect(): Promise<void> {}
  async queue(_endpoint: string, workflow: unknown): Promise<{ promptId: string; number: number }> {
    this.queueCalls.push(workflow)
    return { promptId: 'prompt-1', number: 1 }
  }
  disconnect(): void {}
  async stop(): Promise<{ interrupted: boolean; removed: boolean }> {
    return { interrupted: true, removed: true }
  }
  async history(): Promise<unknown> {
    return {}
  }
  async readImage(): Promise<ArrayBuffer> {
    return new Uint8Array([1]).buffer
  }
  onEvent(_listener: (event: ComfyEvent) => void): () => void {
    return () => {}
  }
}

const runtimes: HarnessRuntime[] = []

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.dispose()
})

describe('执行面工具持有面（1093 I-02b）', () => {
  it('接口面与生产构造面同为 9 枚闭集，无 secrets/store/comfy/llm 句柄', () => {
    expect(missingKeys).toEqual([])
    expect(extraKeys).toEqual([])
    expect(forbiddenHandles).toEqual([])

    const gateway = createAgentGateway(
      {} as never,
      {} as never,
      {} as never,
      { write: vi.fn() },
      {} as never,
    )
    expect(Object.keys(gateway).sort()).toEqual([...EXPECTED_KEYS])
    for (const forbidden of ['store', 'secrets', 'comfy', 'llm', 'ctx']) {
      expect(gateway).not.toHaveProperty(forbidden)
    }
  })

  it('callTool 走工具管道：审批拒绝返回 TOOL_APPROVAL_REJECTED，且未提交执行', async () => {
    const comfy = new FakeComfy()
    const db = { listSkills: () => [], listCustomSkills: () => [] }
    const catalog = new HarnessSkillCatalog({
      currentUserId: () => 'user-1',
      requireAccess: (ownerId) => ({ userId: ownerId }),
    })
    catalog.registerSource(new BuiltinSkillSource(db))
    catalog.registerSource(new CustomSkillSource(db))
    const runtime = new HarnessRuntime({
      catalog,
      comfy,
      store: { audit: () => {}, auditRequired: () => {} },
      endpoint: () => 'http://127.0.0.1:8188',
      confirm: async () => 'rejected' as ToolApprovalOutcome,
    })
    runtimes.push(runtime)
    const gateway = createAgentGateway(
      runtime,
      {} as never,
      { currentUserId: () => 'user-1' } as never,
      { write: vi.fn() },
      // 1093 I-05：`callTool` 进入管道前要经 `deps.db.projectSession` 判规划态；
      // 未知态（无事件）不加 deny 覆盖，仍由工具自身的 ask 策略走到人工拒绝。
      { db: { projectSession: () => ({ plan: { known: false } }) }, broadcastStep: vi.fn() } as never,
    )

    await expect(
      gateway.callTool(
        'image.t2i',
        { prompt: '管道校验' },
        { signal: new AbortController().signal, sessionId: 'session-1' },
      ),
    ).rejects.toMatchObject({ name: 'HarnessToolError', code: 'TOOL_APPROVAL_REJECTED' })
    expect(comfy.queueCalls).toHaveLength(0)
  })

  it('agentCallable=false 的技能在 callTool 入口被拒（1087 I-02 迁到宿主边界）', async () => {
    const comfy = new FakeComfy()
    const db = { listSkills: () => [], listCustomSkills: () => [] }
    const catalog = new HarnessSkillCatalog({
      currentUserId: () => 'user-1',
      requireAccess: (ownerId) => ({ userId: ownerId }),
    })
    catalog.registerSource(new BuiltinSkillSource(db))
    catalog.registerSource(new CustomSkillSource(db))
    const runtime = new HarnessRuntime({
      catalog,
      comfy,
      store: { audit: () => {}, auditRequired: () => {} },
      endpoint: () => 'http://127.0.0.1:8188',
      confirm: async () => 'approved' as ToolApprovalOutcome,
    })
    runtimes.push(runtime)
    const gateway = createAgentGateway(
      runtime,
      {} as never,
      { currentUserId: () => 'user-1' } as never,
      { write: vi.fn() },
      { db: { projectSession: () => ({ plan: { known: false } }) }, broadcastStep: vi.fn() } as never,
    )

    await expect(
      gateway.callTool(
        'image.archive',
        { prompt: '归档' },
        { signal: new AbortController().signal, sessionId: 'session-1' },
      ),
    ).rejects.toMatchObject({ name: 'AgentError', code: 'invalid_arguments' })
    expect(comfy.queueCalls).toHaveLength(0)
  })
})
