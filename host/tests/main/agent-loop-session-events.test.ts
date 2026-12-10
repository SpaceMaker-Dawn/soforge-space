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
import { WorkspaceDb } from '@host/main/workspace-db'
import type { WorkspaceKeyProtector } from '@host/main/workspace-snapshot'

/**
 * 1093 I-04 机械判据（宿主半段）：
 *
 * - 自主循环一轮 N 个调用，经真实 `HarnessRuntime` 工具管道后在 `session_events`
 *   留下 N 对 `tool/call` + `tool/result`（按调用顺序）；
 * - `skill_load` 从 `AgentGateway.callTool` 进入 `runtime.loadSkill`，返回正文而不是绕过管道。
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
    return {
      'prompt-1': {
        outputs: { '461': { images: [{ filename: 'result.png', subfolder: '', type: 'output' }] } },
      },
    }
  }
  async readImage(): Promise<ArrayBuffer> {
    return new Uint8Array([137, 80, 78, 71]).buffer
  }
  onEvent(_listener: (event: ComfyEvent) => void): () => void {
    return () => {}
  }
}

const USER = 'user-1'
const SESSION = '01K000000000000000000000L1'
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
    title: '自主循环会话',
    cover: null,
    imageCount: 0,
    messages: [{ kind: 'user', id: 'msg-1', text: '出两张图', time: '10:00' }],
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
      presetId: 'agent-loop',
      name: '循环测试智能体',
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
  const dataDir = join(mkdtempSync(join(tmpdir(), 'sf-agent-loop-')), 'data')
  roots.push(dataDir)
  const db = new WorkspaceDb(dataDir, testKeyProtector)
  db.putSession(USER, makeSession())
  return db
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
  for (const root of roots.splice(0)) rmSync(join(root, '..'), { recursive: true, force: true })
})

describe('自主循环的宿主落账（1093 I-04）', () => {
  it('一轮 N 个调用在 session_events 落成 N 对 tool/call + tool/result', async () => {
    const db = open()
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
      confirm: async () => 'allowed-once',
      events: (event: ToolPipelineEvent) => appendToolObservation(db, USER, event, { sessionId: SESSION }),
    })
    runtimes.push(runtime)
    const gateway = createAgentGateway(
      runtime,
      llmWith([
        '{"calls":[{"tool":"image.t2i","args":{"prompt":"a"}},{"tool":"image.t2i","args":{"prompt":"b"}}]}',
        '{"calls":[]}',
      ]) as never,
      { currentUserId: () => USER } as never,
      { write: vi.fn() },
      { db, broadcastStep: vi.fn() } as never,
    )
    const registry = new AgentRegistry()
    registry.registerSource({ list: () => [makePreset()] })
    const executor = new AgentExecutor({ gateway, registry, policy: { assertCanRun() {} } })

    const run = executor.run(
      { presetId: 'agent-loop', input: { mode: 'create', instruction: '出两张图', sessionId: SESSION } },
      'desktop',
    )
    const final = await settled(executor, run.agentRunId)
    expect(final.status).toBe('succeeded')

    const observed = db
      .listSessionEvents(USER, SESSION)
      .filter((event) => event.kind === 'tool/call' || event.kind === 'tool/result')
    expect(observed.map((event) => event.kind)).toEqual([
      'tool/call',
      'tool/result',
      'tool/call',
      'tool/result',
    ])
    const callIds = observed.map((event) => (event.payload as { callId?: string }).callId)
    expect(callIds[0]).toBe(callIds[1])
    expect(callIds[2]).toBe(callIds[3])
    expect(callIds[0]).not.toBe(callIds[2])
  })

  it('skill_load 从 AgentGateway.callTool 进入 runtime.loadSkill 并返回正文', async () => {
    const db = open()
    const catalog = new HarnessSkillCatalog({
      currentUserId: () => USER,
      requireAccess: (ownerId) => ({ userId: ownerId }),
    })
    catalog.registerSource(new BuiltinSkillSource(db))
    catalog.registerSource(new CustomSkillSource(db))
    const loaded = {
      id: 'demo',
      name: 'Demo',
      source: 'custom' as const,
      path: '/tmp/demo',
      hash: 'h1',
      content: '技能正文',
    }
    const runtime = new HarnessRuntime({
      catalog,
      comfy: new FakeComfy(),
      store: { audit: () => {}, auditRequired: () => {} },
      endpoint: () => 'http://127.0.0.1:8188',
      confirm: async () => 'allowed-once',
      skillPackages: { load: () => loaded } as unknown as SkillPackageProvider,
    })
    runtimes.push(runtime)
    const gateway = createAgentGateway(
      runtime,
      llmWith([]) as never,
      { currentUserId: () => USER } as never,
      { write: vi.fn() },
      { db, broadcastStep: vi.fn() } as never,
    )

    const invocation = await gateway.callTool(
      'skill_load',
      { name: 'demo' },
      { signal: new AbortController().signal, sessionId: SESSION, agentRunId: 'run-skill' },
    )
    expect(invocation.runId).toBe('skill:demo')
    await expect(invocation.wait()).resolves.toMatchObject({
      status: 'succeeded',
      content: '技能正文',
      images: [],
    })
  })
})
