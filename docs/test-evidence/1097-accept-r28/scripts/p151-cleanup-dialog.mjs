// p151-cleanup-dialog.mjs — 腿① 收尾：脚本在「任意对话框」上就 break，导致 image.t2i 的应用内审批对话框仍开着、run 在途
// 本脚本只读对话框身份并点「拒绝」（tool-approval-reject），不再出图；同时落一条审计窗口读数。
import { connect, js } from './cdp.mjs'
import { mkLogger, stamp, rows, tally } from './r19c5lib.mjs'
const L = mkLogger('C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28/p151-cleanup-dialog.out')
const SHOT = 'D:/code/github/soforge-space/docs/test-evidence/1097-accept-r28/shots'
await connect()
L('AT', stamp())
const n0 = rows().length
const d = await js(`
  const dlg = document.querySelector('[data-testid="tool-approval-dialog"]')
  if (!dlg) return { present:false }
  const all = document.querySelector('.ui-modal') || dlg
  return { present:true, tool:(all.querySelector('[data-testid="tool-approval-tool"]')||{}).innerText || (all.innerText||'').replace(/\\s+/g,' ').trim().slice(0,80),
           reason:(all.querySelector('[data-testid="tool-approval-reason"]')||{}).innerText || null,
           btns:[...all.querySelectorAll('[data-testid^="tool-approval-"]')].map(e => ({ id:e.getAttribute('data-testid'), text:(e.innerText||'').replace(/\\s+/g,' ').trim().slice(0,10) })) }
`)
L('DIALOG_NOW', JSON.stringify(d))
if (d.present) {
  const rej = await js(`
    const b = document.querySelector('[data-testid="tool-approval-reject"]')
    if (!b) return { ok:false, why:'no-reject-btn', btns:[...document.querySelectorAll('[data-testid^="tool-approval-"]')].map(e=>e.getAttribute('data-testid')) }
    b.click(); await new Promise(r => setTimeout(r, 2000))
    return { ok:true, txt:(b.innerText||'').replace(/\\s+/g,' ').trim(), still: document.querySelectorAll('[data-testid="tool-approval-dialog"]').length }
  `)
  L('REJECT', JSON.stringify(rej))
}
const stop = await js(`
  const b = document.querySelector('.send-btn.is-stop, [class*=is-stop]')
  if (!b) return { clicked:false, why:'no-stop-btn' }
  b.click(); await new Promise(r => setTimeout(r, 2500))
  return { clicked:true, still: Boolean(document.querySelector('.send-btn.is-stop, [class*=is-stop]')) }
`)
L('RUN_STOP', JSON.stringify({ ...stop, why: '腿① 判据已到手，拒绝并停止以免真实账号继续出图计费' }))
await new Promise((r) => setTimeout(r, 4000))
const win = rows().slice(n0)
L('AUDIT_TAIL', JSON.stringify({ n: win.length, rows: win.map((r) => `${r.time?.slice(11,23)} ${r.client}/${r.tool}${r.confirmation ? ':' + r.confirmation : ''}${r.status ? ':' + r.status : ''}${r.errorCode ? '/' + r.errorCode : ''}`), tally: tally(win) }))
L('AUDIT_TOTAL', JSON.stringify({ lines: rows().length }))
L('CHIP_END', JSON.stringify(await js(`const c=document.querySelector('[data-testid="auth-tier-chip"]'); return { present:Boolean(c), tier:c?c.getAttribute('data-tier'):null }`)))
L('ROWS_END', JSON.stringify(await js(`return { rows: document.querySelectorAll('.ws-session-row').length, active: document.querySelectorAll('.ws-session-row.is-active').length }`)))
L('DONE p151')
process.exit(0)
