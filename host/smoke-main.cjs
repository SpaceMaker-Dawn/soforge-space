/**
 * 冒烟入口（仅开发/验收使用，不进入打包产物）。
 *
 * 用法：由 scripts/smoke-desktop.mjs 拉起，不作为 product 入口。
 * 作用：在应用外部注入日志落盘、生命周期事件记录与定时退出，
 * 主进程本身不包含任何冒烟开关。
 */
const { app } = require('electron')
const { appendFileSync } = require('node:fs')

const logPath = process.env.SOFORGE_SMOKE_LOG
const startedAt = Date.now()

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

for (const level of ['info', 'warn', 'error']) {
  const original = console[level].bind(console)
  console[level] = (...args) => {
    const text = args
      .map((value) => (typeof value === 'string' ? value : JSON.stringify(value)))
      .join(' ')
    log(`[console.${level}] ${text}`)
    original(...args)
  }
}

log(`[smoke] appPath=${app.getAppPath()} packaged=${app.isPackaged}`)
app.on('before-quit', () => log('[smoke] event before-quit'))
app.on('will-quit', () => log('[smoke] event will-quit'))
app.on('quit', () => log('[smoke] event quit'))
app.on('browser-window-created', (_event, window) => {
  window.webContents.on('did-finish-load', () => {
    log('[smoke] window did-finish-load')
    window.webContents
      .executeJavaScript('Boolean(window.spaceforgeDesktop)')
      .then((present) => log(`[smoke] bridge ${present ? 'present' : 'missing'}`))
      .catch(() => log('[smoke] bridge missing'))
    window.webContents
      .executeJavaScript('window.spaceforgeDesktop.llmTest()')
      .then((result) => log(`[smoke] llmTest ${JSON.stringify(result)}`))
      .catch((error) => log(`[smoke] llmTest failed ${String(error)}`))
  })
  window.webContents.on('did-fail-load', (_e, code, description, url) => {
    log(`[smoke] window did-fail-load code=${code} ${description} ${url}`)
  })
  window.webContents.on('render-process-gone', (_e, details) => {
    log(`[smoke] render-process-gone reason=${details.reason} exitCode=${details.exitCode}`)
  })
})

const entry = process.env.SOFORGE_APP_ENTRY
if (!entry) {
  log('[smoke] missing SOFORGE_APP_ENTRY')
  app.exit(2)
} else {
  log(`[smoke] require ${entry}`)
  require(entry)

  const quitMs = Number(process.env.SOFORGE_SMOKE_QUIT_MS ?? '6000')
  if (Number.isFinite(quitMs) && quitMs > 0) {
    setTimeout(() => {
      log(`[smoke] request app.quit() after ${quitMs}ms`)
      app.quit()
    }, quitMs)
  }
}
