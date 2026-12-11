// 1097 第 36 轮 · e36-07 补件：把「断言消息」抽准（登记主件 msgs 抽取口径的偏差）
// 起因：`e36-07-comment-blind.mjs` 的 msgs 用 `→\s*(…)` 抽取 vitest 输出，会把**用例名里带的箭头**（如「焦点落当前行 → 方向键 …」）
//       也算成断言消息，于是 P-N4r/s/t 三腿打印的「断言消息」不是真正的 AssertionError 行。
//       判定本身不受影响（那三腿的 RED 由 exit=1 + `Tests 1 failed` 坐实），但证件文案有误导 ⇒ 本补件按 AssertionError 口径重抽一次，
//       并做一次真实注入坐实（同一枚 WV:3690 注入、同一件同两条例），跑完原始字节回写 + md5/行数双校验。
// 纪律：注入等行、串带本件专用前缀 `probe:N-4b`（与主件的 `probe:N-4` 分开，残留普查各扫各的）；跑完原始字节回写 + md5/行数双校验。
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const DESKTOP = join(ROOT, 'apps/desktop')
const WV = 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'
const CD = 'apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx'
const AGENTS = 'apps/desktop/src/renderer/src/services/agents.ts'
const MARK = '// probe:N-4b 整行注释化 '
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')
const abs = (rel) => join(ROOT, rel)
const md5 = (rel) => createHash('md5').update(readFileSync(abs(rel))).digest('hex')
const wcl = (rel) => Number(spawnSync('wc', ['-l', rel], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().split(/\s+/)[0])

const BASE = {}
for (const rel of [WV, AGENTS, CD]) BASE[rel] = { hash: md5(rel), lines: wcl(rel) }
let snap = ''
let snapRel = ''
const inject = (rel, num) => {
  snapRel = rel
  snap = readFileSync(abs(rel), 'utf8')
  const sep = snap.includes('\r\n') ? '\r\n' : '\n'
  const parts = snap.split(sep)
  if (parts[num - 1].trimStart().startsWith('//')) throw new Error(num + ' 行本就是注释')
  const indent = parts[num - 1].match(/^\s*/)[0]
  parts[num - 1] = indent + MARK + parts[num - 1].slice(indent.length)
  writeFileSync(abs(rel), parts.join(sep), 'utf8')
}
const restore = () => writeFileSync(abs(snapRel), snap, 'utf8')
const vitest = (args) => spawnSync('npx', ['vitest', 'run', ...args], {
  cwd: DESKTOP, encoding: 'utf8', shell: process.platform === 'win32',
  env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
})

console.log('== 基线 ==')
for (const rel of Object.keys(BASE)) console.log('  ' + rel.split('/').pop().padEnd(34) + ' md5=' + BASE[rel].hash + ' wc=' + BASE[rel].lines)

let fail = 0
const LEGS = [
  { id: 'P-N4r 补证', rel: WV, num: 3690, title: '芯片挂在 `activeSessionId` 上' },
  { id: 'P-N4t 补证', rel: AGENTS, num: 144, title: '提交面的会话来自 `ensureActiveSession`' },
]
for (const leg of LEGS) {
  inject(leg.rel, leg.num)
  const r = vitest(['--project', 'dom', 'tests/renderer/auth-tier-composer-dom.test.tsx', '-t', leg.title])
  const out = strip(r.stdout || '') + strip(r.stderr || '')
  restore()
  const summary = out.split('\n').filter((l) => /^\s*(Tests|Test Files)\s/.test(l)).map((l) => l.trim()).join(' | ')
  const hitOne = /Tests\s+1 failed\s*\|/.test(summary) // 只看 exit 码会假绿：-t 未命中时全 skip 也可能 exit 0 ⇒ 坐实「真跑了 1 例并失败」
  const ok = md5(leg.rel) === BASE[leg.rel].hash && wcl(leg.rel) === BASE[leg.rel].lines
  console.log('\n== ' + leg.id + '｜注入 ' + leg.rel.split('/').pop() + ':' + leg.num + '｜-t 「' + leg.title + '…」')
  console.log('  exit=' + r.status + '，汇总 `' + summary + '` ⇒ ' + (r.status === 1 && hitOne ? 'RED 且命中单例 ✓' : '不符 ✗'))
  console.log('  回退：md5=' + md5(leg.rel) + ' wc=' + wcl(leg.rel) + (ok ? ' ⇒ 与基线同值 ✓' : ' ⇒ 未复原 ✗'))
  const lines = out.split('\n')
  const at = lines.findIndex((l) => l.includes('AssertionError'))
  if (at === -1) console.log('  未抓到 AssertionError 行 ✗')
  else for (const l of lines.slice(at, at + 4).map((x) => x.trim()).filter(Boolean)) console.log('    断言原文: ' + l.slice(0, 160))
  if (!ok || !(r.status === 1 && hitOne) || at === -1) fail += 1
  if (fail) break
}

const grep = spawnSync('grep', ['-rnF', 'probe:N-4b', 'apps/desktop/src', 'apps/desktop/tests'], { cwd: ROOT, encoding: 'utf8' })
const hits = (grep.stdout || '').trim().split('\n').filter(Boolean)
console.log('\n残留普查 `probe:N-4b`（src/tests）命中=' + hits.length + (hits.length ? ' ✗:\n  ' + hits.join('\n  ') : ' ⇒ 0 ✓'))
if (hits.length) fail += 1
const rerun = vitest(['--project', 'dom', 'tests/renderer/auth-tier-composer-dom.test.tsx'])
const rsum = strip(rerun.stdout || '').split('\n').filter((l) => /^\s*(Tests|Test Files)\s/.test(l)).map((l) => l.trim()).join(' | ')
console.log('复跑 composer-dom exit=' + rerun.status + ' ' + rsum)
if (rerun.status !== 0) fail += 1
for (const rel of Object.keys(BASE)) {
  const same = md5(rel) === BASE[rel].hash && wcl(rel) === BASE[rel].lines
  console.log('FINAL ' + rel.split('/').pop().padEnd(34) + ' md5=' + md5(rel) + ' wc=' + wcl(rel) + (same ? ' ✓ 同值' : ' ✗ 漂'))
  if (!same) fail += 1
}
console.log('\nE3607B_EXIT=' + fail)
