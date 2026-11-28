import { describe, expect, test } from 'vitest'
import type { CustomSkillRecord, SkillConfig } from '@spaceforge/harness-domain'
import { SessionService, SkillService } from '@client-core'
import { FakeClock, MemorySessionRepository, sessionDoc, workspaceRecord } from './fakes'

function sessionRepo() {
  const repo = new MemorySessionRepository()
  repo.seedWorkspace('u1', workspaceRecord('w1', { lastOpenedAt: 5 }))
  repo.seedWorkspace('u1', workspaceRecord('w2', { pinned: true, createdAt: 1 }))
  repo.addSession('u1', sessionDoc('s1', 'w1', { updatedAt: 3 }))
  repo.addSession('u1', sessionDoc('s2', 'w1', { updatedAt: 9 }))
  repo.addSession('u1', sessionDoc('gone', 'w1', { deletedAt: 4 }))
  return repo
}

describe('会话服务', () => {
  test('装载时过滤墓碑、按更新时间排序工作区与会话', async () => {
    const service = new SessionService(sessionRepo())
    const seen: string[][] = []
    service.subscribe((state) => seen.push(state.sessions.map((doc) => doc.id)))

    await service.load('u1')
    const state = service.getState()
    expect(state.ready).toBe(true)
    expect(state.workspaces.map((item) => item.id)).toEqual(['w2', 'w1'])
    expect(state.sessions.map((doc) => doc.id)).toEqual(['s2', 's1'])
    expect(seen.length).toBeGreaterThan(1)
  })

  test('账号切换后忽略旧账号的迟到结果', async () => {
    const repo = sessionRepo()
    const original = repo.listSessions.bind(repo)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    repo.listSessions = async (userId: string) => {
      if (userId === 'u1') await gate
      return original(userId)
    }
    repo.seedWorkspace('u2', workspaceRecord('u9'))

    const service = new SessionService(repo)
    const first = service.load('u1')
    await service.load('u2')
    release()
    await first
    expect(service.getState().ownerId).toBe('u2')
    expect(service.getState().workspaces.map((item) => item.id)).toEqual(['u9'])
    expect(service.getState().sessions).toHaveLength(0)
  })

  test('保存与软删都校验账号归属', async () => {
    const repo = sessionRepo()
    const service = new SessionService(repo)
    await service.load('u1')

    await service.saveSession(sessionDoc('s3', 'w1'))
    expect(repo.puts.map((doc) => doc.id)).toEqual(['s3'])
    expect(service.getState().sessions.find((doc) => doc.id === 's3')).toBeTruthy()

    await expect(service.deleteSession('u2', 's3')).rejects.toMatchObject({
      code: 'session-owner-mismatch',
    })
    await service.deleteSession('u1', 's3')
    expect(repo.removed).toEqual([{ userId: 'u1', id: 's3' }])

    await expect(service.saveSession(sessionDoc('s4', 'w1', { userId: 'u2' }))).rejects.toMatchObject({
      code: 'session-owner-mismatch',
    })
  })

  test('工作区增删改与归档只影响当前账号列表', async () => {
    const repo = sessionRepo()
    const service = new SessionService(repo)
    await service.load('u1')

    const created = await service.addWorkspace('u1')
    expect(created?.id).toBe('w-new-u1')
    expect(service.getWorkspace('w-new-u1')).toBeTruthy()
    expect(service.getState().workspaces.map((item) => item.id)).toContain('w-new-u1')

    await service.updateWorkspace('u1', 'w1', { pinned: true })
    expect(service.getWorkspace('w1')?.pinned).toBe(true)

    await service.archiveWorkspace('u1', 'w2')
    expect(service.getWorkspace('w2')).toBeNull()
  })
})

describe('技能服务', () => {
  const clock = new FakeClock()

  test('装载把持久化行合并到内置默认值', async () => {
    const repo = new MemorySessionRepository()
    const row: SkillConfig = {
      skillId: 't2i',
      enabled: false,
      prompt: 'p',
      negativePrompt: 'n',
      updatedAt: 1,
    }
    repo.skills.set('u1', [row])
    repo.customSkills.set('u1', [
      { skillId: 'custom-1', name: 'C', updatedAt: 1 } as CustomSkillRecord,
    ])
    const service = new SkillService({ repo, clock })
    await service.load('u1')
    const state = service.getState()
    expect(state.settings.t2i).toMatchObject({ enabled: false, prompt: 'p', negativePrompt: 'n' })
    expect(state.settings.edit.enabled).toBe(true)
    expect(state.customs.map((item) => item.skillId)).toEqual(['custom-1'])
    expect(service.entries().map((entry) => entry.id)).toEqual(['t2i', 'edit', 'archive', 'custom-1'])
  })

  test('保存设置先更新状态再落库，自定义技能按更新时间排序', async () => {
    const repo = new MemorySessionRepository()
    const service = new SkillService({ repo, clock })
    await service.load('u1')

    await service.saveSettings('u1', 'edit', { enabled: false, prompt: '改' })
    expect(service.getState().settings.edit).toMatchObject({ enabled: false, prompt: '改' })
    expect(repo.skills.get('u1')?.[0]).toMatchObject({ skillId: 'edit', prompt: '改', updatedAt: clock.now() })

    const first = await service.saveCustom('u1', { skillId: 'a', name: 'A' } as CustomSkillRecord)
    clock.advance(10)
    const second = await service.saveCustom('u1', { skillId: 'b', name: 'B' } as CustomSkillRecord)
    expect(first.updatedAt).toBeLessThan(second.updatedAt)
    expect(service.getState().customs.map((item) => item.skillId)).toEqual(['b', 'a'])

    await service.removeCustom('u1', 'a')
    expect(service.customById('a')).toBeNull()
  })

  test('账号切换时旧账号的装载结果被丢弃', async () => {
    const repo = new MemorySessionRepository()
    repo.skills.set('u1', [
      { skillId: 't2i', enabled: false, prompt: 'old', negativePrompt: '', updatedAt: 1 },
    ])
    const original = repo.listSkills.bind(repo)
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    repo.listSkills = async (userId: string) => {
      if (userId === 'u1') await gate
      return original(userId)
    }
    const service = new SkillService({ repo, clock })
    const first = service.load('u1')
    await service.load('u2')
    release()
    await first
    expect(service.getState().ownerId).toBe('u2')
    expect(service.getState().settings.t2i.prompt).toBe('')
  })

  test('单飞装载：同一账号并发 load 共用一个请求', async () => {
    const repo = new MemorySessionRepository()
    let calls = 0
    const original = repo.listSkills.bind(repo)
    repo.listSkills = async (userId: string) => {
      calls += 1
      return original(userId)
    }
    const service = new SkillService({ repo, clock })
    await Promise.all([service.load('u1'), service.load('u1')])
    expect(calls).toBe(1)
  })

  test('未装载账号时拒绝保存', async () => {
    const service = new SkillService({ repo: new MemorySessionRepository(), clock })
    await expect(
      service.saveSettings('u1', 't2i', { prompt: 'x' }),
    ).rejects.toMatchObject({ code: 'session-owner-mismatch' })
  })
})
