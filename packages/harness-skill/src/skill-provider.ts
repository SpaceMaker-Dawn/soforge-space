import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, normalize } from 'node:path'
import {
  readSkillBody,
  scanSkillRoot,
  SkillFsError,
  type SkillPackageRecord,
  type SkillPackageSource,
  type SkillRootName,
} from './skill-fs.ts'
import { BUILTIN_SKILL_SPECS, type BuiltinSkillSpec } from './skill-specs.ts'
import { watchSkillRoots, type SkillWatchHandle } from './skill-watch.ts'

/**
 * 1093 I-03（D-03/D-15 定案）：技能包 provider。
 *
 * 可见列表 = 内置声明 ∪ project/custom/user 三类根的磁盘扫描。内置声明仍是回落面
 * （`BUILTIN_SKILL_SPECS` 不删）；目录包是新增的权威载体，装载正文从磁盘读，不写数据库。
 *
 * 信任边界（C 双层）：运行期仍必须经工具管道；目录级信任在这里做——
 * - project 根默认启用；custom/user 根默认关闭，须用户在设置页显式开启；
 * - 含可执行内容（脚本/二进制/可 import 的模块/带执行位/shebang）的包默认不可用，
 *   首次启用必须带当前内容哈希做一次显式确认；同包同哈希不再询问，撤销后必须再确认；
 * - 未确认前 `load()` fail closed，且只在配置根内扫描，任意第三方目录不会进入列表。
 *
 * 信任状态不落数据库：独立 JSON 文件（宿主放在 `userData/skill-packages.json`），
 * 原子写（同目录临时文件 + rename）避免并发写坏。状态文件损坏时回落默认值（fail closed）。
 */

export interface SkillPackageAuditEntry {
  time: string
  client: string
  tool: string
  skillId?: string
  confirmation?: 'allowed' | 'denied'
}

export interface SkillPackageRootInfo {
  source: SkillRootName
  path: string
  enabled: boolean
  editable: boolean
  exists: boolean
}

export interface SkillPackageView {
  id: string
  name: string
  description: string
  source: SkillPackageSource
  path: string
  enabled: boolean
  executable: boolean
  trusted: boolean
  hash: string
  resourceCount: number
  editable: boolean
  error?: string
}

export interface LoadedSkillPackage {
  id: string
  name: string
  source: SkillPackageSource
  path: string
  hash: string
  content: string
}

export interface SkillPackageRoots {
  project: string
  custom: string
  user: string
}

export interface SkillPackageProviderOptions {
  roots: SkillPackageRoots
  /** JSON 状态文件（信任/启停/自定义根）；不传则只使用内存态（测试用） */
  statePath?: string
  audit?(entry: SkillPackageAuditEntry): void
  /** 热更新回调（宿主用于推送 `skill:changed`） */
  onChange?(): void
  /** 默认 true；测试可关掉轮询 */
  watch?: boolean
  builtinSpecs?: readonly BuiltinSkillSpec[]
  now?(): Date
}

interface SkillPackageState {
  version: 1
  roots: {
    project: { enabled: boolean }
    custom: { enabled: boolean; path?: string }
    user: { enabled: boolean; path?: string }
  }
  packages: Record<string, {
    enabled?: boolean
    trustedHash?: string
    trustedAt?: string
  }>
}

const STATE_VERSION = 1

export class SkillPackageProvider {
  readonly #roots: SkillPackageRoots
  readonly #statePath: string | undefined
  readonly #audit: ((entry: SkillPackageAuditEntry) => void) | undefined
  readonly #onChange: (() => void) | undefined
  readonly #builtinSpecs: readonly BuiltinSkillSpec[]
  readonly #now: () => Date
  readonly #watchEnabled: boolean
  #watcher: SkillWatchHandle | undefined
  #state: SkillPackageState

  constructor(options: SkillPackageProviderOptions) {
    this.#roots = options.roots
    this.#statePath = options.statePath
    this.#audit = options.audit
    this.#onChange = options.onChange
    this.#builtinSpecs = options.builtinSpecs ?? BUILTIN_SKILL_SPECS
    this.#now = options.now ?? (() => new Date())
    this.#watchEnabled = options.watch !== false
    this.#state = this.#readState()
    this.#watcher = this.#startWatcher()
  }

  /** 根路径可被用户切换：重开轮询，确保新根内的变更也能触发热更新。 */
  #startWatcher(): SkillWatchHandle | undefined {
    if (!this.#watchEnabled) return undefined
    return watchSkillRoots(
      [this.#roots.project, this.#rootPath('custom'), this.#rootPath('user')],
      () => this.#onChange?.(),
    )
  }

  /** 内置声明 + 三类目录根的并集；按 runtime id 去重（内置优先，随后 project/custom/user）。 */
  list(): SkillPackageView[] {
    const views: SkillPackageView[] = []
    const seen = new Set<string>()
    for (const spec of this.#builtinSpecs) {
      seen.add(spec.skillId)
      views.push(this.#builtinView(spec))
    }
    for (const source of ['project', 'custom', 'user'] as const) {
      for (const record of this.#scan(source)) {
        if (seen.has(record.id)) continue
        seen.add(record.id)
        views.push(this.#decorate(record))
      }
    }
    return views
  }

  roots(): SkillPackageRootInfo[] {
    return (['project', 'custom', 'user'] as const).map((source) => {
      const path = this.#rootPath(source)
      return {
        source,
        path,
        enabled: this.#rootEnabled(source),
        editable: source !== 'project',
        exists: existsSync(path),
      }
    })
  }

  /**
   * 装载正文：必须先通过「根启用 + 包启用 + 可执行包已信任」三道门；
   * 读盘前重算哈希，内容在确认后被改动则按未信任处理（fail closed）。
   */
  load(id: string): LoadedSkillPackage {
    const spec = this.#builtinSpecs.find((item) => item.skillId === id)
    if (spec) {
      return {
        id: spec.skillId,
        name: spec.name,
        source: 'builtin',
        path: `builtin:${spec.skillId}`,
        hash: builtinHash(spec),
        content: builtinBody(spec),
      }
    }
    const record = this.#findDirectoryRecord(id)
    if (!record) throw new SkillFsError('SKILL_NOT_FOUND', `技能不存在：${id}`)
    const view = this.#decorate(record)
    if (view.error) throw new SkillFsError('SKILL_FRONTMATTER_INVALID', view.error)
    if (!view.enabled) {
      if (view.executable && !view.trusted) {
        throw new SkillFsError('SKILL_TRUST_REQUIRED', `技能包 ${id} 含可执行内容，启用前需要信任确认`)
      }
      throw new SkillFsError('SKILL_DISABLED', `技能包 ${id} 未启用`)
    }
    const content = readSkillBody(record)
    return {
      id: record.id,
      name: record.name,
      source: record.source,
      path: record.path,
      hash: record.hash,
      content,
    }
  }

  /** 启用/停用目录包；可执行包未信任时拒绝启用。 */
  setPackageEnabled(id: string, enabled: boolean): SkillPackageView[] {
    const record = this.#findDirectoryRecord(id)
    if (!record) throw new SkillFsError('SKILL_NOT_FOUND', `技能不存在：${id}`)
    if (enabled) {
      if (!this.#rootEnabled(record.source)) {
        throw new SkillFsError('SKILL_DISABLED', '来源根未启用，请先启用该来源')
      }
      if (record.executable && this.#trustedHash(record) !== record.hash) {
        throw new SkillFsError('SKILL_TRUST_REQUIRED', `技能包 ${id} 需要先完成信任确认`)
      }
    }
    const key = stateKey(record)
    this.#state.packages[key] = { ...(this.#state.packages[key] ?? {}), enabled }
    this.#persist()
    return this.list()
  }

  /** 首次启用可执行包时确认信任；哈希必须与当前内容一致，确认后写审计。 */
  confirmTrust(id: string, hash: string): SkillPackageView[] {
    const record = this.#findDirectoryRecord(id)
    if (!record) throw new SkillFsError('SKILL_NOT_FOUND', `技能不存在：${id}`)
    if (!record.executable) return this.list()
    if (hash !== record.hash) {
      throw new SkillFsError('SKILL_TRUST_REQUIRED', '技能包内容已变化，请刷新后重新确认')
    }
    if (!this.#rootEnabled(record.source)) {
      throw new SkillFsError('SKILL_DISABLED', '来源根未启用，请先启用该来源')
    }
    const key = stateKey(record)
    if (this.#state.packages[key]?.trustedHash === hash) return this.list()
    this.#state.packages[key] = {
      ...(this.#state.packages[key] ?? {}),
      trustedHash: hash,
      trustedAt: this.#now().toISOString(),
      enabled: true,
    }
    this.#persist()
    this.#audit?.({
      time: this.#now().toISOString(),
      client: 'desktop',
      tool: 'skills.trust',
      skillId: id,
      confirmation: 'allowed',
    })
    return this.list()
  }

  /** 撤销信任：清掉可信哈希并停用；再次启用必须重新确认。 */
  revokeTrust(id: string): SkillPackageView[] {
    const record = this.#findDirectoryRecord(id)
    if (!record) throw new SkillFsError('SKILL_NOT_FOUND', `技能不存在：${id}`)
    const key = stateKey(record)
    const current = this.#state.packages[key]
    if (!current?.trustedHash) return this.list()
    this.#state.packages[key] = { enabled: false }
    this.#persist()
    this.#audit?.({
      time: this.#now().toISOString(),
      client: 'desktop',
      tool: 'skills.trust',
      skillId: id,
      confirmation: 'denied',
    })
    return this.list()
  }

  /** 启停来源根；custom/user 默认关闭，开启即代表用户显式放行该目录。 */
  setRootEnabled(source: SkillRootName, enabled: boolean): SkillPackageRootInfo[] {
    if (source === 'project') {
      this.#state.roots.project.enabled = enabled
    } else {
      this.#state.roots[source].enabled = enabled
      if (enabled) mkdirSync(this.#rootPath(source), { recursive: true })
    }
    this.#persist()
    return this.roots()
  }

  /** 选择 custom/user 根的真实路径；只接受绝对路径，且只写状态、不扫描根外目录。 */
  setRootPath(source: SkillRootName, path: string): SkillPackageRootInfo[] {
    if (source === 'project') throw new SkillFsError('SKILL_FRONTMATTER_INVALID', 'project 根路径不可修改')
    const candidate = normalize(path)
    if (!isAbsolute(candidate)) throw new SkillFsError('SKILL_FRONTMATTER_INVALID', '技能根必须是绝对路径')
    this.#state.roots[source].path = candidate
    mkdirSync(candidate, { recursive: true })
    this.#persist()
    this.#watcher?.close()
    this.#watcher = this.#startWatcher()
    return this.roots()
  }

  dispose(): void {
    this.#watcher?.close()
  }

  #builtinView(spec: BuiltinSkillSpec): SkillPackageView {
    return {
      id: spec.skillId,
      name: spec.name,
      description: spec.description,
      source: 'builtin',
      path: `builtin:${spec.skillId}`,
      enabled: true,
      executable: false,
      trusted: true,
      hash: builtinHash(spec),
      resourceCount: 0,
      editable: false,
    }
  }

  #decorate(record: SkillPackageRecord): SkillPackageView {
    const rootEnabled = this.#rootEnabled(record.source)
    const state = this.#state.packages[stateKey(record)]
    const trusted = !record.executable || state?.trustedHash === record.hash
    const enabled = !record.error
      && rootEnabled
      && state?.enabled !== false
      && trusted
    return {
      id: record.id,
      name: record.name,
      description: record.description,
      source: record.source,
      path: record.path,
      enabled,
      executable: record.executable,
      trusted,
      hash: record.hash,
      resourceCount: record.resources.length,
      editable: true,
      ...(record.error ? { error: record.error } : {}),
    }
  }

  #scan(source: SkillRootName): SkillPackageRecord[] {
    return scanSkillRoot(source, this.#rootPath(source))
  }

  #findDirectoryRecord(id: string): SkillPackageRecord | undefined {
    for (const source of ['project', 'custom', 'user'] as const) {
      const record = this.#scan(source).find((item) => item.id === id)
      if (record) return record
    }
    return undefined
  }

  #rootEnabled(source: SkillRootName): boolean {
    if (source === 'project') return this.#state.roots.project.enabled
    return this.#state.roots[source].enabled
  }

  #rootPath(source: SkillRootName): string {
    if (source === 'project') return this.#roots.project
    return this.#state.roots[source].path ?? this.#roots[source]
  }

  #trustedHash(record: SkillPackageRecord): string | undefined {
    return this.#state.packages[stateKey(record)]?.trustedHash
  }

  #readState(): SkillPackageState {
    const defaults: SkillPackageState = {
      version: STATE_VERSION,
      roots: {
        project: { enabled: true },
        custom: { enabled: false },
        user: { enabled: false },
      },
      packages: {},
    }
    if (!this.#statePath || !existsSync(this.#statePath)) return defaults
    try {
      const raw = JSON.parse(readFileSync(this.#statePath, 'utf8')) as Partial<SkillPackageState> | null
      if (!raw || typeof raw !== 'object') return defaults
      const roots = raw.roots as Partial<SkillPackageState['roots']> | undefined
      const packages = raw.packages && typeof raw.packages === 'object' ? raw.packages : {}
      return {
        version: STATE_VERSION,
        roots: {
          project: { enabled: roots?.project?.enabled !== false },
          custom: {
            enabled: roots?.custom?.enabled === true,
            ...(typeof roots?.custom?.path === 'string' && isAbsolute(roots.custom.path)
              ? { path: roots.custom.path }
              : {}),
          },
          user: {
            enabled: roots?.user?.enabled === true,
            ...(typeof roots?.user?.path === 'string' && isAbsolute(roots.user.path)
              ? { path: roots.user.path }
              : {}),
          },
        },
        packages,
      }
    } catch {
      // 状态损坏按默认值处理（custom/user 关闭、无信任），宁可多问一次也不放行。
      return defaults
    }
  }

  #persist(): void {
    if (!this.#statePath) return
    mkdirSync(dirname(this.#statePath), { recursive: true })
    const temporary = `${this.#statePath}.${process.pid}.${Date.now()}.tmp`
    writeFileSync(temporary, `${JSON.stringify(this.#state, null, 2)}\n`, { mode: 0o600 })
    renameSync(temporary, this.#statePath)
  }
}

function stateKey(record: Pick<SkillPackageRecord, 'source' | 'id'>): string {
  return `${record.source}:${record.id}`
}

function builtinHash(spec: BuiltinSkillSpec): string {
  return createHash('sha256')
    .update(JSON.stringify({ marker: 'builtin-v1', ...spec }))
    .digest('hex')
}

function builtinBody(spec: BuiltinSkillSpec): string {
  return [
    `# ${spec.name}`,
    '',
    spec.description,
    '',
    `- 绑定工具：${spec.toolId}`,
    `- 参考图：${spec.acceptsReference ? '需要' : '不需要'}`,
    `- 单次产出上限：${spec.maxCount}`,
    `- 智能体可调用：${spec.agentCallable ? '是' : '否'}`,
    '',
    `内置技能由声明提供；磁盘约束文档见 packages/harness-skill/skills/${spec.skillId}/SKILL.md。`,
    '',
  ].join('\n')
}
