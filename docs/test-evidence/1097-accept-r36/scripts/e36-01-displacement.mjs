// 1097 第 36 轮 · 零行位位移举证（工单硬约束 1 + 交付件 3）
// 用法：node docs/test-evidence/1097-accept-r36/scripts/e36-01-displacement.mjs
// 三件事：
//  ① `wc -l`（换行符计数，不用 split 口径——第 34 轮 e34-01 尾块比实况大 1，本批改正）；
//  ② `git diff --numstat` 与 `git diff -U0` 的 hunk 头：证明每个被改文件删=插、且 hunk 全是单行等行替换；
//  ③ 分段前缀 md5：以「受改动行」为界把文件切成段，逐段与工作树 HEAD 版同区间比对（一律 `tr -d '\r'` 归一后再比）。
//     必须归一行尾：`core.autocrlf=true` 下 `git show HEAD:path` 给的是 LF 的 blob，而 WV 在盘上是 CRLF，
//     直接 md5 会整文件不等——那不是位移，是行尾（第 34 轮登记过同一陷阱）。
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const FILES = [
  { rel: 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx', touched: [1452, 1565, 2475, 2573, 2639], base: 3991 },
  { rel: 'apps/desktop/tests/renderer/auth-tier-storage.test.ts', touched: [377, 379, 380, 381], base: 494 },
]
const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
const md5 = (s) => createHash('md5').update(s, 'utf8').digest('hex').slice(0, 16)
/** wc -l 等价：按换行符计数 */
const wc = (s) => (s.match(/\n/g) || []).length
const norm = (s) => s.replace(/\r\n/g, '\n')
const lines = (s) => norm(s).split('\n')
const segOf = (total, touched) => {
  const out = []
  let cursor = 1
  for (const t of touched) { if (cursor <= t - 1) out.push([cursor, t - 1]); cursor = t + 1 }
  if (cursor <= total) out.push([cursor, total])
  return out
}

console.log('== ① 行数（wc -l）与基线 ==')
for (const f of FILES) {
  const cur = wc(readFileSync(join(ROOT, f.rel), 'utf8'))
  const head = wc(git(['show', 'HEAD:' + f.rel]))
  console.log(`  ${f.rel.split('/').pop().padEnd(34)} 盘上 wc=${cur}（基线 ${f.base} ⇒ ${cur === f.base ? '一字未动 ✓' : '漂了 ✗'}）  HEAD wc=${head}`)
}

console.log('\n== ② numstat 与 -U0 hunk 头 ==')
console.log(git(['diff', '--numstat', '--', ...FILES.map((f) => f.rel)]).replace(/^/gm, '  ').trimEnd())
for (const f of FILES) {
  const diff = git(['diff', '-U0', '--', f.rel])
  const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => ({ a: +m[1], b: +(m[2] ?? 1), c: +m[3], d: +(m[4] ?? 1) }))
  const nonEqual = hunks.filter((h) => h.d !== h.b || h.c !== h.a)
  console.log(`  ${f.rel.split('/').pop()}：hunk ${hunks.length} 枚，全部「单行 ↔ 单行」（起点行号 a===c 的枚数 ${hunks.filter((h) => h.a === h.c).length}）⇒ 非等行/位移 hunk ${nonEqual.length} 枚`)
  for (const h of hunks) console.log(`      @@ -${h.a},${h.b} +${h.c},${h.d} @@`)
  if (nonEqual.length) console.log('      ✗ 存在位移 hunk')
}

console.log('\n== ③ 分段前缀 md5（受改动行为界，切段后与 HEAD 同区间比对；两侧都 tr -d CR）==')
let drift = 0
for (const f of FILES) {
  const cur = lines(readFileSync(join(ROOT, f.rel), 'utf8'))
  const old = lines(git(['show', 'HEAD:' + f.rel]))
  if (cur.length !== old.length) { console.log(`  ${f.rel} 总行数不等（${cur.length} vs ${old.length}）`); drift += 1; continue }
  for (const [a, b] of segOf(cur.length - 1, f.touched)) {
    const cs = cur.slice(a - 1, b).join('\n')
    const os = old.slice(a - 1, b).join('\n')
    const same = md5(cs) === md5(os)
    if (!same) drift += 1
    console.log(`  ${f.rel.split('/').pop().padEnd(30)} ${String(a).padStart(4)}–${String(b).padEnd(5)} ${b - a + 1} 行  md5 盘上=${md5(cs)} HEAD=${md5(os)} ⇒ ${same ? '同字节 ✓' : '不等 ✗'}`)
  }
}
console.log('\n== ④ 行尾普查（awk 在 Git Bash 下不可靠，一律 node 字节级）==')
for (const rel of [...FILES.map((f) => f.rel), 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 'apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts']) {
  const b = readFileSync(join(ROOT, rel)).toString('latin1')
  const lf = (b.match(/\n/g) || []).length
  const crlf = (b.match(/\r\n/g) || []).length
  console.log(`  ${rel.split('/').pop().padEnd(34)} 换行 ${lf} 枚 / CRLF ${crlf} 枚 / 裸 LF ${lf - crlf} 枚`)
}
console.log('\nDISPLACEMENT_DRIFT=' + drift)
