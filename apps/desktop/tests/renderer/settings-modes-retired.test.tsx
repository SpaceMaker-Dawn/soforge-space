import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { SettingsScreen } from '@/components/SettingsScreen'

/**
 * 1093 I-06：设置页的「模式管理」整页退场（FE-04）。
 *
 * - 六语导航里不再出现模式管理项，页面不渲染该面板；
 * - 搜索「档位」无命中，给出空态而不是死链；
 * - 源码不再引用已删的 `SettingsModesPanel`。
 */

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const LOCALES = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'de-DE']

function readDesktop(locale: string): { settings?: { modes?: unknown } } {
  return JSON.parse(
    readFileSync(join(ROOT, `apps/desktop/src/renderer/src/locales/${locale}/desktop.json`), 'utf8'),
  ) as { settings?: { modes?: unknown } }
}

function renderSettings() {
  return render(
    <SettingsScreen
      initialSection="general"
      info={null}
      sessionCount={3}
      archivedCount={1}
      storageLabel="LOCAL"
      onClose={vi.fn()}
      onLogout={vi.fn()}
      onSection={vi.fn()}
    />,
  )
}

describe('1093 I-06 设置页：模式管理导航与面板退场', () => {
  test('六语 `settings.modes` 词条段已删除', () => {
    for (const locale of LOCALES) {
      expect(readDesktop(locale).settings?.modes, `${locale} 仍有 settings.modes`).toBeUndefined()
    }
  })

  test('导航无模式管理项；搜索「档位」无命中', async () => {
    const user = userEvent.setup()
    const { container } = renderSettings()
    const nav = container.querySelector('.settings-nav')
    expect(nav).not.toBeNull()
    expect(screen.queryByRole('button', { name: /模式管理|Mode management/ })).toBeNull()

    const search = screen.getByRole('searchbox')
    await user.type(search, '档位')
    expect(container.querySelector('.settings-search-empty')).not.toBeNull()
    expect(container.querySelectorAll('.settings-nav-item')).toHaveLength(0)
  })

  test('SettingsScreen 不再引用 SettingsModesPanel；文件已删除', () => {
    const screenSource = readFileSync(
      join(ROOT, 'apps/desktop/src/renderer/src/components/SettingsScreen.tsx'),
      'utf8',
    )
    expect(screenSource).not.toContain('SettingsModesPanel')
    expect(screenSource).not.toMatch(/id:\s*'modes'/)
    expect(existsSync(join(ROOT, 'apps/desktop/src/renderer/src/components/settings/SettingsModesPanel.tsx'))).toBe(false)
  })
})
