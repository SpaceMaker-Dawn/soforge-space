import { randomBytes } from 'node:crypto'
import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import {
  HARNESS_PROTOCOL_VERSIONS,
  type HarnessAuditEntry,
} from '@spaceforge/harness-runtime'

interface HarnessConfig {
  version: 1
  endpoint: string
  token: string
  protocolVersions: readonly string[]
}

function cleanAuditValue(value: string, token: string): string {
  return value.split(token).join('[redacted]').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 160)
}

export class HarnessStore {
  readonly token: string
  readonly preferredPort: number

  private readonly directory: string
  private readonly configPath: string
  private readonly auditPath: string
  private endpointUrl: string

  constructor(userDataPath: string) {
    this.directory = userDataPath
    this.configPath = join(userDataPath, 'harness.json')
    this.auditPath = join(userDataPath, 'harness-audit.jsonl')
    mkdirSync(userDataPath, { recursive: true })

    const stored = this.read()
    this.token = stored?.token ?? randomBytes(32).toString('base64url')
    this.endpointUrl = stored?.endpoint ?? 'http://127.0.0.1:0/mcp'
    this.preferredPort = this.portOf(this.endpointUrl)
    if (!stored) this.write()
  }

  endpoint(port: number): string {
    return `http://127.0.0.1:${port}/mcp`
  }

  updatePort(port: number): void {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('Invalid harness port')
    }
    this.endpointUrl = this.endpoint(port)
    this.write()
  }

  audit(entry: HarnessAuditEntry): void {
    try {
      this.auditRequired(entry)
    } catch {
      console.error('Harness audit write failed')
    }
  }

  auditRequired(entry: HarnessAuditEntry): void {
    const clean = (value: string) => cleanAuditValue(value, this.token)
    const record: HarnessAuditEntry = {
      time: entry.time,
      client: clean(entry.client),
      tool: clean(entry.tool),
    }
    if (entry.skillId) record.skillId = clean(entry.skillId)
    if (entry.runId) record.runId = clean(entry.runId)
    if (entry.confirmation) record.confirmation = entry.confirmation
    if (entry.status) record.status = entry.status
    if (entry.errorCode) record.errorCode = entry.errorCode
    appendFileSync(this.auditPath, `${JSON.stringify(record)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    })
  }

  private read(): HarnessConfig | null {
    try {
      const value = JSON.parse(readFileSync(this.configPath, 'utf8')) as Partial<HarnessConfig>
      if (
        value.version !== 1 ||
        typeof value.token !== 'string' ||
        value.token.length < 32 ||
        typeof value.endpoint !== 'string'
      ) {
        return null
      }
      const url = new URL(value.endpoint)
      if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.pathname !== '/mcp') {
        return null
      }
      return {
        version: 1,
        endpoint: value.endpoint,
        token: value.token,
        protocolVersions: HARNESS_PROTOCOL_VERSIONS,
      }
    } catch {
      return null
    }
  }

  private write(): void {
    const config: HarnessConfig = {
      version: 1,
      endpoint: this.endpointUrl,
      token: this.token,
      protocolVersions: HARNESS_PROTOCOL_VERSIONS,
    }
    const temporary = join(this.directory, `.harness-${process.pid}-${randomBytes(6).toString('hex')}.tmp`)
    writeFileSync(temporary, `${JSON.stringify(config, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    })
    renameSync(temporary, this.configPath)
  }

  private portOf(endpoint: string): number {
    try {
      const port = Number(new URL(endpoint).port)
      return Number.isInteger(port) && port > 0 ? port : 0
    } catch {
      return 0
    }
  }
}
