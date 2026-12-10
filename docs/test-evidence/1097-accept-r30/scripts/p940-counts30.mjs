// p940-counts30.mjs — 第 30 轮计数与零位移读数（MODE=pre|post）
// 用法：node docs/test-evidence/1097-accept-r30/scripts/p940-counts30.mjs pre
// 说明：模式串拆写（'location' + '.reload()'），本脚本与它的 .out 读数都不该被当成「代码内命中」。
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'

const ROOT = 'D:/code/github/soforge-space'
const MODE = process.argv[2] === 'post' ? 'post' : 'pre'
const PAT = 'location' + '.' + 'reload()'
const lines = []
const L = (k, v) => lines.push(`${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)
const md5buf = (buf) => createHash('md5').update(buf).digest('hex')

function walk(dir, acc) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'out' || name === 'dist') continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, acc)
    else acc.push(p)
  }
  return acc
}

const rel = (p) => p.replace(ROOT + '\\', '').replace(ROOT + '/', '')
const codeFiles = ['host', 'apps', 'packages', 'ui']
  .flatMap((d) => walk(join(ROOT, d), []))
  .filter((p) => /\.(ts|tsx|js|mjs)$/.test(p))
const docFiles = [...walk(join(ROOT, 'docs'), []), join(ROOT, 'AGENTS.md')].filter((p) => /\.(md|mjs)$/.test(p))
const lineHits = (files, pat) =>
  files
    .map((f) => ({ f: rel(f), n: readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => l.includes(pat)).length }))
    .filter((x) => x.n > 0)

const codeHits = lineHits(codeFiles, PAT)
const docHits = lineHits(docFiles, PAT)
const codeLineHits = (files, pat) => lineHits(files, pat)
L('MODE', MODE)
L('PATTERN_CODE_LINES', codeHits.reduce((n, x) => n + x.n, 0))
L('PATTERN_CODE_FILES', codeHits)
L('PATTERN_DOC_LINES', docHits.reduce((n, x) => n + x.n, 0))
L('PATTERN_DOC_FILES', docHits)
L('WEBCONTENT_RELOAD_CODE_FILES', codeLineHits(codeFiles, 'webContents.reload'))
const ggrep = (args) => {
  try {
    return execFileSync('git', ['grep', '-n', ...args], { cwd: ROOT, encoding: 'utf8' })
      .split(/\r?\n/)
      .filter((l) => l && !l.includes('out/'))
      .join('\n')
  } catch {
    return 'NONE'
  }
}
L('EXTERNAL_POLICY_GET', ggrep(['externalConfirmPolicyGet']))
L('NEW_BROWSERWINDOW', ggrep(['new BrowserWindow', '--', 'host', 'apps', 'packages', 'ui']))
L('INVOKE_CHANNEL', ggrep(['IPC.externalConfirmPolicySet', '--', 'apps/desktop/src', 'host/src', 'packages']))

const rep = readFileSync(`${ROOT}/docs/test-report.md`, 'utf8').split(/\r?\n/)
L('REPORT_LINES', rep.length - 1)
L('REPORT_MD5_FIRST_1417', md5buf(Buffer.from(rep.slice(0, 1417).join('\n') + '\n', 'utf8')))
L('REPORT_MD5_FIRST_1458', md5buf(Buffer.from(rep.slice(0, 1458).join('\n') + '\n', 'utf8')))
const st = execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
L('GIT_DIRTY_LINES', st.length)
L('GIT_DIRTY', st)
L('NUMSTAT', execFileSync('git', ['diff', '--numstat'], { cwd: ROOT, encoding: 'utf8' }).replace(/\r/g, '').trim().split('\n'))
for (const f of [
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
  const buf = readFileSync(join(ROOT, f)).toString('utf8')
  L('MD5', `${f} ${md5buf(Buffer.from(buf, 'utf8'))} lines=${buf.split('\n').length - 1} crlf=${buf.split('\r\n').length - 1}`)
}
writeFileSync(`${ROOT}/docs/test-evidence/1097-accept-r30/p940-counts30-${MODE}.out`, lines.join('\n') + '\n', 'utf8')
console.log(lines.join('\n'))
