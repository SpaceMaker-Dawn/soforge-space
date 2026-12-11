// 1097 第 36 轮 · ⑨ 文档同步批的零行位位移举证（e36-08-docs-sync）
// 纪律（沿 e36-06/e36-07）：行数一律 `wc -l`；分段前缀 md5 两侧先去 CR（本仓 core.autocrlf=true，
//   `git show HEAD:<file>` 给 LF blob、盘上 test-report.md 是 LF 而其余文档多为 CRLF，逐字节比会假报漂移）；
//   `-U0` 单行 hunk 省略 `,1`（缺省按 '1' 处理）；相邻多枚改动被 git 并成一枚 `,n` 块时按「起行相同且删=插」判零位移。
// 本批判定式：只允许两类 hunk——「同位等行」与「文末追加」；出现任何其他 hunk ⇒ DRIFT++（工单硬约束）。
import { createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const Q = 'docs/02-需求/1097-授权控制交互'
const FILES = [
  'docs/test-report.md',
  'docs/CONTRACTS.md',
  'docs/README.md',
  'docs/REQUIREMENTS.md',
  `${Q}/1097-授权控制交互-需求清单.md`,
  `${Q}/1097-授权控制交互-实施方案.md`,
  `${Q}/1097-授权控制交互-前端对接文档.md`,
  `${Q}/1097-授权控制交互-方案验收.md`,
  `${Q}/1097-授权控制交互-方案评估.md`,
]
const CODE = [
  'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts',
  'apps/desktop/src/renderer/src/components/WorkspaceView.tsx',
  'apps/desktop/tests/renderer/auth-tier-storage.test.ts',
  'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts',
  'apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx',
  'apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts',
]
const GIT_BASE = 'ffbad31'
const seg = (lines, from, to) => lines.slice(from - 1, to).join('\n') + '\n'
const h = (s) => createHash('md5').update(Buffer.from(s.replace(/\r/g, ''), 'utf8')).digest('hex').slice(0, 16)
const md5full = (rel) => createHash('md5').update(readFileSync(join(ROOT, rel))).digest('hex')
const git = (args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }).stdout
const wc = (rel) => Number(spawnSync('wc', ['-l', rel], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().split(/\s+/)[0])
let drift = 0

console.log(`== ① 基线与改动面（HEAD ${git(['rev-parse', '--short', 'HEAD']).trim()}，期望 ${GIT_BASE}）==`)
const headShort = git(['rev-parse', '--short', 'HEAD']).trim()
if (headShort !== GIT_BASE) { console.log('  HEAD 与工单给的基线不符 ✗'); drift += 1 } else console.log('  HEAD 同值 ✓')
console.log(spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().split('\n').filter(Boolean).map((l) => '  ' + l).join('\n'))
console.log('  领先数（git status -sb 首行）：' + git(['status', '-sb']).split('\n')[0])

console.log('\n== ② numstat + -U0 hunk 分类（只允许「同位等行」与「文末追加」）==')
const changed = new Map()
for (const rel of FILES) {
  const headText = git(['show', `${GIT_BASE}:${rel}`]).replace(/\r/g, '')
  const headWc = headText.split('\n').length - (headText.endsWith('\n') ? 1 : 0) // `wc -l` 口径 = 换行符数
  const num = git(['diff', '--numstat', GIT_BASE, '--', rel]).trim()
  const raw = git(['diff', '-U0', GIT_BASE, '--', rel]).split(/\r?\n/).filter((l) => l.startsWith('@@'))
  const heads = raw.map((l) => {
    const m = l.match(/@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/)
    if (!m) return { text: l.slice(0, 30), kind: 'PARSE-FAIL', ok: false, lines: [] }
    const a = Number(m[1]), ac = Number(m[2] ?? '1'), b = Number(m[3]), bc = Number(m[4] ?? '1')
    const kind = ac === 0 && a === headWc ? 'APPEND' : (ac === bc && a === b ? 'EQUAL' : 'DISPLACE')
    return { text: `-${a},${ac} -> +${b},${bc}`, kind, ok: kind === 'APPEND' || kind === 'EQUAL', lines: kind === 'EQUAL' ? Array.from({ length: ac }, (_, i) => a + i) : [] }
  })
  const lines = heads.flatMap((x) => x.lines)
  const appended = heads.filter((x) => x.kind === 'APPEND').length
  changed.set(rel, { lines, appended })
  const equal = heads.filter((x) => x.kind === 'EQUAL').length
  const diskWc = wc(rel)
  const parts = num.split('\t')
  const netIns = parts.length === 3 ? Number(parts[0]) - Number(parts[1]) : 0 // numstat 列序是「增 \t 删 \t 路径」（首版把两列读反，净增判据全批假红）
  const wcOk = diskWc === headWc + netIns
  console.log('  ' + rel.replace('docs/02-需求/1097-授权控制交互/', '1097 五件套/').padEnd(44) + ' numstat `' + (num ? parts[0] + '/' + parts[1] : '无改动') + '`  盘上 ' + diskWc + ' / HEAD ' + headWc + ' ⇒ 净增 ' + (diskWc - headWc) + (wcOk ? ' ✓' : ' ✗') + '｜hunk ' + heads.length + ' 枚 = 同位等行 ' + equal + ' + 文末追加 ' + appended + (heads.length === equal + appended ? ' ✓' : ' ✗'))
  console.log('    ' + (heads.map((x) => x.kind + ' ' + x.text).join('   ') || '（本文件无改动）'))
  if (!wcOk || heads.length !== equal + appended) drift += 1
}

console.log('\n== ③ 分段前缀 md5（按受改行切段，与 HEAD 同区间比对；两侧去 CR；文末追加段单列）==')
for (const [rel, info] of changed) {
  const lines = info.lines
  if (!lines.length && !info.appended) { console.log('  ' + rel.split('/').pop().padEnd(40) + '（本文件无改动，跳过）'); continue }
  const diskRaw = readFileSync(join(ROOT, rel), 'utf8').replace(/\r/g, '')
  const disk = diskRaw.split('\n')
  const headRaw = git(['show', `${GIT_BASE}:${rel}`]).replace(/\r/g, '')
  const head = headRaw.split('\n')
  const headN = headRaw.split('\n').length - (headRaw.endsWith('\n') ? 1 : 0) // HEAD 的 `wc -l` 行数 = 受比对上界（首版把段尾取到数组长度，越界一行 ⇒ 追加文件的段比对假红）
  const nLines = diskRaw.split('\n').length - (diskRaw.endsWith('\n') ? 1 : 0)
  const marks = [0, ...lines, headN + 1]
  let bad = 0
  for (let i = 0; i < marks.length - 1; i++) {
    const from = i === 0 ? 1 : marks[i] + 1
    const to = i === marks.length - 2 ? headN : marks[i + 1] - 1
    if (from > to) continue
    const a = h(seg(disk, from, to)), b = h(seg(head, from, to))
    if (a !== b) bad += 1
    console.log('  ' + rel.split('/').pop().padEnd(38) + ' ' + String(from).padStart(4) + '–' + String(to).padEnd(5) + (to - from + 1) + ' 行 盘上=' + a + ' HEAD=' + b + ' ⇒ ' + (a === b ? '同字节 ✓' : '漂 ✗'))
  }
  if (info.appended) {
    const a = h(seg(disk, headN + 1, nLines))
    console.log('  ' + rel.split('/').pop().padEnd(38) + ' 追加段 ' + (headN + 1) + '–' + nLines + ' 共 ' + (nLines - headN) + ' 行（HEAD 无对应，段前 md5=' + a + '）⇒ ' + (nLines > headN ? '确为文末追加 ✓' : '无净增 ✗'))
    if (nLines <= headN) bad += 1
  } else if (nLines !== headN) {
    console.log('  ' + rel.split('/').pop().padEnd(38) + ' 无追加 hunk 却行数不等的（盘上 ' + nLines + ' / HEAD ' + headN + '）✗')
    bad += 1
  }
  if (bad) drift += bad
}

console.log('\n== ④ 行尾普查（node 字节级；本批不得引入混合行尾，也不得把 CRLF 文件改成 LF）==')
for (const rel of FILES) {
  if (!existsSync(join(ROOT, rel))) { console.log('  缺失 ✗ ' + rel); drift += 1; continue }
  const b = readFileSync(join(ROOT, rel))
  const blob = Buffer.from(git(['show', `${GIT_BASE}:${rel}`]), 'utf8')
  const cnt = (buf) => { let c = 0, l = 0; for (let i = 0; i < buf.length; i++) if (buf[i] === 10) { if (i > 0 && buf[i - 1] === 13) c++; else l++ } return [c, l] }
  const [crlf, lf] = cnt(b), [bcrlf, blf] = cnt(blob)
  if ((crlf > 0) !== (bcrlf > 0)) { console.log('  行尾制式与 HEAD blob 不一致 ✗ ' + rel); drift += 1 }
  console.log('  ' + rel.replace('docs/02-需求/1097-授权控制交互/', '1097 五件套/').padEnd(44) + ' 盘上 换行 ' + (crlf + lf) + ' / CRLF ' + crlf + ' / 裸 LF ' + lf + '｜HEAD blob CRLF ' + bcrlf + ' / 裸 LF ' + blf + ' ⇒ 制式同侧 ✓')
}

console.log('\n== ⑤ 六枚代码件指纹（本批只改文档 ⇒ 必须与台账新值逐枚同值）==')
const WANT = {
  'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts': ['7f337355e1ca5abb55796cc9afc061e9', 369],
  'apps/desktop/src/renderer/src/components/WorkspaceView.tsx': ['124485688dea9fcbd7d7b93602b22990', 3991],
  'apps/desktop/tests/renderer/auth-tier-storage.test.ts': ['7924ad5a355f717917b0a21230152fd8', 494],
  'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts': ['141efa420204ac8da37f438c607b4f14', 228],
  'apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx': ['a5021bbb49e2be71432eaf323c050596', 707],
  'apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts': ['1fe3efc247f7dc63d4ade0515d1e7df5', 167],
}
for (const rel of CODE) {
  const m = md5full(rel), n = wc(rel)
  const [wm, wn] = WANT[rel]
  const ok = m === wm && n === wn
  if (!ok) drift += 1
  console.log('  ' + rel.split('/').pop().padEnd(40) + ' md5=' + m + ' wc=' + n + ' ⇒ ' + (ok ? '与台账同值 ✓' : '不符 ✗（期望 ' + wm + '/' + wn + '）'))
}
console.log('  生产源与测试件在 `git status --porcelain` 中的条目数（期望 0）：' + git(['status', '--porcelain', '--', 'apps', 'host', 'core', 'ui', 'packages']).trim().split('\n').filter(Boolean).length)
if (git(['status', '--porcelain', '--', 'apps', 'host', 'core', 'ui', 'packages']).trim()) drift += 1

console.log('\n== ⑥ 受改文档的行锚直读复算（本批新写的锚，逐枚验「符号确在行内」）==')
const ANCHORS = [
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 824, 'syncAuthTierMirror'],
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 1452, 'syncAuthTierMirror'],
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 1565, 'syncAuthTierMirror'],
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 2443, 'syncAuthTierMirror'],
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 2475, 'syncAuthTierMirror'],
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 2573, 'syncAuthTierMirror'],
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 2639, 'syncAuthTierMirror'],
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 1373, 'resetWorkspaceState'],
  ['apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 280, 'useLive'],
  ['apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 104, 'pushExternalConfirmPolicy'],
  ['apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 137, 'pushExternalConfirmPolicy'],
  ['apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 145, 'pushExternalConfirmPolicy'],
  ['apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 152, 'pushExternalConfirmPolicy'],
  ['apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 341, 'pushExternalConfirmPolicy'],
  ['apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 366, 'syncAuthTierMirror'],
  ['apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 367, 'pushExternalConfirmPolicy'],
  ['core/application/workspace-service.ts', 90, 'this.persist'],
  ['apps/desktop/src/renderer/src/runtime/account.ts', 104, 'WorkspaceService'],
  ['apps/desktop/tests/renderer/auth-tier-storage.test.ts', 379, 'WRITES'],
  ['apps/desktop/tests/renderer/auth-tier-storage.test.ts', 381, 'writeLastWorkspace'],
]
for (const [rel, num, sym] of ANCHORS) {
  const line = readFileSync(join(ROOT, rel), 'utf8').replace(/\r/g, '').split('\n')[num - 1] || ''
  const ok = line.includes(sym)
  if (!ok) drift += 1
  console.log('  ' + rel.split('/').pop().padEnd(30) + ':' + String(num).padStart(4) + ' 含 `' + sym + '` ⇒ ' + (ok ? '✓' : '✗ 实值 ' + line.trim().slice(0, 60)))
}

console.log('\n== ⑦ 「领先 10 未推」的逐枚祖先判定（`git merge-base --is-ancestor <c> origin/main`）==')
const COMMITS = ['640c9b4', '5529523', '1813f47', '39fdc9a', '47f488c', '12018f4', 'f1e4103', 'd3605a4', '4692bf0', '45cfd4e', 'ffbad31']
let pushed = 0
for (const c of COMMITS) {
  const r = spawnSync('git', ['merge-base', '--is-ancestor', c, 'origin/main'], { cwd: ROOT, encoding: 'utf8' })
  const anc = r.status === 0
  if (anc) pushed += 1
  console.log('  ' + c + ' ⇒ ' + (anc ? '已在 origin/main（本批文档原写「均未 push」，此枚需更正）' : '未推 ✓'))
}
console.log('  清单 ' + COMMITS.length + ' 枚中已在 origin ' + pushed + ' 枚、未推 ' + (COMMITS.length - pushed) + ' 枚；`git rev-list --count origin/main..main` = ' + git(['rev-list', '--count', 'origin/main..main']).trim())
if (pushed !== 1 || COMMITS.length - pushed !== 10 || git(['rev-list', '--count', 'origin/main..main']).trim() !== '10') { console.log('  与台账「领先 10」不符 ✗'); drift += 1 }

console.log('\nDRIFT=' + drift)
