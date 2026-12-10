// p141-uidhash-consistency.mjs — 交叉核对：Leader 的 precheck 落 fnvb865f2db（FNV-1a 分支），本会话探针落 sha224cb1040c55（SHA-256 分支）
// 只比哈希，绝不落 user id 原文，证明两次读数指向同一账号而非两个账号。
import { connect, js } from './cdp.mjs'
import { mkLogger, stamp } from './r19c5lib.mjs'
const L = mkLogger('C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28/p141-uidhash-consistency.out')
await connect()
L('AT', stamp())
const r = await js(`
  const a = await window.spaceforgeDesktop.authLoad()
  const id = String(a.data.session.user.id)
  let h = 0x811c9dc5
  for (let k = 0; k < id.length; k++) { h ^= id.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0 }
  const fnv = 'fnv' + h.toString(16).padStart(8,'0')
  let sha = null
  try { const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)); sha = 'sha' + [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('').slice(0,12) } catch (e) { sha = 'unavailable' }
  return { idLen: id.length, fnv, sha, matchesLeader: fnv === 'fnvb865f2db', matchesP140: sha === 'sha224cb1040c55' }
`)
L('HASHES', JSON.stringify(r))
L('DONE p141')
process.exit(0)
