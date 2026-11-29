import { readFileSync, writeFileSync } from 'node:fs'
import { app, dialog, Menu, Tray } from 'electron'
import type {
  BrowserWindow,
  Event,
  MenuItemConstructorOptions,
  MessageBoxOptions,
  NativeImage,
} from 'electron'
import { DEFAULT_TRAY_PREFS, IPC } from '@spaceforge/harness-protocol'
import type { AppCommand, TrayPrefs } from '@spaceforge/harness-protocol'
import { tNative } from './locale'
import {
  isTrayCloseBehavior,
  normalizeTaskCount,
  normalizeTrayPrefs,
  resolveCloseAction,
  shouldConfirmQuit,
} from './tray-policy'

const APP_NAME = 'SoForge Harness'
const QUIT_HANDOFF_TIMEOUT = 1500

export const TRAY_PREFS_FILE = 'tray-prefs.json'

export function defaultTrayPrefs(): TrayPrefs {
  return { ...DEFAULT_TRAY_PREFS }
}

export interface TrayDeps {
  icon: string | NativeImage
  prefsFile: string
  getWindow: () => BrowserWindow | null
}

function readPrefs(file: string): TrayPrefs {
  try {
    return normalizeTrayPrefs(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return defaultTrayPrefs()
  }
}

function writePrefs(file: string, prefs: TrayPrefs) {
  try {
    writeFileSync(file, JSON.stringify(prefs))
  } catch {
    // 偏好写失败只影响下次启动的默认值
  }
}

export class TrayController {
  private tray: Tray | null = null
  private prefs: TrayPrefs
  private runningTasks = 0
  private quitting = false
  private hinted = false
  private closePromptOpen = false
  private handoffSettled: Array<() => void> = []

  constructor(private readonly deps: TrayDeps) {
    this.prefs = readPrefs(deps.prefsFile)
  }

  get isQuitting() {
    return this.quitting
  }

  create() {
    if (this.tray) return
    try {
      const tray = new Tray(this.deps.icon)
      tray.on('click', () => this.show())
      tray.on('double-click', () => this.show())
      this.tray = tray
    } catch {
      // 桌面环境没有托盘宿主时退回「关闭即退出」，避免窗口无法再被唤起
      this.tray = null
    }
    this.refresh()
  }

  destroy() {
    this.tray?.destroy()
    this.tray = null
  }

  snapshot(): TrayPrefs {
    return { ...this.prefs }
  }

  setPrefs(patch: Partial<TrayPrefs>): TrayPrefs {
    if (!patch || typeof patch !== 'object') return this.snapshot()
    let closeBehavior = this.prefs.closeBehavior
    if (isTrayCloseBehavior(patch.closeBehavior)) closeBehavior = patch.closeBehavior
    else if (typeof patch.closeToTray === 'boolean') {
      closeBehavior = patch.closeToTray ? 'minimize-to-tray' : 'quit'
    }
    this.prefs = {
      closeBehavior,
      closeToTray: closeBehavior === 'minimize-to-tray',
    }
    writePrefs(this.deps.prefsFile, this.prefs)
    return this.snapshot()
  }

  setRunningTasks(value: unknown) {
    const next = normalizeTaskCount(value)
    if (next === this.runningTasks) return
    this.runningTasks = next
    this.refresh()
  }

  show() {
    const win = this.deps.getWindow()
    if (!win || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    if (!win.isVisible()) win.show()
    win.focus()
    this.refresh()
  }

  hide() {
    const win = this.deps.getWindow()
    if (!win || win.isDestroyed() || !win.isVisible()) return
    win.hide()
    this.hintHidden()
    this.refresh()
  }

  handleWindowClose(event: Event) {
    const action = resolveCloseAction(this.prefs, this.quitting, Boolean(this.tray), this.runningTasks)
    if (action === 'hide') {
      event.preventDefault()
      this.hide()
      return
    }
    if (action === 'ask') {
      event.preventDefault()
      void this.askCloseAction()
      return
    }
    if (action === 'confirm') {
      // 关闭即退出时同样要先过任务检测，不能绕过二次确认
      event.preventDefault()
      void this.requestQuit()
      return
    }
    this.quitting = true
  }

  /** 由主进程在 before-quit 清理前调用，放行窗口 close，避免退出被「关闭到托盘」拦截。 */
  beginQuit() {
    this.quitting = true
  }

  private async askCloseAction(): Promise<void> {
    if (this.quitting || this.closePromptOpen) return
    this.closePromptOpen = true
    try {
      const parent = this.deps.getWindow()
      const options: MessageBoxOptions = {
        type: 'question',
        title: tNative('tray.closeTitle'),
        message: tNative('tray.closeMessage'),
        detail: this.runningTasks > 0
          ? `${tNative('tray.closeDetail')}\n\n${tNative('quit.message', { count: this.runningTasks })}`
          : tNative('tray.closeDetail'),
        buttons: [tNative('tray.closeMinimize'), tNative('tray.closeQuit'), tNative('quit.cancel')],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      }
      const result = parent && !parent.isDestroyed()
        ? await dialog.showMessageBox(parent, options)
        : await dialog.showMessageBox(options)
      if (result.response === 0) this.hide()
      else if (result.response === 1) await this.requestQuit(true)
    } finally {
      this.closePromptOpen = false
    }
  }

  async requestQuit(skipTaskConfirmation = false) {
    if (this.quitting) return
    if (!skipTaskConfirmation && shouldConfirmQuit(this.runningTasks) && !(await this.confirmQuit())) return
    this.quitting = true
    if (this.runningTasks > 0) {
      this.post('stop-tasks')
      await this.waitForHandoff()
    }
    app.quit()
  }

  notifyQuitReady() {
    for (const settle of this.handoffSettled.splice(0)) settle()
  }

  refresh() {
    if (!this.tray) return
    this.tray.setToolTip(this.runningTasks ? `${APP_NAME} · ${tNative('tray.runningTasks', { count: this.runningTasks })}` : APP_NAME)
    this.tray.setContextMenu(this.menu())
  }

  private menu(): Menu {
    const win = this.deps.getWindow()
    const visible = Boolean(win && !win.isDestroyed() && win.isVisible())
    const template: MenuItemConstructorOptions[] = [
      { label: tNative('tray.openWorkspace'), enabled: !visible, click: () => this.show() },
      { label: tNative('tray.hideWorkspace'), enabled: visible, click: () => this.hide() },
      { type: 'separator' },
      { label: tNative('tray.newSession'), click: () => this.openInWorkspace('new-session') },
      { label: tNative('tray.settings'), click: () => this.openInWorkspace('open-settings') },
    ]
    if (this.runningTasks > 0) {
      template.push(
        { type: 'separator' },
        { label: tNative('tray.runningTasks', { count: this.runningTasks }), enabled: false },
      )
    }
    template.push({ type: 'separator' }, { label: tNative('tray.quit'), click: () => void this.requestQuit() })
    return Menu.buildFromTemplate(template)
  }

  private openInWorkspace(command: AppCommand) {
    this.show()
    this.post(command)
  }

  private post(command: AppCommand) {
    const win = this.deps.getWindow()
    if (!win || win.isDestroyed()) return
    win.webContents.send(IPC.appCommand, command)
  }

  private async confirmQuit(): Promise<boolean> {
    const win = this.deps.getWindow()
    const parent = win && !win.isDestroyed() && win.isVisible() ? win : undefined
    const options: MessageBoxOptions = {
      type: 'warning',
      title: tNative('quit.title'),
      message: tNative('quit.message', { count: this.runningTasks }),
      detail: tNative('quit.detail'),
      buttons: [tNative('quit.cancel'), tNative('quit.confirm')],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    }
    const { response } = parent
      ? await dialog.showMessageBox(parent, options)
      : await dialog.showMessageBox(options)
    return response === 1
  }

  private waitForHandoff(): Promise<void> {
    return new Promise((resolve) => {
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        this.handoffSettled = this.handoffSettled.filter((item) => item !== finish)
        resolve()
      }
      const timer = setTimeout(finish, QUIT_HANDOFF_TIMEOUT)
      this.handoffSettled.push(finish)
    })
  }

  private hintHidden() {
    if (this.hinted || !this.tray || process.platform !== 'win32') return
    this.hinted = true
    try {
      this.tray.displayBalloon({
        title: tNative('tray.hintTitle'),
        content: tNative('tray.hintBody'),
        iconType: 'none',
      })
    } catch {
      // 托盘提示不可用时不阻塞隐藏动作
    }
  }
}
