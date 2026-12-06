import type { CSSProperties } from 'react'
import { useState } from 'react'
import type { AppInfo } from '@desktop/shared/ipc'
import { useI18n } from '@/i18n'
import { SettingsLayout } from '@/layouts'
import { slotsService, useStore, type SettingsSectionContribution } from '@/runtime'
import { ContributionHost } from '@/ui'
import { PluginsPanel } from '@/ui/PluginsPanel'
import { SettingsAboutPanel } from './settings/SettingsAboutPanel'
import { SettingsAgentsPanel } from './settings/SettingsAgentsPanel'
import { SettingsAppearancePanel } from './settings/SettingsAppearancePanel'
import { SettingsConnectionPanel } from './settings/SettingsConnectionPanel'
import { SettingsGeneralPanel } from './settings/SettingsGeneralPanel'
import { SettingsModelPanel } from './settings/SettingsModelPanel'
import { SettingsModesPanel } from './settings/SettingsModesPanel'
import { SettingsProfilePanel } from './settings/SettingsProfilePanel'
import { SettingsPromptPresetsPanel } from './settings/SettingsPromptPresetsPanel'
import { SettingsRail, type SettingsRailGroup, type SettingsRailNavItem } from './settings/SettingsRail'
import { SettingsShortcutsPanel } from './settings/SettingsShortcutsPanel'
import { SettingsSkillsPanel } from './settings/SettingsSkillsPanel'
import { SettingsToolsPanel } from './settings/SettingsToolsPanel'
import { SettingsWorkflowsPanel } from './settings/SettingsWorkflowsPanel'

export type SettingsSection = string

export interface SettingsScreenProps {
  initialSection: SettingsSection
  info: AppInfo | null
  sessionCount: number
  archivedCount: number
  storageLabel: string
  onClose: () => void
  onLogout: () => void
  /** 1069：未登录态资料区的「立即登录」入口 */
  onSignIn?: () => void
  onSection: (section: SettingsSection) => void
}

function extensionSectionId(section: SettingsSectionContribution): string {
  return `ext:${section.owner}:${section.id}`
}

export function SettingsScreen({
  initialSection,
  info,
  sessionCount,
  archivedCount,
  storageLabel,
  onClose,
  onLogout,
  onSignIn,
  onSection,
}: SettingsScreenProps) {
  const { t } = useI18n()
  const extensionSections = useStore(slotsService.sectionsStore)
  const [active, setActive] = useState<SettingsSection>(initialSection)
  const [search, setSearch] = useState('')
  const version = info?.version ?? '0.1.1'

  const navGroups: SettingsRailGroup[] = [
    {
      label: t('settings.groups.harness'),
      items: [
        {
          id: 'modes',
          icon: 'i-layers',
          label: t('settings.nav.modes'),
          keywords: 'modes mode tier 模式管理 模式 档位 分析 创作 极简 analyze create minimal 内置 自定义',
        },
        {
          id: 'agents',
          icon: 'i-sparkles',
          label: t('settings.nav.agents'),
          keywords: 'agents 智能体管理 智能体 agent 角色智能体 场景 怪物 武器 载具 电商 食品 家具 启用 停用',
        },
        {
          id: 'skills',
          icon: 'i-sparkles',
          label: t('settings.nav.skills'),
          keywords: 'skills 技能管理 技能 提示词 默认 prompt 启用 停用',
        },
        {
          id: 'tools',
          icon: 'i-ws-gear',
          label: t('settings.nav.tools'),
          keywords: 'tools tool 工具管理 工具 能力工具 宿主原语 默认参数 绑定 模板 image comfy t2i edit archive custom',
        },
        {
          id: 'workflows',
          icon: 'i-git-branch',
          label: t('settings.nav.workflows'),
          keywords: 'workflows workflow template 工作流模板 工作流 模板 绑定 无静态模板 单段模板',
        },
      ],
    },
    {
      label: t('settings.groups.account'),
      items: [
        {
          id: 'profile',
          icon: 'i-user',
          label: t('settings.nav.profile'),
          keywords: 'profile account 个人资料 邮箱 角色 登出',
        },
      ],
    },
    {
      label: t('settings.groups.preference'),
      items: [
        {
          id: 'general',
          icon: 'i-ws-sliders',
          label: t('settings.nav.general'),
          keywords: 'general 通用 启动 恢复 会话 检测 本地数据 通知 托盘 关闭窗口 notification tray',
        },
        {
          id: 'appearance',
          icon: 'i-palette',
          label: t('settings.nav.appearance'),
          keywords:
            'appearance theme font 外观 主题 字体 字号 文字大小 语言 language ironcore nexus 动效',
        },
      ],
    },
    {
      label: t('settings.groups.workspace'),
      items: [
        {
          id: 'prompts',
          icon: 'i-bookmark',
          label: t('settings.nav.prompts'),
          keywords: 'prompt presets 预设提示词 提示词 触发词 角色 服饰 风格 prompt preset',
        },
        {
          id: 'connection',
          icon: 'i-cpu',
          label: t('settings.nav.connection'),
          keywords: 'comfyui connection 连接 ComfyUI 设置 端点 引擎 地址 探活 托管 云端',
        },
        {
          id: 'model',
          icon: 'i-link',
          label: t('settings.nav.model'),
          keywords: 'model llm 模型 模型设置 连接 语言模型 api 测试 探测',
        },
        {
          id: 'shortcuts',
          icon: 'i-key',
          label: t('settings.nav.shortcuts'),
          keywords: 'shortcuts 快捷键 键盘 enter esc',
        },
      ],
    },
    {
      label: t('settings.groups.about'),
      items: [
        {
          id: 'about',
          icon: 'i-info',
          label: t('settings.nav.about'),
          keywords: 'about version 关于 版本 更新 官网 帮助',
        },
      ],
    },
    {
      label: t('settings.groups.extensions'),
      items: [
        {
          id: 'plugins',
          icon: 'i-sparkles',
          label: t('settings.nav.plugins'),
          keywords: 'plugins extensions 扩展 插件 外壳 shell',
        },
        ...extensionSections.map(
          (section): SettingsRailNavItem => ({
            id: extensionSectionId(section),
            icon: 'i-sparkles',
            label: section.title,
            keywords: `extension plugin ${section.owner} ${section.id}`,
          }),
        ),
      ],
    },
  ]

  const query = search.trim().toLowerCase()
  const filteredGroups = query
    ? navGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) =>
            `${item.label} ${item.keywords} ${item.id}`.toLowerCase().includes(query),
          ),
        }))
        .filter((group) => group.items.length > 0)
    : navGroups
  const hasMatches = filteredGroups.some((group) => group.items.length > 0)

  function select(section: SettingsSection) {
    setActive(section)
    onSection(section)
  }

  function visibility(section: SettingsSection): CSSProperties {
    return { display: active === section ? undefined : 'none' }
  }

  return (
    <SettingsLayout
      skills={
        active === 'skills' ||
        active === 'agents' ||
        active === 'prompts' ||
        active === 'modes' ||
        active === 'tools' ||
        active === 'workflows'
      }
      rail={
        <SettingsRail
          version={version}
          active={active}
          groups={filteredGroups}
          hasMatches={hasMatches}
          search={search}
          onSearchChange={setSearch}
          onSelect={select}
          onClose={onClose}
        />
      }
    >
      <SettingsProfilePanel
        sessionCount={sessionCount}
        archivedCount={archivedCount}
        storageLabel={storageLabel}
        onLogout={onLogout}
        onSignIn={onSignIn}
        style={visibility('profile')}
      />

      <SettingsGeneralPanel style={visibility('general')} />

      <SettingsAppearancePanel style={visibility('appearance')} />

      <SettingsPromptPresetsPanel style={visibility('prompts')} />

      <SettingsSkillsPanel style={visibility('skills')} />

      <SettingsAgentsPanel style={visibility('agents')} />

      <SettingsModesPanel style={visibility('modes')} />

      <SettingsToolsPanel style={visibility('tools')} />

      <SettingsWorkflowsPanel style={visibility('workflows')} />

      <SettingsConnectionPanel style={visibility('connection')} />

      <SettingsModelPanel style={visibility('model')} />

      <section style={visibility('plugins')} className="settings-page" aria-label={t('settings.plugins.aria')}>
        <header className="settings-page-head">
          <span className="settings-eyebrow">{t('settings.plugins.eyebrow')}</span>
          <h1 tabIndex={-1}>{t('settings.plugins.title')}</h1>
          <p>{t('settings.plugins.desc')}</p>
        </header>
        <PluginsPanel />
      </section>

      <SettingsShortcutsPanel style={visibility('shortcuts')} />

      <SettingsAboutPanel info={info} style={visibility('about')} />

      {extensionSections.map((section) => (
        <section
          key={extensionSectionId(section)}
          style={visibility(extensionSectionId(section))}
          className="settings-page"
          aria-label={section.title}
        >
          <header className="settings-page-head">
            <span className="settings-eyebrow">{t('settings.extensions.eyebrow')}</span>
            <h1 tabIndex={-1}>{section.title}</h1>
            <p>{t('settings.extensions.desc', { id: section.owner })}</p>
          </header>
          <ContributionHost owner={section.owner} render={section.render} />
        </section>
      ))}
    </SettingsLayout>
  )
}