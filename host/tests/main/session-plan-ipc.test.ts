import { afterEach, describe, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IPC } from '@soforge/harness-protocol'
import type { SessionPlanSetInput } from '@soforge/harness-protocol'
import { foldSessionEvents } from '@soforge/harness-domain'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'
import type { WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import { WorkspaceDb } from '@host/main/workspace-db'
import { registerSessionIpc } from '@host/main/bindings/ipc/session-ipc'
import type { IpcHandle, IpcServices } from '@host/main/bindings/ipc/transport'

/**
 * 1093 I-05：规划写路径（`session:plan-set`）的宿主判据。
 *
 * 五条可独立转红的断言：
 * 1. **全链路**：进入规划 → 写草稿 → 提交评审 → 批准，每一步都只追加事件、投影重折；
 * 2. **缺标题不落库**：提交/批准缺标题被拒且给出中文原因，事件数不变；
 * 3. **继续规划**：评审态可以带着改过的正文回到规划中（允许无标题草稿）；
 * 4. **幂等**：重复动作不再追加事件；退出在评审/规划外是空操作；
 * 5. **旁路不成立**：`sessions.messages_json` 里没有任何 plan/todo 消息，投影不是第二份真值。
 */

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

const roots: string[] = []
const USER = 'user-1'
const SESSION = '01K000000000000000000000F1'

const testKeyProtector: WorkspaceKeyProtector = {
  available: () => true,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-session-plan-'))
  roots.push(dir)
  return dir
}

function makeSession(): WorkspaceSessionDoc {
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
  }
}

function open() {
  const dataDir = join(tempRoot(), 'data')
  const db = new WorkspaceDb(dataDir, testKeyProtector)
  db.putSession(USER, makeSession())
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const handle = ((channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
    handlers.set(channel, fn)
  }) as IpcHandle
  const services = { db, authStore: { currentUserId: () => USER } } as unknown as IpcServices
  registerSessionIpc(handle, services)
  const raw = (userId: string, input: SessionPlanSetInput) =>
    handlers.get(IPC.sessionPlanSet)!({} as never, userId, input) as ReturnType<WorkspaceDb['projectSession']>
  const invoke = (input: SessionPlanSetInput) => raw(USER, input)
  return { db, invoke, raw, close: () => db.close() }
}

const draftBody = '# 海报计划\n\n- [ ] 收集参考\n- [x] 定色调'

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.clearAllMocks()
})

describe('1093 I-05 规划写路径：全链路', () => {
  test('进入规划 → 写草稿 → 提交评审 → 批准：只有事件增长，投影每次重折', () => {
    const { db, invoke, close } = open()

    const entered = invoke({ sessionId: SESSION, action: 'enter' })
    expect(entered.plan).toMatchObject({ known: true, planning: true, review: 'none' })

    const written = invoke({ sessionId: SESSION, action: 'write', body: draftBody })
    expect(written.plan).toMatchObject({
      title: '海报计划',
      body: draftBody,
      review: 'none',
      planning: true,
    })
    expect(written.todo.items.map((item) => ({ key: item.key, done: item.done }))).toEqual([
      { key: 'item-1', done: false },
      { key: 'item-2', done: true },
    ])
    expect(written.todo.done).toBe(1)

    const submitted = invoke({ sessionId: SESSION, action: 'submit', body: draftBody })
    expect(submitted.plan.review).toBe('pending')
    expect(submitted.plan.planning).toBe(false)

    const approved = invoke({ sessionId: SESSION, action: 'approve' })
    expect(approved.plan.review).toBe('approved')
    expect(approved.plan.planning).toBe(false)
    expect(approved.plan.body).toBe(draftBody)

    // 投影 = 折叠读回的事件；没有任何旁路真值。
    const events = db.listSessionEvents(USER, SESSION)
    expect(approved).toEqual(foldSessionEvents(events))
    expect(events.map((event) => event.kind)).toEqual([
      'plan/mode',
      'plan/set',
      'todo/write',
      'plan/mode',
      'plan/mode',
    ])
    expect(events.map((event) => event.seq)).toEqual([1, 2, 3, 4, 5])

    // 会话消息（messages_json）里没有 plan/todo：计划卡只由投影物化。
    const persisted = db.listAllSessions(USER)[0]!
    expect(persisted.messages.map((message) => message.kind)).toEqual(['user'])
    expect(JSON.stringify(persisted.messages)).not.toContain('"kind":"plan"')
    expect(JSON.stringify(persisted.messages)).not.toContain('"kind":"todo"')
    close()
  })

  test('写入沿用同一 runId：进入→写→改正文后仍是一份计划（新 runId 不属于本轮）', () => {
    const { db, invoke, close } = open()
    invoke({ sessionId: SESSION, action: 'enter' })
    invoke({ sessionId: SESSION, action: 'write', body: '# 第一版\n- [ ] A' })
    const second = invoke({ sessionId: SESSION, action: 'write', body: '# 第二版\n- [ ] B' })
    expect(second.plan.title).toBe('第二版')
    expect(second.plan.total).toBe(0)
    expect(second.todo.items.map((item) => item.title)).toEqual(['B'])
    expect(second.plan.review).toBe('none')
    expect(second.plan.planning).toBe(true)
    close()
  })
})

describe('1093 I-05 规划写路径：拒绝与幂等', () => {
  test('缺标题的提交/批准各自被拒且事件数不变；继续规划允许无标题草稿', () => {
    const { db, invoke, close } = open()
    invoke({ sessionId: SESSION, action: 'enter' })
    const before = db.listSessionEvents(USER, SESSION).length
    expect(() => invoke({ sessionId: SESSION, action: 'submit', body: '没有标题的正文\n- [ ] A' })).toThrow('标题')
    expect(() => invoke({ sessionId: SESSION, action: 'write', body: '   ' })).toThrow('正文')
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(before)

    invoke({ sessionId: SESSION, action: 'write', body: draftBody })
    invoke({ sessionId: SESSION, action: 'submit', body: draftBody })
    const atReview = db.listSessionEvents(USER, SESSION).length
    expect(() => invoke({ sessionId: SESSION, action: 'approve', body: '改过后没有标题' })).toThrow('标题')
    expect(db.listSessionEvents(USER, SESSION)).toHaveLength(atReview)

    // 继续规划：允许无标题草稿（评审打回是正常路径，不能卡在「必须有标题」）。
    const back = invoke({ sessionId: SESSION, action: 'keep-planning', body: '无标题草稿正文' })
    expect(back.plan.review).toBe('none')
    expect(back.plan.planning).toBe(true)
    expect(back.plan.title).toBe('')
    expect(back.plan.body).toBe('无标题草稿正文')
    close()
  })

  test('重复动作不再追加事件：enter/write/submit/approve/exit 全是幂等', () => {
    const { db, invoke, close } = open()
    const count = () => db.listSessionEvents(USER, SESSION).length

    invoke({ sessionId: SESSION, action: 'enter' })
    expect(count()).toBe(1)
    invoke({ sessionId: SESSION, action: 'enter' })
    expect(count()).toBe(1)

    invoke({ sessionId: SESSION, action: 'write', body: draftBody })
    expect(count()).toBe(3)
    invoke({ sessionId: SESSION, action: 'write', body: draftBody })
    expect(count()).toBe(3)

    invoke({ sessionId: SESSION, action: 'submit', body: draftBody })
    expect(count()).toBe(4)
    invoke({ sessionId: SESSION, action: 'submit', body: draftBody })
    expect(count()).toBe(4)

    invoke({ sessionId: SESSION, action: 'approve' })
    expect(count()).toBe(5)
    const locked = invoke({ sessionId: SESSION, action: 'approve' })
    expect(count()).toBe(5)
    expect(locked.plan.review).toBe('approved')

    // 已锁定后退出是空操作；再次进入规划才开新相位。
    invoke({ sessionId: SESSION, action: 'exit' })
    expect(count()).toBe(5)
    const replan = invoke({ sessionId: SESSION, action: 'enter' })
    expect(count()).toBe(6)
    expect(replan.plan.planning).toBe(true)
    expect(replan.plan.review).toBe('none')
    close()
  })

  test('待评审态禁止直接改写与重新进入；退出评审回到锁定态', () => {
    const { invoke, close } = open()
    invoke({ sessionId: SESSION, action: 'enter' })
    invoke({ sessionId: SESSION, action: 'write', body: draftBody })
    invoke({ sessionId: SESSION, action: 'submit', body: draftBody })
    expect(() => invoke({ sessionId: SESSION, action: 'write', body: '# 偷改\n正文' })).toThrow('待评审')
    expect(() => invoke({ sessionId: SESSION, action: 'enter' })).toThrow('待评审')
    expect(() => invoke({ sessionId: SESSION, action: 'submit', body: '# 偷改\n正文' })).toThrow('不可修改')
    const exited = invoke({ sessionId: SESSION, action: 'exit' })
    expect(exited.plan.review).toBe('none')
    expect(exited.plan.planning).toBe(false)
    close()
  })

  test('未记录计划的会话：退出是空操作，写入直接成为第一版计划', () => {
    const { db, invoke, close } = open()
    const nothing = invoke({ sessionId: SESSION, action: 'exit' })
    expect(db.listSessionEvents(USER, SESSION)).toEqual([])
    expect(nothing.plan.known).toBe(false)

    const written = invoke({ sessionId: SESSION, action: 'write', body: draftBody })
    expect(written.plan.known).toBe(true)
    expect(written.plan.title).toBe('海报计划')
    expect(written.plan.planning).toBe(true)
    close()
  })

  test('会话归属沿用 sessions 行：他人不能写别人的规划', () => {
    const { db, raw, close } = open()
    expect(() => raw('user-2', { sessionId: SESSION, action: 'enter' })).toThrow()
    expect(db.listSessionEvents(USER, SESSION)).toEqual([])
    close()
  })
})
