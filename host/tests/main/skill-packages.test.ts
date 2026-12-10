import { afterEach, describe, expect, test } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  SkillFsError,
  SkillPackageProvider,
  builtinSkillSpecOf,
  watchSkillRoots,
  type SkillPackageAuditEntry,
} from '@soforge/harness-skill'

/**
 * 1093 I-03：技能目录扫描、信任面与热更新的定向用例。
 *
 * - 三类根默认开关：project 开、custom/user 关；
 * - 含可执行内容的包首次启用必须确认当前内容哈希，同哈希不重复审计，撤销后须再确认；
 * - frontmatter 键闭集/正文 128 KiB 上限 fail closed；
 * - `watchFile` 轮询能发现新增文件（不引入 chokidar）。
 */

const roots: string[] = []

function tempRoot(label = 'sf-skill-packages'): string {
  const root = mkdtempSync(join(tmpdir(), `${label}-`))
  roots.push(root)
  return root
}

function packageMarkdown(
  id: string,
  options: { name?: string; extra?: string; body?: string } = {},
): string {
  const name = options.name ?? id
  return [
    '---',
    'kind: skill',
    `id: ${id}`,
    `name: ${name}`,
    `description: ${name} 描述`,
    ...(options.extra ? [options.extra] : []),
    '---',
    '',
    options.body ?? `# ${name}`,
    '',
  ].join('\n')
}

function writePackage(
  root: string,
  id: string,
  options: { files?: Record<string, string>; body?: string; extra?: string } = {},
): string {
  const dir = join(root, id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'SKILL.md'), packageMarkdown(id, options))
  for (const [name, content] of Object.entries(options.files ?? {})) {
    writeFileSync(join(dir, name), content)
  }
  return dir
}

function provider(options: {
  project: string
  custom: string
  user: string
  statePath?: string
  audit?: (entry: SkillPackageAuditEntry) => void
}): SkillPackageProvider {
  return new SkillPackageProvider({
    roots: { project: options.project, custom: options.custom, user: options.user },
    ...(options.statePath ? { statePath: options.statePath } : {}),
    ...(options.audit ? { audit: options.audit } : {}),
    watch: false,
  })
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('1093 I-03：三类根扫描与默认开关', () => {
  test('内置 ∪ project/custom/user；custom/user 默认关闭，开启后才进可用集合', () => {
    const base = tempRoot()
    const project = join(base, 'project')
    const custom = join(base, 'custom')
    const user = join(base, 'user')
    mkdirSync(custom, { recursive: true })
    mkdirSync(user, { recursive: true })
    writePackage(project, 'project-demo')
    writePackage(custom, 'custom-demo')
    writePackage(user, 'user-demo')
    writeFileSync(join(user, 'flat-note.md'), packageMarkdown('flat-note'))

    const instance = provider({ project, custom, user })
    const list = instance.list()
    const byId = new Map(list.map((item) => [item.id, item]))

    expect(byId.get('t2i')?.source).toBe('builtin')
    expect(byId.get('project-demo')).toMatchObject({ source: 'project', enabled: true })
    expect(byId.get('custom-demo')).toMatchObject({ source: 'custom', enabled: false })
    expect(byId.get('user-demo')).toMatchObject({ source: 'user', enabled: false })
    expect(byId.get('flat-note')).toMatchObject({ source: 'user', enabled: false })

    expect(instance.roots()).toEqual([
      expect.objectContaining({ source: 'project', path: project, enabled: true, editable: false }),
      expect.objectContaining({ source: 'custom', path: custom, enabled: false, editable: true }),
      expect.objectContaining({ source: 'user', path: user, enabled: false, editable: true }),
    ])

    instance.setRootEnabled('custom', true)
    expect(instance.list().find((item) => item.id === 'custom-demo')?.enabled).toBe(true)
    expect(instance.list().find((item) => item.id === 'user-demo')?.enabled).toBe(false)
    instance.dispose()
  })

  test('同 id 多来源去重：内置优先，其后 project/custom/user', () => {
    const base = tempRoot()
    const project = join(base, 'project')
    const custom = join(base, 'custom')
    const user = join(base, 'user')
    mkdirSync(custom, { recursive: true })
    mkdirSync(user, { recursive: true })
    writePackage(project, 't2i', { name: '磁盘 t2i' })
    writePackage(custom, 'shared')
    writePackage(user, 'shared')

    const instance = provider({ project, custom, user })
    const t2i = instance.list().filter((item) => item.id === 't2i')
    const shared = instance.list().filter((item) => item.id === 'shared')
    expect(t2i).toHaveLength(1)
    expect(t2i[0]?.source).toBe('builtin')
    expect(shared).toHaveLength(1)
    expect(shared[0]?.source).toBe('custom')
    instance.dispose()
  })

  test('frontmatter 未知键 fail closed：列表可见但带错误，装载被拒', () => {
    const base = tempRoot()
    const project = join(base, 'project')
    writePackage(project, 'bad-key', { extra: 'unknownKey: value' })
    const instance = provider({
      project,
      custom: join(base, 'custom'),
      user: join(base, 'user'),
    })
    const item = instance.list().find((entry) => entry.id === 'bad-key')
    expect(item).toMatchObject({ executable: false, enabled: false })
    expect(item?.error).toContain('unknownKey')
    expect(() => instance.load('bad-key')).toThrow(SkillFsError)
    instance.dispose()
  })

  test('archive 仍不可被智能体调用', () => {
    expect(builtinSkillSpecOf('archive')?.agentCallable).toBe(false)
  })
})

describe('1093 I-03：可执行内容的信任确认', () => {
  test('首次启用需确认当前哈希；同哈希不重复询问；内容变化与撤销后须再确认', () => {
    const base = tempRoot()
    const project = join(base, 'project')
    const dir = writePackage(project, 'danger', { files: { 'run.py': 'print("hi")\n' } })
    const audit: SkillPackageAuditEntry[] = []
    const instance = provider({
      project,
      custom: join(base, 'custom'),
      user: join(base, 'user'),
      audit: (entry) => audit.push(entry),
    })

    const before = instance.list().find((entry) => entry.id === 'danger')
    expect(before).toMatchObject({ executable: true, trusted: false, enabled: false })
    expect(() => instance.load('danger')).toThrow(/信任确认/)
    expect(() => instance.setPackageEnabled('danger', true)).toThrow(/信任确认/)

    instance.confirmTrust('danger', before!.hash)
    const trusted = instance.list().find((entry) => entry.id === 'danger')
    expect(trusted).toMatchObject({ executable: true, trusted: true, enabled: true })
    expect(audit).toEqual([
      expect.objectContaining({ tool: 'skills.trust', skillId: 'danger', confirmation: 'allowed' }),
    ])
    expect(instance.load('danger').content).toContain('# danger')

    // 同包同哈希：不再写第二条确认审计
    instance.confirmTrust('danger', before!.hash)
    expect(audit).toHaveLength(1)

    // 内容变化：旧哈希失效，回到未信任
    writeFileSync(join(dir, 'run.py'), 'print("changed")\n')
    const changed = instance.list().find((entry) => entry.id === 'danger')
    expect(changed?.hash).not.toBe(before!.hash)
    expect(changed).toMatchObject({ trusted: false, enabled: false })
    expect(() => instance.confirmTrust('danger', before!.hash)).toThrow(/内容已变化/)
    expect(() => instance.load('danger')).toThrow(/信任确认/)

    // 撤销：清信任并停用，再次确认写第二条 allowed 审计
    instance.confirmTrust('danger', changed!.hash)
    instance.revokeTrust('danger')
    expect(audit.at(-1)).toMatchObject({ confirmation: 'denied', skillId: 'danger' })
    expect(instance.list().find((entry) => entry.id === 'danger')).toMatchObject({
      trusted: false,
      enabled: false,
    })
    instance.confirmTrust('danger', changed!.hash)
    // beforeHash 确认 + changedHash 确认 + 撤销后再确认 = 3 条 allowed
    expect(audit.filter((entry) => entry.confirmation === 'allowed')).toHaveLength(3)
    instance.dispose()
  })

  test('信任状态落独立 JSON（版本/根开关/包哈希），不写数据库', () => {
    const base = tempRoot()
    const project = join(base, 'project')
    writePackage(project, 'danger', { files: { 'index.js': 'export default 1\n' } })
    const statePath = join(base, 'userData', 'skill-packages.json')
    const first = provider({
      project,
      custom: join(base, 'custom'),
      user: join(base, 'user'),
      statePath,
    })
    const target = first.list().find((entry) => entry.id === 'danger')!
    first.confirmTrust('danger', target.hash)
    first.setRootEnabled('custom', true)
    first.dispose()

    const state = JSON.parse(readFileSync(statePath, 'utf8'))
    expect(state).toMatchObject({
      version: 1,
      roots: {
        project: { enabled: true },
        custom: { enabled: true },
        user: { enabled: false },
      },
      packages: {
        'project:danger': { enabled: true, trustedHash: target.hash },
      },
    })
    expect(state.packages['project:danger'].trustedAt).toEqual(expect.any(String))
    expect(existsSync(statePath)).toBe(true)

    const second = provider({
      project,
      custom: join(base, 'custom'),
      user: join(base, 'user'),
      statePath,
    })
    expect(second.list().find((entry) => entry.id === 'danger')).toMatchObject({
      trusted: true,
      enabled: true,
    })
    second.dispose()
  })
})

describe('1093 I-03：正文上限与热更新', () => {
  test('正文超过 128 KiB 抛 SKILL_BODY_TOO_LARGE', () => {
    const base = tempRoot()
    const project = join(base, 'project')
    writePackage(project, 'huge', { body: 'x'.repeat(128 * 1024 + 1) })
    const instance = provider({
      project,
      custom: join(base, 'custom'),
      user: join(base, 'user'),
    })
    try {
      instance.load('huge')
      throw new Error('应当拒绝超大正文')
    } catch (error) {
      expect(error).toBeInstanceOf(SkillFsError)
      expect((error as SkillFsError).code).toBe('SKILL_BODY_TOO_LARGE')
    }
    instance.dispose()
  })

  test('watchFile 轮询发现新增/修改文件并去抖回调一次', async () => {
    const root = tempRoot('sf-skill-watch')
    writeFileSync(join(root, 'first.md'), packageMarkdown('first'))
    const changes: number[] = []
    const watcher = watchSkillRoots([root], () => changes.push(Date.now()), {
      interval: 20,
      scanInterval: 30,
      debounceMs: 10,
    })
    try {
      await new Promise((resolve) => setTimeout(resolve, 60))
      writeFileSync(join(root, 'second.md'), packageMarkdown('second'))
      const deadline = Date.now() + 2500
      while (changes.length === 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      expect(changes.length).toBeGreaterThan(0)
    } finally {
      watcher.close()
    }
  })

  test('切换 custom 根后，新根内的文件变更仍触发热更新', async () => {
    const base = tempRoot('sf-skill-root-switch')
    const project = join(base, 'project')
    const custom = join(base, 'custom')
    const user = join(base, 'user')
    const next = join(base, 'next')
    for (const dir of [project, custom, user]) mkdirSync(dir, { recursive: true })
    const changes: number[] = []
    const instance = new SkillPackageProvider({
      roots: { project, custom, user },
      onChange: () => changes.push(Date.now()),
    })
    try {
      instance.setRootPath('custom', next)
      await new Promise((resolve) => setTimeout(resolve, 60))
      writeFileSync(join(next, 'changed.md'), packageMarkdown('changed'))
      const deadline = Date.now() + 3000
      while (changes.length === 0 && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      expect(changes.length).toBeGreaterThan(0)
    } finally {
      instance.dispose()
    }
  })
})
