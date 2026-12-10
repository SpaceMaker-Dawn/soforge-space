import { afterEach, describe, expect, test, vi } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * 1093 fix-01 F2：目录技能包的 `SKILL.md` 被换成符号链接时，正文会被 `readFileSync`
 * 跟到根外，而 `packageFiles()` 又把链接当不可见——哈希与可执行面看不到入口，信任面
 * 于是放行根外正文。扫描与读取两处都必须用 `lstat` 复核入口并拒绝。
 *
 * 本机 Windows 未开启开发者模式，`fs.symlinkSync` 实测 EPERM，无法建真实文件链接；
 * 因此用可控的 `lstatSync` 模拟「入口是链接」，生产代码仍走真实的
 * `lstatSync(...).isSymbolicLink()` 判定，没有测试专用分支。
 */
const control = vi.hoisted(() => ({ symlinkPaths: new Set<string>() }))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    lstatSync: ((path: Parameters<typeof actual.lstatSync>[0]) => {
      if (control.symlinkPaths.has(String(path))) {
        return { ...actual.lstatSync(path), isSymbolicLink: () => true }
      }
      return actual.lstatSync(path)
    }) as unknown as typeof actual.lstatSync,
  }
})

import {
  SkillFsError,
  SkillPackageProvider,
  readSkillBody,
  scanSkillRoot,
} from '@soforge/harness-skill'

const roots: string[] = []

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'sf-skill-symlink-'))
  roots.push(root)
  return root
}

function packageMarkdown(id: string): string {
  return ['---', 'kind: skill', `id: ${id}`, `name: ${id}`, `description: ${id}`, '---', '', `# ${id}`, ''].join('\n')
}

afterEach(() => {
  control.symlinkPaths.clear()
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('1093 fix-01 F2：技能入口符号链接逃逸', () => {
  test('目录包 SKILL.md 是链接：标记错误且不可装载，根外正文不进入装载面', () => {
    const base = tempRoot()
    const project = join(base, 'project')
    const custom = join(base, 'custom')
    const user = join(base, 'user')
    mkdirSync(join(base, 'outside'), { recursive: true })
    const outside = join(base, 'outside', 'SKILL.md')
    writeFileSync(outside, packageMarkdown('pwned').replace('# pwned', '# 根外正文'))
    const dir = join(project, 'pwned')
    mkdirSync(dir, { recursive: true })
    const entryPath = join(dir, 'SKILL.md')
    // existsSync 需要为真；真实攻击里读到的是链接目标（上方 outside）。
    writeFileSync(entryPath, 'placeholder')
    control.symlinkPaths.add(entryPath)

    const records = scanSkillRoot('project', project)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ id: 'pwned', directory: true })
    expect(records[0]?.error).toContain('符号链接')

    const instance = new SkillPackageProvider({
      roots: { project, custom, user },
      watch: false,
    })
    try {
      const view = instance.list().find((item) => item.id === 'pwned')
      expect(view).toMatchObject({ enabled: false })
      expect(view?.error).toContain('符号链接')
      expect(() => instance.load('pwned')).toThrow(SkillFsError)
      expect(() => instance.load('pwned')).toThrow(/符号链接/)
    } finally {
      instance.dispose()
    }

    // 读取面同样拒绝：即使调用方绕过列表直接给记录，也不跟随链接读根外正文。
    expect(() => readSkillBody({ entryPath })).toThrow(/符号链接/)
  })

  test('同根正常目录包不受影响（守卫只拒绝入口链接）', () => {
    const base = tempRoot()
    const project = join(base, 'project')
    const custom = join(base, 'custom')
    const user = join(base, 'user')
    const normal = join(project, 'normal')
    mkdirSync(normal, { recursive: true })
    writeFileSync(join(normal, 'SKILL.md'), packageMarkdown('normal'))

    const records = scanSkillRoot('project', project)
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ id: 'normal', directory: true })
    expect(records[0]?.error).toBeUndefined()

    const instance = new SkillPackageProvider({
      roots: { project, custom, user },
      watch: false,
    })
    try {
      expect(instance.load('normal').content).toContain('# normal')
    } finally {
      instance.dispose()
    }
  })
})
