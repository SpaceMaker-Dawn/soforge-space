import { describe, expect, test, vi } from 'vitest'
import { WORKSPACE_DEFAULT_ID, type WorkspaceDoc, type WorkspaceSessionDoc } from '@spaceforge/harness-domain'
import {
  createWorkspaceSync,
  type WorkspaceSyncApi,
  type WorkspaceSyncPorts,
} from '@core/workspace/data/workspaceSync'

function workspace(userId: string): WorkspaceDoc {
  return {
    schemaVersion: 1,
    id: WORKSPACE_DEFAULT_ID,
    userId,
    name: '工作区',
    icon: 'i-folder',
    color: '#38bdf8',
    pinned: true,
    archived: false,
    createdAt: 1,
    updatedAt: 1,
    revision: 1,
    sync: { state: 'synced', lastSyncedAt: 1, remoteRevision: 1 },
  }
}

function session(userId: string): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: 'session-a',
    userId,
    workspaceId: WORKSPACE_DEFAULT_ID,
    skill: 't2i',
    title: '旧账号会话',
    cover: null,
    imageCount: 0,
    messages: [],
    createdAt: 1,
    updatedAt: 1,
    revision: 1,
    deletedAt: null,
    sync: { state: 'synced', lastSyncedAt: 1, remoteRevision: 1 },
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

describe('工作台同步账号隔离', () => {
  test('取消后迟到的拉取响应不写文档、不写游标、不通知完成', async () => {
    const controller = new AbortController()
    const page = deferred<Awaited<ReturnType<WorkspaceSyncApi['pull']>>>()
    const put = vi.fn(async () => undefined)
    const writeCursor = vi.fn()
    const onComplete = vi.fn()
    const api: WorkspaceSyncApi = {
      push: vi.fn(),
      pull: vi.fn(() => page.promise),
      uploadMedia: vi.fn(),
      listWorkspaces: vi.fn(async () => ({ workspaces: [] })),
      pushWorkspace: vi.fn(),
    }
    const ports: WorkspaceSyncPorts = {
      userId: 'user-a',
      signal: controller.signal,
      store: {
        listAll: async () => [],
        put,
        listWorkspaces: async () => [workspace('user-a')],
        putWorkspace: vi.fn(async () => undefined),
      },
      api,
      fetchImage: async () => null,
      fetchThumbnail: async () => null,
      resolveRemoteUrl: (url) => url,
      copySuffix: () => '副本',
      cursor: { read: () => 0, write: writeCursor, reset: vi.fn() },
      isGenerating: () => false,
      syncMedia: false,
      onComplete,
    }

    const engine = createWorkspaceSync(ports)
    const running = engine.sync()
    await vi.waitFor(() => expect(api.pull).toHaveBeenCalled())
    controller.abort()
    page.resolve({ sessions: [session('user-a')], cursor: 9, hasMore: false, latestSeq: 9 })
    await running

    expect(api.pull).toHaveBeenCalledWith(0, 20, expect.any(AbortSignal))
    expect(vi.mocked(api.pull).mock.calls[0]![2]?.aborted).toBe(true)
    expect(put).not.toHaveBeenCalled()
    expect(writeCursor).not.toHaveBeenCalled()
    expect(onComplete).not.toHaveBeenCalled()
    engine.dispose()
  })
})
