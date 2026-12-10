// 1097 第 33 轮 · 收尾读数批：闸门复跑器（不覆盖首轮 e33-final-* 产物，全部写 e33b-* 新文件名）
// 用法：node docs/test-evidence/1097-accept-r33/scripts/e33-06-gates-rerun.mjs
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(OUT, '../../../..')
const DESKTOP = join(ROOT, 'apps', 'desktop')
const REACTUI = join(ROOT, 'ui', 'react-ui')
const ANSI = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g')

const GATES = [
  ['node', DESKTOP, 'npx', ['vitest', 'run', '--project', 'node']],
  ['dom', DESKTOP, 'npx', ['vitest', 'run', '--project', 'dom']],
  ['reactui', REACTUI, 'npx', ['vitest', 'run']],
  ['typecheck', ROOT, 'npm', ['run', 'typecheck']], // 入口＝仓根 package.json：npm run typecheck --workspaces --if-present
  ['checkdocs', ROOT, 'npm', ['run', 'check:docs']], // 入口＝五段串：five-piece && doc-refs && package-boundaries && agent-keywords
  ['snapshot', ROOT, 'node', ['scripts/contract-snapshot.mjs', '--check']],
]

const summary = []
for (const [name, cwd, cmd, args] of GATES) {
  const started = new Date().toISOString()
  const run = spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' } })
  const text = ((run.stdout ?? '') + (run.stderr ?? '')).replace(ANSI, '')
  const file = join(OUT, `e33b-${name}.out`)
  writeFileSync(file, `=== ${name} :: ${cmd} ${args.join(' ')} (cwd=${cwd}) ===\nSTART ${started}\nEXIT ${run.status ?? 'spawn-error'}\n${text}`, 'utf8')
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  summary.push(`${name.padEnd(10)} EXIT ${String(run.status)}  LINES ${String(lines.length).padStart(4)}  ->  e33b-${name}.out`)
  for (const line of lines) {
    if (/Test Files|Tests\s+\d|fail\s+\d|统计：|文档引用检查|包边界检查|五件套检查|词条槽|契约快照|error TS|npm ERR!/.test(line)) summary.push('    ' + line.slice(0, 190))
  }
}
writeFileSync(join(OUT, 'e33b-summary.out'), summary.join('\n') + '\n', 'utf8')
console.log(summary.join('\n'))
