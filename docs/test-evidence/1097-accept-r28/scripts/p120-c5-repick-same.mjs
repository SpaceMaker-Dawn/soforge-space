// p120-c5-repick-same.mjs — 第 27 轮 腿②：R-1 修复复验（芯片轴原地重选同一档）——对 r19 `REPICK_SAME ASKED` 的改判
// 三步：① 芯片推 full-access ⇒ 外部链静默（autoapprove≥1）
//       ② 用**生产可达手段**回收宿主位：`IPC.authSave` 换 user ⇒ `host/src/main/bindings/ipc/auth-ipc.ts:20` ⇒
//          `ctx.on('auth/account-changed')` ⇒ `harness-plugins.ts:228 setExternalConfirmPolicy(null)`；再换回真实 user（第二次同样回收）
//          ——不再用 r26 的直写桥面造态
//       ③ 不改档位，在**芯片**上原地重选同一档（`AuthTierMenu.tsx:89` 行 + `:127` 确认授予 ⇒ `AuthTierChip.tsx:58 writeSessionTier`）
//          ⇒ 必须重新静默（autoapprove 行再现）
// 全程不落任何凭据内容：user id 只在页面内做 SHA-256 后取前 12 位。
import { readFileSync } from 'node:fs'
import { connect, js } from './cdp.mjs'
import { DIR, UD, mkLogger, makeMcp, probeSlot, waitIdle, rows, tally, nap, readChip, setTier, TIERS } from './r19c5lib.mjs'

const L = mkLogger(`${DIR}/p120-c5-repick-same.out`)
const PID = Number(process.argv[2] || 0)
const cfg = JSON.parse(readFileSync(`${UD}/harness.json`, 'utf8'))
const mcp = makeMcp({ endpoint: cfg.endpoint, token: cfg.token })

const uidHash = () => js(`
  const r = await window.spaceforgeDesktop.authLoad()
  const d = r && r.data ? r.data : r
  const s = d && d.session
  if (!s || !s.user) return { hasSession: false, uidHash: null }
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s.user.id)))
  const hex = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
  return { hasSession: true, uidHash: hex.slice(0, 12), persisted: Boolean(d.persisted) }
`)
const swapOut = () => js(`
  const r = await window.spaceforgeDesktop.authLoad()
  const d = r && r.data ? r.data : r
  const s = d.session
  if (!s) return { ok:false, why:'no-session' }
  window.__r27bak = s
  const fake = JSON.parse(JSON.stringify(s))
  fake.user = Object.assign({}, fake.user, { id: 'sf-accept-r27-swap-user' })
  const out = await window.spaceforgeDesktop.authSave(fake, true)
  return { ok:true, saved: JSON.stringify(out).slice(0, 40), backupHeld: Boolean(window.__r27bak) }
`)
const swapBack = () => js(`
  if (!window.__r27bak) return { ok:false, why:'no-backup' }
  const out = await window.spaceforgeDesktop.authSave(window.__r27bak, true)
  delete window.__r27bak
  return { ok:true, saved: JSON.stringify(out).slice(0, 40) }
`)

await connect()
L('START', JSON.stringify({ pid: PID, endpointHost: cfg.endpoint.replace(/\/mcp$/, ''), tokenLen: (cfg.token || '').length }))
L('UID0', JSON.stringify(await uidHash()))
L('CHIP0', JSON.stringify(await readChip()))
await waitIdle(L, 'PRE', 180, PID)

// ① 芯片抬到完全访问并当场证明静默
L('SET_FA', JSON.stringify(await setTier(TIERS.fa)))
L('CHIP_FA', JSON.stringify(await readChip()))
const p1 = await probeSlot(L, PID, mcp, 'FA_VIA_CHIP')
L('P1', JSON.stringify({ ...p1, expect: 'SILENT 且 autoapprove>=1' }))

// ② 生产链回收宿主位
L('SWAP_OUT', JSON.stringify(await swapOut()))
L('UID_SWAPPED', JSON.stringify(await uidHash()))
L('SWAP_BACK', JSON.stringify(await swapBack()))
L('UID_RESTORED', JSON.stringify(await uidHash()))
L('CHIP_AFTER_SWAP', JSON.stringify(await readChip()))
const p2 = await probeSlot(L, PID, mcp, 'AFTER_ACCOUNT_RECLAIM')
L('P2', JSON.stringify({ ...p2, expect: 'autoapprove 必须为 0（宿主位已被 account-changed 链打回 ask）' }))

// ③ 不改档位，芯片上原地重选同一档
const repick = await setTier(TIERS.fa)
L('REPICK_SAME', JSON.stringify(repick))
L('CHIP_REPICK', JSON.stringify(await readChip()))
const p3 = await probeSlot(L, PID, mcp, 'REPICK_SAME_CHIP')
L('P3', JSON.stringify({ ...p3, expect: 'SILENT 再现 ⇒ R-1 修复在芯片轴真机成立' }))

L('VERDICT', JSON.stringify({
  faSilent: p1.verdict === 'SILENT' && p1.autoapprove > 0,
  reclaimLost: p2.autoapprove === 0,
  memoryStillFullAccess: (await readChip()).tier === 'full-access',
  repickSameRestores: p3.verdict === 'SILENT' && p3.autoapprove > 0,
  r19Refuted: p3.verdict === 'SILENT' && p3.autoapprove > 0,
  expect: 'P1 有行 / P2 无行且芯片仍 full-access / P3 有行',
}))

// 收尾：芯片降回「每次询问」，不留高危档；再跑一次探针确认外部链回到逐次确认
L('SET_ASK', JSON.stringify(await setTier(TIERS.ask)))
L('CHIP_ASK', JSON.stringify(await readChip()))
const p4 = await probeSlot(L, PID, mcp, 'AFTER_SET_ASK')
L('P4', JSON.stringify({ ...p4, expect: 'autoapprove=0（高危档已撤）' }))
L('AUDIT_TOTAL', JSON.stringify({ n: rows().length, tally: tally(rows()) }))
await nap(1000)
L('DONE p120')
process.exit(0)
