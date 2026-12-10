#!/usr/bin/env node
/**
 * 桌面 Harness 冒烟启动器（1068 AC-05 / AC-06）。
 *
 * 在仓库外注入：
 * - 临时 APPDATA/LOCALAPPDATA，避免触碰真实用户数据；
 * - **必须同时**给 Electron 传 `--user-data-dir=<临时目录>/userdata`（绝对路径）：Windows 上
 *   `app.getPath('userData')` 不随 APPDATA/LOCALAPPDATA 变化，只设这两个环境变量时冒烟仍会读写
 *   真实用户数据目录；真实目录里的旧结构存档会触发 I-09 `confirmWorkspaceRebuild` 的同步模态框，
 *   在建窗与内核启动前永久阻塞主进程。隔离出全新的 userData 后首启即全新库，不会撞上重建闸门。
 * - 清空 ELECTRON_RUN_AS_NODE，否则 electron 会按 Node 运行主进程；
 * - 由 host/smoke-main.cjs 记录日志并按**探针结果**退出（第五批应修#6：不再靠固定秒数抢跑）。
 *
 * 退出时机口径（应修#6）：`--quit-ms` 是**绝对上限**（防挂死），不是退出触发条件；
 * 正常路径由「桥接就绪 + 内核 running」两条信号决定，日志里能看到是哪一条促成的退出。
 * `--bridge-ms` 是单条探针的等待上限，到点仍未就绪即照常判红——放宽超时从来不是修这条红项的办法。
 *
 * 用法：
 *   node scripts/smoke-desktop.mjs
 *   node scripts/smoke-desktop.mjs --bridge-ms 20000 --settle-ms 1500 --timeout-ms 60000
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
const SMOKE_MAIN = join(ROOT, 'host/smoke-main.cjs')

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : fallback
}

// 应修#6：quit-ms 现在是**绝对上限**（防挂死），正常退出由 host/smoke-main.cjs 的探针信号促成；
// 上限必须大于 bridge-ms + settle-ms，否则探针还没跑完就被兜住，等于回到旧实现的抢跑。
const quitMs = Number(arg('quit-ms', '25000'))
const bridgeMs = Number(arg('bridge-ms', '12000'))
const settleMs = Number(arg('settle-ms', '800'))
const timeoutMs = Number(arg('timeout-ms', '40000'))

if (!existsSync(ENTRY)) {
  console.error(`未找到构建产物：${ENTRY}\n先运行 npm run build -w @soforge/desktop`)
  process.exit(2)
}

const electron = createRequire(import.meta.url)('electron')
const dir = mkdtempSync(join(tmpdir(), 'sf-smoke-'))
const appData = join(dir, 'appdata')
const localAppData = join(dir, 'localappdata')
mkdirSync(appData, { recursive: true })
mkdirSync(localAppData, { recursive: true })
// Windows 上 Electron 的 userData 只认显式开关；用 path.resolve 保证传给 Chromium 的是绝对路径。
const userData = resolve(dir, 'userdata')
mkdirSync(userData, { recursive: true })

const logPath = join(dir, 'smoke.log')
const stdoutPath = join(dir, 'stdout.log')
const stderrPath = join(dir, 'stderr.log')
const env = {
  ...process.env,
  APPDATA: appData,
  LOCALAPPDATA: localAppData,
  SOFORGE_SMOKE_QUIT_MS: String(quitMs),
  SOFORGE_SMOKE_BRIDGE_MS: String(bridgeMs),
  SOFORGE_SMOKE_SETTLE_MS: String(settleMs),
  SOFORGE_SMOKE_LOG: logPath,
  SOFORGE_APP_ENTRY: ENTRY,
}
delete env.ELECTRON_RUN_AS_NODE

const child = spawn(electron, [`--user-data-dir=${userData}`, SMOKE_MAIN], { cwd: APP_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] })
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
if (!log.includes('[harness] kernel running')) failures.push('缺少 kernel running 日志')
if (!log.includes('[harness] quit: done')) failures.push('退出清理未完成')
if (!log.includes('[smoke] event quit')) failures.push('未收到 app quit 事件')
if (!log.includes('[smoke] window did-finish-load')) failures.push('窗口未完成加载')
if (!log.includes('[smoke] bridge present')) failures.push('preload 桥接未注入（window.spaceforgeDesktop 缺失）')
// 应修#6 的自证：退出必须由探针信号促成，而不是兜底定时器抢跑——旧实现的红项
// 「桥接未注入」正是因为定时退出先于求值回来。只加断言、不减断言。
if (!log.includes('[smoke] kernel running observed')) failures.push('未观察到内核就绪信号（退出靠兜底定时器，不是探针）')
if (!log.includes('[smoke] request app.quit() after probes settled')) {
  failures.push('退出不是由探针收尾促成（落到 SOFORGE_SMOKE_QUIT_MS 兜底上限）')
}
if (!log.includes('[smoke] llmTest ')) failures.push('未执行 llmTest 探针')
if (log.includes('[smoke] window did-fail-load')) failures.push('窗口加载失败')
if (log.includes('[smoke] render-process-gone')) failures.push('渲染进程退出')
if (log.includes('[console.error]')) failures.push('主进程出现 console.error')
if (!log.includes('"active":25')) failures.push('内核活跃插件数不是 25（desktop 24 插件 + dev-hmr）')
for (const service of ['store', 'auth', 'audit', 'confirm', 'skills', 'harness', 'tools', 'llm', 'comfy', 'engine', 'mcp', 'agents']) {
  if (!log.includes(`"${service}":true`)) failures.push(`服务 ${service} 不可用`)
}

if (failures.length > 0) {
  console.error(`\nFAIL：${failures.join('；')}`)
  console.error(`日志目录：${dir}`)
  process.exit(1)
}

console.log('\nPASS：启动、插件装配、界面加载与退出顺序均符合预期。')
rmSync(dir, { recursive: true, force: true })
