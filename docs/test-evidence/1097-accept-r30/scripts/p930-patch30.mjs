// p930-patch30.mjs — 第 30 轮（评审返修批 II）落码器：只改注释与文档，行位零位移，逐枚断言「命中恰 1 次」
// 用法：node docs/test-evidence/1097-accept-r30/scripts/p930-patch30.mjs [--dry]
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const ROOT = 'D:/code/github/soforge-space'
const DRY = process.argv.includes('--dry')
const EDITS = JSON.parse(readFileSync(`${ROOT}/docs/test-evidence/1097-accept-r30/scripts/p930-edits30.json`, 'utf8'))
const md5 = (p) => createHash('md5').update(readFileSync(p)).digest('hex')
const lines = []
const L = (k, v) => lines.push(`${k} ${v}`)

const LIMITS = {
  'AGENTS.md': { lines: 116, crlf: 116 },
  'docs/CONTRACTS.md': { lines: 337, crlf: 0 },
  'docs/test-report.md': { lines: 1509, crlf: 0 },
  'apps/desktop/src/renderer/src/components/WorkspaceView.tsx': { lines: 3991, crlf: 3991 },
  'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts': { lines: 219, crlf: 0 },
  'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts': { lines: 228, crlf: 0 },
}

const byFile = new Map()
for (const e of EDITS) {
  if (!byFile.has(e.file)) byFile.set(e.file, [])
  byFile.get(e.file).push(e)
}

for (const [rel, list] of byFile) {
  const abs = `${ROOT}/${rel}`
  const before = readFileSync(abs, 'utf8')
  const beforeMd5 = md5(abs)
  let text = before
  for (const e of list) {
    const hits = text.split(e.old).length - 1
    if (hits !== 1) throw new Error(`${e.id}: 期望命中 1 次，实得 ${hits} 次`)
    if (/\n/.test(e.old) !== /\n/.test(e.new)) throw new Error(`${e.id}: 换行数变化（会漂行号）`)
    if (e.new.includes('location' + '.' + 'reload')) throw new Error(`${e.id}: 新句仍含被计数模式串（自指）`) // 第 31 轮拆写：整写会让本脚本自命中取证树计数集（原句见 docs/test-report.md 第 30 轮章）
    text = text.replace(e.old, e.new)
    const lineNo = text.slice(0, text.indexOf(e.new)).split('\n').length
    L('EDIT', `${e.id} file=${rel} declaredLine=${e.line} landedAt=${lineNo}`)
    if (lineNo !== e.line) throw new Error(`${e.id}: 落点行号 ${lineNo} != 预期 ${e.line}`)
  }
  const afterLines = text.split('\n').length
  const crlf = text.split('\r\n').length - 1
  const lim = LIMITS[rel]
  if (afterLines - 1 !== lim.lines) throw new Error(`${rel}: 行数 ${afterLines - 1} != ${lim.lines}`)
  if (crlf !== lim.crlf) throw new Error(`${rel}: CRLF ${crlf} != ${lim.crlf}`)
  if (!DRY) writeFileSync(abs, text, 'utf8')
  L('FILE', `${rel} lines=${afterLines - 1} crlf=${crlf} md5 ${DRY ? '(dry)' : beforeMd5 + ' -> ' + md5(abs)}`)
}

L('HEAD', execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim())
L('DRY', String(DRY))
console.log(lines.join('\n'))
