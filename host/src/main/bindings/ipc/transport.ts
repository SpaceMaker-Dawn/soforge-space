import { BrowserWindow, dialog, ipcMain } from 'electron'
import type {
  IpcMainInvokeEvent,
  MessageBoxOptions,
  MessageBoxReturnValue,
  OpenDialogOptions,
  OpenDialogReturnValue,
  SaveDialogOptions,
  SaveDialogReturnValue,
} from 'electron'
import type { AuthService, HarnessContext } from '@soforge/harness-core'
import type { AgentExecutor } from '@soforge/harness-agent'
import { AgentError } from '@soforge/harness-agent'
import { HarnessToolError, type HarnessComfyGateway, type HarnessRuntime } from '@soforge/harness-runtime'
import type { SkillPackageProvider } from '@soforge/harness-skill'
import { LlmError, type LlmService } from '@soforge/harness-llm'
import type { AuthStore } from '../../auth-store'
import type { HarnessEngineService } from '../../harness-plugins'
import type { ModelConnectionService } from '../../model-connection-service'
import type { TrayController } from '../../tray'
import type { NotificationController } from '../../notifications'
import type { WorkbenchLicenseManager } from '../../workbench-license'
import type { WorkspaceDb, WorkspaceStartupNotice } from '../../workspace-db'
import { localWorkspaceUser, requireLocalWorkspaceSession } from '../../workspace-access'

export type IpcInvokeEvent = IpcMainInvokeEvent & { signal: AbortSignal }

export type IpcHandle = <T>(
  channel: string,
  fn: (event: IpcInvokeEvent, ...args: unknown[]) => T | Promise<T>,
) => void

export type IpcModule = (handle: IpcHandle, services: IpcServices) => void

/** 本进程注册的 handler；重复 channel 必须报错，不能静默覆盖其他传输插件。 */
const registeredHandlers = new Map<string, unknown>()

export interface IpcHostBindings {
  authStore: AuthStore
  license: WorkbenchLicenseManager
  db: WorkspaceDb
  tray(): TrayController | null
  notifications(): NotificationController | null
  /**
   * 1093 IX-09：本轮启动的存档告知暂存（`app:startup-notice` 的取数口）。
   *
   * 可选：装配点未注入即视为「本轮无告知」，通道返回 `null`，不影响其余 app 面。
   */
  startupNotice?(): WorkspaceStartupNotice | null
  /**
   * 1070：请求期解析内核服务（内核根上下文）。
   *
   * B0–B9 起的惰性访问器走插件作用域 ctx，请求期访问其他插件的服务会被 cordis
   * 以 without inject 拒绝（llmTest/engine/agents 全部同病）；统一改经内核宿主
   * getService 解析，保留「调用期解析 + 未就绪可读错误」语义。
   */
  kernelService<T>(name: string): T | undefined
}

/**
 * IPC 投影层的服务面。
 *
 * 宿主绑定（authStore/license/db/tray）是宿主自有能力：内核失败时仍然可用，
 * 对应「关键插件失败、应用继续走既有路径」的宿主语义。内核服务在调用期解析，
 * 未就绪时给出可读错误（与原 getService 用法一致）。
 */
export interface IpcServices extends IpcHostBindings {
  auth(): AuthService
  harness(): HarnessRuntime
  llm(): LlmService
  comfy(): HarnessComfyGateway
  engine(): HarnessEngineService
  /** 1070：智能体执行器（内核服务，调用期解析） */
  agents(): AgentExecutor
  /** 1076：模型连接（内核服务，调用期解析） */
  models(): ModelConnectionService
  /** 1093 I-03：磁盘技能包（内核服务，调用期解析） */
  skillPackages(): SkillPackageProvider
}

/** workspace/session/skill/data 的归属与许可门禁（与原 index.ts 语义逐字一致）。 */
export function createAuthGuards(services: IpcServices) {
  const workspaceUser = (userId: unknown): string =>
    localWorkspaceUser(() => services.authStore.currentUserId(), userId)
  const localSessionUser = (): string =>
    requireLocalWorkspaceSession(() => services.authStore.currentUserId())
  const currentWorkspaceUser = (): string => services.license.requireAccess().userId
  return { workspaceUser, localSessionUser, currentWorkspaceUser }
}

/** 当前活跃窗口：窗口重建后 handler 无需重注册。 */
export function activeWindow(): BrowserWindow | undefined {
  return BrowserWindow.getAllWindows()[0]
}

export async function showOpenDialog(options: OpenDialogOptions): Promise<OpenDialogReturnValue> {
  const win = activeWindow()
  return win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options)
}

export async function showSaveDialog(options: SaveDialogOptions): Promise<SaveDialogReturnValue> {
  const win = activeWindow()
  return win ? dialog.showSaveDialog(win, options) : dialog.showSaveDialog(options)
}

export async function showMessageBox(options: MessageBoxOptions): Promise<MessageBoxReturnValue> {
  const win = activeWindow()
  return win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options)
}

/**
 * transport-ipc 插件（ARC-08 宿主投影；B5 收口）。
 *
 * effect 内注册全部 IPC handler，插件卸载即逐个 removeHandler——传输层可插拔：
 * reloadPlugin('transport-ipc') 会先撤销再重新注册。handler 本体按域拆在
 * bindings/ipc/*-ipc.ts，本文件只做装配、信封与撤销。
 */
export function createIpcTransportPlugin(bindings: IpcHostBindings, modules: readonly IpcModule[]) {
  return {
    component: {
      name: 'transport-ipc',
      apply(ctx: HarnessContext) {
        const kernelService = bindings.kernelService
        const requireService = <T,>(name: string, label: string): T => {
          const service = kernelService<T>(name)
          if (!service) throw new Error(`${label}尚未就绪`)
          return service
        }
        const services: IpcServices = {
          ...bindings,
          auth: () => requireService<AuthService>('auth', '认证服务'),
          harness: () => requireService<HarnessRuntime>('harness', 'Harness 运行时'),
          llm: () => requireService<LlmService>('llm', '模型服务'),
          comfy: () => requireService<HarnessComfyGateway>('comfy', 'ComfyUI 网关'),
          engine: () => requireService<HarnessEngineService>('engine', '引擎服务'),
          agents: () => requireService<AgentExecutor>('agents', '智能体服务'),
          models: () => requireService<ModelConnectionService>('models', '模型连接服务'),
          skillPackages: () => requireService<SkillPackageProvider>('skillPackages', '技能包服务'),
        }
        const channels: string[] = []
        const removeRegistered = (channel: string) => {
          ipcMain.removeHandler(channel)
          registeredHandlers.delete(channel)
        }
        const handle: IpcHandle = (channel, fn) => {
          if (registeredHandlers.has(channel)) throw new Error(`IPC channel 已注册：${channel}`)
          const handler = async (event: IpcMainInvokeEvent, ...args: unknown[]) => {
            const controller = new AbortController()
            const onDestroyed = () => controller.abort()
            const invokeEvent = event as IpcInvokeEvent
            invokeEvent.signal = controller.signal
            if (event.sender.isDestroyed()) controller.abort()
            else event.sender.once('destroyed', onDestroyed)
            try {
              return { ok: true, data: await fn(invokeEvent, ...args) }
            } catch (error) {
              const rawCode = error != null && typeof error === 'object' && 'code' in error
                ? (error as { code?: unknown }).code
                : undefined
              const structured =
                error instanceof HarnessToolError || error instanceof AgentError || error instanceof LlmError
              return {
                ok: false,
                error: {
                  code: structured ? rawCode as string : 'desktop_error',
                  message: error instanceof Error ? error.message : '桌面操作失败',
                },
              }
            } finally {
              event.sender.removeListener('destroyed', onDestroyed)
            }
          }
          ipcMain.handle(channel, handler)
          registeredHandlers.set(channel, handler)
          channels.push(channel)
        }
        try {
          for (const register of modules) register(handle, services)
        } catch (error) {
          for (const channel of channels) removeRegistered(channel)
          throw error
        }
        ctx.effect(() => () => {
          for (const channel of channels) removeRegistered(channel)
        })
      },
    },
  }
}
