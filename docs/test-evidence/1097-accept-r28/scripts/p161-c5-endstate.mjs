// p161-c5-endstate.mjs — 第 28 轮 腿②收尾只读快照：确认芯片推档只落内存、设置页默认档未被本轮改动
// 只读纪律：不点任何写入控件，只读文本/属性；截图常量 SHOT 真实写入并回传路径。
import { connect, js } from './cdp.mjs'
import { mkLogger, stamp, nap, rows, tally, readChip, makeMcp, UD, shotRegion } from './r19c5lib.mjs'
import { existsSync, statSync } from 'node:fs'

const L = mkLogger('C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28/p161-c5-endstate.out')
const SHOT = 'D:/code/github/soforge-space/docs/test-evidence/1097-accept-r28/shots/r28-c5-endstate.png'
const PID = Number(process.argv[2] || 12100)

await connect()
// 1) 当前芯片（p160 结束后应停在 full-access，属内存态）
L('CHIP_END', JSON.stringify(await readChip()))
// 2) 登录仍在（信封修正路径），只落布尔与长度
const gate = await js(`
  const a = await window.spaceforgeDesktop.authLoad()
  const s = a && a.data && a.data.session
  return { ok: Boolean(s), tokenLen: String((s||{}).token||'').length, refreshLen: String((s||{}).refreshToken||'').length }
`)
L('LOGIN_END', JSON.stringify(gate))
// 3) 会话隔离：rows/active（本轮新建的隔离会话仍在，收尾说明用）
const rc = await js(`return { rows: document.querySelectorAll('.ws-session-row').length, active: document.querySelectorAll('.ws-session-row.is-active').length }`)
L('ROWS_END', JSON.stringify(rc))
// 4) 设置页默认档只读确认（读文本，不改）：打开设置 → 读档位行文案 → 关闭
const opened = await js(`
  const btn = document.querySelector('[data-testid="settings-open"], button[aria-label="设置"]')
  if (btn) btn.click()
  await new Promise(r=>setTimeout(r,2500))
  const host = document.querySelector('[data-testid="auth-tier-default"]')
  const txt = host ? host.textContent.trim().slice(0,120) : null
  const anyTierTexts = [...document.querySelectorAll('[data-testid^="auth-tier"]')].map(e=>e.getAttribute('data-testid'))
  return { opened: Boolean(btn), txt, anyTierTexts }
`)
L('SETTINGS_READ', JSON.stringify(opened))
L('SHOT_END', JSON.stringify(await shotRegion(SHOT, ['[data-testid="auth-tier-chip"]'], 12)))
L('SHOT_EXISTS', JSON.stringify({ exists: existsSync(SHOT), bytes: existsSync(SHOT) ? statSync(SHOT).size : 0 }))
// 5) 审计终账（append-only 读数收尾取，避免中途误判）
L('AUDIT_LINES_END', rows().length)
L('AUDIT_TALLY_END', JSON.stringify(tally(rows())))
L('UD_KEYS', JSON.stringify({ authBin: existsSync(`${UD}/auth.bin`), harness: existsSync(`${UD}/harness.json`), audit: existsSync(`${UD}/harness-audit.jsonl`) }))
L('DONE p161')
process.exit(0)
