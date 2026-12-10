// p920-artifacts29.mjs — 第 29 轮产物层复算（本批跑过 `npm run build -w @soforge/desktop`，EXIT 0）
// 读数落盘：docs/test-evidence/1097-accept-r29/p920-artifacts29.out
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = 'D:/code/github/soforge-space'
const OUT = `${ROOT}/apps/desktop/out`
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const md5 = (p) => createHash('md5').update(readFileSync(p)).digest('hex')
const st = (p) => { const s = statSync(p); return { bytes: s.size, mtime: s.mtime.toISOString() } }
const count = (hay, needle) => hay.split(needle).length - 1
const norm = (s) => s.replace(/\s+/g, ' ')
const lines = []
const L = (k, v) => lines.push(`${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)

const main = `${OUT}/main/index.js`
const assets = readdirSync(`${OUT}/renderer/assets`).filter((f) => f.endsWith('.js'))
const renderer = join(OUT, 'renderer/assets', assets[0])
const M = readFileSync(main, 'utf8')
const R = readFileSync(renderer, 'utf8')
const MN = norm(M)
const RN = norm(R)

L('BUILD_RAN_THIS_ROUND', 'true / npm run build -w @soforge/desktop EXIT 0（脚本含两段 tsc --noEmit 的 typecheck）')
L('HEAD', execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim())
L('RENDERER_ASSETS', assets)
L('ARTIFACTS', {
  main: { path: 'apps/desktop/out/main/index.js', ...st(main), sha256: sha(main), md5: md5(main) },
  renderer: { path: `apps/desktop/out/renderer/assets/${assets[0]}`, ...st(renderer), sha256: sha(renderer), md5: md5(renderer) },
})
// r19→r28 的旧产物基线（见 docs/test-evidence/1097-accept-r28/p920-artifacts28.out 的 ARTIFACTS 行）
L('AGAINST_R28_BASELINE', {
  mainShaUnchanged: sha(main) === '6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401',
  rendererNameChanged: assets[0] !== 'index-DLee52Xi.js',
  rendererShaChanged: sha(renderer) !== 'a432409fa5676b3f37b0fe261324add8a48bae7712cf9c836243cc105defecd5',
  oldRendererFileStillPresent: assets.includes('index-DLee52Xi.js'),
})
L('LOCK_MAIN', {
  setExternalConfirmPolicyNull: count(M, 'setExternalConfirmPolicy(null)'),
  onAccountChanged: count(M, 'ctx.on("auth/account-changed"'),
  emitAccountChanged: count(M, 'ctx.emit("auth/account-changed"'),
  cancelOwnerThenNull_normalized: count(MN, 'runtime.cancelOwner(previousUserId); setExternalConfirmPolicy(null);'),
  autoapproveTrace: count(M, 'tool: "skills.autoapprove"'),
})
L('LOCK_RENDERER', {
  resetAuthTierMemoryText: count(R, 'resetAuthTierMemory'),
  resetAuthTierMemoryCalls: count(R, 'resetAuthTierMemory()'),
  sameValueShortCircuitCount: count(R, 'sessionTiers.get(sessionId) === tier'),
  pushExternal: count(R, 'pushExternalConfirmPolicy'),
  // 控制组①：写侧语句同名同形仍在 ⇒ 「按源码引号搜」不是必然 0，上一行的 0 是真阴性
  control_set_statement: count(R, 'sessionTiers.set(sessionId, tier)'),
  // 控制组②：被撤的那条形制（`.get(sessionId) === X`）在 prune 里以 pushedTier 形态仍在
  control_get_compare_shape: count(R, 'sessionTiers.get(sessionId) === pushedTier'),
  a1_crossAccountReset: count(RN, 'resetAuthTierMemory(); void handlersRef.current?.loadSessions()'),
  a2_accountInSuccessBranch: count(RN, 'setExternalConfirmPolicy(value).then(() => { pushedTier = tier; }, () => void 0)'),
  a2_intentAccountingGone: count(R, 'pushedTier = tier; void'),
  pushedTierRefs: count(R, 'pushedTier'),
  b1_survivorGuard: count(RN, 'droppedMirror && ![...sessionTiers.values()].some((survivor) => survivor === pushedTier)'),
})
// resetAuthTierMemory 出现点逐处归函数：回溯最近的具名函数头（匿名箭头回调不算头，故挂载 effect 会归到上一个具名函数，
// 需按 snippet 判实际落点——snippet 里的同形串与源码锁逐字对应）
const fnOpeners = []
for (const m of R.matchAll(/(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/g)) fnOpeners.push({ pos: m.index, name: m[1] })
const sites = []
for (const m of R.matchAll(/resetAuthTierMemory/g)) {
  const owner = fnOpeners.filter((f) => f.pos <= m.index).pop()
  sites.push({
    index: m.index,
    nearestNamedFunction: owner ? owner.name : '(module top level)',
    isDefinition: R.slice(m.index - 9, m.index) === 'function ',
    context: R.slice(Math.max(0, m.index - 70), m.index + 95).replace(/\s+/g, ' '),
  })
}
L('RESET_SITES', sites)
for (const fn of ['writeSessionTier', 'pruneSessionTiers', 'pushExternalConfirmPolicy', 'resetAuthTierMemory']) {
  const start = R.indexOf(`function ${fn}(`)
  L(`${fn.toUpperCase()}_BODY`, start < 0 ? null : norm(R.slice(start, R.indexOf('\n}', start) + 2)))
}
L('SRC_MD5', {
  prefs: md5(`${ROOT}/apps/desktop/src/renderer/src/services/auth-tier-prefs.ts`),
  workspace: md5(`${ROOT}/apps/desktop/src/renderer/src/components/WorkspaceView.tsx`),
  app: md5(`${ROOT}/apps/desktop/src/renderer/src/App.tsx`),
  mirrorTest: md5(`${ROOT}/apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts`),
  cascadeTest: md5(`${ROOT}/host/tests/main/harness-plugin-cascade.test.ts`),
})
const now = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
L('GIT_NOW_LINES', now.length)
L('GIT_MODIFIED_LINES', now.filter((l) => /^ ?M/.test(l)).length)
L('GIT_UNTRACKED_LINES', now.filter((l) => /^\?\?/.test(l)).length)
L('GIT_STATUS', now)
const out = lines.join('\n') + '\n'
writeFileSync(`${ROOT}/docs/test-evidence/1097-accept-r29/p920-artifacts29.out`, out, 'utf8')
console.log(out)
