// r29 回退探针：注入缺陷 → 跑目标用例 → 整文件还原并复核 md5
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'

const ROOT = 'D:/code/github/soforge-space'
const TEMP = 'C:/Users/jsong/AppData/Local/Temp/'
const md5 = (p) => createHash('md5').update(readFileSync(p)).digest('hex')
const TARGET = 'tests/renderer/auth-tier-host-mirror-reset.test.ts'
const EXPECT = {
  'auth-tier-prefs.ts': '49c4fc6f193366572ad50bc33c06db50',
  'WorkspaceView.tsx': '54b626105d0182cb4a04230311dffb1b',
}
const probes = {
  P1: {
    f: 'apps/desktop/src/renderer/src/components/WorkspaceView.tsx',
    a: 'resetAuthTierMemory(); void handlersRef.current?.loadSessions()',
    b: 'void handlersRef.current?.loadSessions()',
    label: '拆掉 A1 的换账号复位接线',
  },
  P2: {
    f: 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts',
    a: 'void bridge.setExternalConfirmPolicy(value).then(() => { pushedTier = tier }, () => undefined)',
    b: 'pushedTier = tier; void bridge.setExternalConfirmPolicy(value).catch(() => undefined)',
    label: '把 pushedTier 赋值搬回结算前（意图记账）',
  },
  P3: {
    f: 'apps/desktop/src/renderer/src/services/auth-tier-prefs.ts',
    a: 'if (droppedMirror && ![...sessionTiers.values()].some((survivor) => survivor === pushedTier))',
    b: 'if (droppedMirror)',
    label: '去掉 prune 的存活会话那一眼',
  },
}
const key = process.argv[2]
const p = probes[key]
if (!p) {
  console.log('UNKNOWN PROBE', key)
  process.exit(2)
}
const path = `${ROOT}/${p.f}`
const base = md5(path)
const src = readFileSync(path, 'utf8')
const hits = src.split(p.a).length - 1
console.log(`PROBE ${key} ${p.label}`)
console.log(`MD5_BEFORE ${base}`)
console.log(`PATCH_HITS ${hits}`)
if (hits !== 1) process.exit(3)
writeFileSync(`${TEMP}r29-${key}.bak`, src, 'utf8')
let status = 0
let out = ''
try {
  writeFileSync(path, src.replace(p.a, p.b), 'utf8')
  console.log(`PATCHED_MD5 ${md5(path)}`)
  try {
    out = execFileSync('cmd.exe', ['/c', 'npx', 'vitest', 'run', '--project', 'node', TARGET], {
      cwd: `${ROOT}/apps/desktop`,
      encoding: 'utf8',
      maxBuffer: 1 << 26,
    })
  } catch (error) {
    out = `${error.stdout || ''}${error.stderr || ''}`
    status = error.status ?? 1
  }
} finally {
  writeFileSync(path, readFileSync(`${TEMP}r29-${key}.bak`, 'utf8'), 'utf8')
}
const restored = md5(path)
const plain = out.replace(/\u001b\[[0-9;]*m/g, '')
const failed = [...plain.matchAll(/^ ?FAIL .*$/gm)].map((line) => line[0].trim())
console.log(`VITEST_EXIT ${status}`)
console.log(`SUMMARY ${plain.split('\n').filter((l) => /Tests\s|Test Files\s/.test(l)).map((l) => l.trim()).join(' | ')}`)
console.log('FAILED_CASES')
failed.forEach((line) => console.log(`  ${line}`))
console.log('FAILED_ASSERTS')
for (const block of plain.split('\n\n').filter((b) => /AssertionError|expected/.test(b))) {
  const name = block.split('\n').find((l) => />\s?\S/.test(l)) || ''
  console.log(`  ${block.split('\n').filter((l) => /AssertionError|expected|Number of calls|toBe|toHaveBeen/.test(l)).slice(0, 4).join(' ⏎ ').trim()} ${name.trim().slice(0, 90)}`)
}
console.log(`MD5_RESTORED ${restored} MATCH_BASE ${restored === base} MATCH_EXPECTED ${restored === EXPECT[p.f.split('/').pop()]}`)
