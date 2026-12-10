/**
 * 冒烟入口（仅开发/验收使用，不进入打包产物）。
 *
 * 用法：由 scripts/smoke-desktop.mjs 拉起，不作为 product 入口。
 * 作用：在应用外部注入日志落盘、生命周期事件记录与退出时机控制，
 * 主进程本身不包含任何冒烟开关。
 *
 * 退出时机（第五批应修#6）：**等探针结果，不等固定秒数**。
 * 旧实现只在 `did-finish-load` 里对桥接求值一次，同时按 `SOFORGE_SMOKE_QUIT_MS` 定时 `app.quit()`：
 * 真机链是 `did-finish-load+6014 → request quit+6028 → bridge missing+6035`——求值结果回到主进程时
 * 退出已经开始，preload 桥接于是恒被判成「未注入」，默认 `npm run smoke:desktop` 永远收不了。
 * 现在：桥接按轮询等到就绪（上限 `SOFORGE_SMOKE_BRIDGE_MS`）→ 跑 `llmTest()`（上限同样有界）→
 * 观察到 `[harness] kernel running` 且探针跑完、再宽限 `SETTLE_MS` 让插件装配日志落全 → 才请求退出。
 * `SOFORGE_SMOKE_QUIT_MS` 退化为**绝对上限**（防挂死），不再是退出触发条件；一条断言都没有放宽。
 */
const { app } = require('electron')
const { appendFileSync } = require('node:fs')

const logPath = process.env.SOFORGE_SMOKE_LOG
const startedAt = Date.now()
/** 桥接就绪轮询上限（应修#6）：到点仍未就绪即如实记 `bridge missing`，由 harness 侧判红。 */
const bridgeDeadlineMs = Number(process.env.SOFORGE_SMOKE_BRIDGE_MS ?? '12000')
/** 探针跑完后的宽限：让 `[harness] kernel running` 同批的装配日志有机会写全。 */
const settleMs = Number(process.env.SOFORGE_SMOKE_SETTLE_MS ?? '800')

function log(line) {
  const text = `${new Date().toISOString()} +${Date.now() - startedAt}ms ${line}\n`
  if (logPath) {
    try {
      appendFileSync(logPath, text)
    } catch {
      // 冒烟日志写入失败不应影响应用
    }
  }
  process.stdout.write(text)
}

let kernelRunning = false
let probesDone = false
let quitRequested = false

for (const level of ['info', 'warn', 'error']) {
  const original = console[level].bind(console)
  console[level] = (...args) => {
    const text = args
      .map((value) => (typeof value === 'string' ? value : JSON.stringify(value)))
      .join(' ')
    log(`[console.${level}] ${text}`)
    // 应修#6：内核就绪是退出判据的一半（另一半是探针跑完），在这里置位就不再靠定时猜。
    if (!kernelRunning && text.includes('[harness] kernel running')) {
      kernelRunning = true
      log('[smoke] kernel running observed')
      maybeFinish()
    }
    original(...args)
  }
}

function requestQuit(reason) {
  if (quitRequested) return
  quitRequested = true
  log(`[smoke] request app.quit() ${reason}`)
  app.quit()
}

/** 探针与内核都到位才退出：任一未到位时由绝对上限兜住，绝不把「没测完」当成「测过了」。 */
function maybeFinish() {
  if (quitRequested || !kernelRunning || !probesDone) return
  setTimeout(() => requestQuit(`after probes settled (+${settleMs}ms grace)`), settleMs)
}

log(`[smoke] appPath=${app.getAppPath()} packaged=${app.isPackaged}`)
app.on('before-quit', () => log('[smoke] event before-quit'))
app.on('will-quit', () => log('[smoke] event will-quit'))
app.on('quit', () => log('[smoke] event quit'))
app.on('browser-window-created', (_event, window) => {
  window.webContents.on('did-finish-load', () => {
    log('[smoke] window did-finish-load')
    void runProbes(window)
  })
  window.webContents.on('did-fail-load', (_e, code, description, url) => {
    log(`[smoke] window did-fail-load code=${code} ${description} ${url}`)
  })
  window.webContents.on('render-process-gone', (_e, details) => {
    log(`[smoke] render-process-gone reason=${details.reason} exitCode=${details.exitCode}`)
  })
})

/** 求值一条渲染侧表达式，带超时；超时/抛错都回 `undefined`，由调用方按实况记账。 */
function evaluate(window, script, timeoutMs) {
  return Promise.race([
    window.webContents.executeJavaScript(script).catch((error) => {
      log(`[smoke] evaluate failed ${String(error)}`)
      return undefined
    }),
    new Promise((resolve) => setTimeout(() => resolve(undefined), timeoutMs)),
  ])
}

async function runProbes(window) {
  // 轮询等桥接：一次求值把「还没注入」和「注入慢」混成一枚 missing（应修#6 的根因）。
  let present = false
  for (;;) {
    present = (await evaluate(window, 'Boolean(window.spaceforgeDesktop)', bridgeDeadlineMs)) === true
    if (present || Date.now() - startedAt >= bridgeDeadlineMs) break
    log('[smoke] bridge not ready, retrying')
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
  log(`[smoke] bridge ${present ? 'present' : 'missing'}`)
  if (present) {
    const result = await evaluate(window, 'window.spaceforgeDesktop.llmTest()', bridgeDeadlineMs)
    log(`[smoke] llmTest ${result === undefined ? 'timeout' : JSON.stringify(result)}`)
  } else {
    log('[smoke] llmTest skipped (bridge missing)')
  }
  probesDone = true
  maybeFinish()
}

const entry = process.env.SOFORGE_APP_ENTRY
if (!entry) {
  log('[smoke] missing SOFORGE_APP_ENTRY')
  app.exit(2)
} else {
  log(`[smoke] require ${entry}`)
  require(entry)

  // 绝对上限（防挂死）：正常路径由上面的探针信号退出，这里只兜「信号永远等不到」的情况。
  const quitMs = Number(process.env.SOFORGE_SMOKE_QUIT_MS ?? '25000')
  if (Number.isFinite(quitMs) && quitMs > 0) {
    setTimeout(() => {
      log(`[smoke] request app.quit() after ${quitMs}ms (hard bound, probesDone=${probesDone} kernel=${kernelRunning})`)
      app.quit()
    }, quitMs)
  }
}
