// p910-sanitize27.mjs — 第 27 轮证据入库：脱敏复制 + 零命中自检 + 「git 可见性」自检（r26 有 5 份 .log 被 .gitignore:49 屏蔽，本轮一律 .out）
import { readFileSync, writeFileSync, readdirSync, mkdirSync, statSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'

const SRC = 'C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r27'
const DST = 'D:/code/github/soforge-space/docs/test-evidence/1097-accept-r27'
const REPO = 'D:/code/github/soforge-space'
const files = process.argv.slice(2)
if (!files.length) { console.log('用法：node p910-sanitize27.mjs <文件…>（文件名一律以 .out 落库）'); process.exit(64) }
mkdirSync(DST, { recursive: true })

const rules = [
  [/(Bearer\s+)[A-Za-z0-9._\-]{8,}/g, '$1<REDACTED>'],
  [/("(?:access|refresh|id)[-_]?token"\s*:\s*")[^"]{6,}(")/gi, '$1<REDACTED>$2'],
  [/\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b/g, '<JWT-REDACTED>'],
  [/\bsk-[A-Za-z0-9]{12,}\b/g, '<SK-REDACTED>'],
  [/\b[0-9a-f]{40,}\b/gi, '<LONGHEX-REDACTED>'],
]
const probes = [/Bearer\s+[A-Za-z0-9._\-]{8,}/, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, /\bsk-[A-Za-z0-9]{12,}\b/, /"(?:access|refresh|id)[-_]?token"\s*:\s*"[^"]{6,}/i, /"token"\s*:\s*"[A-Za-z0-9._\-]{12,}/]
// 长十六进制豁免：这些文件的 40+ 位 hex 是「产物/PNG 指纹」，属于被测证据本体，脱敏会毁掉指纹；凭据类文件不豁免
const HEX_EXEMPT = /(^p900-|^p950-|^p920-|^p930-|^p931-|^p902-|fingerprint|recheck|verify)/

const report = []
for (const f of files) {
  const src = `${SRC}/${f}`
  if (!existsSync(src)) { report.push({ f, ok: false, why: 'missing' }); continue }
  const st = statSync(src)
  let text = readFileSync(src, 'utf8')
  const before = {}
  for (const p of probes) before[p.source.slice(0, 20)] = (text.match(p) || []).length
  const active = HEX_EXEMPT.test(basename(f)) ? rules.slice(0, -1) : rules
  for (const [re, to] of active) text = text.replace(re, to)
  const after = {}
  for (const p of probes) after[p.source.slice(0, 20)] = (text.match(p) || []).length
  const out = basename(f).replace(/\.(log|txt)$/, '.out').replace(/\.out\.out$/, '.out')
  if (/\.(log|txt)$/.test(basename(f)) && out === basename(f)) { /* 保留原名 */ }
  writeFileSync(`${DST}/${out}`, text, 'utf8')
  let ignored = false
  try { execFileSync('git', ['check-ignore', '-q', `docs/test-evidence/1097-accept-r27/${out}`], { cwd: REPO, stdio: 'pipe' }); ignored = true } catch { ignored = false }
  report.push({ f, out, ok: true, srcBytes: st.size, outBytes: Buffer.byteLength(text), before, after, gitIgnored: ignored })
}
console.log(JSON.stringify(report, null, 1))
const residue = readdirSync(DST).filter((f) => f.endsWith('.out')).flatMap((f) => {
  const t = readFileSync(`${DST}/${f}`, 'utf8')
  return probes.filter((p) => p.test(t)).map((p) => `${f}: ${p.source.slice(0, 22)}`)
})
console.log('RESIDUE=' + JSON.stringify(residue))
console.log('INVENTORY=' + JSON.stringify(readdirSync(DST).map((f) => { const p = `${DST}/${f}`; return statSync(p).isDirectory() ? `${f}/` : `${f}:${statSync(p).size}` })))
console.log('ZERO_BYTE=' + JSON.stringify(readdirSync(DST).filter((f) => { const p = `${DST}/${f}`; return !statSync(p).isDirectory() && statSync(p).size === 0 })))
let ign = []
try { ign = execFileSync('git', ['status', '--porcelain', '--ignored', 'docs/test-evidence/1097-accept-r27'], { cwd: REPO, encoding: 'utf8' }).split(/\r?\n/).filter((l) => l.startsWith('!!')) } catch (e) { ign = ['ERR ' + e.message.slice(0, 60)] }
console.log('GIT_IGNORED=' + JSON.stringify(ign))
