import {
  createElement,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react'
import { DesktopError, type DesktopErrorCode } from '@client-core'
import type { PluginDescriptor, PluginPermission } from '@desktop/shared/ipc'
import type { AccountManager } from '../account'
import type { I18nService } from './i18n'
import type { NotifyService } from './notify'
import type { FilesService } from './files'
import type { PlatformService } from './platform'
import type { PrefsService } from './prefs'
import type { CommandsService } from './commands'
import type { ShellsService, ShellRegion } from './shells'
import type { SlotName, SlotsService } from './slots'
import { createStore, type Store } from '../store'

export const PLUGIN_API_VERSION = 1
export const PLUGIN_ACTIVATE_TIMEOUT_MS = 3000

export type PluginRuntimeStatus = 'disabled' | 'loading' | 'active' | 'failed' | 'degraded' | 'invalid'

export interface PluginError {
  pluginId: string
  stage: 'manifest' | 'import' | 'activate' | 'render'
  code: string
  message: string
}

export interface PluginSummary {
  descriptor: PluginDescriptor
  status: PluginRuntimeStatus
  error?: PluginError
}

interface PluginSettingsConfig {
  id: string
  title: string
  render: () => ReactNode
}

interface PluginSlotConfig {
  slot: SlotName
  id: string
  order?: number
  render: (context: Record<string, unknown>) => ReactNode
}

interface PluginShellConfig {
  id: string
  name: string
  regions: readonly ShellRegion[]
  component: ComponentType
}

interface PluginCommandConfig {
  id: string
  title: string
  run: (...args: unknown[]) => unknown
}

export interface PluginWorkspaceSnapshot {
  ownerId: string | null
  activeWorkspaceId: string | null
  activeSessionId: string | null
  sessionCount: number
  runningSessionIds: string[]
}

export interface PluginApi {
  react?: {
    createElement: typeof createElement
    Fragment: typeof Fragment
    useState: typeof useState
    useEffect: typeof useEffect
    useRef: typeof useRef
    useMemo: typeof useMemo
    useCallback: typeof useCallback
  }
  slot?: (config: PluginSlotConfig) => void
  settingsSection?: (config: PluginSettingsConfig) => void
  shell?: (config: PluginShellConfig) => void
  command?: (config: PluginCommandConfig) => void
  workspace?: {
    getCurrent(): PluginWorkspaceSnapshot | null
    subscribe(listener: (snapshot: PluginWorkspaceSnapshot | null) => void): () => void
  }
  prefs?: {
    get(key: string): unknown
    set(key: string, value: unknown): void
  }
  notify?: {
    toast(message: string): void
  }
  files?: {
    save(images: string[], suggestedName?: string): Promise<boolean>
  }
  style?: {
    add(css: string): () => void
  }
  effect?: (register: () => void | (() => void)) => void
}

interface PluginInstance {
  id: string
  token: number
  active: boolean
  cleanups: Array<() => void>
  timers: Set<ReturnType<typeof setTimeout>>
}

type PluginModule = { activate?: (api: PluginApi) => unknown }

const EMPTY_WORKSPACE: PluginWorkspaceSnapshot = {
  ownerId: null,
  activeWorkspaceId: null,
  activeSessionId: null,
  sessionCount: 0,
  runningSessionIds: [],
}

function permissionGrants(permissions: readonly PluginPermission[], permission: PluginPermission): boolean {
  return permissions.includes(permission)
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return String(error ?? '扩展执行失败')
}

function pluginError(
  pluginId: string,
  stage: PluginError['stage'],
  error: unknown,
  code?: DesktopErrorCode,
): PluginError {
  const message = error instanceof Error ? error.message : errorMessage(error)
  return {
    pluginId,
    stage,
    code: code ?? (error instanceof DesktopError ? error.code : 'plugin-failed'),
    message,
  }
}

function withTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DesktopError('plugin-failed', message)), ms)
    work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

function jsonValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * 扩展宿主：扫描结果来自主进程，模块在渲染层用 app:// 动态导入。
 * 能力按清单授予；停用、重新扫描或安全模式会回收贡献、监听器与样式。
 */
export class PluginService {
  readonly safeModeStore: Store<boolean> = createStore(false)
  readonly readyStore: Store<boolean> = createStore(false)
  readonly summariesStore: Store<PluginSummary[]> = createStore<PluginSummary[]>([])
  private readonly instances = new Map<string, PluginInstance>()
  private readonly tokens = new Map<string, number>()
  private readonly workspaceListeners = new Set<(snapshot: PluginWorkspaceSnapshot | null) => void>()
  private readonly workspaceBindings = new Map<(snapshot: PluginWorkspaceSnapshot | null) => void, () => void>()
  private initialized: Promise<void> | null = null

  constructor(
    private readonly platform: PlatformService,
    private readonly prefs: PrefsService,
    private readonly notify: NotifyService,
    private readonly files: FilesService,
    private readonly account: AccountManager,
    private readonly slots: SlotsService,
    private readonly commands: CommandsService,
    private readonly shells: ShellsService,
    private readonly i18n: I18nService,
    private readonly auth: { onSessionChange(listener: (userId: string | null) => void): () => void },
  ) {
    this.slots.onRenderError((owner, error) => this.markRenderError(owner, error))
    this.auth.onSessionChange(() => this.rebindWorkspaceListeners())
  }

  list(): readonly PluginSummary[] {
    return this.summariesStore.get()
  }

  errors(): readonly PluginError[] {
    return this.summariesStore.get().flatMap((item) => (item.error ? [item.error] : []))
  }

  activeShellId(): string {
    return this.prefs.state.plugins.activeShell
  }

  init(): Promise<void> {
    if (!this.initialized) this.initialized = this.initialize()
    return this.initialized
  }

  private async initialize(): Promise<void> {
    try {
      if (!this.platform.available) {
        this.summariesStore.set([])
        return
      }
      try {
        const info = await this.platform.appInfo()
        this.safeModeStore.set(info.safeMode === true)
      } catch {
        this.safeModeStore.set(false)
      }
      await this.scan()
    } finally {
      this.readyStore.set(true)
    }
  }

  async rescan(): Promise<void> {
    await this.deactivateAll()
    await this.scan()
  }

  async reloadAll(): Promise<void> {
    await this.deactivateAll()
    const enabled = new Set(this.prefs.state.plugins.enabled)
    for (const descriptor of this.readyDescriptors()) {
      if (enabled.has(descriptor.id)) await this.activate(descriptor)
    }
  }

  async enable(id: string): Promise<void> {
    const descriptor = this.descriptor(id)
    if (!descriptor || descriptor.status !== 'ready') {
      throw new DesktopError('plugin-invalid', '扩展不可用，无法启用')
    }
    if (!this.prefs.state.plugins.enabled.includes(id)) {
      this.prefs.updatePlugins({ enabled: [...this.prefs.state.plugins.enabled, id] })
    }
    this.patchSummary(id, { status: 'loading', error: undefined })
    await this.activate(descriptor)
  }

  async disable(id: string): Promise<void> {
    this.prefs.updatePlugins({ enabled: this.prefs.state.plugins.enabled.filter((item) => item !== id) })
    await this.deactivate(id)
    this.patchSummary(id, { status: this.descriptor(id)?.status === 'invalid' ? 'invalid' : 'disabled' })
  }

  async openFolder(): Promise<void> {
    await this.platform.pluginsOpenFolder()
  }

  async relaunchSafeMode(): Promise<void> {
    await this.platform.relaunch({ safeMode: true })
  }

  async relaunchNormal(): Promise<void> {
    await this.platform.relaunch({ safeMode: false })
  }

  setActiveShell(id: string): void {
    if (id !== 'default' && !this.shells.get(id)) {
      throw new DesktopError('plugin-invalid', `外壳不可用：${id}`)
    }
    this.prefs.updatePlugins({ activeShell: id })
  }

  private async scan(): Promise<void> {
    let descriptors: PluginDescriptor[]
    try {
      descriptors = await this.platform.pluginsList()
    } catch (error) {
      this.summariesStore.set([])
      this.notify.notify(this.i18n.t('plugins.scanFailed', { reason: errorMessage(error) }))
      return
    }
    const enabled = new Set(this.prefs.state.plugins.enabled)
    const seen = new Set<string>()
    this.summariesStore.set(
      descriptors.map((descriptor) => {
        if (descriptor.status === 'invalid') {
          const error: PluginError = {
            pluginId: descriptor.id,
            stage: 'manifest',
            code: 'plugin-invalid',
            message: descriptor.error || '扩展清单不合法',
          }
          return { descriptor, status: 'invalid', error }
        }
        const duplicate = seen.has(descriptor.id)
        seen.add(descriptor.id)
        if (duplicate) {
          return {
            descriptor,
            status: 'invalid',
            error: {
              pluginId: descriptor.id,
              stage: 'manifest',
              code: 'plugin-invalid',
              message: '扩展 id 重复，仅保留一个',
            },
          }
        }
        return { descriptor, status: enabled.has(descriptor.id) ? 'loading' : 'disabled' }
      }),
    )
    if (this.safeModeStore.get()) {
      this.summariesStore.set(
        this.summariesStore.get().map((item) => ({
          ...item,
          status: item.status === 'invalid' ? 'invalid' : 'disabled',
        })),
      )
      return
    }
    for (const summary of [...this.summariesStore.get()]) {
      if (summary.status === 'loading') await this.activate(summary.descriptor)
    }
  }

  private async activate(descriptor: PluginDescriptor): Promise<void> {
    if (this.safeModeStore.get()) {
      this.patchSummary(descriptor.id, { status: 'disabled' })
      return
    }
    await this.deactivate(descriptor.id)
    const token = (this.tokens.get(descriptor.id) ?? 0) + 1
    this.tokens.set(descriptor.id, token)
    const instance: PluginInstance = {
      id: descriptor.id,
      token,
      active: true,
      cleanups: [],
      timers: new Set(),
    }
    this.instances.set(descriptor.id, instance)
    this.patchSummary(descriptor.id, { status: 'loading', error: undefined })
    try {
      const module = (await withTimeout(
        import(
          /* @vite-ignore */ `app://spaceforge/plugins/${descriptor.id}/${descriptor.main}?v=${Date.now()}`
        ) as Promise<PluginModule>,
        PLUGIN_ACTIVATE_TIMEOUT_MS,
        '扩展加载超时',
      )) as PluginModule
      if (typeof module.activate !== 'function') {
        throw new DesktopError('plugin-invalid', '扩展入口未导出 activate')
      }
      if (!instance.active) return
      const api = this.createApi(instance, descriptor)
      const result = module.activate(api)
      const cleanup = await withTimeout(
        Promise.resolve(result),
        PLUGIN_ACTIVATE_TIMEOUT_MS,
        '扩展激活超时',
      )
      if (!instance.active) {
        if (typeof cleanup === 'function') cleanup()
        return
      }
      if (typeof cleanup === 'function') instance.cleanups.push(cleanup as () => void)
      this.patchSummary(descriptor.id, { status: 'active' })
    } catch (error) {
      if (!instance.active) return
      await this.deactivateInstance(instance)
      this.instances.delete(descriptor.id)
      const failure =
        error instanceof DesktopError && error.code === 'plugin-invalid'
          ? pluginError(descriptor.id, 'import', error, 'plugin-invalid')
          : pluginError(descriptor.id, 'activate', error)
      this.patchSummary(descriptor.id, { status: 'failed', error: failure })
      this.notify.notify(
        this.i18n.t('plugins.activateFailed', {
          name: descriptor.name,
          reason: failure.message,
        }),
      )
    }
  }

  private createApi(instance: PluginInstance, descriptor: PluginDescriptor): PluginApi {
    const permissions = descriptor.permissions
    const assertActive = (): void => {
      if (!instance.active) throw new DesktopError('plugin-failed', '扩展已停用')
    }
    const api: PluginApi = {}

    if (
      permissionGrants(permissions, 'ui.slot') ||
      permissionGrants(permissions, 'ui.settings') ||
      permissionGrants(permissions, 'ui.shell')
    ) {
      api.react = {
        createElement,
        Fragment,
        useState,
        useEffect,
        useRef,
        useMemo,
        useCallback,
      }
    }
    if (permissionGrants(permissions, 'ui.slot')) {
      api.slot = (config) => {
        assertActive()
        instance.cleanups.push(
          this.slots.register({
            slot: config.slot,
            id: config.id,
            order: config.order,
            render: config.render,
            owner: descriptor.id,
          }),
        )
      }
    }
    if (permissionGrants(permissions, 'ui.settings')) {
      api.settingsSection = (config) => {
        assertActive()
        instance.cleanups.push(
          this.slots.registerSettings({
            id: config.id,
            title: config.title,
            render: config.render,
            owner: descriptor.id,
          }),
        )
      }
    }
    if (permissionGrants(permissions, 'ui.shell')) {
      api.shell = (config) => {
        assertActive()
        instance.cleanups.push(
          this.shells.register({
            id: config.id,
            name: config.name,
            regions: config.regions,
            owner: descriptor.id,
            component: config.component,
          }),
        )
      }
    }
    if (permissionGrants(permissions, 'commands.register')) {
      api.command = (config) => {
        assertActive()
        const id = `ext.${descriptor.id}.${config.id}`
        instance.cleanups.push(
          this.commands.register({
            id,
            title: config.title,
            owner: descriptor.id,
            run: config.run,
          }),
        )
      }
    }
    if (permissionGrants(permissions, 'workspace.read')) {
      api.workspace = {
        getCurrent: () => this.currentWorkspace(),
        subscribe: (listener) => {
          assertActive()
          const dispose = this.subscribeWorkspace(listener)
          let stopped = false
          const stop = (): void => {
            if (stopped) return
            stopped = true
            dispose()
          }
          instance.cleanups.push(stop)
          return stop
        },
      }
    }
    if (permissionGrants(permissions, 'prefs')) {
      api.prefs = {
        get: (key) => this.prefs.readPluginValue(descriptor.id, key),
        set: (key, value) => {
          assertActive()
          if (!key) throw new DesktopError('plugin-invalid', '偏好键不能为空')
          let stored: unknown
          try {
            stored = value === undefined ? undefined : jsonValue(value)
          } catch {
            throw new DesktopError('plugin-invalid', '扩展偏好必须是可 JSON 序列化的值')
          }
          this.prefs.writePluginValue(descriptor.id, key, stored)
        },
      }
    }
    if (permissionGrants(permissions, 'notify')) {
      api.notify = { toast: (message) => this.notify.notify(String(message ?? '')) }
    }
    if (permissionGrants(permissions, 'files.save')) {
      api.files = {
        save: async (images, suggestedName) => {
          assertActive()
          const entries = await Promise.all(
            images.slice(0, 20).map(async (url, index) => {
              const response = await fetch(url)
              if (!response.ok) throw new DesktopError('plugin-failed', '图片读取失败')
              return {
                name: `plugin-${descriptor.id}-${index + 1}.png`,
                bytes: await response.arrayBuffer(),
              }
            }),
          )
          const result = await this.files.saveImages(
            suggestedName?.trim() || descriptor.name || descriptor.id,
            entries,
          )
          return result.saved
        },
      }
    }
    if (permissionGrants(permissions, 'ui.style')) {
      api.style = {
        add: (css) => {
          assertActive()
          const element = document.createElement('style')
          element.dataset.plugin = descriptor.id
          element.textContent = String(css ?? '')
          document.head.appendChild(element)
          const remove = (): void => element.remove()
          instance.cleanups.push(remove)
          return remove
        },
      }
    }

    api.effect = (register) => {
      assertActive()
      const cleanup = register()
      if (typeof cleanup === 'function') instance.cleanups.push(cleanup)
    }
    return api
  }

  private async deactivate(id: string): Promise<void> {
    const instance = this.instances.get(id)
    if (!instance) {
      this.commands.disposeOwner(id)
      this.shells.disposeOwner(id)
      this.slots.disposeOwner(id)
      return
    }
    instance.active = false
    instance.token = -1
    await this.deactivateInstance(instance)
    this.instances.delete(id)
  }

  private async deactivateInstance(instance: PluginInstance): Promise<void> {
    instance.active = false
    for (const timer of instance.timers) clearTimeout(timer)
    instance.timers.clear()
    for (const cleanup of instance.cleanups.splice(0).reverse()) {
      try {
        cleanup()
      } catch {
        // 清理失败不阻塞其余资源回收
      }
    }
    this.commands.disposeOwner(instance.id)
    this.shells.disposeOwner(instance.id)
    this.slots.disposeOwner(instance.id)
  }

  private async deactivateAll(): Promise<void> {
    const ids = [...this.instances.keys()]
    await Promise.all(ids.map((id) => this.deactivate(id)))
    const enabled = new Set(this.prefs.state.plugins.enabled)
    this.summariesStore.set(
      this.summariesStore.get().map((item) => ({
        ...item,
        status:
          item.descriptor.status === 'invalid'
            ? 'invalid'
            : enabled.has(item.descriptor.id)
              ? 'disabled'
              : item.status,
        error: item.descriptor.status === 'invalid' ? item.error : undefined,
      })),
    )
  }

  private markRenderError(owner: string, error: unknown): void {
    const descriptor = this.descriptor(owner)
    if (!descriptor) return
    const failure = pluginError(owner, 'render', error)
    this.patchSummary(owner, { status: 'degraded', error: failure })
    this.notify.notify(
      this.i18n.t('plugins.renderFailed', {
        name: descriptor.name,
        reason: failure.message,
      }),
    )
  }

  private currentWorkspace(): PluginWorkspaceSnapshot | null {
    const workspace = this.account.services()?.workspace
    if (!workspace) return this.authOwner() ? EMPTY_WORKSPACE : null
    const state = workspace.getState()
    return {
      ownerId: state.ownerId,
      activeWorkspaceId: state.activeWorkspaceId,
      activeSessionId: state.activeSessionId,
      sessionCount: state.sessions.length,
      runningSessionIds: [...state.runningSessionIds],
    }
  }

  private subscribeWorkspace(listener: (snapshot: PluginWorkspaceSnapshot | null) => void): () => void {
    this.workspaceListeners.add(listener)
    this.bindWorkspaceListener(listener)
    return () => {
      this.workspaceListeners.delete(listener)
      this.workspaceBindings.get(listener)?.()
      this.workspaceBindings.delete(listener)
    }
  }

  private bindWorkspaceListener(listener: (snapshot: PluginWorkspaceSnapshot | null) => void): void {
    this.workspaceBindings.get(listener)?.()
    const workspace = this.account.services()?.workspace
    if (!workspace) {
      this.workspaceBindings.set(listener, () => {})
      listener(this.authOwner() ? EMPTY_WORKSPACE : null)
      return
    }
    listener(this.currentWorkspace())
    this.workspaceBindings.set(listener, workspace.subscribe(() => listener(this.currentWorkspace())))
  }

  private rebindWorkspaceListeners(): void {
    for (const listener of [...this.workspaceListeners]) this.bindWorkspaceListener(listener)
  }

  private authOwner(): string | null {
    return this.account.current?.userId ?? null
  }

  private descriptor(id: string): PluginDescriptor | null {
    return this.summariesStore.get().find((item) => item.descriptor.id === id)?.descriptor ?? null
  }

  private readyDescriptors(): PluginDescriptor[] {
    return this.summariesStore
      .get()
      .filter((item) => item.status !== 'invalid')
      .map((item) => item.descriptor)
  }

  private patchSummary(id: string, patch: Partial<PluginSummary>): void {
    this.summariesStore.set(
      this.summariesStore
        .get()
        .map((item) => (item.descriptor.id === id ? { ...item, ...patch } : item)),
    )
  }
}