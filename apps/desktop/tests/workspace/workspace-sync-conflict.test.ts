import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  WORKSPACE_DEFAULT_ID,
  type WorkspaceDoc,
  type WorkspaceSessionDoc,
} from '@soforge/harness-domain'
import { reconcileInterruptedMessages } from '@core/domain/session'
import {
  createWorkspaceSync,
  type WorkspaceSyncApi,
  type WorkspaceSyncPorts,
} from '@core/workspace/data/workspaceSync'

/**
 * 1090 I-07b（AC-30 具名单测）＋ 1093 I-06 回归。
 *
 * AC-30 的本地优先语义不变：冲突时本机原 ID 保留本机内容、对端整篇另存副本、
 * 冲突计数经 `onComplete` 交给宿主。1093 I-06 起会话锁载体迁到会话事件
 * （`agent/select`），事件表不随文档同步——旧消息内嵌 `productMode`/`agentPresetId`
 * **不再参与同步判定**：拉取时对端文档整篇采纳、推送冲突时内容照旧本地胜。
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

/** `marker` 同时进标题与首条消息——用它判断哪一份内容留下了 */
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

/** 历史文档的内嵌锁定字段（1090 载体）；1093 I-06 起只作为“多余字段”随文档往返，不参与判定。 */
function legacyLockedDoc(
  marker: string,
  legacy: { productMode: string; agentPresetId: string },
  overrides: Partial<WorkspaceSessionDoc> = {},
): WorkspaceSessionDoc {
  const message = {
    kind: 'user',
    id: 'm1',
    text: `内容 ${marker}`,
    time: '10:00',
    ...legacy,
  } as unknown as WorkspaceSessionDoc['messages'][number]
  return docOf(marker, { ...overrides, messages: [message] })
}

function memoryStore(
  initial: WorkspaceSessionDoc[],
  workspaces: WorkspaceDoc[] = [workspace(WORKSPACE_DEFAULT_ID)],
) {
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
  /** 传入即改用带状态的游标（断言「游标是否推进」需要可变游标） */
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

  test('AC-18 reconcile：读档改判未收敛运行时递增 revision，已收敛则不动', () => {
    const doc = docOf('本机', { revision: 7, updatedAt: 100 })
    const withRunning: WorkspaceSessionDoc = {
      ...doc,
      messages: [
        ...doc.messages,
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
    // 已收敛的存档：revision 不动（否则每轮读档都改写文档、触发无谓推送）
    const settled = reconcileInterruptedMessages(doc)
    expect(settled).toEqual({ messages: doc.messages, revision: doc.revision, interrupted: false })
  })
})

describe('1093 I-06 同步不再按文档锁定判定（事件表不随文档同步）', () => {
  test('拉取侧：旧消息内嵌锁定值不同也整篇采纳，不判冲突、不刷副本', async () => {
    const local = legacyLockedDoc('本机', { productMode: 'analyze', agentPresetId: 'agent-character' }, {
      sync: { state: 'synced', lastSyncedAt: 50, remoteRevision: 3 },
    })
    const remote = legacyLockedDoc('本机', { productMode: 'minimal', agentPresetId: 'agent-ecommerce' }, {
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

    expect(summary.error).toBeUndefined()
    expect(summary.conflicts).toBe(0)
    expect(store.docs.size).toBe(1)
    expect(store.docs.get(local.id)?.messages).toEqual(remote.messages)
    expect(onComplete.mock.calls[0]?.[0]?.conflicts ?? 0).toBe(0)
    engine.dispose()
  })

  test('推送冲突仍本地胜：内嵌锁定值不参与判定，对端内容原样进副本', async () => {
    const local = legacyLockedDoc('本机', { productMode: 'analyze', agentPresetId: 'agent-character' })
    const peer = legacyLockedDoc('对端', { productMode: 'minimal', agentPresetId: 'agent-ecommerce' }, {
      revision: 12,
      sync: { state: 'synced', lastSyncedAt: 99, remoteRevision: 12 },
    })
    const store = memoryStore([local])
    const { engine } = harness({
      store,
      push: vi.fn(async () => {
        throw conflict(peer)
      }),
    })
    const summary = await engine.sync()

    expect(summary.conflicts).toBe(1)
    expect(store.docs.get(local.id)?.messages).toEqual(local.messages)
    const copy = [...store.docs.values()].find((item) => item.id !== local.id)!
    expect(copy.messages).toEqual(peer.messages)
    engine.dispose()
  })

  test('结构性护栏：会话文档只经 putSyncDoc 单出口落库，无第二套锁归一', async () => {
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
    // 锁定归一已随锁载体退场；同步引擎不得再从文档里读取锁定字段
    expect(code).not.toMatch(/normalizeCopyLock|assertSessionLock|sessionLockCarrier|productMode/)
    expect(code).toMatch(/function putSyncDoc\(ports: WorkspaceSyncPorts, doc: WorkspaceSessionDoc\): Promise<void> \{/)
    expect((code.match(/ports\.store\.putWorkspace\(/g) ?? []).length, '工作区元数据不是会话文档，不收本出口').toBeGreaterThan(0)
  })
})
