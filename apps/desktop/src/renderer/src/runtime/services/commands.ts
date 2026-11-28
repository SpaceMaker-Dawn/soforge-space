import { DesktopError } from '@client-core'
import { createStore, type Store } from '../store'

export interface CommandContribution {
  readonly id: string
  readonly title: string
  readonly owner: string
  readonly run: (...args: unknown[]) => unknown
}

export interface CommandRegistration {
  id: string
  title: string
  owner: string
  run: (...args: unknown[]) => unknown
}

/** 命令只承载动作；同一 id 后注册失败，内置命令不允许被扩展覆盖 */
export class CommandsService {
  private readonly registry: Store<ReadonlyMap<string, CommandContribution>> = createStore<
    ReadonlyMap<string, CommandContribution>
  >(new Map())

  get store(): Store<ReadonlyMap<string, CommandContribution>> {
    return this.registry
  }

  register(input: CommandRegistration): () => void {
    if (!input.id || !input.title || typeof input.run !== 'function') {
      throw new DesktopError('plugin-invalid', '命令缺少 id、title 或 run')
    }
    if (this.registry.get().has(input.id)) {
      throw new DesktopError('plugin-invalid', `命令已存在：${input.id}`)
    }
    const contribution: CommandContribution = {
      id: input.id,
      title: input.title,
      owner: input.owner,
      run: input.run,
    }
    const next = new Map(this.registry.get())
    next.set(input.id, contribution)
    this.registry.set(next)
    return () => {
      const current = new Map(this.registry.get())
      current.delete(input.id)
      this.registry.set(current)
    }
  }

  list(): readonly CommandContribution[] {
    return [...this.registry.get().values()]
  }

  has(id: string): boolean {
    return this.registry.get().has(id)
  }

  async execute(id: string, ...args: unknown[]): Promise<unknown> {
    const command = this.registry.get().get(id)
    if (!command) throw new DesktopError('plugin-invalid', `未知命令：${id}`)
    return command.run(...args)
  }

  disposeOwner(owner: string): void {
    const next = new Map<string, CommandContribution>()
    for (const [id, command] of this.registry.get()) {
      if (command.owner !== owner) next.set(id, command)
    }
    this.registry.set(next)
  }
}

export const commandsService = new CommandsService()