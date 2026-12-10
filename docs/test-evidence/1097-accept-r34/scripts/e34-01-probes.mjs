// 1097 第 34 轮 · 落盘批必修与五条建议的反向注入探针（工单硬约束 4：每条新断言都要能反向注入变红）
// 用法：node docs/test-evidence/1097-accept-r34/scripts/e34-01-probes.mjs [P-M1a P-S2a ...]
// 纪律（沿第 33 轮）：每条探针都是「等行替换」（不新增/删除行），跑完立刻按原始字节回写，
//       并逐文件复算 md5 与行数与基线同值 ⇒ 探针不留残留；注入串一律带 `probe:` 前缀，收尾另做字面量残留 grep。
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const DESKTOP = join(ROOT, 'apps/desktop')
const PREFS = 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts'
const WV = 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'
const SET = 'apps/desktop/src/renderer/src/components/settings/SettingsAuthTierSection.tsx'

const NODE_TESTS = [
  'tests/renderer/auth-tier-storage.test.ts',
  'tests/renderer/auth-tier-host-mirror-reset.test.ts',
  'tests/renderer/auth-tier-run-payload.test.ts',
]
const DOM_TESTS = ['tests/renderer/auth-tier-composer-dom.test.tsx']

const md5 = (rel) => createHash('md5').update(readFileSync(join(ROOT, rel))).digest('hex').slice(0, 8)
const lineCount = (rel) => readFileSync(join(ROOT, rel), 'utf8').split(/\r?\n/).length
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')

const PROBES = [
  // ---- M-1 跨账号越界删盘上授权行 ----
  {
    id: 'P-M1a 会话回收去掉归属闸（别账号的行也被抹）',
    file: PREFS,
    from: 'if (ownedRow(SESSION_PREFIX + sessionId)) dropStoredSessionTier(sessionId)',
    to: 'dropStoredSessionTier(sessionId) // probe: 不看归属',
    project: 'node',
    tests: NODE_TESTS,
    expect: '④组「会话层不越界」改判例 + ⑤归属闸源码锁红',
  },
  {
    id: 'P-M1b 工作区回收去掉归属闸',
    file: PREFS,
    from: 'key.startsWith(WS_PREFIX) && ownedRow(key)',
    to: 'key.startsWith(WS_PREFIX) // probe: 不看归属',
    project: 'node',
    tests: NODE_TESTS,
    expect: '④/⑥「只收当下归属」例 + ⑤`ownedRow(key)` 源码锁红',
  },
  // ---- M-2 镜像依赖面扩了一层、触发面没扩 ----
  {
    id: 'P-M2a prune 收尾不重镜像（删掉当下作用域行后宿主位悬空）',
    file: PREFS,
    from: '} if (droppedScope) pushExternalConfirmPolicy(resolveEffectiveTier(null).tier)',
    to: '} /* probe: 收尾不重镜像 */',
    project: 'node',
    tests: NODE_TESTS,
    expect: '⑥「prune 收掉当下作用域行要重镜像」+ ⑤两条源码锁红',
  },
  {
    id: 'P-M2b1 指针写点 :824 不重镜像',
    file: WV,
    from: 'writeLastWorkspace(userIdRef.current, next); syncAuthTierMirror()',
    to: 'writeLastWorkspace(userIdRef.current, next) /* probe: 不重镜像 */',
    project: 'node',
    tests: NODE_TESTS,
    expect: '⑤装配线锁（两枚完整串 + 计数 2）红',
  },
  {
    id: 'P-M2b2 指针写点 :2443 不重镜像',
    file: WV,
    from: 'writeLastWorkspace(userIdRef.current, workspace.id); syncAuthTierMirror()',
    to: 'writeLastWorkspace(userIdRef.current, workspace.id) /* probe: 不重镜像 */',
    project: 'node',
    tests: NODE_TESTS,
    expect: '⑤装配线锁（两枚完整串 + 计数 2）红',
  },
  {
    id: 'P-M2c syncAuthTierMirror 退化成空函数（镜像调用被写但没生效）',
    file: PREFS,
    from: 'export function syncAuthTierMirror(): void {\n  pushExternalConfirmPolicy(resolveEffectiveTier(null).tier)',
    to: 'export function syncAuthTierMirror(): void {\n  // probe: 什么都不推',
    project: 'node',
    tests: NODE_TESTS,
    expect: '⑥效力层那条「只动指针 fail-open / 调 syncAuthTierMirror() 后落回 ask」红（调用点在，但被调函数被掏空）',
  },
  // ---- S-2 两条 prune 的空名单护栏 ----
  {
    id: 'P-S2a 会话侧护栏永不触发',
    file: PREFS,
    from: '; if (!valid.size && storedIds.length) return',
    to: '; if (!valid.size && storedIds.length && false) return // probe: 护栏失效',
    project: 'node',
    tests: NODE_TESTS,
    expect: '⑥「空名单 + 盘上有行 ⇒ 内存/盘/宿主全不动」红',
  },
  {
    id: 'P-S2b 会话侧护栏过严（盘上有行就整轮跳过）',
    file: PREFS,
    from: 'if (!valid.size && storedIds.length) return',
    to: 'if (!valid.size || storedIds.length) return // probe: 回收面形同虚设',
    project: 'node',
    tests: NODE_TESTS,
    expect: '既有的「prune 连盘上孤儿行一起收」红（证明护栏不是「一律不删」）',
  },
  {
    id: 'P-S2c 工作区侧护栏过严',
    file: PREFS,
    from: 'if (!valid.size && owned.length) return',
    to: 'if (!valid.size || owned.length) return // probe: 回收面形同虚设',
    project: 'node',
    tests: NODE_TESTS,
    expect: '工作区回收面用例红（第 33 轮 WV 调用点那条收敛）',
  },
  // ---- S-1 无作用域态不再承诺落盘 ----
  {
    id: 'P-S1a hasTierScope() 恒真（界面无条件承诺落盘）',
    file: PREFS,
    from: 'return Boolean(tierScopeId())',
    to: 'return true // probe: 恒有作用域',
    project: 'dom',
    tests: DOM_TESTS,
    expect: 'S-1 无作用域例 + ⑥「hasTierScope() 随指针变」红',
  },
  {
    id: 'P-S1b 下拉可用性判据写死成可用',
    file: SET,
    from: 'value={resolution.tier} disabled={!scoped}',
    to: 'value={resolution.tier} disabled={false}',
    project: 'dom',
    tests: DOM_TESTS,
    expect: 'S-1 无作用域例（disabled 断言 + 整句源码锁 + `disabled={false}` 反证锁）三重红',
  },
  {
    id: 'P-S1c 两句落盘承诺的作用域判据取反',
    file: SET,
    from: "{scoped ? <span>{t('authTier.settings.scope')}</span> : null}",
    to: "{!scoped ? <span>{t('authTier.settings.scope')}</span> : null}",
    project: 'dom',
    tests: DOM_TESTS,
    expect: '有作用域例与无作用域例同时红（正负两向都有齿）',
  },
  {
    id: 'P-S1d scoped 恒假（有作用域也被当无作用域）',
    file: SET,
    from: 'const stored = hasWorkspaceDefaultTier(); const scoped = hasTierScope()',
    to: 'const stored = hasWorkspaceDefaultTier(); const scoped = false // probe: 不解析作用域',
    project: 'dom',
    tests: DOM_TESTS,
    expect: '有作用域例红（下拉可用 + 两句承诺在位）',
  },
  // ---- S-3 同 specifier 重复导入 ----
  {
    id: 'P-S3 还原成同 specifier 重复导入',
    file: WV,
    from: "import { pruneSessionTiers, pruneWorkspaceTierDefaults, resetAuthTierMemory, syncAuthTierMirror } from '@/services/auth-tier-prefs'",
    to: "import { pruneSessionTiers, resetAuthTierMemory, syncAuthTierMirror } from '@/services/auth-tier-prefs'; import { pruneWorkspaceTierDefaults } from '@/services/auth-tier-prefs'",
    project: 'node',
    tests: NODE_TESTS,
    expect: '⑤S-3 合并后导入串锁 + 重复导入反证锁 + host-mirror-reset `:89` 串锁红',
  },
  // ---- S-4 「同值重写不重复推盘」现在锁得住吞写 ----
  {
    id: 'P-S4 注入第 25 轮撤掉的同值早退（吞写回归）',
    file: PREFS,
    from: 'sessionTiers.set(sessionId, tier); storeSessionTier(sessionId, tier)',
    to: 'if (sessionTiers.get(sessionId) === tier) return; sessionTiers.set(sessionId, tier); storeSessionTier(sessionId, tier)',
    project: 'node',
    tests: NODE_TESTS,
    expect: '①-3「写侧调用次数＝1」红（旧口径「盘上字节相同 + 推送 1 次」在此注入下仍为真 ⇒ 只有计次锁得住）',
  },
]

const only = process.argv.slice(2).filter((a) => /^P-/.test(a))
const SELECTED = only.length ? PROBES.filter((p) => only.some((o) => p.id.startsWith(o + ' '))) : PROBES
const baseline = new Map()
for (const rel of new Set(SELECTED.map((p) => p.file))) baseline.set(rel, { hash: md5(rel), lines: lineCount(rel) })
console.log('== 探针基线（复跑集合：' + (only.length ? only.join(',') : '全部 ' + PROBES.length + ' 条') + '）==')
for (const [rel, v] of baseline) console.log('  ' + rel + ' md5=' + v.hash + ' lines=' + v.lines)

let fail = 0
for (const item of SELECTED) {
  const abs = join(ROOT, item.file)
  const original = readFileSync(abs, 'utf8')
  const count = original.split(item.from).length - 1
  if (count !== 1) {
    console.log('\n## ' + item.id + '\n  SKIP：锚点在 ' + item.file + ' 里出现 ' + count + ' 次（须改探针）')
    fail += 1
    continue
  }
  const beforeLines = lineCount(item.file)
  writeFileSync(abs, original.replace(item.from, item.to), 'utf8')
  const duringLines = lineCount(item.file)
  const res = spawnSync('npx', ['vitest', 'run', '--project', item.project, ...item.tests], {
    cwd: DESKTOP,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })
  const out = strip(res.stdout || '') + strip(res.stderr || '')
  const summary = out.split('\n').filter((l) => /^\s*(Tests|Test Files)\s/.test(l)).map((l) => l.trim())
  const failedNames = [...out.matchAll(/^\s*(?:FAIL|×)\s.*$/gm)].map((m) => m[0].replace(/\s+/g, ' ').trim())
  writeFileSync(abs, original, 'utf8')
  const restored = md5(item.file) === baseline.get(item.file).hash && lineCount(item.file) === baseline.get(item.file).lines
  const red = res.status !== 0
  console.log('\n## ' + item.id + '  [' + item.project + ']  期望：' + item.expect)
  console.log('  注入后 exit=' + res.status + ' ⇒ ' + (red ? 'RED ✓' : 'GREEN ✗（探针不敏感）'))
  console.log('  ' + (summary.join(' | ') || '(无汇总行，见失败明细)'))
  for (const n of failedNames.slice(0, 14)) console.log('    - ' + n.slice(0, 170))
  console.log('  回退：md5=' + (restored ? '同值 ✓' : '未复原 ✗') + ' 行位 ' + beforeLines + '→' + duringLines + (beforeLines === duringLines ? '（零位移 ✓）' : '（位移 ✗）'))
  if (!red || !restored) fail += 1
}

console.log('\n== 基线复核（全部探针回退后）==')
for (const [rel, v] of baseline) {
  const ok = md5(rel) === v.hash && lineCount(rel) === v.lines
  console.log('  ' + (ok ? 'OK  ' : 'DRIFT') + ' ' + rel + ' md5=' + md5(rel) + ' lines=' + lineCount(rel))
  if (!ok) fail += 1
}
console.log('\nPROBES_EXIT=' + fail)
