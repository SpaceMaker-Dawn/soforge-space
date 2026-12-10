// p991-final31.mjs — 第 31 轮终态快照（只读 docs/test-report.md + 取证脚本，不改被检文件）
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'

const ROOT = 'D:/code/github/soforge-space'
const OUT = ROOT + '/docs/test-evidence/1097-accept-r30/p991-final31.out'
const L = []
const g = (a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean)
const md5 = (p) => createHash('md5').update(readFileSync(ROOT + '/' + p)).digest('hex')
const rel = 'docs/test-report.md'
const a = readFileSync(ROOT + '/' + rel, 'utf8').split('\n')
const bundle = 'apps/desktop/out/renderer/assets/index-CgSwn3La.js'

L.push('HEAD ' + g(['log', '--oneline', '-1'])[0])
L.push('AHEAD_BEHIND ' + g(['rev-list', '--left-right', '--count', 'origin/main...HEAD']).join('/'))
L.push('STATUS ' + JSON.stringify(g(['status', '--porcelain'])))
L.push('NUMSTAT_ALL ' + JSON.stringify(g(['diff', '--numstat'])))
L.push('NUMSTAT_REPORT ' + JSON.stringify(g(['diff', '--numstat', '--', rel])))
L.push('REPORT_LINES ' + (a.length - 1))
L.push('REPORT_MD5_FIRST_1417 ' + createHash('md5').update(a.slice(0, 1417).join('\n') + '\n').digest('hex'))
L.push('REPORT_MD5_FULL ' + md5(rel))
L.push('GUARD_FILE ' + 'docs/test-evidence/1097-accept-r30/scripts/p930-patch30.mjs' + ' md5=' + md5('docs/test-evidence/1097-accept-r30/scripts/p930-patch30.mjs') + ' lines=' + (readFileSync(ROOT + '/docs/test-evidence/1097-accept-r30/scripts/p930-patch30.mjs', 'utf8').split('\n').length - 1))
for (const p of ['AGENTS.md', 'docs/CONTRACTS.md', 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx', 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts', 'apps/desktop/tests/renderer/auth-tier-host-mirror-reset.test.ts', 'host/tests/main/harness-plugin-cascade.test.ts', 'apps/desktop/src/renderer/src/App.tsx', 'ui/react-ui/src/utils.ts']) {
  const t = readFileSync(ROOT + '/' + p)
  L.push('FILE ' + p + ' md5=' + md5(p) + ' lines=' + (t.toString('utf8').split('\n').length - 1) + ' crlf=' + t.toString('utf8').split('\n').filter((x) => x.endsWith('\r')).length)
}
L.push('BUNDLE(untouched_this_round) ' + bundle + ' bytes=' + statSync(ROOT + '/' + bundle).size + ' mtime=' + statSync(ROOT + '/' + bundle).mtime.toISOString() + ' md5=' + md5(bundle))
L.push('GATE_CHECK_DOCS see docs/test-evidence/1097-accept-r30/p961-checkdocs-r31.out — EXIT 0，2215 条引用，强 1047 / 弱 757 = 42.0%')
writeFileSync(OUT, L.join('\n') + '\n', 'utf8')
console.log(L.join('\n'))
