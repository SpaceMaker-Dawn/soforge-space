import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { HarnessAuditEntry } from '@soforge/harness-runtime'

/**
 * 落盘前的唯一脱敏点（1093 I-02 前置二）：密钥名单逐个替换，再剥控制字符、截断。
 * 长密钥优先，避免短密钥先替换后把长密钥切碎而残留片段。
 */
function cleanAuditValue(value: string, secrets: readonly string[]): string {
  let cleaned = value
  for (const secret of secrets) {
    if (secret) cleaned = cleaned.split(secret).join('[redacted]')
  }
  return cleaned.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 160)
}

/**
 * Harness 审计的 JSONL 追加写入器（B14 职责拆分：与 MCP 传输凭据存储分离）。
 *
 * 脱敏名单由 `secrets()` 现取（已配置的模型 apiKey + MCP token），避免持有存储引用；
 * 名单只用于 `split/join`，不回写、不打印。`confirmation`/`status`/`errorCode` 与
 * 文本字段走同一清洗管道——审计记录里没有「免检字段」。
 */
export class HarnessAuditStore {
  private readonly auditPath: string
  private readonly secrets: () => readonly string[]

  constructor(userDataPath: string, secrets: () => readonly string[]) {
    this.auditPath = join(userDataPath, 'harness-audit.jsonl')
    this.secrets = secrets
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
    const secrets = [...this.secrets()].filter((secret) => secret.length > 0).sort((left, right) => right.length - left.length)
    const clean = (value: string) => cleanAuditValue(value, secrets)
    const record: HarnessAuditEntry = {
      time: entry.time,
      client: clean(entry.client),
      tool: clean(entry.tool),
    }
    if (entry.skillId) record.skillId = clean(entry.skillId)
    if (entry.runId) record.runId = clean(entry.runId)
    if (entry.confirmation) record.confirmation = clean(entry.confirmation) as HarnessAuditEntry['confirmation']
    if (entry.status) record.status = clean(entry.status) as HarnessAuditEntry['status']
    if (entry.errorCode) record.errorCode = clean(entry.errorCode) as HarnessAuditEntry['errorCode']
    appendFileSync(this.auditPath, `${JSON.stringify(record)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    })
  }
}
