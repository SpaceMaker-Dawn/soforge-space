// 1097 第 36 轮 · N-4 同族锁补齐的零行位位移举证（e36-07-displacement）
// 口径（沿 e36-06）：行数一律 `wc -l`；分段前缀 md5 两侧先去 CR；行尾普查用 node 字节级；
//       `-U0` 单行 hunk 头会省略 `,1`（e36-06 首版在此误判，已按缺省 '1' 处理）；
//       本批另加一段：生产源与 HEAD 内容同值（两侧去 CR）+ `git diff --name-only` 判未改，双证「只动测试件」这条硬约束。
//       首版在此用 Buffer.compare 逐字节比，被 autocrlf 的 CRLF↔LF 差异假报「被改动」（e36-06 同类误判的第二枚），已改。
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const R = 'apps/desktop/src/renderer/src'
const FILES = {
  'apps/desktop/tests/renderer/auth-tier-storage.test.ts': [84],
  'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts': [43],
  'apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts': [62],
  'apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx': [507, 508, 509, 699],
}
const PROD = [
  `${R}/components/WorkspaceView.tsx`,
  `${R}/App.tsx`,
  `${R}/services/auth-tier-prefs.ts`,
  `${R}/components/workspace/AuthTierChip.tsx`,
  `${R}/components/workspace/AuthTierMenu.tsx`,
  `${R}/components/settings/SettingsAuthTierSection.tsx`,
  `${R}/components/WorkspaceComposer.tsx`,
  `${R}/services/agents.ts`,
  `${R}/workspace/authTiers.ts`,
  `${R}/workspace/authTier.ts`,
  'apps/desktop/src/renderer/index.html',
]
const seg = (lines, from, to) => lines.slice(from - 1, to).join('\n') + '\n'
const h = (s) => createHash('md5').update(Buffer.from(s.replace(/\r/g, ''), 'utf8')).digest('hex').slice(0, 16)
const git = (args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }).stdout
const wc = (rel) => Number(spawnSync('wc', ['-l', rel], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().split(/\s+/)[0])
let drift = 0

console.log('== ① `wc -l` 行数：盘上 vs HEAD ==')
for (const rel of Object.keys(FILES)) {
  const headText = git(['show', 'HEAD:' + rel]).replace(/\r/g, '')
  const headWc = headText.split('\n').length - (headText.endsWith('\n') ? 1 : 0)
  const disk = wc(rel)
  const ok = disk === headWc
  console.log('  ' + rel.split('/').pop().padEnd(44) + ' 盘上 ' + disk + ' / HEAD ' + headWc + ' ⇒ ' + (ok ? '同值 ✓' : '漂了 ✗'))
  if (!ok) drift += 1
}

console.log('\n== ② numstat（删=插）与 -U0 hunk 头 ==')
for (const line of git(['diff', '--numstat']).trim().split('\n').filter(Boolean)) console.log('  ' + line)
for (const rel of Object.keys(FILES)) {
  const raw = git(['diff', '-U0', '--', rel]).split(/\r?\n/).filter((l) => l.startsWith('@@'))
  const heads = raw.map((l) => {
    const m = l.match(/@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/)
    if (!m) return { text: l.slice(0, 34), ok: false }
    const a = m[1], ac = m[2] || '1', b = m[3], bc = m[4] || '1'
    return { text: '-' + a + ',' + ac + ' -> +' + b + ',' + bc, ok: ac === bc && a === b }
  })
  const equal = heads.filter((x) => x.ok).length
  console.log('  ' + rel.split('/').pop().padEnd(44) + ' hunk ' + heads.length + ' 枚 [' + (heads.map((x) => x.text).join('  ') || '无改动') + '] ⇒ 同位等行 hunk ' + equal + ' 枚' + (heads.length === equal ? ' ✓' : '（有非等行/位移 hunk ✗）') + '〔相邻多枚改动会被 git 并成一枚 `,3` 块：起行相同且删=插 ⇒ 仍是零位移〕')
  if (heads.length !== equal) drift += 1
}

console.log('\n== ③ 分段前缀 md5（按受改动行切段，与 HEAD 同区间比对；两侧去 CR）==')
for (const [rel, changed] of Object.entries(FILES)) {
  const disk = readFileSync(join(ROOT, rel), 'utf8').replace(/\r/g, '').split('\n')
  const head = git(['show', 'HEAD:' + rel]).replace(/\r/g, '').split('\n')
  const nLines = disk.length - (disk[disk.length - 1] === '' ? 1 : 0)
  if (disk.length !== head.length) { console.log('  行数不一致 ✗ ' + rel); drift += 1 }
  const marks = [0, ...changed, nLines + 1]
  for (let i = 0; i < marks.length - 1; i++) {
    const from = i === 0 ? 1 : marks[i] + 1
    const to = i === marks.length - 2 ? nLines : marks[i + 1] - 1
    if (from > to) continue
    const a = h(seg(disk, from, to)), b = h(seg(head, from, to))
    const ok = a === b
    console.log('  ' + rel.split('/').pop().padEnd(42) + ' ' + String(from).padStart(4) + '–' + String(to).padEnd(5) + (to - from + 1) + ' 行  盘上=' + a + ' HEAD=' + b + ' ⇒ ' + (ok ? '同字节 ✓' : '漂 ✗'))
    if (!ok) drift += 1
  }
}

console.log('\n== ④ 行尾普查（node 字节级）==')
for (const rel of Object.keys(FILES)) {
  const b = readFileSync(join(ROOT, rel))
  let crlf = 0, lf = 0
  for (let i = 0; i < b.length; i++) if (b[i] === 10) { if (i > 0 && b[i - 1] === 13) crlf++; else lf++ }
  console.log('  ' + rel.split('/').pop().padEnd(44) + ' 换行 ' + (crlf + lf) + ' / CRLF ' + crlf + ' / 裸 LF ' + lf)
}

console.log('\n== ⑤ 生产源与 HEAD 内容同值（去 CR 比对 + git 判未改；本批只应动测试件）==')
// 陷阱登记：本仓 core.autocrlf=true，`git show HEAD:<file>` 给 LF blob、盘上是 CRLF ⇒ 逐字节 Buffer.compare 必然不等，
//   那是「换行符口径差」不是「被改动」。故两侧先去 CR 再比内容，并另用 `git diff --name-only HEAD` 做独立第二证（它按归一后比对）。
const prodDirty = new Set(git(['diff', '--name-only', 'HEAD', '--', ...PROD]).trim().split('\n').filter(Boolean))
for (const rel of PROD) {
  const r = spawnSync('git', ['show', 'HEAD:' + rel], { cwd: ROOT, encoding: 'utf8' })
  const diskText = readFileSync(join(ROOT, rel), 'utf8')
  const same = r.status === 0 && r.stdout.replace(/\r/g, '') === diskText.replace(/\r/g, '')
  const clean = !prodDirty.has(rel)
  console.log('  ' + rel.split('/').pop().padEnd(34) + ' 盘上 md5(32)=' + createHash('md5').update(readFileSync(join(ROOT, rel))).digest('hex') + ' 去CR md5(16)=' + h(diskText) + ' wc=' + wc(rel) + ' 去 CR 后与 HEAD 同内容=' + (same ? '✓' : '✗') + ' git 判未改=' + (clean ? '✓' : '✗') + (diskText.includes('\r\n') ? '（盘上 CRLF，与 blob LF 的字节差属 autocrlf）' : ''))
  if (!same || !clean) drift += 1
}

console.log('\n== ⑥ 本批四枚读侧行的实际改法（盘上现值逐字）==')
for (const [rel, changed] of Object.entries(FILES)) {
  const disk = readFileSync(join(ROOT, rel), 'utf8').replace(/\r/g, '').split('\n')
  for (const n of changed) console.log('  ' + rel.split('/').pop() + ':' + n + ' ⇒ ' + disk[n - 1].trim().slice(0, 118) + ' …〔长 ' + disk[n - 1].length + ' 字符〕')
}

console.log('\n== ⑦ 全仓改动面（本批只应见四枚 ` M` 测试件 + 未跟踪取证目录）==')
console.log(spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map((l) => '  ' + l).join('\n'))
console.log('  〔另注：本批对既有注释行零改动——`auth-tier-storage.test.ts:377/:380/:381`、`:86-112`/`:93-99` 等自陈锚号未漂；`⑤ 段`的盘上 md5 与 `e36-07-comment-blind.out` 的 FINAL 读数同为交叉证〕')
console.log('\nDISPLACEMENT_DRIFT=' + drift)
