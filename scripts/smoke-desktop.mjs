#!/usr/bin/env node
/**
 * 桌面 Harness 冒烟启动器（1068 AC-05 / AC-06）。
 *
 * 在仓库外注入：
 * - 临时 APPDATA/LOCALAPPDATA，避免触碰真实用户数据；
 * - 清空 ELECTRON_RUN_AS_NODE，否则 electron 会按 Node 运行主进程；
 * - 由 apps/desktop/smoke-main.cjs 记录日志并定时 app.quit()。
 *
 * 用法：
 *   node scripts/smoke-desktop.mjs --mode legacy
 *   node scripts/smoke-desktop.mjs --mode cordis
 *   node scripts/smoke-desktop.mjs --mode cordis --quit-ms 8000 --timeout-ms 40000
 */
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const APP_DIR = join(ROOT, 'apps/desktop')
const ENTRY = join(APP_DIR, 'out/main/index.js')
const SMOKE_MAIN = join(APP_DIR, 'smoke-main.cjs')

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : fallback
}

const mode = arg('mode', 'legacy')
if (mode !== 'legacy' && mode !== 'cordis') {
  console.error(`未知模式：${mode}（只支持 legacy / cordis）`)
  process.exit(2)
}
const quitMs = Number(arg('quit-ms', '6000'))
const timeoutMs = Number(arg('timeout-ms', '40000'))

if (!existsSync(ENTRY)) {
  console.error(`未找到构建产物：${ENTRY}\n先运行 npm run build -w @spaceforge/desktop`)
  process.exit(2)
}

const electron = createRequire(import.meta.url)('electron')
const dir = mkdtempSync(join(tmpdir(), `sf-smoke-${mode}-`))
const appData = join(dir, 'appdata')
const localAppData = join(dir, 'localappdata')
mkdirSync(appData, { recursive: true })
mkdirSync(localAppData, { recursive: true })

const logPath = join(dir, 'smoke.log')
const stdoutPath = join(dir, 'stdout.log')
const stderrPath = join(dir, 'stderr.log')
const env = {
  ...process.env,
  APPDATA: appData,
  LOCALAPPDATA: localAppData,
  SOFORGE_HARNESS_RUNTIME: mode,
  SOFORGE_SMOKE_QUIT_MS: String(quitMs),
  SOFORGE_SMOKE_LOG: logPath,
  SOFORGE_APP_ENTRY: ENTRY,
}
delete env.ELECTRON_RUN_AS_NODE

const child = spawn(electron, [SMOKE_MAIN], { cwd: APP_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] })
const out = []
const err = []
child.stdout.on('data', (chunk) => out.push(chunk))
child.stderr.on('data', (chunk) => err.push(chunk))

let timedOut = false
const timer = setTimeout(() => {
  timedOut = true
  spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
}, timeoutMs)

const exitCode = await new Promise((resolveExit) => {
  child.on('error', (error) => {
    console.error(`启动失败：${error.message}`)
    resolveExit(2)
  })
  child.on('close', (code) => resolveExit(code ?? 1))
})
clearTimeout(timer)

writeFileSync(stdoutPath, Buffer.concat(out))
writeFileSync(stderrPath, Buffer.concat(err))
const log = existsSync(logPath) ? readFileSync(logPath, 'utf8') : ''

console.log(log.split('\n').filter(Boolean).slice(-25).join('\n'))

const failures = []
if (timedOut) failures.push(`超时 ${timeoutMs}ms 未退出`)
if (exitCode !== 0) failures.push(`退出码 ${exitCode}`)
if (!log.includes(`[harness] runtime mode=${mode}`)) failures.push('缺少 runtime mode 日志')
if (!log.includes('[harness] quit: done')) failures.push('退出清理未完成')
if (!log.includes('[smoke] event quit')) failures.push('未收到 app quit 事件')
if (!log.includes('[smoke] window did-finish-load')) failures.push('窗口未完成加载')
if (log.includes('[smoke] window did-fail-load')) failures.push('窗口加载失败')
if (log.includes('[smoke] render-process-gone')) failures.push('渲染进程退出')
if (log.includes('[console.error]')) failures.push('主进程出现 console.error')
if (mode === 'cordis') {
  if (!log.includes('cordis kernel running')) failures.push('内核未进入 running')
  if (!log.includes('"active":4')) failures.push('内核活跃插件数不是 4')
  for (const service of ['store', 'auth', 'audit', 'confirm']) {
    if (!log.includes(`"${service}":true`)) failures.push(`服务 ${service} 不可用`)
  }
} else if (log.includes('cordis kernel running')) {
  failures.push('legacy 模式不应启动 cordis 内核')
}

if (failures.length > 0) {
  console.error(`\nFAIL ${mode}：${failures.join('；')}`)
  console.error(`日志目录：${dir}`)
  process.exit(1)
}

console.log(`\nPASS ${mode}：启动、退出顺序与关键日志均符合预期。`)
rmSync(dir, { recursive: true, force: true })
