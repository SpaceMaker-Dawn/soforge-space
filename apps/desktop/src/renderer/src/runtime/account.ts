import {
  SessionService,
  SkillService,
  WorkspaceService,
  type ApiClient,
  type Clock,
  type IdGenerator,
  type KeyValueStore,
  type SessionRepository,
} from '@/core'
import { HttpApiClient } from './services/api'
import { ElectronSessionRepository } from './adapters/electron/workspace'
import { desktopStorage } from './adapters/storage/local-storage'
import { systemClock, ulidGenerator } from './adapters/system'

export interface AccountServices {
  readonly userId: string
  readonly api: ApiClient
  readonly sessions: SessionService
  readonly skills: SkillService
  readonly workspace: WorkspaceService
}

export interface AccountScope {
  readonly userId: string
  readonly services: AccountServices
}

export interface AccountFactories {
  repository(): SessionRepository
  clock(): Clock
  ids(): IdGenerator
  store(): KeyValueStore
}

/**
 * 账号作用域：登录成功后创建，退出或会话失效时整体销毁。
 * 连续切换账号时旧作用域先停任务再释放，避免监听器、定时器与生成运行泄漏。
 */
export class AccountManager {
  private currentScope: AccountScope | null = null
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly factories: AccountFactories) {}

  get current(): AccountScope | null {
    return this.currentScope
  }

  /** 由根 auth 服务驱动：登录建立账号作用域，登出或失效整体释放 */
  bindAuth(auth: { onSessionChange(listener: (userId: string | null) => void): () => void }): () => void {
    return auth.onSessionChange((userId) => {
      if (!userId) {
        void this.release().catch(() => undefined)
        return
      }
      void this.ensure(userId).catch(() => undefined)
    })
  }

  services(): AccountServices | null {
    return this.currentScope?.services ?? null
  }

  ensure(userId: string): Promise<AccountScope> {
    return this.serialize(async () => {
      if (this.currentScope?.userId === userId) return this.currentScope
      await this.releaseInternal()
      const scope = await this.create(userId)
      this.currentScope = scope
      return scope
    })
  }

  release(): Promise<void> {
    return this.serialize(() => this.releaseInternal())
  }

  async dispose(): Promise<void> {
    await this.release()
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private async releaseInternal(): Promise<void> {
    const scope = this.currentScope
    this.currentScope = null
    if (!scope) return
    scope.services.workspace.reset()
    scope.services.workspace.dispose()
  }

  private async create(userId: string): Promise<AccountScope> {
    const repository = this.factories.repository()
    const clock = this.factories.clock()
    const api = new HttpApiClient()
    const sessions = new SessionService(repository)
    const skills = new SkillService({ repo: repository, clock })
    const workspace = new WorkspaceService({
      sessions,
      skills,
      store: this.factories.store(),
    })
    const services: AccountServices = {
      userId,
      api,
      sessions,
      skills,
      workspace,
    }
    return { userId, services }
  }
}

export const accountManager = new AccountManager({
  repository: () => new ElectronSessionRepository(),
  clock: () => systemClock,
  ids: () => ulidGenerator,
  store: () => desktopStorage,
})