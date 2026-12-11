// 1097 第 36 轮 · S-5 同款账：本批动过的行号 ∩ 全仓文档引用到的行号（工单硬约束 2 + 交付件 5 的清单）
// 用法：node docs/test-evidence/1097-accept-r36/scripts/e36-02-doc-anchors.mjs
// 只读，不改任何 docs。两件事：
//  ① 具名锚（`路径:行` / `路径:行-行`，含只写 basename 的 `WorkspaceView.tsx:1452`）与受改动行求交集；
//  ② 对每枚相交锚给「该行在 HEAD 与盘上是否同字节」——本批只改了五行，行号没漂，要判的是**同行内容已变**会不会让那句文案失真。
// 扫描面用文件系统递归（不是 `git ls-files docs`：core.quotePath=true 会把 140 份非 ASCII 文件名转义加引号，
// `\.md$` 只匹配到 20 份纯 ASCII 名，五件套锚会整批漏掉——第 34 轮实测登记过）。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const FILES = {
  wv: 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx',
  storage: 'apps/desktop/tests/renderer/auth-tier-storage.test.ts',
  prefs: 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts',
  mirror: 'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts',
}
/** 本批动过的新行号（等行改写，无追加、无删除）；prefs / mirror 本批一字未动，留空集只作对照 */
const TOUCHED = { wv: [1452, 1565, 2475, 2573, 2639], storage: [377, 379, 380, 381], prefs: [], mirror: [] }

const rows = (rel) => readFileSync(resolve(ROOT, rel), 'utf8').split(/\r?\n/)
const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
const headCache = new Map()
const headRows = (rel) => {
  if (!headCache.has(rel)) {
    try { headCache.set(rel, git(['show', 'HEAD:' + rel]).split(/\r?\n/)) } catch { headCache.set(rel, null) }
  }
  return headCache.get(rel)
}
const walk = (dir, out = []) => {
  for (const ent of readdirSync(resolve(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${ent.name}`
    if (ent.isDirectory()) walk(rel, out)
    else if (/\.(md|html)$/.test(ent.name)) out.push(rel)
  }
  return out
}
const DOC_SET = [...walk('docs'), 'AGENTS.md'].filter((f) => existsSync(resolve(ROOT, f)))
const sets = Object.fromEntries(Object.entries(TOUCHED).map(([k, v]) => [k, new Set(v)]))
const hits = []
for (const doc of DOC_SET) {
  readFileSync(resolve(ROOT, doc), 'utf8').split(/\r?\n/).forEach((lineText, i) => {
    for (const [key, rel] of Object.entries(FILES)) {
      const b = basename(rel).replace(/\./g, '\\.')
      for (const m of lineText.matchAll(new RegExp('`?[\\w/\\-]*' + b + ':(\\d+)(?:-(\\d+))?`?', 'g'))) {
        const a = Number(m[1])
        const z = Number(m[2] ?? a)
        const span = Array.from({ length: z - a + 1 }, (_, k) => a + k)
        hits.push({ doc, line: i + 1, key, a, z, span, inTouched: span.filter((l) => sets[key].has(l)) })
      }
    }
  })
}
console.log(`扫描文档 ${DOC_SET.length} 份 ⇒ 命中这四个文件的行锚 ${hits.length} 枚（去重前），与受改动行相交 ${hits.filter((h) => h.inTouched.length).length} 枚`)
const seen = new Set()
for (const h of hits) {
  const k = `${h.doc}:${h.line}→${basename(FILES[h.key])}:${h.a}-${h.z}`
  if (seen.has(k)) continue
  seen.add(k)
  const cur = h.span.map((n) => rows(FILES[h.key])[n - 1] ?? '').join('\n')
  const hr = headRows(FILES[h.key])
  const old = hr ? h.span.map((n) => hr[n - 1] ?? '').join('\n') : null
  const same = !hr ? 'HEAD 无此文件' : cur === old ? '与 HEAD 同字节' : '内容已变'
  if (!h.inTouched.length && same === '与 HEAD 同字节') continue // 只列需要看的那些：相交，或同行内容已变
  console.log(`\n  ${h.inTouched.length ? '★相交' : '未交'}  ${h.doc}:${h.line} → ${basename(FILES[h.key])}:${h.a}${h.z !== h.a ? '-' + h.z : ''}  受改动 ${h.inTouched.join(',') || '无'}  该行 ${same}`)
  console.log(`        锚旁原句: ${readFileSync(resolve(ROOT, h.doc), 'utf8').split(/\r?\n/)[h.line - 1].replace(/\s+/g, ' ').slice(0, 150)}`)
  console.log(`        现值: ${cur.replace(/\n/g, '⏎').replace(/\s+/g, ' ').slice(0, 150)}`)
  if (same === '内容已变') console.log(`        HEAD: ${(old ?? '').replace(/\n/g, '⏎').replace(/\s+/g, ' ').slice(0, 150)}`)
}
console.log('\n== 未相交但落在我改过的五行之外的锚：逐文件汇总（行号未漂，无须逐枚列）==')
for (const [key, rel] of Object.entries(FILES)) {
  const all = hits.filter((h) => h.key === key)
  console.log(`  ${basename(rel).padEnd(34)} 锚 ${all.length} 枚 / 与受改动行相交 ${all.filter((h) => h.inTouched.length).length} 枚 / 文档 ${[...new Set(all.map((h) => h.doc))].length} 份`)
}
console.log('\n注：本批是五行等行改写 ⇒ 所有既有行锚的行号仍指同一行；只有「★相交」那几枚要看内容变了之后句子是否失真。')
