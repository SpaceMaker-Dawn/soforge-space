import { describe, expect, test } from 'vitest'
import type { WorkspaceRecord } from '@spaceforge/harness-domain'
import { visibleWorkspaceRecords } from '../domain/workspace'

function record(id: string, overrides: Partial<WorkspaceRecord> = {}): WorkspaceRecord {
  return {
    id,
    remoteId: overrides.remoteId ?? id,
    name: id,
    path: `/tmp/${id}`,
    icon: 'i-folder',
    color: '#38bdf8',
    pinned: false,
    archived: false,
    isDefault: false,
    createdAt: 0,
    updatedAt: 0,
    revision: 0,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    lastOpenedAt: null,
    ...overrides,
  }
}

const defaultWorkspace = (overrides: Partial<WorkspaceRecord> = {}) =>
  record('cloud-user-1', { remoteId: 'cloud', isDefault: true, ...overrides })

describe('侧栏可见工作区规则（默认空工作区清理）', () => {
  test('新用户只有默认工作区时保留（可创建首个会话）', () => {
    const cloud = defaultWorkspace()
    expect(visibleWorkspaceRecords([cloud], [])).toEqual([cloud])
  })

  test('已有目录工作区且默认工作区为空时隐藏默认工作区', () => {
    const cloud = defaultWorkspace()
    const local = record('ws-1', { remoteId: 'remote-1', name: 'dawn-forge' })
    expect(visibleWorkspaceRecords([cloud, local], [])).toEqual([local])
  })

  test('默认工作区有会话时即使存在其他工作区也保留（会话可被看到）', () => {
    const cloud = defaultWorkspace()
    const local = record('ws-1', { remoteId: 'remote-1', name: 'dawn-forge' })
    expect(visibleWorkspaceRecords([cloud, local], [cloud.id])).toEqual([cloud, local])
  })

  test('其他工作区的会话不会让空默认工作区重新出现', () => {
    const cloud = defaultWorkspace()
    const local = record('ws-1', { remoteId: 'remote-1', name: 'dawn-forge' })
    expect(visibleWorkspaceRecords([cloud, local], [local.id])).toEqual([local])
  })

  test('只有一个目录工作区时隐藏默认工作区、保留目录工作区', () => {
    const cloud = defaultWorkspace()
    const local = record('ws-1', { remoteId: 'remote-1' })
    expect(visibleWorkspaceRecords([cloud, local], []).map((item) => item.id)).toEqual([local.id])
  })

  test('已封存工作区不参与可见集合，封存其他工作区后默认工作区恢复可见', () => {
    const cloud = defaultWorkspace()
    const archived = record('ws-1', { remoteId: 'remote-1', archived: true })
    expect(visibleWorkspaceRecords([cloud, archived], [])).toEqual([cloud])
  })

  test('没有默认工作区时只过滤已封存记录', () => {
    const one = record('ws-1')
    const two = record('ws-2', { archived: true })
    expect(visibleWorkspaceRecords([one, two], [])).toEqual([one])
  })

  test('全部封存时返回空集合（由调用方展示空态）', () => {
    expect(visibleWorkspaceRecords([record('ws-1', { archived: true })], [])).toEqual([])
  })
})
