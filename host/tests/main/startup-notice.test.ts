import { afterEach, describe, expect, test, vi } from 'vitest'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { APP_LOCALES } from '@soforge/harness-protocol'
import { EncryptedWorkspaceSnapshot, type WorkspaceKeyProtector } from '@host/main/workspace-snapshot'
import { SCHEMA_VERSION, WorkspaceDb, WorkspaceRebuildDeclinedError } from '@host/main/workspace-db'
import { setAppLocale, tNative } from '@host/main/locale'
import { confirmWorkspaceRebuild, pickWorkspaceArchive, rebuildDialogPlan, showStartupNotice } from '@host/main/index'

/**
 * 1093 第二批 + 第四批（AC-49 / AC-61 / IX-09 的宿主单点）：启动期存档取用的**告知闸门与动盘顺序**。
 *
 * 本文件只判一件事：`pickWorkspaceArchive()` 是四类判据（`version`/`shape`/`corrupt`/`unsealable`）
 * 唯一的动盘出口，所以「用户没点继续」必须等于「除密钥件外磁盘没有被写过」。用例各钉一面：
 * 1. 取消 → 除密钥件外存档字节不变（原件逐字节、无隔离件、无新容器、无告知）；
 * 2. 取消 → 真孤儿 WAL 的 `-shm` **既没被回写也没被换件**（第四批必修#2 / DEF-21 + DEF-23：
 *    形状判定改到临时副本上做，原件与两枚侧件逐字节 + mtime 双判）；
 * 3. 取消 → delete-journal 生产形制（`wal:false`）同样零触碰——同一批断言不许只在 WAL 现场成立；
 * 4. `unsealable` 的默认项是「保留原件并退出」：`defaultId` 与 `cancelId` 同指钮 0，放行只认钮 1；
 * 5. 同字节再启动幂等：第二次启动除密钥件外无新写入，既无新隔离件也无新告知，件与 mtime 未变；
 * 6. 放行后的 WAL 现场**三件同搬**（第四批必修#2）：隔离件名保留 `-wal`/`-shm` 后缀，逐件密文、逐字节可解，
 *    告知与弹框都报件数——只封主件就等于把数据尾丢回孤儿；
 * 7. 落盘失败进告知面（第四批应修#5）：`flushWrites()` 抛错不再只进 `console.error`，
 *    `startupNoticeState()` 给出 `kind:'flush'` / `flushFailed`，且重试后事件确实落盘；
 * 8. 四类判据**钮序对称**（第五批必修#2 / DEF-28）：安全项恒在钮 0、`defaultId = cancelId = 0`、
 *    放行只认钮 1，六语同判，Enter / ESC / × 三种输入都落在不动盘那一侧；
 * 9. 留不出副本的三种成因分开措辞、动盘前不写「已另存」（第五批应修#7 / DEF-24）；
 *    副本读不出可信结构的 WAL 空壳判「不确定」⇒ 不起闸门、不动盘、报错退出（第五批应修#3 / DEF-25）；
 * 10. `container` 分支的历史明文三件同搬（第五批应修#4）；探针临时目录按前缀 + 龄期回收，
 *     且「没删干净」与「告知里报了件名」必须同真同假（第五批应修#5）。
 * mtime 判据一律带 ±2 s 容差（文件系统时间戳精度与写入耗时都不由我们决定）。
 *
 * WAL 现场一律由**子进程 `SIGKILL`** 留下（`host/tests/helpers/archive-seed.cjs`）：同进程持句柄的
 * 夹具会在最后一个连接关闭时自动 checkpoint 并删侧件，恰好掩盖 `-shm` 回写——上一批就是这么漏的。
 *
 * 四个注入点全断言（必修#5 的目的就是让这四件事可测）：`ask`（钮序与默认项）、`quit`（取消即退）、
 * `showError`（fail-visible 而非静默换库）、`keyProtector`（密钥件的建立/复用与 `keyFile` 上报）。
 */

vi.mock('electron', () => ({
  app: {
    getName: () => 'SpaceForge',
    getVersion: () => '0.0.0',
    getPath: () => tmpdir(),
    getAppPath: () => tmpdir(),
    isPackaged: false,
    setAppUserModelId: vi.fn(),
    requestSingleInstanceLock: () => false,
    quit: vi.fn(),
    whenReady: () => ({ then: () => undefined }),
    on: vi.fn(),
  },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showMessageBoxSync: vi.fn(() => 1), showErrorBox: vi.fn() },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn(), on: vi.fn() },
  Menu: { setApplicationMenu: vi.fn(), buildFromTemplate: vi.fn() },
  nativeImage: { createFromDataURL: () => ({}), createEmpty: () => ({}) },
  net: { request: vi.fn() },
  protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() },
  safeStorage: { isEncryptionAvailable: () => true },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1440, height: 900 } }) },
  session: { defaultSession: { setPermissionRequestHandler: vi.fn() } },
  shell: { openExternal: vi.fn(), openPath: vi.fn(), showItemInFolder: vi.fn() },
  Tray: vi.fn(),
  Notification: vi.fn(),
  clipboard: { writeText: vi.fn() },
}))

const roots: string[] = []
const SIDECARS = ['workspace.db-wal', 'workspace.db-shm'] as const
/** 主件 + 两枚侧件：DEF-21 / DEF-23 的现场面就是这三件，判「有没有被碰」必须三件一起判。 */
const ARCHIVE_NAMES = ['workspace.db', ...SIDECARS] as const
/** 侧件回填到过去的固定时刻：判「有没有被回写」只需要比较，不必信任文件系统精度。 */
const BACKDATED = new Date(2020, 0, 1, 12, 0, 0)
const MTIME_TOLERANCE_MS = 2000

const protectorSeals: number[] = [0]
function protector(): WorkspaceKeyProtector {
  return {
    available: () => true,
    seal: (value) => {
      protectorSeals[0] = (protectorSeals[0] ?? 0) + 1
      return Buffer.from(value, 'utf8').toString('base64')
    },
    open: (value) => Buffer.from(value, 'base64').toString('utf8'),
  }
}

function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'sf-notice-'))
  roots.push(dir)
  return dir
}

const seedScript = fileURLToPath(new URL('../helpers/archive-seed.cjs', import.meta.url))

/**
 * 真孤儿 WAL 现场（第四批应修#8）：子进程写完不 close、不 checkpoint，父进程 `SIGKILL` 它。
 * 于是 `-wal`/`-shm` 作为**上一轮崩溃残留**留在盘上，且没有任何进程持有句柄——
 * 只有这种形状才会暴露「只读探测回写 `-shm`」（DEF-21）与「WAL 主件被判损坏」（DEF-23）。
 */
async function seedOrphanWalArchive(dataDir = join(tempRoot(), 'data')): Promise<string> {
  mkdirSync(dataDir, { recursive: true })
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [seedScript, dataDir, String(SCHEMA_VERSION - 1), 'wal'])
    let settled = false
    const watchdog = setTimeout(() => {
      if (settled) return
      settled = true
      child.kill('SIGKILL')
      reject(new Error('WAL 种子子进程 8 s 内未就绪'))
    }, 8000)
    watchdog.unref()
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(watchdog)
      child.once('exit', () => resolve())
      child.kill('SIGKILL')
    }
    child.stdout?.once('data', (chunk: Buffer) => {
      if (String(chunk).includes('ready')) finish()
    })
    child.once('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(watchdog)
      reject(error)
    })
    child.once('close', finish)
  })
  expect(existsSync(join(dataDir, 'workspace.db-wal')), '子进程被硬杀后必须留下孤儿 `-wal`').toBe(true)
  return dataDir
}

/**
 * 「WAL 空壳」现场（第五批应修#3 / DEF-25）：主件头写着 WAL、`-wal` 是 32 字节空帧、`-shm` 存在，
 * 但库里既没有版本号也没有一张活表——副本探针据此必须判「不确定」，而不是旧形状。
 */
function seedWalShellArchive(dataDir = join(tempRoot(), 'data')): string {
  mkdirSync(dataDir, { recursive: true })
  const path = join(dataDir, 'workspace.db')
  const db = new DatabaseSync(path)
  db.exec('PRAGMA page_size = 4096')
  db.exec('CREATE TABLE scratch (a)')
  db.exec('DROP TABLE scratch')
  db.close()
  const bytes = readFileSync(path)
  bytes.writeUInt8(2, 18) // write version = 2 → WAL
  bytes.writeUInt8(2, 19) // read version = 2 → WAL
  writeFileSync(path, bytes)
  writeFileSync(`${path}-wal`, Buffer.alloc(32))
  writeFileSync(`${path}-shm`, Buffer.alloc(32768))
  return dataDir
}

/** delete-journal 生产形制（`wal:false`）：同一份内容、无侧件，用于「同断言不许只在 WAL 现场成立」。 */
function seedPlainArchive(dataDir = join(tempRoot(), 'data')): string {
  mkdirSync(dataDir, { recursive: true })
  const db = new DatabaseSync(join(dataDir, 'workspace.db'))
  db.exec('CREATE TABLE workspaces (id TEXT PRIMARY KEY, name TEXT)')
  db.exec("INSERT INTO workspaces VALUES ('ws-1', 'OLD-ARCHIVE-ROW')")
  db.exec('PRAGMA journal_mode=DELETE')
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION - 1}`)
  db.close()
  return dataDir
}

/** 兼容旧名：干净现场（无 WAL 侧件）用于「继续重建」与幂等那两支。 */
function seedStaleArchive(dataDir = join(tempRoot(), 'data')): string {
  return seedPlainArchive(dataDir)
}

function diskFiles(dataDir: string): string[] {
  // 只列文件：`WorkspaceDb` 构造期会建 `thumbnails/` 目录，它不属于「磁盘上多了什么件」的判据面。
  return readdirSync(dataDir)
    .filter((name) => statSync(join(dataDir, name)).isFile())
    .sort()
}

function quarantineFiles(dataDir: string): string[] {
  return diskFiles(dataDir).filter((name) => name.startsWith('workspace.db.quarantine-'))
}

function diskStamp(dataDir: string): Record<string, string> {
  const entries: Record<string, string> = {}
  for (const name of diskFiles(dataDir)) {
    const stat = statSync(join(dataDir, name))
    if (!stat.isFile()) continue
    entries[name] = `${stat.size}:${readFileSync(join(dataDir, name)).subarray(0, 64).toString('hex')}`
  }
  return entries
}

/**
 * 存档三边件的「全文 sha256 + 字节数 + mtime」快照（DEF-21 的硬判据面）。
 *
 * 只看头 64 字节不够：`-shm` 是 32 KiB 的索引件，SQLite 的回写落在中段，
 * 上一批的 `diskStamp()` 因此看不见它——本轮改成整件哈希。
 */
function archiveStamp(dataDir: string): Record<string, { sha: string; size: number; mtime: number }> {
  const stamp: Record<string, { sha: string; size: number; mtime: number }> = {}
  for (const name of [...ARCHIVE_NAMES]) {
    const path = join(dataDir, name)
    if (!existsSync(path)) continue
    const bytes = readFileSync(path)
    stamp[name] = {
      sha: createHash('sha256').update(bytes).digest('hex'),
      size: bytes.byteLength,
      mtime: statSync(path).mtimeMs,
    }
  }
  return stamp
}

/** 取消支的统一断言：件集合、逐字节哈希、mtime 三处一起判（新件一律算失败）。 */
function expectArchiveUntouched(dataDir: string, before: Record<string, { sha: string; size: number; mtime: number }>) {
  const after = archiveStamp(dataDir)
  expect(Object.keys(after).sort(), '取消后不该多出或缺少存档件').toEqual(Object.keys(before).sort())
  for (const name of Object.keys(before)) {
    expect(after[name], `${name} 应仍然存在`).toBeTruthy()
    expect(after[name].sha, `${name} 内容不应被改写`).toBe(before[name].sha)
    expect(after[name].size, `${name} 字节数不应变化`).toBe(before[name].size)
    expect(Math.abs(after[name].mtime - before[name].mtime), `${name} mtime 不应推进（容差 ${MTIME_TOLERANCE_MS} ms）`).toBeLessThanOrEqual(
      MTIME_TOLERANCE_MS,
    )
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  protectorSeals[0] = 0
  vi.clearAllMocks()
})

describe('1093 第二批 AC-49/AC-61/IX-09：取消即不动盘（除密钥件外）', () => {
  test('取消后除密钥件外存档字节不变：原件逐字节原样、无隔离件、无新容器、无告知', async () => {
    const dataDir = await seedOrphanWalArchive()
    const original = readFileSync(join(dataDir, 'workspace.db'))
    const asked: unknown[] = []
    const quit = vi.fn()
    const showError = vi.fn()
    // 注入点①`ask` 返回钮 0（=「取消（退出程序）」，第五批必修#2 后安全项恒在钮 0）；
    // ②`quit` 必须被叫到；③`showError` 必须**不被**叫到（取消不是故障）；④`keyProtector` 允许先于闸门建密钥件。
    const db = pickWorkspaceArchive({
      userDataDir: dataDir,
      keyProtector: protector(),
      ask: (options) => {
        asked.push(options)
        return 0
      },
      quit,
      showError,
    })

    expect(db).toBeNull()
    expect(quit).toHaveBeenCalledTimes(1)
    expect(showError).not.toHaveBeenCalled()
    expect(asked).toHaveLength(1)
    // 放行钮是 1（继续重建），这里点的是 0 ⇒ 走「取消」支；弹框只问一次，不问第二遍
    expect((asked[0] as { defaultId?: number }).defaultId).toBe(0)
    expect((asked[0] as { cancelId?: number }).cancelId).toBe(0)
    expect((asked[0] as { buttons?: string[] }).buttons).toHaveLength(2)
    // 除密钥件外没有任何字节变化：新容器、隔离件、明文原件三处一起判
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(false)
    expect(quarantineFiles(dataDir)).toEqual([])
    expect(readFileSync(join(dataDir, 'workspace.db'))).toEqual(original)
    // 密钥件是本批唯一承认的例外：它在建连之前就要存在，取消也不撤回
    expect(existsSync(join(dataDir, 'workspace.key.bin'))).toBe(true)
    expect(diskFiles(dataDir)).toEqual([...SIDECARS, 'workspace.db', 'workspace.key.bin'].sort())
  })

  test('取消后真孤儿 `-shm` 既未被回写也未被换件：只读探测只在副本上做（DEF-21 + DEF-23）', async () => {
    const dataDir = await seedOrphanWalArchive()
    const before = archiveStamp(dataDir)
    // 夹具自证：三件齐全，且主件头 18/19 真是 WAL（否则这条用例什么也没钉住）。
    expect(Object.keys(before).sort()).toEqual([...ARCHIVE_NAMES].sort())
    const header = readFileSync(join(dataDir, 'workspace.db'))
    expect(header.readUInt8(18), '主件头 write version 必须是 2 = WAL').toBe(2)

    const db = pickWorkspaceArchive({
      userDataDir: dataDir,
      keyProtector: protector(),
      ask: () => 0,
      quit: () => {},
      showError: () => {},
    })

    expect(db).toBeNull()
    expectArchiveUntouched(dataDir, before)
    // 判定阶段也不该新增任何件：磁盘仍是「主库 + 两枚侧件 + 密钥件」
    expect(diskFiles(dataDir)).toEqual([...ARCHIVE_NAMES, 'workspace.key.bin'].sort())
    expect(readFileSync(join(dataDir, 'workspace.db')).subarray(0, 16).toString('utf8')).toBe('SQLite format 3\x00')
  })

  test('放行后真孤儿 WAL 三件同搬：隔离件名保留 -wal/-shm 后缀、逐件可解，告知如实报件数（DEF-23）', async () => {
    const dataDir = await seedOrphanWalArchive()
    const originals = new Map(ARCHIVE_NAMES.map((name) => [name, readFileSync(join(dataDir, name))]))
    const asked: Parameters<typeof rebuildDialogPlan>[0]['options'][] = []
    const db = pickWorkspaceArchive({
      userDataDir: dataDir,
      keyProtector: protector(),
      ask: (options) => {
        asked.push(options)
        return 1
      },
      quit: () => {},
      showError: () => {},
    })
    expect(db).not.toBeNull()

    // 一件不落：主件 + 两枚侧件都进了隔离集合，件名 = 主件隔离名加回原后缀
    const artifacts = quarantineFiles(dataDir)
    expect(artifacts).toHaveLength(ARCHIVE_NAMES.length)
    const backup = artifacts.find((name) => !name.endsWith('-wal') && !name.endsWith('-shm'))
    expect(backup).toMatch(/^workspace\.db\.quarantine-\d{8}-\d{6}(-\d+)?\.enc$/)
    expect([...artifacts].sort()).toEqual([backup, `${backup}-wal`, `${backup}-shm`].sort())

    // 封的是逐字节原件（不是重新序列化的镜像）：`-wal` 上的数据尾从此在容器里，不再成孤儿
    const snapshot = new EncryptedWorkspaceSnapshot(dataDir, protector())
    for (const [name, artifact] of [
      ['workspace.db', backup],
      ['workspace.db-wal', `${backup}-wal`],
      ['workspace.db-shm', `${backup}-shm`],
    ] as const) {
      const bytes = readFileSync(join(dataDir, artifact))
      expect(snapshot.isSealedBlob(bytes), `${artifact} 必须是密文而非明文搬运`).toBe(true)
      expect(Buffer.from(snapshot.openBlob(bytes))).toEqual(originals.get(name))
    }

    // 告知面（AC-61 的侧件半边）：主件名可点，件数说明还有同批侧件；弹框与投影两处同口径
    expect(asked[0].detail).toContain(tNative('notice.sidecarsNote', { count: String(SIDECARS.length) }))
    const notice = db!.startupNoticeState()
    expect(notice?.kind).toBe('rebuilt')
    expect(notice?.from).toBe(SCHEMA_VERSION - 1)
    expect(notice?.backup).toBe(backup)
    expect(notice?.sidecars).toBe(SIDECARS.length)
    // 三件同搬之后用户目录里不再有孤儿侧件：主件与 `-wal`/`-shm` 原件都让位给新容器与隔离件
    expect(diskFiles(dataDir).filter((name) => !name.startsWith('workspace.db.quarantine-'))).toEqual([
      'workspace.db.enc',
      'workspace.key.bin',
    ])
    db!.close()
  })

  test('取消后 delete-journal 生产形制同样零触碰（`wal:false` 同断言，应修#8）', () => {
    const dataDir = seedPlainArchive()
    const before = archiveStamp(dataDir)
    expect(Object.keys(before), 'delete-journal 形制不该有侧件').toEqual(['workspace.db'])

    const db = pickWorkspaceArchive({
      userDataDir: dataDir,
      keyProtector: protector(),
      ask: () => 0,
      quit: () => {},
      showError: () => {},
    })

    expect(db).toBeNull()
    expectArchiveUntouched(dataDir, before)
    expect(quarantineFiles(dataDir)).toEqual([])
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(false)
    // 探测副本一律落在 `os.tmpdir()` 下，不许混进用户数据目录
    expect(diskFiles(dataDir)).toEqual(['workspace.db', 'workspace.key.bin'])
  })

  test('unsealable 的默认项是「保留原件并退出」：defaultId 与 cancelId 同指钮 0，放行只认钮 1', () => {
    const dataDir = join(tempRoot(), 'data')
    mkdirSync(dataDir, { recursive: true })
    // 现场：容器由另一台机器的密钥封成（本机密钥件与之不成对）→ 帧头合法、认证不过 = `auth`
    const alien = new EncryptedWorkspaceSnapshot(dataDir, protector())
    const seedPath = join(tempRoot(), 'seed.db')
    const seed = new DatabaseSync(seedPath)
    seed.exec('CREATE TABLE workspaces (id TEXT PRIMARY KEY)')
    seed.close()
    alien.save(readFileSync(seedPath))
    writeFileSync(
      join(dataDir, 'workspace.key.bin'),
      protector().seal(JSON.stringify({ key: Buffer.alloc(32, 7).toString('base64') })),
    )

    const asked: Parameters<typeof rebuildDialogPlan>[0]['options'][] = []
    const quit = vi.fn()
    const db = pickWorkspaceArchive({
      userDataDir: dataDir,
      keyProtector: protector(),
      ask: (options) => {
        asked.push(options)
        return options.defaultId ?? 0
      },
      quit,
      showError: () => {},
    })

    expect(db).toBeNull()
    expect(quit).toHaveBeenCalledTimes(1)
    expect(asked).toHaveLength(1)
    const options = asked[0] as { defaultId?: number; cancelId?: number; buttons?: string[]; detail?: string }
    expect(options.defaultId).toBe(0)
    expect(options.cancelId).toBe(0)
    expect(options.buttons).toHaveLength(2)
    // 钮 0 = 保留原件并退出，钮 1 = 继续重建：默认项必须落在「不动盘」那一侧
    expect(options.buttons?.[0]).not.toBe(options.buttons?.[1])
    // 原件仍在原位，且没有被隔离
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(true)
    expect(quarantineFiles(dataDir)).toEqual([])

    // 纯函数面同判一次：放行只认钮 1（Enter / ESC / × 都落在保留原件）
    const plan = rebuildDialogPlan({ reason: 'unsealable', from: SCHEMA_VERSION, keyFile: true })
    expect(plan.proceedAt).toBe(1)
    expect(plan.options.defaultId).toBe(0)
    expect(plan.options.cancelId).toBe(0)
    expect(plan.options.buttons).toHaveLength(2)
    expect(plan.options.detail).toContain('workspace.key.bin')
    // 密钥件本轮没新建，就不许写那句「已新建」——文案与真实写盘顺序一致
    const quiet = rebuildDialogPlan({ reason: 'unsealable', from: SCHEMA_VERSION, keyFile: false })
    expect(quiet.options.detail).not.toContain('已在')
    expect(() => confirmWorkspaceRebuild(() => 0, { reason: 'unsealable', from: SCHEMA_VERSION, keyFile: false })).toThrow(
      WorkspaceRebuildDeclinedError,
    )
  })

  test('四类判据钮序对称：安全项恒在钮 0、defaultId = cancelId = 0，放行只认钮 1（第五批必修#2 / DEF-28）', () => {
    const reasons = ['version', 'shape', 'corrupt', 'unsealable'] as const
    for (const reason of reasons) {
      const info: Parameters<typeof rebuildDialogPlan>[0] = {
        reason,
        from: SCHEMA_VERSION - 1,
        keyFile: false,
        backup: 'workspace.db.quarantine-20261207-101010.enc',
      }
      const plan = rebuildDialogPlan(info)
      expect(plan.proceedAt, reason).toBe(1)
      expect(plan.options.defaultId, reason).toBe(0)
      expect(plan.options.cancelId, reason).toBe(0)
      expect(plan.options.buttons, reason).toHaveLength(2)
      // 放行侧永远是「继续重建」，安全侧永远是「取消 / 保留原件」——钮位与语义一起钉住。
      expect(plan.options.buttons?.[1], reason).toBe(tNative('notice.rebuildProceed'))
      expect(plan.options.buttons?.[0], reason).toBe(
        reason === 'unsealable' ? tNative('notice.unsealableKeep') : tNative('notice.rebuildCancel'),
      )
      // Enter（defaultId）、ESC 与 ×（cancelId）三种「不假思索」的输入都落在钮 0，而按 0 必须中止。
      for (const pressed of [plan.options.defaultId, plan.options.cancelId, 0]) {
        expect(() => confirmWorkspaceRebuild(() => pressed ?? -1, info), `${reason} 按 ${pressed} 必须中止`).toThrow(
          WorkspaceRebuildDeclinedError,
        )
      }
      expect(() => confirmWorkspaceRebuild(() => 1, info), `${reason} 只有钮 1 放行`).not.toThrow()
    }
    // 六语同步：换语言后钮序与标签同源，「继续重建」不会在任何一种语言里回到钮 0。
    for (const locale of APP_LOCALES) {
      setAppLocale(locale)
      for (const reason of reasons) {
        const plan = rebuildDialogPlan({ reason, from: SCHEMA_VERSION - 1, keyFile: false, backup: 'x.enc' })
        expect(plan.options.buttons?.[1], `${locale}/${reason}`).toBe(tNative('notice.rebuildProceed'))
        expect(plan.proceedAt, `${locale}/${reason}`).toBe(1)
      }
    }
    setAppLocale('zh-CN')
  })

  test('留不出副本的三种成因各说各的实话，且动盘前措辞不再写成「已另存」（第五批应修#7 / DEF-24）', () => {
    const detail = (backupAbsent: 'storage' | 'empty' | 'unmovable') =>
      rebuildDialogPlan({ reason: 'corrupt', from: 0, keyFile: false, backupAbsent }).options.detail ?? ''
    expect(detail('storage')).toContain(tNative('notice.noBackup'))
    expect(detail('empty')).toContain(tNative('notice.emptyOriginal'))
    expect(detail('unmovable')).toContain(tNative('notice.unmovableOriginal'))
    // 实况分支：0 字节件与移不走件都不该被说成「本机安全存储不可用」。
    expect(detail('empty')).not.toContain(tNative('notice.noBackup'))
    expect(detail('unmovable')).not.toContain(tNative('notice.noBackup'))
    // 有件名时三种措辞都不出现。
    const withBackup = rebuildDialogPlan({ reason: 'corrupt', from: 0, keyFile: false, backup: 'x.enc' }).options.detail ?? ''
    expect(withBackup).not.toContain(tNative('notice.noBackup'))
    // 告知发生在动盘**之前**：`已另存为` 是假话（本轮 D1e 复验的就是这一句的时态）。
    expect(withBackup).not.toContain('已另存')
    expect(withBackup).toContain('x.enc')
  })

  test('副本读不出可信结构的 WAL 空壳判「不确定」：不进重建、不起闸门、保留原件报错退出（第五批应修#3 / DEF-25）', () => {
    const dataDir = seedWalShellArchive()
    const before = archiveStamp(dataDir)
    expect(Object.keys(before).sort()).toEqual([...ARCHIVE_NAMES].sort())
    const ask = vi.fn(() => 1)
    const quit = vi.fn()
    const showError = vi.fn()

    const db = pickWorkspaceArchive({ userDataDir: dataDir, keyProtector: protector(), ask, quit, showError })

    expect(db).toBeNull()
    // 「不确定」不是旧形状：闸门一次都不该被叫起（不起闸门 = 不动盘），改走 fail-visible 报错退出。
    expect(ask).not.toHaveBeenCalled()
    expect(quit).toHaveBeenCalledTimes(1)
    expect(showError).toHaveBeenCalledTimes(1)
    expect(String(showError.mock.calls[0]?.[0])).toContain(tNative('workspace.archiveUncertain'))
    expectArchiveUntouched(dataDir, before)
    expect(quarantineFiles(dataDir)).toEqual([])
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(false)
  })

  test('unsealable 放行后历史明文三件同搬：容器改名、明文主件与侧件按同后缀跟着走（第五批应修#4）', async () => {
    const dataDir = await seedOrphanWalArchive()
    // 现场：容器由另一台机器的密钥封成（本机解不开）⇒ 走 `unsealable` → `container` 隔离分支；
    // 同目录另留一份真孤儿 WAL 明文三件（DEF-19 的历史遗留形制）。
    const alien = new EncryptedWorkspaceSnapshot(dataDir, protector())
    const seedPath = join(tempRoot(), 'seed.db')
    const seed = new DatabaseSync(seedPath)
    seed.exec('CREATE TABLE workspaces (id TEXT PRIMARY KEY)')
    seed.close()
    alien.save(readFileSync(seedPath))
    writeFileSync(
      join(dataDir, 'workspace.key.bin'),
      protector().seal(JSON.stringify({ key: Buffer.alloc(32, 7).toString('base64') })),
    )
    const containerBefore = readFileSync(join(dataDir, 'workspace.db.enc'))

    const db = pickWorkspaceArchive({
      userDataDir: dataDir,
      keyProtector: protector(),
      ask: () => 1,
      quit: () => {},
      showError: () => {},
    })
    expect(db).not.toBeNull()

    const artifacts = quarantineFiles(dataDir)
    const backup = artifacts.find((name) => !name.includes('.legacy'))
    expect(backup).toMatch(/^workspace\.db\.quarantine-\d{8}-\d{6}(-\d+)?\.enc$/)
    // 主件 + 明文三件一起走：旧实现把 `-wal`/`-shm` 直接删掉，等于在留底的那一轮丢掉数据尾。
    expect([...artifacts].sort()).toEqual(
      [backup, `${backup}.legacy`, `${backup}.legacy-wal`, `${backup}.legacy-shm`].sort(),
    )
    expect(
      readFileSync(join(dataDir, backup as string)),
      '容器是逐字节改名，不是重新封装',
    ).toEqual(containerBefore)
    const notice = db!.startupNoticeState()
    expect(notice?.kind).toBe('corrupted')
    expect(notice?.backup).toBe(backup)
    expect(notice?.sidecars).toBe(SIDECARS.length)
    expect(diskFiles(dataDir).filter((name) => !name.startsWith('workspace.db.quarantine-'))).toEqual([
      'workspace.db.enc',
      'workspace.key.bin',
    ])
    db!.close()
  })

  test('探针残留按前缀 + 龄期回收：陈旧目录清掉、残留如实计入告知、别人的活跃目录不碰（第五批应修#5）', () => {
    const stale = mkdtempSync(join(tmpdir(), 'sf-archive-probe-'))
    const busy = mkdtempSync(join(tmpdir(), 'sf-archive-probe-'))
    const foreign = mkdtempSync(join(tmpdir(), 'sf-smoke-'))
    writeFileSync(join(stale, 'workspace.db'), 'SQLite format 3\x00stale-copy')
    writeFileSync(join(busy, 'workspace.db'), 'SQLite format 3\x00active-copy')
    writeFileSync(join(foreign, 'workspace.db'), 'SQLite format 3\x00other-tool')
    for (const dir of [stale, foreign]) utimesSync(dir, BACKDATED, BACKDATED)
    try {
      const dataDir = seedPlainArchive()
      const db = new WorkspaceDb(dataDir, protector(), () => {})
      const residue = db.consumeStartupNotice()?.residue ?? []
      const staleGone = !existsSync(stale)
      // 回收要么真删掉、要么把删不掉的件名报出来，两者必居其一且只居其一：
      // 旧实现 `rmSync` 失败被空 catch 吞掉 ⇒ 「目录还在、告知里却没有它」才是这条断言要抓的红。
      // （本机 Node 的 rimraf 会自己清只读属性、也不因打开句柄而受阻，故不靠平台巧合造假失败。）
      expect(residue.includes(basename(stale)), `回收结果与告知不一致：staleGone=${staleGone}`).toBe(!staleGone)
      expect(staleGone || residue.length > 0, '陈旧探针目录未被清掉时必须留下告知').toBe(true)
      // 残留一律只报件名，不外传绝对路径（`app:startup-notice` 的通道口径）。
      expect(residue.every((name) => !name.includes('/') && !name.includes('\\'))).toBe(true)
      expect(existsSync(busy), '同龄前缀但仍在龄期内的活跃探针不该被回收').toBe(true)
      expect(existsSync(foreign), '非本前缀的临时目录（如冒烟 harness）不该被碰').toBe(true)
      db.close()
    } finally {
      for (const dir of [stale, busy, foreign]) rmSync(dir, { recursive: true, force: true })
    }
  })

  test('同字节再启动幂等：第二次启动除密钥件外无新写入，既无新隔离件也无新告知、件与 mtime 未变', () => {
    const dataDir = seedStaleArchive()
    // 第一轮：用户点「继续重建」→ 隔离件写出、新容器建立、告知落下
    const first = pickWorkspaceArchive({
      userDataDir: dataDir,
      keyProtector: protector(),
      ask: () => 1,
      quit: () => {},
      showError: () => {},
    })
    expect(first).not.toBeNull()
    // 告知已由 `pickWorkspaceArchive` 消费并暂存给 `app:startup-notice`（这里不再二次消费），
    // 磁盘面即其等价证据：隔离件确实写出且件名符合形制。
    const backup = quarantineFiles(dataDir)
    expect(backup).toHaveLength(1)
    expect(backup[0]).toMatch(/^workspace\.db\.quarantine-\d{8}-\d{6}(-\d+)?\.enc$/)
    const stampAfterFirst = diskStamp(dataDir)
    const containerMtime = statSync(join(dataDir, 'workspace.db.enc')).mtimeMs
    // 首轮真实写入就发生在刚才：容差内的 mtime 才是「本轮写的」，不是历史遗留件
    expect(Math.abs(containerMtime - Date.now())).toBeLessThanOrEqual(MTIME_TOLERANCE_MS)
    expect(Math.abs(statSync(join(dataDir, backup[0] as string)).mtimeMs - Date.now())).toBeLessThanOrEqual(
      MTIME_TOLERANCE_MS,
    )
    first?.close()
    // 三枚产物回填到过去的固定时刻：第二轮只要重写过就立刻可见（比“与上一轮 mtime 相等”更硬）
    const written = ['workspace.db.enc', 'workspace.key.bin', backup[0] as string]
    for (const name of written) utimesSync(join(dataDir, name), BACKDATED, BACKDATED)

    // 第二轮：同字节再启动 → 容器可解，不该再问、再隔离、再写。
    // 桩函数故意返回 0 = 安全项：万一第二轮还弹窗，`second` 立刻变 `null`，用例当场转红（比只断言「没弹窗」更硬）。
    const secondAsk = vi.fn(() => 0)
    const second = pickWorkspaceArchive({
      userDataDir: dataDir,
      keyProtector: protector(),
      ask: secondAsk,
      quit: () => {},
      showError: () => {},
    })
    expect(second).not.toBeNull()
    expect(secondAsk).not.toHaveBeenCalled()
    expect(second?.consumeStartupNotice()).toBeNull()
    expect(quarantineFiles(dataDir)).toEqual(backup)
    expect(diskStamp(dataDir)).toEqual(stampAfterFirst)
    for (const name of written) {
      expect(statSync(join(dataDir, name)).mtimeMs, `${name} 不应被第二轮重写`).toBeCloseTo(BACKDATED.getTime(), -3)
    }
    second?.close()
  })

  test('残留告知只判残留与落盘失败：两者皆无不弹框，有则只给件名/次数（DEF-19「有备份」分支 + 应修#5）', () => {
    const ask = vi.fn(() => 0)
    showStartupNotice(ask, { kind: 'rebuilt', from: SCHEMA_VERSION, backup: 'workspace.db.quarantine-x.enc' })
    expect(ask).not.toHaveBeenCalled()
    showStartupNotice(ask, { kind: 'rebuilt', from: SCHEMA_VERSION, residue: ['workspace.db', 'workspace.db-wal'] })
    expect(ask).toHaveBeenCalledTimes(1)
    const options = ask.mock.calls[0]?.[0] as { detail?: string; buttons?: string[]; title?: string }
    expect(options.detail).toContain('workspace.db-wal')
    expect(options.buttons).toHaveLength(1)
    // 落盘失败自成一支：没有残留也要出声，且不与残留合成两次弹框
    showStartupNotice(ask, { kind: 'flush', flushFailed: 3 })
    expect(ask).toHaveBeenCalledTimes(2)
    const flush = ask.mock.calls[1]?.[0] as { detail?: string; title?: string; buttons?: string[] }
    expect(flush.title).toBe(tNative('notice.flushTitle'))
    expect(flush.detail).toContain(tNative('notice.flushBody', { count: '3' }))
    expect(flush.buttons).toHaveLength(1)
    ask.mockClear()
    showStartupNotice(ask, { kind: 'flush' })
    expect(ask).not.toHaveBeenCalled()
  })

  test('快照写盘失败计入启动告知、事件不丢：修复写盘后重试落到位（第四批应修#5）', async () => {
    const dataDir = join(tempRoot(), 'data')
    const db = new WorkspaceDb(dataDir, protector())
    expect(db.startupNoticeState()).toBeNull()
    db.putSession('user-1', {
      schemaVersion: 1,
      id: '01K00000000000000000000S1',
      userId: 'user-1',
      workspaceId: 'cloud',
      skill: 't2i',
      title: '落盘失败靶会话',
      cover: null,
      imageCount: 0,
      messages: [],
      createdAt: 1,
      updatedAt: 2,
      revision: 1,
      deletedAt: null,
      sync: { state: 'local', lastSyncedAt: null, remoteRevision: null },
    })
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const save = vi.spyOn(EncryptedWorkspaceSnapshot.prototype, 'save').mockImplementation(() => {
      throw new Error('sf-disk-full')
    })
    try {
      db.appendSessionEvent('user-1', '01K00000000000000000000S1', { kind: 'plan/set', payload: { runId: 'run-1' } })
      await Promise.resolve() // `markDirty()` 的合并写盘落在微任务里
      // 断言必须落在 `mockRestore()` 之前：还原桩会连调用记录一起清掉
      expect(logged).toHaveBeenCalled() // 原有可见面保留，但不只是它
      // 失败不再是静默面：`app:startup-notice` 取得到「本轮有 N 次没写进去」
      expect(db.startupNoticeState()).toEqual({ kind: 'flush', flushFailed: 1 })
    } finally {
      save.mockRestore()
      logged.mockRestore()
    }
    // 脏标记保留 ⇒ 下一笔写点或 `close()` 会补上，事件本身不因一次写盘失败而丢
    db.flushWrites()
    expect(existsSync(join(dataDir, 'workspace.db.enc'))).toBe(true)
    expect(db.startupNoticeState()?.flushFailed).toBe(1)
    db.close()

    const reopened = new WorkspaceDb(dataDir, protector())
    expect(reopened.startupNoticeState()).toBeNull()
    expect(reopened.listSessionEvents('user-1', '01K00000000000000000000S1').map((event) => event.kind)).toEqual([
      'plan/set',
    ])
    reopened.close()
  })
})
