import { afterEach, describe, expect, test, vi } from 'vitest'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { WorkspaceSessionDoc } from '@desktop/shared/workspace'
import { EncryptedWorkspaceSnapshot, type WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import { SCHEMA_VERSION, WorkspaceDb, WorkspaceRebuildDeclinedError, type WorkspaceRebuildGateInfo } from '@host/main/workspace-db'
import { tNative } from '@host/main/locale'

/**
 * 1093 I-09（D-10 / D-16 / D-17=A + 前置 P-α）整库重建路径判据。
 *
 * 本批把 `version < SCHEMA_VERSION` 从「逐级迁移」改成「隔离 + 建新 baseline」，所以结果只有两种：
 * **隔离重建** 或 **显式拒绝**，不存在半迁移态、也没有「按旧结构继续运行」这一支（AC-60）。
 * 五条最容易回退的点各自单独断言：
 * 1. 隔离件名 = 告知里的名字（AC-61），且前缀刻意不进 `recoverInterruptedImport()` 的回收集（P-α）；
 * 2. 旧结构内容**不读回**（R-16 空态），但原件也不被静默销毁——安全存储可用时封成密文、不可用时原样留着；
 * 3. 超前版本仍显式拒绝，既不吸回也不隔离重建（Z-27 / AC-48）；
 * 4. 告知落在**重建之前**且可取消（授权-13 / R-17）：件名在弹框前定名，取消即不动盘；
 * 5. 「有版本但没有表」不再走静默建 baseline 的第三条路（评审必修#3），隔离副本写完必须回读验真（评审应修#7）；
 * 6. 导入侧的形状判定同样只读**副本**（第五批必修#1）：被拒的手选原件必须逐字节、逐件名不变。
 */

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
}))

const roots: string[] = []
const USER = 'user-1'

const sealedProtector: WorkspaceKeyProtector = {
  available: () => true,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

/** 安全存储不可用：容器与隔离件都写不出来，此时唯一正确的行为是「不删原文件」 */
const plainProtector: WorkspaceKeyProtector = {
  available: () => false,
  seal: (value) => Buffer.from(value, 'utf8').toString('base64'),
  open: (value) => Buffer.from(value, 'base64').toString('utf8'),
}

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-rebuild-'))
  roots.push(dir)
  return dir
}

function makeSession(overrides: Partial<WorkspaceSessionDoc> = {}): WorkspaceSessionDoc {
  return {
    schemaVersion: 1,
    id: '01K000000000000000000000R1',
    userId: USER,
    workspaceId: 'cloud',
    skill: 't2i',
    title: '旧会话',
    cover: null,
    imageCount: 0,
    messages: [{ kind: 'user', id: 'msg-1', text: 'PLAINTEXT-OLD-PROMPT', time: '10:00' }],
    createdAt: 1,
    updatedAt: 2,
    revision: 1,
    deletedAt: null,
    sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    ...overrides,
  }
}

/** 造一份「升级前」的本机现场：只有明文 `workspace.db`，且结构版本落后 / 超前。 */
function seedLegacyDatabase(version: number): string {
  const dataDir = join(tempRoot(), 'data')
  const seed = new WorkspaceDb(dataDir, sealedProtector)
  seed.putSession(USER, makeSession())
  seed.exportSnapshot(join(dataDir, 'workspace.db'))
  seed.close()
  rmSync(join(dataDir, 'workspace.db.enc'), { force: true })
  rmSync(join(dataDir, 'workspace.key.bin'), { force: true })
  const raw = new DatabaseSync(join(dataDir, 'workspace.db'))
  raw.exec(`PRAGMA user_version = ${version}`)
  raw.close()
  return dataDir
}

function quarantineFiles(dataDir: string): string[] {
  return readdirSync(dataDir).filter((name) => name.startsWith('workspace.db.quarantine-'))
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.clearAllMocks()
})

describe('1093 I-09 旧结构存档：隔离重建（AC-60 / AC-61 / R-16）', () => {
  test('v2 明文旧库不吸回：告知 kind=rebuilt、件名即实际产物、旧内容读不回', () => {
    const dataDir = seedLegacyDatabase(2)
    const db = new WorkspaceDb(dataDir, sealedProtector)
    const notice = db.consumeStartupNotice()
    expect(notice?.kind).toBe('rebuilt')
    expect(notice?.from).toBe(2)
    const backup = notice?.backup
    expect(backup, '告知必须给出真实隔离件名').toBeTruthy()
    expect(backup).toMatch(/^workspace\.db\.quarantine-\d{8}-\d{6}(-\d+)?\.enc$/)
    expect(existsSync(join(dataDir, backup as string))).toBe(true)
    // 空态：旧会话、工作区都不回来（授权-6 允许丢弃，不允许静默——静默面由上面的告知覆盖）
    expect(db.listAllSessions(USER)).toEqual([])
    expect(db.listWorkspaces(USER)).toEqual([])
    expect(db.projectSession(USER, '01K000000000000000000000R1').plan.known).toBe(false)
    // 明文原件不再留在原位（已封进密文隔离件），新库以当前版本落盘
    expect(existsSync(join(dataDir, 'workspace.db'))).toBe(false)
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(true)
    db.close()
  })

  test('隔离件是密文：不含明文 SQLite 头，也不含旧提示词明文（凭据面红线同款处置）', () => {
    const dataDir = seedLegacyDatabase(3)
    const db = new WorkspaceDb(dataDir, sealedProtector)
    const backup = db.consumeStartupNotice()?.backup
    expect(backup).toBeTruthy()
    const bytes = readFileSync(join(dataDir, backup as string))
    expect(bytes.subarray(0, 16).toString('utf8')).not.toContain('SQLite format 3')
    expect(bytes.includes(Buffer.from('PLAINTEXT-OLD-PROMPT', 'utf8'))).toBe(false)
    db.close()
  })

  test('二次启动不再弹告知，隔离件也不被下次启动的回收循环封装或删除（AC-49 / P-α）', () => {
    const dataDir = seedLegacyDatabase(4)
    const first = new WorkspaceDb(dataDir, sealedProtector)
    const notice = first.consumeStartupNotice()
    expect(notice?.kind).toBe('rebuilt')
    const isolated = [...quarantineFiles(dataDir)]
    expect(isolated).toHaveLength(1)
    const snapshot = new Map(isolated.map((name) => [name, readFileSync(join(dataDir, name))]))
    first.close()

    // 再开两次：重建只发生一次；隔离件既不被改名封装，也不被 `rmSync`
    const second = new WorkspaceDb(dataDir, sealedProtector)
    expect(second.consumeStartupNotice()).toBeNull()
    second.close()
    const third = new WorkspaceDb(dataDir, sealedProtector)
    expect(third.consumeStartupNotice()).toBeNull()
    expect(quarantineFiles(dataDir)).toEqual(isolated)
    for (const [name, bytes] of snapshot) {
      expect(readFileSync(join(dataDir, name))).toEqual(bytes)
    }
    third.close()
  })

  test('历史回收件先验形状再封装：可信库封+删，乱码件不封不删且报残留（第四批必修#1 / DEF-14②）', () => {
    const dataDir = seedLegacyDatabase(5)
    // 历史遗留①：真的是「一份可抢救的旧备份」→ 仍按旧规则封成 `.enc` 并删原件
    const valid = new DatabaseSync(join(dataDir, 'workspace.db.corrupt-20261201-010101'))
    valid.exec('CREATE TABLE workspaces (id TEXT PRIMARY KEY, name TEXT)')
    valid.exec("INSERT INTO workspaces VALUES ('ws-1', 'OLD-BACKUP-ROW')")
    valid.close()
    // 历史遗留②（改造前被封成垃圾、原件随即被删的那一类）：非 SQLite 字节 → 按规**不封不删**
    const garbage = 'workspace.db.bak-20261201-010102'
    writeFileSync(join(dataDir, garbage), Buffer.from('legacy-plain-bytes'))
    const garbageBytes = readFileSync(join(dataDir, garbage))
    // 本批产物：`.legacy` 侧件（非密文）必须**不被**封装、也**不被**删除
    copyFileSync(join(dataDir, 'workspace.db'), join(dataDir, 'workspace.db.quarantine-20261201-010101.legacy'))
    const legacySidecar = readFileSync(join(dataDir, 'workspace.db.quarantine-20261201-010101.legacy'))

    const db = new WorkspaceDb(dataDir, sealedProtector)
    const notice = db.consumeStartupNotice()
    expect(existsSync(join(dataDir, 'workspace.db.corrupt-20261201-010101'))).toBe(false)
    expect(existsSync(join(dataDir, 'workspace.db.corrupt-20261201-010101.enc'))).toBe(true)
    // 判不过即不产出「封了个垃圾」的容器，原件逐字节仍在原位
    expect(existsSync(join(dataDir, `${garbage}.enc`))).toBe(false)
    expect(readFileSync(join(dataDir, garbage))).toEqual(garbageBytes)
    // 不封不删 ≠ 静默长留磁盘：件名并入本轮告知的残留面
    expect(notice?.residue).toContain(garbage)
    expect(readFileSync(join(dataDir, 'workspace.db.quarantine-20261201-010101.legacy'))).toEqual(legacySidecar)
    db.close()
  })

  test('安全存储不可用：不写隔离件、也不删明文原件，告知如实说明', () => {
    const dataDir = seedLegacyDatabase(2)
    const db = new WorkspaceDb(dataDir, plainProtector)
    const notice = db.consumeStartupNotice()
    expect(notice?.kind).toBe('rebuilt')
    expect(notice?.backup, '写不出副本时不得凭空给一个件名').toBeUndefined()
    expect(quarantineFiles(dataDir)).toEqual([])
    expect(existsSync(join(dataDir, 'workspace.db'))).toBe(true)
    expect(db.listAllSessions(USER)).toEqual([])
    db.close()
  })
})

describe('1093 I-09 超前版本与旧存档导入：显式拒绝（AC-48 / Z-27）', () => {
  test('高于当前版本的存档既不吸回也不重建，直接抛出版本拒绝', () => {
    const ahead = SCHEMA_VERSION + 1
    const dataDir = seedLegacyDatabase(ahead)
    expect(() => new WorkspaceDb(dataDir, sealedProtector)).toThrow(tNative('workspace.versionAhead'))
    expect(existsSync(join(dataDir, 'workspace.db'))).toBe(true)
    expect(quarantineFiles(dataDir)).toEqual([])
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(false)
  })

  test('已封成容器的超前存档同样拒绝，且容器原件保留', () => {
    const dataDir = join(tempRoot(), 'data')
    const seed = new WorkspaceDb(dataDir, sealedProtector)
    seed.putSession(USER, makeSession())
    seed.close()
    // 用同一 protector 解出容器、抬版本再封回去，模拟「别的机器用更新程序写过库」
    const snapshot = new EncryptedWorkspaceSnapshot(dataDir, sealedProtector)
    const candidate = new DatabaseSync(':memory:')
    candidate.deserialize(snapshot.load() ?? new Uint8Array())
    candidate.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`)
    snapshot.save(candidate.serialize())
    candidate.close()
    const sealed = readFileSync(join(dataDir, 'workspace.db.enc'))

    expect(() => new WorkspaceDb(dataDir, sealedProtector)).toThrow(tNative('workspace.versionAhead'))
    expect(readFileSync(join(dataDir, 'workspace.db.enc'))).toEqual(sealed)
    expect(quarantineFiles(dataDir)).toEqual([])
  })

  test('旧结构存档拒绝导入：报「版本过旧」，当前库内容不变', () => {
    const legacyDir = seedLegacyDatabase(2)
    const archive = join(tempRoot(), 'stale.db')
    copyFileSync(join(legacyDir, 'workspace.db'), archive)

    const target = join(tempRoot(), 'data')
    const db = new WorkspaceDb(target, sealedProtector)
    db.putSession(USER, makeSession({ id: '01K000000000000000000000R2', title: '本机现档' }))
    expect(() => db.importFrom(archive)).toThrow(tNative('workspace.importStale'))
    expect(db.listAllSessions(USER).map((item) => item.title)).toEqual(['本机现档'])
    db.close()
  })

  test('超前存档同样拒绝导入（导入面与启动面同一条底线）', () => {
    const legacyDir = seedLegacyDatabase(SCHEMA_VERSION + 1)
    const archive = join(tempRoot(), 'ahead.db')
    copyFileSync(join(legacyDir, 'workspace.db'), archive)
    const db = new WorkspaceDb(join(tempRoot(), 'data'), sealedProtector)
    expect(() => db.importFrom(archive)).toThrow(tNative('workspace.versionAhead'))
    db.close()
  })

  test('fix-01：导入前的加密备份（件名不带 .enc）不被下次启动误报为残留', () => {
    const seedDir = join(tempRoot(), 'source')
    const seed = new WorkspaceDb(seedDir, sealedProtector)
    seed.putSession(USER, makeSession({ id: '01K000000000000000000000R9' }))
    const archive = join(tempRoot(), 'import-ok.db')
    seed.exportSnapshot(archive)
    seed.close()

    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, sealedProtector)
    db.putSession(USER, makeSession({ id: '01K000000000000000000000R2' }))
    expect(db.importFrom(archive).migrated).toBe(false)
    const backups = readdirSync(dataDir).filter((name) => name.startsWith('workspace.db.bak-import-'))
    expect(backups).toHaveLength(1)
    const backupName = backups[0]!
    // 备份是加密容器，不是明文库：回收集必须按魔数跳过，而不是当「无法识别」报残留。
    expect(readFileSync(join(dataDir, backupName)).subarray(0, 5).toString('ascii')).toBe('SFDB1')
    db.close()

    const reopened = new WorkspaceDb(dataDir, sealedProtector)
    try {
      expect(reopened.consumeStartupNotice()).toBeNull()
      expect(reopened.startupNoticeState()).toBeNull()
      // 原备份原地保留，也没有被再封装成 `.enc` 副本。
      expect(existsSync(join(dataDir, backupName))).toBe(true)
      expect(existsSync(join(dataDir, `${backupName}.enc`))).toBe(false)
    } finally {
      reopened.close()
    }
  })

  test('评审第五批必修#1：导入探测只在副本上做——被拒的手选原件三件逐字节不变', () => {
    // 现场：一份 WAL 态候选件（主件头写着 WAL + 有效 `-wal`/`-shm`），结构版本落后 ⇒ 结论必然是「拒绝导入」。
    // 判据：拒绝也必须**先读完再说**，而旧实现在原件上开只读连接——SQLite 会顺手回写 `-shm`（DEF-21 同族），
    // 于是「用户挑了一个文件」变成「用户的存档改了哈希」。
    const staging = join(tempRoot(), 'staging')
    mkdirSync(staging, { recursive: true })
    const live = join(staging, 'live.db')
    const raw = new DatabaseSync(live)
    raw.exec('PRAGMA journal_mode = WAL')
    raw.exec('CREATE TABLE workspaces (id TEXT PRIMARY KEY, name TEXT)')
    raw.exec("INSERT INTO workspaces VALUES ('ws-1', 'IMPORT-CANDIDATE')")
    raw.exec(`PRAGMA user_version = ${SCHEMA_VERSION - 1}`)
    // 连接仍开着时把三件复制走：得到的正是真机崩溃残留那种「主件不自足 + 数据尾在 -wal 上」的形状。
    const dir = join(tempRoot(), 'candidate')
    mkdirSync(dir, { recursive: true })
    const archive = join(dir, 'candidate.db')
    copyFileSync(live, archive)
    for (const suffix of ['-wal', '-shm']) {
      if (existsSync(`${live}${suffix}`)) copyFileSync(`${live}${suffix}`, `${archive}${suffix}`)
    }
    raw.close()
    expect(existsSync(`${archive}-wal`), '候选件必须带着 WAL 数据尾').toBe(true)

    const trio = () =>
      [archive, `${archive}-wal`, `${archive}-shm`].map((path) => (existsSync(path) ? readFileSync(path) : null))
    const before = trio()
    const namesBefore = readdirSync(dir).sort()

    const db = new WorkspaceDb(join(tempRoot(), 'data'), sealedProtector)
    expect(() => db.importFrom(archive)).toThrow(tNative('workspace.importStale'))
    expect(trio(), '只读探测不许改动用户手选件的任何一个字节').toEqual(before)
    expect(readdirSync(dir).sort()).toEqual(namesBefore)
    expect(readdirSync(dir).sort()).toEqual(['candidate.db', 'candidate.db-shm', 'candidate.db-wal'])
    db.close()
  })
})

describe('1093 I-09 baseline：新装即具备完整表集（迁移链作废后的形状）', () => {
  test('空目录首启即有 v6 baseline，且 baseline 含会话事件表', () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, sealedProtector)
    expect(db.consumeStartupNotice()).toBeNull()
    const probe = join(tempRoot(), 'probe.db')
    db.exportSnapshot(probe)
    db.close()
    const raw = new DatabaseSync(probe, { readOnly: true })
    const version = Number(
      (raw.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined)?.user_version ?? 0,
    )
    expect(version).toBe(SCHEMA_VERSION)
    const tables = new Set(
      (raw
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as unknown as { name: string }[]).map((row) => row.name),
    )
    for (const table of ['workspaces', 'sessions', 'sync_state', 'skill_settings', 'custom_skills', 'assets', 'agent_settings', 'agent_runs', 'agent_steps', 'session_events']) {
      expect(tables.has(table), `baseline 缺表 ${table}`).toBe(true)
    }
    expect(tables.has('agent')).toBe(false) // 旧运行表已随迁移链一并退场
    raw.close()
  })

  test('旧迁移链的产物不再存在：无 bak-v* 备份写出、无逐级 upgrade 痕迹', () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, sealedProtector)
    db.putSession(USER, makeSession())
    db.appendSessionEvent(USER, makeSession().id, { kind: 'plan/set', payload: { runId: 'run-1', steps: [{ key: 's1' }] } })
    db.close()
    expect(readdirSync(dataDir).filter((name) => /^workspace\.db\.bak-/.test(name))).toEqual([])
    expect(statSync(join(dataDir, 'workspace.db.enc')).size).toBeGreaterThan(0)
  })
})

describe('1093 I-09 重建前告知与隔离验真（授权-13 / 评审必修#1 #3 / 评审应修#7）', () => {
  /** 固定到本地 2026-05-05 05:05:05，让隔离件名的同秒防撞序号可复算。 */
  const STAMP = '20260505-050505'

  test('告知闸门在动盘之前拿到件名，且件名 = 最终产物名（同秒撞名也已算完）', () => {
    const dataDir = seedLegacyDatabase(2)
    // 先占掉本秒的无序号件名：序号 `-2` 必须在弹框前就算完，否则告知与产物会错开
    const taken = `workspace.db.quarantine-${STAMP}.enc`
    writeFileSync(join(dataDir, taken), Buffer.from('occupied-by-earlier-run'))
    const takenBytes = readFileSync(join(dataDir, taken))
    const seen: WorkspaceRebuildGateInfo[] = []
    vi.useFakeTimers({ now: new Date(2026, 4, 5, 5, 5, 5) })
    let db: WorkspaceDb
    try {
      db = new WorkspaceDb(dataDir, sealedProtector, (info) => seen.push(info))
    } finally {
      vi.useRealTimers()
    }
    expect(seen).toHaveLength(1)
    // 第二批必修#1：闸门信息带得上「为什么被叫起来」与「密钥件是否新建」——
    // 前者决定弹框文案与默认项，后者决定「取消后还剩什么」能否如实写进告知。
    expect(seen[0]).toEqual({
      reason: 'shape',
      from: 2,
      backup: `workspace.db.quarantine-${STAMP}-2.enc`,
      keyFile: true,
    })
    expect(db.consumeStartupNotice()?.backup).toBe(seen[0]!.backup)
    expect(existsSync(join(dataDir, seen[0]!.backup as string))).toBe(true)
    // 既有隔离件不被覆盖（AC-49 的幂等前提），新库照常可用
    expect(readFileSync(join(dataDir, taken))).toEqual(takenBytes)
    expect(db.listAllSessions(USER)).toEqual([])
    db.close()
  })

  test('选「取消」即中止且除密钥件外不写任何字节：原存档原样、无隔离件、无新容器', () => {
    const dataDir = seedLegacyDatabase(2)
    const before = readFileSync(join(dataDir, 'workspace.db'))
    const decline = () => {
      throw new WorkspaceRebuildDeclinedError(tNative('workspace.rebuildDeclined'))
    }
    expect(() => new WorkspaceDb(dataDir, sealedProtector, decline)).toThrow(WorkspaceRebuildDeclinedError)
    expect(readFileSync(join(dataDir, 'workspace.db'))).toEqual(before)
    expect(quarantineFiles(dataDir)).toEqual([])
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(false)
    // 取消不是中间态：告知里给的件名对应的文件确实不存在（磁盘上没有半截重建）
    expect(existsSync(join(dataDir, 'workspace.db'))).toBe(true)
  })

  test('评审必修#3：版本正常但缺 `workspaces` 表的存档也走隔离重建，旧内容留在可解的隔离件里', () => {
    const dataDir = join(tempRoot(), 'data')
    mkdirSync(dataDir, { recursive: true })
    const stray = new DatabaseSync(join(dataDir, 'workspace.db'))
    stray.exec('CREATE TABLE leftovers (id TEXT PRIMARY KEY, blob TEXT)')
    stray.exec("INSERT INTO leftovers VALUES ('keep', 'OLD-LEFTOVER-ROW')")
    stray.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
    stray.close()

    const db = new WorkspaceDb(dataDir, sealedProtector)
    const notice = db.consumeStartupNotice()
    expect(notice?.kind).toBe('rebuilt')
    expect(notice?.from).toBe(SCHEMA_VERSION)
    const backup = notice?.backup
    expect(backup, '第三条路同样要给出真实隔离件名').toBeTruthy()
    // 副本可解且内容就是原件（不是写完即信的空白容器）
    const snapshot = new EncryptedWorkspaceSnapshot(dataDir, sealedProtector)
    const restored = Buffer.from(snapshot.openBlob(readFileSync(join(dataDir, backup as string))))
    expect(snapshot.isSealedBlob(restored)).toBe(false)
    expect(restored.includes(Buffer.from('OLD-LEFTOVER-ROW', 'utf8'))).toBe(true)
    // 新库是完整 baseline，不是「只建了部分表」的半态，且旧内容不读回
    expect(db.listAllSessions(USER)).toEqual([])
    expect(db.listWorkspaces(USER)).toEqual([])
    expect(db.projectSession(USER, '01K000000000000000000000R1').plan.known).toBe(false)
    db.close()
  })

  test('评审应修#7：隔离副本回读验不过即停止重建，明文原件原样留着（fail-closed）', () => {
    const dataDir = seedLegacyDatabase(3)
    const before = readFileSync(join(dataDir, 'workspace.db'))
    const saveTo = vi
      .spyOn(EncryptedWorkspaceSnapshot.prototype, 'saveTo')
      .mockImplementation((destination: string) => {
        // 模拟「写完即坏」：文件存在、尺寸像样，但解不出原字节
        writeFileSync(destination, Buffer.from('NOT-A-SEALED-COPY'))
      })
    try {
      expect(() => new WorkspaceDb(dataDir, sealedProtector)).toThrow(tNative('workspace.quarantineUnverified'))
    } finally {
      saveTo.mockRestore()
    }
    expect(readFileSync(join(dataDir, 'workspace.db'))).toEqual(before)
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(false)
  })
})
