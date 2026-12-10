// p971-profile31.mjs — 第 31 轮真实档案只读指纹（只取大小/时间/摘要，绝不落正文与凭据）
import { readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

const DIR = process.env.APPDATA + '/SoForge Harness'
const F = DIR + '/auth.bin'
const L = []
L.push('PROFILE_DIR ' + DIR)
L.push('EXISTS ' + String(existsSync(DIR)))
if (existsSync(F)) {
  const buf = readFileSync(F)
  const st = statSync(F)
  L.push('auth.bin bytes=' + buf.length)
  L.push('auth.bin mtime=' + st.mtime.toISOString())
  L.push('auth.bin md5=' + createHash('md5').update(buf).digest('hex'))
  L.push('auth.bin sha256=' + createHash('sha256').update(buf).digest('hex') + '（只取指纹，未落内容）')
} else {
  L.push('auth.bin MISSING')
}
const txt = L.join('\n') + '\n'
writeFileSync('D:/code/github/soforge-space/docs/test-evidence/1097-accept-r30/p971-profile31.out', txt, 'utf8')
console.log(txt)
