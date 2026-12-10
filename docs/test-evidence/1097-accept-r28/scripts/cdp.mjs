// CDP 助手：连到 Electron 渲染层 target，提供实点/输入/截图/求值。
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

const PORT = Number(process.env.SF_PORT || 9333)
let ws, seq = 0
const pending = new Map()
const events = []

export async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`)
      const list = await res.json()
      const page = list.find((t) => t.type === 'page' && /index\.html|localhost|file:\/\//.test(t.url))
      if (page?.webSocketDebuggerUrl) {
        ws = new WebSocket(page.webSocketDebuggerUrl)
        await new Promise((r, j) => {
          ws.onopen = r
          ws.onerror = j
        })
        ws.onmessage = (m) => {
          const msg = JSON.parse(String(m.data))
          if (msg.id && pending.has(msg.id)) {
            const { resolve: r, reject: j } = pending.get(msg.id)
            pending.delete(msg.id)
            msg.error ? j(new Error(JSON.stringify(msg.error))) : r(msg.result)
          } else if (msg.method) events.push(msg)
        }
        await send('Runtime.enable')
        await send('Page.enable')
        return { url: page.url, title: page.title }
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('no page target')
}

export function send(method, params = {}) {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id)
        reject(new Error(`timeout ${method}`))
      }
    }, 30000)
  })
}

export async function js(expression) {
  const out = await send('Runtime.evaluate', {
    expression: `(async () => { ${expression} })()`,
    awaitPromise: true,
    returnByValue: true,
  })
  if (out.exceptionDetails) throw new Error('JS: ' + JSON.stringify(out.exceptionDetails.exception?.description || out.exceptionDetails.text).slice(0, 800))
  return out.result.value
}

/** 直接求值一个表达式（字符串字面量/JSON 安全值） */
export async function value(expr) {
  return js(`return (${expr})`)
}

export async function box(selector) {
  return value(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if(!e) return null; const r = e.getBoundingClientRect(); return {x:r.x+r.width/2, y:r.y+r.height/2, w:r.width, h:r.height, text:(e.innerText||e.value||'').slice(0,300)} })()`)
}

export async function click(selectorOrPoint, label = '') {
  let p = typeof selectorOrPoint === 'string' ? await box(selectorOrPoint) : selectorOrPoint
  if (!p) throw new Error(`no element for ${selectorOrPoint} (${label})`)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y })
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 })
  return p
}

export async function type(sel, text) {
  await click(sel, 'focus ' + sel)
  await send('Input.insertText', { text })
}

export async function pressEnter() {
  for (const type of ['rawKeyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', {
      type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r',
    })
  }
}

export async function shot(path) {
  mkdirSync(dirname(path), { recursive: true })
  const r = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(path, Buffer.from(r.data, 'base64'))
  return path
}

export async function setViewport(w, h) {
  // Electron 45 的 CDP 管道未暴露 Browser 域（实测 Browser.getWindowForTarget = wasn't found），
  // 故用 Emulation.setDeviceMetricsOverride 强制布局视口——媒体查询（workspace.css 的 1180/980/760 断点）按此生效。
  const dpr = (await value('window.devicePixelRatio')) || 1
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: false })
  await new Promise((r) => setTimeout(r, 600))
  return value('({innerWidth: window.innerWidth, innerHeight: window.innerHeight, dpr: window.devicePixelRatio, realOuter: [window.outerWidth, window.outerHeight]})')
}

export async function clearViewport() {
  return send('Emulation.clearDeviceMetricsOverride')
}

export function dumpConsole() {
  return events.filter((e) => e.method === 'Runtime.consoleAPICalled' || e.method === 'Runtime.exceptionThrown').slice(-40)
}
