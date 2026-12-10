// 1097 第 33 轮 · auth-tier-prefs.ts 锚位审计（工单第 4 项：数清有多少枚锚因本批插入而漂）
// 用法：node docs/test-evidence/1097-accept-r33/scripts/e33-05-anchor-audit.mjs
// 三层读数：① git diff hunk 头算「累计位移」 ② 每条锚在 HEAD 与现值下同行的内容对照 ③ 文档该句引号里的标识符是否仍在被引区间内命中
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('../../../..', import.meta.url)))
const TARGET = 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts'
const DOCS = [
  'docs/test-report.md',
  'docs/CONTRACTS.md',
  'AGENTS.md',
  'docs/02-需求/1097-授权控制交互/1097-授权控制交互-需求清单.md',
  'docs/02-需求/1097-授权控制交互/1097-授权控制交互-实施方案.md',
  'docs/02-需求/1097-授权控制交互/1097-授权控制交互-前端对接文档.md',
  'docs/02-需求/1097-授权控制交互/1097-授权控制交互-方案验收.md',
  'docs/02-需求/1097-授权控制交互/1097-授权控制交互-方案评估.md',
  'docs/test-evidence/1097-accept/r19-verdict.md',
  'docs/test-evidence/1097-accept-r26/r26-verdict.md',
  'docs/test-evidence/1097-accept-r28/r28-verdict.md',
  'docs/test-evidence/1097-accept-r33/d33-05-change-manifest.md',
]

const ref = (rel) => readFileSync(resolve(ROOT, rel), 'utf8')
const cur = ref(TARGET).split(/\r?\n/)
const head = execFileSync('git', ['show', 'HEAD:' + TARGET], { cwd: ROOT, encoding: 'utf8' }).split(/\r?\n/)
console.log(`TARGET=${TARGET}  HEAD 行数 ${head.length - (head.at(-1) === '' ? 1 : 0)}  现值 ${cur.length - (cur.at(-1) === '' ? 1 : 0)}`)

// ① hunk 头 → 累计位移表
const diff = execFileSync('git', ['diff', '-U0', '--', TARGET], { cwd: ROOT, encoding: 'utf8' })
const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => ({
  a: Number(m[1]), b: Number(m[2] ?? 1), c: Number(m[3]), d: Number(m[4] ?? 1),
}))
console.log(`\n== hunk 头（${hunks.length} 处）==`)
const HUNK_TOUCHED = new Set()
let shift = 0
const shiftAt = new Map()
for (const h of hunks) {
  const net = h.d - h.b
  console.log(`  -${h.a},${h.b} +${h.c},${h.d}  net ${net >= 0 ? '+' : ''}${net}  进入位移 ${shift} → 离开 ${shift + net}`)
  shiftAt.set(h.a, shift)
  for (let l = h.a; h.b > 0 && l < h.a + h.b; l++) HUNK_TOUCHED.add(l) // b===0 是纯插入，不占用旧行号
  shift += net
}
console.log(`累计位移：${shift} 行（>0 表示该点之后所有行号整体上移）`)
const lastZero = Math.max(...[...shiftAt.keys()].filter((k) => shiftAt.get(k) === 0), 0)
console.log(`位移为 0 的最大锚起点（按 hunk 起点推断）：${lastZero}；首个非零位移 hunk 起点：${hunks.find((h) => h.d - h.b !== 0)?.a ?? '无'}`)

// ② + ③ 文档锚清单
const HITS = []
const seen = new Map()
for (const doc of DOCS) {
  let text
  try {
    text = ref(doc)
  } catch {
    console.log(`\n(跳过 ${doc}：文件不存在)`)
    continue
  }
  const lines = text.split(/\r?\n/)
  lines.forEach((lineText, i) => {
    if (!lineText.includes('auth-tier-prefs.ts:')) return
    for (const m of lineText.matchAll(/auth-tier-prefs\.ts:(\d+)(?:-(\d+))?/g)) {
      const a = Number(m[1])
      const b = Number(m[2] ?? a)
      const key = `${doc}:${i + 1} → :${a}${m[2] ? '-' + b : ''}`
      if (seen.has(key)) continue
      seen.set(key, true)
      const quoted = [...lineText.matchAll(/`([A-Za-z_$][\w$().:,'\- <>=]{2,60})`/g)].map((x) => x[1])
      const range = cur.slice(a - 1, b).join('\n')
      const headRange = head.slice(a - 1, b).join('\n')
      const missing = quoted.filter((q) => {
        const token = q.replace(/[();]+$/g, '').split(/\s*(?:→|=>|,)\s*/)[0]
        if (token.length < 4) return false
        return !range.includes(token)
      })
      const sameBytes = range === headRange
      HITS.push({ doc, line: i + 1, a, b, sameBytes, missing, quoted: quoted.length })
      console.log(`\n[${doc}:${i + 1}] 锚 :${a}${m[2] ? '-' + b : ''}  ${sameBytes ? '同行内容未变' : '同行内容已变'}  反引号命中 ${quoted.length - missing.length}/${quoted.length}${missing.length ? '  未命中=' + JSON.stringify(missing).slice(0, 120) : ''}`)
      console.log(`  现值: ${range.replace(/\s+/g, ' ').slice(0, 150)}`)
      if (!sameBytes) console.log(`  HEAD: ${headRange.replace(/\s+/g, ' ').slice(0, 150)}`)
    }
  })
}
console.log(`\n锚条数合计（去重后按 文档:行 → 锚 计）：${seen.size}`)
const drift = [...seen.keys()].filter((k) => {
  const a = Number(k.match(/:(\d+)(?:-\d+)?$/)?.[1] ?? 0)
  return a > 219
})
console.log(`起点 > 219 的锚（落在我方插入区之后）：${drift.length}`)
for (const d of drift) console.log('  ' + d)

// ④ 汇总：按文档计数 + 「同行内容已变」清单（行号未漂，但所指句子被我同句改写，语义须复核）
console.log('\n== 汇总 ==')
const byDoc = new Map()
for (const h of HITS) byDoc.set(h.doc, (byDoc.get(h.doc) ?? 0) + 1)
for (const [d, n] of byDoc) console.log(`  ${d} = ${n} 枚`)
console.log(`  合计 ${HITS.length} 枚`)
const changed = HITS.filter((h) => !h.sameBytes)
console.log(`\n行号未漂但「同行内容已变」的锚：${changed.length} 枚`)
for (const h of changed) console.log(`  ${h.doc}:${h.line} → :${h.a}${h.b !== h.a ? '-' + h.b : ''}`)
console.log(`\n锚起点落在本批改写过的行集合内的：${HITS.filter((h) => HUNK_TOUCHED.has(h.a)).length} 枚`)
for (const h of HITS.filter((r) => HUNK_TOUCHED.has(r.a))) console.log(`  ${h.doc}:${h.line} → :${h.a}（该 hunk 为等行改写）`)
