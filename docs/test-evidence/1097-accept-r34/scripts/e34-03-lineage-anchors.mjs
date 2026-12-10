// 1097 第 34 轮 · 行位账与 S-5 清单（工单硬约束 1 + 建议项 S-5）
// 用法：node docs/test-evidence/1097-accept-r34/scripts/e34-03-lineage-anchors.mjs
// 四件事：
//  ① 逐文件 numstat 与 `git diff -U0` hunk 头：证明合批（r33+r34，均未提交）只有一枚非等行 hunk（末尾追加区），
//     未跟踪的新文件 git 看不见 —— 单独标 UNTRACKED，行级归因只能靠编辑账；
//  ② 本批动过的行号集合（等行改写 / 整块重写 / EOF 追加）；
//  ③ S-5：全仓文档（含未跟踪）里引到这六个文件的 `文件:行` / `文件:行-行` 锚，逐条与 ② 求交集，
//     并对**已跟踪源文件**给出「HEAD 同行 vs 现值同行」是否同字节（行号未漂但内容已变的那一类）；
//  ④ 受改动行的当前内容摘要（供用户判断要不要再补一次文案同步）。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const FILES = {
  prefs: 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts',
  wv: 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx',
  settings: 'apps/desktop/src/renderer/src/components/settings/SettingsAuthTierSection.tsx',
  storage: 'apps/desktop/tests/renderer/auth-tier-storage.test.ts',
  composer: 'apps/desktop/tests/renderer/auth-tier-composer-dom.test.tsx',
  mirror: 'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts',
}
/** 第 33 轮收尾基线（用户已核过的盘面），本轮必须逐条对齐或解释 */
const R33 = { prefs: 342, wv: 3991, settings: 97, storage: 324, composer: 652, mirror: 228 }

/**
 * ② 本批（第 34 轮）动过的新行号。`第 34 轮` 标记行机器可检；未带标记的补齐行来自编辑账，逐条注明。
 * equal=等行改写（行数不变） rewritten=[起,止]（整块重写、块内行数不变） appended=[起,止]（EOF 追加）
 */
const TOUCHED = {
  prefs: {
    equal: [140, 142, 143, 144, 231, 262],
    rewritten: [329, 342],
    appended: [343, 369],
    note: ':143 是 S-2 护栏腿、:335–341 是 prune 新体，注释不逐行带标记，按整块计入',
  },
  wv: { equal: [82, 824, 2443], rewritten: [], appended: [], note: '三处都是等行扩写（:82 还是 S-3 的合并导入）' },
  settings: { equal: [5, 29, 45, 51, 54, 61], rewritten: [], appended: [], note: ':5 同行两个 specifier，未插行' },
  storage: {
    equal: [7, 33, 162, 240, 328, 366, 398],
    rewritten: [30, 60, 160, 176, 236, 300, 326, 395],
    appended: [396, 494],
    note: 'UNTRACKED：整文件在 r34 里重写过一次，行级归因取编辑账的块边界，不作机器可检宣称',
  },
  composer: { equal: [27, 62, 66], rewritten: [], appended: [653, 707], note: '前 652 行只动了三行注释/假件' },
  mirror: { equal: [24, 25, 89, 223], rewritten: [], appended: [], note: '228 行未变' },
}

const rows = (rel) => readFileSync(resolve(ROOT, rel), 'utf8').split(/\r?\n/)
const wcOf = (rel) => {
  const l = rows(rel)
  return l.at(-1) === '' ? l.length - 1 : l.length
}
const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' })
const untracked = new Set(git(['ls-files', '--others', '--exclude-standard']).trim().split('\n').filter(Boolean))

console.log('== ① numstat（git diff --numstat vs HEAD）==')
console.log('  HEAD=' + git(['rev-parse', '--short', 'HEAD']).trim())
const tracked = Object.entries(FILES).filter(([, rel]) => !untracked.has(rel))
console.log(git(['diff', '--numstat', '--', ...tracked.map(([, rel]) => rel)]).replace(/^/gm, '  ').trimEnd())
for (const [key, rel] of Object.entries(FILES)) {
  if (untracked.has(rel)) console.log(`  UNTRACKED  ${key} = ${rel}（wc -l ${wcOf(rel)}，git numstat 看不见，改动行只能按编辑账归因）`)
}

console.log('\n== ①b 非等行 hunk 计数 + 行数对齐第 33 轮基线 ==')
for (const [key, rel] of Object.entries(FILES)) {
  if (untracked.has(rel)) {
    console.log(`  ${key}: UNTRACKED ⇒ 无 hunk 可比；wc -l ${wcOf(rel)}（r33 收尾 ${R33[key]} ⇒ 净 +${wcOf(rel) - R33[key]}，全部落在 EOF 追加区）`)
    continue
  }
  const diff = git(['diff', '-U0', '--', rel])
  const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => ({
    a: Number(m[1]), b: Number(m[2] ?? 1), c: Number(m[3]), d: Number(m[4] ?? 1),
  }))
  const nonEqual = hunks.filter((h) => h.d !== h.b)
  const net = hunks.reduce((s, h) => s + (h.d - h.b), 0)
  console.log(`  ${key} (${basename(rel)})  hunk ${hunks.length} / 非等行 ${nonEqual.length} / 累计净 ${net >= 0 ? '+' : ''}${net}  ⇒ wc -l ${wcOf(rel)}（r33 收尾 ${R33[key]}）`)
  for (const h of nonEqual) console.log(`      @@ -${h.a},${h.b} +${h.c},${h.d} @@  net ${h.d - h.b}`)
  for (const h of hunks.filter((x) => x.d === x.b)) console.log(`      等行 @@ -${h.a},${h.b} +${h.c},${h.d} @@`)
}

console.log('\n== ② 本批动过的行号集合 ==')
const touchedSet = {}
for (const [key, t] of Object.entries(TOUCHED)) {
  const set = new Set(t.equal)
  for (let i = 0; i < t.rewritten.length; i += 2) for (let l = t.rewritten[i]; l <= t.rewritten[i + 1]; l++) set.add(l)
  for (let i = 0; i < t.appended.length; i += 2) for (let l = t.appended[i]; l <= t.appended[i + 1]; l++) set.add(l)
  touchedSet[key] = set
  console.log(`  ${key}: 等行 ${t.equal.join(',') || '无'} / 重写块 ${t.rewritten.join('-') || '无'} / 追加 ${t.appended.join('-') || '无'} ⇒ ${set.size} 枚受改动行`)
  console.log(`      ${t.note}`)
}

console.log('\n== ③ S-5：全仓文档锚 ∩ 本批受改动行 ==')
// 不用 `git ls-files docs | grep '\.md$'`：本仓 docs 下 160 份 .md 有 140 份是**非 ASCII 文件名**，
// git 默认 core.quotePath=true 会把它们转义并整体加引号（输出成 "docs/\351\234\200\346\261\202/….md"），
// 于是 `\.md$` 只匹配到 20 份纯 ASCII 名（test-report.md / CONTRACTS.md 这类），工单点名的五件套锚会整批漏掉。
// 这里改成文件系统递归（读盘为准，不依赖 git 清单）；`git check-ignore -v docs/test-report.md` 无输出 ⇒ 并非忽略。
const walk = (dir, out = []) => {
  for (const ent of readdirSync(resolve(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${ent.name}`
    if (ent.isDirectory()) walk(rel, out)
    else if (/\.(md|html)$/.test(ent.name)) out.push(rel)
  }
  return out
}
const DOC_SET = [...walk('docs'), 'AGENTS.md'].filter((f) => existsSync(resolve(ROOT, f)))
const hits = []
for (const doc of DOC_SET) {
  readFileSync(resolve(ROOT, doc), 'utf8').split(/\r?\n/).forEach((lineText, i) => {
    for (const [key, rel] of Object.entries(FILES)) {
      const b = basename(rel).replace(/\./g, '\\.')
      for (const m of lineText.matchAll(new RegExp('`?[\\w/\\-]*' + b + ':(\\d+)(?:-(\\d+))?`?', 'g'))) {
        const a = Number(m[1])
        const z = Number(m[2] ?? a)
        const span = Array.from({ length: z - a + 1 }, (_, k) => a + k)
        const inTouched = span.filter((l) => touchedSet[key].has(l))
        hits.push({ doc, line: i + 1, key, a, z, inTouched, span })
      }
    }
  })
}
const headCache = new Map()
const headLine = (rel, n) => {
  if (!headCache.has(rel)) {
    try {
      headCache.set(rel, git(['show', 'HEAD:' + rel]).split(/\r?\n/))
    } catch {
      headCache.set(rel, null)
    }
  }
  const arr = headCache.get(rel)
  return arr ? arr[n - 1] : null
}
console.log(`  扫描文档 ${DOC_SET.length} 份 ⇒ 命中这六个文件的行锚 ${hits.length} 枚（去重前），其中与受改动行相交 ${hits.filter((h) => h.inTouched.length).length} 枚`)
const seen = new Set()
for (const h of hits) {
  const k = `${h.doc}:${h.line}→${basename(FILES[h.key])}:${h.a}-${h.z}`
  if (seen.has(k)) continue
  seen.add(k)
  const curFull = h.span.map((n) => rows(FILES[h.key])[n - 1]).join('\n')
  const oldFull = h.span.map((n) => headLine(FILES[h.key], n)).join('\n')
  // 「同字节」必须比**未截断**的整段：早先按 110 字符截断再比，会把差异落在截断点之后的锚（Settings :56-65 的 :61、
  // prefs :141-145 的长注释）误报成「与 HEAD 同字节」。展示才截断，判定不截断。
  const same = headCache.get(FILES[h.key]) === null ? 'HEAD 无此文件（r33 新建）' : (curFull === oldFull ? '与 HEAD 同字节' : '内容已变')
  const cur = curFull.replace(/\n/g, '⏎').slice(0, 110)
  const old = oldFull.replace(/\n/g, '⏎').slice(0, 110)
  console.log(`  ${h.inTouched.length ? '相交' : '未交'}  ${h.doc}:${h.line} → ${basename(FILES[h.key])}:${h.a}${h.z !== h.a ? '-' + h.z : ''}  受改动 ${h.inTouched.length} 行  该行 ${same}`)
  console.log(`        现值: ${cur.replace(/\s+/g, ' ')}`)
  if (h.inTouched.length) console.log(`        HEAD: ${(old || '(无)').replace(/\s+/g, ' ')}`)
}
console.log('\n== ④ S-5b：裸 `:NN` 锚补扫（启发式：按同一行内**最近的前置文件名**归属）==')
// `check-doc-refs` 与本脚本 ③ 都只认「文件名:行」写法；本批文档里大量锚是逗号列式的裸 `:263`/`:271`，
// 例：`docs/02-需求/1097-…/1097-…-实施方案.md:55` 一行里先写全 `auth-tier-prefs.ts:219`，其后 `:271`、`:334` 全是裸锚。
// 裸锚没有文件名，只能按「同一行内最近一次出现的六个目标名」归属 ⇒ 只作提示，须人工复核。
const bare = []
for (const doc of DOC_SET) {
  readFileSync(resolve(ROOT, doc), 'utf8').split(/\r?\n/).forEach((lineText, i) => {
    const marks = []
    for (const [key, rel] of Object.entries(FILES)) {
      const b = basename(rel)
      let at = lineText.indexOf(b)
      while (at >= 0) {
        marks.push({ at, key })
        at = lineText.indexOf(b, at + 1)
      }
    }
    if (!marks.length) return
    marks.sort((x, y) => x.at - y.at)
    for (const m of lineText.matchAll(/(^|[\w).`、，（\s]):(\d{1,4})(?:-(\d{1,4}))?(?!\/)/g)) {
      const pos = m.index + m[0].indexOf(':')
      let owner = null
      for (const c of marks) if (c.at < pos) owner = c
      if (!owner) continue
      const a = Number(m[2])
      const z = Number(m[3] ?? a)
      const span = Array.from({ length: z - a + 1 }, (_, k) => a + k)
      const inTouched = span.filter((l) => touchedSet[owner.key].has(l))
      if (inTouched.length) bare.push({ doc, line: i + 1, key: owner.key, a, z, span, inTouched })
    }
  })
}
const dedup = new Map()
for (const h of bare) dedup.set(`${h.doc}:${h.line}→${basename(FILES[h.key])}:${h.a}-${h.z}:${h.inTouched.join('.')}`, h)
console.log(`  裸锚相交 ${dedup.size} 枚（仅列出行号落在本批受改动区间的那些）`)
for (const h of [...dedup.values()].sort((x, y) => x.doc.localeCompare(y.doc) || x.line - y.line)) {
  console.log(`  ${h.doc}:${h.line} → ${basename(FILES[h.key])}:${h.a}${h.z !== h.a ? '-' + h.z : ''}  受改动行 ${h.inTouched.join(',')}`)
  console.log(`        现值: ${(h.span.map((n) => rows(FILES[h.key])[n - 1]).join('⏎') || '').slice(0, 110).replace(/\s+/g, ' ')}`)
}
console.log('  注：这是启发式补扫，可能把同行别的文件的裸行号挂错；③ 的具名锚才是硬账。')

console.log('\n== ⑤ 每文件锚计数汇总 ==')
for (const [key, rel] of Object.entries(FILES)) {
  const all = hits.filter((h) => h.key === key)
  console.log(`  ${basename(rel)}：锚 ${all.length} 枚 / 相交 ${all.filter((h) => h.inTouched.length).length} 枚 / 文档 ${[...new Set(all.map((h) => h.doc))].length} 份`)
}
console.log('\n注：等行改写与整块重写都不改行数 ⇒ 未相交锚的行号仍指同一行；相交锚的行号也未漂，要判的是「同行内容已变」是否让该句文案失真。')
