import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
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
  type ArchiveStageConfigMap,
  type CustomSkillRecord,
  type SkillConfig,
  type SkillGenerationConfig,
  type SkillWorkflowAnalysis,
  type WorkspaceDoc, type WorkspaceMessageDoc,
  type WorkspacePatch,
  type WorkspaceRecord,
  type WorkspaceSessionDoc,
} from '@soforge/harness-domain'
import { tNative } from './locale'
import { isThumbnailName, WorkspaceAssets, type StoredThumbnail } from './workspace-assets'
import { EncryptedWorkspaceSnapshot, type WorkspaceKeyProtector } from './workspace-snapshot'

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

export const SCHEMA_VERSION = 5
/** 旧版按语言写入的默认工作区名称；用户自行改名后不再替换 */
const LEGACY_DEFAULT_NAMES = new Set([
  '云端工作区',
  '雲端工作區',
  'Cloud workspace',
  'Cloud-Arbeitsbereich',
  'クラウドワークスペース',
  '클라우드 워크스페이스',
])
const BACKUP_KEEP = 3
const BACKUP_RE = /^workspace\.db\.bak-v(\d+)-(\d{8}-\d{6})(?:-(\d+))?$/
const LIVE_TABLES = ['workspaces', 'sessions', 'skill_settings', 'custom_skills'] as const

export interface WorkspaceStartupNotice {
  kind: 'migrateFailed' | 'backupFailed' | 'corrupted'
  backup?: string
  detail?: string
}

class WorkspaceVersionError extends Error {}

function timestamp(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

function isCorruption(error: unknown) {
  return /SQLITE_CORRUPT|SQLITE_NOTADB|malformed|not a database/i.test(describeError(error))
}

function quoteSqlPath(path: string) {
  return `'${path.replace(/'/g, "''")}'`
}

function tableColumns(db: DatabaseSync, table: string): Set<string> {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>
  return new Set(rows.map((row) => row.name))
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string) {
  if (!tableColumns(db, table).has(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`)
  }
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
`

const ASSETS_SQL = `
  CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    bytes INTEGER NOT NULL,
    ref_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
`

const MIGRATIONS: ReadonlyArray<{ from: number; name: string; run: (db: DatabaseSync) => void }> = [
  {
    from: 0,
    name: 'baseline-columns',
    run: (db) => {
      ensureColumn(db, 'workspaces', 'pinned', 'pinned INTEGER NOT NULL DEFAULT 0')
      ensureColumn(db, 'workspaces', 'archived', 'archived INTEGER NOT NULL DEFAULT 0')
      ensureColumn(db, 'skill_settings', 'archive_json', "archive_json TEXT NOT NULL DEFAULT '{}'")
      ensureColumn(db, 'skill_settings', 'generation_json', "generation_json TEXT NOT NULL DEFAULT '{}'")
    },
  },
  {
    from: 1,
    name: 'assets-index',
    run: (db) => db.exec(ASSETS_SQL),
  },
  {
    from: 2,
    name: 'cloud-sync',
    run: (db) => {
      ensureColumn(db, 'workspaces', 'is_cloud', 'is_cloud INTEGER NOT NULL DEFAULT 0')
      ensureColumn(db, 'sessions', 'sync_state', "sync_state TEXT NOT NULL DEFAULT 'local'")
      ensureColumn(db, 'sessions', 'last_synced_at', 'last_synced_at INTEGER')
      ensureColumn(db, 'sessions', 'sync_remote_revision', 'sync_remote_revision INTEGER')
      db.exec(`
        CREATE TABLE IF NOT EXISTS sync_state (
          user_id TEXT PRIMARY KEY,
          cursor INTEGER NOT NULL DEFAULT 0,
          updated_at INTEGER NOT NULL
        );
      `)
    },
  },
  {
    from: 3,
    name: 'workspace-metadata-sync',
    run: (db) => {
      ensureColumn(db, 'workspaces', 'remote_id', 'remote_id TEXT')
      ensureColumn(db, 'workspaces', 'is_default', 'is_default INTEGER NOT NULL DEFAULT 0')
      ensureColumn(db, 'workspaces', 'updated_at', 'updated_at INTEGER')
      ensureColumn(db, 'workspaces', 'revision', 'revision INTEGER NOT NULL DEFAULT 0')
      ensureColumn(db, 'workspaces', 'sync_state', "sync_state TEXT NOT NULL DEFAULT 'local'")
      ensureColumn(db, 'workspaces', 'last_synced_at', 'last_synced_at INTEGER')
      ensureColumn(db, 'workspaces', 'sync_remote_revision', 'sync_remote_revision INTEGER')
      db.exec(`
        UPDATE workspaces
        SET remote_id = id
        WHERE remote_id IS NULL OR remote_id = '';
      `)
      if (tableColumns(db, 'workspaces').has('is_cloud')) {
        db.exec(`
          UPDATE workspaces
          SET remote_id = '${WORKSPACE_DEFAULT_ID}', is_default = 1
          WHERE is_cloud = 1;
        `)
      }
      db.exec(`
        UPDATE workspaces
        SET updated_at = COALESCE(updated_at, last_opened_at, created_at),
            sync_state = 'pending'
        WHERE updated_at IS NULL OR sync_state = 'local';
        CREATE UNIQUE INDEX IF NOT EXISTS idx_workspaces_remote ON workspaces(user_id, remote_id);
      `)
    },
  },
  {
    // 1070：智能体设置与运行记录（结构只增；ARC-07 其余表随策略批次升 v6）
    from: 4,
    name: 'agent-tables',
    run: (db) => {
      db.exec(`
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
      `)
    },
  },
]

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
  private workspaceColumns = new Set<string>()
  private sessionColumns = new Set<string>()
  private skillColumns = new Set<string>()
  private notice: WorkspaceStartupNotice | null = null

  constructor(userDataDir: string, keyProtector: WorkspaceKeyProtector) {
    mkdirSync(userDataDir, { recursive: true })
    this.userDataDir = userDataDir
    this.legacyDbPath = join(userDataDir, 'workspace.db')
    this.snapshot = new EncryptedWorkspaceSnapshot(userDataDir, keyProtector)
    this.assets = new WorkspaceAssets(join(userDataDir, 'thumbnails'), this.snapshot)
    this.assets.migrateAtRest()
    this.recoverInterruptedImport()
    this.db = this.openConnection()
    this.open()
    this.persist()
  }

  /** 清理临时文件，并把旧版明文备份/隔离库升级为加密容器。 */
  private recoverInterruptedImport() {
    for (const name of readdirSync(this.userDataDir)) {
      if (name.startsWith('workspace.db.') && name.endsWith('.tmp')) {
        rmSync(join(this.userDataDir, name), { force: true })
      }
      if (
        !this.snapshot.persistent ||
        !/^workspace\.db\.(?:bak-|corrupt-|pre-import-)/.test(name) ||
        name.endsWith('.enc')
      ) {
        continue
      }
      const source = join(this.userDataDir, name)
      const raw = readFileSync(source)
      if (this.snapshot.isSealedBlob(raw)) continue
      let payload: Uint8Array = raw
      try {
        const legacy = new DatabaseSync(source, { readOnly: true })
        payload = legacy.serialize()
        legacy.close()
      } catch {}
      try {
        this.snapshot.saveTo(`${source}.enc`, payload)
        rmSync(source, { force: true })
        rmSync(`${source}-wal`, { force: true })
        rmSync(`${source}-shm`, { force: true })
      } catch {
        // 加密备份失败时保留原文件，下一轮启动再重试；当前明文不删除。
      }
    }
    rmSync(join(this.userDataDir, 'workspace.db.importing'), { force: true })
  }

  private createMemoryDatabase(bytes?: Uint8Array): DatabaseSync {
    const db = new DatabaseSync(':memory:')
    if (bytes && bytes.byteLength > 0) db.deserialize(bytes)
    return db
  }

  private removeLegacyDatabaseFiles(): void {
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${this.legacyDbPath}${suffix}`, { force: true })
  }

  private persist(): void {
    this.snapshot.save(this.db.serialize())
  }

  consumeStartupNotice(): WorkspaceStartupNotice | null {
    const notice = this.notice
    this.notice = null
    return notice
  }

  private openConnection(): DatabaseSync {
    try {
      const stored = this.snapshot.load()
      if (stored) return this.createMemoryDatabase(stored)
      if (existsSync(this.legacyDbPath)) {
        const legacy = new DatabaseSync(this.legacyDbPath)
        const bytes = legacy.serialize()
        legacy.close()
        const migrated = this.createMemoryDatabase(bytes)
        this.snapshot.save(bytes)
        if (this.snapshot.persistent) this.removeLegacyDatabaseFiles()
        return migrated
      }
      const fresh = this.createMemoryDatabase()
      fresh.exec(BASELINE_SQL)
      this.writeVersion(fresh, SCHEMA_VERSION)
      this.snapshot.save(fresh.serialize())
      return fresh
    } catch {
      const backup = this.quarantineCorrupt()
      const fresh = this.createMemoryDatabase()
      fresh.exec(BASELINE_SQL)
      this.writeVersion(fresh, SCHEMA_VERSION)
      this.notice = { kind: 'corrupted', backup }
      return fresh
    }
  }

  private open() {
    try {
      const version = this.readVersion()
      if (version > SCHEMA_VERSION) throw new WorkspaceVersionError(tNative('workspace.versionAhead'))
      if (!this.hasTable('workspaces')) {
        this.db.exec(BASELINE_SQL)
        this.writeVersion(this.db, SCHEMA_VERSION)
      } else if (version < SCHEMA_VERSION) {
        this.upgrade(version)
      }
    } catch (error) {
      if (error instanceof WorkspaceVersionError) {
        try {
          this.db.close()
        } catch {}
        throw error
      }
      if (!isCorruption(error)) throw error
      try {
        this.db.close()
      } catch {}
      const backup = this.quarantineCorrupt()
      this.db = this.createMemoryDatabase()
      this.db.exec(BASELINE_SQL)
      this.writeVersion(this.db, SCHEMA_VERSION)
      this.notice = { kind: 'corrupted', backup }
      this.refreshColumns()
      return
    }
    this.refreshColumns()
  }

  private upgrade(from: number) {
    try {
      this.writeBackup(from)
    } catch (error) {
      this.notice = { kind: 'backupFailed', detail: describeError(error) }
      this.refreshColumns()
      return
    }
    let current = from
    try {
      this.db.exec('BEGIN IMMEDIATE')
      for (const migration of MIGRATIONS) {
        if (migration.from !== current) continue
        migration.run(this.db)
        current = migration.from + 1
        this.writeVersion(this.db, current)
      }
      if (current !== SCHEMA_VERSION) throw new Error(`迁移链缺少 ${current} 之后的一级`)
      this.db.exec('COMMIT')
    } catch (error) {
      try {
        this.db.exec('ROLLBACK')
      } catch {}
      this.notice = { kind: 'migrateFailed', detail: describeError(error) }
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

  private writeBackup(version: number) {
    const stamp = timestamp()
    const base = `workspace.db.bak-v${version}-${stamp}`
    let name = base
    let index = 2
    while (existsSync(join(this.userDataDir, name))) {
      name = `${base}-${index}`
      index += 1
    }
    this.snapshot.saveTo(join(this.userDataDir, name), this.db.serialize())
    this.pruneBackups()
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

  private pruneBackups() {
    const backups = readdirSync(this.userDataDir)
      .map((name) => ({ name, match: BACKUP_RE.exec(name) }))
      .filter((entry): entry is { name: string; match: RegExpExecArray } => Boolean(entry.match))
      .sort((left, right) => {
        const leftStamp = left.match[2]!
        const rightStamp = right.match[2]!
        if (leftStamp !== rightStamp) return rightStamp.localeCompare(leftStamp)
        return Number(right.match[3] ?? 1) - Number(left.match[3] ?? 1)
      })
    for (const stale of backups.slice(BACKUP_KEEP)) {
      rmSync(join(this.userDataDir, stale.name), { force: true })
    }
  }

  private verifyDatabase(probe: DatabaseSync): void {
    for (const table of LIVE_TABLES) {
      if (!this.hasTable(table, probe)) throw new Error(tNative('workspace.backupUnreadable'))
    }
  }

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

  private quarantineCorrupt(): string {
    const stamp = timestamp()
    const base = `workspace.db.corrupt-${stamp}`
    let name = base
    let index = 2
    while (existsSync(join(this.userDataDir, name))) {
      name = `${base}-${index}`
      index += 1
    }
    const target = join(this.userDataDir, name)
    try {
      if (existsSync(this.snapshot.dataFile)) renameSync(this.snapshot.dataFile, target)
      if (existsSync(this.legacyDbPath)) renameSync(this.legacyDbPath, `${target}.legacy`)
    } catch {
      throw new Error(tNative('workspace.corruptedUnmovable'))
    }
    return name
  }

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
    // 1090 I-07（R-07 / N-01）：锁定字段拒改写。断言只落这一处——`session-ipc.ts:15-21` 的 IPC 写入口
    // 与同步引擎的 store.put 都收敛到本函数，拦下的既是本机改写，也是其他设备推来的脏文档（fail closed，不静默采纳）。
    const storedMessages = parseJson<WorkspaceMessageDoc[]>(previous?.messages_json ?? null, [])
    if (assertSessionLock({ messages: storedMessages }, doc)) {
      throw new Error(tNative('workspace.sessionLocked'))
    }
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

  removeSession(id: string, userId: string): void {
    const now = Date.now()
    const sync = this.sessionColumns.has('sync_state') ? ", sync_state = 'pending'" : ''
    this.db
      .prepare(
        `UPDATE sessions SET deleted_at = ?, updated_at = ?, revision = revision + 1${sync}
         WHERE id = ? AND user_id = ?`,
      )
      .run(now, now, id, userId)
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

  private inspectArchive(source: string) {
    let probe: DatabaseSync
    try {
      probe = new DatabaseSync(source, { readOnly: true })
    } catch {
      throw new Error(tNative('workspace.importFailed'))
    }
    try {
      const version = this.readVersion(probe)
      if (version > SCHEMA_VERSION) throw new WorkspaceVersionError(tNative('workspace.versionAhead'))
      if (LIVE_TABLES.some((table) => !this.hasTable(table, probe))) {
        throw new Error(tNative('workspace.importFailed'))
      }
      return { version, sessions: this.countRows('sessions', probe), bytes: statSync(source).size }
    } finally {
      probe.close()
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
      candidate = this.createMemoryDatabase(new Uint8Array(readFileSync(source)))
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
      this.open()
      throw error
    }
    return {
      sessions: inspected.sessions,
      bytes: inspected.bytes,
      migrated: inspected.version < SCHEMA_VERSION,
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
    this.persist()
    this.db.close()
  }
}
