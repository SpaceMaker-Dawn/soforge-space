// p920-artifacts30.mjs — 第 30 轮产物自证：本批只改注释 ⇒ 预期 bundle 逐字节不变；变了就记新旧对比
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = 'D:/code/github/soforge-space'
const OUT = `${ROOT}/apps/desktop/out`
const DIR = `${ROOT}/docs/test-evidence/1097-accept-r30`
const lines = []
const L = (k, v) => lines.push(`${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const md5 = (p) => createHash('md5').update(readFileSync(p)).digest('hex')
const st = (p) => { const s = statSync(p); return { bytes: s.size, mtime: s.mtime.toISOString() } }
const count = (hay, needle) => hay.split(needle).length - 1

const EXPECT = {
  rendererName: 'index-CgSwn3La.js',
  rendererBytes: 2274788,
  rendererMd5: '3e6d92863f2e073dd1b071da577c6e80',
  rendererSha: '8c00d5415c3c2722d0ce68ff979c42c865a113b5efea88d29df115ad963219c7',
  mainMd5: '6c12775a40ed634f8cc6f185628e8ed7',
  mainSha: '6d28e356940a03498ad65cfe63ec619870adccdd3d27efc6b5f1665cbe3ff401',
  mainBytes: 1051339,
}

const main = `${OUT}/main/index.js`
const assets = readdirSync(`${OUT}/renderer/assets`).filter((f) => f.endsWith('.js'))
const renderer = join(OUT, 'renderer/assets', assets[0])
const R = readFileSync(renderer, 'utf8')
const RN = R.replace(/\s+/g, ' ')
const M = readFileSync(main, 'utf8')

L('BUILD_RAN_THIS_ROUND', 'true')
L('HEAD', execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim())
L('RENDERER_ASSETS', assets)
L('ARTIFACTS', {
  renderer: { path: `apps/desktop/out/renderer/assets/${assets[0]}`, ...st(renderer), md5: md5(renderer), sha256: sha(renderer) },
  main: { path: 'apps/desktop/out/main/index.js', ...st(main), md5: md5(main), sha256: sha(main) },
})
L('MATCH_R29_BASELINE', {
  rendererName: assets[0] === EXPECT.rendererName,
  rendererBytes: statSync(renderer).size === EXPECT.rendererBytes,
  rendererMd5: md5(renderer) === EXPECT.rendererMd5,
  rendererSha: sha(renderer) === EXPECT.rendererSha,
  mainBytes: statSync(main).size === EXPECT.mainBytes,
  mainMd5: md5(main) === EXPECT.mainMd5,
  mainSha: sha(main) === EXPECT.mainSha,
})
L('LOCKS_RENDERER', {
  sameValueShortCircuitCount: count(R, 'sessionTiers.get(sessionId) === tier'),
  pushedTierRefs: count(R, 'pushedTier'),
  normalized: count(RN, 'pushedTier = tier'),
  controlSet: count(R, 'sessionTiers.set(sessionId, tier)'),
  controlCompare: count(R, 'sessionTiers.get(sessionId) === pushedTier'),
  resetAuthTierMemoryText: count(R, 'resetAuthTierMemory'),
  resetAuthTierMemoryCalls: count(R, 'resetAuthTierMemory()'),
  a1Lock: count(RN, 'resetAuthTierMemory(); void handlersRef.current?.loadSessions()'),
  a2Lock: count(RN, 'setExternalConfirmPolicy(value).then(() => { pushedTier = tier; }, () => void 0)'),
  a2OldForm: count(R, 'pushedTier = tier; void'),
  b1Lock: count(RN, 'droppedMirror && ![...sessionTiers.values()].some((survivor) => survivor === pushedTier)'),
  pushExternal: count(R, 'pushExternalConfirmPolicy'),
})
const bodyStart = R.indexOf('function writeSessionTier(')
L('WRITE_SESSION_TIER_BODY', bodyStart < 0 ? null : R.slice(bodyStart, R.indexOf('\n}', bodyStart) + 2).slice(0, 600))
for (const [label, needle] of [['a1', 'resetAuthTierMemory(); void handlersRef'], ['a2', 'then(() => { pushedTier = tier; }'], ['b1', '.some((survivor) => survivor === pushedTier)']]) {
  const at = RN.indexOf(needle)
  const head = RN.slice(0, at)
  const m = [...head.matchAll(/function\s+([A-Za-z0-9_$]+)/g)].pop()
  L('NEAREST_NAMED_FN', `${label} ${at >= 0 ? (m ? m[1] : 'ANONYMOUS') : 'NOT_FOUND'} at ${at}`)
  L('CONTEXT', `${label} ${at >= 0 ? RN.slice(Math.max(0, at - 90), at + 120) : ''}`)
}
L('SRC_MD5', {
  prefs: md5(`${ROOT}/apps/desktop/src/renderer/src/services/auth-tier-prefs.ts`),
  workspace: md5(`${ROOT}/apps/desktop/src/renderer/src/components/WorkspaceView.tsx`),
  app: md5(`${ROOT}/apps/desktop/src/renderer/src/App.tsx`),
  mirrorTest: md5(`${ROOT}/apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts`),
  cascadeTest: md5(`${ROOT}/host/tests/main/harness-plugin-cascade.test.ts`),
  utils: md5(`${ROOT}/ui/react-ui/src/utils.ts`),
})
L('SRC_MD5_R29', {
  prefs: '49c4fc6f193366572ad50bc33c06db50',
  workspace: '54b626105d0182cb4a04230311dffb1b',
  app: '2d037efdf501b97715d76909be3552f9',
  mirrorTest: '9b848f21009a0f3617e926c7b7bbf7e8',
  cascadeTest: '03124757431902fe326690d997667798',
  utils: '28d85ca1e058424f6ebd995b905b0a61',
})
writeFileSync(`${DIR}/p920-artifacts30.out`, lines.join('\n') + '\n', 'utf8')
console.log(lines.join('\n').slice(0, 4000))
