import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, test, vi } from 'vitest'

/**
 * 1094 会话态可扩展轮 · C-17 ① 的设置面半边 + C-18 的设置面文案 + 帧 17 的存储形状。
 *
 * 判定对象：设置页「本工作区默认会话态」下拉的**选项枚数与选项文本**。C-17 问的是「只在注册表
 * 追加一条假形态，这里是否自动多一项」，所以选项枚数与 `defaultableComposerModes()` 复算相等，
 * 而不是点名 `['分析模式', '创作模式']`——点名数组在注入时会假绿（新形态多出来了却没人报警）。
 *
 * 绕开的面（写清楚，避免被当成真桥覆盖）：`@/services/prefs` 换成内存替身——jsdom 无桌面桥时
 * `readLastWorkspace` 取不到工作区，整节会因 `defaultLayer.workspaceId` 为空而不渲染，被测面直接消失；
 * `listWorkspaces` 无桥即抛，面板按帧 17 的降级支显作用域占位。被替身化的只有取数，
 * 选项源、生效链复算与写盘形状都仍是生产代码。
 */

const NAMESPACE = 'spaceforge.agentRunContext'
const WORKSPACE_ID = 'ws-dom-1'

const fakes = vi.hoisted(() => {
  const values = new Map<string, Record<string, unknown>>()
  return {
    values,
    prefsService: {
      pluginValues(pluginId: string): Record<string, unknown> {
        return { ...(values.get(pluginId) ?? {}) }
      },
      readPluginValue(pluginId: string, key: string): unknown {
        return values.get(pluginId)?.[key]
      },
      writePluginValue(pluginId: string, key: string, value: unknown): void {
        const next = { ...(values.get(pluginId) ?? {}) }
        if (value === undefined) delete next[key]
        else next[key] = value
        values.set(pluginId, next)
      },
    },
  }
})

vi.mock('@/services/prefs', () => ({
  prefsService: fakes.prefsService,
  readLastWorkspace: () => 'ws-dom-1',
  writeLastWorkspace: () => {},
}))

vi.mock('@/services/desktop', () => ({
  listWorkspaces: async () => {
    throw new Error('无桥：工作区名单取不到')
  },
}))

import { SettingsAgentsPanel } from '@/components/settings/SettingsAgentsPanel'
import { defaultableComposerModes } from '@/workspace/composerMode'
import { resolveEffectiveMode, writeWorkspaceDefaultMode } from '@/services/agent-context-prefs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const PANEL = join(ROOT, 'apps/desktop/src/renderer/src/components/settings/SettingsAgentsPanel.tsx')
const ZH_DESKTOP = join(ROOT, 'apps/desktop/src/renderer/src/locales/zh-CN/desktop.json')

/** 按注册表行的 `labelKey` 现取 zh-CN 词条（期望值由表推导，不在测试里手抄形态名） */
function termOf(key: string): string {
  const json = JSON.parse(readFileSync(ZH_DESKTOP, 'utf8')) as Record<string, unknown>
  let current: unknown = json
  for (const segment of key.split('.')) {
    if (!current || typeof current !== 'object') return ''
    current = (current as Record<string, unknown>)[segment]
  }
  return typeof current === 'string' ? current : ''
}

beforeEach(() => {
  fakes.values.clear()
})

describe('1094 C-17 ①/C-18：设置页默认会话态下拉由注册表驱动（挂载态）', () => {
  test('选项枚数与行序＝注册表 defaultable 项；文本全是词条（无枚举字面量、无裸键名）', async () => {
    const user = userEvent.setup()
    const { container } = render(<SettingsAgentsPanel />)
    const trigger = await screen.findByRole('combobox', { name: '默认会话态' })
    await user.click(trigger)
    const listbox = await screen.findByRole('listbox')
    const options = Array.from(listbox.querySelectorAll('[role="option"]'))
    const expected = defaultableComposerModes()
    // 判定对象：下拉里的 `<option>` 枚数与文案。枚数按表复算——C-17 注入假形态时这里自动 +1。
    // 何时必须变：只有 UiSelect 改了选项 DOM 结构才允许换成别的取法，不得改成点名两项的字面量。
    expect(options).toHaveLength(expected.length)
    const labels = options.map((node) => node.textContent ?? '')
    const expectedLabels = expected.map((row) => termOf(row.labelKey))
    // 词条缺项要在这里红，而不是让下拉显出裸键名（注入假形态而不补六语时即此症状）
    for (const [index, row] of expected.entries()) {
      expect(expectedLabels[index], `${row.id} 缺 zh-CN 词条 ${row.labelKey}`).toBeTruthy()
      expect(labels[index], `${row.id} 的下拉项没显出注册表给的词条`).toContain(expectedLabels[index])
    }
    expect(labels.join('')).not.toMatch(/\b(analyze|create|extract|minimal)\b/)
    expect(container.textContent).toContain('本工作区默认会话态')
    // 无桥取不到工作区名时按帧 17 的降级支显占位，不显裸 id
    expect(container.textContent).toContain('作用域：当前工作区')
    expect(container.textContent).not.toContain(WORKSPACE_ID)
  })

  test('点下拉改值 → 生效徽章与工作区层同步，落库形状是 ws.<id>={defaultMode}', async () => {
    const user = userEvent.setup()
    const { container } = render(<SettingsAgentsPanel />)
    const builtin = await screen.findByTestId('settings-default-mode-effective')
    expect(builtin.textContent).toContain('当前生效值')
    expect(builtin.textContent).toContain('创作模式')
    expect(builtin.textContent).toContain('来源：内置默认')
    expect(resolveEffectiveMode(null, WORKSPACE_ID).source).toBe('builtin')
    // 「恢复内置默认」在未配置时置灰（帧 17：没有可撤的存值就不给按钮）
    expect(screen.getByTestId('settings-default-mode-reset')).toBeDisabled()

    // 真点一次选项（面板写盘后立即复读同一条链，不靠重挂载）
    const trigger = screen.getByRole('combobox', { name: '默认会话态' })
    await user.click(trigger)
    const listbox = await screen.findByRole('listbox')
    const analyzeOption = Array.from(listbox.querySelectorAll('[role="option"]')).find((node) =>
      (node.textContent ?? '').includes('分析模式'),
    ) as HTMLElement
    await user.click(analyzeOption)
    const stored = await screen.findByTestId('settings-default-mode-effective')
    expect(stored.textContent).toContain('分析模式')
    expect(stored.textContent).toContain('来源：本工作区默认值')
    expect(fakes.values.get(NAMESPACE)?.[`ws.${WORKSPACE_ID}`]).toEqual({ defaultMode: 'analyze' })
    expect(screen.getByTestId('settings-default-mode-reset')).not.toBeDisabled()
    // 只写工作区层，不得顺手往会话层塞行（帧 17 的「作用域」条）
    expect(
      Object.keys(fakes.values.get(NAMESPACE) ?? {}).filter((key) => key.startsWith('session.')),
    ).toEqual([])
    expect(container.textContent).toContain('只影响该工作区之后新建的会话')
  })

  test('点「恢复内置默认」删键而非写 null（老版本读到该前缀只当普通键，可回退）', async () => {
    const user = userEvent.setup()
    writeWorkspaceDefaultMode(WORKSPACE_ID, 'analyze')
    render(<SettingsAgentsPanel />)
    const reset = await screen.findByTestId('settings-default-mode-reset')
    await user.click(reset)
    expect(fakes.values.get(NAMESPACE)?.[`ws.${WORKSPACE_ID}`]).toBeUndefined()
    expect(resolveEffectiveMode(null, WORKSPACE_ID).mode).toBe('create')
  })

  test('面板源码零形态字面量（加第三态不必改本文件）', () => {
    const code = readFileSync(PANEL, 'utf8')
      .split(/\r?\n/)
      .filter((line) => !/^\s*(\/\/|\*)/.test(line))
      .join('\n')
    for (const literal of ["'analyze'", "'create'", "'extract'", "'minimal'"]) {
      expect(code, `设置面板仍点名形态 ${literal}`).not.toContain(literal)
    }
    expect(code).toContain('defaultableComposerModes()')
    expect(code).toContain('resolveEffectiveMode(')
  })
})
