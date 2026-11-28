import { describe, expect, test } from 'vitest'
import {
  lastSessionKey,
  lastWorkspaceKey,
  SessionService,
  SkillService,
  WorkspaceService,
} from '@client-core'
import {
  FakeClock,
  MemoryKeyValueStore,
  MemorySessionRepository,
  sessionDoc,
  workspaceRecord,
} from './fakes'

function setup() {
  const repo = new MemorySessionRepository()
  repo.seedWorkspace('u1', workspaceRecord('w1', { lastOpenedAt: 2 }))
  repo.seedWorkspace('u1', workspaceRecord('w2', { lastOpenedAt: 1 }))
  repo.addSession('u1', sessionDoc('s1', 'w1', { updatedAt: 1 }))
  repo.addSession('u1', sessionDoc('s2', 'w1', { updatedAt: 2 }))
  repo.addSession('u1', sessionDoc('s3', 'w2', { updatedAt: 3 }))
  const clock = new FakeClock()
  const store = new MemoryKeyValueStore()
  const sessions = new SessionService(repo)
  const skills = new SkillService({ repo, clock })
  const service = new WorkspaceService({ sessions, skills, store })
  return { repo, store, sessions, skills, service }
}

describe('工作台服务', () => {
  test('按上次工作区与上次会话恢复选择', async () => {
    const { service, store } = setup()
    store.set(lastWorkspaceKey('u1'), 'w2')
    store.set(lastSessionKey('u1'), 's3')
    await service.load('u1')
    expect(service.getState()).toMatchObject({
      ownerId: 'u1',
      activeWorkspaceId: 'w2',
      activeSessionId: 's3',
    })
  })

  test('上次会话与工作区不匹配时不恢复会话', async () => {
    const { service, store } = setup()
    store.set(lastWorkspaceKey('u1'), 'w1')
    store.set(lastSessionKey('u1'), 's3')
    await service.load('u1')
    expect(service.getState().activeWorkspaceId).toBe('w1')
    expect(service.getState().activeSessionId).toBeNull()
    expect(store.get(lastWorkspaceKey('u1'))).toBe('w1')
  })

  test('关闭恢复偏好时只恢复工作区', async () => {
    const { service, store } = setup()
    store.set(lastWorkspaceKey('u1'), 'w2')
    store.set(lastSessionKey('u1'), 's3')
    await service.load('u1', { restoreLastSession: false })
    expect(service.getState().activeSessionId).toBeNull()
  })

  test('选择会话会切换工作区并写回两个键', async () => {
    const { service, store } = setup()
    await service.load('u1')
    expect(service.selectSession('s3')).toBe(true)
    expect(service.getState().activeWorkspaceId).toBe('w2')
    expect(store.get(lastWorkspaceKey('u1'))).toBe('w2')
    expect(store.get(lastSessionKey('u1'))).toBe('s3')

    expect(service.selectWorkspace('w1')).toBe(true)
    expect(service.getState().activeSessionId).toBeNull()
    expect(service.selectSession('missing')).toBe(false)
    expect(service.selectWorkspace('missing')).toBe(false)
  })

  test('新建工作区切换选择，删除活动会话清除键', async () => {
    const { service, store } = setup()
    await service.load('u1')
    service.selectSession('s1')

    const created = await service.createWorkspace()
    expect(created?.id).toBe('w-new-u1')
    expect(service.getState()).toMatchObject({ activeWorkspaceId: 'w-new-u1', activeSessionId: null })

    service.selectSession('s2')
    await service.removeSession('s2')
    expect(service.getState().activeSessionId).toBeNull()
    expect(store.get(lastSessionKey('u1'))).toBeNull()
  })

  test('归档活动工作区后回落到首个工作区', async () => {
    const { service } = setup()
    await service.load('u1')
    service.selectSession('s2')
    await service.archiveWorkspace('w1')
    const state = service.getState()
    expect(state.activeWorkspaceId).toBe('w2')
    expect(state.activeSessionId).toBeNull()
  })

  test('账号切换后旧账号的迟到装载被丢弃', async () => {
    const { repo, service } = setup()
    repo.seedWorkspace('u2', workspaceRecord('w9'))
    const original = repo.listSessions.bind(repo)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    repo.listSessions = async (userId: string) => {
      if (userId === 'u1') await gate
      return original(userId)
    }

    const first = service.load('u1')
    await service.load('u2')
    release()
    await first
    const state = service.getState()
    expect(state.ownerId).toBe('u2')
    expect(state.workspaces.map((item) => item.id)).toEqual(['w9'])
  })

  test('reset 清理账号与选择', async () => {
    const { service } = setup()
    await service.load('u1')
    service.selectSession('s1')
    service.reset()
    expect(service.getState()).toMatchObject({
      ownerId: null,
      activeWorkspaceId: null,
      activeSessionId: null,
      workspaces: [],
      sessions: [],
      runningSessionIds: [],
    })
  })
})
