// p110-c1-autoapprove.mjs — 第 27 轮 腿①：判据 1 分离腿（R-5）真机正面证据
// 现场：用户本人已登录 ⇒ 有活动会话 ⇒ 芯片渲染。默认档 = 内置 `auto-approve`（本轮不写任何档位，先读数自证）。
// 断言：发一道会触发 `skill_load` 的题（`packages/harness-tool/src/skills/skill-load.ts:28` 声明 `policy:'allow'`），
//       应用内 `ToolApprovalDialog` 不得弹；审计窗口里 `skills.load` 不得出现 denied。
// ask 侧正面证据引用 r19 `p790-c6-skillload.out` / `p794-c6-clickproof.out`，不重跑。
import { connect, js, value } from './cdp.mjs'
import { DIR, UD, mkLogger, stamp, nap, rows, tally, readChip, shotRegion } from './r19c5lib.mjs'

const L = mkLogger(`${DIR}/p110-c1-autoapprove.out`)
const SHOT = 'D:/code/github/soforge-space/docs/test-evidence/1097-accept-r27/shots'
const PROMPT = '请先加载「文生图」技能，然后用它给雾中守塔人画一张立绘，冷灰蓝调，半身'
const PID = Number(process.argv[2] || 0)

await connect()
L('START', JSON.stringify({ at: stamp(), pid: PID }))
L('CHIP0', JSON.stringify(await readChip()))

// 1) 设置页读数自证「生效档 = 自动审批、来源 = 内置层」（不写任何值）
const eff = await js(`
  const open = [...document.querySelectorAll('button.rail-user-action')].find(e => /设置|Settings/i.test((e.getAttribute('aria-label')||'') + (e.innerText||'')))
  if (!open) return { ok:false, why:'no-rail-settings' }
  open.click(); await new Promise(r => setTimeout(r, 2400))
  const nav = [...document.querySelectorAll('.settings-nav-item')].find(e => /智能体|Agents/.test(e.innerText||''))
  if (nav) { nav.click(); await new Promise(r => setTimeout(r, 2200)) }
  const sec = document.querySelector('[data-testid="settings-default-tier"]')
  return { ok:true, section: sec ? (sec.innerText||'').replace(/\\s+/g,' ').trim().slice(0,160) : null, resetDisabled: (document.querySelector('[data-testid="settings-default-tier-reset"]')||{}).disabled ?? null, selected: (document.querySelector('[data-testid="settings-default-tier-select"]')||{}).innerText?.replace(/\\s+/g,' ').trim().slice(0,24) ?? null }
`)
L('SETTINGS_EFF', JSON.stringify(eff))
L('SHOT_EFF', JSON.stringify(await shotRegion(`${SHOT}/r27-c1-default-tier.png`, ['[data-testid="settings-default-tier"]'], 12)))
const back = await js(`const b=document.querySelector('.settings-back'); if(b){b.click(); await new Promise(r=>setTimeout(r,2200))} return { view: document.body.dataset.view||null }`)
L('BACK', JSON.stringify(back))

// 2) 进一个活动会话（已有则直接进），确认芯片在位且档位是 auto-approve
const sess = await js(`
  const row = document.querySelector('.ws-session-row .ws-session')
  const nb = document.querySelector('.new-session')
  if (row) { row.click(); await new Promise(r => setTimeout(r, 4000)) } else if (nb) { nb.click(); await new Promise(r => setTimeout(r, 3000)) }
  const c = document.querySelector('[data-testid="auth-tier-chip"]')
  return { usedExisting: Boolean(row), rows: document.querySelectorAll('.ws-session-row').length, active: document.querySelectorAll('.ws-session-row.is-active').length, chip: c ? c.getAttribute('data-tier') : null, textarea: Boolean(document.querySelector('textarea')) }
`)
L('SESSION', JSON.stringify(sess))
L('CHIP1', JSON.stringify(await readChip()))

// 3) 观察者 + 发题
await js(`
  try { if (typeof window.__sfApOff === 'function') window.__sfApOff() } catch (e) {}
  window.__sfAp = []
  window.__sfApOff = window.spaceforgeDesktop.onToolApprovalEvent((r) => window.__sfAp.push({ at: new Date().toISOString().slice(11,23), toolId: r.toolId, name: r.toolName, reason: r.reason, requestId: r.requestId }))
  return 1
`)
const n0 = rows().length
const sub = await js(`
  const t = document.querySelector('.composer-wrap textarea, textarea'); if (!t) return { ok:false, why:'no-textarea' }
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set
  t.focus(); setter.call(t, ${JSON.stringify(PROMPT)}); t.dispatchEvent(new Event('input',{bubbles:true}))
  await new Promise(r => setTimeout(r, 700))
  t.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}))
  await new Promise(r => setTimeout(r, 1800))
  const d = document.querySelector('.msg-draft.is-ready')
  if (d && d.querySelector('.btn-primary')) { d.querySelector('.btn-primary').click(); await new Promise(r => setTimeout(r, 1200)) }
  return { ok:true, at: new Date().toISOString().slice(11,23), draft: Boolean(d), chip: (document.querySelector('[data-testid="auth-tier-chip"]')||{}).getAttribute ? document.querySelector('[data-testid="auth-tier-chip"]').getAttribute('data-tier') : null }
`)
L('SUBMIT', JSON.stringify(sub))

// 4) 轮询：最多 240s。判据点是「`skills.load` 审计行出现的那一刻，应用内没有审批对话框」。
//    一旦出现对话框即记为未通过证据并停止；一旦 `skills.load` 落行就再观察 3 轮（6s）确认没有对话框，
//    然后主动点停止收尾——`auto-approve` 下这条 run 会真的出图，成本属于真实账号，判据拿到后不留着跑完。
let dialog = null
let settledRow = null
let loadSeenAt = null
let quietRounds = 0
const deadline = Date.now() + 240000
while (Date.now() < deadline) {
  const d = await js(`
    const dlg = document.querySelector('[data-testid="tool-approval-dialog"]')
    if (!dlg) return { present: false, stop: Boolean(document.querySelector('.send-btn.is-stop, [class*=is-stop]')) }
    const all = document.querySelector('.ui-modal') || dlg
    return { present: true, testids: [...document.querySelectorAll('[data-testid^="tool-approval"]')].map(e => e.getAttribute('data-testid')).filter((v,i,a)=>a.indexOf(v)===i), tool: (all.querySelector('[data-testid="tool-approval-tool"]')||{}).innerText || (all.innerText||'').replace(/\\s+/g,' ').trim().slice(0,60), reason: (all.querySelector('[data-testid="tool-approval-reason"]')||{}).innerText || null, btns: [...all.querySelectorAll('[data-testid^="tool-approval-"]')].map(e => e.getAttribute('data-testid')) }
  `)
  if (d.present) { dialog = { at: stamp(), ...d }; L('DIALOG_PRESENT', JSON.stringify(dialog)); L('SHOT_DIALOG', JSON.stringify(await shotRegion(`${SHOT}/r27-c1-unexpected-dialog.png`, ['.ui-modal', '[data-testid="tool-approval-dialog"]'], 14))); break }
  const win = rows().slice(n0)
  settledRow = win.find((x) => x.tool === 'agents.run.settled') || null
  const loads = win.filter((r) => r.tool === 'skills.load')
  if (loads.length) {
    if (!loadSeenAt) { loadSeenAt = stamp(); L('LOAD_ROW_SEEN', JSON.stringify({ at: loadSeenAt, rows: loads.map((r) => `${r.time?.slice(11, 23)} ${r.client}/${r.tool}:${r.confirmation ?? 'null'}${r.status ? '/' + r.status : ''}`), dialogPresentInDom: d.present, stopBtn: d.stop })) }
    quietRounds++
    if (quietRounds >= 3) break
  }
  if (settledRow && loadSeenAt) break
  await nap(2000)
}
if (!dialog && loadSeenAt) {
  const stop = await js(`
    const b = document.querySelector('.send-btn.is-stop, [class*=is-stop]')
    if (!b) return { clicked: false, why: 'no-stop-btn' }
    b.click(); await new Promise(r => setTimeout(r, 2500))
    return { clicked: true, still: Boolean(document.querySelector('.send-btn.is-stop, [class*=is-stop]')) }
  `)
  L('RUN_STOP', JSON.stringify({ ...stop, why: '判据已取到，主动收尾以免真实账号继续出图计费' }))
}
L('AP_EVENTS', JSON.stringify(await value('window.__sfAp')))
const win = rows().slice(n0)
L('AUDIT_WINDOW', JSON.stringify({ n: win.length, rows: win.map((r) => `${r.time?.slice(11, 23)} ${r.client}/${r.tool}${r.confirmation ? ':' + r.confirmation : ''}${r.status ? ':' + r.status : ''}${r.errorCode ? '/' + r.errorCode : ''}`).slice(0, 24), tally: tally(win) }))
const loads = win.filter((r) => r.tool === 'skills.load')
L('VERDICT', JSON.stringify({
  chipTier: sess.chip,
  loadSeenAt,
  dialogAppeared: Boolean(dialog),
  loads: loads.length,
  denied: loads.filter((r) => r.confirmation === 'denied').length,
  allowed: loads.filter((r) => r.confirmation === 'allowed').length,
  autoapprove: win.filter((r) => r.tool === 'skills.autoapprove').length,
  settled: settledRow ? `${settledRow.tool}:${settledRow.status ?? 'null'}${settledRow.errorCode ? '/' + settledRow.errorCode : ''}` : null,
  expect: 'dialogAppeared=false && denied=0（ask 侧正面证据引用 r19 p790/p794）',
}))
L('CHIP_END', JSON.stringify(await readChip()))
L('DONE p110')
process.exit(0)
