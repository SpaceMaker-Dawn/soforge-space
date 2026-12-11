// 1097 第 36 轮 · N-1/N-4 加固批的零行位位移举证（e36-06）
// 口径：行数一律 `wc -l`（split(/\r?\n/).length 会比 wc 大 1，r34 已登过这个坑）；
//       分段前缀 md5 两侧都先去掉 CR 再算（core.autocrlf=true 下盘上是 CRLF、`git show` 给 LF blob，不归一会假报漂移）；
//       行尾普查一律 node 字节级（Git Bash 的 awk /\r$/ 对纯 CRLF 文件会报 0，第 34 轮实测过）。
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const FILES = {
  'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts': [364],
  'apps/desktop/tests/renderer/auth-tier-storage.test.ts': [378],
  'apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts': [13],
  'apps/desktop/src/renderer/src/components/WorkspaceView.tsx': [],
}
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
  console.log('  ' + rel.split('/').pop().padEnd(38) + ' 盘上 ' + disk + ' / HEAD ' + headWc + ' ⇒ ' + (ok ? '同值 ✓' : '漂了 ✗'))
  if (!ok) drift += 1
}

console.log('\n== ② numstat（删=插）与 -U0 hunk 头 ==')
for (const line of git(['diff', '--numstat']).trim().split('\n').filter(Boolean)) console.log('  ' + line)
for (const rel of Object.keys(FILES)) {
  const raw = git(['diff', '-U0', '--', rel]).split(/\r?\n/).filter((l) => l.startsWith('@@'))
  const heads = raw.map((l) => {
    const m = l.match(/@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/)
    if (!m) return { text: l.slice(0, 34), ok: false }
    const a = m[1], ac = m[2], b = m[3], bc = m[4]
    return { text: '-' + a + ',' + (ac || '1') + ' -> +' + b + ',' + (bc || '1'), ok: (ac || '1') === '1' && (bc || '1') === '1' && a === b }
  })
  const equal = heads.filter((x) => x.ok).length
  console.log('  ' + rel.split('/').pop().padEnd(38) + ' hunk ' + heads.length + ' 枚 [' + (heads.map((x) => x.text).join('  ') || '无改动') + '] ⇒ 单行↔同位单行 ' + equal + ' 枚' + (heads.length === equal ? ' ✓' : '（有非等行/位移 hunk ✗）'))
  if (heads.length !== equal) drift += 1
}

console.log('\n== ③ 分段前缀 md5（受改动行为界切段，与 HEAD 同区间比对；两侧去 CR）==')
for (const [rel, changed] of Object.entries(FILES)) {
  const disk = readFileSync(join(ROOT, rel), 'utf8').replace(/\r/g, '').split('\n')
  const head = git(['show', 'HEAD:' + rel]).replace(/\r/g, '').split('\n')
  const nLines = disk.length - (disk[disk.length - 1] === '' ? 1 : 0)
  const marks = [0, ...changed, nLines + 1]
  if (disk.length !== head.length) { console.log('  行数不一致 ✗ ' + rel); drift += 1 }
  for (let i = 0; i < marks.length - 1; i++) {
    const from = i === 0 ? 1 : marks[i] + 1
    const to = i === marks.length - 2 ? nLines : marks[i + 1] - 1
    if (from > to) continue
    const a = h(seg(disk, from, to))
    const b = h(seg(head, from, to))
    const ok = a === b
    console.log('  ' + rel.split('/').pop().padEnd(36) + ' ' + String(from).padStart(4) + '–' + String(to).padEnd(5) + (to - from + 1) + ' 行  盘上=' + a + ' HEAD=' + b + ' ⇒ ' + (ok ? '同字节 ✓' : '漂 ✗'))
    if (!ok) drift += 1
  }
}

console.log('\n== ④ 行尾普查（node 字节级）==')
for (const rel of Object.keys(FILES)) {
  const b = readFileSync(join(ROOT, rel))
  let crlf = 0, lf = 0
  for (let i = 0; i < b.length; i++) if (b[i] === 10) { if (i > 0 && b[i - 1] === 13) crlf++; else lf++ }
  console.log('  ' + rel.split('/').pop().padEnd(38) + ' 换行 ' + (crlf + lf) + ' / CRLF ' + crlf + ' / 裸 LF ' + lf)
}

console.log('\n== ⑤ 全仓改动面（本批只应见三枚 M + 未跟踪取证目录）==')
console.log(spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\n').filter(Boolean).map((l) => '  ' + l).join('\n'))
console.log('\nDISPLACEMENT_DRIFT=' + drift)
