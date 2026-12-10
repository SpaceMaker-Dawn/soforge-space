// p921-locksites28.mjs — 第 28 轮 锁位逐行映射（只读）：锁①挂载复位调用点 + 锁④过期链路 + 产物层上下文
// 修正记录：首版用 `git grep` 扫 tests 目录，git grep 在无匹配时 EXIT 1 且只扫已跟踪文件（本轮镜像复位测试是未跟踪文件）
//   ⇒ 换成自建递归文件扫描，未跟踪文件一并入面。
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = 'D:/code/github/soforge-space'
const DIR = 'C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28'
const lines = []
const L = (k, v) => lines.push(`${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)
const count = (hay, needle) => hay.split(needle).length - 1

const walk = (dir, out = []) => {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(e)) out.push(p)
  }
  return out
}
const scan = (rootDir, re) => {
  const hits = []
  for (const f of walk(join(ROOT, rootDir))) {
    readFileSync(f, 'utf8').split(/\r?\n/).forEach((t, i) => { if (re.test(t)) hits.push(`${f.replace(ROOT + '/', '')}:${i + 1}: ${t.trim().slice(0, 120)}`) })
  }
  return hits
}

L('LOCK1_scan_src_resetAuthTierMemory', scan('apps/desktop/src', /resetAuthTierMemory/))
L('LOCK1_scan_tests_resetAuthTierMemory', scan('apps/desktop/tests', /resetAuthTierMemory/))

const renderer = readFileSync(`${ROOT}/apps/desktop/out/renderer/assets/index-DLee52Xi.js`, 'utf8')
const ctxs = []
let from = 0
for (let k = 0; k < 12; k++) {
  const i = renderer.indexOf('resetAuthTierMemory()', from)
  if (i < 0) break
  ctxs.push(renderer.slice(Math.max(0, i - 120), i + 26).replace(/\s+/g, ' '))
  from = i + 1
}
L('LOCK1_BUNDLE_callCount', count(renderer, 'resetAuthTierMemory()'))
L('LOCK1_BUNDLE_CONTEXTS', ctxs)

L('LOCK4_prefs_expiry', scan('apps/desktop/src/renderer/src/services', /onAuthExpired|account-changed|pruneSessionTiers|resetAuthTierMemory/))
L('LOCK4_app_expiry', scan('apps/desktop/src/renderer/src', /onAuthExpired|authExpired|account-changed/))
L('LOCK4_host_authipc', scan('host/src/main/bindings/ipc', /expired|account-changed|emit\(/))
L('LOCK4_host_apipc', scan('host/src/main', /setExternalConfirmPolicy|confirm:set-external-policy/))

const M = readFileSync(`${ROOT}/apps/desktop/out/main/index.js`, 'utf8')
const mctx = []
from = 0
for (let k = 0; k < 12; k++) {
  const i = M.indexOf('auth/account-changed', from)
  if (i < 0) break
  mctx.push(M.slice(Math.max(0, i - 130), i + 50).replace(/\s+/g, ' '))
  from = i + 1
}
L('LOCK4_MAIN_bundleOccurrences', count(M, 'auth/account-changed'))
L('LOCK4_MAIN_CONTEXTS', mctx)
const rctx = []
from = 0
for (let k = 0; k < 10; k++) {
  const i = renderer.indexOf('auth/expired', from)
  if (i < 0) break
  rctx.push(renderer.slice(Math.max(0, i - 90), i + 60).replace(/\s+/g, ' '))
  from = i + 1
}
L('LOCK4_RENDERER_expiredCount', count(renderer, 'auth/expired'))
L('LOCK4_RENDERER_CONTEXTS', rctx)
writeFileSync(join(DIR, 'p921-locksites28.out'), lines.join('\n') + '\n', 'utf8')
console.log(lines.join('\n').slice(0, 4500))
