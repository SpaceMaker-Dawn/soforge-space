// 1097 第 36 轮 · N-1 注释盲加固的反向注入探针（e36-05）
// 四段：① 纯串算（旧口径=全文本 / 新口径=代码面，在三档状态下的计数读数）
//       ② L2 旧口径 + 单枚注释化 ⇒ 必须「仍绿」＝复现评审报的假绿（盲区成立）
//       ③ L3 新口径 + 单枚注释化 ⇒ 必须红（工单硬要求的反向探针）④ L4 新口径 + 全七枚注释化 ⇒ 必须红
//       r36 效力件不读源文件 ⇒ 它在②③④恒绿，正是「单靠效力层堵不住注释化」的那半边证据（每次跑都把它一起跑）。
// 纪律（沿 r34 / e36-00）：注入一律等行（不增删行）；注入串带 `probe:` 前缀；每条腿跑完把先前读入的原始字节整文件回写，
//       再复算 md5 + `wc -l` 与基线同值；收尾做 `probe:` 字面残留普查与全量复跑。
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const DESKTOP = join(ROOT, 'apps/desktop')
const WV = 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx'
const ST = 'apps/desktop/tests/renderer/auth-tier-storage.test.ts'
const EFF = 'apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts'
const PREFS = 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts'
const SITES = [824, 1452, 1565, 2443, 2475, 2573, 2639] // 七枚指针写点
const MARK = '// probe:N-1 整行注释化（needle 串仍在原行内） '
const OLD_FILTER_LINE = "    const workspace = read(WORKSPACE) /* probe:N-1 暂退旧口径 */ // 装配锁 needle 来源：七枚写点见 `tests/renderer/auth-tier-storage.test.ts:379`"
const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')
const abs = (rel) => join(ROOT, rel)
const md5 = (rel) => createHash('md5').update(readFileSync(abs(rel))).digest('hex')
const wcl = (rel) => Number(spawnSync('wc', ['-l', rel], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().split(/\s+/)[0])
const codeFace = (t) => t.split(/\r?\n/).filter((l) => !l.trimStart().startsWith('//')).join('\n')
const count = (t, re) => (t.match(re) || []).length

const BASE = {}
for (const rel of [WV, ST, EFF, PREFS]) BASE[rel] = { hash: md5(rel), lines: wcl(rel) }
const snapshot = new Map()
const inject = (rel, fn) => {
  const raw = readFileSync(abs(rel), 'utf8')
  snapshot.set(rel, raw)
  const sep = raw.includes('\r\n') ? '\r\n' : '\n'
  const parts = raw.split(sep)
  fn(parts)
  writeFileSync(abs(rel), parts.join(sep), 'utf8')
}
const restore = () => {
  for (const [rel, raw] of snapshot) writeFileSync(abs(rel), raw, 'utf8')
  snapshot.clear()
}
const commentLines = (nums) => (parts) => {
  for (const n of nums) {
    const i = n - 1
    if (parts[i].trimStart().startsWith('//')) throw new Error('' + n + ' 行本来就是注释，探针形制不对')
    const indent = parts[i].match(/^\s*/)[0]
    parts[i] = indent + MARK + parts[i].slice(indent.length)
  }
}
const runNode = (files) => {
  const r = spawnSync('npx', ['vitest', 'run', '--project', 'node', ...files], {
    cwd: DESKTOP, encoding: 'utf8', shell: process.platform === 'win32', env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })
  const out = strip(r.stdout || '') + strip(r.stderr || '')
  return {
    status: r.status,
    summary: out.split('\n').filter((l) => /^\s*(Tests|Test Files)\s/.test(l)).map((l) => l.trim()),
    red: [...out.matchAll(/^\s*(?:FAIL|×)\s.*$/gm)].map((m) => m[0].replace(/\s+/g, ' ').trim()),
    msgs: [...out.matchAll(/→\s*(生产写点仍恰好七枚[^\n]*|触发面必须正好七枚[^\n]*|[^\n]*之后没挂 syncAuthTierMirror\(\))/g)].map((m) => m[0].replace('→', '').trim().slice(0, 130)),
  }
}

console.log('== 基线（三枚探针面 + prefs）==')
for (const rel of Object.keys(BASE)) console.log('  ' + rel + '  md5=' + BASE[rel].hash + '  wc=' + BASE[rel].lines)

let fail = 0
console.log('\n== ① 纯串算：三档状态下的两枚计数 ==')
for (const [label, nums] of [['真文件', []], ['仅 :2573 注释化', [2573]], ['全七枚注释化', SITES]]) {
  if (nums.length) inject(WV, commentLines(nums))
  const t = readFileSync(abs(WV), 'utf8')
  const WRITES = ['writeLastWorkspace(userIdRef.current, next)', 'writeLastWorkspace(targetUserId, activeId)', 'writeLastWorkspace(targetUserId, next?.id ?? null)', 'writeLastWorkspace(userIdRef.current, workspace.id)', 'writeLastWorkspace(userIdRef.current, record.id)', 'writeLastWorkspace(userIdRef.current, activeWorkspaceIdRef.current)', 'writeLastWorkspace(userIdRef.current, session.workspaceId)']
  const inRaw = WRITES.filter((w) => t.includes(w + '; syncAuthTierMirror()')).length
  const inFace = WRITES.filter((w) => codeFace(t).includes(w + '; syncAuthTierMirror()')).length
  console.log('  ' + label.padEnd(14) + ' 旧口径(全文本)=' + count(t, /writeLastWorkspace\(/g) + '/' + count(t, /; syncAuthTierMirror\(\)/g) + ' 枚 needle 在文=' + inRaw + '/7' +
    '  |  新口径(代码面)=' + count(codeFace(t), /writeLastWorkspace\(/g) + '/' + count(codeFace(t), /; syncAuthTierMirror\(\)/g) + ' 枚 needle 在代码面=' + inFace + '/7' +
    '  ⇒ 旧口径三档恒 7/7+7/7（=盲），新口径 7→6→0')
  restore()
  if (md5(WV) !== BASE[WV].hash || wcl(WV) !== BASE[WV].lines) { console.log('  回退失败 ✗'); fail += 1 }
}
console.log('  回退后 ' + WV + ' md5=' + md5(WV) + ' wc=' + wcl(WV) + ' ⇒ 同值 ✓')

const LEGS = [
  { id: 'L1 新口径 · 真文件', files: [ST, EFF], expectGreen: true, inj: () => {} },
  { id: 'L2 旧口径 · 仅 :2573 注释化（复现评审假绿：应仍 GREEN）', files: [ST, EFF], expectGreen: true, inj: () => { inject(WV, commentLines([2573])); inject(ST, (p) => { p[377] = OLD_FILTER_LINE }) } },
  { id: 'L3 新口径 · 仅 :2573 注释化（工单硬要求：必须 RED）', files: [ST, EFF], expectGreen: false, inj: () => inject(WV, commentLines([2573])) },
  { id: 'L4 新口径 · 全七枚注释化（必须 RED）', files: [ST, EFF], expectGreen: false, inj: () => inject(WV, commentLines(SITES)) },
  { id: 'L5 新口径 · :2573 用块注释包住整行（登记残余盲区：应仍 GREEN）', files: [ST, EFF], expectGreen: true, inj: () => inject(WV, (parts) => { const i = 2572; if (parts[i].trimStart().startsWith('//')) throw new Error('形制不对'); if (parts[i].includes('*/')) throw new Error('行内含 */，块注释形制不成立'); parts[i] = '      /* probe:N-1 块注释包住整行 ' + parts[i].trimStart() + ' */' }) },
]
for (const leg of LEGS) {
  const before = { [WV]: wcl(WV), [ST]: wcl(ST) }
  leg.inj()
  const during = { [WV]: wcl(WV), [ST]: wcl(ST) }
  const res = runNode(leg.files.map((f) => f.replace(/^apps\/desktop\//, '')))
  const green = res.status === 0
  restore()
  console.log('\n## ' + leg.id)
  console.log('  exit=' + res.status + ' ⇒ ' + (green ? 'GREEN' : 'RED') + '（期望 ' + (leg.expectGreen ? 'GREEN' : 'RED') + ' ⇒ ' + (green === leg.expectGreen ? '判定符合 ✓' : '判定不符 ✗') + '）')
  console.log('  ' + res.summary.join(' | '))
  for (const m of res.msgs.slice(0, 8)) console.log('    断言消息: ' + m)
  for (const n of res.red.slice(0, 8)) console.log('    - ' + n.slice(0, 160))
  console.log('  行位：' + WV + ' ' + before[WV] + '→' + during[WV] + (before[WV] === during[WV] ? '（零位移 ✓）' : '（位移 ✗）') + '；' + ST + ' ' + before[ST] + '→' + during[ST] + (before[ST] === during[ST] ? '（零位移 ✓）' : '（位移 ✗）'))
  for (const rel of Object.keys(BASE)) {
    const ok = md5(rel) === BASE[rel].hash && wcl(rel) === BASE[rel].lines
    if (!ok) console.log('  回退未复原 ✗ ' + rel + ' md5=' + md5(rel) + '/' + BASE[rel].hash + ' wc=' + wcl(rel) + '/' + BASE[rel].lines)
    if (!ok) fail += 1
  }
  if (green !== leg.expectGreen) fail += 1
}

console.log('\n== 收尾：注入串字面残留普查 + 全量复跑 ==')
const grep = spawnSync('grep', ['-rnF', 'probe:N-1', 'apps/desktop/src', 'apps/desktop/tests'], { cwd: ROOT, encoding: 'utf8' })
const hits = (grep.stdout || '').trim().split('\n').filter(Boolean)
console.log('  注入串 `probe:N-1` 命中=' + hits.length + (hits.length ? '（须为 0）:\n    ' + hits.join('\n    ') : ' ⇒ 无残留 ✓'))
if (hits.length) fail += 1
const loose = spawnSync('grep', ['-rnF', 'probe:', 'apps/desktop/src', 'apps/desktop/tests'], { cwd: ROOT, encoding: 'utf8' })
const looseHits = (loose.stdout || '').trim().split('\n').filter(Boolean)
console.log('  宽口径 `probe:` 命中=' + looseHits.length + '（登记用，非失败）：' + (looseHits.length ? looseHits.join('  |  ').slice(0, 300) : '0'))
console.log('    ⇒ 该命中是 `auth-tier-composer-dom.test.tsx:237` 的变量声明 `const probe: AuthTierDescriptor`（属 d3605a4 已提交代码，`grep -F "probe:"` 的同名巧合，不是注入残留）')
const fin = runNode(['tests/renderer/auth-tier-storage.test.ts', 'tests/renderer/auth-tier-scope-mirror-r36.test.ts'])
console.log('  复跑 exit=' + fin.status + ' ' + fin.summary.join(' | '))
if (fin.status !== 0) fail += 1
for (const rel of Object.keys(BASE)) console.log('  FINAL ' + rel + ' md5=' + md5(rel) + ' wc=' + wcl(rel) + (md5(rel) === BASE[rel].hash && wcl(rel) === BASE[rel].lines ? ' ✓ 同值' : ' ✗ 漂'))
console.log('\n注 1：L3/L4 只报出「第一枚掉的 needle」——`for` 循环里的 expect 遇错即止，计数锁的 6/6、0/0 读数由 ① 段在同一注入态下独立复算给出。')
console.log('注 2：L5 是残余盲区登记，不是达标腿——工单只要求剔「trimStart 后以 // 开头的整行」（并明确禁止剥「// 到行尾」以免误剔 WV 内含 // 的串），故 `/* … */` 包住整行这种注释化形制本批仍不敏感；WV 现内有 104 行以 `*` 开头、44 行含 `/*`，真要覆盖需另拍一条口径。')
console.log('\nE3605_EXIT=' + fail)
