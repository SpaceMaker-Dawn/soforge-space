// 1097 第 33 轮 · 档位落盘批：闸门运行器（基线与改后各跑一次，输出 ANSI 清洗后落盘）
// 用法：node docs/test-evidence/1097-accept-r33/scripts/e33-00-gates.mjs <tag>
//   tag=baseline → 写 e33-baseline-*.out；tag=final → 写 e33-final-*.out
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
mkdirSync(OUT, { recursive: true })
const tag = process.argv[2] === 'final' ? 'final' : 'baseline'
const ANSI = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g')
const DESKTOP = join(ROOT, 'apps', 'desktop')

const GATES = [
  ['node', DESKTOP, 'npx', ['vitest', 'run', '--project', 'node']],
  ['dom', DESKTOP, 'npx', ['vitest', 'run', '--project', 'dom']],
  ['typecheck', ROOT, 'npm', ['run', 'typecheck']],
  ['checkdocs', ROOT, 'npm', ['run', 'check:docs']],
  ['snapshot', ROOT, 'node', ['scripts/contract-snapshot.mjs', '--check']],
]

const summary = []
for (const [name, cwd, cmd, args] of GATES) {
  const started = new Date().toISOString()
  const run = spawnSync(cmd, args, { cwd, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 64 * 1024 * 1024 })
  const text = ((run.stdout ?? '') + (run.stderr ?? '')).replace(ANSI, '')
  const file = join(OUT, `e33-${tag}-${name}.out`)
  writeFileSync(file, `=== ${name} :: ${cmd} ${args.join(' ')} (cwd=${cwd}) ===\nSTART ${started}\nEXIT ${run.status ?? 'spawn-error'}\n${text}`, 'utf8')
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  summary.push(`${name.padEnd(10)} EXIT ${String(run.status)}  LINES ${String(lines.length).padStart(4)}  ->  ${`e33-${tag}-${name}.out`}`)
  for (const line of lines) {
    if (/Test Files|Tests\s+\d|fail\s+\d|统计：|文档引用检查|包边界检查|五件套检查|error TS|npm ERR!/.test(line)) summary.push('    ' + line.slice(0, 190))
  }
}
writeFileSync(join(OUT, `e33-${tag}-summary.out`), summary.join('\n') + '\n', 'utf8')
console.log(summary.join('\n'))
