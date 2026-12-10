// p140-shape-envelope.mjs — 第 28 轮头号修正：authLoad() 是 {ok,data:{session,persisted}} 信封，登录判定必须走 a.data.session
// r26/r27 的 p100/p101/p102 读的是 a.session ⇒ 恒为 false，轮询在设计上是盲的。本脚本用修正路径重取一次数。
import { connect, js } from './cdp.mjs'
import { mkLogger, stamp } from './r19c5lib.mjs'
const L = mkLogger('C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28/p140-shape-envelope.out')
await connect()
L('AT', stamp())
const r = await js(`
  const a = await window.spaceforgeDesktop.authLoad()
  const d = (a && a.data) || null
  const s = d && d.session ? d.session : null
  const u = s && s.user ? s.user : null
  let uidHash = null
  if (u && u.id) {
    const id = String(u.id)
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id))
      uidHash = 'sha' + [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2,'0')).join('').slice(0,12)
    } catch (e) {
      let h = 0x811c9dc5
      for (let k = 0; k < id.length; k++) { h ^= id.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0 }
      uidHash = 'fnv' + h.toString(16).padStart(8,'0')
    }
  }
  const c = document.querySelector('[data-testid="auth-tier-chip"]')
  return {
    topKeys: Object.keys(a || {}),
    dataKeys: d ? Object.keys(d) : null,
    OLD_PATH_a_dot_session: Boolean(a && a.session),
    NEW_PATH_a_dot_data_dot_session: Boolean(s),
    persisted: d ? Boolean(d.persisted) : null,
    sessionKeys: s ? Object.keys(s) : null,
    userKeys: u ? Object.keys(u) : null,
    tokenLen: s && s.token ? String(s.token).length : 0,
    refreshLen: s && s.refreshToken ? String(s.refreshToken).length : 0,
    expiresAtType: s && s.expiresAt !== undefined ? typeof s.expiresAt : null,
    uidHash,
    view: document.body.dataset.view || null,
    rows: document.querySelectorAll('.ws-session-row').length,
    activeRow: document.querySelectorAll('.ws-session-row.is-active').length,
    chip: c ? c.getAttribute('data-tier') : null,
    signinBtn: Boolean(document.querySelector('button.rail-signin')),
    railUser: document.querySelectorAll('.rail-user-action').length,
    composer: Boolean(document.querySelector('textarea'))
  }
`)
L('SHAPE_ENVELOPE', JSON.stringify(r))
L('NOTE', '只落键名/布尔/长度/哈希；未读 token 与 refreshToken 内容，未读会话正文')
L('DONE p140')
process.exit(0)
