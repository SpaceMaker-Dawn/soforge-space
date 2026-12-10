// 1097 第 33 轮 · 落盘批反向注入探针（工单硬约束 6：每条新断言都要能反向注入变红）
// 用法：node docs/test-evidence/1097-accept-r33/scripts/e33-03-probes.mjs
// 纪律：每条探针都是「等长替换」（行位零位移；P6 是同相邻两行互换），跑完立即按原始字节回写，
//       并逐文件复算 md5 与行数与基线同值 ⇒ 探针不留残留。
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

const NODE_TESTS = ['tests/renderer/auth-tier-storage.test.ts', 'tests/renderer/auth-tier-host-mirror-reset.test.ts', 'tests/renderer/auth-tier-run-payload.test.ts']
const DOM_TESTS = ['tests/renderer/auth-tier-composer-dom.test.tsx']

const md5 = (rel) => createHash('md5').update(readFileSync(join(ROOT, rel))).digest('hex').slice(0, 8)
const lineCount = (rel) => readFileSync(join(ROOT, rel), 'utf8').split(/\r?\n/).length
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')

const PROBES = [
  {
    id: 'P1 会话写侧摘掉 storeSessionTier',
    file: PREFS,
    from: 'sessionTiers.set(sessionId, tier); storeSessionTier(sessionId, tier)',
    to: 'sessionTiers.set(sessionId, tier) // probe: 不写盘',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘①「写一次盘→复位读回」+ ⑤装配线锁红',
  },
  {
    id: 'P2 会话写侧摘掉 storeSessionTier（dom 腿）',
    file: PREFS,
    from: 'sessionTiers.set(sessionId, tier); storeSessionTier(sessionId, tier)',
    to: 'sessionTiers.set(sessionId, tier) // probe: 不写盘',
    project: 'dom',
    tests: DOM_TESTS,
    expect: '芯片真点后盘上 session.* 行断言变红',
  },
  {
    id: 'P3 工作区写侧摘掉 storeWorkspaceTier',
    file: PREFS,
    from: 'if (tierScopeId()) storeWorkspaceTier(next); else runtimeDefaultTier = next',
    to: 'if (!tierScopeId()) runtimeDefaultTier = next // probe: 落盘腿删掉',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘③「工作区互不影响」+ ⑤装配线锁红',
  },
  {
    id: 'P4 工作区写侧摘掉 storeWorkspaceTier（dom 腿）',
    file: PREFS,
    from: 'if (tierScopeId()) storeWorkspaceTier(next); else runtimeDefaultTier = next',
    to: 'if (!tierScopeId()) runtimeDefaultTier = next // probe: 落盘腿删掉',
    project: 'dom',
    tests: DOM_TESTS,
    expect: '设置页真点后盘上 ws.* 行断言变红',
  },
  {
    id: 'P5 复位腿摘掉 hydrate（只清内存）',
    file: PREFS,
    from: 'runtimeDefaultTier = null; hydrateAuthTierMemory()',
    to: 'runtimeDefaultTier = null // probe: 不载盘',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘①「重启仍生效」红 + ⑤顺序锁红',
  },
  {
    id: 'P6 载盘与推镜像调换顺序（:151↔:152）',
    file: PREFS,
    swap: { a: 151, b: 152, mustA: 'hydrateAuthTierMemory()', mustB: 'pushExternalConfirmPolicy' },
    project: 'node',
    tests: NODE_TESTS,
    expect: '⑤顺序锁红（载盘排到镜像之后 ⇒ 镜像按「盘上没配」算）',
  },
  {
    id: 'P7 载盘去掉 owner 归属过滤',
    file: PREFS,
    from: 'if (!sessionId || !row || row[OWNER_FIELD] !== uid) continue',
    to: 'if (!sessionId || !row) continue // probe: 不看归属',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘④「换账号后盘上镜像与内存一起复位」红',
  },
  {
    id: 'P8 载盘去掉注册表校验（坏值直接进内存）',
    file: PREFS,
    from: 'const tier = authTierSelectableId(row[TIER_FIELD])',
    to: 'const tier = row[TIER_FIELD] // probe: 不过表',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘②「盘上坏值只让本层不生效」红',
  },
  {
    id: 'P9 载盘遇坏值顺手清行（改写盘上原行）',
    file: PREFS,
    from: 'if (!tier) continue',
    to: 'if (!tier) { prefsService.writePluginValue(NAMESPACE, key, undefined); continue }',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘②「盘上原行一字未动」红',
  },
  {
    id: 'P10 生效链无视作用域（退回进程内标量）',
    file: PREFS,
    from: 'return tierScopeId() ? rawWorkspaceTier() : runtimeDefaultTier',
    to: 'return runtimeDefaultTier // probe: 不读盘上行',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘①③与「工作区作用域」断言红',
  },
  {
    id: 'P11 清档腿只删内存不删盘上键',
    file: PREFS,
    from: 'sessionTiers.delete(sessionId); dropStoredSessionTier(sessionId)\n  } else {',
    to: 'sessionTiers.delete(sessionId) /* probe: 盘上留行 */\n  } else {',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘②③「恢复内置＝删键」相关断言 + ⑤写侧删腿锁红',
  },
  {
    id: 'P11b prune 只删内存不删盘上键',
    file: PREFS,
    from: 'droppedMirror = true; sessionTiers.delete(sessionId); dropStoredSessionTier(sessionId)',
    to: 'droppedMirror = true; sessionTiers.delete(sessionId) /* probe: 盘上留行 */',
    project: 'node',
    tests: NODE_TESTS,
    expect: '落盘④「prune 连盘上孤儿行一起收」红',
  },
  {
    id: 'P12 WorkspaceView 摘掉工作区收敛调用',
    file: WV,
    from: '; pruneWorkspaceTierDefaults(workspaceRecords.flatMap((item) => [item.id, item.remoteId]))',
    to: ' // probe: 回收腿未接',
    project: 'node',
    tests: NODE_TESTS,
    expect: '⑤装配线锁（WV 两处调用点计数）红',
  },
]

const baseline = new Map()
// 允许只复跑某几条：node .../e33-03-probes.mjs P8 P11 P11b
const only = process.argv.slice(2).filter((a) => /^P\d/.test(a))
const SELECTED = only.length ? PROBES.filter((p) => only.some((o) => p.id.startsWith(o + ' '))) : PROBES
for (const rel of new Set(SELECTED.map((p) => p.file))) baseline.set(rel, { hash: md5(rel), lines: lineCount(rel) })
console.log('== 探针基线（复跑集合：' + (only.length ? only.join(',') : '全部') + '）==')
for (const [rel, v] of baseline) console.log('  ' + rel + ' md5=' + v.hash + ' lines=' + v.lines)

let fail = 0
for (const item of SELECTED) {
  const probe = { ...item }
  const abs = join(ROOT, probe.file)
  const original = readFileSync(abs, 'utf8')
  if (probe.swap) {
    const rows = original.split(/\r?\n/).slice(probe.swap.a - 1, probe.swap.b)
    if (!rows[0].includes(probe.swap.mustA) || !rows[1].includes(probe.swap.mustB)) {
      console.log('\n## ' + probe.id + '\n  SKIP：行形制已变（' + rows.join(' / ').slice(0, 140) + '）')
      fail += 1
      continue
    }
    const eol = original.includes('\r\n') ? '\r\n' : '\n'
    probe.from = rows.join(eol)
    probe.to = [...rows].reverse().join(eol)
  }
  const count = original.split(probe.from).length - 1
  if (count !== 1) {
    console.log('\n## ' + probe.id + '\n  SKIP：锚点在 ' + probe.file + ' 里出现 ' + count + ' 次（须改探针）')
    fail += 1
    continue
  }
  const mutated = original.replace(probe.from, probe.to)
  const beforeLines = lineCount(probe.file)
  writeFileSync(abs, mutated, 'utf8')
  const duringLines = lineCount(probe.file)
  const res = spawnSync('npx', ['vitest', 'run', '--project', probe.project, ...probe.tests], {
    cwd: DESKTOP,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })
  const out = strip(res.stdout || '') + strip(res.stderr || '')
  const summary = out.split('\n').filter((l) => /^\s*(Tests|Test Files)\s/.test(l)).map((l) => l.trim())
  const failedNames = [...out.matchAll(/^\s*(?:FAIL|×)\s.*$/gm)].map((m) => m[0].replace(/\s+/g, ' ').trim())
  writeFileSync(abs, original, 'utf8')
  const restored = md5(probe.file) === baseline.get(probe.file).hash && lineCount(probe.file) === baseline.get(probe.file).lines
  const red = res.status !== 0
  console.log('\n## ' + probe.id + '  [' + probe.project + ']  期望：' + probe.expect)
  console.log('  注入后 exit=' + res.status + ' ⇒ ' + (red ? 'RED ✓' : 'GREEN ✗（探针不敏感）'))
  console.log('  ' + (summary.join(' | ') || '(无汇总行，见失败明细)'))
  for (const n of failedNames.slice(0, 12)) console.log('    - ' + n.slice(0, 165))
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
