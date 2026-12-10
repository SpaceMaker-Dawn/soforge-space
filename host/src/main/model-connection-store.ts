import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  DEFAULT_MODEL_PROTOCOL,
  MODEL_CONNECTION_LIMITS,
  normalizeModelConnectionInput,
  type ModelConnectionInput,
  type ModelConnectionPublic,
  type ModelProtocol,
} from '@soforge/harness-protocol'
import type { WorkspaceKeyProtector } from './workspace-snapshot'

export const MODEL_CONNECTIONS_FILE = 'models.bin'

const STORE_VERSION = 1

export interface StoredModelConnection {
  id: string
  name: string
  protocol: ModelProtocol
  baseUrl: string
  model: string
  apiKey: string
  createdAt: number
  updatedAt: number
}

interface StoredModelState {
  version: number
  activeId: string | null
  connections: StoredModelConnection[]
}

export interface ModelConnectionSnapshot {
  connections: ModelConnectionPublic[]
  activeId: string | null
  persisted: boolean
}

function emptyState(): StoredModelState {
  return { version: STORE_VERSION, activeId: null, connections: [] }
}

function toPublic(connection: StoredModelConnection): ModelConnectionPublic {
  const { apiKey: _apiKey, ...rest } = connection
  return { ...rest, hasKey: connection.apiKey.length > 0 }
}

function timestampOf(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback
}

function parseStoredConnection(value: unknown): StoredModelConnection | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const id = typeof record.id === 'string' ? record.id.trim() : ''
  if (!id || id.length > 100) return null
  let input: ModelConnectionInput
  try {
    input = normalizeModelConnectionInput(record)
  } catch {
    return null
  }
  const apiKey = typeof record.apiKey === 'string'
    ? record.apiKey.trim().slice(0, MODEL_CONNECTION_LIMITS.apiKey)
    : ''
  const createdAt = timestampOf(record.createdAt, Date.now())
  const updatedAt = timestampOf(record.updatedAt, createdAt)
  return {
    id,
    name: input.name,
    protocol: input.protocol ?? DEFAULT_MODEL_PROTOCOL,
    baseUrl: input.baseUrl,
    model: input.model,
    apiKey,
    createdAt,
    updatedAt,
  }
}

function parseStoredState(value: unknown): StoredModelState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyState()
  const record = value as Record<string, unknown>
  const raw = Array.isArray(record.connections) ? record.connections : []
  const connections: StoredModelConnection[] = []
  for (const item of raw) {
    if (connections.length >= MODEL_CONNECTION_LIMITS.maxConnections) break
    const parsed = parseStoredConnection(item)
    if (parsed) connections.push(parsed)
  }
  const activeCandidate = typeof record.activeId === 'string' ? record.activeId : null
  const activeId = activeCandidate && connections.some((item) => item.id === activeCandidate)
    ? activeCandidate
    : null
  return { version: STORE_VERSION, activeId, connections }
}

/**
 * 模型连接的加密持久化：整份清单（含密钥）以系统安全存储加密后写入
 * `userData/models.bin`；安全存储不可用时只保留内存态，绝不写明文。
 */
export class ModelConnectionStore {
  readonly file: string
  private readonly protector: WorkspaceKeyProtector
  private loaded = false
  private available = false
  private writeFailed = false
  private state: StoredModelState = emptyState()

  constructor(userDataDir: string, protector: WorkspaceKeyProtector) {
    this.file = join(userDataDir, MODEL_CONNECTIONS_FILE)
    this.protector = protector
  }

  private ensureLoaded(): void {
    if (this.loaded) return
    this.loaded = true
    this.available = this.protector.available()
    if (!this.available || !existsSync(this.file)) return
    try {
      const parsed = JSON.parse(this.protector.open(readFileSync(this.file, 'utf8'))) as unknown
      this.state = parseStoredState(parsed)
    } catch {
      // 不输出异常内容：解析错误消息可能携带文件片段（含密钥）
      console.warn(`[models] ${this.file} 无法解密或解析，按空清单启动`)
      this.state = emptyState()
    }
  }

  get persisted(): boolean {
    this.ensureLoaded()
    return this.available && !this.writeFailed
  }

  snapshot(): ModelConnectionSnapshot {
    this.ensureLoaded()
    return {
      connections: this.state.connections.map(toPublic),
      activeId: this.state.activeId,
      persisted: this.available && !this.writeFailed,
    }
  }

  find(id: string): StoredModelConnection | null {
    this.ensureLoaded()
    return this.state.connections.find((item) => item.id === id) ?? null
  }

  /**
   * 审计脱敏名单（1093 I-02 前置二）：全部已配置的连接密钥，只读、永不打印。
   * `apiKey` 为空串的条目在归一化时不入库，这里再滤一次，防止空串参与 `split/join`。
   */
  secretApiKeys(): string[] {
    this.ensureLoaded()
    return this.state.connections
      .map((item) => item.apiKey)
      .filter((key) => key.length > 0)
  }

  active(): StoredModelConnection | null {
    this.ensureLoaded()
    if (!this.state.activeId) return null
    return this.state.connections.find((item) => item.id === this.state.activeId) ?? null
  }

  save(input: ModelConnectionInput): ModelConnectionPublic {
    this.ensureLoaded()
    const normalized = normalizeModelConnectionInput(input)
    const index = normalized.id
      ? this.state.connections.findIndex((item) => item.id === normalized.id)
      : -1
    if (normalized.id && index < 0) throw new Error('模型连接不存在')
    if (index < 0 && this.state.connections.length >= MODEL_CONNECTION_LIMITS.maxConnections) {
      throw new Error(`最多添加 ${MODEL_CONNECTION_LIMITS.maxConnections} 个模型连接`)
    }
    const existing = index >= 0 ? this.state.connections[index] : null
    const now = Date.now()
    const apiKey = normalized.clearKey
      ? ''
      : normalized.apiKey !== undefined
        ? normalized.apiKey
        : existing?.apiKey ?? ''
    const connection: StoredModelConnection = {
      id: existing?.id ?? randomUUID(),
      name: normalized.name,
      protocol: normalized.protocol ?? DEFAULT_MODEL_PROTOCOL,
      baseUrl: normalized.baseUrl,
      model: normalized.model,
      apiKey,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    if (existing) this.state.connections[index] = connection
    else this.state.connections.push(connection)
    if (!existing && this.state.activeId === null) this.state.activeId = connection.id
    this.persist()
    return toPublic(connection)
  }

  remove(id: string): void {
    this.ensureLoaded()
    const index = this.state.connections.findIndex((item) => item.id === id)
    if (index < 0) throw new Error('模型连接不存在')
    this.state.connections.splice(index, 1)
    if (this.state.activeId === id) this.state.activeId = null
    this.persist()
  }

  activate(id: string | null): void {
    this.ensureLoaded()
    if (id !== null && !this.state.connections.some((item) => item.id === id)) {
      throw new Error('模型连接不存在')
    }
    this.state.activeId = id
    this.persist()
  }

  private persist(): void {
    this.available = this.protector.available()
    if (!this.available) return
    try {
      const sealed = this.protector.seal(JSON.stringify(this.state))
      mkdirSync(dirname(this.file), { recursive: true })
      const temp = `${this.file}.tmp`
      try {
        writeFileSync(temp, sealed, { mode: 0o600 })
        renameSync(temp, this.file)
      } catch {
        writeFileSync(this.file, sealed, { mode: 0o600 })
      }
      this.writeFailed = false
    } catch {
      this.writeFailed = true
      console.warn(`[models] 模型连接无法写入 ${this.file}，改动仅本次运行有效`)
    }
  }
}
