import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { SkillPackageDescriptor, SkillRootDescriptor } from '@desktop/shared/ipc'
import { SkillPackagesSection, rootPathHint } from '@/components/settings/SkillPackagesSection'
import * as services from '@/services/desktop'

/**
 * 1093 I-03 / FE-07：技能包来源分区的 DOM 契约。
 *
 * 覆盖来源分组、启停、信任确认弹窗、取消不变、同包同哈希不再弹、撤销后再弹；
 * 同时校验负判据：技能页不展示 `Bearer` 或 ≥24 位 base64/hex 串（哈希只露 8 位前缀）。
 */

const state = vi.hoisted(() => ({
  packages: [] as SkillPackageDescriptor[],
  roots: [] as SkillRootDescriptor[],
}))

vi.mock('@/services/desktop', () => ({
  listSkillPackages: vi.fn(async () => state.packages),
  listSkillRoots: vi.fn(async () => state.roots),
  setSkillRoot: vi.fn(async (_userId: string, source: string, patch: { enabled?: boolean; path?: string }) => {
    state.roots = state.roots.map((root) =>
      root.source === source
        ? { ...root, ...(patch.enabled === undefined ? {} : { enabled: patch.enabled }), ...(patch.path ? { path: patch.path } : {}) }
        : root,
    )
    return state.roots
  }),
  pickSkillRoot: vi.fn(async () => null),
  setSkillPackageEnabled: vi.fn(async (_userId: string, id: string, enabled: boolean) => {
    state.packages = state.packages.map((item) => (item.id === id ? { ...item, enabled } : item))
    return state.packages
  }),
  confirmSkillTrust: vi.fn(async (_userId: string, id: string, hash: string) => {
    state.packages = state.packages.map((item) =>
      item.id === id ? { ...item, trusted: true, enabled: true, hash } : item,
    )
    return state.packages
  }),
  revokeSkillTrust: vi.fn(async (_userId: string, id: string) => {
    state.packages = state.packages.map((item) =>
      item.id === id ? { ...item, trusted: false, enabled: false } : item,
    )
    return state.packages
  }),
  onSkillChanged: vi.fn(() => () => undefined),
}))

const HASH = '0123456789abcdef'.repeat(4)
const ROOTS: SkillRootDescriptor[] = [
  { source: 'project', path: '/skills/project', enabled: true, editable: false, exists: true },
  { source: 'custom', path: '/skills/custom', enabled: false, editable: true, exists: true },
  { source: 'user', path: '/skills/user', enabled: false, editable: true, exists: true },
]

function basePackages(): SkillPackageDescriptor[] {
  return [
    {
      id: 't2i',
      name: '文生图',
      description: '内置',
      source: 'builtin',
      path: '',
      enabled: true,
      executable: false,
      trusted: true,
      hash: 'b'.repeat(64),
      resourceCount: 0,
      editable: false,
    },
    {
      id: 'plain',
      name: '普通技能',
      description: '无脚本',
      source: 'project',
      path: '/skills/project/plain',
      enabled: true,
      executable: false,
      trusted: true,
      hash: 'c'.repeat(64),
      resourceCount: 1,
      editable: true,
    },
    {
      id: 'danger',
      name: '含脚本技能',
      description: '有 run.py',
      source: 'project',
      path: '/skills/project/danger',
      enabled: false,
      executable: true,
      trusted: false,
      hash: HASH,
      resourceCount: 3,
      editable: true,
    },
    {
      id: 'custom-a',
      name: '自定义技能',
      description: '目录来源',
      source: 'custom',
      path: '/skills/custom/custom-a',
      enabled: false,
      executable: false,
      trusted: true,
      hash: 'd'.repeat(64),
      resourceCount: 0,
      editable: true,
    },
  ]
}

beforeEach(() => {
  state.packages = basePackages()
  state.roots = ROOTS.map((root) => ({ ...root }))
})

describe('SkillPackagesSection', () => {
  test('四类来源分组但内置不重复展示；custom/user 默认关闭可见且不报错', async () => {
    render(<SkillPackagesSection userId="user-1" query="" />)

    expect(await screen.findByTestId('skill-source-project')).toBeInTheDocument()
    expect(screen.getByTestId('skill-source-custom')).toBeInTheDocument()
    expect(screen.queryByTestId('skill-source-user')).not.toBeInTheDocument()
    // 内置源由既有内置分组承担，新分区不重复列出
    expect(screen.queryByTestId('skill-package-builtin-t2i')).not.toBeInTheDocument()
    expect(screen.queryByTestId('skill-package-project-plain')).toBeInTheDocument()
    expect(screen.getByTestId('skill-root-path-project')).toHaveTextContent('/skills/project')
    expect(screen.getByTestId('skill-root-toggle-custom')).toHaveAttribute('aria-checked', 'false')
  })

  /**
   * 1096 第 5 轮轻①（与 N3-02 同红线）：设置页的技能根目录不得把本机绝对路径铺成可见文本/`title`
   * （DOM 属性可被采集）。三条根路径改显层级提示：主目录前缀折成 `~/`，认不出主目录的只留末两级。
   */
  test('轻①：技能根路径只显层级提示，主目录绝对路径不进 DOM', async () => {
    state.roots = state.roots.map((root) =>
      root.source === 'project'
        ? { ...root, path: 'C:\\Users\\artist\\.soforge\\skills\\project' }
        : root.source === 'custom'
          ? { ...root, path: '/home/artist/.soforge/skills/custom' }
          : root,
    )
    render(<SkillPackagesSection userId="user-1" query="" />)
    const chip = await screen.findByTestId('skill-root-path-project')
    expect(chip.textContent).toBe('~/.soforge/skills/project')
    expect(screen.getByTestId('skill-root-path-custom').textContent).toBe('~/.soforge/skills/custom')
    expect(document.body.innerHTML).not.toContain('C:\\Users\\artist')
    expect(document.body.innerHTML).not.toContain('/home/artist')
    // 纯函数面把三条口径钉住：主目录折 `~/`、认不出主目录只留末两级、空值不留空标题
    expect(rootPathHint('D:\\weird\\skills')).toBe('…/weird/skills')
    expect(rootPathHint('/opt/soforge/skills/user')).toBe('…/skills/user')
    expect(rootPathHint(undefined)).toBe('')
  })

  test('启停非可执行包直接走 setSkillPackageEnabled，不弹信任框', async () => {
    const user = userEvent.setup()
    render(<SkillPackagesSection userId="user-1" query="" />)
    const toggle = await screen.findByTestId('skill-package-switch-project-plain')

    await user.click(toggle)
    await waitFor(() =>
      expect(vi.mocked(services.setSkillPackageEnabled)).toHaveBeenCalledWith('user-1', 'plain', false),
    )
    await waitFor(() =>
      expect(screen.getByTestId('skill-package-switch-project-plain')).toHaveAttribute('aria-checked', 'false'),
    )
    expect(screen.queryByTestId('skill-trust-dialog')).not.toBeInTheDocument()
  })

  test('未信任的可执行包首次启用弹一次；取消后开关与列表不变', async () => {
    const user = userEvent.setup()
    render(<SkillPackagesSection userId="user-1" query="" />)
    const toggle = await screen.findByTestId('skill-package-switch-project-danger')

    await user.click(toggle)
    expect(await screen.findByTestId('skill-trust-dialog')).toBeInTheDocument()
    expect(screen.getByTestId('skill-trust-dialog')).toHaveTextContent('/skills/project/danger')
    expect(screen.getByTestId('skill-trust-dialog')).toHaveTextContent('01234567')
    expect(screen.getByTestId('skill-trust-dialog')).not.toHaveTextContent(HASH)
    expect(services.confirmSkillTrust).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByTestId('skill-trust-dialog')).not.toBeInTheDocument())
    expect(screen.getByTestId('skill-package-switch-project-danger')).toHaveAttribute('aria-checked', 'false')
    expect(services.confirmSkillTrust).not.toHaveBeenCalled()
    expect(services.setSkillPackageEnabled).not.toHaveBeenCalled()
    expect(screen.getByText('未信任')).toBeVisible()
  })

  test('确认后同包同哈希不再弹；撤销信任后再启用重新弹', async () => {
    const user = userEvent.setup()
    render(<SkillPackagesSection userId="user-1" query="" />)

    await user.click(await screen.findByTestId('skill-package-switch-project-danger'))
    await screen.findByTestId('skill-trust-dialog')
    await user.click(screen.getByRole('button', { name: '信任并启用' }))
    await waitFor(() => expect(screen.queryByTestId('skill-trust-dialog')).not.toBeInTheDocument())
    expect(services.confirmSkillTrust).toHaveBeenCalledWith('user-1', 'danger', HASH)
    expect(screen.getByTestId('skill-package-switch-project-danger')).toHaveAttribute('aria-checked', 'true')

    // 已信任：再次启停不弹确认
    await user.click(screen.getByTestId('skill-package-switch-project-danger'))
    await waitFor(() =>
      expect(screen.getByTestId('skill-package-switch-project-danger')).toHaveAttribute('aria-checked', 'false'),
    )
    await user.click(screen.getByTestId('skill-package-switch-project-danger'))
    await waitFor(() =>
      expect(screen.getByTestId('skill-package-switch-project-danger')).toHaveAttribute('aria-checked', 'true'),
    )
    expect(screen.queryByTestId('skill-trust-dialog')).not.toBeInTheDocument()

    // 撤销后回到未信任，再启用须重新确认
    await user.click(screen.getByTestId('skill-package-revoke-project-danger'))
    await waitFor(() =>
      expect(screen.queryByTestId('skill-package-revoke-project-danger')).not.toBeInTheDocument(),
    )
    expect(screen.getByTestId('skill-package-switch-project-danger')).toHaveAttribute('aria-checked', 'false')
    await user.click(screen.getByTestId('skill-package-switch-project-danger'))
    expect(await screen.findByTestId('skill-trust-dialog')).toBeInTheDocument()
  })

  test('负判据：技能分区不出现 Bearer 或 ≥24 位 base64/hex 串', async () => {
    render(<SkillPackagesSection userId="user-1" query="" />)
    const section = await screen.findByTestId('skill-packages-section')
    const text = section.textContent ?? ''
    expect(text).not.toMatch(/Bearer/)
    expect(text).not.toMatch(/[A-Za-z0-9+/]{24,}={0,2}/)
  })
})
