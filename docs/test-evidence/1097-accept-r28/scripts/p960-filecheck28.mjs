// p960-filecheck28.mjs — 第 28 轮证据入库自证：脚本/读数指纹 + 残留扫描 + 零字节 + git 可见性 + 截图互异与常量自证
// 输出两份：p960-script-fingerprint28.out（指纹，未脱敏）、p961-filing-selfcheck28.out（判据）。
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, basename } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = 'D:/code/github/soforge-space'
const EV = `${ROOT}/docs/test-evidence/1097-accept-r28`
const md5 = (p) => createHash('md5').update(readFileSync(p)).digest('hex')
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const A = [], B = []
const LA = (k, v) => A.push(`${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)
const LB = (k, v) => B.push(`${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)

// 1) 指纹（本脚本自身不参与，否则自指）
const scripts = readdirSync(`${EV}/scripts`).filter((f) => f !== 'p960-filecheck28.mjs').sort()
for (const f of scripts) LA('SCRIPT', { name: f, bytes: statSync(`${EV}/scripts/${f}`).size, md5: md5(`${EV}/scripts/${f}`) })
const outs = readdirSync(EV).filter((f) => f.endsWith('.out') && f !== 'p960-script-fingerprint28.out').sort()
for (const f of outs) LA('READING', { name: f, bytes: statSync(`${EV}/${f}`).size, md5: md5(`${EV}/${f}`) })
LA('SELF_NOT_PINNED', 'p960-filecheck28.mjs / p960-script-fingerprint28.out 不在本表内（自指）')
writeFileSync(`${EV}/p960-script-fingerprint28.out`, A.join('\n') + '\n', 'utf8')

// 2) 入库判据
const all = [...outs.map((f) => `${EV}/${f}`), ...scripts.map((f) => `${EV}/scripts/${f}`)]
LB('COUNTS', { readings: outs.length, scripts: scripts.length + 1, mjs: 0 })
LB('ZERO_BYTE', all.filter((p) => statSync(p).size === 0).map(basename))
// 残留扫描：把 32+ 位类令牌串列出并分类（哈希/指纹放行，其余点名）
const suspects = []
for (const p of all) {
  const txt = readFileSync(p, 'utf8')
  for (const m of txt.matchAll(/[A-Za-z0-9+/=_-]{32,}/g)) {
    const before = txt.slice(Math.max(0, m.index - 60), m.index).replace(/\s+/g, ' ')
    const ok = /(sha256|sha512|md5|sha[0-9a-f]|fnv|renderer|main|index-|asset|artifactId|runId|sessionId|token\\?":\\?"|commit)/i.test(before + ' ' + txt.slice(m.index, m.index + 4))
    if (!ok) suspects.push({ file: basename(p), hit: m[0].slice(0, 12) + '…' + m[0].slice(-6), len: m[0].length, before: before.slice(-56) })
  }
}
LB('SUSPECT_LONG_STRING_COUNT', suspects.length)
LB('SUSPECTS', suspects.slice(0, 25))
// 明确禁词：真实凭据字段值 / 凭据路径内容
for (const pat of [/refreshToken\\?["']?\s*:\s*\\?["'][A-Za-z0-9+/=_-]{16,}/g, /Bearer\s+[A-Za-z0-9+/=_-]{16,}/g, /-----BEGIN/g]) {
  const hits = []
  for (const p of all) { const t = readFileSync(p, 'utf8'); if (pat.test(t)) hits.push(basename(p)) }
  LB('FORBIDDEN', { pattern: String(pat), files: hits })
}
// git 可见性（.log 陷阱）
const ign = []
for (const p of all.concat(readdirSync(`${EV}/shots`).map((s) => `${EV}/shots/${s}`))) {
  try { execFileSync('git', ['check-ignore', '-q', p], { cwd: ROOT, encoding: 'utf8' }); } catch (e) { if (e.status === 0) ign.push(basename(p)) }
}
LB('GIT_IGNORED', ign)
LB('USES_LOG_SUFFIX', readdirSync(EV).filter((f) => f.endsWith('.log')).concat(readdirSync(`${EV}/scripts`).filter((f) => f.endsWith('.log'))))
// 截图互异
const shots = readdirSync(`${EV}/shots`).filter((f) => f.endsWith('.png')).sort()
const smap = shots.map((s) => ({ name: s, bytes: statSync(`${EV}/shots/${s}`).size, md5: md5(`${EV}/shots/${s}`), mtime: statSync(`${EV}/shots/${s}`).mtime.toISOString() }))
LB('SHOTS', smap)
LB('SHOT_MD5_DISTINCT', { total: smap.length, distinct: new Set(smap.map((s) => s.md5)).size, duplicates: smap.length !== new Set(smap.map((s) => s.md5)).size })
// 截图常量自证：脚本里声明的 png 常量是否真被 shotRegion 使用、且落盘文件同名
const shotUsers = []
for (const f of scripts.filter((x) => x.endsWith('.mjs'))) {
  const t = readFileSync(`${EV}/scripts/${f}`, 'utf8')
  const consts = [...t.matchAll(/(SHOT\w*)\s*=\s*['"`]([^'"`]+\.png)['"`]/g)].map((m) => ({ var: m[1], file: basename(m[2]) }))
  const concat = [...t.matchAll(/shotRegion\(\s*`?\$?\{?\w*\}?[^\n]*\.png/g)].length
  const used = [...t.matchAll(/shotRegion\(([^,\n]+)/g)].map((m) => m[1].trim())
  shotUsers.push({ script: f, consts, shotRegionCalls: used.length, callArgs: used, pngSuffixInCalls: concat })
}
LB('SHOT_CONSTANT_USAGE', shotUsers)
LB('SHOT_FILES_ON_DISK', shots)
// git 状态基线对照
const now = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
LB('GIT', { lines: now.length, modified: now.filter((l) => /^ ?M/.test(l)).length, untrackedR28: now.filter((l) => l.includes('1097-accept-r28')).length, srcChanges: now.filter((l) => /^( ?M|\?\?).*(host|apps|packages|core|ui)\//.test(l)).map((s) => s.slice(0, 90)) })
LB('HEAD', execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim())
LB('BUILDS_TOUCHED', { note: '本轮未跑 build/迁移；out 指纹见 p920-artifacts28.out' })
writeFileSync(`${EV}/p961-filing-selfcheck28.out`, B.join('\n') + '\n', 'utf8')
console.log(B.join('\n').slice(0, 4000))
