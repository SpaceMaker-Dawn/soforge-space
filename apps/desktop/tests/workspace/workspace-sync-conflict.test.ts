import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  WORKSPACE_DEFAULT_ID,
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

function memoryStore(initial: WorkspaceSessionDoc[], workspaces: WorkspaceDoc[] = [workspace(WORKSPACE_DEFAULT_ID)]) {
  const docs = new Map(initial.map((item) => [item.id, item]))
  const metas = new Map(workspaces.map((item) => [item.id, item]))
  return {
    docs,
    put: vi.fn(async (doc: WorkspaceSessionDoc) => {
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
    cursor: { read: () => 0, write: () => {}, reset: () => {} },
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
})
