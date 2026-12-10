import { connect, js, value, send } from './cdp.mjs'

export const TIERS = { ask: '每次询问', auto: '自动审批', fa: '完全访问' }

export async function installObserver() {
  return js(`
    try { if (typeof window.__sfApReqOff === 'function') window.__sfApReqOff() } catch (e) {}
    window.__sfApReq = []
    window.__sfApReqOff = window.spaceforgeDesktop.onToolApprovalEvent((r) => {
      window.__sfApReq.push({ at: new Date().toISOString().slice(11, 23), toolId: r.toolId, reason: r.reason, requestId: r.requestId, hasSession: Boolean(r.sessionId), hasAgentRun: Boolean(r.agentRunId) })
    })
    return { installed: typeof window.__sfApReqOff === 'function' || true, n: window.__sfApReq.length }
  `)
}

export async function readChip() {
  return js(`
    const c = document.querySelector('[data-testid="auth-tier-chip"]')
    return { present: Boolean(c), text: c ? (c.innerText||'').replace(/\\s+/g,' ').trim() : null, tier: c ? c.getAttribute('data-tier') : null }
  `)
}

/** 打开芯片菜单并选档；full-access 需要点 auth-tier-confirm-ok（绝不点容器） */
export async function setTier(targetLabel) {
  const opened = await js(`
    const c = document.querySelector('[data-testid="auth-tier-chip"]')
    if (!c) return { ok: false, why: 'no-chip' }
    c.click()
    await new Promise(r => setTimeout(r, 700))
    const menu = document.querySelector('[data-testid="auth-tier-menu"], [role=menu][class*=auth-tier]')
    const rows = [...document.querySelectorAll('[data-testid="auth-tier-row"], [role=menuitem]')]
    return { ok: Boolean(menu) || rows.length > 0, menu: Boolean(menu), rows: rows.map(e => (e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,20)) }
  `)
  if (!opened.ok) return { step: 'open', ...opened }
  const picked = await js(`
    const rows = [...document.querySelectorAll('[data-testid="auth-tier-row"], [role=menuitem]')]
    const row = rows.find(e => (e.innerText||'').replace(/\\s+/g,' ').trim().includes(${JSON.stringify(targetLabel)}))
    if (!row) return { picked: false, rows: rows.map(e => (e.innerText||'').trim().slice(0,16)) }
    row.click()
    await new Promise(r => setTimeout(r, 600))
    const box = document.querySelector('[data-testid="auth-tier-confirm"]')
    const ok = document.querySelector('[data-testid="auth-tier-confirm-ok"]')
    const out = { picked: true, confirmPresent: Boolean(box), okPresent: Boolean(ok), okText: ok ? (ok.innerText||'').trim() : null }
    if (ok) { ok.click(); await new Promise(r => setTimeout(r, 700)) ; out.clickedOk = true }
    return out
  `)
  return { step: 'pick', opened, ...picked, chipAfter: await readChip() }
}

export async function newSession() {
  return js(`
    const b = document.querySelector('.new-session')
    if (!b) return { ok: false }
    b.click()
    await new Promise(r => setTimeout(r, 1200))
    return { ok: true, ta: Boolean(document.querySelector('textarea')), chip: (document.querySelector('[data-testid="auth-tier-chip"]')||{}).getAttribute ? document.querySelector('[data-testid="auth-tier-chip"]').getAttribute('data-tier') : null }
  `)
}

export async function typePrompt(text) {
  await value(`(() => { const t = document.querySelector('textarea'); t.focus(); t.select() })()`)
  await js(`
    const t = document.querySelector('textarea')
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
    setter.call(t, ${JSON.stringify(text)})
    t.dispatchEvent(new Event('input', { bubbles: true }))
    await new Promise(r => setTimeout(r, 600))
    return { len: t.value.length }
  `)
}

export async function submitRun() {
  return js(`
    const t = document.querySelector('textarea'); if (!t) return { started: false, why: 'no-textarea' }
    t.focus()
    t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }))
    await new Promise(r => setTimeout(r, 1200))
    for (let i = 0; i < 20; i++) {
      const d = document.querySelector('.msg-draft.is-ready')
      if (d && d.querySelector('.btn-primary')) { d.querySelector('.btn-primary').click(); return { started: true, at: i } }
      await new Promise(r => setTimeout(r, 600))
    }
    return { started: false, why: 'no-draft', toasts: [...document.querySelectorAll('[class*=toast]')].map(e => (e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,60)) }
  `)
}

export async function dialogShape() {
  return js(`
    const d = document.querySelector('[data-testid="tool-approval-dialog"]')
    const btns = d ? [...d.querySelectorAll('button')].map(e => ({ id: e.getAttribute('data-testid'), text: (e.innerText||'').trim().slice(0,14), disabled: !!e.disabled, grant: e.getAttribute('data-session-grant') })) : []
    return {
      dialogs: document.querySelectorAll('[data-testid="tool-approval-dialog"]').length,
      present: Boolean(d),
      tool: d ? ((d.querySelector('[data-testid="tool-approval-tool"]')||{}).innerText || (d.innerText||'').replace(/\\s+/g,' ').trim().slice(0,40)) : null,
      btns,
      visible: d ? (() => { const r = d.getBoundingClientRect(); return r.width > 0 && r.height > 0 })() : null
    }
  `)
}

export async function apreq() {
  return value('window.__sfApReq')
}

export async function rejectDialog() {
  return js(`
    const b = document.querySelector('[data-testid="tool-approval-reject"]')
    if (!b) return { clicked: false }
    b.click(); await new Promise(r => setTimeout(r, 900))
    return { clicked: true, dialogs: document.querySelectorAll('[data-testid="tool-approval-dialog"]').length }
  `)
}

export async function runState() {
  return js(`
    return {
      stop: Boolean(document.querySelector('.send-btn.is-stop, [class*=is-stop]')),
      cards: [...document.querySelectorAll('.msg-forge')].map(e => e.className.replace('msg msg-forge','').trim().slice(0,28)).slice(-3),
      outcomes: [...document.querySelectorAll('[class*=approval-outcome], [class*=is-failed]')].map(e => (e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,50)).slice(-3),
      imgs: document.querySelectorAll('img[src^="blob:"]').length,
      toasts: [...document.querySelectorAll('[class*=toast]')].map(e => (e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,60)).filter(Boolean)
    }
  `)
}

export { connect, js, value, send }
