// 1097 第 33 轮 · 盘面稳定轮询：apps/desktop/src 与 apps/desktop/tests 连续 60s 无源文件 mtime 变化
// 用法：node docs/test-evidence/1097-accept-r33/scripts/e33-04-stability.mjs [稳定窗口秒=60] [上限秒=600]
import { createHash } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const ROOT = resolve(fileURLToPath(new URL('../../../..', import.meta.url)))
const WATCH = ['apps/desktop/src', 'apps/desktop/tests'].map((p) => join(ROOT, p))
const EXT = /\.(ts|tsx|js|jsx|json|css|mjs)$/
const STABLE_S = Number(process.argv[2] ?? 60)
const LIMIT_S = Number(process.argv[3] ?? 600)

function walk(dir, out = []) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, ent.name)
    if (ent.isDirectory()) walk(full, out)
    else if (EXT.test(ent.name)) out.push(full)
  }
  return out
}

function manifest() {
  const rows = []
  for (const dir of WATCH) for (const f of walk(dir)) {
    const st = statSync(f)
    rows.push(`${Math.round(st.mtimeMs)} ${st.size} ${f.slice(ROOT.length + 1).replace(/\\/g, '/')}`)
  }
  rows.sort()
  const hash = createHash('sha256').update(rows.join('\n')).digest('hex').slice(0, 16)
  return { hash, rows, count: rows.length }
}

function newest(rows) {
  const top = [...rows].sort((a, b) => Number(b.split(' ')[0]) - Number(a.split(' ')[0])).slice(0, 5)
  return top.map((r) => {
    const [ms, size, rel] = r.split(' ')
    return `${new Date(Number(ms)).toISOString()} ${size}B ${rel}`
  })
}

function nodePids() {
  try {
    const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq node.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8' })
    return out.split(/\r?\n/).filter((l) => l.includes('node.exe')).map((l) => l.replace(/"/g, ''))
  } catch (error) {
    return ['tasklist 不可用: ' + String(error && error.message).slice(0, 80)]
  }
}

const started = Date.now()
let last = manifest()
console.log(`WATCH=${WATCH.length} 目录  文件数=${last.count}  稳定窗口=${STABLE_S}s  上限=${LIMIT_S}s`)
console.log('起始最新 5 个 mtime：')
for (const l of newest(last.rows)) console.log('  ' + l)

while ((Date.now() - started) / 1000 < LIMIT_S) {
  const prev = last
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, STABLE_S * 1000)
  last = manifest()
  const elapsed = Math.round((Date.now() - started) / 1000)
  if (prev.hash === last.hash) {
    console.log(`STABLE after ${elapsed}s：${STABLE_S}s 内 ${last.count} 个源文件 mtime 清单哈希不变 ⇒ ${prev.hash}`)
    console.log('RESULT=STABLE')
    process.exit(0)
  }
  const changed = last.rows.filter((r) => !prev.rows.includes(r)).map((r) => r.split(' ').slice(2).join(' '))
  console.log(`仍在写（+${elapsed}s）：变化 ${changed.length} 个，哈希 ${prev.hash} → ${last.hash}`)
  for (const c of changed.slice(0, 10)) console.log('  ~ ' + c)
  for (const l of newest(last.rows).slice(0, 3)) console.log('  newest: ' + l)
}

console.log('RESULT=UNSTABLE（超时仍在写）')
console.log('最新 mtime 清单前 10：')
for (const l of newest(last.rows).slice(0, 10)) console.log('  ' + l)
console.log('当前 node.exe 进程：')
for (const p of nodePids()) console.log('  ' + p)
process.exit(1)
