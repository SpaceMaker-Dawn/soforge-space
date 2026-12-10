import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { DataExportResult, DataImportResult, DataTidyResult } from '@soforge/harness-protocol'
import {
  WORKSPACE_COLORS,
  WORKSPACE_DEFAULT_ID,
  WORKSPACE_DOC_MAX_BYTES,
  WORKSPACE_ICONS,
  WORKSPACE_ID_MAX_CHARS,
  WORKSPACE_NAME_MAX_CHARS, assertSessionLock, // 与下一项并行走：SCHEMA_VERSION 的行号（:100）被 1089 文档与 AC-22 按行引用
  projectSession, SESSION_EVENT_BATCH_MAX, SESSION_EVENT_BATCH_MAX_BYTES, SESSION_EVENT_MAX_PER_SESSION,
  SESSION_EVENT_TRIM_KINDS, SESSION_EVENT_TRIM_MARKER, sessionEventReject,
  type ArchiveStageConfigMap, type CustomSkillRecord,
  type SessionEventInput, type SessionEventRecord, type SessionProjection,
  type SessionSelectionProjection,
  type SkillConfig,
  type SkillGenerationConfig,
  type SkillWorkflowAnalysis, type WorkspaceDoc,
  type WorkspacePatch,
  type WorkspaceRecord,
  type WorkspaceSessionDoc,
} from '@soforge/harness-domain'
import { tNative } from './locale'
import { isThumbnailName, WorkspaceAssets, type StoredThumbnail } from './workspace-assets'
import {
  EncryptedWorkspaceSnapshot,
  WorkspaceUnsealableError,
  sealedByteLength,
  type WorkspaceKeyProtector,
} from './workspace-snapshot'

interface WorkspaceRow {
  id: string
  remote_id: string
  name: string
  path: string
  icon: string
  color: string
  pinned: number
  archived: number
  is_default: number
  created_at: number
  updated_at: number
  last_opened_at: number | null
  revision: number
  sync_state: string
  last_synced_at: number | null
  sync_remote_revision: number | null
}

interface SessionRow {
  id: string
  workspace_id: string
  skill: string
  title: string
  cover_json: string | null
  image_count: number
  messages_json: string
  created_at: number
  updated_at: number
  revision: number
  deleted_at: number | null
  sync_state: string
  last_synced_at: number | null
  sync_remote_revision: number | null
}

interface SkillRow {
  skill_id: string
  enabled: number
  prompt: string
  negative_prompt: string
  archive_json: string
  generation_json: string | null
  updated_at: number
}

interface CustomSkillRow {
  skill_id: string
  name: string
  description: string
  icon: string
  enabled: number
  workflow_json: string
  analysis_json: string
  slot_defaults_json: string
  param_defaults_json: string
  created_at: number
  updated_at: number
}

const EMPTY_ANALYSIS: SkillWorkflowAnalysis = {
  nodeCount: 0,
  outputNodes: [],
  samplerNodes: [],
  slots: [],
  params: [],
  primaryPositiveSlotId: null,
  primaryNegativeSlotId: null,
  imageInputId: null,
  importedFileName: '',
  importedAt: 0,
}

export const SCHEMA_VERSION = 6 // 1093 I-01+I-09（D-10/D-16）：单向抬到单一新值；旧库不逐级迁移，命中即隔离重建
/** 旧版按语言写入的默认工作区名称；用户自行改名后不再替换 */
const LEGACY_DEFAULT_NAMES = new Set([
  '云端工作区',
  '雲端工作區',
  'Cloud workspace',
  'Cloud-Arbeitsbereich',
  'クラウドワークスペース',
  '클라우드 워크스페이스',
])
/**
 * 1093 I-09（D-17=A / P-α）：旧结构存档的隔离件前缀。
 *
 * 刻意**不进** `recoverInterruptedImport()` 的回收集合（`bak-|corrupt-|pre-import-`）：
 * 隔离件一律带 `.enc` 后缀且不被那条循环匹配，因此既不会被二次封装，也不会被删掉原件——
 * 复核结论是「留一份副本」若仍走旧前缀，`.legacy` 侧件非密文会被下轮封装并 `rmSync` 原件，副本留不住。
 */
const QUARANTINE_PREFIX = 'workspace.db.quarantine-'
/**
 * 第五批应修#5：形状探针临时目录的前缀与回收龄期。
 *
 * 前缀独占（本文件外无人使用），所以构造期可以按前缀扫 `%TEMP%` 清理上一轮没删掉的探针；
 * 龄期下限 1 小时是为了**不误删并行实例正在用的探针**——一枚探针的正常寿命是几毫秒（`finally` 即删），
 * 只有崩溃或被占用留下的目录才会跨过这个龄期，而那种目录里的明文 SQLite 副本正是本该清掉的东西。
 */
const ARCHIVE_PROBE_PREFIX = 'sf-archive-probe-'
const ARCHIVE_PROBE_STALE_MS = 60 * 60 * 1000
const LIVE_TABLES = ['workspaces', 'sessions', 'skill_settings', 'custom_skills', 'session_events'] as const

export interface WorkspaceStartupNotice {
  /** `rebuilt` = 旧结构存档已隔离并新建 baseline；`corrupted` = 存档不可用，走隔离分支；`flush` = 本轮没有重建任何件、只有快照落盘失败（第四批应修#5） */
  kind: 'corrupted' | 'rebuilt' | 'flush'
  /** AC-61：告知里出现的名字必须是实际写出的产物名；安全存储不可用或移件失败时为空，由告知文案如实说明 */
  backup?: string
  /** 被隔离存档的结构版本（`corrupted` 分支取不到即缺省） */
  from?: number
  /**
   * 1093 第二批必修#3（DEF-19 的「有备份」分支）：闸门放行后仍有件移不走时的件名清单。
   *
   * 副本已留住、原件留在原位 = 数据没有变坏，只是磁盘上多了一份可解释的残留；
   * 因此不阻塞启动（阻塞会让每次启动同样失败，正是 DEF-19 报的循环），改为可见告知。
   * 「无备份」那一支不在此列——那一支必须 fail-fast 抛错退出，见 `quarantineStore()`。
   * 第四批必修#1 复用同一面：`recoverInterruptedImport()` 里形状判不过、按规**不封不删**的历史件也进这里。
   */
  residue?: string[]
  /** 必修#2：`unsealable` 时给出细分依据，界面侧才能区分「换机」与「写坏」两种抢救办法 */
  unsealable?: 'header' | 'auth'
  /**
   * 第四批必修#2（DEF-23）：与 `{backup}` 同前缀、同批写出的**侧件隔离件数**（`…enc-wal` / `…enc-shm`）。
   *
   * 只报件数不报全名：产物名由 `{backup}` + SQLite 原后缀一一映射，宿主文案一句「另有 N 件同名侧件」即可复算。
   */
  sidecars?: number
  /** 第四批应修#5：本轮 `flushWrites()` 的失败次数（缺省 = 0）。内存库仍是权威，但容器没写上——必须可见，不再只进 console */
  flushFailed?: number
}

/**
 * 1093 第二批必修#1：动盘前告知的**四类判据**。
 *
 * 四条会「移件/盖库」的路径共用一个闸门，闸门必须知道自己是为什么被叫起来——
 * `unsealable` 的默认钮是「保留原件并退出」，其余三类是「继续重建」，措辞与默认项都不同。
 */
export type WorkspaceRebuildReason = 'version' | 'shape' | 'corrupt' | 'unsealable'

/**
 * 1093 I-09（授权-13）：重建**前**告知所需的信息。
 *
 * 件名在任何写盘动作之前就算定（含 `quarantineBase()` 的同秒防撞序号），所以告知框里的名字
 * 与最终落到磁盘上的产物名同源同值——弹框期间不会有第二次改名把两者错开（AC-61）。
 */
export interface WorkspaceRebuildGateInfo {
  /** 触发重建的判据类别（必修#1 的单点化：所有分支都带原因进闸门） */
  reason: WorkspaceRebuildReason
  /** 待隔离存档的结构版本；取不到（损坏件读不出版本）时为 0，宿主文案不显示版本号 */
  from: number
  /** 即将写出的隔离件名；安全存储不可用或无件可留时为 `undefined`（原件留在原位、不被删） */
  backup?: string
  /**
   * 第五批应修#7（DEF-24 文面）：`backup` 为空时**为什么**为空——三种成因对应三句实话。
   *
   * 过去告知框只会填 `notice.noBackup`「本机安全存储不可用」，可 0 字节件与读不出也移不走的件
   * 都不属于这一类（安全存储好好的，是那份件留不出底）；措辞按实况分支后，用户不必去怀疑密钥链。
   * `storage` = 安全存储不可用（既有语义）；`empty` = 原件是 0 字节；`unmovable` = 原件读不出也移不走。
   */
  backupAbsent?: 'storage' | 'empty' | 'unmovable'
  /** 必修#5：本轮构造期是否新建了 `workspace.key.bin`——取消路径上的唯一写盘例外，须如实披露 */
  keyFile: boolean
  /**
   * 第四批必修#2（DEF-23）：即将与 `{backup}` **同前缀**一起写出的侧件套数（`…enc-wal` / `…enc-shm`）。
   *
   * 只报件数：产物名由 `{backup}` + SQLite 原后缀一一映射，告知文案据此说明「另有 N 件同名侧件同批封入」，
   * 而不是让用户以为主件那一个文件就是整份原件。缺省 = 0，delete-journal 形制下不出现。
   */
  sidecars?: number
}

/**
 * 主进程注入的同步告知闸门：正常返回即「继续重建」，抛 `WorkspaceRebuildDeclinedError` 即取消。
 *
 * 闸门放在宿主层由 `host/src/main/index.ts` 用 `dialog.showMessageBoxSync` 实现，而不是让存储层
 * 直接依赖 `electron`——构造期对话框属于应用装配，测试可以注入「同意/取消」两种闸门分别取证。
 */
export type WorkspaceRebuildGate = (info: WorkspaceRebuildGateInfo) => void

/**
 * 隔离副本的**预定形**：`name` 即告知框里的件名（`undefined` = 无产物可留）。
 * `size` 在改名**前**取样，供改名后回读比对（评审应修#7 的验真依据）。
 * `sidecars`（第四批必修#2）：WAL 态主件的 `-wal` / `-shm` 原件，产物名一律 `${name}${suffix}`；
 * 封的是**字节**（`seal`）、搬的是**整件**（`plain`），两边都不允许「主件动完、侧件原地留着」。
 */
type QuarantinePlan =
  | { mode: 'seal'; name: string; bytes: Uint8Array; sidecars: ArchiveSidecar[] }
  | { mode: 'container'; name: string; size: number }
  | { mode: 'plain'; name: string; size: number; sidecars: ArchiveSidecar[] }
  /** 必修#7：0 字节的件不是「一份可抢救的原件」——不留名、不假装留底，只把它清掉 */
  | { mode: 'empty'; name: undefined }
  | { mode: 'unmovable'; name: undefined }

class WorkspaceVersionError extends Error {}

/** 重建前置动作未完成即中止：三种子类都不动存档（构造期的 `workspace.key.bin` 除外），调用方据此退出而不是继续开库。 */
export class WorkspaceRebuildHaltError extends Error {}

/** 用户在重建前告知框里选了「取消」——抛出点保证此时存档字节没动（`workspace.key.bin` 新建除外，见 `WorkspaceRebuildGateInfo.keyFile`）。 */
export class WorkspaceRebuildDeclinedError extends WorkspaceRebuildHaltError {}

/** 隔离副本回读验真不过（评审应修#7）：原件原样留着，宁可不开库，也不带着「以为留了副本」的错觉重建。 */
export class WorkspaceQuarantineUnverifiedError extends WorkspaceRebuildHaltError {}

/**
 * 第五批应修#3（DEF-25）：副本探针**什么都没读出来**时的「不确定」中止。
 *
 * WAL 现场在只读副本上「能打开但版本为 0、活表一张没有」，与「原件能开、副本判空」是同一种形状：
 * 此时既不能按 `shape` 重建（那会把一份可能完好的存档盖掉），也不能报「已损坏」（谎报成因）。
 * 与 `WorkspaceQuarantineUnverifiedError` 同族 = 动盘前置条件不成立 ⇒ 原件零改动、报错退出。
 */
export class WorkspaceArchiveUncertainError extends WorkspaceRebuildHaltError {}

/**
 * 1093 第二批必修#3（DEF-19 的「无备份」分支）：原件既搬不走也复制不出副本，且它就是唯一存档。
 *
 * 此时继续开库 = 用空库盖掉用户唯一的数据，所以宁可 fail-fast：构造期原样抛出 →
 * 主进程 `showErrorBox` + 退出，并给出「占用解除后再启动」的可执行指引。
 * 刻意**不是** `WorkspaceRebuildHaltError` 的子类：用户取消是「不想动盘」，这里是「动不了盘」，
 * 前者静默退出、后者必须报错——把两者混成一类会让占用现场看起来像用户自己放弃了。
 */
export class WorkspaceArchiveLockedError extends Error {}

function timestamp(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 崩溃面判据（1093 第二批收口判据②：`isCorruption()` 退化为分类兜底）。
 *
 * 启动路径的形状判定已改走只读判据（`inspectLegacyArchive()`：文件头 + 只读连接 + 内存 `quick_check`），
 * 不再靠异常文案猜；本函数只剩「运行期 SQL 层报出的损坏」这一个用途——
 * 例如库已进内存、后续查询才撞出 `SQLITE_CORRUPT`。文案匹配只用于**分类**，
 * 分类不过的错误一律原样抛出（fail-visible），绝不进隔离分支。
 */
function isCorruption(error: unknown) {
  return /SQLITE_CORRUPT|SQLITE_NOTADB|malformed|not a database/i.test(describeError(error))
}

/** SQLite 文件头魔数（前 16 字节）。 */
const SQLITE_MAGIC = 'SQLite format 3\0'
/** 判「读不出形状」时给宿主文案用的版本占位（0 = 未知，宿主不显示版本号）。 */
const UNKNOWN_VERSION = 0

interface SqliteHeader {
  /** off 16（值 1 表示 65536） */
  pageSize: number
  /** off 28：文件自报的页数（仅在 change-counter 有效时可信） */
  declaredPages: number
  /** off 60：结构版本 */
  version: number
  /**
   * off 18/19 = write/read version，值为 2 即 WAL 模式（第四批必修#2 / DEF-23）。
   *
   * 这一位决定「主件单独打不开」是不是缺陷：WAL 态主件**本来**就不自足，数据尾在 `-wal` 上，
   * 把它判成「损坏」既谎报了成因，也给不出可抢救的原件。
   */
  walMode: boolean
}

/**
 * 必修#4：只读文件头判据——结构版本取 off 60，页数取 off 28，页大小取 off 16。
 *
 * 返回 `null` 表示「连头都不是 SQLite」，这本身就是形状结论（垃圾字节 / 半截写入 / 别人的文件）。
 */
function readSqliteHeader(raw: Uint8Array): SqliteHeader | null {
  const bytes = Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength)
  if (bytes.byteLength < 100 || bytes.subarray(0, SQLITE_MAGIC.length).toString('latin1') !== SQLITE_MAGIC) {
    return null
  }
  const declaredSize = bytes.readUInt16BE(16)
  return {
    pageSize: declaredSize === 1 ? 65536 : declaredSize,
    declaredPages: bytes.readUInt32BE(28),
    version: bytes.readUInt32BE(60),
    walMode: bytes.readUInt8(18) === 2,
  }
}

/**
 * 第四批必修#2（DEF-23 的机制面）：把 WAL 副本探针读出的整库镜像**自洽化**。
 *
 * `serialize()` 已把 `-wal` 帧并进镜像（数据尾就此回来了），但头 18/19 仍是 2 = WAL；这种镜像再反序列化
 * 回内存库时，SQLite 会去找一枚并不存在的 `-wal`，报的是 `unable to open database file`（本机取证：
 * 同一份镜像只改 18/19，`quick_check` 与 `integrity_check` 立刻从「打不开」变成 `ok`、两行数据全在）。
 * 容器格式只装单件自洽镜像（没有侧件位），所以进 `quick_check`、吸回、落容器之前先把 write/read version
 * 归回 1（delete journal）。**只动这两字节**：页数、change counter、`user_version` 与数据页一律不碰，
 * 留底用的磁盘原件（`ArchiveShape.file`）更不动——那才是「逐字节原件」的那一份。
 * 这不是旧形状兼容读（AC-62）：读的仍是当前 baseline 结构，只是把 WAL 现场折叠成单件形态。
 */
function standaloneImage(bytes: Uint8Array, walMode: boolean): Uint8Array {
  if (!walMode) return bytes
  const copy = Buffer.from(bytes)
  copy.writeUInt8(1, 18) // write version
  copy.writeUInt8(1, 19) // read version
  return copy
}

/**
 * 必修#4：形状结论。
 *
 * - `absent`：没有这个件；
 * - `empty`：0 字节（不是「一份可抢救的原件」）；
 * - `unrecognized`：无 SQLite 文件头（DEF-19 报的垃圾字节明文旧库）；
 * - `truncated`：头合法但**在副本上也**读不出可用的库（DEF-20② 的 T1）；`wal` 为真时它是
 *   第四批必修#2（DEF-23）那一支——WAL 态主件**本来就**不自足，归「不可单独打开 / 旧形状」，**不归损坏**；
 * - `database`：可读出的库，附带结构与表集形状（DEF-20② 的 T2 = `database` 且版本落后）；
 * - `uncertain`（第五批应修#3 / DEF-25）：WAL 态主件在副本上**能开却读不出可信结构**（版本 0 且活表一张没有）。
 *   它与 `truncated`+`wal` 的区别正是危险所在——后者是「主件本来就不自足」的已知形制，前者是
 *   「拷贝过程把该带的东西弄丢了」的未知形制，判 `shape` 重建 = 用一次拷贝失败盖掉用户唯一存档。
 *
 * 除 `absent`/`empty` 外都带 `file`（磁盘原件字节）与 `sidecars`（实际存在的 `-wal` / `-shm` 原件）：
 * 第四批必修#2 之后 `corrupt` 分支也封**密文**底，不再有「拿不到字节 ⇒ 只能改名成明文 `.legacy`」的退化路。
 */
type ArchiveShape =
  | { kind: 'absent' }
  | { kind: 'empty' }
  | { kind: 'unrecognized'; file?: Uint8Array; sidecars: ArchiveSidecar[] }
  | { kind: 'truncated'; version: number; file?: Uint8Array; sidecars: ArchiveSidecar[]; wal: boolean }
  | {
      /** 应修#3：原件字节已取到，但副本探针给不出可信结构 ⇒ 不得进重建，由 `adoptLegacyArchive()` 抛中止 */
      kind: 'uncertain'
      version: number
      file: Uint8Array
      sidecars: ArchiveSidecar[]
      wal: true
    }
  | {
      kind: 'database'
      version: number
      /** 合并 WAL 后的整库镜像：建库/吸回用 */
      image: Uint8Array
      /** 磁盘原件字节：隔离留底用（必修#4——副本必须是逐字节原件，不是重新序列化的近似） */
      file: Uint8Array
      /** 主件的侧件原件（必修#2 的「三件同搬」集）；delete-journal 形制恒为空数组 */
      sidecars: ArchiveSidecar[]
      /** 文件头 write version = 2：主件不自足，隔离与清理都必须连着侧件一起做 */
      wal: boolean
      complete: boolean
    }

/** 必修#2（DEF-23）：与主件同进退的 SQLite 侧件；`suffix` 即磁盘上的原后缀，隔离产物名 = 主件产物名 + 同后缀。 */
interface ArchiveSidecar {
  suffix: '-wal' | '-shm'
  bytes: Uint8Array
}

function quoteSqlPath(path: string) {
  return `'${path.replace(/'/g, "''")}'`
}

const BASELINE_SQL = `
  CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    remote_id TEXT NOT NULL,
    name TEXT NOT NULL,
    path TEXT NOT NULL,
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0,
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    last_opened_at INTEGER,
    revision INTEGER NOT NULL DEFAULT 0,
    sync_state TEXT NOT NULL DEFAULT 'local',
    last_synced_at INTEGER,
    sync_remote_revision INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_workspaces_user ON workspaces(user_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_workspaces_remote ON workspaces(user_id, remote_id);
  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    workspace_id TEXT NOT NULL,
    skill TEXT NOT NULL,
    title TEXT NOT NULL,
    cover_json TEXT,
    image_count INTEGER NOT NULL DEFAULT 0,
    messages_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0,
    deleted_at INTEGER,
    sync_state TEXT NOT NULL DEFAULT 'local',
    last_synced_at INTEGER,
    sync_remote_revision INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user_updated ON sessions(user_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sessions_workspace_updated ON sessions(workspace_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS sync_state (
    user_id TEXT PRIMARY KEY,
    cursor INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS skill_settings (
    user_id TEXT NOT NULL,
    skill_id TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    prompt TEXT NOT NULL DEFAULT '',
    negative_prompt TEXT NOT NULL DEFAULT '',
    archive_json TEXT NOT NULL DEFAULT '{}',
    generation_json TEXT NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, skill_id)
  );
  CREATE TABLE IF NOT EXISTS custom_skills (
    user_id TEXT NOT NULL,
    skill_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'i-sparkles',
    enabled INTEGER NOT NULL DEFAULT 1,
    workflow_json TEXT NOT NULL,
    analysis_json TEXT NOT NULL,
    slot_defaults_json TEXT NOT NULL DEFAULT '{}',
    param_defaults_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, skill_id)
  );
  CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    ref_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS agent_settings (
    user_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, agent_id)
  );
  CREATE TABLE IF NOT EXISTS agent_runs (
    agent_run_id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    agent_id TEXT NOT NULL,
    status TEXT NOT NULL,
    input_json TEXT NOT NULL DEFAULT '{}',
    outputs_json TEXT,
    error_json TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_agent_runs_user ON agent_runs(user_id, updated_at DESC);
  CREATE TABLE IF NOT EXISTS agent_steps (
    agent_run_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    step_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    step_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (agent_run_id, step_id)
  );
  CREATE INDEX IF NOT EXISTS idx_agent_steps_run ON agent_steps(agent_run_id, seq);
  -- 1093 I-01（D-07=A）：会话事件日志。键序即日志序，投影不落库（每次从本表折叠）。
  -- kind 按字符串收：本批写 plan/* 与 goal/set、todo/write，后续批次（agent/select、tool/*）
  -- 共用同一张表，读路径遇未知 kind 忽略即可（枚举只增不改义）。
  CREATE TABLE IF NOT EXISTS session_events (
    session_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    kind TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (session_id, seq)
  );
`

// 1093 I-09（D-10 / D-16 定「整库重建，旧内容直接丢弃」）：`ASSETS_SQL` 与 `MIGRATIONS` 逐级链整体作废——
// 新结构一律并入 `BASELINE_SQL`，旧存档不再跑任何一级迁移（见 `open()` 的重建分支）。
// 被删的五级是 `baseline-columns` / `assets-index` / `cloud-sync` / `workspace-metadata-sync` / `agent-tables`，
// 它们的**终态形状**已在 baseline 内；其中 `agent_*` 三表此前只存在于迁移里，而全新安装路径只跑
// `BASELINE_SQL`（`openConnection()` 的 fresh 分支），即「新装即无 agent 表」是既存缺陷——并入 baseline 顺带修掉。


/** 把会话文档里用户的参考图引用收集成 名字 → 出现次数 */
type RawReferenceRecord = { thumbRef?: unknown; thumbDataUrl?: unknown }

function rawReferenceRecords(value: unknown): RawReferenceRecord[] {
  if (!value || typeof value !== 'object') return []
  const record = value as { reference?: unknown; references?: unknown }
  if (Array.isArray(record.references) && record.references.length > 0) {
    return record.references.filter(
      (item): item is RawReferenceRecord => Boolean(item && typeof item === 'object'),
    )
  }
  return record.reference && typeof record.reference === 'object'
    ? [record.reference as RawReferenceRecord]
    : []
}

function collectReferenceCounts(raw: string | null | undefined): Map<string, number> {
  const counts = new Map<string, number>()
  if (!raw) return counts
  let messages: unknown
  try {
    messages = JSON.parse(raw)
  } catch {
    return counts
  }
  if (!Array.isArray(messages)) return counts
  for (const message of messages) {
    if (!message || typeof message !== 'object') continue
    const record = message as { kind?: unknown; reference?: unknown; references?: unknown }
    if (record.kind !== 'user') continue
    for (const reference of rawReferenceRecords(record)) {
      const ref = reference.thumbRef
      if (typeof ref !== 'string' || !isThumbnailName(ref)) continue
      counts.set(ref, (counts.get(ref) ?? 0) + 1)
    }
  }
  return counts
}

function paletteIndex(seed: string) {
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0
  }
  return hash % WORKSPACE_ICONS.length
}

function toRecord(row: WorkspaceRow): WorkspaceRecord {
  const state = row.sync_state === 'pending' || row.sync_state === 'synced' ? row.sync_state : 'local'
  return {
    id: row.id,
    remoteId: row.remote_id,
    name: row.name,
    path: row.path,
    icon: row.icon,
    color: row.color,
    pinned: row.pinned === 1,
    archived: row.archived === 1,
    isDefault: row.is_default === 1 || row.remote_id === WORKSPACE_DEFAULT_ID,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
    revision: row.revision ?? 0,
    sync: {
      state,
      lastSyncedAt: row.last_synced_at ?? null,
      remoteRevision: row.sync_remote_revision ?? null,
    },
    lastOpenedAt: row.last_opened_at,
  }
}

function toWorkspaceDoc(row: WorkspaceRow, userId: string): WorkspaceDoc {
  const record = toRecord(row)
  return {
    schemaVersion: 1,
    id: record.remoteId,
    userId,
    name: record.name,
    icon: record.icon,
    color: record.color,
    pinned: record.pinned,
    archived: record.archived,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    revision: record.revision,
    sync: record.sync,
  }
}

const WORKSPACE_ID_RE = /^[A-Za-z0-9_-]+$/

function validateWorkspaceDoc(doc: WorkspaceDoc): { name: string; icon: string; color: string } {
  if (typeof doc.id !== 'string' || doc.id.length === 0 || doc.id.length > WORKSPACE_ID_MAX_CHARS || !WORKSPACE_ID_RE.test(doc.id)) {
    throw new Error(tNative('workspace.iconInvalid'))
  }
  const name = typeof doc.name === 'string' ? doc.name.trim() : ''
  if (!name) throw new Error(tNative('workspace.nameEmpty'))
  if (name.length > WORKSPACE_NAME_MAX_CHARS) throw new Error(tNative('workspace.nameLong'))
  const icon = typeof doc.icon === 'string' && (WORKSPACE_ICONS as readonly string[]).includes(doc.icon) ? doc.icon : 'i-folder'
  const color =
    typeof doc.color === 'string' && (WORKSPACE_COLORS as readonly string[]).includes(doc.color) ? doc.color : '#38bdf8'
  return { name, icon, color }
}

function parseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function toDoc(row: SessionRow, userId: string): WorkspaceSessionDoc {
  const state = row.sync_state === 'pending' || row.sync_state === 'synced' ? row.sync_state : 'local'
  return {
    schemaVersion: 1,
    id: row.id,
    userId,
    workspaceId: row.workspace_id,
    skill: row.skill as WorkspaceSessionDoc['skill'],
    title: row.title,
    cover: parseJson(row.cover_json, null),
    imageCount: row.image_count,
    messages: parseJson(row.messages_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    revision: row.revision,
    deletedAt: row.deleted_at ?? null,
    sync: {
      state,
      lastSyncedAt: row.last_synced_at ?? null,
      remoteRevision: row.sync_remote_revision ?? null,
    },
  }
}

export class WorkspaceDb {
  private db: DatabaseSync
  private readonly userDataDir: string
  private readonly legacyDbPath: string
  private readonly snapshot: EncryptedWorkspaceSnapshot
  private readonly assets: WorkspaceAssets
  private readonly rebuildGate: WorkspaceRebuildGate | undefined
  private workspaceColumns = new Set<string>()
  private sessionColumns = new Set<string>()
  private skillColumns = new Set<string>()
  private notice: WorkspaceStartupNotice | null = null
  /** 内存库已改动、尚未写出快照的部分（`flushWrites()` 后即清零） */
  private dirty = false
  private flushScheduled = false
  /**
   * 容器里现存内容对应的明文镜像（同字节即不必重写，见 `flushWrites()`）。
   *
   * 只在内存里留一份比对用的字节，不另落盘；安全存储不可用时恒为 `null`（那时根本没有容器可比）。
   */
  private sealedImage: Uint8Array | null = null
  /**
   * 第四批应修#5：本轮 `flushWrites()` 的失败次数（缺省 0）。
   *
   * 只累计、不改变既有语义：脏标记仍保留，下一次写入与 `close()` 照样重试；本字段的作用是让
   * 「内存库已领先磁盘」这件事经 `app:startup-notice` 可见，而不是继续只进 `console.error`。
   */
  private flushFailures = 0
  /** 第四批应修#5：`consumeStartupNotice()` 取走的告知留档，运行期合并落盘失败次数时用得到。 */
  private deliveredNotice: WorkspaceStartupNotice | null = null

  constructor(userDataDir: string, keyProtector: WorkspaceKeyProtector, rebuildGate?: WorkspaceRebuildGate) {
    mkdirSync(userDataDir, { recursive: true })
    this.userDataDir = userDataDir
    this.legacyDbPath = join(userDataDir, 'workspace.db')
    this.snapshot = new EncryptedWorkspaceSnapshot(userDataDir, keyProtector)
    this.rebuildGate = rebuildGate
    this.assets = new WorkspaceAssets(join(userDataDir, 'thumbnails'), this.snapshot)
    this.assets.migrateAtRest()
    // 应修#5：先把上一轮没删掉的探针目录收掉（里面是明文存档副本），再走本轮的历史件回收。
    this.reclaimProbeDirs()
    this.recoverInterruptedImport()
    this.db = this.openConnection()
    this.open()
    this.persist()
  }

  /**
   * 清理临时文件，并把旧版明文备份升级为加密容器。
   *
   * 回收集**刻意不含** `quarantine-`（1093 I-09 / D-17=A 前置 P-α）：这里的动作是「封装后 `rmSync` 原件」，
   * 一旦把隔离件纳进来，重建留下的唯一副本会在下次启动被吞掉，「留一份副本」就成了空话。
   * 侧件名（`…-wal` / `…-shm`）在本轮**并进主件的同一批**处理（必修#2 的同搬口径），不再单独进循环封装。
   *
   * 第四批必修#1：改造前这里是全仓唯一一条**既不过闸门、也不回读验真**的「搬走 + 删原件」出口——
   * 先 `serialize()`，非 SQLite 形状在 `catch {}` 里静默退化成「把原始字节当镜像封进去」，随后
   * `saveTo` + `rmSync` 连删三件：封的是垃圾、删的是原件，`-wal` 上的数据尾从未进过任何容器。
   * 现在两端都补齐：
   * - 封入前先验形状（复用必修#2 的副本探针，只在副本上开只读连接）：判不过 = 那不是「一份可抢救的备份」，
   *   按规**不封不删**，件名并进启动告知的残留面（可见，不再静默长留磁盘）；
   * - 封入的是一批**逐字节原件**（主件 + 实际存在的侧件，产物名 = `${件名}.enc` + 同后缀），
   *   每件写完立刻 `verifyQuarantine()` 回读 + GCM 认证比对原字节；任一件验不过即整批保留原件并计入残留。
   */
  private recoverInterruptedImport() {
    const untouched: string[] = []
    for (const name of readdirSync(this.userDataDir)) {
      if (name.startsWith('workspace.db.') && name.endsWith('.tmp')) {
        rmSync(join(this.userDataDir, name), { force: true })
      }
      if (
        !this.snapshot.persistent ||
        !/^workspace\.db\.(?:bak-|corrupt-|pre-import-)/.test(name) ||
        name.endsWith('.enc') ||
        name.endsWith('-wal') ||
        name.endsWith('-shm')
      ) {
        continue
      }
      const source = join(this.userDataDir, name)
      // 导入前备份由 `importFrom()` 经 `snapshot.saveTo()` 写成**加密容器**（件名不带 `.enc`），
      // 不是旧版明文库：按密文魔数原地跳过，否则每一轮导入后都会被误报成「无法识别的残留」。
      if (this.snapshot.isSealedBlob(readFileSync(source))) continue
      const shape = this.inspectLegacyArchive(source)
      // `empty` / `unrecognized` / `truncated` / `wal` 与 `quick_check` 不过的库都落在这里：一律原地不动。
      if (shape.kind !== 'database' || !shape.complete) {
        untouched.push(name)
        continue
      }
      const artifact = `${name}.enc`
      try {
        this.sealVerified(artifact, shape.file)
        for (const sidecar of shape.sidecars) this.sealVerified(`${artifact}${sidecar.suffix}`, sidecar.bytes)
      } catch {
        untouched.push(name)
        continue
      }
      // 封完验完才清原件；清不掉的件名继续报为残留（容器里已有可解副本，数据没丢）。
      untouched.push(...this.removeSidecarFiles(source))
    }
    rmSync(join(this.userDataDir, 'workspace.db.importing'), { force: true })
    if (untouched.length) this.mergeResidue(untouched)
  }

  private createMemoryDatabase(bytes?: Uint8Array): DatabaseSync {
    const db = new DatabaseSync(':memory:')
    if (bytes && bytes.byteLength > 0) db.deserialize(bytes)
    return db
  }

  /**
   * 清明文旧库三边件（1093 第二批必修#3 / DEF-19）。
   *
   * 返回**没清掉的件名**（Windows 上句柄未释放会 EBUSY/EPERM）：调用方据此决定是
   * 「降级为可见残留告知」还是「报错退出」——`rmSync({force:true})` 只吞 ENOENT，
   * 占用类错误过去会一路抛进损坏分支，等于把「移不走」误报成「存档坏了」。
   */
  private removeLegacyDatabaseFiles(): string[] {
    return this.removeSidecarFiles(this.legacyDbPath)
  }

  /**
   * 逐件释放：`-wal` / `-shm` 与主文件一起清，任一文件失败不中断其余清理。
   *
   * 第五批应修#4（三件同退闭合）：**主件没删掉时侧件一件不动**。旧实现对三边件无条件 `rmSync`，
   * 于是 Windows 占用现场会留下「主件还在、侧件已被删」的拆散形状——那正是 DEF-23 里最危险的
   * 一种（WAL 数据尾没了、主件头仍写着 WAL），下次启动只会得到「不可单独打开」的重建告知。
   * 主件删不成时改为**如实列出成套件名**（`workspace.db` + 实际存在的 `-wal`/`-shm`）交回残留面。
   */
  private removeSidecarFiles(base = this.legacyDbPath): string[] {
    const residue: string[] = []
    try {
      rmSync(base, { force: true })
    } catch {
      if (existsSync(base)) residue.push(basename(base))
    }
    if (residue.length) return this.retainedSet(base)
    for (const suffix of ['-wal', '-shm']) {
      const path = `${base}${suffix}`
      try {
        rmSync(path, { force: true })
      } catch {
        if (existsSync(path)) residue.push(basename(path))
      }
    }
    return residue
  }

  /**
   * 应修#4：只**列**不删的成套件名（主件在前，再是实际存在的侧件）。
   *
   * 「主件搬不走/删不掉」时残留面必须一次报全：侧件单独留下没有意义（它只能与主件配对解读），
   * 少报一件就等于让用户按一件去恢复、拿到一份解不开的半套件。
   */
  private retainedSet(base = this.legacyDbPath): string[] {
    const names = [basename(base)]
    for (const suffix of ['-wal', '-shm']) {
      if (existsSync(`${base}${suffix}`)) names.push(basename(`${base}${suffix}`))
    }
    return names
  }

  /**
   * 第四批必修#1：封一件 + 回读验真，成对出现，不给「封了再说」留缝隙。
   *
   * `artifact` 是相对工作目录的产物名（一律 `.enc` 结尾，侧件再加 `-wal` / `-shm` 后缀）。
   * 验不过抛 `WorkspaceQuarantineUnverifiedError`：此时**原件必定还在原位**（本函数不删任何东西）。
   */
  private sealVerified(artifact: string, bytes: Uint8Array): void {
    this.snapshot.saveTo(join(this.userDataDir, artifact), bytes)
    this.verifyQuarantine(artifact, { sealed: true, bytes })
  }

  /**
   * 残留面合并（第四批必修#1 / 应修#5 的共用出口）。
   *
   * 已定形的告知只补 `residue`，不改 `kind` / `backup` / `from`——AC-61 要求告知里的件名与实际产物同源，
   * 后置的清理失败无权改写前一条结论；没有前置告知时（首启 + 历史件）才自己起一条 `rebuilt` 记录。
   * 应修#5 之后 `residue` 里可能出现**系统临时目录下的探针目录名**（`sf-archive-probe-XXXXXX`）：
   * 一律只报件名不报绝对路径——`docs/CONTRACTS.md` 的 `app:startup-notice` 条目明写「通道不回传绝对路径」，
   * 前缀本身就是可定位线索（`%TEMP%` 里这个前缀只有本类在用）。`kind` 在这种「只有残留」的场景仍是
   * `rebuilt`（既有三态不扩），所以标题必须按 `residue` / `flushFailed` 选，不能按 `kind` 选——
   * `showStartupNotice()` 已按此实现。
   */
  private mergeResidue(files: string[]): void {
    if (!files.length) return
    const base: WorkspaceStartupNotice = this.notice ?? { kind: 'rebuilt' }
    this.notice = { ...base, residue: [...(base.residue ?? []), ...files] }
  }

  /**
   * 同步落盘：返回即磁盘可见（既有 22 处写点的语义，一字不变）。
   *
   * 评审应修#6 反对的是「**每条事件**整库 serialize + 重写」，不是「写点同步」。
   * 会话事件走 `markDirty()` 的节流合并，其余（会话文档、技能、资产计数……）本就低频，
   * 保持同步语义可以避免导出/还原、启动首写这些路径出现「读盘方看到旧快照」的新时序。
   */
  private persist(): void {
    this.dirty = true
    this.flushWrites()
  }

  /**
   * 事件路径的节流落盘（评审应修#6）：置脏 + 微任务合并。
   *
   * 同一个 tick 内的连续写（一条 run 连着吐事件、`appendSessionEvents` 一批）只在微任务里
   * serialize/写盘一次；`await` 之后的下一批再合并一次。为什么不放宽到定时器：微任务不跨 I/O，
   * 未落盘窗口止于本 tick 的同步段；退出路径由 `close()` → `flushWrites()` 同步补净（不丢事件，
   * 用例见 `host/tests/main/session-events-db.test.ts`）；tick 内被硬杀只丢该批，`seq` 仍无空洞。
   */
  private markDirty(): void {
    this.dirty = true
    if (this.flushScheduled) return
    this.flushScheduled = true
    queueMicrotask(() => {
      this.flushScheduled = false
      try {
        this.flushWrites()
      } catch (error) {
        // 微任务里抛错 = uncaught exception 直接带走主进程。脏标记在失败时保持不变，
        // 所以下一次写入或 `close()` 会重试；内存库始终是权威，事件不会因为一次写盘失败而丢。
        // 应修#5：除保留脏标记外，失败次数由 `flushWrites()` 计入启动告知面（`startupNoticeState()`），
        // 这里只负责不再把异常抛出构造/写入栈——「静默」才是本项要治的对象，不是重试。
        console.error('[workspace] 快照落盘失败，已保留待写入状态并将重试', error instanceof Error ? error.message : String(error))
      }
    })
  }

  /** 把内存库当前状态写出（无脏数据即空操作）；失败原样抛出且保留脏标记，调用方可重试。 */
  flushWrites(): void {
    if (!this.dirty) return
    const image = this.db.serialize()
    // 同字节即不重写（1093 第二批收口判据①「同字节再启动幂等」）：启动路径建完库总会 `persist()`，
    // 若镜像与容器里那份逐字节相同，重写只是换一枚 IV、推进一次 mtime——存档没有变化却要留下
    // 「本轮动过盘」的痕迹，既让幂等判据无从取证，也把唯一存档白白暴露在退出期的占用失败下。
    // 应修#4 补的半边：跳过的前提是**容器还在且长度对得上**，只看内存基准会让外部删档后的每个写点静默空转。
    if (this.sealedImage && Buffer.from(image).equals(Buffer.from(this.sealedImage)) && this.containerIntact(image)) {
      this.dirty = false
      return
    }
    try {
      this.snapshot.save(image)
    } catch (error) {
      this.flushFailures += 1
      throw error
    }
    this.sealedImage = this.snapshot.persistent ? image : null
    this.dirty = false
  }

  /** 第四批应修#4：容器存在性与长度粗判（见 `flushWrites()` 的跳过条件）；非持久化时无容器可查，恒真。 */
  private containerIntact(image: Uint8Array): boolean {
    if (!this.snapshot.persistent) return true
    return this.probeSize(this.snapshot.dataFile) === sealedByteLength(image.byteLength)
  }

  consumeStartupNotice(): WorkspaceStartupNotice | null {
    const notice = this.notice
    this.notice = null
    this.deliveredNotice = notice
    return notice
  }

  /**
   * 第四批应修#5：`app:startup-notice` 的实际取数口 = 本轮告知 + 落盘失败次数。
   *
   * 写盘失败过去只 `console.error`：内存库仍是权威（脏标记保留、下次写入与 `close()` 重试），但磁盘容器
   * 已经落后于界面所示，这正是授权-6「允许丢弃、不允许静默」下限要覆盖的一面。计数并入既有告知面，
   * 不新开审计通道、也不为它重排 `index.ts` 的装配顺序；计数为 0 时原样返回，不新增第三种呈现。
   *
   * 第五批应修#8（DEF-26）——**已知边界与归属，写在这里而不是留在评审记录里**：
   * 1. 本字段只在**本轮进程内**存活。退出瞬间（`index.ts` 的 `before-quit` → `db.close()`）失败的那一次，
   *    渲染端已经没有时机再取 `app:startup-notice`，所以「本轮补报」做不到——这不是漏报，是时机不存在。
   * 2. 也**不做跨轮台账**（不再落一个「上次写盘失败」标记件）：落标记本身要走同一条正在失败的路径，
   *    写不成即是假承诺；且下一次启动会以「容器长度/内容与内存库不一致」由 `flushWrites()` 自动补写，
   *    失败窗口止于下次启动，把它登记成永久状态反而会让告知在已经修好之后继续谎报。
   * 3. 归属：脏标记保留 + 下次写入/`close()` 重试 = 落盘责任仍在本类；呈现责任在消费批
   *    `I-03`（首屏告知条）/ `I-05`（设置页存档状态行），宿主面只保证「本轮取得到」。
   */
  startupNoticeState(): WorkspaceStartupNotice | null {
    if (!this.flushFailures) return this.deliveredNotice
    if (this.deliveredNotice) return { ...this.deliveredNotice, flushFailed: this.flushFailures }
    return { kind: 'flush', flushFailed: this.flushFailures }
  }

  /**
   * 启动期取库（1093 第二批必修#1/#2/#4/#5）。
   *
   * 三条来源各有明确判据，且**只有** `rebuildArchive()` 会动盘：
   * - 加密容器解得开 → 内存库（既有路径）；
   * - 容器解不开 → `unsealable` 分支：默认保留原件退出，用户显式选「继续重建」才动件；
   * - 无容器、只有明文旧库 → 在临时副本上判形状（`inspectArchiveCopy()`）后走 `shape`/`corrupt` 分支；
   * - 什么都没有 → 新建 baseline（首启，无告知）。
   * catch 只接「真的读不动」的错误：版本拒绝、闸门中止、占用不可释都原样抛出（fail-visible），
   * 其余非损坏类错误同样原样抛出——静默换库就是「未经确认搬走唯一存档」。
   */
  private openConnection(): DatabaseSync {
    let unsealable: 'header' | 'auth' | undefined
    try {
      const stored = this.snapshot.load()
      if (stored) {
        this.sealedImage = stored
        return this.createMemoryDatabase(stored)
      }
      if (existsSync(this.legacyDbPath)) return this.adoptLegacyArchive()
      return this.buildBaseline()
    } catch (error) {
      // 超前版本必须原样抛出：把它当「损坏」隔离 = 静默重建，违背 Z-27 的显式拒绝口径。
      if (error instanceof WorkspaceVersionError) throw error
      // 授权-13 / 评审应修#7：重建中止（取消或副本验真不过）同样原样抛出——
      // 落进下面的「损坏」分支 = 继续建新库，正是这两类错误要避免的静默换库。
      if (error instanceof WorkspaceRebuildHaltError) throw error
      // 必修#3：原件搬不走也复制不出副本 = 唯一存档，宁可报错退出也不盖库。
      if (error instanceof WorkspaceArchiveLockedError) throw error
      if (error instanceof WorkspaceUnsealableError) unsealable = error.reason
      else if (!isCorruption(error)) throw error
    }
    // 走到这里只有两种可能：容器解不开（`unsealable`）或存档确实读不动（`corrupt`）。
    // 两者都经同一个闸门出口，闸门之前除密钥件外不动存档。
    return this.rebuildArchive({
      reason: unsealable ? 'unsealable' : 'corrupt',
      unsealable,
    })
  }

  /**
   * 1093 第二批必修#4/#5 + 第四批必修#2：明文旧存档的吸回——判定只在副本上做，动盘只在闸门之后。
   *
   * 改造前这里是 `new DatabaseSync(this.legacyDbPath)`（可写连接）先吸回再判版本：
   * 未确认就取得写句柄，Windows 上后续改名/删除 EBUSY（DEF-19），且打开连接本身会回写 `-shm`（DEF-21）。
   * 现在按副本形状分派：
   * - `database` 且 `quick_check` 过：版本超前 → 显式拒绝；落后或缺表 → `shape` 重建；合格 → 封进容器。
   *   WAL 现场能走到这一支全靠 `standaloneImage()`——不去掉镜像的 WAL 头，吸回后的容器自己都打不开。
   * - `truncated` 且 `wal`（DEF-23 那一支）→ **`shape` 重建**，不是 `corrupt`：WAL 态主件本来就不自足，
   *   把它说成「已损坏」既误导抢救方向，也掩盖了「上次没干净退出」的真实成因；
   * - `truncated`（非 WAL）/ `unrecognized` → `corrupt` 重建，但**照样带逐字节原件**去封密文底，
   *   不再退化成明文 `.legacy`；`empty` 无原件可留，走 `notice.emptyOriginal`（应修#7：不再谎称「安全存储不可用」）。
   * 三条重建分支都把 `sidecars` 一起交下去（三件同搬），否则 `-wal` 上的数据尾会成为孤儿。
   * - `uncertain`（第五批应修#3 / DEF-25）→ **不进任何分支**：抛 `WorkspaceArchiveUncertainError` 报错退出。
   *   副本探针能开连接却读不出版本也读不出一张活表时，「原件是好的、拷贝没拷全」与「原件本就是空壳」
   *   两种可能无法区分，而 `shape` 重建恰好站在赌注最坏的那一侧。
   */
  private adoptLegacyArchive(): DatabaseSync {
    const shape = this.inspectLegacyArchive(this.legacyDbPath)
    if (shape.kind === 'uncertain') {
      throw new WorkspaceArchiveUncertainError(tNative('workspace.archiveUncertain'))
    }
    if (shape.kind === 'database' && shape.complete) {
      if (shape.version > SCHEMA_VERSION) {
        // 超前版本：既不吸回也不删（Z-27 的显式拒绝在 `open()` 与 `inspectLegacyArchive()` 各有一处）。
        throw new WorkspaceVersionError(tNative('workspace.versionAhead'))
      }
      if (shape.version < SCHEMA_VERSION || !this.hasLiveTables(shape.image)) {
        return this.rebuildArchive({
          reason: 'shape',
          from: shape.version,
          file: shape.file,
          sidecars: shape.sidecars,
        })
      }
      // 同版本且表集齐 → 真正的「吸回」：镜像已含 WAL 尾，封进容器后主件与侧件一起清。
      this.snapshot.save(shape.image)
      this.sealedImage = this.snapshot.persistent ? shape.image : null
      // 安全存储不可用时 `save()` 是空操作（内存库是唯一副本），此时删原件 = 丢数据，一律不清。
      const residue = this.snapshot.persistent ? this.removeLegacyDatabaseFiles() : []
      if (residue.length) this.mergeResidue(residue)
      return this.createMemoryDatabase(shape.image)
    }
    const from = shape.kind === 'truncated' || shape.kind === 'database' ? shape.version : UNKNOWN_VERSION
    const file = shape.kind === 'empty' || shape.kind === 'absent' ? undefined : shape.file
    const sidecars = shape.kind === 'empty' || shape.kind === 'absent' ? [] : shape.sidecars
    if (shape.kind === 'truncated' && shape.wal) {
      return this.rebuildArchive({ reason: 'shape', from, file, sidecars })
    }
    return this.rebuildArchive({ reason: 'corrupt', from, file, sidecars })
  }

  /** 表集形状判据（只读镜像上跑，不碰磁盘）：缺任一活表即视为旧形状，不走半迁移态。 */
  private hasLiveTables(bytes: Uint8Array): boolean {
    let probe: DatabaseSync
    try {
      probe = this.createMemoryDatabase(bytes)
    } catch {
      return false
    }
    try {
      return LIVE_TABLES.every((table) => this.hasTable(table, probe))
    } catch {
      return false
    } finally {
      try {
        probe.close()
      } catch {}
    }
  }

  /**
   * 1093 第二批必修#1：唯一的「移件/盖库」出口。
   *
   * 三步顺序即判据（承 I-09 的「定名 → 告知 → 动盘」）：
   * 1. `planQuarantine()` 只算件名与取样，一个字节都不写；
   * 2. `confirmRebuild()` 拿到**最终产物名**去弹告知，用户拒绝即抛 `WorkspaceRebuildDeclinedError`，
   *    此刻除构造期 `loadOrCreateKey()` 可能新建的 `workspace.key.bin` 外没有任何写盘；
   * 3. 闸门放行后才 `quarantineStore()` 动件、才建 baseline、才 `snapshot.save()`。
   *
   * 四类判据（`version`/`shape`/`corrupt`/`unsealable`）都从这里出去，所以不存在
   * 「闸门之前 `quarantineCorrupt()` 已把原件搬走」的路径——`quarantineStore()` 只有本函数一个调用点。
   */
  private rebuildArchive(input: {
    reason: WorkspaceRebuildReason
    from?: number
    /** 明文旧存档的**原件字节**（必修#4）：留底封的是它，不是重新序列化的镜像 */
    file?: Uint8Array
    /** 必修#2（DEF-23）：与主件同进退的 `-wal` / `-shm` 原件；隔离时按同后缀映射一起搬 */
    sidecars?: ArchiveSidecar[]
    unsealable?: 'header' | 'auth'
  }): DatabaseSync {
    const sidecars = input.sidecars ?? []
    const plan = this.snapshot.persistent ? this.planQuarantine(input.file, sidecars) : null
    this.confirmRebuild({
      reason: input.reason,
      from: input.from ?? UNKNOWN_VERSION,
      backup: plan?.name,
      // 应修#7：留不出副本的三种成因分开报，告知文案不能再一律写「本机安全存储不可用」。
      backupAbsent: !plan
        ? 'storage'
        : plan.mode === 'empty'
          ? 'empty'
          : plan.mode === 'unmovable'
            ? 'unmovable'
            : undefined,
      keyFile: this.snapshot.keyFileCreated,
      sidecars: plan && plan.mode !== 'container' && sidecars.length ? sidecars.length : undefined,
    })
    const stored = plan ? this.quarantineStore(plan) : { backup: undefined, residue: [], sidecars: 0 }
    const fresh = this.buildBaseline()
    const image = fresh.serialize()
    this.snapshot.save(image)
    this.sealedImage = this.snapshot.persistent ? image : null
    // 残留面按并集写：`recoverInterruptedImport()` 早于本闸门发生，它那批「按规不封不删」的历史件
    // 不能被重建告知整块盖掉——两套件名都要可见（必修#1），其余字段以本次重建结论为准。
    const residue = [...new Set([...(this.notice?.residue ?? []), ...stored.residue])]
    this.notice = {
      kind: input.reason === 'corrupt' || input.reason === 'unsealable' ? 'corrupted' : 'rebuilt',
      backup: stored.backup,
      from: input.from,
      residue: residue.length ? residue : undefined,
      unsealable: input.unsealable,
      sidecars: stored.sidecars || undefined,
    }
    return fresh
  }

  /** 新建一份当前版本 baseline（新建库与重建后共用；落盘交给调用方的 `snapshot` 语义）。 */
  private buildBaseline(): DatabaseSync {
    const fresh = this.createMemoryDatabase()
    fresh.exec(BASELINE_SQL)
    this.writeVersion(fresh, SCHEMA_VERSION)
    return fresh
  }

  /** 重建前告知（授权-13）：没有注入闸门即视为「无人可问、按既有语义继续重建」。 */
  private confirmRebuild(info: WorkspaceRebuildGateInfo): void {
    this.rebuildGate?.(info)
  }

  /**
   * 1093 第二批必修#5（DEF-21）+ 第四批必修#2：**明文旧存档**的形状判定，原件全程零触碰。
   *
   * 与导入用的 `inspectArchive()` 刻意分名：后者读的是用户手选的候选件，判不过即拒绝导入；
   * 本函数读的是工作目录里现存的 `workspace.db`，判不过要走「定名 → 告知 → 动盘」的闸门，
   * 所以它只返回形状（`ArchiveShape`）而不抛错，也不许取得可写句柄。
   * 第五批必修#1 之后两者**共用同一条只读路径**（`inspectArchiveCopy()` 的临时副本探针）：
   * 分名分的是「判不过怎么处理」，不再是「在谁的文件上开连接」——原件一侧全仓零句柄。
   *
   * 上一批在这里留了一枚没收回的例外（2026-12-07 真机复算，见 `host/tests/main/startup-notice.test.ts`
   * 的孤儿夹具）：对**真孤儿 WAL**（上一进程被硬杀留下的 `-wal`/`-shm`）取只读连接，SQLite 会**回写
   * `-shm`**（sha256 `b09c279c…` → `596780a8…`、mtime +41 ms），缺侧件时还会在用户目录里**新建**侧件；
   * 同进程持句柄的旧夹具会在最后一个连接关闭时自动 checkpoint，恰好把这个现象掩盖掉。
   * 于是「取消即除 `workspace.key.bin` 外不动你的存档」一度被窄缩成「只保证存档字节」。
   * 现在判定改走 `inspectArchiveCopy()` 的**临时副本探针** ⇒ 例外清单收回，只剩构造期那一枚密钥件。
   */
  private inspectLegacyArchive(path: string): ArchiveShape {
    let raw: Buffer
    try {
      raw = readFileSync(path)
    } catch {
      // 连读都读不动（占用/权限）：形状未知，交给调用方按不可用处理。
      return { kind: 'unrecognized', sidecars: [] }
    }
    if (raw.byteLength === 0) return { kind: 'empty' }
    const sidecars = this.readSidecars(path)
    const header = readSqliteHeader(raw)
    if (!header || header.pageSize === 0) return { kind: 'unrecognized', file: raw, sidecars }
    // 页链截断的只读判据：文件自报页数 × 页大小 > 实际字节数，或长度不是页大小整数倍。
    // 这里刻意不看 `declaredPages` 是否可信（change-counter 面）——命中后还要过一遍
    // SQLite 自己的 `quick_check`，两条判据任一条不过即归损坏，不需要猜异常文案。
    // WAL 态主件的长度本来就与自报页数不符（数据尾在 `-wal` 上），不能据此判「截断」，直接交给副本探针。
    if (!header.walMode) {
      if (raw.byteLength % header.pageSize !== 0) {
        return { kind: 'truncated', version: header.version, file: raw, sidecars, wal: false }
      }
      if (header.declaredPages > 0 && header.declaredPages * header.pageSize > raw.byteLength) {
        return { kind: 'truncated', version: header.version, file: raw, sidecars, wal: false }
      }
    }
    return this.inspectArchiveCopy(path, header, raw, sidecars)
  }

  /** 必修#2：读实际存在的侧件原件；读不动的件按缺席处理（闸门侧只剩主件可留底，侧件走残留口径）。 */
  private readSidecars(base: string): ArchiveSidecar[] {
    const found: ArchiveSidecar[] = []
    for (const suffix of ['-wal', '-shm'] as const) {
      try {
        found.push({ suffix, bytes: Buffer.from(readFileSync(`${base}${suffix}`)) })
      } catch {}
    }
    return found
  }

  /**
   * 第四批必修#2（DEF-21 + DEF-23）+ 第五批应修#3/#5：只在**临时副本**上开只读连接 + 内存 `quick_check`
   * 的形状探针。原件全程零触碰（既不取句柄也不改一个字节），DEF-21 那枚 `-shm` 例外就此划销。
   *
   * 三件里只**拷两件**（应修#3）：`-shm` 是 WAL 的索引缓存、不是数据，把它带进副本会让探针照着一份
   * 过期的页索引走，本机取证给出的是 `user_version = 0` 且一张活表都没有的**空库**——方向恰好是
   * 「原件能开、副本判空」，而「空库」在上表里等价于旧形状 ⇒ 触发重建 = 盖掉唯一存档。
   * 不带 `-shm` 时 SQLite 会从 `-wal` 自行重建索引（评审实测：count=3、镜像含全行）。
   * 留底不受影响：`sidecars` 仍是**原件字节**（主件 + `-wal` + `-shm`，三件同搬口径不变）。
   *
   * 副本仍打不开时不再一律判「损坏」：
   * - 文件头 off 18 = 2（WAL 态）⇒ 返回 `truncated` 且 `wal: true`，由 `adoptLegacyArchive()` 归
   *   「不可单独打开 / 旧形状」——DEF-23 的现场正是「同一份内容只差头两字节」就翻转结论，谎报损坏既误导
   *   抢救方向，又让回退副本从密文 `.enc` 退化成明文 `.legacy`；
   * - 否则维持 `truncated` = 损坏（DEF-20② 的 T1）。
   * 副本**能开却读不出任何可信结构**（应修#3 的第二重保险）⇒ `uncertain`：不确定不是旧形状，不进重建。
   */
  private inspectArchiveCopy(
    path: string,
    header: SqliteHeader,
    file: Uint8Array,
    sidecars: ArchiveSidecar[],
  ): ArchiveShape {
    const unopenable: ArchiveShape = {
      kind: 'truncated',
      version: header.version,
      file,
      sidecars,
      wal: header.walMode,
    }
    let dir: string
    try {
      dir = mkdtempSync(join(tmpdir(), ARCHIVE_PROBE_PREFIX))
    } catch {
      // 连临时目录都建不出来（磁盘满 / 权限）：不做任何降级，按读不出形状处理。
      return unopenable
    }
    const mirror = join(dir, basename(path))
    try {
      copyFileSync(path, mirror)
      for (const sidecar of sidecars) {
        // 应修#3 第一重保险：`-shm` 是 WAL 的页索引缓存、不是数据，拷进副本会让探针照一份过期索引走，
        // 本机实测读出 `user_version = 0` 且一张活表都没有的空库（危险方向「原件能开、副本判空」）。
        // 不带它时 SQLite 会从 `-wal` 自行重建索引。留底不受影响：`sidecars` 仍是**原件三件**的字节。
        if (sidecar.suffix === '-shm') continue
        copyFileSync(`${path}${sidecar.suffix}`, `${mirror}${sidecar.suffix}`)
      }
      let probe: DatabaseSync
      try {
        probe = new DatabaseSync(mirror, { readOnly: true })
      } catch {
        return unopenable
      }
      try {
        // 版本以连接为准（WAL 态文件头可能是旧值），文件头只作读不出来时的兜底。
        const row = probe.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined
        const version = Number(row?.user_version ?? header.version)
        const liveTables = LIVE_TABLES.filter((table) => this.hasTable(table, probe)).length
        // `image` = 合并 WAL 后的整库镜像（建库/吸回用它），且已按 `standaloneImage()` 去掉 WAL 头；
        // `file` = 磁盘原件字节（留底用它，逐字节不动）。
        const image = standaloneImage(probe.serialize(), header.walMode)
        if (header.walMode && (version <= 0 || liveTables === 0)) {
          // 应修#3 第二重保险：WAL 态副本「开得掉却什么都没读出来」= 探针自己没还原成功，不是旧形状。
          // 两个条件取「或」是安全的：落后的旧档（v2/v5）既读得出自身版本号（≥ 2），也读得出那一代已有的
          // 活表（`workspaces` 等），任一条不成立就不会落进这里；而「版本读成 0」或「一张活表都没有」这两种
          // 形状都只可能来自拷贝/还原失败本身。真机取证（应修#3 的靶形制）：带 `-shm` 的副本两头皆空。
          return { kind: 'uncertain', version, file, sidecars, wal: true }
        }
        return {
          kind: 'database',
          version,
          image,
          file,
          sidecars,
          wal: header.walMode,
          complete: this.quickCheck(image),
        }
      } catch {
        return unopenable
      } finally {
        // 句柄必须在本函数返回前释放：Windows 上未释放的句柄会让临时目录删不掉（残留），
        // 也让闸门之后对原件的改名/删除更容易撞上占用（DEF-19 真机现场）。
        try {
          probe.close()
        } catch {}
      }
    } finally {
      this.disposeProbeDir(dir)
    }
  }

  /**
   * 应修#5：探针临时目录的**可见**回收。
   *
   * 上一批这里是裸 `rmSync({ force: true })`：`force` 只吞「件不存在」，删不掉时静默返回。
   * 本机取证 `%TEMP%` 现存两枚 `sf-archive-probe-*`，里面正是**明文** SQLite 主件（12288 字节，
   * 头 16 字节 `SQLite format 3`）与侧件——「只在副本上探测」的隐私前提就此不成立。
   * 现在删不掉即计入启动告知的残留面：件名只给**目录名**（`docs/CONTRACTS.md` 的 `app:startup-notice`
   * 条目明写通道不回传绝对路径；`%TEMP%` 里这个前缀只有本类在用，前缀本身即定位线索）。
   */
  private disposeProbeDir(dir: string): void {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {}
    if (existsSync(dir)) this.mergeResidue([basename(dir)])
  }

  /**
   * 应修#5：构造期回收**上一轮**遗留的探针目录（按前缀 + 龄期双判据）。
   *
   * 前缀是本类独占的（`ARCHIVE_PROBE_PREFIX`），龄期下限取 1 小时：一枚探针目录的正常寿命是几毫秒，
   * 而并行实例的活跃探针不可能在 1 小时里一直被持有——两条判据合起来才敢在别人的会话旁边做清理。
   * 清不掉的继续报为残留（与 `disposeProbeDir()` 同一面），绝不静默长留明文副本。
   */
  private reclaimProbeDirs(now = Date.now()): void {
    const stale: string[] = []
    let names: string[]
    try {
      names = readdirSync(tmpdir())
    } catch {
      return
    }
    for (const name of names) {
      if (!name.startsWith(ARCHIVE_PROBE_PREFIX)) continue
      const path = join(tmpdir(), name)
      try {
        if (now - statSync(path).mtimeMs < ARCHIVE_PROBE_STALE_MS) continue
      } catch {
        continue
      }
      try {
        rmSync(path, { recursive: true, force: true })
      } catch {}
      if (existsSync(path)) stale.push(name)
    }
    if (stale.length) this.mergeResidue(stale)
  }

  /** 内存内 `quick_check`（不碰磁盘）：页链是否完整。异常文案不参与判定，只问「是不是 ok」。 */
  private quickCheck(bytes: Uint8Array): boolean {
    if (bytes.byteLength === 0) return false
    let probe: DatabaseSync
    try {
      probe = this.createMemoryDatabase(bytes)
    } catch {
      return false
    }
    try {
      const rows = probe.prepare('PRAGMA quick_check').all() as unknown as Array<Record<string, unknown>>
      return rows.length === 1 && Object.values(rows[0])[0] === 'ok'
    } catch {
      return false
    } finally {
      try {
        probe.close()
      } catch {}
    }
  }

  private open() {
    try {
      const version = this.readVersion()
      if (version > SCHEMA_VERSION) throw new WorkspaceVersionError(tNative('workspace.versionAhead'))
      if (!this.hasTable('workspaces') || version < SCHEMA_VERSION) {
        // 1093 I-09（评审必修#3 补的那条静默路）：旧形状这里曾直接 `exec(BASELINE_SQL)` +
        // `writeVersion(SCHEMA_VERSION)`——不隔离、不告知，再由构造末尾的落盘把原存档整库盖掉。
        // 「没有 `workspaces` 表」与「结构版本落后」是同一件事的两种表现，一律走隔离重建：
        // 结果只有「隔离重建」与「显式拒绝/中止」两种，不存在半迁移态与静默换库（AC-50②/AC-60/R-17）。
        // 不传 `file`：容器路径的逐字节原件就是 `workspace.db.enc` 本身，改名即可，不必解密重封。
        const stale = this.db
        this.db = this.rebuildArchive({
          reason: version < SCHEMA_VERSION ? 'version' : 'shape',
          from: version,
        })
        try {
          stale.close()
        } catch {}
      }
    } catch (error) {
      // fail-visible：版本拒绝与重建中止都原样抛出（构造失败，由 `pickWorkspaceArchive` 决定退退）。
      if (
        error instanceof WorkspaceVersionError ||
        error instanceof WorkspaceRebuildHaltError ||
        error instanceof WorkspaceArchiveLockedError
      ) {
        try {
          this.db.close()
        } catch {}
        throw error
      }
      // 必修#2：`open()` 阶段的报错来自**已解密的内存库**，唯一合理归类是结构不可用；
      // 非损坏类错误原样抛出，不再走「静默盖库」——那正是把没坏的数据当坏的盖掉。
      if (!isCorruption(error)) throw error
      try {
        this.db.close()
      } catch {}
      this.db = this.rebuildArchive({ reason: 'corrupt', from: this.readVersionSafe() })
      this.refreshColumns()
      return
    }
    this.refreshColumns()
  }

  private refreshColumns() {
    this.workspaceColumns = this.columnNames('workspaces')
    this.sessionColumns = this.columnNames('sessions')
    this.skillColumns = this.columnNames('skill_settings')
  }

  private columnNames(table: string, db: DatabaseSync = this.db): Set<string> {
    const rows = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>
    return new Set(rows.map((row) => row.name))
  }

  private readVersion(db: DatabaseSync = this.db): number {
    const row = db.prepare('PRAGMA user_version').get() as { user_version?: number } | undefined
    return Number(row?.user_version ?? 0)
  }

  /**
   * 告知文案里的 `v{from}` 用得上就用、用不上就说未知：损坏库里读版本这件事本身可能抛错，
   * 而闸门必须在读不出版本时照样弹得出来（读不出 = `UNKNOWN_VERSION`，不是 = 不告知）。
   */
  private readVersionSafe(): number {
    try {
      return this.readVersion()
    } catch {
      return UNKNOWN_VERSION
    }
  }

  private writeVersion(db: DatabaseSync, version: number) {
    db.exec(`PRAGMA user_version = ${Math.max(0, Math.trunc(version))}`)
  }

  private hasTable(name: string, db: DatabaseSync = this.db): boolean {
    return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(name))
  }

  private countRows(table: string, db: DatabaseSync = this.db): number {
    const row = db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get() as { count?: number } | undefined
    return Number(row?.count ?? 0)
  }

  /** 隔离件基名（不含后缀）：同一秒内重复触发时追加序号，绝不覆盖既有隔离件（AC-49 的幂等前提）。 */
  private quarantineBase(): string {
    const base = `${QUARANTINE_PREFIX}${timestamp()}`
    let name = base
    let index = 2
    while (
      existsSync(join(this.userDataDir, `${name}.enc`)) ||
      existsSync(join(this.userDataDir, `${name}.legacy`))
    ) {
      name = `${base}-${index}`
      index += 1
    }
    return name
  }

  /**
   * 隔离件**定名**（授权-13 的前半）：只算名字与判据，一个字节都不写。
   *
   * 分支与 `quarantineStore()` 的执行序一一对应，所以「告知里的名字」与「实际产物」同形：
   * - 拿到 `file`（明文旧存档的原件字节）且安全存储可用 → 封成 `workspace.db.quarantine-<时间戳>.enc`，
   *   WAL 态主件的侧件按同后缀映射同批封成 `…enc-wal` / `…enc-shm`（必修#2 的三件同搬）；
   * - 已有加密容器 → 整件改名（不重新封装），残留明文主文件成同名 `.legacy` 侧件；
   * - 只有明文原件且拿不到字节 → 原样改名成 `.legacy`（此时写不出密文，副本只能是明文）；
   * - 原件是 0 字节 → `empty`：0 字节的件没有可抢救内容，不假装留底（必修#7）；
   * - 三者皆无 → `unmovable`，由 `quarantineStore()` 抛「无法移走」。
   * 隔离件一律带 `.enc` / `.legacy` 后缀、前缀又不匹配 `recoverInterruptedImport()` 的回收正则
   * ⇒ 后续启动既不二次封装也不删除（P-α 的「副本真留得住」）。
   */
  private planQuarantine(file?: Uint8Array, sidecars: ArchiveSidecar[] = []): QuarantinePlan {
    const base = this.quarantineBase()
    if (file !== undefined && this.snapshot.persistent) {
      return { mode: 'seal', name: `${base}.enc`, bytes: file, sidecars }
    }
    if (existsSync(this.snapshot.dataFile)) {
      return { mode: 'container', name: `${base}.enc`, size: this.probeSize(this.snapshot.dataFile) }
    }
    if (existsSync(this.legacyDbPath)) {
      const size = this.probeSize(this.legacyDbPath)
      if (size === 0) return { mode: 'empty', name: undefined }
      return { mode: 'plain', name: `${base}.legacy`, size, sidecars }
    }
    return { mode: 'unmovable', name: undefined }
  }

  /** 取样件大小；读不动按 0 处理（0 一律不可信为「一份可留底的原样副本」，见必修#7）。 */
  private probeSize(path: string): number {
    try {
      return statSync(path).size
    } catch {
      return 0
    }
  }

  /**
   * 按 `planQuarantine()` 定好的件名落实副本（评审应修#7：**写完先回读验真，才允许动原件**）。
   *
   * 返回 `{ backup, residue, sidecars }`（必修#3 的 DEF-19 双分支 + 必修#2 的三件同搬）：
   * - `seal`：主件与侧件**逐件**封入 + 回读 → GCM 认证解密 → 与原件字节逐字节比对；两件都验过才清原文件，
   *   清不掉时降级为 `residue`（副本已加密留住，数据没丢，不阻塞启动）；
   * - `container`：改名 → 回读验真；改名失败即 `WorkspaceArchiveLockedError`——容器是唯一存档，
   *   搬不走就不能盖，fail-fast 报错退出；复制同样救不了，因为新容器必须写回同一路径。
   *   验真过了才动历史明文旧件：主件改名成 `${name}.legacy`，其侧件按同后缀映射**跟着一起改名**
   *   （应修#4：旧实现把侧件直接删掉，等于在「主件已留底」的同一轮里丢掉数据尾）；
   *   主件改名不成则侧件一件不碰，成套件名进 `residue`；
   * - `plain`：主件与侧件同批改名 → 逐件回读验大小；验不过先按逆序搬回原名（DEF-24），
   *   改名本身失败才试**同批复制**留证（主件复制不成 = 整批证据不成立，已写的部分清掉），
   *   `backup` 只报实际写出的主件产物名，残留按**成套**件名上报、`sidecars` 如实计数（应修#4）；
   *   两者都失败只 `residue`（原件仍在原位，容器随后另写新件，下次启动容器优先 ⇒ 不再循环失败）；
   * - `empty`：0 字节件清掉即可，无副本可留（`backup` 为空 + `backupAbsent: 'empty'`，文案走 `notice.emptyOriginal`）。
   * 验真不过一律抛 `WorkspaceQuarantineUnverifiedError`：回搬成功 = 原件仍在原位（fail-closed，文案「原存档未改动」成立）；
   * 回搬也失败 = 改报**事前定名**的产物名（必修#3 / DEF-24，不再沿用「未改动」措辞）。
   */
  private quarantineStore(plan: QuarantinePlan): { backup?: string; residue: string[]; sidecars: number } {
    switch (plan.mode) {
      case 'seal': {
        const name = plan.name
        this.sealVerified(name, plan.bytes)
        let sidecars = 0
        for (const sidecar of plan.sidecars) {
          // DEF-23：只封主件就删侧件 = 把 `-wal` 上的数据尾丢进回收站，而告知里只提了一个文件名。
          this.sealVerified(`${name}${sidecar.suffix}`, sidecar.bytes)
          sidecars += 1
        }
        return { backup: name, residue: this.removeLegacyDatabaseFiles(), sidecars }
      }
      case 'container': {
        const name = plan.name
        // 容器路径**不重新封装**：改名即逐字节原件，重新加密反而会让「隔离件 = 原件」不成立。
        try {
          renameSync(this.snapshot.dataFile, join(this.userDataDir, name))
        } catch {
          // 容器就是唯一存档：搬不走就不能盖（新库必须写回同一路径，复制也救不了）。
          throw new WorkspaceArchiveLockedError(tNative('workspace.archiveLocked'))
        }
        try {
          this.verifyQuarantine(name, { sealed: true, size: plan.size })
        } catch (error) {
          throw this.rollBackRenames([{ artifact: name, from: this.snapshot.dataFile }], error)
        }
        // 验真过了才动同目录的明文旧件（历史遗留的 `workspace.db` + `-wal`/`-shm`）。
        // 应修#4：这里过去把侧件**删掉**——可它们若属于一份 WAL 现场，删掉就是丢掉数据尾，
        // 而主件已经改名成 `.legacy` 留底了，侧件没有理由被单独处理。现在按同后缀映射一起改名，
        // 主件搬不成时侧件一件不碰（成套报残留），搬成了才逐件跟着走。
        const residue: string[] = []
        let legacyMoved = false
        if (existsSync(this.legacyDbPath)) {
          try {
            renameSync(this.legacyDbPath, join(this.userDataDir, `${name}.legacy`))
            legacyMoved = true
          } catch {
            residue.push(...this.retainedSet())
          }
        }
        let sidecars = 0
        if (legacyMoved) {
          for (const suffix of ['-wal', '-shm'] as const) {
            const from = `${this.legacyDbPath}${suffix}`
            if (!existsSync(from)) continue
            try {
              renameSync(from, join(this.userDataDir, `${name}.legacy${suffix}`))
              sidecars += 1
            } catch {
              residue.push(basename(from))
            }
          }
        }
        return { backup: name, residue, sidecars }
      }
      case 'plain': {
        const name = plan.name
        const moves = [
          { artifact: name, from: this.legacyDbPath, size: plan.size },
          ...plan.sidecars.map((sidecar) => ({
            artifact: `${name}${sidecar.suffix}`,
            from: `${this.legacyDbPath}${sidecar.suffix}`,
            size: sidecar.bytes.byteLength,
          })),
        ]
        const moved: Array<{ artifact: string; from: string }> = []
        try {
          for (const move of moves) {
            renameSync(move.from, join(this.userDataDir, move.artifact))
            moved.push(move)
            this.verifyQuarantine(move.artifact, { sealed: false, size: move.size })
          }
          return { backup: name, residue: [], sidecars: moves.length - 1 }
        } catch (error) {
          if (!moved.length) {
            // 主件连改名都做不到（DEF-19 的占用现场）：退而求其次**复制**留证——原件一件不动。
            // 应修#4：过去只拷主件、`sidecars: 0`、残留只列 `workspace.db`，于是告知少报了侧件，
            // 用户按件名恢复时拿到的正是一份解不开的半套件。现在主件与侧件同批复制、逐件验真、如实计数。
            const copies = [
              { artifact: name, from: this.legacyDbPath, size: plan.size },
              ...plan.sidecars.map((sidecar) => ({
                artifact: `${name}${sidecar.suffix}`,
                from: `${this.legacyDbPath}${sidecar.suffix}`,
                size: sidecar.bytes.byteLength,
              })),
            ]
            const written: string[] = []
            let mainCopied = false
            let keptSidecars = 0
            for (const [index, copy] of copies.entries()) {
              const destination = join(this.userDataDir, copy.artifact)
              try {
                copyFileSync(copy.from, destination)
                this.verifyQuarantine(copy.artifact, { sealed: false, size: copy.size })
                written.push(copy.artifact)
                if (index === 0) mainCopied = true
                else keptSidecars += 1
              } catch {
                rmSync(destination, { force: true })
              }
            }
            if (!mainCopied) {
              // 主件连复制都做不到 = 整批证据都不成立（侧件单独留下解不开）：清掉已写的部分，
              // 残留面按**成套**件名如实上报，绝不凭空给 `backup` 件名（AC-61）。
              for (const artifact of written) rmSync(join(this.userDataDir, artifact), { force: true })
              return { residue: this.retainedSet(), sidecars: 0 }
            }
            return { backup: name, residue: this.retainedSet(), sidecars: keptSidecars }
          }
          // DEF-24：已改名的部分先逆序搬回，再把结论交回「原件未改动」那一支。
          throw this.rollBackRenames(moved, error)
        }
      }
      case 'empty': {
        const residue = this.removeLegacyDatabaseFiles()
        return { residue, sidecars: 0 }
      }
      default:
        throw new Error(tNative('workspace.corruptedUnmovable'))
    }
  }

  /**
   * 第四批必修#3（DEF-24）：验真不过时把改名**逆序搬回**原位，再决定报哪句文案。
   *
   * 旧实现改名之后直接抛 `workspace.quarantineUnverified`（文案明写「原存档未改动」），可那时原件已经
   * 换成隔离名：报错把用户指向一个不在原位的文件，等于在唯一的抢救线索上撒谎。回搬全成 ⇒ 原样抛出，
   * 「未改动」重新成为事实；回搬也失败 ⇒ 改报 `workspace.quarantineMoved` 并给出**事前定名**的产物名。
   */
  private rollBackRenames(
    moved: Array<{ artifact: string; from: string }>,
    cause: unknown,
  ): Error {
    const stuck: string[] = []
    for (const move of [...moved].reverse()) {
      try {
        renameSync(join(this.userDataDir, move.artifact), move.from)
      } catch {
        stuck.push(move.artifact)
      }
    }
    if (stuck.length) {
      return new WorkspaceQuarantineUnverifiedError(
        tNative('workspace.quarantineMoved', { backup: stuck.join('、') }),
      )
    }
    return cause instanceof WorkspaceQuarantineUnverifiedError
      ? cause
      : new WorkspaceQuarantineUnverifiedError(cause instanceof Error ? cause.message : String(cause))
  }

  /** 隔离副本回读验真；失败即抛，原件此时必定还在原位（fail-closed，AC-61 的「留一份副本」才是真的）。 */
  private verifyQuarantine(
    name: string,
    expected: { sealed: boolean; size?: number; bytes?: Uint8Array },
  ): void {
    const abort = () => new WorkspaceQuarantineUnverifiedError(tNative('workspace.quarantineUnverified'))
    let raw: Buffer
    try {
      raw = readFileSync(join(this.userDataDir, name))
    } catch {
      throw abort()
    }
    // 必修#7：0 字节的隔离件永远不算「验真通过」——`size === 0` 的比对两边都成立，
    // 但那份 0 字节的产物救不回任何东西，把它当留底就是在骗用户。
    // 应修#7：成因要分开说。要求的大小本身就是 0（原件是 0 字节件）时，报「回读校验未通过」
    // 会把「没东西可救」说成「我们把副本写坏了」，措辞按实况分支。
    if (raw.byteLength === 0) {
      throw expected.size === 0
        ? new WorkspaceQuarantineUnverifiedError(tNative('workspace.quarantineEmpty'))
        : abort()
    }
    if (expected.size !== undefined && raw.byteLength !== expected.size) throw abort()
    if (expected.bytes !== undefined) {
      let opened: Buffer
      try {
        opened = this.snapshot.openBlob(raw)
      } catch {
        throw abort()
      }
      if (Buffer.compare(opened, Buffer.from(expected.bytes)) !== 0) throw abort()
    }
    if (expected.sealed && !this.snapshot.isSealedBlob(raw)) throw abort()
  }

  private writeSnapshot(destination: string, overwrite = false) {
    const temporary = `${destination}.${randomUUID()}.tmp`
    rmSync(temporary, { force: true })
    try {
      this.db.exec(`VACUUM INTO ${quoteSqlPath(temporary)}`)
      this.verifyArchive(temporary, this.countRows('sessions'))
      if (overwrite) rmSync(destination, { force: true })
      renameSync(temporary, destination)
    } catch (error) {
      rmSync(temporary, { force: true })
      throw error
    }
  }

  private verifyDatabase(probe: DatabaseSync): void {
    for (const table of LIVE_TABLES) {
      if (!this.hasTable(table, probe)) throw new Error(tNative('workspace.backupUnreadable'))
    }
  }

  /**
   * 回读验真（导出/还原用）。
   *
   * 第五批必修#1 的口径核对：这里的 `readOnly: true` **不算**「对原件探测」——`path` 由
   * `writeSnapshot()` 用 `VACUUM INTO` 现造的 `${destination}.<uuid>.tmp` 临时件传进来（写完即验、
   * 验完才改名），文件本来就归本进程所有、寿命止于本轮；用户手选件的形状判定已全部走
   * `inspectArchive()` → `inspectArchiveCopy()` 的副本探针。全仓 `readOnly: true` 只剩「副本」与
   * 「本轮临时件」两类命中，可复算判据见 `host/tests/main/startup-notice.test.ts` 的整件哈希断言。
   */
  private verifyArchive(path: string, expectedSessions?: number) {
    let probe: DatabaseSync
    try {
      probe = new DatabaseSync(path, { readOnly: true })
    } catch {
      throw new Error(tNative('workspace.backupUnreadable'))
    }
    try {
      this.verifyDatabase(probe)
      if (expectedSessions !== undefined && this.countRows('sessions', probe) !== expectedSessions) {
        throw new Error(tNative('workspace.backupUnreadable'))
      }
    } finally {
      probe.close()
    }
  }

  /** 损坏存档的隔离一律经 `rebuildArchive()`（1093 第二批必修#1：`quarantineCorrupt()` 已删）。 */

  private workspaceSelect(): string {
    const pinned = this.workspaceColumns.has('pinned') ? 'pinned' : '0 AS pinned'
    const archived = this.workspaceColumns.has('archived') ? 'archived' : '0 AS archived'
    const remote = this.workspaceColumns.has('remote_id') ? 'remote_id' : 'id AS remote_id'
    const isDefault = this.workspaceColumns.has('is_default') ? 'is_default' : '0 AS is_default'
    const updated = this.workspaceColumns.has('updated_at')
      ? 'updated_at'
      : 'COALESCE(last_opened_at, created_at) AS updated_at'
    const revision = this.workspaceColumns.has('revision') ? 'revision' : '0 AS revision'
    const state = this.workspaceColumns.has('sync_state') ? 'sync_state' : "'pending' AS sync_state"
    const syncedAt = this.workspaceColumns.has('last_synced_at') ? 'last_synced_at' : 'NULL AS last_synced_at'
    const remoteRevision = this.workspaceColumns.has('sync_remote_revision')
      ? 'sync_remote_revision'
      : 'NULL AS sync_remote_revision'
    return `id, ${remote}, name, path, icon, color, ${pinned}, ${archived}, ${isDefault},
            created_at, ${updated}, last_opened_at, ${revision}, ${state}, ${syncedAt}, ${remoteRevision}`
  }

  private workspaceRow(userId: string, id: string): WorkspaceRow | undefined {
    return this.db
      .prepare(`SELECT ${this.workspaceSelect()} FROM workspaces WHERE id = ? AND user_id = ?`)
      .get(id, userId) as unknown as WorkspaceRow | undefined
  }

  private workspaceDir(userId: string, remoteId: string): string {
    return remoteId === WORKSPACE_DEFAULT_ID
      ? join(this.userDataDir, 'cloud-workspace', userId)
      : join(this.userDataDir, 'workspaces', userId, remoteId)
  }

  listWorkspaces(userId: string, includeArchived = false): WorkspaceRecord[] {
    const archivedFilter = includeArchived ? '' : 'AND archived = 0'
    const pinnedOrder = this.workspaceColumns.has('pinned') ? 'pinned DESC, ' : ''
    const updatedOrder = this.workspaceColumns.has('updated_at')
      ? 'COALESCE(updated_at, last_opened_at, created_at)'
      : 'COALESCE(last_opened_at, created_at)'
    const rows = this.db
      .prepare(
        `SELECT ${this.workspaceSelect()}
         FROM workspaces WHERE user_id = ? ${archivedFilter}
         ORDER BY ${pinnedOrder}${updatedOrder} DESC`,
      )
      .all(userId) as unknown as WorkspaceRow[]
    return rows.map(toRecord)
  }

  getWorkspace(userId: string, id: string): WorkspaceRecord | null {
    const row = this.workspaceRow(userId, id)
    return row ? toRecord(row) : null
  }

  listWorkspaceDocs(userId: string): WorkspaceDoc[] {
    const rows = this.db
      .prepare(`SELECT ${this.workspaceSelect()} FROM workspaces WHERE user_id = ?`)
      .all(userId) as unknown as WorkspaceRow[]
    return rows.map((row) => toWorkspaceDoc(row, userId))
  }

  addWorkspace(userId: string, rawPath: string): WorkspaceRecord {
    const path = resolve(rawPath)
    if (!statSync(path).isDirectory()) throw new Error(tNative('workspace.notDirectory'))
    const now = Date.now()
    const existing = this.db
      .prepare(
        `SELECT ${this.workspaceSelect()}
         FROM workspaces WHERE user_id = ? AND path = ? COLLATE NOCASE`,
      )
      .get(userId, path) as unknown as WorkspaceRow | undefined
    if (existing) {
      const assignments = ['last_opened_at = ?', 'archived = 0', 'updated_at = ?', "sync_state = 'pending'"]
      this.db
        .prepare(`UPDATE workspaces SET ${assignments.join(', ')} WHERE id = ?`)
        .run(now, now, existing.id)
      this.persist()
      return { ...toRecord(existing), archived: false, updatedAt: now, lastOpenedAt: now }
    }

    const parentName = basename(dirname(path))
    const name = basename(path) || parentName || path
    const palette = paletteIndex(path.toLowerCase())
    const id = randomUUID()
    const record: WorkspaceRecord = {
      id,
      remoteId: id,
      name,
      path,
      icon: WORKSPACE_ICONS[palette],
      color: WORKSPACE_COLORS[palette],
      pinned: false,
      archived: false,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
      revision: 0,
      sync: { state: 'pending', lastSyncedAt: null, remoteRevision: null },
      lastOpenedAt: now,
    }
    this.db
      .prepare(
        `INSERT INTO workspaces (
           id, user_id, remote_id, name, path, icon, color, pinned, archived, is_default,
           created_at, updated_at, last_opened_at, revision, sync_state, last_synced_at, sync_remote_revision
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, 0, 'pending', NULL, NULL)`,
      )
      .run(
        record.id,
        userId,
        record.remoteId,
        record.name,
        record.path,
        record.icon,
        record.color,
        record.createdAt,
        record.updatedAt,
        record.lastOpenedAt,
      )
    this.persist()
    return record
  }

  putWorkspaceDoc(userId: string, doc: WorkspaceDoc): WorkspaceRecord {
    if (!doc || doc.userId !== userId) throw new Error('工作区归属与当前账号不一致')
    const validated = validateWorkspaceDoc(doc)
    const now = Date.now()
    const remoteId = doc.id
    const state = doc.sync.state === 'pending' || doc.sync.state === 'synced' ? doc.sync.state : 'local'
    const isDefault = remoteId === WORKSPACE_DEFAULT_ID ? 1 : 0
    const existing = this.db
      .prepare(`SELECT ${this.workspaceSelect()} FROM workspaces WHERE user_id = ? AND remote_id = ?`)
      .get(userId, remoteId) as unknown as WorkspaceRow | undefined
    if (existing) {
      const path = existing.path || this.workspaceDir(userId, remoteId)
      mkdirSync(path, { recursive: true })
      this.db.exec('BEGIN IMMEDIATE')
      try {
        this.db
          .prepare(
            `UPDATE workspaces SET
               remote_id = ?, name = ?, path = ?, icon = ?, color = ?, pinned = ?, archived = ?,
               is_default = ?, updated_at = ?, revision = ?, sync_state = ?, last_synced_at = ?,
               sync_remote_revision = ?
             WHERE id = ? AND user_id = ?`,
          )
          .run(
            remoteId,
            validated.name,
            path,
            validated.icon,
            validated.color,
            doc.pinned ? 1 : 0,
            doc.archived ? 1 : 0,
            isDefault,
            doc.updatedAt || now,
            doc.revision,
            state,
            doc.sync.lastSyncedAt,
            doc.sync.remoteRevision,
            existing.id,
            userId,
          )
        if (isDefault) {
          this.db.prepare('UPDATE workspaces SET is_default = 0 WHERE user_id = ? AND id <> ?').run(userId, existing.id)
        }
        this.db.exec('COMMIT')
      } catch (error) {
        try {
          this.db.exec('ROLLBACK')
        } catch {}
        throw error
      }
      this.persist()
      return toRecord(this.workspaceRow(userId, existing.id)!)
    }

    const path = this.workspaceDir(userId, remoteId)
    mkdirSync(path, { recursive: true })
    const collision = this.db.prepare('SELECT id FROM workspaces WHERE id = ?').get(remoteId)
    const id = collision ? randomUUID() : remoteId
    const createdAt = doc.createdAt || now
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db
        .prepare(
          `INSERT INTO workspaces (
             id, user_id, remote_id, name, path, icon, color, pinned, archived, is_default,
             created_at, updated_at, last_opened_at, revision, sync_state, last_synced_at, sync_remote_revision
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
        )
        .run(
          id,
          userId,
          remoteId,
          validated.name,
          path,
          validated.icon,
          validated.color,
          doc.pinned ? 1 : 0,
          doc.archived ? 1 : 0,
          isDefault,
          createdAt,
          doc.updatedAt || now,
          doc.revision,
          state,
          doc.sync.lastSyncedAt,
          doc.sync.remoteRevision,
        )
      if (isDefault) {
        this.db.prepare('UPDATE workspaces SET is_default = 0 WHERE user_id = ? AND id <> ?').run(userId, id)
      }
      this.db.exec('COMMIT')
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      throw error
    }
    this.persist()
    return toRecord(this.workspaceRow(userId, id)!)
  }

  ensureDefaultWorkspace(userId: string, name: string): WorkspaceRecord {
    const now = Date.now()
    const path = this.workspaceDir(userId, WORKSPACE_DEFAULT_ID)
    mkdirSync(path, { recursive: true })
    const existing = this.db
      .prepare(`SELECT ${this.workspaceSelect()} FROM workspaces WHERE user_id = ? AND remote_id = ?`)
      .get(userId, WORKSPACE_DEFAULT_ID) as unknown as WorkspaceRow | undefined
    if (existing) {
      const nextName = LEGACY_DEFAULT_NAMES.has(existing.name) && name.trim() ? name.trim() : existing.name
      const renamed = nextName !== existing.name
      this.db.exec('BEGIN IMMEDIATE')
      try {
        this.db
          .prepare(
            `UPDATE workspaces SET path = ?, archived = 0, is_default = 1${
              renamed ? ", name = ?, updated_at = ?, sync_state = 'pending'" : ''
            } WHERE id = ? AND user_id = ?`,
          )
          .run(...(renamed ? [path, nextName, now, existing.id, userId] : [path, existing.id, userId]))
        this.db.prepare('UPDATE workspaces SET is_default = 0 WHERE user_id = ? AND id <> ?').run(userId, existing.id)
        this.db.exec('COMMIT')
      } catch (error) {
        try {
          this.db.exec('ROLLBACK')
        } catch {}
        throw error
      }
      this.persist()
      return toRecord(this.workspaceRow(userId, existing.id)!)
    }
    const id = `cloud-${userId}`
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db
        .prepare(
          `INSERT INTO workspaces (
             id, user_id, remote_id, name, path, icon, color, pinned, archived, is_default,
             created_at, updated_at, last_opened_at, revision, sync_state, last_synced_at, sync_remote_revision
           ) VALUES (?, ?, ?, ?, ?, 'i-folder', '#38bdf8', 1, 0, 1, ?, ?, ?, 0, 'pending', NULL, NULL)`,
        )
        .run(id, userId, WORKSPACE_DEFAULT_ID, name, path, now, now, now)
      this.db.prepare('UPDATE workspaces SET is_default = 0 WHERE user_id = ? AND id <> ?').run(userId, id)
      this.db.exec('COMMIT')
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      throw error
    }
    this.persist()
    return toRecord(this.workspaceRow(userId, id)!)
  }

  updateWorkspace(userId: string, id: string, patch: WorkspacePatch): WorkspaceRecord {
    const row = this.workspaceRow(userId, id)
    if (!row) throw new Error(tNative('workspace.missing'))
    const current = toRecord(row)
    const next = {
      name: patch.name !== undefined ? patch.name.trim() : current.name,
      icon: patch.icon ?? current.icon,
      color: patch.color ?? current.color,
      pinned: patch.pinned !== undefined ? patch.pinned : current.pinned,
    }
    if (!next.name) throw new Error(tNative('workspace.nameEmpty'))
    if (next.name.length > WORKSPACE_NAME_MAX_CHARS) throw new Error(tNative('workspace.nameLong'))
    if (!(WORKSPACE_ICONS as readonly string[]).includes(next.icon)) {
      throw new Error(tNative('workspace.iconInvalid'))
    }
    if (!(WORKSPACE_COLORS as readonly string[]).includes(next.color)) throw new Error(tNative('workspace.colorInvalid'))
    const now = Date.now()
    this.db
      .prepare(
        `UPDATE workspaces SET name = ?, icon = ?, color = ?, pinned = ?, updated_at = ?, sync_state = 'pending'
         WHERE id = ? AND user_id = ?`,
      )
      .run(next.name, next.icon, next.color, next.pinned ? 1 : 0, now, id, userId)
    this.persist()
    return { ...current, ...next, updatedAt: now, sync: { ...current.sync, state: 'pending' } }
  }

  archiveWorkspace(userId: string, id: string): void {
    const row = this.workspaceRow(userId, id)
    if (!row) throw new Error(tNative('workspace.missing'))
    if (row.is_default === 1 || row.remote_id === WORKSPACE_DEFAULT_ID) {
      throw new Error(tNative('workspace.defaultLocked'))
    }
    const now = Date.now()
    this.db
      .prepare(`UPDATE workspaces SET archived = 1, updated_at = ?, sync_state = 'pending' WHERE id = ? AND user_id = ?`)
      .run(now, id, userId)
    this.persist()
  }

  restoreWorkspace(userId: string, id: string): void {
    const now = Date.now()
    const result = this.db
      .prepare(`UPDATE workspaces SET archived = 0, updated_at = ?, sync_state = 'pending' WHERE id = ? AND user_id = ?`)
      .run(now, id, userId)
    if (result.changes === 0) throw new Error(tNative('workspace.missing'))
    this.persist()
  }

  /** 媒体协议与产出保存都按当前账号限定工作区，避免仅凭 id 读取他人目录。 */
  workspacePath(userId: string, id: string): string | null {
    const row = this.db.prepare('SELECT path FROM workspaces WHERE id = ? AND user_id = ?').get(id, userId) as
      | { path: string }
      | undefined
    return row?.path ?? null
  }

  private sessionSelect(): string {
    const state = this.sessionColumns.has('sync_state') ? 'sync_state' : "'local' AS sync_state"
    const syncedAt = this.sessionColumns.has('last_synced_at') ? 'last_synced_at' : 'NULL AS last_synced_at'
    const remoteRevision = this.sessionColumns.has('sync_remote_revision')
      ? 'sync_remote_revision'
      : 'NULL AS sync_remote_revision'
    return `id, workspace_id, skill, title, cover_json, image_count, messages_json,
            created_at, updated_at, revision, deleted_at, ${state}, ${syncedAt}, ${remoteRevision}`
  }

  listSessions(userId: string): WorkspaceSessionDoc[] {
    const rows = this.db
      .prepare(
        `SELECT ${this.sessionSelect()}
         FROM sessions WHERE user_id = ? AND deleted_at IS NULL
         ORDER BY updated_at DESC`,
      )
      .all(userId) as unknown as SessionRow[]
    return rows.map((row) => toDoc(row, userId))
  }

  listAllSessions(userId: string): WorkspaceSessionDoc[] {
    const rows = this.db
      .prepare(
        `SELECT ${this.sessionSelect()}
         FROM sessions WHERE user_id = ?
         ORDER BY updated_at DESC`,
      )
      .all(userId) as unknown as SessionRow[]
    return rows.map((row) => toDoc(row, userId))
  }

  putSession(userId: string, doc: WorkspaceSessionDoc): void {
    if (!doc || doc.userId !== userId) throw new Error('会话归属与当前账号不一致')
    if (typeof doc.id !== 'string' || !doc.id || doc.id.length > WORKSPACE_ID_MAX_CHARS) {
      throw new Error('会话标识不合法')
    }
    if (typeof doc.workspaceId !== 'string' || !doc.workspaceId || doc.workspaceId.length > WORKSPACE_ID_MAX_CHARS) {
      throw new Error('会话所属工作区不合法')
    }
    if (!Array.isArray(doc.messages)) throw new Error('会话消息不合法')
    const serialized = JSON.stringify(doc)
    if (Buffer.byteLength(serialized, 'utf8') > WORKSPACE_DOC_MAX_BYTES) {
      throw new Error('会话文档超过 2 MiB 限制')
    }
    const messages = JSON.stringify(doc.messages)
    const previous = this.db.prepare('SELECT user_id, messages_json FROM sessions WHERE id = ?').get(doc.id) as
      | { user_id: string; messages_json: string }
      | undefined
    if (previous && previous.user_id !== userId) {
      throw new Error('会话标识已被其他账号占用')
    }
    // 1093 I-06：会话锁不再从文档判定——载体是 `session_events` 的 `agent/select` 投影，
    // 写入口收敛在 `selectSessionAgent`（本文件下方）。同步文档不携带事件表，
    // 因此这里不再对整篇文档做锁预检（理由见 `core/workspace/data/workspaceSync.ts` 的冲突分支）。
    const columns = [
      'id',
      'user_id',
      'workspace_id',
      'skill',
      'title',
      'cover_json',
      'image_count',
      'messages_json',
      'created_at',
      'updated_at',
      'revision',
      'deleted_at',
    ]
    const values: Array<string | number | null> = [
      doc.id,
      doc.userId,
      doc.workspaceId,
      doc.skill,
      doc.title,
      doc.cover ? JSON.stringify(doc.cover) : null,
      doc.imageCount,
      messages,
      doc.createdAt,
      doc.updatedAt,
      doc.revision,
      doc.deletedAt,
    ]
    if (this.sessionColumns.has('sync_state')) {
      columns.push('sync_state', 'last_synced_at', 'sync_remote_revision')
      values.push(doc.sync.state, doc.sync.lastSyncedAt, doc.sync.remoteRevision)
    }
    const updates = columns
      .slice(1)
      .filter((column) => column !== 'user_id')
      .map((column) => `${column} = excluded.${column}`)
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db
        .prepare(
          `INSERT INTO sessions (${columns.join(', ')})
           VALUES (${columns.map(() => '?').join(', ')})
           ON CONFLICT(id) DO UPDATE SET
             ${updates.join(',\n             ')}`,
        )
        .run(...values)
      if (this.hasTable('assets')) {
        this.applyReferenceDelta(collectReferenceCounts(previous?.messages_json), collectReferenceCounts(messages))
      }
      this.db.exec('COMMIT')
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      throw error
    }
    this.persist()
  }

  private applyReferenceDelta(before: Map<string, number>, after: Map<string, number>) {
    const names = new Set([...before.keys(), ...after.keys()])
    for (const name of names) {
      const delta = (after.get(name) ?? 0) - (before.get(name) ?? 0)
      if (delta === 0) continue
      const row = this.db.prepare('SELECT ref_count FROM assets WHERE id = ?').get(name) as
        | { ref_count: number }
        | undefined
      if (row) {
        this.db
          .prepare('UPDATE assets SET ref_count = ? WHERE id = ?')
          .run(Math.max(0, row.ref_count + delta), name)
      } else if (delta > 0) {
        this.db
          .prepare('INSERT INTO assets (id, kind, bytes, ref_count, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(name, 'thumbnail', this.assets.bytesFor(name) ?? 0, delta, Date.now())
      }
    }
  }

  /**
   * P-15（1093 I-06）：软删会话并回收其事件行。
   *
   * 决策：`sessions` 保留 tombstone 行（`deleted_at` / `sync_state='pending'` 等同步字段不变），
   * 供同步端看见本地删除；`session_events` 是随会话存活的私有事件流，没有跨会话读者，
   * 随用户删除级联回收，避免永久孤儿。单会话 2000 条滚动裁剪已由 `appendSessionEvents` 承担，
   * 本项只解决「会话没了、事件永远留着」；AC-49 的 `agent/select` 幂等只针对未删除会话。
   *
   * 先按 owner 收窄 UPDATE，只有真正命中该用户的会话才删事件，避免跨账号误删。
   */
  removeSession(id: string, userId: string): void {
    const now = Date.now()
    const sync = this.sessionColumns.has('sync_state') ? ", sync_state = 'pending'" : ''
    try {
      this.db.exec('BEGIN')
      const result = this.db
        .prepare(
          `UPDATE sessions SET deleted_at = ?, updated_at = ?, revision = revision + 1${sync}
           WHERE id = ? AND user_id = ?`,
        )
        .run(now, now, id, userId)
      if (Number(result.changes) > 0) {
        this.db.prepare('DELETE FROM session_events WHERE session_id = ?').run(id)
      }
      this.db.exec('COMMIT')
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      throw error
    }
    this.persist()
  }

  listSkills(userId: string): SkillConfig[] {
    const archive = this.skillColumns.has('archive_json') ? 'archive_json' : 'NULL AS archive_json'
    const generation = this.skillColumns.has('generation_json')
      ? 'generation_json'
      : 'NULL AS generation_json'
    const rows = this.db
      .prepare(
        `SELECT skill_id, enabled, prompt, negative_prompt, ${archive}, ${generation}, updated_at
         FROM skill_settings WHERE user_id = ?`,
      )
      .all(userId) as unknown as SkillRow[]
    return rows.map((row) => ({
      skillId: row.skill_id as SkillConfig['skillId'],
      enabled: row.enabled === 1,
      prompt: row.prompt,
      negativePrompt: row.negative_prompt,
      archive: parseJson<ArchiveStageConfigMap | undefined>(row.archive_json, undefined),
      generation: parseJson<SkillGenerationConfig | undefined>(row.generation_json, undefined),
      updatedAt: row.updated_at,
    }))
  }

  putSkill(userId: string, skill: SkillConfig): void {
    const hasArchive = this.skillColumns.has('archive_json')
    const hasGeneration = this.skillColumns.has('generation_json')
    const columns = ['user_id', 'skill_id', 'enabled', 'prompt', 'negative_prompt']
    const values: Array<string | number> = [userId, skill.skillId, skill.enabled ? 1 : 0, skill.prompt, skill.negativePrompt]
    if (hasArchive) {
      columns.push('archive_json')
      values.push(JSON.stringify(skill.archive ?? {}))
    }
    if (hasGeneration) {
      columns.push('generation_json')
      values.push(JSON.stringify(skill.generation ?? {}))
    }
    columns.push('updated_at')
    values.push(skill.updatedAt)
    const assignments = ['enabled = excluded.enabled', 'prompt = excluded.prompt', 'negative_prompt = excluded.negative_prompt']
    if (hasArchive) assignments.push('archive_json = excluded.archive_json')
    if (hasGeneration) assignments.push('generation_json = excluded.generation_json')
    assignments.push('updated_at = excluded.updated_at')
    this.db
      .prepare(
        `INSERT INTO skill_settings (${columns.join(', ')})
         VALUES (${columns.map(() => '?').join(', ')})
         ON CONFLICT(user_id, skill_id) DO UPDATE SET ${assignments.join(', ')}`,
      )
      .run(...values)
    this.persist()
  }

  /** 1070：智能体启停设置（按账号；缺省视为启用） */
  listAgentSettings(userId: string): { agentId: string; enabled: boolean; updatedAt: number }[] {
    const rows = this.db
      .prepare(`SELECT agent_id, enabled, updated_at FROM agent_settings WHERE user_id = ?`)
      .all(userId) as unknown as { agent_id: string; enabled: number; updated_at: number }[]
    return rows.map((row) => ({ agentId: row.agent_id, enabled: row.enabled === 1, updatedAt: row.updated_at }))
  }

  putAgentSetting(userId: string, agentId: string, enabled: boolean): void {
    this.db
      .prepare(
        `INSERT INTO agent_settings (user_id, agent_id, enabled, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, agent_id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`,
      )
      .run(userId, agentId, enabled ? 1 : 0, Date.now())
    this.persist()
  }

  /** 1070：智能体运行快照（upsert；steps 全量替换） */
  putAgentRun(
    userId: string,
    run: {
      agentRunId: string
      agentId: string
      status: string
      inputJson: string
      outputsJson?: string
      errorJson?: string
      createdAt: number
      updatedAt: number
    },
  ): void {
    this.db
      .prepare(
        `INSERT INTO agent_runs (agent_run_id, user_id, agent_id, status, input_json, outputs_json, error_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(agent_run_id) DO UPDATE SET
           status = excluded.status, outputs_json = excluded.outputs_json,
           error_json = excluded.error_json, updated_at = excluded.updated_at`,
      )
      .run(
        run.agentRunId,
        userId,
        run.agentId,
        run.status,
        run.inputJson,
        run.outputsJson ?? null,
        run.errorJson ?? null,
        run.createdAt,
        run.updatedAt,
      )
    this.persist()
  }

  getAgentRun(userId: string, agentRunId: string): { run: Record<string, unknown>; steps: Record<string, unknown>[] } | null {
    const runRow = this.db
      .prepare(
        `SELECT agent_run_id, agent_id, status, input_json, outputs_json, error_json, created_at, updated_at
         FROM agent_runs WHERE agent_run_id = ? AND user_id = ?`,
      )
      .get(agentRunId, userId) as
      | { agent_run_id: string; agent_id: string; status: string; input_json: string; outputs_json: string | null; error_json: string | null; created_at: number; updated_at: number }
      | undefined
    if (!runRow) return null
    const stepRows = this.db
      .prepare(`SELECT step_json FROM agent_steps WHERE agent_run_id = ? AND user_id = ? ORDER BY seq`)
      .all(agentRunId, userId) as unknown as { step_json: string }[]
    return {
      run: {
        agentRunId: runRow.agent_run_id,
        agentId: runRow.agent_id,
        status: runRow.status,
        input: parseJson(runRow.input_json, {}),
        outputs: runRow.outputs_json ? parseJson(runRow.outputs_json, undefined) : undefined,
        error: runRow.error_json ? parseJson(runRow.error_json, undefined) : undefined,
        createdAt: runRow.created_at,
        updatedAt: runRow.updated_at,
      },
      steps: stepRows.map((row) => parseJson<Record<string, unknown>>(row.step_json, {})),
    }
  }

  putAgentSteps(userId: string, agentRunId: string, steps: unknown[]): void {
    const now = Date.now()
    this.db.prepare(`DELETE FROM agent_steps WHERE agent_run_id = ? AND user_id = ?`).run(agentRunId, userId)
    const insert = this.db.prepare(
      `INSERT OR REPLACE INTO agent_steps (agent_run_id, user_id, step_id, seq, step_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    steps.forEach((step, seq) => {
      const stepId = (step as { stepId?: string }).stepId ?? `${seq}`
      insert.run(agentRunId, userId, stepId, seq, JSON.stringify(step), now)
    })
    this.persist()
  }

  /**
   * 1093 I-04：启动对账。本库内所有非终态运行（queued/running/awaiting-confirmation）
   * 一律标成 `interrupted` 并保留 outputs；用户主动取消仍由运行期写 `cancelled`。
   * 无 schema 变更，返回被对账的行数。
   */
  interruptActiveAgentRuns(): number {
    const result = this.db
      .prepare(
        `UPDATE agent_runs SET status = 'interrupted', updated_at = ?
         WHERE status IN ('queued', 'running', 'awaiting-confirmation')`,
      )
      .run(Date.now())
    if (Number(result.changes) > 0) this.persist()
    return Number(result.changes)
  }

  listAgentRuns(userId: string, limit = 50): Record<string, unknown>[] {
    const rows = this.db
      .prepare(
        `SELECT agent_run_id, agent_id, status, input_json, outputs_json, error_json, created_at, updated_at
         FROM agent_runs WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?`,
      )
      .all(userId, limit) as unknown as {
      agent_run_id: string
      agent_id: string
      status: string
      input_json: string
      outputs_json: string | null
      error_json: string | null
      created_at: number
      updated_at: number
    }[]
    return rows.map((row) => ({
      agentRunId: row.agent_run_id,
      agentId: row.agent_id,
      status: row.status,
      input: parseJson(row.input_json, {}),
      outputs: row.outputs_json ? parseJson(row.outputs_json, undefined) : undefined,
      error: row.error_json ? parseJson(row.error_json, undefined) : undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
  }

  /**
   * 1093 I-01（D-07=A）：追加一条会话事件，返回分配到的 `seq`。
   *
   * 单条即批量写的退化形态（`appendSessionEvents` 的一元数组），两者共用同一套入参校验与
   * 同一条**节流**落盘路径——评审应修#6 指出的「每事件一次全库 serialize + 重写」由此消掉。
   */
  appendSessionEvent(userId: string, sessionId: string, input: SessionEventInput): number {
    return this.appendSessionEvents(userId, sessionId, [input])[0]
  }

  /**
   * 批量追加会话事件：一批 = 一个事务 = 一次刷盘合并，返回与入参同序的 `seq`。
   *
   * `seq` 由会话内水位连续分配，与插入同事务 ⇒ 崩溃既不产生空洞也不重号，进程重启后继续编号
   * （「可跨进程续跑」）。会话归属必须已存在且属于该账号，否则整批拒写：事件表按 `session_id` 建，
   * 账号隔离沿用 `sessions` 行的归属，不给孤儿事件留存活面。
   * 上限（可验常数，与 `SESSION_EVENT_MAX_BYTES` 的单事件体积上限配对）：单批 ≤ `SESSION_EVENT_BATCH_MAX`
   * 行、单会话累计 ≤ `SESSION_EVENT_MAX_PER_SESSION` 行，超界即整批拒写并回滚（不留半批）。
   *
   * 封顶与保留（1093 I-02 前置一/三已落地）：
   * - **裁剪策略**：单会话超过 `SESSION_EVENT_MAX_PER_SESSION` 时，只淘汰**最旧的**工具观测事件
   *   （`SESSION_EVENT_TRIM_KINDS`），并写入一条 `system/trim` 标记
   *   （`{reason:'limit', removed, firstSeq, lastSeq}`）；`plan/*`、`goal/set`、`todo/write`
   *   等状态事件与标记本身**永不裁剪**；可裁行不足以腾位时整批拒写（fail closed，不删状态事件）。
   * - **整批字节上限**：`SESSION_EVENT_BATCH_MAX_BYTES`（1 MiB）逐批求和，超限整批拒写。
   * - **写侧密钥名单**：`payload_json` 由调用方原样给，`sessionEventReject()` 只校验形状与体积；
   *   脱敏的唯一落点是审计面（`HarnessAuditStore` 落盘前按已配置密钥逐个替换），工具事件载荷
   *   本身不含凭据（管道只写工具 id / 状态 / 错误码 / 产物计数）。
   * - **保留窗口**：只有条数上限与整批字节上限，没有时间窗口；工具观测事件按上述滚动裁剪，
   *   状态事件永久保留。
   */
  appendSessionEvents(userId: string, sessionId: string, inputs: readonly SessionEventInput[]): number[] {
    if (inputs.length === 0) return []
    // 应修#6：三处封顶原本「撞到第一条就抛」——一批里第 3 条与第 197 条同错时用户只看到一句结论，
    // 只能改一条试一次。现在整批扫完再抛，越界条目**全部**一次报出（`#n` 从 1 起、与入参同序）；
    // 拒写范围不变（仍是整批回滚），只是把「哪几条越界」从隐式变显式。
    if (inputs.length > SESSION_EVENT_BATCH_MAX) {
      throw new Error(`${tNative('workspace.eventTooMany')}(${inputs.length}/${SESSION_EVENT_BATCH_MAX})`)
    }
    const oversized: number[] = []
    const invalid: number[] = []
    inputs.forEach((input, index) => {
      const rejected = sessionEventReject(input)
      if (rejected === 'payloadTooLarge') oversized.push(index + 1)
      else if (rejected) invalid.push(index + 1)
    })
    const complaints: string[] = []
    if (oversized.length) complaints.push(`${tNative('workspace.eventTooLarge')}(#${oversized.join(', #')})`)
    if (invalid.length) complaints.push(`${tNative('workspace.eventInvalid')}(#${invalid.join(', #')})`)
    if (complaints.length) throw new Error(complaints.join(' '))
    // 前置三：整批 payload 字节上限（1 MiB），超限整批拒写——错误带实际字节与上限。
    let batchBytes = 0
    {
      const encoder = new TextEncoder()
      for (const input of inputs) {
        if (input.payload !== undefined) batchBytes += encoder.encode(JSON.stringify(input.payload)).byteLength
      }
    }
    if (batchBytes > SESSION_EVENT_BATCH_MAX_BYTES) {
      throw new Error(
        `${tNative('workspace.eventBatchTooLarge')}(${batchBytes}/${SESSION_EVENT_BATCH_MAX_BYTES})`,
      )
    }
    if (!this.hasSessionOwner(sessionId, userId)) throw new Error(tNative('workspace.sessionMissing'))
    // 占用行数取 `COUNT(*)`，`MAX(seq)` 只是序号水位——滚动裁剪后二者会分叉，
    // 用水位当行数会让 `needed` 逐轮膨胀，直至把可裁行吃光后永久拒写。
    const row = this.db
      .prepare('SELECT COALESCE(MAX(seq), 0) AS seq, COUNT(*) AS rows FROM session_events WHERE session_id = ?')
      .get(sessionId) as { seq?: number; rows?: number } | undefined
    const watermark = Number(row?.seq ?? 0)
    const occupied = Number(row?.rows ?? 0)
    // 前置一：越界时只滚动淘汰最旧的工具观测事件，并留一条可观测标记；状态事件不动。
    let trim: { removed: number; firstSeq: number; lastSeq: number; seqs: number[] } | null = null
    if (occupied + inputs.length > SESSION_EVENT_MAX_PER_SESSION) {
      // 预留 1 行给标记：移除 needed 行后总数恰好回到上限。
      const needed = occupied + inputs.length + 1 - SESSION_EVENT_MAX_PER_SESSION
      const placeholders = SESSION_EVENT_TRIM_KINDS.map(() => '?').join(', ')
      const candidates = this.db
        .prepare(
          `SELECT seq FROM session_events WHERE session_id = ? AND kind IN (${placeholders})
           ORDER BY seq ASC LIMIT ?`,
        )
        .all(sessionId, ...SESSION_EVENT_TRIM_KINDS, needed) as { seq: number }[]
      if (candidates.length < needed) {
        throw new Error(
          `${tNative('workspace.eventTooMany')}(${watermark + 1}-${watermark + inputs.length}/${SESSION_EVENT_MAX_PER_SESSION})`,
        )
      }
      const seqs = candidates.map((candidate) => Number(candidate.seq))
      trim = {
        removed: seqs.length,
        firstSeq: seqs[0]!,
        lastSeq: seqs[seqs.length - 1]!,
        seqs,
      }
    }
    const created: number[] = []
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const insert = this.db.prepare(
        `INSERT INTO session_events (session_id, seq, kind, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      let seq = watermark
      const fallbackCreatedAt = new Date().toISOString()
      if (trim) {
        const remove = this.db.prepare('DELETE FROM session_events WHERE session_id = ? AND seq = ?')
        for (const trimSeq of trim.seqs) remove.run(sessionId, trimSeq)
        seq += 1
        insert.run(
          sessionId,
          seq,
          SESSION_EVENT_TRIM_MARKER,
          JSON.stringify({
            reason: 'limit',
            removed: trim.removed,
            firstSeq: trim.firstSeq,
            lastSeq: trim.lastSeq,
          }),
          fallbackCreatedAt,
        )
      }
      for (const input of inputs) {
        seq += 1
        insert.run(
          sessionId,
          seq,
          input.kind.trim(),
          JSON.stringify(input.payload ?? {}),
          input.createdAt ?? fallbackCreatedAt,
        )
        created.push(seq)
      }
      this.db.exec('COMMIT')
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      throw error
    }
    this.markDirty()
    return created
  }

  /** 会话事件日志（按 `seq` 升序）；折叠投影的唯一数据源。 */
  listSessionEvents(userId: string, sessionId: string): SessionEventRecord[] {
    if (!this.hasSessionOwner(sessionId, userId)) return []
    const rows = this.db
      .prepare(
        `SELECT seq, kind, payload_json, created_at FROM session_events
         WHERE session_id = ? ORDER BY seq`,
      )
      .all(sessionId) as unknown as {
      seq: number
      kind: string
      payload_json: string
      created_at: string
    }[]
    return rows.map((row) => ({
      seq: Number(row.seq),
      kind: row.kind,
      payload: parseJson<Record<string, unknown>>(row.payload_json, {}),
      createdAt: row.created_at,
    }))
  }

  /**
   * 会话三投影（计划 / 目标 / 清单）。
   *
   * 每次从事件折叠、**不落库**——投影一旦入库就成了第二处真值（同 1090 I-07c 删会话级 `mode` 缓存的理由）。
   * 没有事件行时返回三枚 `known: false` 的未知态，不伪造空计划（AC-47）。
   */
  projectSession(userId: string, sessionId: string): SessionProjection {
    return projectSession(this.listSessionEvents(userId, sessionId))
  }

  /**
   * 1093 I-06：会话锁唯一写入口——首次绑定智能体时追加 `agent/select` 事件。
   *
   * 已定格后：同值幂等返回（不重复追加事件）、异值拒绝（`workspace.sessionLocked`）。
   * 历史会话没有该事件 ⇒ `known:false`，允许补齐；不回填旧消息里的内嵌字段。
   * 这是 `assertSessionLock` 的生产唯一读点（AC-41 计数 = 定义 + 1）。
   */
  selectSessionAgent(userId: string, sessionId: string, presetId: string): SessionSelectionProjection {
    if (!this.hasSessionOwner(sessionId, userId)) throw new Error(tNative('workspace.sessionMissing'))
    const trimmed = typeof presetId === 'string' ? presetId.trim() : ''
    if (!trimmed) throw new Error('智能体标识不合法')
    const selection = this.projectSession(userId, sessionId).selection
    if (assertSessionLock(selection, trimmed)) throw new Error(tNative('workspace.sessionLocked'))
    if (!selection.known) {
      this.appendSessionEvents(userId, sessionId, [{ kind: 'agent/select', payload: { agentPresetId: trimmed } }])
      return this.projectSession(userId, sessionId).selection
    }
    return selection
  }

  /** P-15：已软删的会话不再有事件读写资格（append 抛 `workspace.sessionMissing`，list 返回空）。 */
  private hasSessionOwner(sessionId: string, userId: string): boolean {
    return Boolean(
      this.db
        .prepare('SELECT 1 FROM sessions WHERE id = ? AND user_id = ? AND deleted_at IS NULL')
        .get(sessionId, userId),
    )
  }

  listCustomSkills(userId: string): CustomSkillRecord[] {
    const rows = this.db
      .prepare(
        `SELECT skill_id, name, description, icon, enabled, workflow_json, analysis_json,
                slot_defaults_json, param_defaults_json, created_at, updated_at
         FROM custom_skills WHERE user_id = ?
         ORDER BY updated_at DESC`,
      )
      .all(userId) as unknown as CustomSkillRow[]
    return rows.map((row) => ({
      skillId: row.skill_id,
      name: row.name,
      description: row.description,
      icon: row.icon,
      enabled: row.enabled === 1,
      workflow: parseJson(row.workflow_json, {}),
      analysis: parseJson<SkillWorkflowAnalysis>(row.analysis_json, EMPTY_ANALYSIS),
      slotDefaults: parseJson(row.slot_defaults_json, {}),
      paramDefaults: parseJson(row.param_defaults_json, {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }))
  }

  putCustomSkill(userId: string, skill: CustomSkillRecord): void {
    this.db
      .prepare(
        `INSERT INTO custom_skills (
           user_id, skill_id, name, description, icon, enabled, workflow_json, analysis_json,
           slot_defaults_json, param_defaults_json, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, skill_id) DO UPDATE SET
           name = excluded.name,
           description = excluded.description,
           icon = excluded.icon,
           enabled = excluded.enabled,
           workflow_json = excluded.workflow_json,
           analysis_json = excluded.analysis_json,
           slot_defaults_json = excluded.slot_defaults_json,
           param_defaults_json = excluded.param_defaults_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        userId,
        skill.skillId,
        skill.name,
        skill.description,
        skill.icon,
        skill.enabled ? 1 : 0,
        JSON.stringify(skill.workflow),
        JSON.stringify(skill.analysis),
        JSON.stringify(skill.slotDefaults),
        JSON.stringify(skill.paramDefaults),
        skill.createdAt,
        skill.updatedAt,
      )
    this.persist()
  }

  deleteCustomSkill(userId: string, skillId: string): void {
    this.db.prepare('DELETE FROM custom_skills WHERE user_id = ? AND skill_id = ?').run(userId, skillId)
    this.persist()
  }

  putThumbnail(dataUrl: string): StoredThumbnail {
    if (!this.hasTable('assets')) throw new Error(tNative('workspace.migrateFailed'))
    const stored = this.assets.write(dataUrl)
    this.db
      .prepare(
        `INSERT INTO assets (id, kind, bytes, ref_count, created_at) VALUES (?, ?, ?, 0, ?)
         ON CONFLICT(id) DO UPDATE SET bytes = excluded.bytes`,
      )
      .run(stored.ref, 'thumbnail', stored.bytes, Date.now())
    this.persist()
    return stored
  }

  readThumbnail(name: string): Buffer | null {
    if (!isThumbnailName(name)) return null
    return this.assets.read(name)
  }

  exportSnapshot(destination: string): DataExportResult {
    this.writeSnapshot(destination, true)
    return { name: basename(destination), bytes: statSync(destination).size }
  }

  /**
   * 第五批必修#1：导入侧的候选件形状判定**同样只读副本**——与启动侧共用 `inspectLegacyArchive()` 那一枚探针。
   *
   * 上一批只改了启动侧，把这里漏了：`new DatabaseSync(source, { readOnly: true })` 开的是**用户手选的原件**，
   * 而 `readOnly: true` 从不保证磁盘零改动（第四批必修#2 真机取证 + 本轮复算 `38def753→c3a813ab`：
   * 孤儿 WAL 三件下只有 `-shm` 的 sha 变了、mtime 前进约 1.1 ms；侧件缺失时 SQLite 还会**新建**侧件）。
   * 「用户在文件管理器里挑一份存档」不该让那份存档因为被挑中而改变哈希值——所以 `CONTRACTS.md` 里
   * 「`-shm` 已划销」的口径必须是**全仓探测面**，而不是只有启动路径。
   * 现在候选件先过 `mkdtemp` 副本探针，版本 / 表集 / 行数一律在**内存镜像**上算；
   * 件大小走 `probeSize()`（`statSync` 只取元数据，不取文件句柄）。
   */
  private inspectArchive(source: string) {
    const shape = this.inspectLegacyArchive(source)
    if (shape.kind === 'uncertain') throw new Error(tNative('workspace.archiveUncertain'))
    if (shape.kind !== 'database' || !shape.complete) throw new Error(tNative('workspace.importFailed'))
    if (shape.version > SCHEMA_VERSION) throw new WorkspaceVersionError(tNative('workspace.versionAhead'))
    // 1093 I-09：逐级迁移链作废后，旧结构存档没有任何读路径能还原它——放它进来只会得到
    // 「启动即被隔离重建」的空库。显式拒绝比静默清空诚实（AC-60：只有隔离重建与显式拒绝两种结果）。
    if (shape.version < SCHEMA_VERSION) throw new Error(tNative('workspace.importStale'))
    if (!this.hasLiveTables(shape.image)) throw new Error(tNative('workspace.importFailed'))
    const sessions = this.countInImage('sessions', shape.image)
    if (sessions === null) throw new Error(tNative('workspace.importFailed'))
    return { version: shape.version, sessions, bytes: this.probeSize(source), image: shape.image }
  }

  /** 镜像内的行数复核（内存连接，不碰磁盘）：`null` = 镜像里连这张表都没有。 */
  private countInImage(table: string, bytes: Uint8Array): number | null {
    let probe: DatabaseSync
    try {
      probe = this.createMemoryDatabase(bytes)
    } catch {
      return null
    }
    try {
      return this.hasTable(table, probe) ? this.countRows(table, probe) : null
    } catch {
      return null
    } finally {
      try {
        probe.close()
      } catch {}
    }
  }

  importFrom(source: string): DataImportResult {
    const inspected = this.inspectArchive(source)
    const stamp = timestamp()
    const preBackup = join(this.userDataDir, `workspace.db.bak-import-${stamp}`)
    const previous = Buffer.from(this.db.serialize())
    this.snapshot.saveTo(preBackup, previous)
    let candidate: DatabaseSync
    try {
      // 必修#1：建候选库用的是**副本探针合并出的镜像**（WAL 数据尾已在里面），不再第二次读原件字节——
      // 直接读原件会让一份 WAL 态候选件缺数据尾，`verifyDatabase()` 于是报「不是可还原的本地存档」。
      candidate = this.createMemoryDatabase(inspected.image)
      this.verifyDatabase(candidate)
    } catch {
      throw new Error(tNative('workspace.importFailed'))
    }
    try {
      this.db.close()
    } catch {}
    this.db = candidate
    try {
      this.open()
      this.persist()
    } catch (error) {
      try {
        this.db.close()
      } catch {}
      this.db = this.createMemoryDatabase(previous)
      this.snapshot.save(previous)
      this.sealedImage = this.snapshot.persistent ? previous : null
      this.open()
      throw error
    }
    return {
      sessions: inspected.sessions,
      bytes: inspected.bytes,
      // 1093 I-09：重建语义下不存在「带迁移还原」——旧结构存档在 `inspectArchive()` 就被拒了，
      // 字段保留只为协议形状不变（`DataImportResult.migrated`），值恒为 false。
      migrated: false,
    }
  }

  tidy(): DataTidyResult {
    if (!this.hasTable('assets')) throw new Error(tNative('workspace.tidyFailed'))
    const rows = this.db.prepare('SELECT id, messages_json, deleted_at FROM sessions').all() as unknown as Array<{
      id: string
      messages_json: string
      deleted_at: number | null
    }>
    const totals = new Map<string, number>()
    const updates: Array<{ id: string; json: string }> = []
    let skipped = 0
    for (const row of rows) {
      let messages: unknown
      try {
        messages = JSON.parse(row.messages_json)
      } catch {
        skipped += 1
        continue
      }
      if (!Array.isArray(messages)) {
        skipped += 1
        continue
      }
      let changed = false
      for (const message of messages) {
        if (!message || typeof message !== 'object') continue
        const record = message as { kind?: unknown; reference?: unknown; references?: unknown }
        if (record.kind !== 'user') continue
        for (const reference of rawReferenceRecords(record)) {
          if (typeof reference.thumbRef === 'string' && isThumbnailName(reference.thumbRef)) {
            totals.set(reference.thumbRef, (totals.get(reference.thumbRef) ?? 0) + 1)
            continue
          }
          if (row.deleted_at !== null || typeof reference.thumbDataUrl !== 'string') continue
          try {
            const stored = this.assets.write(reference.thumbDataUrl)
            reference.thumbRef = stored.ref
            delete reference.thumbDataUrl
            changed = true
            totals.set(stored.ref, (totals.get(stored.ref) ?? 0) + 1)
          } catch {
            skipped += 1
          }
        }
      }
      if (changed) updates.push({ id: row.id, json: JSON.stringify(messages) })
    }

    let filesRemoved = 0
    let freed = 0
    let missing = 0
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const update = this.db.prepare('UPDATE sessions SET messages_json = ? WHERE id = ?')
      for (const entry of updates) update.run(entry.json, entry.id)
      const known = new Set(
        (
          this.db.prepare("SELECT id FROM assets WHERE kind = 'thumbnail'").all() as unknown as Array<{ id: string }>
        ).map((row) => row.id),
      )
      const names = new Set([...totals.keys(), ...known, ...this.assets.list()])
      const upsert = this.db.prepare(
        `INSERT INTO assets (id, kind, bytes, ref_count, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET kind = excluded.kind, bytes = excluded.bytes, ref_count = excluded.ref_count`,
      )
      const drop = this.db.prepare('DELETE FROM assets WHERE id = ?')
      for (const name of names) {
        const count = totals.get(name) ?? 0
        const bytes = this.assets.bytesFor(name)
        if (bytes === null) {
          if (count > 0) {
            missing += 1
            upsert.run(name, 'thumbnail', 0, count, Date.now())
          } else {
            drop.run(name)
          }
          continue
        }
        if (count === 0) {
          this.assets.remove(name)
          drop.run(name)
          filesRemoved += 1
          freed += bytes
          continue
        }
        upsert.run(name, 'thumbnail', bytes, count, Date.now())
      }
      this.db.exec('COMMIT')
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      throw error
    }
    this.persist()
    return { updated: updates.length, filesRemoved, missing, skipped, freed }
  }

  close() {
    // 节流合并的兜底（评审应修#6「保证 close() 不丢事件」）：先同步把脏数据写净，再关句柄。
    // 主进程的 `before-quit`/`quit` 已调用本方法（`host/src/main/index.ts`），正常退出不会留在内存里。
    try {
      this.flushWrites()
    } finally {
      this.db.close()
    }
  }
}
