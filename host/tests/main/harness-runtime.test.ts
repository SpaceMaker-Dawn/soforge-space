import { afterEach, describe, expect, it, vi } from 'vitest'
import { HarnessRuntime, type HarnessComfyGateway } from '@soforge/harness-runtime'
import { imageTool } from '@soforge/harness-tool'
import { BuiltinSkillSource, CustomSkillSource, HarnessSkillCatalog } from '@soforge/harness-runtime'
import { HarnessToolError, type HarnessAuditEntry, type HarnessRunSnapshot } from '@soforge/harness-runtime'
import type { ToolApprovalOutcome, ToolEventSink } from '@soforge/harness-runtime'
import type { SkillPackageProvider } from '@soforge/harness-skill'
import type { ComfyEvent } from '@desktop/shared/ipc'

class FakeComfy implements HarnessComfyGateway {
  online = true
  probeCalls = 0
  uploadCalls: Array<{ filename: string; mimeType: string; bytes: ArrayBuffer }> = []
  queueCalls: Array<{ workflow: unknown; clientId: string }> = []
  stopCalls: string[] = []
  stopFailure: Error | null = null
  queueFailure: Error | null = null
  historyHandler: (() => Promise<unknown>) | null = null
  queueHandler: (() => void | Promise<void>) | null = null
  private readonly listeners = new Set<(event: ComfyEvent) => void>()

  configure(endpoint: string): string { return endpoint }
  async probe(): Promise<{ online: boolean; latencyMs: number }> {
    this.probeCalls += 1
    return { online: this.online, latencyMs: 1 }
  }
  async upload(_endpoint: string, filename: string, mimeType: string, bytes: ArrayBuffer) {
    this.uploadCalls.push({ filename, mimeType, bytes })
    return { filename: 'uploaded.png', subfolder: '', type: 'input' }
  }
  async connect(): Promise<void> {}
  async queue(_endpoint: string, workflow: unknown, clientId: string) {
    this.queueCalls.push({ workflow, clientId })
    await this.queueHandler?.()
    if (this.queueFailure) throw this.queueFailure
    return { promptId: 'prompt-1', number: 1 }
  }
  disconnect(): void {}
  async stop(_endpoint: string, promptId: string) {
    this.stopCalls.push(promptId)
    if (this.stopFailure) throw this.stopFailure
    return { interrupted: true, removed: true }
  }
  async history(): Promise<unknown> {
    if (this.historyHandler) return this.historyHandler()
    return {
      'prompt-1': {
        outputs: { '461': { images: [{ filename: 'result.png', subfolder: '', type: 'output' }] } },
      },
    }
  }
  async readImage(): Promise<ArrayBuffer> {
    return new Uint8Array([137, 80, 78, 71]).buffer
  }
  onEvent(listener: (event: ComfyEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  emit(event: ComfyEvent): void {
    for (const listener of this.listeners) listener(event)
  }
}

const runtimes: HarnessRuntime[] = []
const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1xkAAAAASUVORK5CYII='

function setup(options: {
  confirm?: () => Promise<ToolApprovalOutcome>
  comfy?: FakeComfy
  auditFailure?: boolean
  events?: ToolEventSink
  skillPackages?: SkillPackageProvider
} = {}) {
  let userId: string | null = 'user-1'
  let access = true
  const comfy = options.comfy ?? new FakeComfy()
  const audit: HarnessAuditEntry[] = []
  const catalog = new HarnessSkillCatalog({
    currentUserId: () => userId,
    requireAccess: (ownerId) => {
      if (!access) throw new Error('access denied')
      return { userId: ownerId }
    },
  })
  const db = { listSkills: () => [], listCustomSkills: () => [] }
  catalog.registerSource(new BuiltinSkillSource(db))
  catalog.registerSource(new CustomSkillSource(db))
  const runtime = new HarnessRuntime({
    catalog,
    comfy,
    store: {
      audit: (entry) => audit.push(entry),
      auditRequired: (entry) => {
        if (options.auditFailure) throw new Error('audit unavailable')
        audit.push(entry)
      },
    },
    endpoint: () => 'http://127.0.0.1:8188',
    confirm: options.confirm ?? (async () => 'allowed-once'),
    ...(options.events ? { events: options.events } : {}),
    ...(options.skillPackages ? { skillPackages: options.skillPackages } : {}),
  })
  runtimes.push(runtime)
  return {
    runtime,
    comfy,
    audit,
    catalog,
    setUser(value: string | null) { userId = value },
    setAccess(value: boolean) { access = value },
  }
}

function context() {
  return { client: 'test-harness', signal: new AbortController().signal }
}

async function waitForStatus(
  runtime: HarnessRuntime,
  runId: string,
  status: HarnessRunSnapshot['status'],
): Promise<HarnessRunSnapshot> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const snapshot = await runtime.getRun(runId, context())
    if (snapshot.status === status) return snapshot
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`Run did not reach ${status}`)
}

async function expectCode(operation: Promise<unknown>, code: string): Promise<void> {
  try {
    await operation
    throw new Error('Expected operation to fail')
  } catch (error) {
    expect(error).toBeInstanceOf(HarnessToolError)
    expect((error as HarnessToolError).code).toBe(code)
  }
}

afterEach(async () => {
  for (const runtime of runtimes.splice(0)) await runtime.dispose()
})

describe('HarnessRuntime', () => {
  it('returns a runId immediately and converges to images and artifact bytes', async () => {
    const { runtime, comfy, audit } = setup()
    const queued = await runtime.invoke({ skillId: 't2i', prompt: 'a hero', count: 1, seed: '42' }, context())
    expect(queued.status).toBe('queued')
    expect(queued.runId).toMatch(/^[0-9a-f-]{36}$/)

    const succeeded = await waitForStatus(runtime, queued.runId, 'succeeded')
    expect(succeeded.progress).toBe(100)
    expect(succeeded.images).toEqual([{
      index: 0,
      filename: 'result.png',
      subfolder: '',
      type: 'output',
      mimeType: 'image/png',
      url: `/artifacts/${queued.runId}/0`,
    }])
    expect(comfy.queueCalls).toHaveLength(1)
    expect(comfy.uploadCalls).toHaveLength(0)
    expect(await runtime.getArtifact(queued.runId, 0)).toEqual({
      bytes: new Uint8Array([137, 80, 78, 71]),
      mimeType: 'image/png',
    })
    expect(audit).toContainEqual(expect.objectContaining({
      runId: queued.runId,
      status: 'succeeded',
    }))
    expect(audit).toContainEqual(expect.objectContaining({
      skillId: 't2i',
      confirmation: 'allowed',
    }))
  })

  it('emits tool/call and tool/result with the caller sessionId for the host event sink', async () => {
    const seen: Array<{ kind: string; sessionId?: string }> = []
    const { runtime } = setup({
      events: (event, sinkContext) => seen.push({ kind: event.kind, sessionId: sinkContext.sessionId }),
    })
    const queued = await runtime.invoke(
      { skillId: 't2i', prompt: 'a hero' },
      { ...context(), sessionId: 'session-1' },
    )
    await waitForStatus(runtime, queued.runId, 'succeeded')
    expect(seen.map((item) => item.kind)).toEqual(['tool/call', 'tool/approval', 'tool/result'])
    expect(seen.every((item) => item.sessionId === 'session-1')).toBe(true)
  })

  it('skill_load 经工具管道返回正文，并写审计与 skill/load 事件', async () => {
    const seen: Array<{ kind: string; payload?: unknown }> = []
    const loaded = {
      id: 'demo',
      name: 'Demo',
      source: 'custom' as const,
      path: '/tmp/demo',
      hash: 'h1',
      content: 'body',
    }
    const skillPackages = { load: () => loaded } as unknown as SkillPackageProvider
    const { runtime, audit } = setup({
      skillPackages,
      events: (event) => seen.push({ kind: event.kind, payload: event.payload }),
    })
    const result = await runtime.loadSkill({ name: 'demo' }, { ...context(), sessionId: 'session-1' })
    expect(result).toEqual(loaded)
    expect(audit).toContainEqual(expect.objectContaining({
      tool: 'skills.load',
      skillId: 'demo',
      confirmation: 'allowed',
    }))
    expect(seen).toContainEqual({
      kind: 'skill/load',
      payload: { skillId: 'demo', source: 'custom', hash: 'h1', bytes: 4 },
    })
  })

  it('uploads every reference and queues the multi-reference edit workflow', async () => {
    const { runtime, comfy } = setup()
    const reference = {
      name: 'reference.png',
      mimeType: 'image/png',
      dataBase64: PNG_BASE64,
    }
    const queued = await runtime.invoke({
      skillId: 'edit',
      prompt: 'compose four references',
      references: [
        reference,
        { ...reference, name: 'reference-2.png' },
        { ...reference, name: 'reference-3.png' },
        { ...reference, name: 'reference-4.png' },
      ],
    }, context())
    await waitForStatus(runtime, queued.runId, 'succeeded')

    expect(comfy.uploadCalls).toHaveLength(4)
    const workflow = comfy.queueCalls[0]!.workflow as Record<
      string,
      { inputs: Record<string, unknown> }
    >
    expect(workflow['470']!.inputs.image).toBe('uploaded.png')
    expect(workflow['572']!.inputs.image).toBe('uploaded.png')
    expect(workflow['573']!.inputs.image).toBe('uploaded.png')
    expect(workflow['574']!.inputs.image).toBe('uploaded.png')
    expect(workflow['459:474']!.inputs).toMatchObject({
      'images.image_1': ['470', 0],
      'images.image_9': ['572', 0],
      'images.image_12': ['573', 0],
      'images.image_10': ['574', 0],
    })
  })

  it('aborts a pending native confirmation and releases the reserved slot', async () => {
    const confirm = vi.fn()
      .mockImplementationOnce(() => new Promise<ToolApprovalOutcome>(() => {}))
      .mockResolvedValue('allowed-once')
    const { runtime, comfy } = setup({ confirm })
    const controller = new AbortController()
    const pending = runtime.invoke({ skillId: 't2i', prompt: 'first' }, {
      client: 'test-harness',
      signal: controller.signal,
    })
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1))

    controller.abort()
    await expectCode(pending, 'execution_failed')

    const second = await runtime.invoke({ skillId: 't2i', prompt: 'second' }, context())
    await waitForStatus(runtime, second.runId, 'succeeded')
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(comfy.queueCalls).toHaveLength(1)
  })

  it('does not probe, upload or queue when native confirmation is denied', async () => {
    const { runtime, comfy } = setup({ confirm: async () => 'rejected' })
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero' }, context()), 'TOOL_APPROVAL_REJECTED')
    expect(comfy.probeCalls).toBe(0)
    expect(comfy.queueCalls).toHaveLength(0)
    expect(comfy.uploadCalls).toHaveLength(0)
  })

  it('fails closed when an allowed invocation cannot be audited', async () => {
    const { runtime, comfy } = setup({ auditFailure: true })
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero' }, context()), 'execution_failed')
    expect(comfy.probeCalls).toBe(0)
    expect(comfy.queueCalls).toHaveLength(0)
    expect(comfy.uploadCalls).toHaveLength(0)
  })

  it('requires fresh native confirmation for every invocation', async () => {
    const confirm = vi.fn(async () => 'allowed-once' as const)
    const { runtime } = setup({ confirm })
    const first = await runtime.invoke({ skillId: 't2i', prompt: 'first' }, context())
    await waitForStatus(runtime, first.runId, 'succeeded')
    const second = await runtime.invoke({ skillId: 't2i', prompt: 'second' }, context())
    await waitForStatus(runtime, second.runId, 'succeeded')

    expect(confirm).toHaveBeenCalledTimes(2)
  })

  it('rejects an offline engine before creating a task', async () => {
    const comfy = new FakeComfy()
    comfy.online = false
    const { runtime } = setup({ comfy })
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero' }, context()), 'engine_offline')
    expect(comfy.queueCalls).toHaveLength(0)
  })

  it.each(['account', 'license'] as const)(
    'rechecks %s access immediately after confirmation and before probing',
    async (kind) => {
      let changeAccess: (() => void) | undefined
      const { runtime, comfy, setUser, setAccess } = setup({
        confirm: async () => {
          changeAccess?.()
          return 'allowed-once'
        },
      })
      changeAccess = kind === 'account' ? () => setUser('user-2') : () => setAccess(false)

      await expectCode(
        runtime.invoke({ skillId: 't2i', prompt: 'private' }, context()),
        kind === 'account' ? 'forbidden' : 'access_denied',
      )
      expect(comfy.probeCalls).toBe(0)
      expect(comfy.queueCalls).toHaveLength(0)
    },
  )

  it('reserves run-limit slots while native confirmations are pending', async () => {
    const decisions: Array<(decision: ToolApprovalOutcome) => void> = []
    const confirm = vi.fn(() => new Promise<ToolApprovalOutcome>((resolve) => decisions.push(resolve)))
    const { runtime } = setup({ confirm })
    const first = runtime.invoke({ skillId: 't2i', prompt: 'first' }, context())
    const second = runtime.invoke({ skillId: 't2i', prompt: 'second' }, context())
    try {
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(2))
      await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'third' }, context()), 'run_limit')
      expect(confirm).toHaveBeenCalledTimes(2)
    } finally {
      for (const decide of decisions) decide('rejected')
      await Promise.allSettled([first, second])
    }
  })

  it('enforces two active runs and keeps cancellation terminal', async () => {
    const comfy = new FakeComfy()
    let finishHistory: ((value: unknown) => void) | undefined
    comfy.historyHandler = () => new Promise((resolve) => { finishHistory = resolve })
    const { runtime, catalog } = setup({ comfy })
    const prepare = vi.spyOn(catalog, 'prepare')
    const first = await runtime.invoke({ skillId: 't2i', prompt: 'first' }, context())
    await waitForStatus(runtime, first.runId, 'running')
    const second = await runtime.invoke({ skillId: 't2i', prompt: 'second' }, context())
    await waitForStatus(runtime, second.runId, 'running')
    prepare.mockClear()
    await expect(runtime.invoke({ skillId: 't2i', prompt: 'third' }, context())).rejects.toMatchObject({ code: 'run_limit' })
    expect(prepare).not.toHaveBeenCalled()
    expect(comfy.probeCalls).toBe(2)
    expect((await runtime.getRun(second.runId, context())).status).toBe('running')

    const cancelled = await runtime.cancelRun(first.runId, context())
    expect(cancelled.status).toBe('cancelled')
    expect((await runtime.cancelRun(first.runId, context())).status).toBe('cancelled')
    expect(comfy.stopCalls).toEqual(['prompt-1'])
    finishHistory?.({
      'prompt-1': { outputs: { '461': { images: [{ filename: 'late.png' }] } } },
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    const cancelledSnapshot = await runtime.getRun(first.runId, context())
    expect(cancelledSnapshot.status).toBe('cancelled')
    expect(cancelledSnapshot.images).toEqual([])
    await expectCode(runtime.getArtifact(first.runId, 0), 'run_not_found')
  })

  it('stops a prompt that arrives after cancellation was requested', async () => {
    const comfy = new FakeComfy()
    let finishQueue: (() => void) | undefined
    comfy.queueHandler = () => new Promise<void>((resolve) => { finishQueue = resolve })
    const { runtime } = setup({ comfy })
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'cancel me' }, context())
    await waitForStatus(runtime, run.runId, 'running')
    await vi.waitFor(() => expect(comfy.queueCalls).toHaveLength(1))

    await runtime.cancelRun(run.runId, context())
    finishQueue?.()
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(comfy.stopCalls).toEqual(['prompt-1'])
    expect((await runtime.getRun(run.runId, context())).status).toBe('cancelled')
  })

  it('keeps cancellation terminal and exposes a stop failure in the snapshot and audit', async () => {
    const comfy = new FakeComfy()
    comfy.historyHandler = () => new Promise(() => {})
    comfy.stopFailure = new Error('targeted cancellation is unavailable')
    const { runtime, audit } = setup({ comfy })
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'cancel me' }, context())
    await waitForStatus(runtime, run.runId, 'running')

    const cancelled = await runtime.cancelRun(run.runId, context())
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.error).toEqual({
      code: 'execution_failed',
      message: 'targeted cancellation is unavailable',
    })
    expect(comfy.stopCalls).toEqual(['prompt-1'])
    expect(audit).toContainEqual(expect.objectContaining({
      runId: run.runId,
      status: 'cancelled',
      errorCode: 'execution_failed',
    }))
  })

  it('rejects reads, cancellation and artifacts from another account', async () => {
    const { runtime, setUser } = setup()
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'private' }, context())
    await waitForStatus(runtime, run.runId, 'succeeded')
    setUser('user-2')
    await expectCode(runtime.getRun(run.runId, context()), 'forbidden')
    await expectCode(runtime.cancelRun(run.runId, context()), 'forbidden')
    await expectCode(runtime.getArtifact(run.runId, 0), 'forbidden')
  })

  it('rechecks workbench access for reads, cancellation and artifacts', async () => {
    const { runtime, setAccess } = setup()
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'private' }, context())
    await waitForStatus(runtime, run.runId, 'succeeded')
    setAccess(false)
    await expectCode(runtime.getRun(run.runId, context()), 'access_denied')
    await expectCode(runtime.cancelRun(run.runId, context()), 'access_denied')
    await expectCode(runtime.getArtifact(run.runId, 0), 'access_denied')
  })

  it('cancels and audits active runs when their account changes', async () => {
    const comfy = new FakeComfy()
    comfy.historyHandler = () => new Promise(() => {})
    const { runtime, setUser, audit } = setup({ comfy })
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'private' }, context())
    await waitForStatus(runtime, run.runId, 'running')

    setUser('user-2')
    runtime.cancelOwner('user-1')
    setUser('user-1')

    expect((await runtime.getRun(run.runId, context())).status).toBe('cancelled')
    expect(comfy.stopCalls).toEqual(['prompt-1'])
    expect(audit).toContainEqual(expect.objectContaining({
      runId: run.runId,
      status: 'cancelled',
    }))
  })

  it('cancels the created run when its invocation signal aborts', async () => {
    const comfy = new FakeComfy()
    comfy.historyHandler = () => new Promise(() => {})
    const { runtime } = setup({ comfy })
    const controller = new AbortController()
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'sender gone' }, {
      client: 'test-harness',
      signal: controller.signal,
    })
    await waitForStatus(runtime, run.runId, 'running')

    controller.abort()
    await vi.waitFor(() => expect(comfy.stopCalls).toEqual(['prompt-1']))

    expect((await runtime.getRun(run.runId, context())).status).toBe('cancelled')
  })

  it('stops known prompts and audits cancellation on shutdown', async () => {
    const comfy = new FakeComfy()
    comfy.historyHandler = () => new Promise(() => {})
    const { runtime, audit } = setup({ comfy })
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'shutdown' }, context())
    await waitForStatus(runtime, run.runId, 'running')

    await runtime.dispose()

    expect(comfy.stopCalls).toEqual(['prompt-1'])
    expect((await runtime.getRun(run.runId, context())).status).toBe('cancelled')
    expect(audit).toContainEqual(expect.objectContaining({
      runId: run.runId,
      status: 'cancelled',
      client: 'desktop-shutdown',
      tool: 'app.quit',
    }))
  })

  it('waits for an in-flight queue request during shutdown and rejects new invocations', async () => {
    const comfy = new FakeComfy()
    let finishQueue: (() => void) | undefined
    comfy.queueHandler = () => new Promise<void>((resolve) => { finishQueue = resolve })
    const confirm = vi.fn(async () => 'allowed-once' as const)
    const { runtime } = setup({ comfy, confirm })
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'shutdown' }, context())
    await vi.waitFor(() => expect(comfy.queueCalls).toHaveLength(1))

    const disposal = runtime.dispose()
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'too late' }, context()), 'execution_failed')
    expect(confirm).toHaveBeenCalledTimes(1)
    finishQueue?.()
    await disposal

    expect(comfy.stopCalls).toEqual(['prompt-1'])
    expect((await runtime.getRun(run.runId, context())).status).toBe('cancelled')
  })

  it('reports queue failures as failed runs', async () => {
    const comfy = new FakeComfy()
    comfy.queueFailure = new Error('queue rejected')
    const { runtime } = setup({ comfy })
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'a hero' }, context())
    const failed = await waitForStatus(runtime, run.runId, 'failed')
    expect(failed.error).toEqual({ code: 'execution_failed', message: 'queue rejected' })
  })

  it('reports execution failures without exposing them as successful runs', async () => {
    const comfy = new FakeComfy()
    comfy.historyHandler = async () => ({
      'prompt-1': {
        status: {
          status_str: 'error',
          messages: [['execution_error', { exception_message: 'node failed' }]],
        },
      },
    })
    const { runtime } = setup({ comfy })
    const run = await runtime.invoke({ skillId: 't2i', prompt: 'a hero' }, context())
    const failed = await waitForStatus(runtime, run.runId, 'failed')
    expect(failed.error).toEqual({ code: 'execution_failed', message: 'node failed' })
  })
})

/**
 * 1097 第 8 轮 V5-06：入参**声明**与**校验**必须同形。
 *
 * `packages/harness-tool/src/tools.ts` 的 `manifestOf` 曾把 `cfg` 声明成 `string`，而
 * `packages/harness-runtime/src/skills.ts` 的 `numberOption` 只收数值 ⇒ 模型照声明传 `"7"`
 * 时在 `HarnessRuntime.invoke` 的 `catalog.prepare` 段就抛 `invalid_arguments`，
 * 根本走不到 approval 段（第 6 轮验收三次同坑，只能靠只填 `prompt`/`count` 绕过）。
 * 本批把声明对齐到校验（数值 0–30，与 `packages/harness-runtime/src/mcp.ts` 的
 * `skills.invoke` 同一形状），校验侧不放宽、闭集不抬。
 * 第 9 轮 N3 按同一条真值源规则把 `steps` 也从 `number` 收成 `integer` 1–150——旧声明会让模型
 * 送 `24.5`，撞上 `skills.ts` 的 `integerOption` 后仍在进审批前就失败（同一个坑的另一枚参数）。
 * 第 10 轮把同一行的 `count` 也收成 `integer` 1–4（t2i 与 edit 两处），规则与边界口径不变。
 */
describe('1097 V5-06 能力工具采样参数形状', () => {
  /**
   * 示例值**从声明现取**（不写死）：声明回退成 `{ type: 'string' }` 时这里就会送 `'7'` 进
   * `HarnessRuntime.invoke`，被 `numberOption` 按 `invalid_arguments` 拒掉 ⇒ 本例在改动前必红，
   * 这才是 V5-06 的可执行判据（只比字面量测不出「声明送上来的形状跑不到审批」）。
   */
  function sampleOf(name: 'cfg'): number | string {
    const schema = imageTool('image.t2i')?.inputSchema as { properties?: Record<string, { type?: string; minimum?: number }> }
    const field = schema.properties?.[name] ?? {}
    if (field.type === 'number' || field.type === 'integer') return (field.minimum ?? 0) + 7.5
    if (field.type === 'string') return '7'
    throw new Error(`未预期的声明形状：${name} → ${String(field.type)}`)
  }

  it('声明可满足：按 imageTool 的 inputSchema 现取 cfg 示例值调 HarnessRuntime.invoke 能走到 confirm 并入队', async () => {
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const { runtime, comfy } = setup({ confirm })
    const queued = await runtime.invoke({
      skillId: 't2i',
      prompt: 'a hero',
      count: 2,
      ratio: '3:4',
      steps: 24,
      cfg: sampleOf('cfg') as number,
      seed: '42',
    }, context())
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(queued.status).toBe('queued')
    await waitForStatus(runtime, queued.runId, 'succeeded')
    expect(comfy.queueCalls).toHaveLength(1)
  })

  it('声明与校验同形：manifestOf 的 cfg 取 number 0–30，边界 0 与 30 都到得了审批、31 停在 prepare 段', async () => {
    const schema = imageTool('image.t2i')?.inputSchema as { properties?: Record<string, unknown> }
    expect(schema.properties?.cfg).toEqual({ type: 'number', minimum: 0, maximum: 30 })
    expect(schema.properties?.seed).toEqual({ type: 'string' })
    expect(schema.properties?.steps).toEqual({ type: 'integer', minimum: 1, maximum: 150 }) // N3 后与 skills.ts 的 integerOption(steps,1,150) 同形
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const { runtime } = setup({ confirm })
    for (const cfg of [0, 30]) {
      const queued = await runtime.invoke({ skillId: 't2i', prompt: 'a hero', cfg }, context())
      expect(queued.status).toBe('queued')
      await waitForStatus(runtime, queued.runId, 'succeeded')
    }
    expect(confirm).toHaveBeenCalledTimes(2)
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero', cfg: 31 }, context()), 'invalid_arguments')
  })

  it('反证：cfg 传字符串仍在 prepare 段按 invalid_arguments 收口，且不会伪装成一次审批拒绝', async () => {
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const { runtime, comfy } = setup({ confirm })
    await expectCode(
      runtime.invoke({ skillId: 't2i', prompt: 'a hero', cfg: '7' as unknown as number }, context()),
      'invalid_arguments',
    )
    expect(confirm).not.toHaveBeenCalled()
    expect(comfy.queueCalls).toHaveLength(0)
  })

  it('N3：steps 声明收口到 integer —— 旧声明放行的 24.5 停在 prepare 段，整数 24 走到 confirm', async () => {
    const schema = imageTool('image.t2i')?.inputSchema as { properties?: Record<string, unknown> }
    expect(schema.properties?.steps).toEqual({ type: 'integer', minimum: 1, maximum: 150 })
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const { runtime, comfy } = setup({ confirm })
    // 窄化的是声明、不是取值域：整数 1–150 与 skills.ts 的 `integerOption` 逐字同界
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero', steps: 24.5 }, context()), 'invalid_arguments')
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero', steps: 151 }, context()), 'invalid_arguments')
    expect(confirm).not.toHaveBeenCalled()
    const queued = await runtime.invoke({ skillId: 't2i', prompt: 'a hero', steps: 24 }, context())
    expect(queued.status).toBe('queued')
    await waitForStatus(runtime, queued.runId, 'succeeded')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(comfy.queueCalls).toHaveLength(1)
  })

  it('第 10 轮：count 在 t2i 与 edit 两张 schema 里都收成 integer 1–4 —— 2.5 与 5 停在 prepare 段，整数 2 走到 confirm 并入队', async () => {
    // `packages/harness-tool/src/tools.ts` 的 `manifestOf` 里 `count` 出现两处（t2i 与 edit 的 extra），
    // 真值源是 `packages/harness-runtime/src/skills.ts` 的 `integerOption(args.count,'count',1,4)`。
    const declared = (id: string) => (imageTool(id)?.inputSchema as { properties?: Record<string, unknown> }).properties
    expect(declared('image.t2i')?.count, 'image.t2i 的 count 声明').toEqual({ type: 'integer', minimum: 1, maximum: 4 })
    expect(declared('image.edit')?.count, 'image.edit 的 count 声明').toEqual({ type: 'integer', minimum: 1, maximum: 4 })
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const { runtime, comfy } = setup({ confirm })
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero', count: 2.5 }, context()), 'invalid_arguments')
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero', count: 5 }, context()), 'invalid_arguments')
    expect(confirm).not.toHaveBeenCalled()
    const queued = await runtime.invoke({ skillId: 't2i', prompt: 'a hero', count: 2 }, context())
    expect(queued.status).toBe('queued')
    await waitForStatus(runtime, queued.runId, 'succeeded')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(comfy.queueCalls).toHaveLength(1)
  })
})

/**
 * 1097 第 18a 轮：外部技能链的宿主免应答注入。两例都打在**全路径**上而不是装饰器的返回值：
 * `host/src/main/harness-plugins.ts` 的 `withExternalConfirmPolicy()` → 冻结的
 * `packages/harness-runtime/src/tool-pipeline.ts` 审批段 → `setup()` 注入的 `confirm` 端口
 * （它就是 OS 原生框在宿主侧的唯一入口）。于是「`confirm` 零调用」直接读作「零原生框」，
 * 而不是只证明装饰器少调了一次 consent。
 *
 * 模块用动态 import 取（形制照 `confirm-external-wait.test.ts` 的 `load()`）：本文件上方全是
 * 既有用例，顶部插一行 import 会把 643 行整体搬行——这里只追加，不改动既有 8 枚 confirm 计数例。
 */
describe('外部技能链的宿主免应答注入（1097 第 18a 轮）', () => {
  it('注入 allow ⇒ 零 confirm、零原生框且运行完成；宿主位回落 ask ⇒ 同一个 context 原样转发、照旧逐次确认且零留痕', async () => {
    const { withExternalConfirmPolicy } = await import('@host/main/harness-plugins')
    const slot = await import('@host/main/external-confirm-policy')

    // ① 宿主位 `allow`：审批段根本不进（`tool-pipeline.ts:90` 只在解析结果为 `ask` 时才 consent），
    //    执行链照旧跑完 ⇒ 免应答不等于免执行。
    const allowConfirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const allow = setup({ confirm: allowConfirm })
    const auto = withExternalConfirmPolicy(
      allow.runtime,
      () => ({ policyOverride: 'allow' as const, policyReason: 'auth.tier.full-access' }),
      () => undefined,
    )
    const allowed = await auto.invoke({ skillId: 't2i', prompt: 'external hero' }, context())
    await waitForStatus(allow.runtime, allowed.runId, 'succeeded')
    expect(allowConfirm, 'allow 注入下 consent 端口从未被调用').not.toHaveBeenCalled()
    expect(allow.comfy.queueCalls).toHaveLength(1)
    expect(allow.comfy.uploadCalls).toHaveLength(0)

    // ② 宿主位 `ask`（冷启动 / 复位 / 非法载荷三处的共同落点）：断**同一个对象引用**而不是
    //    「字段相等」——这才钉住约束①：回落时载荷零字段增补，外部链行为与接线前逐字一致。
    const askConfirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const ask = setup({ confirm: askConfirm })
    const incoming = context()
    const forwarded = vi.spyOn(ask.runtime, 'invoke')
    const askTrace = vi.fn()
    const passthrough = withExternalConfirmPolicy(
      ask.runtime,
      () => slot.externalConfirmPolicySnapshot(),
      askTrace,
    )
    const next = await passthrough.invoke({ skillId: 't2i', prompt: 'external hero' }, incoming)
    await waitForStatus(ask.runtime, next.runId, 'succeeded')
    expect(forwarded.mock.calls[0]?.[1]).toBe(incoming)
    expect(askConfirm, '未注入时照旧逐次确认').toHaveBeenCalledTimes(1)
    expect(askTrace, 'ask 分支不写免应答留痕').not.toHaveBeenCalled()

    // ③ 缺省位本身可查：表外值 / 非对象 / 复位三处都落 `ask`，界面不存在第三种半态。
    expect(slot.externalConfirmPolicySnapshot()).toEqual({ policyOverride: 'ask' })
    expect(slot.normalizeExternalConfirmPolicy({ policyOverride: 'full-access' })).toEqual({ policyOverride: 'ask' })
    expect(slot.normalizeExternalConfirmPolicy('allow')).toEqual({ policyOverride: 'ask' })
    expect(slot.normalizeExternalConfirmPolicy(null)).toEqual({ policyOverride: 'ask' })
    expect(slot.setExternalConfirmPolicy({ policyOverride: 'allow', policyReason: 'auth.tier.full-access' }))
      .toEqual({ policyOverride: 'allow', policyReason: 'auth.tier.full-access' })
    expect(slot.setExternalConfirmPolicy(null)).toEqual({ policyOverride: 'ask' })
  })

  it('自动放行留痕写在决策时：形状取 HarnessAuditEntry 既有闭键，执行失败也留这一条', async () => {
    const { withExternalConfirmPolicy } = await import('@host/main/harness-plugins')
    const comfy = new FakeComfy()
    comfy.online = false
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const { runtime, audit } = setup({ comfy, confirm })
    const traced: HarnessAuditEntry[] = []
    const auto = withExternalConfirmPolicy(
      runtime,
      () => ({ policyOverride: 'allow' as const }),
      (entry) => { traced.push(entry) },
    )
    // 执行注定失败（`engine_offline`），但留痕在 `api.invoke` 之前就已写完 ⇒ 钉的是「决策时」而非「成功时」。
    await expectCode(auto.invoke({ skillId: 't2i', prompt: 'a hero' }, context()), 'engine_offline')
    expect(confirm).not.toHaveBeenCalled()
    expect(comfy.queueCalls).toHaveLength(0)
    expect(traced).toHaveLength(1)
    // 键集恰好这五枚（`toEqual` 对多余键失败）⇒ jsonl 键集不变、`HarnessAuditEntry` 闭键未扩。
    expect(traced[0]).toEqual({
      time: expect.any(String),
      client: 'test-harness',
      tool: 'skills.autoapprove',
      skillId: 't2i',
      confirmation: 'allowed',
    })
    expect(String(traced[0]?.time)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
    // 留痕走宿主审计端口（`trace`），不混进运行时的 `store.audit`——后者仍是 `skills.invoke` 那条主痕。
    expect(audit.filter((entry) => entry.tool === 'skills.autoapprove')).toHaveLength(0)
  })
})

/**
 * 1097 第 18b 轮（第 4 项）：`skill_load` 的档位覆盖接线。
 *
 * 接线前的形状：`runtime.ts` 的 `invoke()` 在 `pipeline.begin` 里透传 `policyOverride` /
 * `policyReason`（原 `:287-288`），而 `loadSkill()` 那一次 begin **不带这两枚**——于是
 * 「最严档也要问技能装载」这条已签口径在装载链上是空的：`SKILL_LOAD_TOOL` 声明 `allow`，装载永不应答。
 * 本批补齐透传，并顺手补 `consent` 端口（`tool-pipeline.ts:101` 无应答者会抛 `TOOL_APPROVAL_UNAVAILABLE`，
 * 只透传不接应答面会把「要问」变成「必失败」）。记账分叉一并并轨：begin 被审批段拦下时写
 * `confirmation:'denied'`，与 `invoke()` 的 `APPROVAL_ERROR_CODES` 分支同形——此前被拒的装载在
 * jsonl 里查无此行，而成功支又硬编 `allowed`，两态不可分。
 */
describe('技能包装载的档位覆盖接线（1097 第 18b 轮）', () => {
  const packageBody = {
    id: 'demo',
    name: 'Demo',
    source: 'custom' as const,
    path: '/tmp/demo',
    hash: 'h1',
    content: 'body',
  }
  const packages = () => ({ load: () => packageBody }) as unknown as SkillPackageProvider

  it('已签口径：档位把覆盖注入成 ask 时每次装载都要应答；缺省档零注入则照旧不问', async () => {
    const kinds: string[] = []
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const { runtime } = setup({
      skillPackages: packages(),
      confirm,
      events: (event) => kinds.push(event.kind),
    })
    const askContext = { ...context(), sessionId: 'session-load', policyOverride: 'ask' as const }
    const first = await runtime.loadSkill({ name: 'demo' }, askContext)
    const second = await runtime.loadSkill({ name: 'demo' }, askContext)
    expect(first).toEqual(packageBody)
    expect(second).toEqual(packageBody)
    expect(confirm, '两次装载 = 两次应答（allowed-once 不落持久授予）').toHaveBeenCalledTimes(2)
    expect(kinds.filter((kind) => kind === 'tool/approval')).toHaveLength(2)
    // 默认档（policy:null ⇒ 渲染层零注入）行为不变：装载不问自走，tool/approval 一枚不多
    const quietKinds: string[] = []
    const quietConfirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const quiet = setup({
      skillPackages: packages(),
      confirm: quietConfirm,
      events: (event) => quietKinds.push(event.kind),
    })
    await quiet.runtime.loadSkill({ name: 'demo' }, { ...context(), sessionId: 'session-quiet' })
    expect(quietConfirm, '未注入 ⇒ 声明值 allow 照旧生效').not.toHaveBeenCalled()
    expect(quietKinds).toEqual(['tool/call', 'tool/result', 'skill/load'])
  })

  it('拒绝装载留痕：写 skills.load 的 denied 行，且不再硬编那条 allowed', async () => {
    const { runtime, audit } = setup({
      skillPackages: packages(),
      confirm: async () => 'rejected' as ToolApprovalOutcome,
    })
    await expectCode(
      runtime.loadSkill(
        { name: 'demo' },
        { ...context(), sessionId: 'session-load', policyOverride: 'ask' as const },
      ),
      'TOOL_APPROVAL_REJECTED',
    )
    const rows = audit.filter((entry) => entry.tool === 'skills.load')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ confirmation: 'denied', skillId: 'demo', client: 'test-harness' })
    expect(rows.some((entry) => entry.confirmation === 'allowed'), '拒绝的那次不得同时留下 allowed 行').toBe(false)
  })
})

/**
 * 1097 第 18b 轮 甲（B 形制）：外部链免应答的**痕迹对表**。
 *
 * 不扩 `SESSION_EVENT_KINDS`（`packages/harness-domain/src/session-projection.ts:75` 现 10 枚）、
 * 不给 `SessionProjection` 加段、不新建可见面：甲的可证形态是「审计面的 `skills.autoapprove` 行」与
 * 「应用内审批面的 `tool/approval` 事件」逐项对表——后者是渲染层对话框与 OS 原生框共同的可见来源，
 * 于是免应答在两面各有唯一解释：审计面有且仅有免应答行，审批面零事件。
 * 反方向（宿主位回落 ask）必须整面对调，否则两条断言只是在重复同一支路。
 */
describe('外部免应答痕迹与审批面的对表（1097 第 18b 轮 甲）', () => {
  it('注入 allow ⇒ 审批面零事件、审计面恰一行；回落 ask ⇒ 审批面出现应答事件、审计面零免应答行', async () => {
    const { withExternalConfirmPolicy } = await import('@host/main/harness-plugins')
    // ① 免应答支：用户看不到任何审批面痕迹，唯一痕迹是审计里那一行
    const autoKinds: string[] = []
    const autoConfirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const auto = setup({ confirm: autoConfirm, events: (event) => autoKinds.push(event.kind) })
    const autoTrace: HarnessAuditEntry[] = []
    const wrapped = withExternalConfirmPolicy(
      auto.runtime,
      () => ({ policyOverride: 'allow' as const, policyReason: 'auth.tier.full-access' }),
      (entry) => { autoTrace.push(entry) },
    )
    const queued = await wrapped.invoke({ skillId: 't2i', prompt: 'external hero' }, context())
    await waitForStatus(auto.runtime, queued.runId, 'succeeded')
    expect(autoConfirm).not.toHaveBeenCalled()
    expect(autoKinds, '免应答的运行不得留下审批面事件（否则界面上会有一张没人见过的框）').toEqual([
      'tool/call',
      'tool/result',
    ])
    expect(autoTrace.map((entry) => entry.tool)).toEqual(['skills.autoapprove'])
    expect(autoTrace[0]).toMatchObject({ confirmation: 'allowed', skillId: 't2i' })
    // 运行时自写的 `skills.invoke` 主痕仍在（决策行 + `auditTerminal` 的状态行，后者不带 `confirmation`）
    // ⇒ 免应答痕迹与主痕各司其职，不是彼此替代
    const invokeRows = auto.audit.filter((entry) => entry.tool === 'skills.invoke')
    expect(invokeRows.map((entry) => entry.confirmation).filter(Boolean)).toEqual(['allowed'])
    expect(invokeRows.filter((entry) => entry.status === 'succeeded')).toHaveLength(1)

    // ② 逐次确认支（冷启动 / 复位）：孔洞整面对调
    const askKinds: string[] = []
    const askConfirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const ask = setup({ confirm: askConfirm, events: (event) => askKinds.push(event.kind) })
    const askTrace: HarnessAuditEntry[] = []
    const passthrough = withExternalConfirmPolicy(
      ask.runtime,
      () => ({ policyOverride: 'ask' as const }),
      (entry) => { askTrace.push(entry) },
    )
    const asked = await passthrough.invoke({ skillId: 't2i', prompt: 'external hero' }, context())
    await waitForStatus(ask.runtime, asked.runId, 'succeeded')
    expect(askConfirm).toHaveBeenCalledTimes(1)
    expect(askKinds).toEqual(['tool/call', 'tool/approval', 'tool/result'])
    expect(askTrace, '逐次确认的调用不写免应答行（写了就是撒谎）').toHaveLength(0)
  })
})

/**
 * 1097 第 18b 轮 乙①：宿主位的写侧到留痕是真接线，不是两半各自可查。
 *
 * 18a 的两例把「setExternalConfirmPolicy 洗值」与「装饰器按 readPolicy 注入」分别钉住，
 * 中间那根线（装配点传的是 snapshot 取函数本身）没有断言——本例走真槽位：写 allow ⇒ 下一次外部调用
 * 免应答并留下决策时留痕；复位 ⇒ 同一条链回到逐次确认且零留痕。槽位是模块级单例，故末尾显式复位。
 */
describe('宿主位写侧到决策时留痕的接线（1097 第 18b 轮 乙）', () => {
  it('setExternalConfirmPolicy 写 allow ⇒ 免应答且留痕；复位 ⇒ 逐次确认且零留痕', async () => {
    const { withExternalConfirmPolicy } = await import('@host/main/harness-plugins')
    const slot = await import('@host/main/external-confirm-policy')
    slot.setExternalConfirmPolicy(null)
    const confirm = vi.fn(async () => 'allowed-once' as ToolApprovalOutcome)
    const { runtime, audit } = setup({ confirm })
    const trace: HarnessAuditEntry[] = []
    const auto = withExternalConfirmPolicy(runtime, slot.externalConfirmPolicySnapshot, (entry) => {
      trace.push(entry)
    })
    const running = await auto.invoke({ skillId: 't2i', prompt: 'external hero' }, context())
    await waitForStatus(runtime, running.runId, 'succeeded')
    expect(confirm, '冷启动缺省 ask ⇒ 照旧逐次确认').toHaveBeenCalledTimes(1)
    expect(trace).toHaveLength(0)

    slot.setExternalConfirmPolicy({ policyOverride: 'allow', policyReason: 'auth.tier.full-access' })
    const next = await auto.invoke({ skillId: 't2i', prompt: 'external hero' }, context())
    await waitForStatus(runtime, next.runId, 'succeeded')
    expect(confirm, '写侧生效 ⇒ 第二次调用不再进审批段').toHaveBeenCalledTimes(1)
    expect(trace).toHaveLength(1)
    expect(trace[0]).toMatchObject({ tool: 'skills.autoapprove', confirmation: 'allowed' })

    slot.setExternalConfirmPolicy(null)
    expect(slot.externalConfirmPolicySnapshot()).toEqual({ policyOverride: 'ask' })
    expect(audit.some((entry) => entry.tool === 'skills.autoapprove'), '留痕不经运行时 store').toBe(false)
  })
})

/**
 * 1097 第 18b 轮 P1-1：外部链 client 的宿主前缀。
 *
 * 判定核的放行作用域是 `tool-pipeline.ts:64` 的 `run.sessionId ?? client:<run.client>`，
 * 而 MCP 侧的 client 是 `_meta.clientInfo.name` 自报串（`packages/harness-runtime/src/mcp.ts:327`）
 * ⇒ 外部来源报 agent 并应答「允许本会话」，会把 `client:agent` 写进进程级 `ToolSessionGrants`，
 * 真智能体链里没有会话归属的同工具调用此后静默放行（换账号才清）。闭集与判定核一字未动，
 * 改的是进来的那个串：宿主在递给 MCP 服务的那枚 HarnessApi 上加不可伪造前缀。
 */
describe('外部 client 的宿主前缀（1097 第 18b 轮 P1-1）', () => {
  it('五枚方法同形加 mcp: 前缀，其余键（含 protocolVersion）原样透传', async () => {
    const { withExternalClientTag, EXTERNAL_CLIENT_PREFIX } = await import('@host/main/harness-plugins')
    expect(EXTERNAL_CLIENT_PREFIX).toBe('mcp:')
    const seen: Array<{ method: string; context: Record<string, unknown> }> = []
    const spy = (method: string) => (context: Record<string, unknown>) => {
      seen.push({ method, context })
      return Promise.resolve(undefined as never)
    }
    const api = withExternalClientTag({
      listSkills: spy('listSkills'),
      invoke: (_args: unknown, context: Record<string, unknown>) => spy('invoke')(context),
      getRun: (_runId: string, context: Record<string, unknown>) => spy('getRun')(context),
      cancelRun: (_runId: string, context: Record<string, unknown>) => spy('cancelRun')(context),
      getArtifact: (_runId: string, _index: number, context: Record<string, unknown>) => spy('getArtifact')(context),
    } as never)
    const incoming = { client: 'agent', protocolVersion: '2025-06-18', signal: new AbortController().signal }
    await api.listSkills(incoming as never)
    await api.invoke({}, incoming as never)
    await api.getRun('run-1', incoming as never)
    await api.cancelRun('run-1', incoming as never)
    await api.getArtifact('run-1', 0, incoming as never)
    expect(seen.map((item) => item.method)).toEqual(['listSkills', 'invoke', 'getRun', 'cancelRun', 'getArtifact'])
    for (const item of seen) {
      expect(item.context.client).toBe('mcp:agent')
      expect(item.context.protocolVersion).toBe('2025-06-18')
      expect(item.context.signal).toBe(incoming.signal)
    }
  })

  it('伪 agent 的外部放行不再串台真智能体链；不加前缀则照旧被静默放行（反证）', async () => {
    const { withExternalClientTag } = await import('@host/main/harness-plugins')
    const spoof = { client: 'agent', signal: new AbortController().signal, protocolVersion: '2025-06-18' }
    // ① 加了前缀：外部链的放行落在 client:mcp:agent，智能体链（client:agent、无会话归属）照旧要问
    const guarded = vi.fn(async () => 'allowed-session' as ToolApprovalOutcome)
    const first = setup({ confirm: guarded })
    const tagged = withExternalClientTag(first.runtime as never)
    const externalRun = await tagged.invoke({ skillId: 't2i', prompt: 'external hero' }, spoof as never)
    await waitForStatus(first.runtime, externalRun.runId, 'succeeded')
    expect(guarded, '外部链自身仍逐次确认（首轮无放行）').toHaveBeenCalledTimes(1)
    const agentRun = await first.runtime.invoke(
      { skillId: 't2i', prompt: 'real agent turn' },
      { client: 'agent', signal: new AbortController().signal },
    )
    await waitForStatus(first.runtime, agentRun.runId, 'succeeded')
    expect(guarded, '外部链的「允许本会话」不得替真智能体链应答').toHaveBeenCalledTimes(2)

    // ② 反证（撤前缀 = 本批修的那个洞）：两条链落进同一个 client:agent 作用域，第二条被静默放行
    const naked = vi.fn(async () => 'allowed-session' as ToolApprovalOutcome)
    const second = setup({ confirm: naked })
    const spoofedRun = await second.runtime.invoke(
      { skillId: 't2i', prompt: 'external hero' },
      { client: 'agent', signal: new AbortController().signal },
    )
    await waitForStatus(second.runtime, spoofedRun.runId, 'succeeded')
    expect(naked).toHaveBeenCalledTimes(1)
    const hijackedRun = await second.runtime.invoke(
      { skillId: 't2i', prompt: 'real agent turn' },
      { client: 'agent', signal: new AbortController().signal },
    )
    await waitForStatus(second.runtime, hijackedRun.runId, 'succeeded')
    expect(naked, '撤掉前缀后本条必红：这正是 P1-1 的成因取证').toHaveBeenCalledTimes(1)
  })

  /**
   * 上两例证的是「装饰器本身有效」，本例钉的是「装饰器确实挂在装配线上」：transport-mcp 的 `apply()`
   * 若只把 api 交给 `withExternalConfirmPolicy`，前缀对真实外部链就不存在，而这条线在测试里没有任何
   * 运行时抓手（`host/tests/main/harness-plugin-cascade.test.ts` 刻意不含 transport-mcp，`harness-mcp.test.ts`
   * 测的是传输层自报值、不经宿主装饰器）⇒ 按本仓既有形制取源码锁（同 `external-confirm-wait.test.ts`）。
   * 回退探针：把 `:285` 改回 `api: withExternalConfirmPolicy(...)` 后本例与 `toHaveLength(2)` 同时红。
   */
  it('装配线在位：前缀装饰器套在交给 HarnessMcpServer 的 api 上（源码锁）', async () => {
    const { readFileSync } = await import('node:fs')
    const { dirname, join, resolve } = await import('node:path')
    const { fileURLToPath } = await import('node:url')
    const source = readFileSync(
      join(resolve(dirname(fileURLToPath(import.meta.url)), '../../..'), 'host/src/main/harness-plugins.ts'),
      'utf8',
    )
    expect(source).toContain(
      'api: withExternalClientTag(withExternalConfirmPolicy(ctx.harness!, externalConfirmPolicySnapshot, (entry) => ctx.audit!.write(entry))),',
    )
    // 撤掉外层包裹（直接 `api: withExternalConfirmPolicy(`）就是本例要拦的那次回退
    expect(source).not.toMatch(/^\s*api: withExternalConfirmPolicy\(/m)
    // 恰两处出现点：定义 + 装配点，不留第三处未登记的调用面
    expect(source.match(/withExternalClientTag\(/g)).toHaveLength(2)
    // 运输层自己的审计写手保持原样：那里的 client 是传输层自报值，不是 harness 运行上下文
    expect(source).toContain('audit: (entry) => ctx.audit!.write(entry),')
  })
})
