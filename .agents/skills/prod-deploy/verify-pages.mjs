#!/usr/bin/env node
/**
 * 用系统 Chrome 的 CDP 实跑生产站点，验证渲染与接口；不依赖 playwright。
 *   node verify-pages.mjs                     # 默认站点 https://spaceforge.krado.cn
 *   node verify-pages.mjs https://x.example   # 指定站点
 * 判据：标题非空、正文长度达标、无 console 错误、无失败请求、/api/v1 无 5xx。
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'

const SITE = (process.argv[2] || 'https://spaceforge.krado.cn').replace(/\/+$/, '')
const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PORT = Number(process.env.CDP_PORT || 9333)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const cases = [
  { name: 'web-home', url: `${SITE}/`, expectPath: '/' },
  { name: 'web-deeplink', url: `${SITE}/works/abc`, expectPath: '/works/abc' },
  { name: 'admin', url: `${SITE}/admin/`, expectPath: '/admin/' },
  { name: 'admin-deeplink', url: `${SITE}/admin/review`, expectPath: '/admin/review' },
]

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=/tmp/cdp-verify-${Date.now()}`, 'about:blank',
], { stdio: 'ignore' })

async function target() {
  for (let i = 0; i < 40; i++) {
    try {
      const j = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()
      const page = j.find((t) => t.type === 'page')
      if (page) return page
    } catch {}
    await sleep(250)
  }
  throw new Error('Chrome DevTools 未就绪')
}

function connect(url) {
  const ws = new WebSocket(url)
  let id = 0
  const pending = new Map()
  const events = []
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
    else if (msg.method) events.push(msg)
  })
  const ready = new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej) })
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })) })
  return { ready, send, events, close: () => ws.close() }
}

let failed = 0
const report = []
try {
  const t = await target()
  const c = connect(t.webSocketDebuggerUrl)
  await c.ready
  for (const m of ['Page.enable', 'Runtime.enable', 'Network.enable']) await c.send(m)

  for (const item of cases) {
    c.events.length = 0
    await c.send('Page.navigate', { url: item.url })
    await sleep(6000)
    const evalValue = async (expression) => (await c.send('Runtime.evaluate', { expression, returnByValue: true })).result?.result?.value
    const title = await evalValue('document.title')
    const textLen = await evalValue('document.body.innerText.trim().length')
    const consoleErrors = c.events
      .filter((e) => e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')
      .map((e) => (e.params.args || []).map((a) => a.value || a.description || '').join(' ').slice(0, 160))
    const failures = c.events.filter((e) => e.method === 'Network.loadingFailed').map((e) => e.params.errorText)
    const api = c.events
      .filter((e) => e.method === 'Network.responseReceived' && (e.params.response.url || '').includes('/api/v1/'))
      .map((e) => e.params.response.status)
    const shot = await c.send('Page.captureScreenshot', { format: 'png' })
    fs.writeFileSync(`/tmp/cdp-${item.name}.png`, Buffer.from(shot.result.data, 'base64'))

    const bad = []
    if (!title) bad.push('标题为空')
    if (!(textLen > 50)) bad.push(`正文过短(${textLen})`)
    if (consoleErrors.length) bad.push(`console 错误: ${consoleErrors[0]}`)
    if (failures.length) bad.push(`请求失败: ${failures[0]}`)
    if (api.some((s) => s >= 500)) bad.push('接口 5xx')
    if (bad.length) failed++
    report.push({ ...item, title, textLen, api, bad })
  }
  c.close()
} finally {
  chrome.kill('SIGKILL')
}

// 管理端 chunk 完整性：Pages 的 /admin/* 回退若吞掉 /admin/assets/*，
// 懒加载 chunk 会回 HTML（登录接口 200 但界面不跳转），浏览器侧因缓存可能看不出来，故直接查 MIME。
const assetChecks = []
try {
  const adminIndex = await (await fetch(`${SITE}/admin/`)).text()
  const entryPath = adminIndex.match(/src="([^"]*\/admin\/assets\/js\/[^"]+\.js)"/)?.[1]
  if (!entryPath) {
    assetChecks.push('未能从 /admin/ 解析出入口 JS')
    failed++
  } else {
    const entryUrl = entryPath.startsWith('http') ? entryPath : `${SITE}${entryPath}`
    const entry = await (await fetch(entryUrl)).text()
    const names = [...new Set([...entry.matchAll(/assets\/js\/([A-Za-z0-9_-]+\.js)/g)].map((m) => m[1]))].slice(0, 6)
    if (names.length === 0) {
      assetChecks.push('未从入口 JS 解析到懒加载 chunk（产物结构可能变化）')
      failed++
    }
    for (const name of names) {
      const res = await fetch(`${SITE}/admin/assets/js/${name}`)
      const ct = res.headers.get('content-type') || ''
      const ok = ct.includes('javascript')
      if (!ok) failed++
      assetChecks.push(`${ok ? '✓' : '✗'} ${name} ${ct}`)
    }
  }
} catch (e) {
  assetChecks.push(`检查失败：${String(e).slice(0, 100)}`)
  failed++
}

for (const r of report) {
  console.log(`${r.bad.length ? '✗' : '✓'} ${r.name.padEnd(14)} ${r.title || '(无标题)'}  api=${r.api.join(',') || '-'}  截图=/tmp/cdp-${r.name}.png`)
  for (const b of r.bad) console.log(`    - ${b}`)
}
console.log('管理端 chunk：')
for (const line of assetChecks) console.log(`  ${line}`)
process.exitCode = failed ? 1 : 0
