import type {
  CustomSkillRecord,
  SkillConfig,
  WorkspaceModeId,
} from '@spaceforge/harness-domain'
import { DesktopError } from '../errors'
import {
  builtinSkillDefaults,
  composeSkillEntries,
  customSkillById,
  enabledEntriesWithFallback,
  mergeBuiltinSkillRows,
  upsertCustomSkill,
  type SkillEntry,
  type SkillSettings,
} from '../domain/skill'
import type { Clock } from '../ports/clock'
import type { SessionRepository } from '../ports/session-repository'
import { createStateSubject } from './state'

export interface SkillServiceState {
  ownerId: string | null
  settings: Record<string, SkillSettings>
  customs: CustomSkillRecord[]
  ready: boolean
}

interface SkillServiceDeps {
  repo: SessionRepository
  clock: Clock
}

/** 技能用例：内置默认值、自定义技能与账号维度的单次装载 */
export class SkillService {
  private ownerId: string | null = null
  private settings: Record<string, SkillSettings> = builtinSkillDefaults()
  private customs: CustomSkillRecord[] = []
  private ready = false
  private loadToken = 0
  private loading: { userId: string; promise: Promise<void> } | null = null
  private readonly subject

  constructor(private readonly deps: SkillServiceDeps) {
    this.subject = createStateSubject<SkillServiceState>(() => this.snapshot())
  }

  getState(): SkillServiceState {
    return this.subject.getState()
  }

  subscribe(listener: (state: SkillServiceState) => void): () => void {
    return this.subject.subscribe(listener)
  }

  private snapshot(): SkillServiceState {
    return {
      ownerId: this.ownerId,
      settings: { ...this.settings },
      customs: [...this.customs],
      ready: this.ready,
    }
  }

  load(userId: string): Promise<void> {
    if (this.ready && this.ownerId === userId) return Promise.resolve()
    if (this.loading && this.loading.userId === userId) return this.loading.promise
    const promise = this.performLoad(userId).finally(() => {
      if (this.loading?.promise === promise) this.loading = null
    })
    this.loading = { userId, promise }
    return promise
  }

  private async performLoad(userId: string): Promise<void> {
    const token = ++this.loadToken
    this.ownerId = userId
    this.settings = builtinSkillDefaults()
    this.customs = []
    this.ready = false
    this.subject.publish()
    const [rows, customs] = await Promise.all([
      this.deps.repo.listSkills(userId),
      this.deps.repo.listCustomSkills(userId),
    ])
    if (token !== this.loadToken) return
    this.settings = mergeBuiltinSkillRows(rows)
    this.customs = customs
    this.ready = true
    this.subject.publish()
  }

  private assertOwner(userId: string): void {
    if (!this.ownerId || this.ownerId !== userId) {
      throw new DesktopError('session-owner-mismatch', '技能配置不属于当前账号')
    }
  }

  settingOf(id: WorkspaceModeId): SkillSettings | null {
    return this.settings[id] ?? null
  }

  entries(): SkillEntry[] {
    return composeSkillEntries(this.settings, this.customs)
  }

  enabledEntries(): SkillEntry[] {
    return enabledEntriesWithFallback(this.entries())
  }

  customById(id: WorkspaceModeId): CustomSkillRecord | null {
    return customSkillById(this.customs, id)
  }

  async saveSettings(
    userId: string,
    id: WorkspaceModeId,
    patch: Partial<SkillSettings>,
  ): Promise<void> {
    this.assertOwner(userId)
    const current = this.settings[id] ?? { enabled: true, prompt: '', negativePrompt: '' }
    const next: SkillSettings = { ...current, ...patch }
    this.settings = { ...this.settings, [id]: next }
    this.subject.publish()
    const config: SkillConfig = {
      skillId: id,
      enabled: next.enabled,
      prompt: next.prompt,
      negativePrompt: next.negativePrompt,
      archive: next.archive,
      updatedAt: this.deps.clock.now(),
    }
    await this.deps.repo.putSkill(userId, config)
  }

  async saveCustom(userId: string, record: CustomSkillRecord): Promise<CustomSkillRecord> {
    this.assertOwner(userId)
    const next: CustomSkillRecord = { ...record, updatedAt: this.deps.clock.now() }
    await this.deps.repo.putCustomSkill(userId, next)
    this.customs = upsertCustomSkill(this.customs, next)
    this.subject.publish()
    return next
  }

  async removeCustom(userId: string, skillId: WorkspaceModeId): Promise<void> {
    this.assertOwner(userId)
    await this.deps.repo.deleteCustomSkill(userId, skillId)
    this.customs = this.customs.filter((item) => item.skillId !== skillId)
    const { [skillId]: _removed, ...rest } = this.settings
    this.settings = rest
    this.subject.publish()
  }

  reset(): void {
    this.loadToken += 1
    this.loading = null
    this.ownerId = null
    this.settings = builtinSkillDefaults()
    this.customs = []
    this.ready = false
    this.subject.publish()
  }
}
