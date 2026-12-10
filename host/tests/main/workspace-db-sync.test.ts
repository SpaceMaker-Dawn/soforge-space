import { afterEach, describe, expect, test, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { WorkspaceDb } from '@host/main/workspace-db'
import { EncryptedWorkspaceSnapshot, type WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'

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

describe('桌面存档 v6 baseline 与同步字段', () => {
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

  test('v2 旧库不吸回：隔离重建后是空态，同步字段与墓碑由 baseline 直接提供', () => {
    const root = tempRoot()
    const dataDir = join(root, 'data')
    const workDir = join(root, 'work')
    mkdirSync(workDir, { recursive: true })

    const db = new WorkspaceDb(dataDir, testKeyProtector)
    const workspace = db.addWorkspace('user-1', workDir)
    db.putSession('user-1', makeSession({ workspaceId: workspace.id }))
    db.exportSnapshot(join(dataDir, 'workspace.db'))
    db.close()
    // 模拟升级前的现场：只剩明文旧库，且结构版本落后一档以上。
    rmSync(join(dataDir, 'workspace.db.enc'), { force: true })
    const raw = new DatabaseSync(join(dataDir, 'workspace.db'))
    raw.exec('PRAGMA user_version = 2')
    raw.close()

    // 1093 I-09（D-10/D-16/D-17=A）：`version < SCHEMA_VERSION` 不再逐级迁移，而是隔离 + 建新 baseline。
    // 于是「旧库升级后同步字段可用」这条老断言改写成「新 baseline 本就带同步字段」——
    // 逐级迁移链（5→6→7）作废后，旧结构内容既不被读回，也不被静默销毁（先封成隔离件）。
    const rebuilt = new WorkspaceDb(dataDir, testKeyProtector)
    const notice = rebuilt.consumeStartupNotice()
    expect(notice?.kind).toBe('rebuilt')
    expect(notice?.from).toBe(2)
    expect(notice?.backup, '告知必须给出真实隔离件名（AC-61）').toBeTruthy()
    expect(existsSync(join(dataDir, notice?.backup ?? ''))).toBe(true)
    expect(rebuilt.listAllSessions('user-1')).toEqual([])
    expect(rebuilt.listWorkspaces('user-1')).toEqual([])

    const fresh = rebuilt.addWorkspace('user-1', workDir)
    expect(fresh.remoteId).toBe(fresh.id)
    expect(fresh.sync.state).toBe('pending')
    expect(fresh.archived).toBe(false)

    const fallback = rebuilt.ensureDefaultWorkspace('user-1', '工作区')
    expect(fallback.isDefault).toBe(true)
    expect(fallback.remoteId).toBe('cloud')
    expect(fallback.pinned).toBe(true)
    expect(() => rebuilt.archiveWorkspace('user-1', fallback.id)).toThrow()

    rebuilt.archiveWorkspace('user-1', fresh.id)
    expect(rebuilt.listWorkspaces('user-1').some((item) => item.id === fresh.id)).toBe(false)
    expect(rebuilt.listWorkspaces('user-1', true).find((item) => item.id === fresh.id)?.archived).toBe(true)
    rebuilt.restoreWorkspace('user-1', fresh.id)
    expect(rebuilt.listWorkspaces('user-1').find((item) => item.id === fresh.id)?.archived).toBe(false)

    rebuilt.putSession(
      'user-1',
      makeSession({
        id: '01K00000000000000000000002',
        sync: { state: 'pending', lastSyncedAt: 123, remoteRevision: 7 },
      }),
    )
    rebuilt.close()

    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    // 重建只发生一次：第三次启动不再弹告知（AC-49 幂等）
    expect(reopened.consumeStartupNotice()).toBeNull()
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

  test('同版本明文旧档吸回后再写必须落到容器（第四批应修#7）', () => {
    const dataDir = join(tempRoot(), 'data')
    const container = join(dataDir, 'workspace.db.enc')
    const seed = new WorkspaceDb(dataDir, testKeyProtector)
    seed.putSession('user-1', makeSession({ title: '吸回前已有' }))
    seed.exportSnapshot(join(dataDir, 'workspace.db'))
    seed.close()
    // 现场：结构版本与表集都合格，只有明文 `workspace.db` 留在盘上（容器与密钥件都没了）
    rmSync(container, { force: true })
    rmSync(join(dataDir, 'workspace.key.bin'), { force: true })

    const db = new WorkspaceDb(dataDir, testKeyProtector)
    // 吸回不是重建：无隔离件、无告知，明文原件按规清掉
    expect(db.consumeStartupNotice()).toBeNull()
    expect(readdirSync(dataDir).filter((name) => name.startsWith('workspace.db.quarantine-'))).toEqual([])
    expect(existsSync(join(dataDir, 'workspace.db'))).toBe(false)
    expect(db.listSessions('user-1').map((doc) => doc.title)).toEqual(['吸回前已有'])

    // 关键回归点：吸回时容器刚写过、内存基准（`sealedImage`）与它一致，此后第一笔真写必须重写容器，
    // 否则「吸回 → 写入 → 退出」把新数据全留在内存里，下次启动只回得到吸回前那份。
    db.putSession('user-1', makeSession({ id: '01K00000000000000000000003', title: '吸回后新写' }))
    db.close()

    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    expect(reopened.consumeStartupNotice(), '吸回只发生一次').toBeNull()
    expect(reopened.listSessions('user-1').map((doc) => doc.title).sort()).toEqual(['吸回前已有', '吸回后新写'])
    reopened.close()
  })

  test('头写着 WAL 但侧件已丢的合格旧档：吸回而非判损坏，容器下一轮照常解得开（DEF-23 机制面）', () => {
    const dataDir = join(tempRoot(), 'data')
    const seed = new WorkspaceDb(dataDir, testKeyProtector)
    seed.putSession('user-1', makeSession({ title: 'WAL 头旧档' }))
    seed.exportSnapshot(join(dataDir, 'workspace.db'))
    seed.close()
    rmSync(join(dataDir, 'workspace.db.enc'), { force: true })
    rmSync(join(dataDir, 'workspace.key.bin'), { force: true })
    // 只把文件头 off 18/19 改成 2 = WAL：DEF-23 现场里「主件单独打不开」的机制就在这一位上，内容一字未动
    const bytes = readFileSync(join(dataDir, 'workspace.db'))
    expect(bytes.readUInt8(18), '导出件本应是单件自洽形态').toBe(1)
    bytes.writeUInt8(2, 18)
    bytes.writeUInt8(2, 19)
    writeFileSync(join(dataDir, 'workspace.db'), bytes)

    const db = new WorkspaceDb(dataDir, testKeyProtector)
    // 吸回而非重建：无告知、无隔离件，旧档内容读得回（改判前这一支会掉进「已损坏 + 建新库」）
    expect(db.consumeStartupNotice(), 'WAL 头不等于损坏').toBeNull()
    expect(readdirSync(dataDir).filter((name) => name.startsWith('workspace.db.quarantine-'))).toEqual([])
    expect(db.listSessions('user-1').map((doc) => doc.title)).toEqual(['WAL 头旧档'])
    db.close()

    // 机制面断言：吸回进容器的镜像去掉了 WAL 头，否则下一轮启动连自己写的库都打不开
    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    expect(reopened.consumeStartupNotice()).toBeNull()
    expect(reopened.listSessions('user-1').map((doc) => doc.title)).toEqual(['WAL 头旧档'])
    reopened.close()
  })

  test('同字节跳过还要求容器完好：外部删档后的同字节 flush 必须补写（第四批应修#4）', () => {
    const dataDir = join(tempRoot(), 'data')
    const container = join(dataDir, 'workspace.db.enc')
    const db = new WorkspaceDb(dataDir, testKeyProtector)
    db.putSession('user-1', makeSession())

    // 一个 0 行的墓碑更新：镜像逐字节不变，是「同字节 flush」的可控入口（也正是跳过分支生效的地方）
    const saves = vi.spyOn(EncryptedWorkspaceSnapshot.prototype, 'save')
    db.removeSession('sess-absent-1', 'user-1')
    // 夹具自证：容器完好时确实不重写（第二批收口判据①「同字节即幂等」不许回退）
    expect(saves, '同字节 + 容器完好 ⇒ 不该重写').not.toHaveBeenCalled()
    saves.mockRestore()

    // 运行期容器被外部删掉（清理工具 / 同步盘 / 手工）：只看内存基准会让这一笔及之后每笔静默空转
    rmSync(container, { force: true })
    db.removeSession('sess-absent-2', 'user-1')
    expect(existsSync(container), '容器缺失时同字节 flush 必须补写回来').toBe(true)
    db.close()

    const reopened = new WorkspaceDb(dataDir, testKeyProtector)
    expect(reopened.consumeStartupNotice()).toBeNull()
    expect(reopened.listSessions('user-1').map((doc) => doc.title)).toEqual(['会话'])
    reopened.close()
  })
})
