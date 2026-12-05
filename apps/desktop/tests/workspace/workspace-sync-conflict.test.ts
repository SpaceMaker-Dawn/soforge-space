import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  WORKSPACE_DEFAULT_ID,
  assertSessionLock,
  deriveSessionTier,
  sessionLockCarrier,
  type WorkspaceDoc,
  type WorkspaceMessageDoc,
  type WorkspaceSessionDoc,
} from '@soforge/harness-domain'
import { reconcileInterruptedMessages } from '@core/domain/session'
import {
  createWorkspaceSync,
  type WorkspaceSyncApi,
  type WorkspaceSyncPorts,
} from '@core/workspace/data/workspaceSync'

/**
 * 1090 I-07b（AC-30 具名单测，目标 `core/workspace/data/workspaceSync.ts` 的 `resolveConflict`）。
 *
 * 用例只依赖同步引擎的公开契约（ports + 文档形状），不断言实现行的位置；
 * 「云端内容是否被采纳」「副本是否留下」都用**内容标记**判断（标题与首条消息文本），
 * 因此即使源分支还没有档位/智能体锁定字段，这三条护栏照样可证（自包含）。
 */

const USER = 'user-1'
let copySeq = 0

function workspace(id: string, archived = false): WorkspaceDoc {
  return {
    schemaVersion: 1,
    id,
    userId: USER,
    name: `工作区 ${id}`,
    icon: 'i-folder',
    color: '#38bdf8',
    pinned: id === WORKSPACE_DEFAULT_ID,
    archived,
    createdAt: 1,
    updatedAt: 1,
    revision: 1,
    sync: { state: 'synced', lastSyncedAt: 1, remoteRevision: 1 },
  }
}

/** `marker` 同时进标题与首条消息——用它判断哪一份内容留下了，与锁定字段无关 */
function docOf(marker: string, overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: 'session-a',
    userId: USER,
    workspaceId: WORKSPACE_DEFAULT_ID,
    skill: 't2i',
    title: `会话 ${marker}`,
    cover: null,
    imageCount: 1,
    messages: [{ kind: 'user', id: 'm1', text: `内容 ${marker}`, time: '10:00' }],
    createdAt: 1,
    updatedAt: 100,
    revision: 7,
    deletedAt: null,
    sync: { state: 'pending', lastSyncedAt: null, remoteRevision: 3 },
    ...overrides,
  }
}

/** 带锁定字段的版本（只在本文件的两条锁定用例里用，其余断言不依赖它） */
function lockedDoc(marker: string, tier: string, preset: string, overrides: Partial<WorkspaceSessionDoc> = {}) {
  const message = {
    kind: 'user',
    id: 'm1',
    text: `内容 ${marker}`,
    time: '10:00',
    productMode: tier,
    agentPresetId: preset,
  } as unknown as WorkspaceMessageDoc
  return docOf(marker, { ...overrides, messages: [message] })
}

/**
 * `lockGate` 复刻宿主写入口的锁定门禁（`host/src/main/workspace-db.ts` 的 `putSession`：
 * `assertSessionLock(stored, incoming)` 非空即抛）。默认关闭以保持既有用例只管「内容归属」；
 * I-07c 的 S2 用例必须打开它——不打开，本文件永远写得出任何脏文档，评审判定的卡点在测试里不可见。
 */
/**
 * 自不一致的对端文档（1090 I-07c，评审 S2）：同一会话里出现两个档位/智能体——
 * 只可能来自另一台设备对已锁定会话的原地改写（宿主门禁在本机拦得住，云端与历史数据拦不住）。
 * 它是「脏云端文档」的最小形状：`sessionLockCarrier` 首值照旧返回，`inconsistent` 为真。
 */
function mixedDoc(overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
  const message = (id: string, tier: string, preset: string): WorkspaceMessageDoc =>
    ({ kind: 'user', id, text: `内容 对端 ${id}`, time: '10:00', productMode: tier, agentPresetId: preset }) as unknown as WorkspaceMessageDoc
  return docOf('对端', {
    ...overrides,
    messages: [message('m1', 'analyze', 'agent-scene'), message('m2', 'minimal', 'agent-scene')],
  })
}

function memoryStore(
  initial: WorkspaceSessionDoc[],
  workspaces: WorkspaceDoc[] = [workspace(WORKSPACE_DEFAULT_ID)],
  options: { lockGate?: boolean } = {},
) {
  const docs = new Map(initial.map((item) => [item.id, item]))
  const metas = new Map(workspaces.map((item) => [item.id, item]))
  return {
    docs,
    put: vi.fn(async (doc: WorkspaceSessionDoc) => {
      if (options.lockGate && assertSessionLock(docs.get(doc.id) ?? null, doc)) {
        throw new Error('workspace.sessionLocked')
      }
      docs.set(doc.id, doc)
    }),
    listAll: vi.fn(async () => [...docs.values()]),
    putWorkspace: vi.fn(async (doc: WorkspaceDoc) => {
      metas.set(doc.id, doc)
    }),
    listWorkspaces: vi.fn(async () => [...metas.values()]),
  }
}

function conflict(current: WorkspaceSessionDoc | null) {
  return Object.assign(new Error('云端已有新版本'), { code: 409, data: { reason: 'revision', current } })
}

function harness(options: {
  store: ReturnType<typeof memoryStore>
  push: WorkspaceSyncApi['push']
  pull?: WorkspaceSyncApi['pull']
  /** 传入即改用带状态的游标（S2 用例要断言「游标是否推进」，固定 0 的游标证不了卡死） */
  cursorState?: { value: number }
}) {
  const onComplete = vi.fn()
  const ports: WorkspaceSyncPorts = {
    userId: USER,
    store: options.store,
    api: {
      push: options.push,
      pull: options.pull ?? vi.fn(async () => ({ sessions: [], cursor: 1, hasMore: false, latestSeq: 1 })),
      uploadMedia: vi.fn(),
      listWorkspaces: vi.fn(async () => ({ workspaces: [workspace(WORKSPACE_DEFAULT_ID)] })),
      pushWorkspace: vi.fn(async (_id, body) => ({ workspace: body.workspace, revision: 1, updatedAt: 1 })),
    },
    fetchImage: async () => null,
    fetchThumbnail: async () => null,
    resolveRemoteUrl: (url) => url,
    copySuffix: () => '（对端副本）',
    cursor: options.cursorState
      ? {
          read: () => options.cursorState!.value,
          write: (value: number) => {
            options.cursorState!.value = value
          },
          reset: () => {
            options.cursorState!.value = 0
          },
        }
      : { read: () => 0, write: () => {}, reset: () => {} },
    isGenerating: () => false,
    syncMedia: false,
    createId: () => `COPY-${(copySeq += 1)}`,
    onComplete,
  }
  return { ports, engine: createWorkspaceSync(ports), onComplete }
}

afterEach(() => {
  copySeq = 0
})

describe('1090 I-07b resolveConflict：多设备冲突一律本地优先（AC-30）', () => {
  test('AC-30 ① resolveConflict 本地胜：原 ID 文档保持本机内容，云端整篇未被采纳', async () => {
    const local = docOf('本机')
    const peer = docOf('对端', { revision: 12, updatedAt: 200, title: '会话 对端' })
    const store = memoryStore([local])
    const push = vi.fn(async () => {
      throw conflict(peer)
    })
    const { engine, onComplete } = harness({ store, push })

    const summary = await engine.sync()

    // ① 本机文档内容与冲突前一致，且明确不等于对端内容
    const kept = store.docs.get(local.id)
    expect(kept, '原 ID 文档不应消失').toBeTruthy()
    expect(kept?.title).toBe('会话 本机')
    expect(kept?.messages).toEqual(local.messages)
    expect(kept?.messages).not.toEqual(peer.messages)
    expect(kept?.title).not.toBe(peer.title)
    expect(kept?.revision).toBe(local.revision)
    // 基线推到对端修订号：下一轮由本机覆盖云端，而不是每轮重复留副本
    expect(kept?.sync).toEqual({ state: 'pending', lastSyncedAt: null, remoteRevision: 12 })
    expect(summary.pushed).toBe(0)
    // ③ 覆盖可见：冲突计数随 onComplete 一起交给宿主（提示与列表刷新都由它驱动）
    expect(summary.conflicts).toBe(1)
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete.mock.calls[0]?.[0]?.conflicts).toBeGreaterThan(0)
    engine.dispose()
  })

  test('AC-30 ② resolveConflict 副本留给败方：对端整篇另存、身份重挂本机且可打开', async () => {
    const local = docOf('本机')
    const peer = docOf('对端', {
      id: 'session-a',
      revision: 12,
      userId: USER,
      messages: [
        { kind: 'user', id: 'm1', text: '内容 对端', time: '10:00' },
        { kind: 'user', id: 'm2', text: '内容 对端 2', time: '10:05' },
      ],
    })
    const store = memoryStore([local])
    const { engine } = harness({
      store,
      push: vi.fn(async () => {
        throw conflict(peer)
      }),
    })
    const summary = await engine.sync()

    const copies = [...store.docs.values()].filter((item) => item.id !== local.id)
    expect(copies).toHaveLength(1)
    const copy = copies[0]!
    // 副本内容 = 对端整篇（不是本机第二份）
    expect(copy.messages).toEqual(peer.messages)
    expect(copy.messages).not.toEqual(local.messages)
    expect(store.docs.get(local.id)?.messages).toEqual(local.messages)
    // 身份全部重挂本机：新 id、本机账号、本机可展示的工作区、标题带后缀、待推送
    expect(copy.id).not.toBe(local.id)
    expect(copy.id).toBeTruthy()
    expect(copy.userId).toBe(USER)
    expect(copy.workspaceId).toBe(WORKSPACE_DEFAULT_ID)
    expect(copy.title).toBe('会话 对端（对端副本）')
    expect(copy.revision).toBe(0)
    expect(copy.deletedAt).toBeNull()
    expect(copy.sync.state).toBe('pending')
    expect(copy.sync.remoteRevision).toBeNull()
    expect(summary.conflicts).toBe(1)
    engine.dispose()
  })

  test('AC-30 ② 副本落位：对端工作区在本机不可展示时落默认工作区，仍能在列表打开', async () => {
    const local = docOf('本机')
    const peer = docOf('对端', { revision: 12, workspaceId: 'ws-from-other-device' })
    const store = memoryStore([local], [workspace(WORKSPACE_DEFAULT_ID), workspace('ws-archived', true)])
    const { engine } = harness({
      store,
      push: vi.fn(async () => {
        throw conflict(peer)
      }),
    })
    await engine.sync()

    const copy = [...store.docs.values()].find((item) => item.id !== local.id)!
    expect(copy.workspaceId).toBe(WORKSPACE_DEFAULT_ID)
    expect(copy.deletedAt).toBeNull()
    // 本机认得且未归档的工作区照原样沿用（同一 ID 命名空间，无远端映射表）
    const localPeer = docOf('对端', { revision: 12, workspaceId: 'ws-archived' })
    const archivedCopyStore = memoryStore([docOf('本机', { workspaceId: 'ws-archived' })], [
      workspace(WORKSPACE_DEFAULT_ID),
      workspace('ws-archived', true),
    ])
    const second = harness({
      store: archivedCopyStore,
      push: vi.fn(async () => {
        throw conflict(localPeer)
      }),
    })
    await second.engine.sync()
    const remapped = [...archivedCopyStore.docs.values()].find((item) => !item.title.includes('本机'))!
    expect(remapped.workspaceId, '归档工作区里的副本看不见，等于没留副本').toBe(WORKSPACE_DEFAULT_ID)
    engine.dispose()
    second.engine.dispose()
  })

  test('AC-30 行为不变：云端查无此文档（ID 被其他账号占用）时仍保留本机副本并摘除原 ID', async () => {
    const local = docOf('本机')
    const store = memoryStore([local])
    const push = vi.fn(async () => {
      throw conflict(null)
    })
    const { engine, onComplete } = harness({ store, push })
    const summary = await engine.sync()

    // 第一次以 baseRevision 重试仍冲突 → 走既有墓碑分支：fork 本机、原 ID 软删
    expect(push).toHaveBeenCalledTimes(2)
    const copy = [...store.docs.values()].find((item) => item.id !== local.id)!
    expect(copy.messages).toEqual(local.messages)
    expect(copy.deletedAt).toBeNull()
    expect(copy.revision).toBe(0)
    const tombstone = store.docs.get(local.id)!
    expect(tombstone.deletedAt).not.toBeNull()
    expect(tombstone.sync.state).toBe('synced')
    expect(summary.conflicts).toBe(1)
    expect(onComplete.mock.calls[0]?.[0]?.conflicts).toBe(1)
    engine.dispose()
  })

  test('AC-30 对端是墓碑时不另存副本：本机内容原地保留', async () => {
    const local = docOf('本机')
    const peer = docOf('对端', { revision: 12, deletedAt: 500 })
    const store = memoryStore([local])
    const { engine } = harness({
      store,
      push: vi.fn(async () => {
        throw conflict(peer)
      }),
    })
    await engine.sync()
    expect([...store.docs.keys()]).toEqual([local.id])
    expect(store.docs.get(local.id)?.messages).toEqual(local.messages)
    engine.dispose()
  })

  test('AC-30 与 AC-29 同向：本地胜后锁定字段取本地首值，对端首值留在副本里', async () => {
    const local = lockedDoc('本机', 'analyze', 'agent-character')
    const peer = lockedDoc('对端', 'minimal', 'agent-ecommerce', { revision: 12 })
    const store = memoryStore([local])
    const { engine } = harness({
      store,
      push: vi.fn(async () => {
        throw conflict(peer)
      }),
    })
    await engine.sync()

    expect(deriveSessionTier(store.docs.get(local.id)!)).toBe('analyze')
    expect(sessionLockCarrier(store.docs.get(local.id)!).agentPresetId).toBe('agent-character')
    const copy = [...store.docs.values()].find((item) => item.id !== local.id)!
    expect(deriveSessionTier(copy)).toBe('minimal')
    expect(sessionLockCarrier(copy).agentPresetId).toBe('agent-ecommerce')
    engine.dispose()
  })

  test('AC-18 reconcile：读档改判未收敛运行时保留锁定首值，仅在确有变化时递增 revision', () => {
    const locked = lockedDoc('本机', 'create', 'agent-character')
    const withRunning: WorkspaceSessionDoc = {
      ...locked,
      messages: [
        ...locked.messages,
        {
          kind: 'agent',
          id: 'a1',
          time: '10:02',
          agentRunId: 'run-1',
          presetId: 'agent-character',
          agentName: '角色设定',
          mode: 'analyze',
          input: '章节',
          status: 'running',
          steps: [],
          images: [],
        },
      ],
    }
    const reconciled = reconcileInterruptedMessages(withRunning)
    expect(reconciled.interrupted).toBe(true)
    expect(reconciled.revision).toBe(withRunning.revision + 1)
    // 只增字段随对象展开保留：首条消息的档位与智能体不因读档改判而丢失
    const derived = { ...withRunning, messages: reconciled.messages } as WorkspaceSessionDoc
    expect(deriveSessionTier(derived)).toBe('create')
    expect(sessionLockCarrier(derived).agentPresetId).toBe('agent-character')
    // 已收敛的存档：revision 不动（否则每轮读档都改写文档、触发无谓推送）
    const settled = reconcileInterruptedMessages(locked)
    expect(settled).toEqual({ messages: locked.messages, revision: locked.revision, interrupted: false })
  })
})

describe('1090 I-07b 拉取侧：对端改写锁定值不再整篇采纳', () => {
  test('已同步的本地文档遇到锁定改写：走同一个 resolveConflict 本地优先，同步不报错', async () => {
    const local = lockedDoc('本机', 'analyze', 'agent-character', {
      sync: { state: 'synced', lastSyncedAt: 50, remoteRevision: 3 },
    })
    const remote = lockedDoc('对端', 'minimal', 'agent-ecommerce', {
      revision: 9,
      sync: { state: 'synced', lastSyncedAt: 60, remoteRevision: 9 },
    })
    const store = memoryStore([local])
    const { engine, onComplete } = harness({
      store,
      push: vi.fn(async (_id, body) => ({ doc: body.doc as WorkspaceSessionDoc, revision: 1, updatedAt: 1, serverSeq: 1 })),
      pull: vi.fn(async () => ({ sessions: [remote], cursor: 5, hasMore: false, latestSeq: 5 })),
    })
    const summary = await engine.sync()

    expect(summary.error, '锁定改写必须按冲突处理，不能把整轮同步打挂').toBeUndefined()
    expect(summary.conflicts).toBe(1)
    expect(deriveSessionTier(store.docs.get(local.id)!)).toBe('analyze')
    expect(store.docs.get(local.id)?.messages).toEqual(local.messages)
    const copy = [...store.docs.values()].find((item) => item.id !== local.id)!
    expect(deriveSessionTier(copy)).toBe('minimal')
    expect(onComplete.mock.calls[0]?.[0]?.conflicts).toBe(1)
    engine.dispose()
  })

  test('对端只是补齐锁定值（历史会话）时照常采纳，不算冲突', async () => {
    const local = docOf('本机', { sync: { state: 'synced', lastSyncedAt: 50, remoteRevision: 3 } })
    const remote = lockedDoc('本机', 'analyze', 'agent-character', {
      revision: 4,
      sync: { state: 'synced', lastSyncedAt: 60, remoteRevision: 4 },
    })
    const store = memoryStore([local])
    const { engine } = harness({
      store,
      push: vi.fn(async (_id, body) => ({ doc: body.doc as WorkspaceSessionDoc, revision: 1, updatedAt: 1, serverSeq: 1 })),
      pull: vi.fn(async () => ({ sessions: [remote], cursor: 5, hasMore: false, latestSeq: 5 })),
    })
    const summary = await engine.sync()
    expect(summary.conflicts).toBe(0)
    expect(store.docs.get(local.id)?.messages).toEqual(remote.messages)
    engine.dispose()
  })

  test('AC-30 链路补强：档位改写走拉取侧护栏时 onComplete 收到 conflicts>0，且同一条云端文档不重复刷副本', async () => {
    // 不依赖推送报 409：另一台设备把已锁定档位改成别的取值，本机在这一轮拉取里就要把冲突计数
    // 交给宿主（渲染层的提示与列表刷新只认 summary.conflicts）。同步按轮反复跑，副本不得成串刷。
    const local = lockedDoc('本机', 'minimal', 'agent-scene', {
      revision: 3,
      sync: { state: 'synced', lastSyncedAt: 70, remoteRevision: 3 },
    })
    const peer = lockedDoc('对端', 'create', 'agent-scene', {
      revision: 10,
      skill: 'agent-scene',
      userId: 'other-user',
      workspaceId: 'ws-from-other-device',
    })
    const store = memoryStore([local])
    const { engine, onComplete } = harness({
      store,
      push: vi.fn(async (_id, body) => ({
        doc: body.doc as WorkspaceSessionDoc,
        revision: 11,
        updatedAt: 1,
        serverSeq: 11,
      })),
      pull: vi.fn(async () => ({ sessions: [peer], cursor: 10, hasMore: false, latestSeq: 10 })),
    })

    const first = await engine.sync()
    expect(onComplete, 'onComplete 是渲染层提示与刷新的唯一入口').toHaveBeenCalledTimes(1)
    expect(onComplete.mock.calls[0]?.[0]?.conflicts, '宿主收到的冲突计数').toBeGreaterThan(0)
    expect(first.conflicts).toBe(1)
    expect(store.docs.get(local.id)?.messages).toEqual(local.messages)
    expect([...store.docs.values()].filter((item) => item.id !== local.id).map((item) => item.messages[0]?.text)).toEqual(['内容 对端'])

    const afterFirst = [...store.docs.keys()]
    expect(afterFirst).toHaveLength(2)

    const second = await engine.sync()
    expect(second.conflicts, '第二轮重复判冲突即本地优先的记账没生效').toBe(0)
    expect([...store.docs.keys()], '第二轮不得再多出一份副本').toEqual(afterFirst)
    engine.dispose()
  })

  test('评审 S2：对端文档自不一致时副本必须写得进去——整轮不报错、冲突入账、游标推进，第二轮不再刷副本', async () => {
    // 宿主门禁按「incoming 自身多值即拒」拦新 ID 副本（`workspace-db.ts` 的 putSession 即生产路径的
    // store.put），不改归一就会：本轮以 error 收场、游标停在原地、下一轮重放同一页。
    const local = lockedDoc('本机', 'create', 'agent-character', {
      revision: 4,
      sync: { state: 'synced', lastSyncedAt: 90, remoteRevision: 4 },
    })
    const peer = mixedDoc({ revision: 12, sync: { state: 'synced', lastSyncedAt: 99, remoteRevision: 12 } })
    expect(sessionLockCarrier(peer).inconsistent, '夹具本身必须自不一致').toBe(true)
    const store = memoryStore([local], undefined, { lockGate: true })
    const cursorState = { value: 0 }
    const { engine } = harness({
      store,
      cursorState,
      push: vi.fn(async (_id, body) => ({ doc: body.doc as WorkspaceSessionDoc, revision: 1, updatedAt: 1, serverSeq: 1 })),
      pull: vi.fn(async (after: number) => ({
        sessions: after >= 20 ? [] : [peer],
        cursor: 20,
        hasMore: false,
        latestSeq: 20,
      })),
    })

    const first = await engine.sync()
    expect(first.error, '脏对端文档把整轮同步打挂').toBeUndefined()
    expect(first.conflicts).toBe(1)
    expect(cursorState.value, '游标未推进 = 下一轮重放同一页').toBe(20)

    const copy = [...store.docs.values()].find((item) => item.id !== local.id)
    expect(copy, '自不一致的对端内容也要留下一份可读副本').toBeTruthy()
    expect(sessionLockCarrier(copy!).inconsistent, '副本自身仍多值就写不进宿主').toBe(false)
    expect(deriveSessionTier(copy!)).toBe('analyze') // 锁定载体取首值（N-01），不是第二档
    expect(copy!.messages.map((item) => item.text)).toEqual(['内容 对端 m1', '内容 对端 m2']) // 内容一律不动
    expect(deriveSessionTier(store.docs.get(local.id)!)).toBe('create') // AC-30：本机内容不变

    const idsAfterFirst = [...store.docs.keys()].sort()
    const second = await engine.sync()
    expect(second.error).toBeUndefined()
    expect(second.conflicts, '第二轮重放冲突即记账没生效').toBe(0)
    expect([...store.docs.keys()].sort(), '第二轮不得再多出一份副本').toEqual(idsAfterFirst)
    engine.dispose()
  })
})

/**
 * 1090 I-07d（评审 S2 的第二半）：归一只落在副本出口 = 其余五个会话写入口裸奔。
 *
 * I-07c 把 `normalizeCopyLock` 贴在冲突副本那一条分支上，`pullRemote` 的整篇采纳（本机无同 ID）、
 * `resolveConflict` 的 retained / tombstoned、`pushLocal` 的回显与墓碑收敛仍把裸文档直接送进宿主门禁，
 * 于是「对端/本机文档自不一致」在那些出口上仍会得到 S2 的原症状：`sync()` 以 error 收场、游标不推进、
 * 下一轮重放同一页。本批把归一收进唯一写出口 `putSyncDoc`，用例逐个出口取证（**跑真同步链**，不是纯函数）：
 * 断言只依赖公开契约——`summary.error` / 游标 / 落库文档的载体，不绑实现行位。
 * 夹具 `lockGate: true` 复刻宿主 `putSession` 的拒绝语义，否则脏文档在测试里永远写得进去（假绿）。
 */
describe('1090 I-07d 同步写入口单收口：脏锁定文档在全部会话出口都要写得进去（S2 第二半）', () => {
  /** 本地脏存档：档位与智能体各出现两个取值——只可能来自 I-07 之前的脏数据或服务端回显不一致 */
  function dirtyDoc(marker: string, overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
    const message = (id: string, tier: string, preset: string): WorkspaceMessageDoc =>
      ({ kind: 'user', id, text: `内容 ${marker} ${id}`, time: '10:00', productMode: tier, agentPresetId: preset }) as unknown as WorkspaceMessageDoc
    return docOf(marker, {
      ...overrides,
      messages: [message('m1', 'analyze', 'agent-scene'), message('m2', 'create', 'agent-weapon')],
    })
  }

  const echo = (doc: WorkspaceSessionDoc, revision: number) => ({
    doc: { ...doc, sync: { state: 'synced', lastSyncedAt: 900, remoteRevision: revision } } as WorkspaceSessionDoc,
    revision,
    updatedAt: revision,
    serverSeq: revision,
  })

  test('I-07d 拉取整篇采纳：本机无同 ID 的对端脏文档不再把同步打挂——游标推进、采纳内容已归一', async () => {
    const peer = mixedDoc({ id: 'session-peer', revision: 12, sync: { state: 'synced', lastSyncedAt: 99, remoteRevision: 12 } })
    expect(sessionLockCarrier(peer).inconsistent, '夹具本身必须自不一致').toBe(true)
    const store = memoryStore([], undefined, { lockGate: true })
    const cursorState = { value: 0 }
    const { engine } = harness({
      store,
      cursorState,
      push: vi.fn(async (_id, body) => echo(body.doc as WorkspaceSessionDoc, 1)),
      pull: vi.fn(async (after: number) => ({
        sessions: after >= 20 ? [] : [peer],
        cursor: 20,
        hasMore: false,
        latestSeq: 20,
      })),
    })

    const first = await engine.sync()
    expect(first.error, '这个出口没归一 → 规则 1 拒写 → 整轮同步打挂').toBeUndefined()
    expect(first.pulled, '对端文档确实走到了采纳分支').toBe(1)
    expect(cursorState.value, '游标不推进 = 下一轮重放同一页（S2 原症状）').toBe(20)

    const adopted = store.docs.get('session-peer')
    expect(adopted, '本机无同 ID 时对端文档要采纳下来').toBeTruthy()
    expect(sessionLockCarrier(adopted!).inconsistent, '采纳的文档仍多值 = 归一没落到这个出口').toBe(false)
    expect(deriveSessionTier(adopted!)).toBe('analyze') // 铺平到首值（N-01），不是第二档
    expect(sessionLockCarrier(adopted!).agentPresetId).toBe('agent-scene')
    expect(adopted!.messages.map((item) => item.text)).toEqual(['内容 对端 m1', '内容 对端 m2']) // 正文一律不动

    const second = await engine.sync()
    expect(second.error).toBeUndefined()
    expect(second.conflicts, '归一后的采纳不该再触发冲突').toBe(0)
    engine.dispose()
  })

  test('I-07d retained 出口：本地脏存档撞上对端新版本时，本机原 ID 的 retained 也写得进去', async () => {
    const local = dirtyDoc('本机', { revision: 4, sync: { state: 'pending', lastSyncedAt: null, remoteRevision: 4 } })
    const peer = lockedDoc('对端', 'minimal', 'agent-ecommerce', {
      revision: 12,
      sync: { state: 'synced', lastSyncedAt: 99, remoteRevision: 12 },
    })
    const store = memoryStore([local], undefined, { lockGate: true })
    const cursorState = { value: 0 }
    const { engine } = harness({
      store,
      cursorState,
      push: vi.fn(async () => {
        throw conflict(peer)
      }),
      pull: vi.fn(async () => ({ sessions: [], cursor: 30, hasMore: false, latestSeq: 30 })),
    })

    const summary = await engine.sync()
    expect(summary.error, 'retained 被拒 = 冲突解算本身落不了地').toBeUndefined()
    expect(summary.conflicts).toBe(1)
    expect(cursorState.value, '推送抛错也要让拉取跑完并推进游标').toBe(30)

    const kept = store.docs.get(local.id)
    expect(kept, '本机原 ID 文档必须留下').toBeTruthy()
    expect(sessionLockCarrier(kept!).inconsistent, 'retained 仍多值就还是写不进宿主').toBe(false)
    expect(deriveSessionTier(kept!)).toBe('analyze')
    expect(sessionLockCarrier(kept!).agentPresetId).toBe('agent-scene')
    expect(kept!.messages.map((item) => item.text)).toEqual(['内容 本机 m1', '内容 本机 m2']) // 本机内容原样保留
    expect(kept!.sync).toEqual({ state: 'pending', lastSyncedAt: null, remoteRevision: 12 })
    engine.dispose()
  })

  test('I-07d tombstoned 出口：云端查无此文档时，本地脏存档的墓碑与败方副本一起写得进去', async () => {
    const local = dirtyDoc('本机', { revision: 6, sync: { state: 'pending', lastSyncedAt: null, remoteRevision: 6 } })
    const store = memoryStore([local], undefined, { lockGate: true })
    const { engine } = harness({
      store,
      push: vi.fn(async () => {
        throw conflict(null)
      }),
      pull: vi.fn(async () => ({ sessions: [], cursor: 40, hasMore: false, latestSeq: 40 })),
    })

    const summary = await engine.sync()
    expect(summary.error, '墓碑被拒 → 这条会话永远卡在待推送队列').toBeUndefined()
    expect(summary.conflicts).toBe(1)

    const kept = store.docs.get(local.id)
    expect(kept!.deletedAt, '云端无文档时原 ID 要摘除').not.toBeNull()
    expect(sessionLockCarrier(kept!).inconsistent, '墓碑文档仍多值就还是写不进宿主').toBe(false)
    expect(deriveSessionTier(kept!)).toBe('analyze')
    const copy = [...store.docs.values()].find((item) => item.id !== local.id)
    expect(copy, '本地优先的败方副本也要留下').toBeTruthy()
    expect(sessionLockCarrier(copy!).inconsistent).toBe(false)
    expect(copy!.messages.map((item) => item.text)).toEqual(['内容 本机 m1', '内容 本机 m2'])
    engine.dispose()
  })

  test('I-07d 推送回显出口：服务端把脏文档原样回推时不再自拒，且下一轮不重推', async () => {
    const dirty = dirtyDoc('回显', { id: 'session-echo', revision: 3, sync: { state: 'pending', lastSyncedAt: null, remoteRevision: 3 } })
    const store = memoryStore([dirty], undefined, { lockGate: true })
    const push = vi.fn(async (_id: string, body: { doc: WorkspaceSessionDoc }) => echo(body.doc, 4))
    const { engine } = harness({
      store,
      push,
      pull: vi.fn(async () => ({ sessions: [], cursor: 50, hasMore: false, latestSeq: 50 })),
    })

    const first = await engine.sync()
    expect(first.error, '回显被自己的门禁拒 = 推送永不收敛').toBeUndefined()
    expect(first.pushed).toBe(1)
    const kept = store.docs.get('session-echo')
    expect(sessionLockCarrier(kept!).inconsistent, '回显文档仍多值 = 归一没落到推送出口').toBe(false)
    expect(deriveSessionTier(kept!)).toBe('analyze')
    expect(kept!.sync.state).toBe('synced')
    expect(first.conflicts).toBe(0)

    const second = await engine.sync()
    expect(second.error).toBeUndefined()
    expect(push, '归一后的本机文档已 synced，不得再推一轮').toHaveBeenCalledTimes(1)
    engine.dispose()
  })

  test('I-07d 其余两个推送出口：云端不可见的墓碑收敛、baseRevision=0 重试回显都写得进去', async () => {
    const tomb = dirtyDoc('墓碑', { id: 'session-tomb', deletedAt: 500, revision: 5, sync: { state: 'pending', lastSyncedAt: null, remoteRevision: 5 } })
    const content = dirtyDoc('重试', { id: 'session-retry', revision: 8, sync: { state: 'pending', lastSyncedAt: null, remoteRevision: 8 } })
    const store = memoryStore([tomb, content], undefined, { lockGate: true })
    let calls = 0
    const { engine } = harness({
      store,
      push: vi.fn(async (id: string, body: { doc: WorkspaceSessionDoc }) => {
        // 墓碑：云端查无此文档 → 直接收敛；内容文档：首推报「无可见文档」，baseRevision=0 重试成功后回推脏文档
        if (id === 'session-tomb') throw conflict(null)
        calls += 1
        if (calls === 1) throw conflict(null)
        return echo(body.doc, 9)
      }),
      pull: vi.fn(async () => ({ sessions: [], cursor: 60, hasMore: false, latestSeq: 60 })),
    })

    const summary = await engine.sync()
    expect(summary.error, '两个推送出口任一被拒都会把整轮同步打挂').toBeUndefined()
    expect(summary.pushed, '只有重试成功的那条计入 pushed').toBe(1)
    const tombstone = store.docs.get('session-tomb')
    expect(sessionLockCarrier(tombstone!).inconsistent, '墓碑收敛被拒').toBe(false)
    expect(tombstone!.sync).toEqual({ state: 'synced', lastSyncedAt: null, remoteRevision: null })
    expect(tombstone!.deletedAt).toBe(500) // 软删语义不动
    const retried = store.docs.get('session-retry')
    expect(sessionLockCarrier(retried!).inconsistent, '重试回显被拒').toBe(false)
    expect(retried!.messages.map((item) => item.text)).toEqual(['内容 重试 m1', '内容 重试 m2'])
    engine.dispose()
  })

  test('I-07d 单收口不变量：同步侧不得再出现绕过归一的裸 store.put（结构性护栏，防六个出口退回）', async () => {
    const { readFileSync } = await import('node:fs')
    const { fileURLToPath } = await import('node:url')
    const { join, resolve, dirname } = await import('node:path')
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
    const text = readFileSync(join(root, 'core/workspace/data/workspaceSync.ts'), 'utf8')
    // 去掉注释正文，避免把取证注释算成代码
    const code = text
      .split('\n')
      .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
      .join('\n')
    // 唯一允许的一处裸 `ports.store.put(` 就是出口自身（函数体内）
    const rawCalls = (code.match(/ports\.store\.put\(/g) ?? []).length
    expect(rawCalls, '会话文档必须只经 putSyncDoc 落库').toBe(1)
    expect(/function putSyncDoc\([\s\S]*?return ports\.store\.put\(doc\)/.test(code), '那唯一一处裸 put 必须在出口函数体内').toBe(true)
    const calls = (code.match(/putSyncDoc\(ports,/g) ?? []).length
    expect(calls, `同步侧写出口收口数应为 7（实际 ${calls}）——新增裸 put 即在此转红`).toBe(7)
    expect((code.match(/function putSyncDoc\(/g) ?? []).length, '唯一出口本身只能有一个定义').toBe(1)
    expect((code.match(/normalizeCopyLock\(/g) ?? []).length, '归一调用点必须恰为出口内的那一处').toBe(2)
    expect(code).toMatch(/function putSyncDoc\(ports: WorkspaceSyncPorts, doc: WorkspaceSessionDoc\): Promise<void> \{/)
    expect((code.match(/ports\.store\.putWorkspace\(/g) ?? []).length, '工作区元数据不是会话文档，不收本出口').toBeGreaterThan(0)
  })
})

