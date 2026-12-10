// p162-c5-endstate2.mjs — 第 28 轮 腿②收尾只读快照（修 p161 的两处污染读数）
// p161 缺陷（登记在结论里）：① 设置入口用了旧选择器 `[data-testid="settings-open"] / button[aria-label="设置"]` ⇒ 未命中，SETTINGS_READ 为 null；
//   ② 因页面仍停在错误视图，shotRegion 拿到的 box 是 {0,0,24,24} 的 937 B 污染图 ⇒ 本脚本重取并覆写同名文件。
// 本轮口径：芯片推档只落渲染层内存 + 宿主槽位，不得落盘；用「reload 后芯片回 default」证明无持久写，且设置页默认档读数与腿①一致。
import { connect, js } from './cdp.mjs'
import { mkLogger, stamp, nap, rows, tally, readChip, UD, shotRegion } from './r19c5lib.mjs'
import { existsSync, statSync } from 'node:fs'

const L = mkLogger('C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28/p162-c5-endstate2.out')
const SHOT = 'D:/code/github/soforge-space/docs/test-evidence/1097-accept-r28/shots'
const P161_PNG = `${SHOT}/r28-c5-endstate.png`
L('SHOT_BEFORE_OVERWRITE', JSON.stringify({ exists: existsSync(P161_PNG), bytes: existsSync(P161_PNG) ? statSync(P161_PNG).size : 0, note: 'p161 污染图，下面用真区域覆写' }))

await connect()
L('CHIP_PRE', JSON.stringify(await readChip()))

// 1) 设置页默认档只读复核（正确入口：button.rail-user-action 里文案含「设置」）
const eff = await js(`
  const open = [...document.querySelectorAll('button.rail-user-action')].find(e => /设置|Settings/i.test((e.getAttribute('aria-label')||'') + (e.innerText||'')))
  if (!open) return { ok:false, why:'no-rail-settings', railButtons: document.querySelectorAll('button.rail-user-action').length }
  open.click(); await new Promise(r => setTimeout(r, 2400))
  const nav = [...document.querySelectorAll('.settings-nav-item')].find(e => /智能体|Agents/.test(e.innerText||''))
  if (nav) { nav.click(); await new Promise(r => setTimeout(r, 2200)) }
  const sec = document.querySelector('[data-testid="settings-default-tier"]')
  return { ok:true, view: document.body.dataset.view||null,
           section: sec ? (sec.innerText||'').replace(/\\s+/g,' ').trim().slice(0,220) : null,
           resetDisabled: (document.querySelector('[data-testid="settings-default-tier-reset"]')||{}).disabled ?? null,
           selected: (document.querySelector('[data-testid="settings-default-tier-select"]')||{}).innerText?.replace(/\\s+/g,' ').trim().slice(0,24) ?? null }
`)
L('SETTINGS_EFF_AFTER_PUSH', JSON.stringify(eff))
// 2) 收尾图：取设置页整块（与 r28-c1 的 tight crop 区域不同，保证像素不同）
L('SHOT_SETTINGS', JSON.stringify(await shotRegion(`${SHOT}/r28-c5-endstate.png`, ['[data-testid="settings-default-tier"]', '.settings-nav'], 18)))
L('SHOT_SETTINGS_EXISTS', JSON.stringify({ exists: existsSync(P161_PNG), bytes: existsSync(P161_PNG) ? statSync(P161_PNG).size : 0 }))
const back = await js(`const b=document.querySelector('.settings-back'); if(b){b.click(); await new Promise(r=>setTimeout(r,2200))} return { view: document.body.dataset.view||null, chip: (document.querySelector('[data-testid="auth-tier-chip"]')||{}).getAttribute?.('data-tier') ?? null }`)
L('BACK', JSON.stringify(back))

// 3) reload 回收证明：芯片推档不得跨窗口存活
try { await js(`location.reload(); return 1`) } catch (e) { L('RELOAD_THREW', String(e && e.message).slice(0, 80)) }
L('RELOAD_AT', stamp())
let ready = null
for (let k = 0; k < 40; k++) {
  await nap(3000)
  ready = await js(`return { rs: document.readyState, rows: document.querySelectorAll('.ws-session-row').length, chip: Boolean(document.querySelector('[data-testid="auth-tier-chip"]')) }`).catch((e) => ({ err: String(e.message).slice(0, 60) }))
  if (ready && ready.rows > 0 && ready.chip) break
}
L('READY_AFTER_RELOAD', JSON.stringify(ready))
L('CHIP_AFTER_RECYCLE', JSON.stringify(await readChip()))
const gate = await js(`
  const a = await window.spaceforgeDesktop.authLoad()
  const s = a && a.data && a.data.session
  return { ok: Boolean(s), tokenLen: String((s||{}).token||'').length }
`)
L('LOGIN_AFTER_RECYCLE', JSON.stringify(gate))
L('ROWS_AFTER_RECYCLE', JSON.stringify(await js(`return { rows: document.querySelectorAll('.ws-session-row').length, active: document.querySelectorAll('.ws-session-row.is-active').length }`)))
L('AUDIT_LINES_END', rows().length)
L('AUDIT_TALLY_END', JSON.stringify(tally(rows())))
L('DONE p162')
process.exit(0)
