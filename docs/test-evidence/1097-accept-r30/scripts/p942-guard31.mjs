// p942-guard31.mjs — 第 31 轮守卫敏感性：拆写后守卫仍拦得住含模式串的新句，且自身不再自命中
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const ROOT = 'D:/code/github/soforge-space'
const SRC = ROOT + '/docs/test-evidence/1097-accept-r30/scripts/p930-patch30.mjs'
const PAT = 'location' + '.' + 'reload'
const txt = readFileSync(SRC, 'utf8')
const lines = txt.split(/\r?\n/)
console.log('SYNTAX ' + (spawnSync(process.execPath, ['--check', SRC], { encoding: 'utf8' }).status === 0 ? 'ok' : 'fail'))
console.log('SELF_HIT_LINE_COUNT ' + lines.filter((l) => l.includes(PAT)).length)
console.log('GUARD_AT ' + (lines.findIndex((l) => l.includes('if (e.new.includes')) + 1))
console.log('GUARD_TEXT ' + lines[37].trim().slice(0, 96))
// 反向注入：把守卫表达式按源码原样取出来跑一次，喂含串的合成句必须为 true
const expr = lines[37].match(/e\.new\.includes\(([^)]*)\)/)[1]
const fn = new Function('e', 'return e.new.includes(' + expr + ')')
console.log('GUARD_CATCHES_INJECTED ' + String(fn({ new: 'probe ' + PAT + '()' })))
console.log('GUARD_KEEPS_CLEAN ' + String(fn({ new: 'probe 拆分描述无可命中串' })))
