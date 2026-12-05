import { afterEach, describe, expect, test, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IPC } from '@soforge/harness-protocol'
import { deriveSessionTier, sessionLockCarrier } from '@soforge/harness-domain'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'
import type { WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import { WorkspaceDb } from '@host/main/workspace-db'
import { tNative } from '@host/main/locale'
import { registerSessionIpc } from '@host/main/bindings/ipc/session-ipc'
import type { IpcHandle, IpcServices } from '@host/main/bindings/ipc/transport'

/**
 * 1090 I-07（AC-23 写入口半段、AC-12 拒绝语义、AC-29 落盘往返）。
 *
 * 锁定断言在生产路径上只有这一处落点：`session-ipc.ts` 的 `IPC.sessionPut` 与同步引擎的
 * `store.put` 都收敛到 `WorkspaceDb.putSession`，所以这里既覆盖本机改写，也覆盖其他设备推来的脏文档。
 * 三条负向断言按 AC-23 的口径同时成立：**拒绝 + 不产生运行记录 + `revision` 不变**。
 *
 * 1090 I-07c 补两条：评审 S2 的「副本必须可写」在同步引擎侧（`workspace-sync-conflict.test.ts`），
 * 这里固化它的另一半——**新 ID 写自不一致文档仍被拒**（放宽到副本即可把正常护栏一起磨掉）；
 * 评审 M1 删掉会话级 `mode` 缓存后，仍带该字段的旧文档必须照常读得回来（AC-22 / AC-28 的前向兼容）。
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

function userMessage(
  id: string,
  lock: { productMode?: string | null; agentPresetId?: string | null } = {},
): WorkspaceSessionDoc['messages'][number] {
  const message: Record<string, unknown> = { kind: 'user', id, text: `提示词 ${id}`, time: '10:00' }
  if ('productMode' in lock) message.productMode = lock.productMode
  if ('agentPresetId' in lock) message.agentPresetId = lock.agentPresetId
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
    messages: [userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-character' })],
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    ...overrides,
  }
}

/**
 * 1090 I-07c（评审 M1）夹具：删除会话级 `mode` 后本机不再写它，但云端与旧存档里仍可能带着它
 * （I-07 曾把它当派生缓存上行/入副本）。用 `unknown` 绕开已收窄的类型，正是要测「多余字段」这一形状。
 */
function legacySession(mode: string, overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
  return { ...makeSession(overrides), mode } as unknown as WorkspaceSessionDoc
}

/** 打开数据库并接上真实 IPC 写入口；`harness:invoke` 挂计数器，用来证明拒绝路径没启跑 */
function open() {
  const db = new WorkspaceDb(join(tempRoot(), 'data'), testKeyProtector)
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const invokeCalls: string[] = []
  const handle = ((channel: string, fn: (event: unknown, ...args: unknown[]) => unknown) => {
    handlers.set(channel, (...args) => {
      invokeCalls.push(channel)
      return fn(...args)
    })
  }) as IpcHandle
  const services = {
    db,
    authStore: { currentUserId: () => USER },
  } as unknown as IpcServices
  registerSessionIpc(handle, services)
  const putViaIpc = (doc: WorkspaceSessionDoc) => handlers.get(IPC.sessionPut)?.({} as never, doc)
  return {
    db,
    putViaIpc,
    channelsOf: () => invokeCalls,
    resetCalls: () => {
      invokeCalls.length = 0
    },
    harnessInvokeCalls: () => invokeCalls.filter((channel) => channel === IPC.harnessInvoke).length,
    close: () => db.close(),
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.clearAllMocks()
})

describe('1090 I-07 宿主写入口：sessionLocked 拒绝改写（AC-12 / AC-23）', () => {
  test('sessionLocked：IPC 改档位被拒且不产生运行记录、revision 不变', () => {
    const { db, putViaIpc, channelsOf, resetCalls, harnessInvokeCalls } = open()
    expect(putViaIpc(makeSession())).toBeNull()
    const storedBefore = db.listAllSessions(USER)[0]
    expect(deriveSessionTier(storedBefore)).toBe('analyze')
    resetCalls() // 只统计这一次「改档位」尝试

    // 复刻被删掉的原地改写：首条消息档位换成 minimal 再落盘（I-07c M1 后会话级 `mode` 已不存在，
    // 改写只能落在权威载体——消息内嵌值上，这正是本条断言要拦的那一处）
    const rewritten = makeSession({
      messages: [userMessage('m1', { productMode: 'minimal', agentPresetId: 'agent-character' })],
      updatedAt: 9,
    })
    let failure: unknown = null
    try {
      putViaIpc(rewritten)
    } catch (error) {
      failure = error
    }
    expect(failure, '锁定字段被改写却没有拒绝').toBeInstanceOf(Error)
    expect((failure as Error).message).toBe(tNative('workspace.sessionLocked'))
    // 三条负向断言：拒绝 + 不产生运行记录（本轮只触达 session:put，未走 harness:invoke）+ revision 不变
    expect(channelsOf(), '锁定拒绝路径不得触达 harness:invoke').toEqual([IPC.sessionPut])
    expect(harnessInvokeCalls()).toBe(0)
    const stored = db.listAllSessions(USER)[0]
    expect(stored.revision).toBe(storedBefore.revision)
    expect(stored.updatedAt).toBe(storedBefore.updatedAt)
    expect(stored.messages).toEqual(storedBefore.messages)
    expect(deriveSessionTier(stored)).toBe('analyze')
    expect(sessionLockCarrier(stored).agentPresetId).toBe('agent-character')
  })

  test('sessionLocked：智能体改写同样拒绝；携带另一档的新 id 副本照常放行', () => {
    const { db, putViaIpc } = open()
    putViaIpc(makeSession())
    expect(() => putViaIpc(makeSession({
      messages: [userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-ecommerce' })],
    }))).toThrow(tNative('workspace.sessionLocked'))
    // I-07b 的本地优先副本：不同 id 携带另一档必须放行，否则冲突副本写不进去
    expect(putViaIpc(makeSession({
      id: '01K00000000000000000000B2',
      title: '会话（副本）',
      messages: [userMessage('m1', { productMode: 'minimal', agentPresetId: 'agent-ecommerce' })],
      revision: 0,
    }))).toBeNull()
    expect(db.listAllSessions(USER).map((doc) => deriveSessionTier(doc)).sort()).toEqual(['analyze', 'minimal'])
  })

  test('评审 S2 的另一半：新 ID 写「自身多值」的文档仍被拒——副本可写靠归一，不靠放宽规则 1', () => {
    const { db, putViaIpc } = open()
    putViaIpc(makeSession())
    // 冲突副本是新 ID：`stored` 为空，此时还能拦住它的只有规则 1（incoming 自身多值）。
    // 把这一条放宽成「新 ID 一律放行」就能让同步写进去，但那同时废掉正常写入护栏，故固化现状。
    const dirty = makeSession({
      id: '01K00000000000000000000C3',
      title: '会话（自不一致副本）',
      messages: [
        userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-scene' }),
        userMessage('m2', { productMode: 'minimal', agentPresetId: 'agent-scene' }),
      ],
      revision: 0,
    })
    expect(sessionLockCarrier(dirty).inconsistent, '夹具本身必须自不一致').toBe(true)
    expect(() => putViaIpc(dirty)).toThrow(tNative('workspace.sessionLocked'))
    // 同一份内容按载体首值归一后（`workspaceSync.ts` 的 normalizeCopyLock 做的事）写得进去，正文不动
    expect(putViaIpc(makeSession({
      id: '01K00000000000000000000D4',
      title: '会话（归一副本）',
      messages: [
        userMessage('m1', { productMode: 'analyze', agentPresetId: 'agent-scene' }),
        userMessage('m2', { productMode: 'analyze', agentPresetId: 'agent-scene' }),
      ],
      revision: 0,
    }))).toBeNull()
    expect(db.listAllSessions(USER).map((doc) => doc.id).sort()).toEqual(
      ['01K000000000000000000000A1', '01K00000000000000000000D4'].sort(),
    )
  })

  test('空会话与历史会话允许补齐锁定值，补齐后立刻变严格（历史会话兼容）', () => {
    const { db, putViaIpc } = open()
    // 建会话时还没有档位（旧客户端形状）
    putViaIpc(makeSession({ messages: [userMessage('m1')] }))
    expect(deriveSessionTier(db.listAllSessions(USER)[0])).toBeNull()
    putViaIpc(makeSession({ messages: [userMessage('m1', { productMode: 'create' })], revision: 2 }))
    expect(deriveSessionTier(db.listAllSessions(USER)[0])).toBe('create')
    expect(() => putViaIpc(makeSession({ messages: [userMessage('m1', { productMode: 'analyze' })] }))).toThrow(
      tNative('workspace.sessionLocked'),
    )
  })
})

describe('1090 I-07 落盘往返：权威载体是消息内嵌值，不是顶层缓存', () => {
  test('旧文档残留顶层 mode 不影响判定：档位仍取消息内嵌值，且该字段不入列（I-07c M1 前向兼容）', () => {
    const { db, putViaIpc } = open()
    // I-07 曾把会话级 `mode` 当派生缓存写进文档，本批删掉声明与写点；旧存档与冲突副本里仍可能留着一个滞后值
    putViaIpc(legacySession('minimal'))
    const readBack = db.listAllSessions(USER)[0]
    // 宿主按白名单列落库：顶层 mode 没有对应列（AC-22 不新增列），残留值既不入库也不参与判定
    expect('mode' in readBack).toBe(false)
    expect(readBack.skill).toBe('t2i')
    expect(deriveSessionTier(readBack)).toBe('analyze')
    expect(sessionLockCarrier(readBack)).toEqual({
      productMode: 'analyze',
      agentPresetId: 'agent-character',
      inconsistent: false,
    })
    // 删写点后的下一次正常保存（不再带缓存）不得被误判成改写
    expect(() => putViaIpc(makeSession({ revision: 2, updatedAt: 3 }))).not.toThrow()
    expect(deriveSessionTier(db.listAllSessions(USER)[0])).toBe('analyze')
  })

  test('会话随工作区归档再恢复：mode、skill、agentPresetId 三字段深度相等，deletedAt 软删语义不变（AC-17）', () => {
    const { db, putViaIpc } = open()
    db.addWorkspace(USER, tempRoot())
    const workspace = db.listWorkspaces(USER).find((doc) => !doc.isDefault)
    expect(workspace, '测试需要一个可归档的非默认工作区').toBeTruthy()
    putViaIpc(makeSession({ workspaceId: workspace!.id }))
    const carrier = (doc: WorkspaceSessionDoc) => ({
      mode: deriveSessionTier(doc),
      skill: doc.skill,
      agentPresetId: sessionLockCarrier(doc).agentPresetId,
    })
    const before = db.listAllSessions(USER)[0]
    db.archiveWorkspace(USER, workspace!.id)
    // 归档只动 workspaces.archived：会话文档不得被重写（锁定字段因此也不会丢）
    expect(db.listSessions(USER).map((doc) => doc.id)).toContain(before.id)
    expect(carrier(db.listAllSessions(USER)[0])).toEqual(carrier(before))
    db.restoreWorkspace(USER, workspace!.id)
    const after = db.listAllSessions(USER)[0]
    expect(carrier(after)).toEqual(carrier(before))
    expect(after.messages).toEqual(before.messages)
    // 墓碑（回收站式软删）只改 deleted_at，锁定字段不动
    db.removeSession(after.id, USER)
    const tombstone = db.listAllSessions(USER)[0]
    expect(tombstone.deletedAt).not.toBeNull()
    expect(carrier(tombstone)).toEqual(carrier(before))
    expect(tombstone.revision).toBe(after.revision + 1)
  })
})
