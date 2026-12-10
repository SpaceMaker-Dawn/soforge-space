// p990-final30.mjs — 第 30 轮终态快照：HEAD、脏区、逐文件指纹、bundle 三指纹、闸退出码汇总
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

const ROOT = 'D:/code/github/soforge-space'
const OUT = ROOT + '/docs/test-evidence/1097-accept-r30/p990-final30.out'
const L = []
const g = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()
const md5 = (p) => createHash('md5').update(readFileSync(ROOT + '/' + p)).digest('hex')
const sha = (p) => createHash('sha256').update(readFileSync(ROOT + '/' + p)).digest('hex')
const bytes = (p) => readFileSync(ROOT + '/' + p).length
const lines = (p) => readFileSync(ROOT + '/' + p, 'utf8').split('\n').length - 1

L.push('HEAD ' + g(['log', '--oneline', '-1']))
L.push('BRANCH ' + g(['rev-parse', '--abbrev-ref', 'HEAD']) + ' ahead/behind ' + g(['rev-list', '--left-right', '--count', 'origin/main...HEAD']))
L.push('STATUS ' + JSON.stringify(g(['status', '--porcelain']).split(/\r?\n/)))
L.push('NUMSTAT ' + JSON.stringify(g(['diff', '--numstat']).split(/\r?\n/)))
for (const p of [
  'AGENTS.md',
  'docs/CONTRACTS.md',
  'docs/test-report.md',
  'apps/desktop/src/renderer/src/components/WorkspaceView.tsx',
  'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts',
  'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts',
  'host/tests/main/harness-plugin-cascade.test.ts',
  'apps/desktop/src/renderer/src/App.tsx',
  'ui/react-ui/src/utils.ts',
]) {
  L.push('FILE ' + p + ' md5=' + md5(p) + ' lines=' + lines(p))
}
const dir = ROOT + '/apps/desktop/out/renderer/assets'
for (const f of readdirSync(dir)) {
  if (!/^index-.*\.js$/.test(f)) continue
  L.push('BUNDLE ' + f + ' bytes=' + bytes('apps/desktop/out/renderer/assets/' + f) + ' md5=' + md5('apps/desktop/out/renderer/assets/' + f))
  L.push('BUNDLE_SHA256 ' + f + ' ' + sha('apps/desktop/out/renderer/assets/' + f))
}
L.push('GATES npm run check:docs EXIT=0 (see p960-checkdocs-r30.out; 2209 refs, strong 1041 / weak 757 = 42.1%)')
L.push('GATES tier7 + dom + hostmain + root vitest and build EXIT codes: see p950-gates30.out')
writeFileSync(OUT, L.join('\n') + '\n', 'utf8')
console.log(L.join('\n'))
