import { afterEach, describe, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IPC } from '@soforge/harness-protocol'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'
import type { WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import { WorkspaceDb } from '@host/main/workspace-db'
import { tNative } from '@host/main/locale'
import { registerAgentIpc } from '@host/main/bindings/ipc/agent-ipc'
import { registerSessionIpc } from '@host/main/bindings/ipc/session-ipc'

/**
 * 1093 I-06：会话锁载体迁到事件面（`agent/select`）后的宿主写入口证据。
 *
 * 旧口径（1090 I-07）把首条消息内嵌 `productMode`/`agentPresetId` 当权威载体，`putSession`
 * 整篇文档做锁预检；本批起：
 * - `putSession` 不再按文档锁定判定（同步文档不携带事件表），内嵌旧字段不读不写；
 * - 唯一写门禁是 `WorkspaceDb.selectSessionAgent`（`assertSessionLock(` 的生产唯一读点）；
 * - 首次绑定追加 `agent/select`，同值幂等不追加，异值抛 `workspace.sessionLocked`；
 * - 历史会话没有事件 ⇒ 允许补齐，补齐后立刻变严格；不回填旧内嵌字段。
 */

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

const roots: string[] = []
const USER = 'user-1'

const testKeyProtector: WorkspaceKeyProtector = {
  available: () => true,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-session-lock-'))
  roots.push(dir)
  return dir
}

/** 历史文档可携带已退役的内嵌锁定字段；新写路径不再读它们，夹具用 unknown 表达“多余字段”。 */
function userMessage(
  id: string,
  legacy: { productMode?: string | null; agentPresetId?: string | null } = {},
): WorkspaceSessionDoc['messages'][number] {
  const message: Record<string, unknown> = { kind: 'user', id, text: `提示词 ${id}`, time: '10:00' }
  if ('productMode' in legacy) message.productMode = legacy.productMode
  if ('agentPresetId' in legacy) message.agentPresetId = legacy.agentPresetId
  return message as unknown as WorkspaceSessionDoc['messages'][number]
}

function makeSession(overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: '01K000000000000000000000A1',
    userId: USER,
    workspaceId: 'cloud',
    skill: 't2i',
    title: '会话',
    cover: null,
    imageCount: 0,
    messages: [userMessage('m1')],
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    ...overrides,
  }
}

function open() {
  const db = new WorkspaceDb(join(tempRoot(), 'data'), testKeyProtector)
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  registerSessionIpc(
    ((channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
      handlers.set(channel, fn)
    }) as never,
    { db, authStore: { currentUserId: () => USER } } as never,
  )
  const putViaIpc = (doc: WorkspaceSessionDoc) => handlers.get(IPC.sessionPut)?.({} as never, doc)
  return { db, putViaIpc, close: () => db.close() }
}

const ID = makeSession().id

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.clearAllMocks()
})

describe('1093 I-06 宿主写入口：文档不再承载会话锁', () => {
  test('putSession 改内嵌旧锁字段不再被拒；没有事件时投影保持 unknown', () => {
    const { db, putViaIpc, close } = open()
    putViaIpc(makeSession({
      messages: [userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-character' })],
    }))
    expect(() => putViaIpc(makeSession({
      messages: [userMessage('m1', { productMode: 'minimal', agentPresetId: 'agent-ecommerce' })],
      updatedAt: 9,
      revision: 2,
    }))).not.toThrow()
    const stored = db.listAllSessions(USER)[0]!
    expect(stored.messages).toEqual([userMessage('m1', { productMode: 'minimal', agentPresetId: 'agent-ecommerce' })])
    expect(db.projectSession(USER, stored.id).selection).toEqual({
      known: false,
      agentPresetId: null,
      derivedFromSeq: 0,
    })
    expect(db.listSessionEvents(USER, stored.id)).toEqual([])
    close()
  })

  test('旧文档残留顶层 mode 照常落盘（不新增列、不参与判定）', () => {
    const { db, putViaIpc, close } = open()
    const legacy = { ...makeSession(), mode: 'minimal' } as unknown as WorkspaceSessionDoc
    expect(putViaIpc(legacy)).toBeNull()
    const readBack = db.listAllSessions(USER)[0]!
    expect('mode' in readBack).toBe(false)
    expect(db.projectSession(USER, readBack.id).selection.known).toBe(false)
    close()
  })
})

describe('1093 I-06 selectSessionAgent：首次绑定追加 agent/select，首值权威', () => {
  test('首次绑定落事件并返回已定格投影', () => {
    const { db, close } = open()
    db.putSession(USER, makeSession())
    const selection = db.selectSessionAgent(USER, ID, 'agent-character')
    expect(selection.known).toBe(true)
    expect(selection.agentPresetId).toBe('agent-character')
    const events = db.listSessionEvents(USER, ID)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ kind: 'agent/select', payload: { agentPresetId: 'agent-character' } })
    expect(selection.derivedFromSeq).toBe(events[0]!.seq)
    close()
  })

  test('同值幂等：不重复追加事件，derivedFromSeq 不变', () => {
    const { db, close } = open()
    db.putSession(USER, makeSession())
    const first = db.selectSessionAgent(USER, ID, 'agent-character')
    const again = db.selectSessionAgent(USER, ID, '  agent-character  ')
    expect(again).toEqual(first)
    expect(db.listSessionEvents(USER, ID)).toHaveLength(1)
    close()
  })

  test('异值拒绝且不追加事件、不产生运行', () => {
    const { db, close } = open()
    db.putSession(USER, makeSession())
    db.selectSessionAgent(USER, ID, 'agent-character')
    expect(() => db.selectSessionAgent(USER, ID, 'agent-ecommerce')).toThrow(
      tNative('workspace.sessionLocked'),
    )
    const events = db.listSessionEvents(USER, ID)
    expect(events).toHaveLength(1)
    expect(events[0]!.payload).toEqual({ agentPresetId: 'agent-character' })
    close()
  })

  test('历史会话（无事件）允许补齐；补齐后立刻变严格', () => {
    const { db, close } = open()
    db.putSession(USER, makeSession())
    expect(db.projectSession(USER, ID).selection.known).toBe(false)
    db.selectSessionAgent(USER, ID, 'agent-scene')
    expect(() => db.selectSessionAgent(USER, ID, 'agent-character')).toThrow(
      tNative('workspace.sessionLocked'),
    )
    close()
  })

  test('旧消息内嵌值与事件冲突时不参与判定：事件值仍是唯一权威', () => {
    const { db, close } = open()
    db.putSession(USER, makeSession({
      messages: [userMessage('m1', { productMode: 'minimal', agentPresetId: 'agent-character' })],
    }))
    expect(db.selectSessionAgent(USER, ID, 'agent-ecommerce').agentPresetId).toBe('agent-ecommerce')
    expect(db.projectSession(USER, ID).selection.agentPresetId).toBe('agent-ecommerce')
    close()
  })

  test('会话不存在 / 智能体标识为空时拒绝，不写事件', () => {
    const { db, close } = open()
    db.putSession(USER, makeSession())
    expect(() => db.selectSessionAgent(USER, '01K00000000000000000000Z9', 'agent-character')).toThrow(
      tNative('workspace.sessionMissing'),
    )
    expect(() => db.selectSessionAgent(USER, ID, '   ')).toThrow('智能体标识不合法')
    expect(db.listSessionEvents(USER, ID)).toEqual([])
    close()
  })
})

describe('1093 I-06 agents:run：带会话归属的运行先绑定，异值不启跑', () => {
  function mount() {
    const db = new WorkspaceDb(join(tempRoot(), 'data'), testKeyProtector)
    db.putSession(USER, makeSession())
    const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
    const runs: string[] = []
    const services = {
      db,
      authStore: { currentUserId: () => USER },
      agents: () => ({
        run: (params: { presetId: string }) => {
          runs.push(params.presetId)
          return { agentRunId: 'run-1', status: 'queued' }
        },
      }),
    }
    registerAgentIpc(
      ((channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
        handlers.set(channel, fn)
      }) as never,
      services as never,
    )
    return {
      db,
      runs,
      call: (params: unknown) => handlers.get(IPC.agentsRun)?.({} as never, params),
    }
  }

  test('首次运行把智能体落到 agent/select；同会话换智能体被拒且不创建运行', () => {
    const { db, runs, call } = mount()
    expect(call({ presetId: 'agent-character', input: { mode: 'create', instruction: 'x', sessionId: ID } }))
      .toMatchObject({ agentRunId: 'run-1' })
    expect(db.projectSession(USER, ID).selection.agentPresetId).toBe('agent-character')

    expect(() =>
      call({ presetId: 'agent-ecommerce', input: { mode: 'create', instruction: 'x', sessionId: ID } }),
    ).toThrow(tNative('workspace.sessionLocked'))
    expect(runs).toEqual(['agent-character'])
    expect(db.listSessionEvents(USER, ID)).toHaveLength(1)
  })

  test('没有会话归属的运行不写锁定事件', () => {
    const { db, runs, call } = mount()
    call({ presetId: 'agent-character', input: { mode: 'create', instruction: 'x' } })
    expect(runs).toEqual(['agent-character'])
    expect(db.listSessionEvents(USER, ID)).toEqual([])
  })
})
