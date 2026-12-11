// 1097 第 36 轮 · R-1「作用域指针写点补到七枚」的反向注入探针（工单硬约束 4）
// 用法：node docs/test-evidence/1097-accept-r36/scripts/e36-00-probes.mjs [P-R36a P-R36f ...]
// 每条探针三步：① 注入前跑一遍（必须 GREEN）→ ② 等行替换后跑（必须 RED）→ ③ 按原始字节回写并复算 md5/行数同值，
//       再跑一遍确认回到 GREEN。注入串一律带 `// probe:` 或 `/* probe:` 字面量，收尾另做 `-F` 残留普查。
// 行数口径一律 `wc -l` 等价（末行换行计入，不把 split 的 +1 当实况）——第 34 轮 e34-01 尾块用的就是 split 口径，本批改正。
// 注入面只有两枚文件：WorkspaceView.tsx（五枚新写点 + 顺序反钉 + 整批摘除）与 auth-tier-prefs.ts（掏空函数体 + prune 收尾腿回归）。
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const DESKTOP = join(ROOT, 'apps/desktop')
const WV = 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'
const PREFS = 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts'

// 效力层（本批新件）+ 装配线源码锁（既有 ⑤ 组）——探针必须至少打红其中之一，且点名是哪一条断言
const NODE_TESTS = ['tests/renderer/auth-tier-storage.test.ts', 'tests/renderer/auth-tier-scope-mirror-r36.test.ts']

const md5 = (rel) => createHash('md5').update(readFileSync(join(ROOT, rel))).digest('hex').slice(0, 8)
/** wc -l 等价口径：按换行符计数（`split(/\r?\n/).length` 比对有末尾换行的文件大 1） */
const lineCount = (rel) => {
  const s = readFileSync(join(ROOT, rel), 'utf8')
  return (s.match(/\n/g) || []).length
}
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')

// 五枚新写点的原始串（本批新增，第 34 轮只挂了 :824 / :2443）
const LEG = {
  a: ['if (activeId) { writeLastWorkspace(targetUserId, activeId); syncAuthTierMirror() }', 'if (activeId) { writeLastWorkspace(targetUserId, activeId) /* probe: 不重镜像 */ }'],
  b: ['writeLastWorkspace(targetUserId, next?.id ?? null); syncAuthTierMirror()', 'writeLastWorkspace(targetUserId, next?.id ?? null) /* probe: 不重镜像 */'],
  c: ['writeLastWorkspace(userIdRef.current, record.id); syncAuthTierMirror()', 'writeLastWorkspace(userIdRef.current, record.id) /* probe: 不重镜像 */'],
  d: ['writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current); syncAuthTierMirror()', 'writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current) /* probe: 不重镜像 */'],
  e: ['writeLastWorkspace(userIdRef.current, session.workspaceId); syncAuthTierMirror()', 'writeLastWorkspace(userIdRef.current, session.workspaceId) /* probe: 不重镜像 */'],
}

const PROBES = [
  { id: 'P-R36a `:1452` 换账号重载后重设指针不重镜像', file: WV, pairs: [LEG.a], tests: NODE_TESTS, expect: '⑤逐枚装配锁（该 needle）+ 计数锁 7 红' },
  { id: 'P-R36b `:1565` 可见集重排回落不重镜像', file: WV, pairs: [LEG.b], tests: NODE_TESTS, expect: '⑤逐枚装配锁（该 needle）+ 计数锁 7 红' },
  { id: 'P-R36c `:2475` 新建并切入工作区不重镜像', file: WV, pairs: [LEG.c], tests: NODE_TESTS, expect: '⑤逐枚装配锁（该 needle）+ 计数锁 7 红' },
  { id: 'P-R36d `:2573` 名单重载回落不重镜像', file: WV, pairs: [LEG.d], tests: NODE_TESTS, expect: '⑤逐枚装配锁（该 needle）+ 计数锁 7 红' },
  { id: 'P-R36e `:2639` selectSession 跨区不重镜像（用户最常走的那枚）', file: WV, pairs: [LEG.e], tests: NODE_TESTS, expect: '⑤逐枚装配锁（该 needle）+ 计数锁 7 红' },
  {
    id: 'P-R36g 五枚新腿一次全摘（写了函数、调用点没挂上）',
    file: WV,
    pairs: [LEG.a, LEG.b, LEG.c, LEG.d, LEG.e],
    tests: NODE_TESTS,
    expect: '计数锁 `toHaveLength(7)` 与五枚 needle 齐红——这条专门证「装配锁不是只读一个函数名就过关」',
  },
  {
    id: 'P-R36h `:2639` 顺序反钉（先推镜像、再挪指针）',
    file: WV,
    pairs: [['writeLastWorkspace(userIdRef.current, session.workspaceId); syncAuthTierMirror()', 'syncAuthTierMirror(); writeLastWorkspace(userIdRef.current, session.workspaceId) // probe: 顺序反了']],
    tests: NODE_TESTS,
    expect: '⑤顺序反证锁 `not.toContain("syncAuthTierMirror(); writeLastWorkspace(")` 与该枚 needle 齐红（反着挂等于没挂：推的是旧作用域的档）',
  },
  {
    id: 'P-R36f `syncAuthTierMirror()` 掏空成空函数（调用点全在、什么都不推）',
    file: PREFS,
    pairs: [['export function syncAuthTierMirror(): void {\n  pushExternalConfirmPolicy(resolveEffectiveTier(null).tier)', 'export function syncAuthTierMirror(): void {\n  // probe: 掏空——串锁全绿而宿主位不动'] ],
    tests: NODE_TESTS,
    expect: '源码串锁**不会**红（串还在）；r36 效力层五枚腿断言 + storage ⑥「M-2 效力层」必须红 ⇒ 效力锁托住了装配锁的盲区',
  },
  {
    id: 'P-R36i 回归对照：摘掉 prune 收尾那枚重镜像（第 34 轮 M-2 的收盘腿）',
    file: PREFS,
    pairs: [['} if (droppedScope) pushExternalConfirmPolicy(resolveEffectiveTier(null).tier)', '} /* probe: 收尾不重镜像 */ if (false && droppedScope) pushExternalConfirmPolicy(resolveEffectiveTier(null).tier)']],
    tests: NODE_TESTS,
    expect: 'storage ⑥「盘上坏值被 prune 收掉当下作用域那枚时也要重镜像」红 ⇒ 本批没把上一批的腿改坏，新锁也没掩盖它',
  },
]

const only = process.argv.slice(2).filter((a) => /^P-/.test(a))
const SELECTED = only.length ? PROBES.filter((p) => only.some((o) => p.id.startsWith(o + ' '))) : PROBES
const baseline = new Map()
for (const rel of new Set(SELECTED.map((p) => p.file))) baseline.set(rel, { hash: md5(rel), lines: lineCount(rel) })
console.log('== 探针基线（复跑集合：' + (only.length ? only.join(',') : '全部 ' + PROBES.length + ' 条）') + ' ==')
console.log('  行数口径：wc -l 等价（换行符计数）')
for (const [rel, v] of baseline) console.log('  ' + rel + '  md5=' + v.hash + '  wc=' + v.lines)

const runVitest = (tests) => {
  const res = spawnSync('npx', ['vitest', 'run', '--project', 'node', ...tests], {
    cwd: DESKTOP,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })
  const out = strip(res.stdout || '') + strip(res.stderr || '')
  const summary = out.split('\n').filter((l) => /^\s*(Tests|Test Files)\s/.test(l)).map((l) => l.trim())
  const failedNames = [...out.matchAll(/^\s*(?:FAIL|×)\s.*$/gm)].map((m) => m[0].replace(/\s+/g, ' ').trim())
  return { status: res.status, summary, failedNames, out }
}

let fail = 0
for (const item of SELECTED) {
  const abs = join(ROOT, item.file)
  const original = readFileSync(abs, 'utf8')
  let injected = original
  let skip = null
  for (const [from, to] of item.pairs) {
    const count = injected.split(from).length - 1
    if (count !== 1) { skip = '锚点出现 ' + count + ' 次（须改探针）'; break }
    injected = injected.replace(from, to)
  }
  console.log('\n## ' + item.id + '  [node]  期望：' + item.expect)
  if (skip) { console.log('  SKIP：' + skip); fail += 1; continue }
  const pre = runVitest(item.tests)
  console.log('  注入前 exit=' + pre.status + ' ⇒ ' + (pre.status === 0 ? 'GREEN ✓' : 'RED ✗（基线不干净）'))
  console.log('  ' + (pre.summary.join(' | ') || '(无汇总行)'))
  const beforeLines = lineCount(item.file)
  writeFileSync(abs, injected, 'utf8')
  const duringLines = lineCount(item.file)
  const mid = runVitest(item.tests)
  writeFileSync(abs, original, 'utf8')
  const post = runVitest(item.tests)
  const restored = md5(item.file) === baseline.get(item.file).hash && lineCount(item.file) === baseline.get(item.file).lines
  console.log('  注入后 exit=' + mid.status + ' ⇒ ' + (mid.status !== 0 ? 'RED ✓' : 'GREEN ✗（探针不敏感＝断言假绿）'))
  console.log('  ' + (mid.summary.join(' | ') || '(无汇总行)'))
  for (const n of mid.failedNames.slice(0, 16)) console.log('    - ' + n.slice(0, 180))
  console.log('  回退：md5=' + (restored ? '同值 ✓' : '未复原 ✗') + '  行数 ' + beforeLines + '→' + duringLines + (beforeLines === duringLines ? '（零位移 ✓）' : '（位移 ✗）') + '  回退后重跑 exit=' + post.status + (post.status === 0 ? '（GREEN ✓）' : '（RED ✗）'))
  if (mid.status === 0 || !restored || beforeLines !== duringLines || post.status !== 0) fail += 1
}

console.log('\n== 基线复核（全部探针回退后）==')
for (const [rel, v] of baseline) {
  const ok = md5(rel) === v.hash && lineCount(rel) === v.lines
  console.log('  ' + (ok ? 'OK  ' : 'DRIFT') + ' ' + rel + '  md5=' + md5(rel) + '  wc=' + lineCount(rel) + '（基线 md5=' + v.hash + ' wc=' + v.lines + '）')
  if (!ok) fail += 1
}
console.log('\nPROBES_EXIT=' + fail)
