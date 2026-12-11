// 1097 第 36 轮 · N-4 同族锁全量补齐的反向注入探针（e36-07）
// 四段：① needle 行形制普查——每枚 needle 在生产源里分别落在代码行 / 整行 `//` 注释行 / ` * `|`/*` 注释行上几枚，
//         用来判定「转代码面是否真的取得敏感性」（块注释形制不在工单口径内 ⇒ 诚实登记为残余）。
//       ② 逐枚两档对照：旧口径（读侧回退到 `git show HEAD:` 的字节）+ 整行注释化 ⇒ 期望仍 GREEN（复现假绿）；
//         新口径（本批代码面）+ 同一注入 ⇒ 期望 RED（工单硬要求的反向探针，逐枚）。
//       ③ registry 件反证：该例两枚判据本就是行锚定正则（`^export …` / `^\s*(?:type\s+)?X,?$`），
//         旧口径下注释化即红 ⇒ 不属该族，本批不转（附注入态的 vitest 实录）。
//       ④ 收尾：原始字节回写 + md5/`wc -l` 双校验 + `probe:N-4` 字面残留普查 + 五件全量复跑。
// 纪律（沿 e36-05）：注入一律等行；旧口径态直接取 HEAD 字节（不做字符串手术）；注入串带 `probe:N-4` 前缀；
//       vitest 一律 `node <root>/node_modules/vitest/vitest.mjs`（shell:false，中文/反引号参数不经 cmd.exe）。
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../../..')
const DESKTOP = join(ROOT, 'apps/desktop')
const VITEST = join(ROOT, 'node_modules/vitest/vitest.mjs')
const MARK = '// probe:N-4 整行注释化（needle 串仍在原行内） '

const R = 'apps/desktop/src/renderer/src'
const SRC = {
  WV: `${R}/components/WorkspaceView.tsx`,
  APP: `${R}/App.tsx`,
  PREFS: `${R}/services/auth-tier-prefs.ts`,
  CHIP: `${R}/components/workspace/AuthTierChip.tsx`,
  SETTINGS: `${R}/components/settings/SettingsAuthTierSection.tsx`,
  COMPOSER: `${R}/components/WorkspaceComposer.tsx`,
  AGENTS: `${R}/services/agents.ts`,
  MENU: `${R}/components/workspace/AuthTierMenu.tsx`,
  REGISTRY: `${R}/workspace/authTiers.ts`,
  FACADE: `${R}/workspace/authTier.ts`,
}
const T = {
  ST: 'apps/desktop/tests/renderer/auth-tier-storage.test.ts',
  HR: 'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts',
  R36: 'apps/desktop/tests/renderer/auth-tier-scope-mirror-r36.test.ts',
  CD: 'apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx',
  RG: 'apps/desktop/tests/renderer/auth-tier-registry.test.ts',
}
const PROJECT = { ST: 'node', HR: 'node', R36: 'node', CD: 'dom', RG: 'node' }
const CONVERTED = ['ST', 'HR', 'R36', 'CD'] // 本批改了读侧的四件（RG 不改，作反证）

const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')
const abs = (rel) => join(ROOT, rel)
const md5 = (rel) => createHash('md5').update(readFileSync(abs(rel))).digest('hex')
const wcl = (rel) => Number(spawnSync('wc', ['-l', rel], { cwd: ROOT, encoding: 'utf8' }).stdout.trim().split(/\s+/)[0])
const headBuf = (rel) => {
  const r = spawnSync('git', ['show', 'HEAD:' + rel], { cwd: ROOT, encoding: 'buffer' })
  if (r.status !== 0) throw new Error('git show failed: ' + rel)
  return r.stdout
}
const codeFace = (t) => t.split(/\r?\n/).filter((l) => !l.trimStart().startsWith('//')).join('\n')
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const snapshot = new Map()
const inject = (rel, nums) => {
  if (!snapshot.has(rel)) snapshot.set(rel, readFileSync(abs(rel), 'utf8'))
  const raw = snapshot.get(rel)
  const sep = raw.includes('\r\n') ? '\r\n' : '\n'
  const parts = raw.split(sep)
  for (const n of nums) {
    const i = n - 1
    if (parts[i].trimStart().startsWith('//')) throw new Error(rel + ':' + n + ' 本来就是整行注释，探针形制不对')
    const indent = parts[i].match(/^\s*/)[0]
    parts[i] = indent + MARK + parts[i].slice(indent.length)
  }
  writeFileSync(abs(rel), parts.join(sep), 'utf8')
}
const restore = () => {
  for (const [rel, text] of snapshot) writeFileSync(abs(rel), text, 'utf8')
  snapshot.clear()
}
const put = (rel, buf) => writeFileSync(abs(rel), buf)

const run = (key, pattern) => {
  const args = [VITEST, 'run', '--project', PROJECT[key], T[key].replace('apps/desktop/', '')]
  if (pattern) args.push('-t', pattern)
  const r = spawnSync(process.execPath, args, {
    cwd: DESKTOP, encoding: 'utf8', shell: false,
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })
  const out = strip(r.stdout || '') + strip(r.stderr || '')
  const tline = out.split('\n').find((l) => /^\s*Tests\s/.test(l)) || ''
  const num = (re) => Number(tline.match(re)?.[1] ?? 0)
  return {
    exit: r.status,
    green: r.status === 0,
    summary: out.split('\n').filter((l) => /^\s*(Tests|Test Files)\s/.test(l)).map((l) => l.trim()),
    passed: num(/(\d+) passed/),
    failed: num(/(\d+) failed/),
    skipped: num(/(\d+) skipped/),
    arrows: [...out.matchAll(/→\s*([^\n]{0,150})/g)].map((m) => m[1].trim()).slice(0, 3),
    msgs: [...out.matchAll(/AssertionError:\s*([^\n]{0,150})/g)].map((m) => m[1].trim()).slice(0, 3),
    failTitles: [...out.matchAll(/(?:FAIL|×)\s+\S+\s+>\s+([^\n]{0,130})/g)].map((m) => m[1].trim()).slice(0, 3),
  }
}
const titleAt = (key, ln) => {
  const lines = readFileSync(abs(T[key]), 'utf8').replace(/\r/g, '').split('\n')
  for (let i = ln - 1; i >= 0; i--) {
    const m = lines[i].match(/^\s*test\('(.+)', /)
    if (m) return m[1]
  }
  throw new Error(T[key] + ':' + ln + ' 往上找不到 test(')
}

let fail = 0
const NEW = {}
for (const key of CONVERTED) NEW[key] = readFileSync(abs(T[key]))
const SRCBASE = {}
for (const rel of Object.values(SRC)) SRCBASE[rel] = { hash: md5(rel), lines: wcl(rel) }

console.log('== 基线（HEAD 45cfd4e；四枚测试件须已是本批 NEW 态）==')
for (const key of CONVERTED) {
  const same = Buffer.compare(headBuf(T[key]), NEW[key]) === 0
  console.log('  ' + T[key].split('/').pop().padEnd(42) + ' wc=' + wcl(T[key]) + ' md5=' + md5(T[key]) + ' 与 HEAD 字节' + (same ? '相同 ⇒ 本批未改 ✗' : '不同 ⇒ 本批已改 ✓'))
  if (same) fail += 1
}
for (const rel of Object.values(SRC)) console.log('  生产源 ' + rel.split('/').pop().padEnd(34) + ' wc=' + SRCBASE[rel].lines + ' md5=' + SRCBASE[rel].hash)

console.log('\n== ① needle 行形制普查（代码行 / 整行 // 注释行 / 块注释行）==')
const NEEDLES = [
  ['WV', "import { pruneSessionTiers, pruneWorkspaceTierDefaults, resetAuthTierMemory, syncAuthTierMirror } from '@/services/auth-tier-prefs'", 'ST:366 + HR:89'],
  ['WV', 'pruneWorkspaceDefaults(workspaceRecords.flatMap((item) => [item.id, item.remoteId]))', 'ST:369'],
  ['WV', 'resetAuthTierMemory(); void handlersRef.current?.loadSessions()', 'R36:160 + HR:185'],
  ['WV', 'authTierSessionId={activeSessionId}', 'CD:512'],
  ['WV', 'const session = ensureActiveSession(', 'CD:518'],
  ['WV', 'resetAuthTierMemory()', 'HR:69/186/188 计数'],
  ['APP', 'resetAuthTierMemory()', 'HR:69 计数=3'],
  ['PREFS', 'storeSessionTier(sessionId, tier)', 'ST:337'],
  ['PREFS', 'dropOwnedSessionTier(sessionId)', 'ST:353'],
  ['PREFS', 'runtimeDefaultTier = null; hydrateAuthTierMemory()', 'ST:345-347 + R36:161'],
  ['PREFS', 'return readLastWorkspace(currentUid())', 'R36:162（跨行 needle 中段）'],
  ['PREFS', 'return ownedRow(WS_PREFIX + scope)?.[DEFAULT_TIER_FIELD]', 'R36:163'],
  ['CHIP', 'writeSessionTier(sessionId, tier)', 'ST:361'],
  ['SETTINGS', 'writeWorkspaceDefaultTier(tier)', 'ST:363'],
  ['SETTINGS', 'const stored = hasWorkspaceDefaultTier(); const scoped = hasTierScope()', 'CD:701'],
  ['COMPOSER', 'useAuthTierMenu(authTierSessionId ?? null)', 'CD:514'],
  ['AGENTS', '...authTierRunPolicy(typeof input.sessionId === ', 'CD:526 + CD:527 计数'],
  ['MENU', 'selectableAuthTiers()', 'CD:290（本批不转，见注 1）'],
]
for (const [k, needle, where] of NEEDLES) {
  const lines = readFileSync(abs(SRC[k]), 'utf8').replace(/\r/g, '').split('\n')
  const hit = lines.filter((l) => l.includes(needle))
  const slash = hit.filter((l) => l.trimStart().startsWith('//')).length
  const block = hit.filter((l) => !l.trimStart().startsWith('//') && (/^\s*\*/.test(l) || /^\s*\/\*/.test(l))).length
  const code = hit.length - slash - block
  const sensitive = code > 0 && slash === 0 && block === 0
  console.log('  ' + k.padEnd(9) + ' 命中 ' + String(hit.length).padStart(2) + '（代码 ' + code + ' / 整行 // ' + slash + ' / 块注释 ' + block + '）⇒ ' + (sensitive ? '转代码面即敏感 ✓' : '注释面有残留，转了不敏感 ✗') + '  ' + where)
  if (slash > 0) fail += 1
}

const PROBES = [
  { id: 'P-N4a', key: 'ST', src: 'PREFS', lines: [102], anchor: 337, lock: '⑤ 组「写侧函数体内真的调落盘函数」：`chipBody` toContain(storeSessionTier(sessionId, tier))' },
  { id: 'P-N4b', key: 'ST', src: 'PREFS', lines: [144], anchor: 353, lock: '⑤ 组「回收面两条 prune」：`pruneBody` toContain(dropOwnedSessionTier(sessionId))' },
  { id: 'P-N4c', key: 'ST', src: 'PREFS', lines: [151], anchor: 345, lock: '⑤ 组「复位那条腿是先清、再载盘、最后推镜像」：两枚 indexOf 顺序锁' },
  { id: 'P-N4d', key: 'ST', src: 'CHIP', lines: [58], anchor: 361, lock: '⑤ 组「三处生产调用点」：`read(CHIP)` toContain' },
  { id: 'P-N4e', key: 'ST', src: 'SETTINGS', lines: [37], anchor: 363, lock: '⑤ 组「三处生产调用点」：settings toContain(writeWorkspaceDefaultTier(tier))' },
  { id: 'P-N4f', key: 'ST', src: 'WV', lines: [82], anchor: 366, lock: '工单点名 `:365` 名下锁①：S-3 合并后的 import 同形串（同腿验 `:367` toBeNull 不误报）' },
  { id: 'P-N4g', key: 'ST', src: 'WV', lines: [1438], anchor: 368, lock: '工单点名 `:365` 名下锁②：`pruneWorkspaceTierDefaults(` 计数 2→1 + `:369` 同句 needle' },
  { id: 'P-N4h', key: 'HR', src: 'APP', lines: [575], anchor: 65, lock: '源码锁①：挂载 effect 同形串 + 全文件计数 3→2' },
  { id: 'P-N4i', key: 'HR', src: 'APP', lines: [501], anchor: 79, lock: '源码锁②：`handleLogout()` 体内 `resetMembershipNotice(); resetAuthTierMemory()`' },
  { id: 'P-N4j', key: 'HR', src: 'APP', lines: [516], anchor: 170, lock: '源码锁④：`handleAuthExpired()` 体内同形串 + 体内计数 1→0' },
  { id: 'P-N4k', key: 'HR', src: 'WV', lines: [82], anchor: 89, lock: '工单点名 `:89`：WV 合并 import 同形串（源码锁③）' },
  { id: 'P-N4l', key: 'HR', src: 'WV', lines: [1369], anchor: 84, lock: '源码锁③：prune 同句 needle + `pruneSessionTiers\\(docs\\.map` 计数 1→0' },
  { id: 'P-N4m', key: 'HR', src: 'WV', lines: [1100], anchor: 185, lock: '工单点名 `:186` 一族：effect 同形串 + WV 计数 1→0 + `:188` 跨文件计数 4→3' },
  { id: 'P-N4n', key: 'R36', src: 'WV', lines: [1100], anchor: 160, lock: '顺序源码锁：WV `resetAuthTierMemory(); void …loadSessions()`' },
  { id: 'P-N4o', key: 'R36', src: 'PREFS', lines: [151], anchor: 161, lock: '顺序源码锁：prefs `runtimeDefaultTier = null; hydrateAuthTierMemory()`' },
  { id: 'P-N4p', key: 'R36', src: 'PREFS', lines: [248], anchor: 162, shape: 'already', lock: '顺序源码锁：prefs `tierScopeId()` 的跨行 needle 中段行（跨行同形串对整行前缀天然敏感 ⇒ 期望两档同红，属族外证据）' },
  { id: 'P-N4q', key: 'R36', src: 'PREFS', lines: [293], anchor: 163, lock: '顺序源码锁：prefs `return ownedRow(WS_PREFIX + scope)?…`' },
  { id: 'P-N4r', key: 'CD', src: 'WV', lines: [3690], anchor: 512, lock: 'V5-05：`authTierSessionId={activeSessionId}`' },
  { id: 'P-N4s', key: 'CD', src: 'COMPOSER', lines: [257], anchor: 514, lock: 'V5-05：`useAuthTierMenu(authTierSessionId ?? null)`（`:513` 是 JSX 起始行，注释化即语法崩 ⇒ 以同读侧本枚代证）' },
  { id: 'P-N4t', key: 'CD', src: 'AGENTS', lines: [144], anchor: 526, lock: 'V5-05：`...authTierRunPolicy(typeof input.sessionId === ` + 计数 1→0' },
  { id: 'P-N4u', key: 'CD', src: 'SETTINGS', lines: [29], anchor: 701, lock: 'S-1 组件源码锁：`const stored = …; const scoped = hasTierScope()`' },
]

console.log('\n== ② 逐枚两档对照（旧口径=HEAD 读侧 + 注入 ⇒ 期望 GREEN；新口径=本批代码面 + 同一注入 ⇒ 期望 RED）==')
for (const p of PROBES) {
  const title = titleAt(p.key, p.anchor)
  const pat = esc(title)
  const legs = []
  for (const leg of ['OLD', 'NEW']) {
    try {
      put(T[p.key], leg === 'OLD' ? headBuf(T[p.key]) : NEW[p.key])
      inject(SRC[p.src], p.lines)
      const res = run(p.key, pat)
      const already = p.shape === 'already' // 族外证据腿：旧口径注释化本就红（行锚定 / 跨行同形串），两档同红
      const expectGreen = leg === 'OLD' && !already
      const executed = res.passed + res.failed
      const green1 = res.failed === 0 && executed === 1 // 只看 exit 码会假绿：`-t` 没命中任何例时 vitest 仍 exit 0、全部 skipped
      const ok = green1 === expectGreen && res.exit === (expectGreen ? 0 : 1)
      if (!ok) fail += 1
      legs.push({ leg, ...res, ok, green: green1 })
      console.log('\n  ' + p.id + ' [' + leg + ' 口径] ' + p.lock)
      console.log('    注入 ' + SRC[p.src].split('/').pop() + ':' + p.lines.join(',') + '｜跑 ' + T[p.key].split('/').pop() + ' -t 该例（实际执行 ' + executed + ' 例：通过 ' + res.passed + ' / 失败 ' + res.failed + ' / 跳过 ' + res.skipped + (executed === 1 ? ' ⇒ 过滤命中单例 ✓' : ' ⇒ 过滤没命中，本腿不可用 ✗') + '）')
      console.log('    exit=' + res.exit + ' ⇒ ' + (green1 ? 'GREEN' : 'RED') + '（期望 ' + (expectGreen ? 'GREEN' : 'RED') + ' ⇒ ' + (ok ? '符合 ✓' : '不符 ✗') + '）｜' + res.summary.join(' | '))
      for (const m of [...res.arrows, ...res.msgs].slice(0, 2)) console.log('      断言消息: ' + m.slice(0, 150))
      for (const t of res.failTitles.slice(0, 2)) console.log('      红在: ' + t.slice(0, 150))
    } finally {
      restore()
      for (const rel of Object.values(SRC)) {
        if (md5(rel) !== SRCBASE[rel].hash || wcl(rel) !== SRCBASE[rel].lines) { console.log('      生产源回退未复原 ✗ ' + rel); fail += 1 }
      }
    }
  }
  const verdict = legs[0].ok && legs[1].ok
  console.log('  ' + p.id + ' 判定 ' + legs.map((l) => l.leg + ':' + (l.green ? 'GREEN' : 'RED')).join(' → ') + (verdict ? (p.shape === 'already' ? ' ⇒ 两档同红：该枚本就敏感，敏感性非由本批取得（族外证据）✓' : ' ⇒ 假绿已被本枚锁堵住 ✓') : ' ⇒ 判定不符，须查 ✗'))
  if (!verdict) fail += 1
}

console.log('\n== ③ registry 件反证（该例的敏感面由行锚定正则承担 ⇒ 不属该族，本批不转）==')
{
  const lines = readFileSync(abs(SRC.FACADE), 'utf8').replace(/\r/g, '').split('\n')
  const idxs = lines.map((l, i) => [l.trim(), i]).filter(([t]) => t === 'type AuthTierTone,').map(([, i]) => i)
  if (idxs.length < 2) {
    console.log('  门面里 `  type AuthTierTone,` 只找到 ' + idxs.length + ' 枚（形制预期 2 枚：import 花括号 + export 花括号）⇒ 反证形制不成立，须改判 ✗')
    fail += 1
  } else {
    const injected = lines.slice()
    for (const i of idxs) injected[i] = '  ' + MARK + lines[i].trimStart()
    const raw = injected.join('\n')
    const face = codeFace(raw)
    const registry = readFileSync(abs(SRC.REGISTRY), 'utf8').replace(/\r/g, '')
    const names = [...registry.matchAll(/^export (?:const|function|interface|type) (\w+)/gm)].map((m) => m[1])
    const fwd = (t, n) => new RegExp('^\\s*(?:type\\s+)?' + n + ',?$', 'm').test(t)
    const diff = names.filter((n) => fwd(raw, n) !== fwd(face, n))
    console.log('  门面第 ' + idxs.map((i) => i + 1).join(' 与 ') + ' 行（import 块 + export 块同名两枚）一并整行注释化；读侧=HEAD 全文本（本批未改 registry 件）：')
    console.log('    子串口径 toContain("AuthTierTone") = ' + raw.includes('AuthTierTone') + ' ⇒ 这枚 needle 在注释里还在（若只有它就假绿）')
    console.log('    行锚定口径 forwarded(AuthTierTone) 全文本=' + fwd(raw, 'AuthTierTone') + ' / 代码面=' + fwd(face, 'AuthTierTone') + ' ⇒ 两口径同判不匹配，该例本就红')
    console.log('    两口径 forwarded() 在 ' + names.length + ' 枚导出名上的读数差异=' + diff.length + ' 枚 ⇒ ' + (diff.length ? '有差异 ✗' : '完全相同 ⇒ 转代码面不改变该例任何读数，不属该族 ✓'))
    try {
      inject(SRC.FACADE, idxs.map((i) => i + 1))
      const res = run('RG', esc('注册表每一个导出都能在门面里找到同名转发'))
      console.log('    实录（未转的 HEAD 读侧 + 注入）exit=' + res.exit + ' ⇒ ' + (res.green ? 'GREEN ⇒ 该例也注释盲，须改判并扩面 ✗' : 'RED ⇒ 旧口径即红，确认族外 ✓') + '｜' + res.summary.join(' | '))
      for (const m of [...res.arrows, ...res.msgs].slice(0, 3)) console.log('      断言消息: ' + m.slice(0, 150))
      for (const t of res.failTitles.slice(0, 3)) console.log('      红在: ' + t.slice(0, 150))
      if (res.green) fail += 1
    } finally {
      restore()
    }
  }
}

console.log('\n== ④ 收尾：残留普查 + 五件全量复跑 ==')
for (const key of CONVERTED) put(T[key], NEW[key])
const hits = (spawnSync('grep', ['-rnF', 'probe:N-4', 'apps/desktop/src', 'apps/desktop/tests'], { cwd: ROOT, encoding: 'utf8' }).stdout || '').trim().split('\n').filter(Boolean)
console.log('  注入串 `probe:N-4` 在 src/tests 命中=' + hits.length + (hits.length ? ' ✗:\n    ' + hits.join('\n    ') : ' ⇒ 代码面无残留 ✓'))
if (hits.length) fail += 1
const docHits = (spawnSync('grep', ['-rlF', 'probe:N-4', 'docs'], { cwd: ROOT, encoding: 'utf8' }).stdout || '').trim().split('\n').filter(Boolean)
console.log('  取证面 `probe:N-4` 命中文件=' + docHits.length + '（登记用，非失败）：' + docHits.map((f) => f.split('/').pop()).join('  |  ') + ' ⇒ 均为本件脚本与读数件自身（MARK 常量、注 1/注 2、本行统计句）')
const loose = (spawnSync('grep', ['-rnF', 'probe:', 'apps/desktop/src', 'apps/desktop/tests'], { cwd: ROOT, encoding: 'utf8' }).stdout || '').trim().split('\n').filter(Boolean)
console.log('  宽口径 `probe:` 命中=' + loose.length + '（登记用，非失败）：' + loose.map((l) => l.split(':')[0].split('/').pop() + ':' + l.split(':')[1]).join('  |  ').slice(0, 240))
for (const key of Object.keys(T)) {
  const res = run(key, null)
  console.log('  复跑 ' + T[key].split('/').pop().padEnd(42) + ' exit=' + res.exit + ' ' + res.summary.join(' | '))
  if (res.exit !== 0) fail += 1
}
for (const rel of Object.values(SRC)) {
  const ok = md5(rel) === SRCBASE[rel].hash && wcl(rel) === SRCBASE[rel].lines
  console.log('  FINAL 生产源 ' + rel.split('/').pop().padEnd(32) + ' md5=' + md5(rel) + ' wc=' + wcl(rel) + (ok ? ' ✓ 与开工同值' : ' ✗ 漂'))
  if (!ok) fail += 1
}
for (const key of CONVERTED) console.log('  FINAL 测试件 ' + T[key].split('/').pop().padEnd(36) + ' md5=' + md5(T[key]) + ' wc=' + wcl(T[key]))
console.log('\n注 1：MENU `selectableAuthTiers()` 落在 2 枚代码行 + 2 枚 `/** `|` * ` 块注释行 ⇒ 工单口径（只剔整行 //）转了也不敏感，本批不转该枚，登记为块注释残余（与 e36-05 L5 同族）。')
console.log('注 2：WV `const session = ensureActiveSession(` 有 4 枚代码行（:678/:2808/:3181/:3230），注释化单枚不掉 needle ⇒ CD:518 这条锁的敏感性不由本批取得，按实测登记。')
console.log('\nE3607_EXIT=' + fail)
