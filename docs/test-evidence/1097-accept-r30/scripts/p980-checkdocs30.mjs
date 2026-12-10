// p980-checkdocs30.mjs — 第 30 轮收尾：复跑 npm run check:docs（章节内两次同行改写后），
// 清洗 ANSI、落盘完整读数、抽出引用计数行。只读检查，不改任何被检文件。
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const ROOT = 'D:/code/github/soforge-space'
const DIR = ROOT + '/docs/test-evidence/1097-accept-r30'
const OUT = DIR + '/p960-checkdocs-r30.out'
const ANSI = new RegExp('[' + String.fromCharCode(27) + ']' + '\\' + '[[0-9;]*m', 'g')

const r = spawnSync('npm', ['run', 'check:docs'], { cwd: ROOT, encoding: 'utf8', shell: true })
const raw = String(r.stdout || '') + String(r.stderr || '')
const clean = raw.replace(ANSI, '')
const lines = clean.split(/\r?\n/)
const keep = lines.filter((l) => /引用检查|五件套检查|包边界检查|智能体词表|统计：|简写锚|不符|Error|error/.test(l))
const head = [
  '# p960 — npm run check:docs（第 30 轮终值复跑；本文件覆盖同名早先读数）',
  'CMD: npm run check:docs',
  'EXIT=' + String(r.status),
  '',
].join('\n')
writeFileSync(OUT, head + clean + '\n--- SUMMARY LINES ---\n' + keep.join('\n') + '\n', 'utf8')
console.log(head)
console.log(keep.join('\n'))
console.log('\nwritten:', OUT)
