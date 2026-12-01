import { afterEach, describe, expect, it, vi } from 'vitest'
import { HarnessRuntime, type HarnessComfyGateway } from '@spaceforge/harness-runtime'
import { BuiltinSkillSource, CustomSkillSource, HarnessSkillCatalog } from '@spaceforge/harness-runtime'
import { HarnessToolError, type HarnessAuditEntry, type HarnessRunSnapshot } from '@spaceforge/harness-runtime'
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

function setup(options: { confirm?: () => Promise<boolean>; comfy?: FakeComfy; auditFailure?: boolean } = {}) {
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
    confirm: options.confirm ?? (async () => true),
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
      .mockImplementationOnce(() => new Promise<boolean>(() => {}))
      .mockResolvedValue(true)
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
    const { runtime, comfy } = setup({ confirm: async () => false })
    await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'a hero' }, context()), 'permission_denied')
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
    const confirm = vi.fn(async () => true)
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
          return true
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
    const decisions: Array<(allowed: boolean) => void> = []
    const confirm = vi.fn(() => new Promise<boolean>((resolve) => decisions.push(resolve)))
    const { runtime } = setup({ confirm })
    const first = runtime.invoke({ skillId: 't2i', prompt: 'first' }, context())
    const second = runtime.invoke({ skillId: 't2i', prompt: 'second' }, context())
    try {
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(2))
      await expectCode(runtime.invoke({ skillId: 't2i', prompt: 'third' }, context()), 'run_limit')
      expect(confirm).toHaveBeenCalledTimes(2)
    } finally {
      for (const decide of decisions) decide(false)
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
    const confirm = vi.fn(async () => true)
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
