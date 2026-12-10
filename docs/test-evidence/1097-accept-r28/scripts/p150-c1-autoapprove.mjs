// p150-c1-autoapprove.mjs — 第 28 轮 腿①（判据 1 分离腿 / R-5）真机正证
// 现场：用户本人已登录（authLoad 走 {ok,data} 信封，本轮已修正）。默认档 = 内置 auto-approve（policy:null ⇒ 零注入 ⇒ 工具自声明生效）。
// 断言：① 发一道会触发 skill_load 的题，应用内 ToolApprovalDialog 不得弹；② 审计不得出现 skills.load:denied；
//       ③ 默认档下 skills.autoapprove 必须【不落行】（那是 full-access 专属痕迹，落了就说明默认档被注入了 allow）。
// 隔离：优先 .new-session 新建会话，不往用户既有 29 条对话里写；判据到手立刻点停止收尾（用户已接受本次出图计费）。
import { connect, js, value } from './cdp.mjs'
import { mkLogger, stamp, nap, rows, tally, readChip, shotRegion } from './r19c5lib.mjs'

const L = mkLogger('C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28/p150-c1-autoapprove.out')
const SHOT = 'D:/code/github/soforge-space/docs/test-evidence/1097-accept-r28/shots'
const PROMPT = '请先加载「文生图」技能，然后用它给雾中守塔人画一张立绘，冷灰蓝调，半身'

await connect()
L('START', JSON.stringify({ at: stamp() }))

// 0) 信封修正后的登录门
const gate = await js(`
  const a = await window.spaceforgeDesktop.authLoad()
  const s = a && a.data && a.data.session ? a.data.session : null
  return { ok: Boolean(s), persisted: a && a.data ? Boolean(a.data.persisted) : null, rows: document.querySelectorAll('.ws-session-row').length }
`)
L('LOGIN_GATE', JSON.stringify(gate))
if (!gate.ok) { L('ABORT', '未检测到会话（修正路径仍 false），腿①不执行'); process.exit(3) }

// 1) 设置页读数自证「生效档 = 自动审批、来源 = 内置层」，本轮不写任何档位
const eff = await js(`
  const open = [...document.querySelectorAll('button.rail-user-action')].find(e => /设置|Settings/i.test((e.getAttribute('aria-label')||'') + (e.innerText||'')))
  if (!open) return { ok:false, why:'no-rail-settings' }
  open.click(); await new Promise(r => setTimeout(r, 2400))
  const nav = [...document.querySelectorAll('.settings-nav-item')].find(e => /智能体|Agents/.test(e.innerText||''))
  if (nav) { nav.click(); await new Promise(r => setTimeout(r, 2200)) }
  const sec = document.querySelector('[data-testid="settings-default-tier"]')
  return { ok:true, section: sec ? (sec.innerText||'').replace(/\\s+/g,' ').trim().slice(0,200) : null,
           resetDisabled: (document.querySelector('[data-testid="settings-default-tier-reset"]')||{}).disabled ?? null,
           selected: (document.querySelector('[data-testid="settings-default-tier-select"]')||{}).innerText?.replace(/\\s+/g,' ').trim().slice(0,24) ?? null }
`)
L('SETTINGS_EFF', JSON.stringify(eff))
L('SHOT_EFF', JSON.stringify(await shotRegion(`${SHOT}/r28-c1-default-tier.png`, ['[data-testid="settings-default-tier"]'], 12)))
const back = await js(`const b=document.querySelector('.settings-back'); if(b){b.click(); await new Promise(r=>setTimeout(r,2200))} return { view: document.body.dataset.view||null }`)
L('BACK', JSON.stringify(back))

// 2) 新建隔离会话（记录前后 rows），确认芯片渲染 + 读芯片档位
const rowsBefore = await js(`return document.querySelectorAll('.ws-session-row').length`)
const sess = await js(`
  const nb = document.querySelector('.new-session')
  if (nb) { nb.click(); await new Promise(r => setTimeout(r, 3200)) }
  const c = document.querySelector('[data-testid="auth-tier-chip"]')
  return { usedNewSession: Boolean(nb), rowsAfter: document.querySelectorAll('.ws-session-row').length,
           active: document.querySelectorAll('.ws-session-row.is-active').length,
           chip: c ? c.getAttribute('data-tier') : null, textarea: Boolean(document.querySelector('textarea')) }
`)
L('SESSION', JSON.stringify({ rowsBefore, ...sess }))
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

// 4) 轮询 ≤240s：判据点是「skills.load 落行的那一刻，应用内没有审批对话框」
let dialog = null, settledRow = null, loadSeenAt = null, quiet = 0
const deadline = Date.now() + 240000
while (Date.now() < deadline) {
  const d = await js(`
    const dlg = document.querySelector('[data-testid="tool-approval-dialog"]')
    if (!dlg) return { present: false, stop: Boolean(document.querySelector('.send-btn.is-stop, [class*=is-stop]')) }
    const all = document.querySelector('.ui-modal') || dlg
    return { present: true, testids: [...document.querySelectorAll('[data-testid^="tool-approval"]')].map(e => e.getAttribute('data-testid')).filter((v,i,a)=>a.indexOf(v)===i), tool: (all.querySelector('[data-testid="tool-approval-tool"]')||{}).innerText || (all.innerText||'').replace(/\\s+/g,' ').trim().slice(0,60), reason: (all.querySelector('[data-testid="tool-approval-reason"]')||{}).innerText || null }
  `)
  if (d.present) { dialog = { at: stamp(), ...d }; L('DIALOG_PRESENT', JSON.stringify(dialog)); L('SHOT_DIALOG', JSON.stringify(await shotRegion(`${SHOT}/r28-c1-unexpected-dialog.png`, ['.ui-modal', '[data-testid="tool-approval-dialog"]'], 14))); break }
  const win = rows().slice(n0)
  settledRow = win.find((x) => x.tool === 'agents.run.settled') || null
  const loads = win.filter((r) => r.tool === 'skills.load')
  if (loads.length) {
    if (!loadSeenAt) { loadSeenAt = stamp(); L('LOAD_ROW_SEEN', JSON.stringify({ at: loadSeenAt, rows: loads.map((r) => `${r.time?.slice(11,23)} ${r.client}/${r.tool}:${r.confirmation ?? 'null'}`), dialogPresentInDom: d.present, stopBtn: d.stop })) }
    quiet++
    if (quiet >= 3) break
  }
  if (settledRow && loadSeenAt) break
  await nap(2000)
}
if (!dialog && loadSeenAt) {
  const stop = await js(`
    const b = document.querySelector('.send-btn.is-stop, [class*=is-stop]')
    if (!b) return { clicked:false, why:'no-stop-btn' }
    b.click(); await new Promise(r => setTimeout(r, 2500))
    return { clicked:true, still: Boolean(document.querySelector('.send-btn.is-stop, [class*=is-stop]')) }
  `)
  L('RUN_STOP', JSON.stringify({ ...stop, why: '判据已取到，主动收尾以免真实账号继续出图计费' }))
}
L('AP_EVENTS', JSON.stringify(await value('window.__sfAp')))
const win = rows().slice(n0)
L('AUDIT_WINDOW', JSON.stringify({ n: win.length, rows: win.map((r) => `${r.time?.slice(11,23)} ${r.client}/${r.tool}${r.confirmation ? ':' + r.confirmation : ''}${r.status ? ':' + r.status : ''}${r.errorCode ? '/' + r.errorCode : ''}`).slice(0, 30), tally: tally(win) }))
const loads = win.filter((r) => r.tool === 'skills.load')
L('VERDICT', JSON.stringify({
  chipTier: sess.chip, settingsSection: eff.section, loadSeenAt,
  dialogAppeared: Boolean(dialog),
  loads: loads.length,
  denied: loads.filter((r) => r.confirmation === 'denied').length,
  allowed: loads.filter((r) => r.confirmation === 'allowed').length,
  autoapprove: win.filter((r) => r.tool === 'skills.autoapprove').length,
  settled: settledRow ? `${settledRow.tool}:${settledRow.status ?? 'null'}${settledRow.errorCode ? '/' + settledRow.errorCode : ''}` : null,
  expect: 'dialogAppeared=false && denied=0 && autoapprove=0',
}))
L('CHIP_END', JSON.stringify(await readChip()))
L('ROWS_END', JSON.stringify(await js(`return { rows: document.querySelectorAll('.ws-session-row').length, rowsBefore: ${rowsBefore} }`)))
L('DONE p150')
process.exit(0)
