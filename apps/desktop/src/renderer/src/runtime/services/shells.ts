import type { ComponentType } from 'react'
import { DesktopError } from '@client-core'
import { createStore, type Store } from '../store'

export const SHELL_REGIONS = [
  'titlebar',
  'sidebar',
  'stageHeader',
  'thread',
  'composer',
  'overlay',
  'settingsNav',
  'settingsContent',
] as const

export type ShellRegion = (typeof SHELL_REGIONS)[number]

export interface ShellContribution {
  readonly id: string
  readonly name: string
  readonly regions: readonly ShellRegion[]
  readonly component: ComponentType
  readonly owner: string
}

export interface ShellRegistration {
  id: string
  name: string
  regions: readonly ShellRegion[]
  component: ComponentType
  owner: string
}

export const DEFAULT_SHELL_ID = 'default'

/** 外壳贡献表；扩展外壳必须声明全部区域，默认外壳由界面层始终提供 */
export class ShellsService {
  private readonly contributions: Store<readonly ShellContribution[]> = createStore<readonly ShellContribution[]>([])

  get store(): Store<readonly ShellContribution[]> {
    return this.contributions
  }

  register(input: ShellRegistration): () => void {
    if (!input.id || input.id === DEFAULT_SHELL_ID || !input.name || !input.component) {
      throw new DesktopError('plugin-invalid', '外壳缺少 id、name 或 component')
    }
    if (this.contributions.get().some((item) => item.id === input.id)) {
      throw new DesktopError('plugin-invalid', `外壳已存在：${input.id}`)
    }
    const missing = SHELL_REGIONS.filter((region) => !input.regions.includes(region))
    if (missing.length > 0) {
      throw new DesktopError('plugin-invalid', `外壳缺少区域：${missing.join(', ')}`)
    }
    const contribution: ShellContribution = {
      id: input.id,
      name: input.name,
      regions: [...SHELL_REGIONS],
      component: input.component,
      owner: input.owner,
    }
    this.contributions.set([...this.contributions.get(), contribution])
    return () => {
      this.contributions.set(this.contributions.get().filter((item) => item.id !== input.id))
    }
  }

  list(): readonly ShellContribution[] {
    return this.contributions.get()
  }

  get(id: string): ShellContribution | null {
    return this.contributions.get().find((item) => item.id === id) ?? null
  }

  disposeOwner(owner: string): void {
    this.contributions.set(this.contributions.get().filter((item) => item.owner !== owner))
  }
}

export const shellsService = new ShellsService()