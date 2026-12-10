// p941-counts31.mjs — 第 31 轮计数复算：两套模式串（带括号 / 不带括号）× 四个集合
// 用法：node docs/test-evidence/1097-accept-r30/scripts/p941-counts31.mjs <标签>
// 模式串一律拆写（'location' + '.' + 'reload'），本脚本自身不得自命中。
import { readFileSync, readdirSync, statSync, writeFileSync, appendFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const ROOT = 'D:/code/github/soforge-space'
const OUT = join(ROOT, 'docs/test-evidence/1097-accept-r30/p941-counts31.out')
const TAG = process.argv[2] || 'run'
const PAT_A = 'location' + '.' + 'reload' // 不带括号（工单口径）
const PAT_B = PAT_A + '()' // 带括号（第 30 轮口径）

function walk(dir, acc) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'dist' || name === 'out' || name === 'coverage') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, acc)
    else acc.push(p)
  }
  return acc
}

const CODE = ['host', 'apps', 'packages', 'ui'].flatMap((d) => walk(join(ROOT, d), [])).filter((p) => /\.(ts|tsx|js|jsx)$/.test(p))
const DOC_MD = walk(join(ROOT, 'docs'), []).filter((p) => p.endsWith('.md')).concat([join(ROOT, 'AGENTS.md')])
const DOC_MJS = walk(join(ROOT, 'docs'), []).filter((p) => p.endsWith('.mjs'))
const DOC_OTHER = walk(join(ROOT, 'docs'), []).filter((p) => !/\.(md|mjs)$/.test(p))

const rel = (p) => p.replace(/\\/g, '/').replace('D:/code/github/soforge-space/', '')
const hits = (files, pat) => {
  const out = []
  for (const f of files) {
    const ls = readFileSync(f, 'utf8').split(/\r?\n/)
    ls.forEach((l, i) => {
      if (l.includes(pat)) out.push(rel(f) + ':' + (i + 1))
    })
  }
  return out
}

const rows = []
rows.push('=== ' + TAG + ' @ ' + new Date().toISOString() + ' ===')
for (const [nm, pat] of [['A 不带括号', PAT_A], ['B 带括号', PAT_B]]) {
  const a = hits(CODE, pat)
  const b = hits(DOC_MD, pat)
  const c = hits(DOC_MJS, pat)
  const d = hits(DOC_OTHER, pat)
  rows.push('PATTERN ' + nm + ' CODE=' + a.length + ' MD=' + b.length + ' MJS=' + c.length + ' DOC_OTHER=' + d.length + ' TOTAL=' + (a.length + b.length + c.length + d.length))
  rows.push('  MJS_HITS ' + JSON.stringify(c))
  rows.push('  OTHER_HITS ' + JSON.stringify(d))
  rows.push('  MD_HITS ' + JSON.stringify(b))
}
rows.push('PATCH_GUARD_MD5 ' + createHash('md5').update(readFileSync(join(ROOT, 'docs/test-evidence/1097-accept-r30/scripts/p930-patch30.mjs'))).digest('hex'))
rows.push('REPORT_LINES ' + (readFileSync(join(ROOT, 'docs/test-report.md'), 'utf8').split('\n').length - 1))
const txt = rows.join('\n') + '\n'
if (existsSync(OUT)) appendFileSync(OUT, txt, 'utf8')
else writeFileSync(OUT, txt, 'utf8')
console.log(txt)
