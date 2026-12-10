// p950-gates30.mjs — 第 30 轮门禁驱动器：逐条命令、清洗 ANSI、记退出码与 SUMMARY 行
// 用法：node docs/test-evidence/1097-accept-r30/scripts/p950-gates30.mjs <step>
// step = tier7 | dom | hostmain | build | root | docs | all
import { spawnSync } from 'node:child_process'
import { writeFileSync, appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'

const ROOT = 'D:/code/github/soforge-space'
const DIR = `${ROOT}/docs/test-evidence/1097-accept-r30`
const OUT = `${DIR}/p950-gates30.out`
const STEP = process.argv[2] || 'all'
if (!existsSync(DIR)) mkdirSync(DIR, { recursive: true })

const clean = (s) => s.replace(/\x1b\[[0-9;]*m/g, '')
const pick = (s) =>
  clean(s)
    .split(/\r?\n/)
    .filter((l) => /Test Files|Tests |Duration|error TS|FAIL|✗|×|引用|五件套|通过|不符|EXIT|snapshot/i.test(l))
    .slice(-14)
    .join('\n')

const STEPS = {
  tier7: { cwd: `${ROOT}/apps/desktop`, argv: ['npx', 'vitest', 'run',
    'tests/renderer/auth-tier-host-mirror-reset.test.ts',
    'tests/renderer/auth-tier-registry.test.ts',
    'tests/renderer/protocol-auth-tier-terms.test.ts',
    'tests/renderer/locale-auth-tier-terms.test.ts',
    'tests/renderer/auth-tier-run-payload.test.ts',
    'tests/renderer/auth-persistence.test.ts',
    'tests/renderer/auth-tier-composer-dom.test.tsx'] },
  dom: { cwd: `${ROOT}/apps/desktop`, argv: ['npx', 'vitest', 'run', '--project', 'dom', 'tests/renderer'] },
  hostmain: { cwd: `${ROOT}/apps/desktop`, argv: ['npx', 'vitest', 'run', '--project', 'node', '../../host/tests/main'] },
  build: { cwd: ROOT, argv: ['npm', 'run', 'build', '-w', '@soforge/desktop'] },
  root: { cwd: ROOT, argv: ['npm', 'run', 'test'] },
  docs: { cwd: ROOT, argv: ['npm', 'run', 'check:docs'] },
  boundaries: { cwd: ROOT, argv: ['node', 'scripts/check-package-boundaries.mjs'] },
  snapshot: { cwd: ROOT, argv: ['node', 'scripts/contract-snapshot.mjs', '--check'] },
  keywords: { cwd: ROOT, argv: ['node', 'scripts/check-agent-keywords.mjs'] },
}
const ORDER = ['tier7', 'dom', 'hostmain', 'boundaries', 'snapshot', 'keywords', 'build', 'root', 'docs']
const list = STEP === 'all' ? ORDER : [STEP]
for (const key of list) {
  const spec = STEPS[key]
  const r = spawnSync(spec.argv[0], spec.argv.slice(1), { cwd: spec.cwd, encoding: 'utf8', shell: process.platform === 'win32' })
  const body = `\n=== ${key} :: ${spec.argv.join(' ')} (cwd=${spec.cwd}) ===\nEXIT ${r.status}\n${pick((r.stdout || '') + '\n' + (r.stderr || ''))}\nRAW_LINES ${(String(r.stdout).split(/\r?\n/).length + String(r.stderr).split(/\r?\n/).length)}\n`
  if (!existsSync(OUT)) writeFileSync(OUT, '', 'utf8')
  appendFileSync(OUT, body, 'utf8')
  console.log(body)
}
