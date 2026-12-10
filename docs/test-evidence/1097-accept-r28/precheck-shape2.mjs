// 只落键名/布尔/计数，绝不落值：核对「用户已登录」这件事在渲染层到底读到了什么
import { connect, js } from './cdp.mjs'
import { mkLogger, stamp } from './r19c5lib.mjs'
const L = mkLogger('C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28/precheck-shape2.out')
await connect()
L('AT', stamp())
const r = await js(`
  let out = {}
  try {
    const b = window.spaceforgeDesktop || null
    L0: {}
    out.bridgeKeys = b ? Object.keys(b).length : -1
    out.hasAuthLoad = typeof (b && b.authLoad) === 'function'
    const a = b && b.authLoad ? await b.authLoad() : null
    out.authLoadTopKeys = a ? Object.keys(a) : null
    out.hasSession = Boolean(a && a.session)
    out.persisted = Boolean(a && a.persisted)
    out.sessionKeys = a && a.session ? Object.keys(a.session) : null
    out.tokenLen = a && a.session && a.session.token ? String(a.session.token).length : 0
    out.uidHash = null
    if (a && a.session && a.session.user && a.session.user.id) {
      const id = String(a.session.user.id); let h = 0x811c9dc5
      for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
      out.uidHash = 'fnv' + h.toString(16).padStart(8,'0')
    }
    out.lsKeys = Object.keys(localStorage).filter(k => /auth|token|session|user/i.test(k))
    out.view = document.body.dataset.view || null
    out.rows = document.querySelectorAll('.ws-session-row').length
    out.chip = Boolean(document.querySelector('[data-testid="auth-tier-chip"]'))
    out.signinBtn = Boolean(document.querySelector('button.rail-signin'))
    out.railUser = document.querySelectorAll('.rail-user-action').length
    out.activeRow = document.querySelectorAll('.ws-session-row.active, .ws-session-row[aria-selected="true"]').length
    out.composer = Boolean(document.querySelector('.composer'))
  } catch (e) { out.err = String(e && e.message || e).slice(0,160) }
  return out
`)
L('SHAPE2', JSON.stringify(r))
process.exit(0)
