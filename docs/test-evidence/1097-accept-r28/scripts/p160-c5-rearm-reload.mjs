// p160-c5-rearm-reload.mjs — 第 28 轮 腿②（R-1 芯片轴 / 回收后重新授权）真机执行
// 回收手段按本轮口径改为「刷新窗口」：App.tsx 挂载 effect 里的 resetAuthTierMemory() 会清渲染层内存并把宿主位重镜像到内置默认（ask 面）。
// 控制步（缺任一跳即记未执行）：抬档前 ASKED → 抬档后 SILENT → reload 后再 ASKED（证明宿主位确被打回）→ 芯片重新授权后 SILENT。
// 边界（务必写进结论）：reload 同时清空 sessionTiers，所以「芯片上原地重选同一档」在 reload 后是一次【值变化】而非同值写；
//   同值写在回收态下的严格复现只有两条生产路径（换账号 authSave / 删除镜像会话触发 pruneSessionTiers），本轮都被禁 ⇒ 另记未执行。
import { connect, js } from './cdp.mjs'
import { mkLogger, stamp, nap, rows, tally, readChip, setTier, TIERS, probeSlot, makeMcp, UD, shotRegion } from './r19c5lib.mjs'
import { readFileSync } from 'node:fs'

const L = mkLogger('C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28/p160-c5-rearm-reload.out')
const SHOT = 'D:/code/github/soforge-space/docs/test-evidence/1097-accept-r28/shots'
const PID = Number(process.argv[2] || 12100)
// harness.json 只在内存里取 endpoint/token 供 MCP 探针使用，日志只落端点与长度（红线：不落内容）
const cfgRaw = JSON.parse(readFileSync(`${UD}/harness.json`, 'utf8'))
const cfg = { endpoint: cfgRaw.endpoint, token: cfgRaw.token }
L('CFG', JSON.stringify({ endpoint: cfg.endpoint, tokenLen: String(cfg.token || '').length }))
const mcp = makeMcp(cfg)

await connect()
L('START', JSON.stringify({ at: stamp(), pid: PID }))

// 0) 登录门（信封修正）+ 活动会话 + 芯片在位
const gate = await js(`
  const a = await window.spaceforgeDesktop.authLoad()
  return { ok: Boolean(a && a.data && a.data.session), rows: document.querySelectorAll('.ws-session-row').length, active: document.querySelectorAll('.ws-session-row.is-active').length }
`)
L('LOGIN_GATE', JSON.stringify(gate))
if (!gate.ok) { L('ABORT', '无会话，腿②不执行'); process.exit(3) }
let chip = await readChip()
if (!chip.present) {
  await js(`const r=document.querySelector('.ws-session-row .ws-session'); if(r){r.click(); await new Promise(x=>setTimeout(x,4200))} return 1`)
  chip = await readChip()
}
L('CHIP0', JSON.stringify(chip))
if (!chip.present) { L('ABORT', '芯片仍未渲染'); process.exit(3) }
L('SHOT_CHIP0', JSON.stringify(await shotRegion(`${SHOT}/r28-c5-chip-default.png`, ['[data-testid="auth-tier-chip"]'], 12)))

// 1) 控制步 A：默认档（未抬）时外部链应当 ASKED
const cA = await probeSlot(L, PID, mcp, 'CTRL_DEFAULT')
L('CTRL_DEFAULT', JSON.stringify({ ...cA, expect: 'ASKED' }))

// 2) 芯片抬到 full-access（走 AuthTierMenu 行 + 行内确认），再探外部链
L('SET_FA_1', JSON.stringify(await setTier(TIERS.fa)))
L('CHIP_FA1', JSON.stringify(await readChip()))
const p1 = await probeSlot(L, PID, mcp, 'P1_AFTER_PUSH')
L('P1_AFTER_PUSH', JSON.stringify({ ...p1, expect: 'SILENT + autoapprove>=1' }))
L('SHOT_CHIP_FA', JSON.stringify(await shotRegion(`${SHOT}/r28-c5-chip-fullaccess.png`, ['[data-testid="auth-tier-chip"]'], 12)))

// 3) 原地重选同一档（同值写，回收前）：非区分性读数，只记录不据此改判
L('REPICK_SAME_PRERECYCLE', JSON.stringify(await setTier(TIERS.fa)))
const p1b = await probeSlot(L, PID, mcp, 'P1B_SAME_REPICK')
L('P1B_SAME_REPICK', JSON.stringify({ ...p1b, note: '宿主位本就是 allow，此跳不区分同值是否被吞写' }))

// 4) 回收：刷新窗口（生产路径：挂载 effect 的 resetAuthTierMemory）
const auditBeforeReload = rows().length
await js(`location.reload(); return 1`)
L('RELOAD_AT', stamp())
let ready = null
for (let k = 0; k < 40; k++) {
  await nap(3000)
  ready = await js(`return { rs: document.readyState, rows: document.querySelectorAll('.ws-session-row').length, chip: Boolean(document.querySelector('[data-testid="auth-tier-chip"]')) }`).catch((e) => ({ err: String(e.message).slice(0, 60) }))
  if (ready && ready.rows > 0) break
}
L('READY_AFTER_RELOAD', JSON.stringify(ready))
const chipAfterReload = await readChip()
L('CHIP_AFTER_RELOAD', JSON.stringify(chipAfterReload))
L('AUDIT_STILL_THERE', JSON.stringify({ linesBefore: auditBeforeReload, linesNow: rows().length }))

// 5) 控制步 B：reload 后外部链必须重新 ASKED（证明宿主位被打回），否则后面的静默不算恢复
const cB = await probeSlot(L, PID, mcp, 'CTRL_AFTER_RELOAD')
L('CTRL_AFTER_RELOAD', JSON.stringify({ ...cB, expect: 'ASKED' }))

// 6) 重新授权（芯片上再选 full-access）⇒ 必须回到 SILENT
L('SET_FA_2', JSON.stringify(await setTier(TIERS.fa)))
L('CHIP_FA2', JSON.stringify(await readChip()))
const p2 = await probeSlot(L, PID, mcp, 'P2_AFTER_REREGRANT')
L('P2_AFTER_REREGRANT', JSON.stringify({ ...p2, expect: 'SILENT' }))

// 7) 判定
L('VERDICT', JSON.stringify({
  ctrlDefault: cA.verdict, p1: p1.verdict, p1Autoapprove: p1.autoapprove,
  sameRepickPreRecycle: p1b.verdict,
  chipAfterReload: chipAfterReload.tier, ctrlAfterReload: cB.verdict,
  p2: p2.verdict,
  fourHopComplete: cA.verdict === 'ASKED' && p1.verdict === 'SILENT' && cB.verdict === 'ASKED' && p2.verdict === 'SILENT',
  boundary: 'reload 同时清空 sessionTiers ⇒ 第 6 步是「值变化再授权」，不是 r19 REPICK_SAME 的同值重选；同值写在回收态下的复现本轮未做（authSave 与删会话两条路都被禁）',
}))
L('AUDIT_TALLY_END', JSON.stringify(tally(rows())))
L('DONE p160')
process.exit(0)
