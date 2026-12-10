// r19c5lib.mjs — 判据 5 复跑共用件（修 p742 的双解析取证缺陷：rows() 已返回对象，probeSlot 又 JSON.parse 一次）
import { readFileSync, existsSync, appendFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { js, send } from './cdp.mjs'
import { readChip, setTier, TIERS } from './leg16lib.mjs'

export const DIR = 'C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r28'
export const UD27 = 'C:/Users/jsong/AppData/Local/Temp/sf-accept-1097-r27/userdata'
export const UD = UD27 // 第 28 轮：实例沿用 r27 的 userdata（内有本次真实登录），不得改指
export const AUD = `${UD}/harness-audit.jsonl`
export const KEYS8 = ['time', 'client', 'tool', 'skillId', 'confirmation', 'runId', 'status', 'errorCode']
export const stamp = () => new Date().toISOString().slice(11, 23)
export const nap = (ms) => new Promise((r) => setTimeout(r, ms))
export const mkLogger = (out) => (...a) => { const s = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); console.log(s); appendFileSync(out, s + '\n') }
/** 已解析的审计行（唯一正确解法：一次 parse） */
export const rows = () => (existsSync(AUD) ? readFileSync(AUD, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return { ...JSON.parse(l) } } catch { return { bad: true, raw: l.slice(0, 40) } } }) : [])
export const tally = (rs) => rs.reduce((m, r) => { const k = `${r.client}/${r.tool}/conf=${r.confirmation ?? 'null'}/st=${r.status ?? 'null'}`; m[k] = (m[k] || 0) + 1; return m }, {})

export function winList(PID) {
  const raw = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${DIR}/win19.ps1`, '-Action', 'list'], { encoding: 'utf8', cwd: DIR })
  const all = raw.split(/\r?\n/).map((s) => s.trim()).filter((s) => s.includes('|')).map((s) => { const p = s.split('|'); return { hwnd: Number(p[0]), pid: Number(p[1]), proc: p[2], cls: p[3], title: p[4], rect: p[5], en: p[6] } })
  return { all, mine: all.filter((r) => r.pid === PID), dialogs: all.filter((r) => r.cls === '#32770' && r.pid === PID), main: all.find((r) => r.cls === 'Chrome_WidgetWin_1' && r.pid === PID) ?? null }
}
export const closeWin = (hwnd) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', `${DIR}/win19.ps1`, '-Action', 'close', '-TargetHwnd', String(hwnd)], { encoding: 'utf8' }).trim()

const shape = () => js(`
  const c = document.querySelector('[data-testid="auth-tier-chip"]')
  return { dialogs: document.querySelectorAll('[data-testid="tool-approval-dialog"]').length,
    stop: Boolean(document.querySelector('.send-btn.is-stop, [class*=is-stop]')),
    chip: c ? c.getAttribute('data-tier') : null, rows: document.querySelectorAll('.ws-session-row').length }
`)
export async function waitIdle(L, tag, maxSec = 220, PID = 0) {
  const audSize = () => (existsSync(AUD) ? statSync(AUD).size : 0) // 第 27 轮：审计文件是首条被记账事件才创建的，空实例里必须先容忍缺失，否则 statSync 直接 ENOENT
  const t0 = Date.now(); let quietSince = Date.now(); let lastSize = audSize()
  while (Date.now() - t0 < maxSec * 1000) {
    if (audSize() !== lastSize) { lastSize = audSize(); quietSince = Date.now() }
    const s = await shape(); const d = winList(PID).dialogs
    if (s.dialogs === 0 && !s.stop && d.length === 0 && Date.now() - quietSince > 10000) { L(`IDLE_${tag}`, JSON.stringify({ sec: Math.round((Date.now() - t0) / 1000), shape: s })); return true }
    await nap(3000)
  }
  L(`IDLE_${tag}_TIMEOUT`, JSON.stringify(await shape())); return false
}

export function makeMcp(cfg) {
  let session = null
  const rpc = async (method, params, { notification = false } = {}) => {
    const body = { jsonrpc: '2.0', ...(notification ? {} : { id: randomUUID().slice(0, 8) }), method, ...(params ? { params } : {}) }
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${cfg.token}`, ...(session ? { 'mcp-session-id': session } : {}), 'mcp-protocol-version': '2025-06-18' },
      body: JSON.stringify(body),
    })
    const sid = res.headers.get('mcp-session-id'); if (sid) session = sid
    const ctype = res.headers.get('content-type') || ''
    const raw = await res.text()
    let payload = null
    if (ctype.includes('text/event-stream')) { const lines = raw.split(/\r?\n/).filter((l) => l.startsWith('data:')); payload = lines.length ? JSON.parse(lines[lines.length - 1].slice(5).trim()) : null }
    else if (raw.trim()) { try { payload = JSON.parse(raw) } catch { payload = { unparsed: raw.slice(0, 160) } } }
    return { status: res.status, payload }
  }
  const reset = () => { session = null }
  return { rpc, reset, getSession: () => session }
}

export function digRunId(p) {
  const seen = new Set()
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return null
    seen.add(o)
    if (typeof o.runId === 'string' && o.runId) return o.runId
    for (const v of Object.values(o)) { const hit = walk(typeof v === 'string' ? (() => { try { return JSON.parse(v) } catch { return null } })() : v); if (hit) return hit }
    return null
  }
  return walk(p)
}

/** 宿主位行为探针（修正版）：ASKED = 原生 #32770 出现；SILENT = 窗口内出现 skills.autoapprove 行 */
export async function probeSlot(L, PID, mcp, tag) {
  const before = rows().length
  const t0 = Date.now()
  mcp.reset()
  await mcp.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'sf-accept-1097-r28', version: '1.0.0' } })
  await mcp.rpc('notifications/initialized', null, { notification: true })
  let settled = null, runId = null
  const p = mcp.rpc('tools/call', { name: 'skills.invoke', arguments: { skillId: 't2i', prompt: `r19 判据5 宿主位探针 ${tag}`, count: 1 } })
    .then((r) => { runId = digRunId(r.payload); settled = { at: stamp(), sec: Math.round((Date.now() - t0) / 1000), status: r.status, runId: runId ? runId.slice(0, 10) : null, err: (JSON.stringify(r.payload).match(/"code":"[^"]+"/) || [null])[0], payload: JSON.stringify(r.payload).slice(0, 170) } })
    .catch((e) => { settled = { at: stamp(), error: String(e.message).slice(0, 120) } })
  let dialog = null
  for (let k = 0; k < 14; k++) {
    await nap(2000)
    const d = winList(PID).dialogs
    if (d.length) { dialog = { at: stamp(), sec: Math.round((Date.now() - t0) / 1000), hwnd: d[0].hwnd, title: d[0].title.slice(0, 30), rect: d[0].rect, en: d[0].en, mainEn: winList(PID).main?.en ?? null }; break }
    if (rows().slice(before).some((r) => r.tool === 'skills.autoapprove')) break
    if (settled) break
  }
  if (dialog) { L(`PROBE_${tag}_NATIVE`, JSON.stringify(dialog)); L(`PROBE_${tag}_CLOSE`, `${closeWin(dialog.hwnd)} ${stamp()}`) }
  await Promise.race([p, nap(30000)])
  const delta = rows().slice(before).filter((r) => !r.bad)
  const ap = delta.filter((r) => r.tool === 'skills.autoapprove')
  const verdict = dialog ? 'ASKED' : ap.length ? 'SILENT' : settled ? 'NEITHER' : 'TIMEOUT'
  L(`PROBE_${tag}`, JSON.stringify({ verdict, at: stamp(), sec: Math.round((Date.now() - t0) / 1000), autoapprove: ap.map((r) => ({ t: r.time?.slice(11, 23), c: r.client, skill: r.skillId, conf: r.confirmation ?? null, keys: Object.keys(r).sort(), unknown: Object.keys(r).filter((k) => !KEYS8.includes(k)) })), delta: delta.length, tally: tally(delta), settled }))
  if (runId) {
    try { const c = await mcp.rpc('tools/call', { name: 'runs.cancel', arguments: { runId } }); L(`PROBE_${tag}_CANCEL`, JSON.stringify({ rid: runId.slice(0, 10), out: JSON.stringify(c.payload).slice(0, 130) })) } catch (e) { L(`PROBE_${tag}_CANCEL_ERR`, String(e.message).slice(0, 90)) }
  }
  await nap(4000)
  return { verdict, autoapprove: ap.length, dialog: Boolean(dialog), settled }
}

/** 抬到 allow 并当场证明（判据 5 前置态） */
export async function armFA(L, PID, mcp, tag) {
  await waitIdle(L, `ARM_${tag}`, 220, PID)
  L(`ARM_${tag}_SET`, JSON.stringify(await setTier(TIERS.fa)))
  L(`ARM_${tag}_CHIP`, JSON.stringify(await readChip()))
  const r = await probeSlot(L, PID, mcp, `ARM_${tag}`)
  L(`ARM_${tag}_RESULT`, JSON.stringify({ ...r, expect: 'SILENT' }))
  return r
}

export async function openFirstSession() {
  return js(`
    const btn = document.querySelector('.ws-session-row.is-active .ws-session') || document.querySelector('.ws-session-row .ws-session')
    if (!btn) return { ok: false, why: 'no-session-btn' }
    btn.click(); await new Promise(r => setTimeout(r, 4500))
    const c = document.querySelector('[data-testid="auth-tier-chip"]')
    return { ok: true, chip: c ? c.getAttribute('data-tier') : null, active: document.querySelectorAll('.ws-session-row.is-active').length }
  `)
}
export { readChip, setTier, TIERS, js, send }

// 区域截图：只裁「档位芯片 / 档位弹层」，避免把会话正文与其它会话标题带进证据（红线条款）
export async function shotRegion(path, selectors, pad = 10) {
  const box = await js(`
    const els = ${JSON.stringify(selectors)}.map((s) => document.querySelector(s)).filter(Boolean)
    if (!els.length) return null
    const rs = els.map((e) => e.getBoundingClientRect())
    const x = Math.min(...rs.map((r) => r.left)) - ${pad}, y = Math.min(...rs.map((r) => r.top)) - ${pad}
    const x2 = Math.max(...rs.map((r) => r.right)) + ${pad}, y2 = Math.max(...rs.map((r) => r.bottom)) + ${pad}
    return { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)), width: Math.max(1, Math.round(x2 - x)), height: Math.max(1, Math.round(y2 - y)) }
  `)
  if (!box) return { ok: false, why: 'no-region', selectors }
  const r = await send('Page.captureScreenshot', { format: 'png', clip: { ...box, scale: 1 } })
  writeFileSync(path, Buffer.from(r.data, 'base64'))
  return { ok: true, path, box }
}
