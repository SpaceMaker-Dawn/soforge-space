import type { ReactNode } from 'react'
import { DesktopError } from '@client-core'
import { createStore, type Store } from '../store'

export const SLOT_NAMES = [
  'workspace.welcome.actions',
  'workspace.composer.toolbar',
  'workspace.composer.actions',
  'workspace.stageHeader.actions',
  'workspace.generation.actions',
  'workspace.sessionMenu.items',
  'settings.general.rows',
  'account.menu.items',
  'app.overlay',
] as const

export type SlotName = (typeof SLOT_NAMES)[number]

export interface SlotContribution {
  readonly slot: SlotName
  readonly id: string
  readonly order: number
  readonly owner: string
  readonly render: (context: Record<string, unknown>) => ReactNode
}

export interface SlotRegistration {
  slot: SlotName
  id: string
  order?: number
  owner: string
  render: (context: Record<string, unknown>) => ReactNode
}

export interface SettingsSectionContribution {
  readonly id: string
  readonly title: string
  readonly order: number
  readonly owner: string
  readonly render: () => ReactNode
}

export interface SettingsSectionRegistration {
  id: string
  title: string
  order?: number
  owner: string
  render: () => ReactNode
}

type SlotRegistry = Record<string, SlotContribution[]>

function byOrderThenId(left: { order: number; id: string }, right: { order: number; id: string }): number {
  return left.order - right.order || left.id.localeCompare(right.id)
}

/** 槽位贡献注册表；未知槽位、重复 id 与非函数渲染都会被拒绝 */
export class SlotsService {
  private readonly registry: Store<SlotRegistry> = createStore({})
  private readonly sections: Store<SettingsSectionContribution[]> = createStore<SettingsSectionContribution[]>([])
  private readonly renderErrorHandlers = new Set<(owner: string, error: unknown) => void>()

  get store(): Store<SlotRegistry> {
    return this.registry
  }

  get sectionsStore(): Store<SettingsSectionContribution[]> {
    return this.sections
  }

  onRenderError(handler: (owner: string, error: unknown) => void): () => void {
    this.renderErrorHandlers.add(handler)
    return () => {
      this.renderErrorHandlers.delete(handler)
    }
  }

  register(input: SlotRegistration): () => void {
    if (!(SLOT_NAMES as readonly string[]).includes(input.slot)) {
      throw new DesktopError('plugin-invalid', `未知槽位：${input.slot}`)
    }
    if (!input.id || typeof input.render !== 'function') {
      throw new DesktopError('plugin-invalid', '槽位贡献缺少 id 或 render')
    }
    const current = this.registry.get()[input.slot] ?? []
    if (current.some((item) => item.id === input.id)) {
      throw new DesktopError('plugin-invalid', `槽位 ${input.slot} 已存在 id ${input.id}`)
    }
    const contribution: SlotContribution = {
      slot: input.slot,
      id: input.id,
      order: Number.isFinite(input.order) ? Number(input.order) : 0,
      owner: input.owner,
      render: input.render,
    }
    this.registry.set({
      ...this.registry.get(),
      [input.slot]: [...current, contribution].sort(byOrderThenId),
    })
    return () => this.unregister(input.slot, input.id)
  }

  registerSettings(input: SettingsSectionRegistration): () => void {
    if (!input.id || !input.title || typeof input.render !== 'function') {
      throw new DesktopError('plugin-invalid', '设置分区缺少 id、title 或 render')
    }
    if (this.sections.get().some((item) => item.id === input.id)) {
      throw new DesktopError('plugin-invalid', `设置分区已存在 id ${input.id}`)
    }
    const contribution: SettingsSectionContribution = {
      id: input.id,
      title: input.title,
      order: Number.isFinite(input.order) ? Number(input.order) : 0,
      owner: input.owner,
      render: input.render,
    }
    this.sections.set([...this.sections.get(), contribution].sort(byOrderThenId))
    return () => {
      this.sections.set(this.sections.get().filter((item) => item.id !== input.id))
    }
  }

  list(slot: SlotName): readonly SlotContribution[] {
    return this.registry.get()[slot] ?? []
  }

  settingsList(): readonly SettingsSectionContribution[] {
    return this.sections.get()
  }

  disposeOwner(owner: string): void {
    const next: SlotRegistry = {}
    for (const [slot, items] of Object.entries(this.registry.get())) {
      next[slot] = items.filter((item) => item.owner !== owner)
    }
    this.registry.set(next)
    this.sections.set(this.sections.get().filter((item) => item.owner !== owner))
  }

  reportRenderError(owner: string, error: unknown): void {
    for (const handler of [...this.renderErrorHandlers]) handler(owner, error)
  }

  private unregister(slot: SlotName, id: string): void {
    this.registry.set({
      ...this.registry.get(),
      [slot]: (this.registry.get()[slot] ?? []).filter((item) => item.id !== id),
    })
  }
}

export const slotsService = new SlotsService()