// p920-artifacts28.mjs — 第 28 轮被测产物自证：零重建 + 指纹 + 产物层锁（本轮不跑 build，验的仍是 25 轮落码后那版）
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = 'D:/code/github/soforge-space'
const OUT = `${ROOT}/apps/desktop/out`
const DIR = 'C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28'
const lines = []
const L = (k, v) => lines.push(`${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const md5 = (p) => createHash('md5').update(readFileSync(p)).digest('hex')
const st = (p) => { const s = statSync(p); return { bytes: s.size, mtime: s.mtime.toISOString() } }
const count = (hay, needle) => hay.split(needle).length - 1

const main = `${OUT}/main/index.js`
const assets = readdirSync(`${OUT}/renderer/assets`).filter((f) => f.endsWith('.js'))
const renderer = join(OUT, 'renderer/assets', assets[0])
const M = readFileSync(main, 'utf8')
const R = readFileSync(renderer, 'utf8')
const MN = M.replace(/\s+/g, ' ')

L('BUILD_RAN_THIS_ROUND', 'false')
L('HEAD', execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim())
L('ARTIFACTS', {
  main: { path: 'apps/desktop/out/main/index.js', ...st(main), sha256: sha(main), md5: md5(main) },
  renderer: { path: `apps/desktop/out/renderer/assets/${assets[0]}`, ...st(renderer), sha256: sha(renderer), md5: md5(renderer) },
})
L('MATCH_R27_BASELINE', {
  mainSha: sha(main) === '6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401',
  rendererSha: sha(renderer) === 'a432409fa5676b3f37b0fe261324add8a48bae7712cf9c836243cc105defecd5',
  rendererMd5: md5(renderer) === 'bb33d81a65b7bbe16ac03f59b7e55250',
})
L('LOCK_MAIN', {
  setExternalConfirmPolicyNull: count(M, 'setExternalConfirmPolicy(null)'),
  onAccountChanged_bundleQuotes: count(M, 'ctx.on("auth/account-changed"'),
  emitAccountChanged: count(M, 'ctx.emit("auth/account-changed"'),
  cancelOwnerThenNull_normalized: count(MN, 'runtime.cancelOwner(previousUserId); setExternalConfirmPolicy(null);'),
  skillLoadToolPolicyAllow: count(M, 'const SKILL_LOAD_TOOL = {'),
  autoapproveTrace: count(M, 'tool: "skills.autoapprove"'),
})
L('LOCK_RENDERER', {
  resetAuthTierMemoryText: count(R, 'resetAuthTierMemory'),
  resetAuthTierMemoryCalls: count(R, 'resetAuthTierMemory()'),
  sameValueShortCircuitCount: count(R, 'sessionTiers.get(sessionId) === tier'),
  pushExternal: count(R, 'pushExternalConfirmPolicy'),
})
const bodyStart = R.indexOf('function writeSessionTier(')
L('WRITE_SESSION_TIER_BODY', bodyStart < 0 ? null : R.slice(bodyStart, R.indexOf('\n}', bodyStart) + 2))
const reloadPath = R.replace(/\s+/g, ' ').match(/onAuthExpired\([^)]*\);[^]{0,120}/)
L('MOUNT_RESET_CONTEXT', reloadPath ? reloadPath[0].slice(0, 200) : null)
L('SRC_MD5', {
  prefs: md5(`${ROOT}/apps/desktop/src/renderer/src/services/auth-tier-prefs.ts`),
  app: md5(`${ROOT}/apps/desktop/src/renderer/src/App.tsx`),
  mirrorTest: md5(`${ROOT}/apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts`),
})
L('SRC_MD5_R27', { prefs: 'ca93441b494f47edacfa3df1184fce63', app: '2d037efdf501b97715d76909be3552f9', mirrorTest: '8d658d4e69cbcfa4f461d3c189f29dac' })
const now = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
L('GIT_NOW_LINES', now.length)
L('GIT_MODIFIED_LINES', now.filter((l) => /^ ?M/.test(l)).length)
writeFileSync(`${DIR}/p920-artifacts28.out`, lines.join('\n') + '\n', 'utf8')
console.log(lines.join('\n').slice(0, 3500))
