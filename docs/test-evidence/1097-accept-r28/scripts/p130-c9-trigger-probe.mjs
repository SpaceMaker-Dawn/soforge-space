// p130-c9-trigger-probe.mjs — 第 27 轮 腿③ 前置：把「有没有可控的过期触发手段」测出来，而不是论证出来
// 生产链唯一入口：core/api/request.ts:200-211（401 + UNAUTHORIZED_CODE → tryRefresh → config.onUnauthorized）
//   → runtime/services/auth.ts:102-106（token 必须等于渲染层内存里的当前 token）→ forgetSession(true) + expiredHandler()
//   → App.tsx:512 handleAuthExpired()（:513 对 signin/boot 提前 return，属设计内守卫）
// 本脚本只枚举可达面，不触发任何登出/清除。
import { connect, js, value } from './cdp.mjs'
import { DIR, mkLogger, stamp } from './r19c5lib.mjs'

const L = mkLogger(`${DIR}/p130-c9-trigger-probe.out`)
await connect()
L('START', JSON.stringify({ at: stamp() }))

L('BRIDGE_KEYS', JSON.stringify(await value(`(() => {
  const b = window.spaceforgeDesktop || {}
  const all = Object.keys(b)
  return { total: all.length, authish: all.filter(k => /auth|token|expire|session|login|license|logout/i.test(k)), confirmish: all.filter(k => /confirm|policy|approval/i.test(k)) }
})()`)))

L('WINDOW_HOOKS', JSON.stringify(await value(`(() => {
  const all = Object.getOwnPropertyNames(window)
  return { sf: all.filter(k => /^__?sf|sf-|__r27/i.test(k)).slice(0, 20), testHooks: all.filter(k => /test|hook|debug|devtools/i.test(k)).slice(0, 20) }
})()`)))

// 可达性实验（只读、不触发）：能否在页面里拿到 configureApi / request 模块句柄
L('MODULE_REACH', JSON.stringify(await js(`
  const probe = { configureApi: typeof window.configureApi, request: typeof window.request, authService: typeof window.__sfAuthService }
  const keys = []
  for (const k of Object.getOwnPropertyNames(window)) { if (typeof window[k] === 'function' && /auth|api|request/i.test(k)) keys.push(k) }
  return { ...probe, windowFns: keys.slice(0, 20) }
`)))

// 会话形状（不含凭据）：确认当前确实有会话、以及 profile 通道是否可达
L('SESSION_SHAPE', JSON.stringify(await js(`
  const r = await window.spaceforgeDesktop.authLoad()
  const d = r && r.data ? r.data : r
  const s = d && d.session
  return { hasSession: Boolean(s), sessionKeys: s ? Object.keys(s).sort() : null, userKeys: s && s.user ? Object.keys(s.user).sort() : null }
`)))

// 真实 API 基址的可达性：许可与身份是否同 host（决定 host-resolver 拦截能否只切身份）
L('API_BASE_PROBE', JSON.stringify(await js(`
  const out = {}
  try {
    const r = await fetch('https://api.krado.cn/api/v1/user/profile', { headers: { authorization: 'Bearer r27-probe-invalid' } })
    out.status = r.status
    out.body = (await r.text()).slice(0, 60)
  } catch (e) { out.err = String(e.message).slice(0, 60) }
  return out
`)))
L('NOTE', 'fetch 只用于测「身份 host 可达且会返回 401」这一件事；用的是常量假 token，不读、不用真实凭据；该响应不经过 request.ts（页面直接 fetch），故不会触发展开链')
L('DONE p130')
process.exit(0)
