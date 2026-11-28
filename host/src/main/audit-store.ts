import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { HarnessAuditEntry } from '@spaceforge/harness-runtime'

function cleanAuditValue(value: string, token: string): string {
  return value.split(token).join('[redacted]').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 160)
}

/**
 * Harness 审计的 JSONL 追加写入器（B14 职责拆分：与 MCP 传输凭据存储分离）。
 * 脱敏依赖 MCP token，经 token() 回调现取，避免持有传输存储的引用。
 */
export class HarnessAuditStore {
  private readonly auditPath: string
  private readonly token: () => string

  constructor(userDataPath: string, token: () => string) {
    this.auditPath = join(userDataPath, 'harness-audit.jsonl')
    this.token = token
    mkdirSync(userDataPath, { recursive: true })
  }

  audit(entry: HarnessAuditEntry): void {
    try {
      this.auditRequired(entry)
    } catch {
      console.error('Harness audit write failed')
    }
  }

  auditRequired(entry: HarnessAuditEntry): void {
    const token = this.token()
    const clean = (value: string) => cleanAuditValue(value, token)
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
}
