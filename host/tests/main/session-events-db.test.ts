import { afterEach, describe, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IPC } from '@soforge/harness-protocol'
import {
  SESSION_EVENT_BATCH_MAX,
  SESSION_EVENT_MAX_BYTES,
  SESSION_EVENT_MAX_PER_SESSION,
  foldSessionEvents,
} from '@soforge/harness-domain'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'
import { EncryptedWorkspaceSnapshot, type WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import { WorkspaceDb } from '@host/main/workspace-db'
import { tNative } from '@host/main/locale'
import { registerSessionIpc } from '@host/main/bindings/ipc/session-ipc'
import type { IpcHandle, IpcServices } from '@host/main/bindings/ipc/transport'

/**
 * 1093 I-01（D-07=A）存储面判据：新表 `session_events` 的读写、投影一致性与跨进程续跑
 * （AC-45 / AC-46 的宿主半段、AC-47 的「不落库」、AC-50 的入参拒绝）。
 *
 * 四条要点各自可独立转红：
 * 1. **事件是唯一权威**——`projectSession()` 恒等于「读回事件再折叠」，投影本身没有第二处真值；
 * 2. **可跨进程续跑**——重开实例后 `seq` 从水位继续、既有事件原样读回（同库同事务，无空洞无重号）；
 * 3. **账号归属沿用 `sessions` 行**——别人的会话既读不到事件也写不进事件；
 * 4. **写盘是合并的、但不是会丢的**（评审应修#6）——同一批事件只整库重写一次，
 *    而 `close()` 与批量入口都必须把已 COMMIT 的事件落到磁盘上看得见的地方。
 */

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

const roots: string[] = []
const USER = 'user-1'
const SESSION = '01K000000000000000000000E1'

const testKeyProtector: WorkspaceKeyProtector = {
  available: () => true,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-session-events-'))
  roots.push(dir)
  return dir
}

function makeSession(overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: SESSION,
    userId: USER,
    workspaceId: 'cloud',
    skill: 't2i',
    title: '规划会话',
    cover: null,
    imageCount: 0,
    messages: [{ kind: 'user', id: 'msg-1', text: '先做计划', time: '10:00' }],
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    ...overrides,
  }
}

function open(options: { session?: WorkspaceSessionDoc } = {}) {
  const dataDir = join(tempRoot(), 'data')
  const db = new WorkspaceDb(dataDir, testKeyProtector)
  db.putSession(USER, options.session ?? makeSession())
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const handle = ((channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
    handlers.set(channel, fn)
  }) as IpcHandle
  const services = {
    db,
    authStore: { currentUserId: () => USER },
  } as unknown as IpcServices
  registerSessionIpc(handle, services)
  return {
    db,
    dataDir,
    invoke: (channel: string, ...args: unknown[]) => handlers.get(channel)?.({} as never, ...args),
    close: () => db.close(),
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.clearAllMocks()
})

describe('1093 I-01 会话事件表：读写与投影一致（AC-45 / AC-47）', () => {
  test('无事件 = 未知态而不是空计划；投影不落库', () => {
    const { db, invoke, close } = open()
    expect(db.listSessionEvents(USER, SESSION)).toEqual([])
    const projection = db.projectSession(USER, SESSION)
    expect(projection.plan.known).toBe(false)
    expect(projection.todo.known).toBe(false)
    expect(projection.watermark).toBe(0)
    // IPC 读通道同形：未知态原样交给界面，不伪造内容（合并后一条通道给全三投影）
    expect(invoke(IPC.sessionProjection, USER, SESSION)).toMatchObject({
      plan: { known: false, total: 0 },
      goal: { known: false },
      todo: { known: false, total: 0 },
      watermark: 0,
    })
    // 投影不落库：库里只有 `sessions` 行，没有任何投影列或投影表
    expect(db.listAllSessions(USER)[0]!.messages).toHaveLength(1)
    close()
  })

  test('seq 由存储侧分配、事件按 seq 升序读回，projectSession 恒等于折叠读回结果', () => {
    const { db, invoke, close } = open()
    expect(db.appendSessionEvent(USER, SESSION, { kind: 'plan/set', payload: { runId: 'run-1', steps: [{ key: 's1', title: '步骤一' }, { key: 's2' }] } })).toBe(1)
    expect(db.appendSessionEvent(USER, SESSION, { kind: 'plan/step', payload: { key: 's1', status: 'succeeded' } })).toBe(2)
    expect(db.appendSessionEvent(USER, SESSION, { kind: 'goal/set', payload: { objective: '目标', phase: 'active' } })).toBe(3)
    expect(db.appendSessionEvent(USER, SESSION, { kind: 'todo/write', payload: { todos: [{ key: 't1', done: true }] } })).toBe(4)
    expect(db.appendSessionEvent(USER, SESSION, { kind: 'plan/mode', payload: { active: true } })).toBe(5)

    const events = db.listSessionEvents(USER, SESSION)
    expect(events.map((item) => item.seq)).toEqual([1, 2, 3, 4, 5])
    expect(events.map((item) => item.kind)).toEqual([
      'plan/set',
      'plan/step',
      'goal/set',
      'todo/write',
      'plan/mode',
    ])
    // 唯一权威：投影 = 折叠读回的事件，两侧不可能各自漂移
    expect(db.projectSession(USER, SESSION)).toEqual(foldSessionEvents(events))

    const viaIpc = invoke(IPC.sessionProjection, USER, SESSION) as {
      plan: Record<string, unknown>
      todo: { goal: { phase: string | null } }
      watermark: number
    }
    expect(viaIpc.plan).toMatchObject({ known: true, runId: 'run-1', total: 2, done: 1, planning: true })
    expect(viaIpc.todo.goal.phase).toBe('active')
    expect(viaIpc.watermark).toBe(5)
    close()
  })

  test('跨进程续跑：重开实例后事件原样读回、seq 从水位继续（AC-46）', () => {
    const first = open()
    first.db.appendSessionEvent(USER, SESSION, { kind: 'plan/set', payload: { runId: 'run-2', steps: [{ key: 's1' }] } })
    first.db.appendSessionEvent(USER, SESSION, { kind: 'plan/step', payload: { key: 's1', status: 'running' } })
    const beforeClose = first.db.projectSession(USER, SESSION)
    first.close()

    const reopened = new WorkspaceDb(first.dataDir, testKeyProtector)
    reopened.putSession(USER, makeSession())
    expect(reopened.listSessionEvents(USER, SESSION).map((item) => item.seq)).toEqual([1, 2])
    expect(reopened.projectSession(USER, SESSION)).toEqual(beforeClose)
    expect(reopened.appendSessionEvent(USER, SESSION, { kind: 'plan/step', payload: { key: 's1', status: 'succeeded' } })).toBe(3)
    expect(reopened.projectSession(USER, SESSION).plan.done).toBe(1)
    reopened.close()
  })

  test('账号归属沿用 sessions 行：他人既读不到也写不进', () => {
    const { db, close } = open()
    db.appendSessionEvent(USER, SESSION, { kind: 'goal/set', payload: { objective: '我的目标' } })
    expect(db.listSessionEvents('user-2', SESSION)).toEqual([])
    expect(db.projectSession('user-2', SESSION).goal.known).toBe(false)
    expect(() => db.appendSessionEvent('user-2', SESSION, { kind: 'goal/set' })).toThrow(
      tNative('workspace.sessionMissing'),
    )
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(1)
    expect(() => db.appendSessionEvent(USER, '01K000000000000000000000E9', { kind: 'goal/set' })).toThrow(
      tNative('workspace.sessionMissing'),
    )
    close()
  })

  test('三类非法入参各自拒写且不落库（AC-50）', () => {
    const { db, close } = open()
    expect(() => db.appendSessionEvent(USER, SESSION, { kind: '  ' })).toThrow(tNative('workspace.eventInvalid'))
    expect(() => db.appendSessionEvent(USER, SESSION, { kind: 'x'.repeat(65) })).toThrow(
      tNative('workspace.eventInvalid'),
    )
    expect(() =>
      db.appendSessionEvent(USER, SESSION, {
        kind: 'plan/set',
        payload: { blob: 'x'.repeat(SESSION_EVENT_MAX_BYTES) },
      }),
    ).toThrow(tNative('workspace.eventTooLarge'))
    expect(db.listSessionEvents(USER, SESSION)).toEqual([])
    // 空 payload 是合法事件（如 `plan/mode` 之外的复位）——只拒形状不合法的，不误伤
    expect(db.appendSessionEvent(USER, SESSION, { kind: 'plan/mode', payload: { active: false } })).toBe(1)
    close()
  })

  test('IPC 只剩一条只读投影通道，旧三通道与本批写事件通道都不存在（评审应修#8）', () => {
    const { invoke, close } = open()
    expect(() => invoke(IPC.sessionProjection, USER, '')).toThrow('会话标识不合法')
    expect(() => invoke(IPC.sessionProjection, USER, undefined)).toThrow('会话标识不合法')
    expect(() => invoke(IPC.sessionProjection, USER, 42)).toThrow('会话标识不合法')
    // 合并前那三条通道不得复活：同屏两张卡 = 两遍全表扫 + 两次全量折叠
    expect(invoke('session:events', USER, SESSION)).toBeUndefined()
    expect(invoke('session:plan', USER, SESSION)).toBeUndefined()
    expect(invoke('session:todo', USER, SESSION)).toBeUndefined()
    expect(invoke('session:append', USER, SESSION, { kind: 'plan/set' })).toBeUndefined()
    close()
  })
})

describe('1093 I-01 事件写盘：节流合并不丢事件（评审应修#6）', () => {
  /** 造一批只推进水位的合法事件（`kind` 走词表外的未知类同样合法：折叠时忽略、水位照常前进）。 */
  function burst(count: number, seqFrom = 0) {
    return Array.from({ length: count }, (_unused, index) => ({
      kind: 'plan/step',
      payload: { key: `s${seqFrom + index}`, status: 'running' },
    }))
  }

  test('appendSessionEvents：一批一事务连续发号，非法条目整批拒写', () => {
    const { db, close } = open()
    expect(db.appendSessionEvents(USER, SESSION, [])).toEqual([])
    expect(
      db.appendSessionEvents(USER, SESSION, [
        { kind: 'plan/set', payload: { runId: 'run-b', steps: [{ key: 's1' }, { key: 's2' }] } },
        { kind: 'plan/step', payload: { key: 's1', status: 'succeeded' } },
        { kind: 'todo/write', payload: { todos: [{ key: 't1', done: true }] } },
      ]),
    ).toEqual([1, 2, 3])
    // 单条入口 = 批量的退化形态，与批量共用同一条水位
    expect(db.appendSessionEvent(USER, SESSION, { kind: 'plan/mode', payload: { active: true } })).toBe(4)
    expect(db.listSessionEvents(USER, SESSION).map((item) => item.seq)).toEqual([1, 2, 3, 4])
    expect(db.projectSession(USER, SESSION).plan).toMatchObject({ total: 2, done: 1, planning: true })
    // 一批里混进非法条目 → 整批拒写，一条都不落（不给「半批」留存活面）
    expect(() =>
      db.appendSessionEvents(USER, SESSION, [{ kind: 'goal/set', payload: { objective: 'ok' } }, { kind: '  ' }]),
    ).toThrow(tNative('workspace.eventInvalid'))
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(4)
    close()
  })

  test('同一 tick 的连续事件写只整库重写一次（合并），且重开后读回全部事件', async () => {
    const dataDir = join(tempRoot(), 'data')
    const save = vi.spyOn(EncryptedWorkspaceSnapshot.prototype, 'save')
    const db = new WorkspaceDb(dataDir, testKeyProtector)
    db.putSession(USER, makeSession())
    const baseline = save.mock.calls.length
    for (const input of burst(5)) db.appendSessionEvent(USER, SESSION, input)
    // 事件写不再同步重写整库：这正是「每事件一次全库 serialize + 重写」被去掉的证据
    expect(save.mock.calls.length - baseline).toBe(0)
    await Promise.resolve()
    expect(save.mock.calls.length - baseline).toBe(1)
    expect(db.listSessionEvents(USER, SESSION).map((item) => item.seq)).toEqual([1, 2, 3, 4, 5])
    db.close()
    save.mockRestore()
    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    expect(reopened.listSessionEvents(USER, SESSION).map((item) => item.seq)).toEqual([1, 2, 3, 4, 5])
    reopened.close()
  })

  test('close() 同步兜底：来不及合并的写也随退出落净（不丢事件）', () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, testKeyProtector)
    db.putSession(USER, makeSession())
    db.appendSessionEvents(USER, SESSION, burst(3))
    db.close() // 同一 tick 内直接关：一次微任务都没让出去
    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    expect(reopened.listSessionEvents(USER, SESSION).map((item) => item.seq)).toEqual([1, 2, 3])
    expect(reopened.projectSession(USER, SESSION).watermark).toBe(3)
    reopened.close()
  })

  test('两个上限各自可验：单批 ≤ BATCH_MAX、单会话累计 ≤ MAX_PER_SESSION', () => {
    const { db, close } = open()
    expect(() => db.appendSessionEvents(USER, SESSION, burst(SESSION_EVENT_BATCH_MAX + 1))).toThrow(
      tNative('workspace.eventTooMany'),
    )
    expect(db.listSessionEvents(USER, SESSION)).toEqual([])
    // 恰好一批的边界放行
    expect(db.appendSessionEvents(USER, SESSION, burst(SESSION_EVENT_BATCH_MAX))).toHaveLength(
      SESSION_EVENT_BATCH_MAX,
    )
    const filled = Math.floor(SESSION_EVENT_MAX_PER_SESSION / SESSION_EVENT_BATCH_MAX)
    for (let round = 1; round < filled; round += 1) {
      db.appendSessionEvents(USER, SESSION, burst(SESSION_EVENT_BATCH_MAX, round * SESSION_EVENT_BATCH_MAX))
    }
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(filled * SESSION_EVENT_BATCH_MAX)
    expect(() => db.appendSessionEvent(USER, SESSION, { kind: 'goal/set' })).toThrow(
      tNative('workspace.eventTooMany'),
    )
    // 总量拒写同样不落库（水位不动）
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(filled * SESSION_EVENT_BATCH_MAX)
    close()
  })

  test('越界一次报全：同批多条各点名、上限两支都带数字（第四批应修#6）', () => {
    const { db, close } = open()
    const oversized = { kind: 'log/line', payload: { text: 'x'.repeat(SESSION_EVENT_MAX_BYTES + 1) } }
    let message = ''
    try {
      // 第 1 条合格、第 2 与第 4 条体积越界、第 3 条形状非法：改造前只报「撞到」的第一条
      db.appendSessionEvents(USER, SESSION, [{ kind: 'plan/set', payload: { runId: 'run-a' } }, oversized, { kind: '  ' }, oversized])
    } catch (error) {
      message = error instanceof Error ? error.message : String(error)
    }
    expect(message).toContain(`${tNative('workspace.eventTooLarge')}(#2, #4)`)
    expect(message).toContain(`${tNative('workspace.eventInvalid')}(#3)`)
    // 报全 ≠ 放宽：整批仍一条不落
    expect(db.listSessionEvents(USER, SESSION)).toEqual([])

    expect(() => db.appendSessionEvents(USER, SESSION, burst(SESSION_EVENT_BATCH_MAX + 1))).toThrow(
      `${tNative('workspace.eventTooMany')}(${SESSION_EVENT_BATCH_MAX + 1}/${SESSION_EVENT_BATCH_MAX})`,
    )
    // 单批支报完就到此为止：越界的序号面（`#n`）不得出现在条数上限的文案里
    expect(() => db.appendSessionEvents(USER, SESSION, burst(SESSION_EVENT_BATCH_MAX + 1))).not.toThrow(/#/)

    const filled = Math.floor(SESSION_EVENT_MAX_PER_SESSION / SESSION_EVENT_BATCH_MAX)
    for (let round = 0; round < filled; round += 1) {
      db.appendSessionEvents(USER, SESSION, burst(SESSION_EVENT_BATCH_MAX, round * SESSION_EVENT_BATCH_MAX))
    }
    const watermark = filled * SESSION_EVENT_BATCH_MAX
    expect(() => db.appendSessionEvent(USER, SESSION, { kind: 'goal/set' })).toThrow(
      `${tNative('workspace.eventTooMany')}(${watermark + 1}-${watermark + 1}/${SESSION_EVENT_MAX_PER_SESSION})`,
    )
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(watermark)
    close()
  })
})
