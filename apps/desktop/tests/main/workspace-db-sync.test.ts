import { afterEach, describe, expect, test } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { WorkspaceDb } from '../../src/main/workspace-db'
import type { WorkspaceKeyProtector } from '../../src/main/workspace-snapshot'
import type { WorkspaceSessionDoc } from '../../src/shared/workspace'

const roots: string[] = []

const testKeyProtector: WorkspaceKeyProtector = {
  available: () => true,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-workspace-db-'))
  roots.push(dir)
  return dir
}

function makeSession(overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: '01K00000000000000000000001',
    userId: 'user-1',
    workspaceId: 'cloud',
    skill: 't2i',
    title: '会话',
    cover: null,
    imageCount: 0,
    messages: [],
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    ...overrides,
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('桌面存档 v4 同步迁移', () => {
  test('旧版云端工作区名称归一为默认工作区名称，用户改名后保留', () => {
    const root = tempRoot()
    const dataDir = join(root, 'data')

    const db = new WorkspaceDb(dataDir, testKeyProtector)
    expect(db.ensureDefaultWorkspace('user-1', '云端工作区').name).toBe('云端工作区')

    const renamed = db.ensureDefaultWorkspace('user-1', '工作区')
    expect(renamed.name).toBe('工作区')
    expect(renamed.sync.state).toBe('pending')
    expect(db.ensureDefaultWorkspace('user-1', '工作区').name).toBe('工作区')

    db.updateWorkspace('user-1', renamed.id, { name: '我的空间' })
    expect(db.ensureDefaultWorkspace('user-1', '工作区').name).toBe('我的空间')
    db.close()
  })

  test('v2 升 v4 后同步字段、默认工作区与墓碑可用', () => {
    const root = tempRoot()
    const dataDir = join(root, 'data')
    const workDir = join(root, 'work')
    mkdirSync(workDir, { recursive: true })

    const db = new WorkspaceDb(dataDir, testKeyProtector)
    const workspace = db.addWorkspace('user-1', workDir)
    db.putSession('user-1', makeSession({ workspaceId: workspace.id }))
    db.exportSnapshot(join(dataDir, 'workspace.db'))
    db.close()
    // 模拟升级前的明文库：删除新加密快照，让新实例走 legacy 迁移路径。
    rmSync(join(dataDir, 'workspace.db.enc'), { force: true })

    const raw = new DatabaseSync(join(dataDir, 'workspace.db'))
    raw.exec('PRAGMA user_version = 2')
    raw.exec('DROP TABLE sync_state')
    raw.exec('DROP INDEX IF EXISTS idx_workspaces_remote')
    for (const column of ['sync_state', 'last_synced_at', 'sync_remote_revision']) {
      raw.exec(`ALTER TABLE sessions DROP COLUMN ${column}`)
    }
    for (const column of [
      'remote_id',
      'is_default',
      'updated_at',
      'revision',
      'sync_state',
      'last_synced_at',
      'sync_remote_revision',
    ]) {
      raw.exec(`ALTER TABLE workspaces DROP COLUMN ${column}`)
    }
    raw.close()

    const upgraded = new WorkspaceDb(dataDir, testKeyProtector)
    expect(upgraded.consumeStartupNotice()).toBeNull()
    const migrated = upgraded.listSessions('user-1')
    expect(migrated).toHaveLength(1)
    expect(migrated[0]!.sync).toEqual({ state: 'local', lastSyncedAt: null, remoteRevision: null })

    const localWorkspace = upgraded.listWorkspaces('user-1').find((item) => item.id === workspace.id)
    expect(localWorkspace?.remoteId).toBe(workspace.id)
    expect(localWorkspace?.sync.state).toBe('pending')
    expect(localWorkspace?.archived).toBe(false)

    const fallback = upgraded.ensureDefaultWorkspace('user-1', '工作区')
    expect(fallback.isDefault).toBe(true)
    expect(fallback.remoteId).toBe('cloud')
    expect(fallback.pinned).toBe(true)
    expect(() => upgraded.archiveWorkspace('user-1', fallback.id)).toThrow()

    upgraded.archiveWorkspace('user-1', workspace.id)
    expect(upgraded.listWorkspaces('user-1').some((item) => item.id === workspace.id)).toBe(false)
    expect(upgraded.listWorkspaces('user-1', true).find((item) => item.id === workspace.id)?.archived).toBe(true)
    upgraded.restoreWorkspace('user-1', workspace.id)
    expect(upgraded.listWorkspaces('user-1').find((item) => item.id === workspace.id)?.archived).toBe(false)

    upgraded.putSession(
      'user-1',
      makeSession({
        id: '01K00000000000000000000002',
        sync: { state: 'pending', lastSyncedAt: 123, remoteRevision: 7 },
      }),
    )
    upgraded.close()

    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    const pulled = reopened.listSessions('user-1').find((doc) => doc.id === '01K00000000000000000000002')
    expect(pulled?.sync).toEqual({ state: 'pending', lastSyncedAt: 123, remoteRevision: 7 })

    reopened.removeSession('01K00000000000000000000002', 'user-1')
    const inspectionPath = join(root, 'inspection.db')
    reopened.exportSnapshot(inspectionPath)
    const rawDb = new DatabaseSync(inspectionPath)
    const tombstone = rawDb
      .prepare('SELECT deleted_at, sync_state FROM sessions WHERE id = ?')
      .get('01K00000000000000000000002') as { deleted_at: number | null; sync_state: string }
    rawDb.close()
    expect(tombstone.deleted_at).not.toBeNull()
    expect(tombstone.sync_state).toBe('pending')
    expect(reopened.listSessions('user-1').some((doc) => doc.id === '01K00000000000000000000002')).toBe(false)
    reopened.close()
  })

  test('会话写入不能跨账号覆盖或重绑归属', () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, testKeyProtector)
    db.putSession('user-1', makeSession())

    expect(() => db.putSession('user-2', makeSession({ userId: 'user-2', title: '越权覆盖' }))).toThrow(
      '会话标识已被其他账号占用',
    )
    expect(() => db.putSession('user-2', makeSession({ userId: 'user-1' }))).toThrow(
      '会话归属与当前账号不一致',
    )
    expect(db.listSessions('user-1')).toHaveLength(1)
    expect(db.listSessions('user-1')[0]!.title).toBe('会话')
    expect(db.listSessions('user-2')).toHaveLength(0)
    db.close()
  })

  test('历史裸缩略图在启动时原地升级为密文', () => {
    const dataDir = join(tempRoot(), 'data')
    const thumbnailDir = join(dataDir, 'thumbnails')
    mkdirSync(thumbnailDir, { recursive: true })
    const name = `th-${'a'.repeat(16)}.jpg`
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9])
    writeFileSync(join(thumbnailDir, name), jpeg)

    const db = new WorkspaceDb(dataDir, testKeyProtector)
    expect(db.readThumbnail(name)).toEqual(jpeg)
    expect(readFileSync(join(thumbnailDir, name)).includes(jpeg)).toBe(false)
    db.close()
  })

  test('缩略图同样以密文落盘并可经主进程解密读取', () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, testKeyProtector)
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9])
    const stored = db.putThumbnail(`data:image/jpeg;base64,${jpeg.toString('base64')}`)
    const encryptedPath = join(dataDir, 'thumbnails', stored.ref)
    const encrypted = readFileSync(encryptedPath)
    expect(encrypted.includes(jpeg)).toBe(false)
    expect(db.readThumbnail(stored.ref)).toEqual(jpeg)
    db.close()
  })

  test('数据库快照加密落盘且不再生成明文 SQLite', () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, testKeyProtector)
    const secret = 'PLAINTEXT-PROMPT-MUST-NOT-LEAK'
    db.putSession(
      'user-1',
      makeSession({ messages: [{ kind: 'user', id: 'msg-1', text: secret, time: '12:00' }] }),
    )
    db.close()

    expect(existsSync(join(dataDir, 'workspace.db'))).toBe(false)
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(true)
    expect(existsSync(join(dataDir, 'workspace.key.bin'))).toBe(true)
    const encrypted = readFileSync(join(dataDir, 'workspace.db.enc'))
    expect(encrypted.subarray(0, 16).toString('utf8')).not.toContain('SQLite format 3')
    expect(encrypted.includes(Buffer.from(secret, 'utf8'))).toBe(false)

    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    expect(reopened.listSessions('user-1')[0]!.messages[0]!.kind).toBe('user')
    reopened.close()
  })

  test('会话文档超过 2 MiB 时拒绝落库', () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, testKeyProtector)
    expect(() =>
      db.putSession(
        'user-1',
        makeSession({
          messages: [{ kind: 'user', id: 'msg-1', text: 'x'.repeat(2 * 1024 * 1024), time: '12:00' }],
        }),
      ),
    ).toThrow('会话文档超过 2 MiB 限制')
    expect(db.listSessions('user-1')).toHaveLength(0)
    db.close()
  })
})
