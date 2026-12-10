import { useEffect, useState, type CSSProperties } from 'react'
import { UiSelect, UiSwitch, type UiSelectOption } from '@soforge/react-ui'
import { useI18n } from '@/i18n'
import type { AgentPresetDescriptor } from '@desktop/shared/ipc'
import { listWorkspaces } from '@/services/desktop'
import { readLastWorkspace } from '@/services/prefs'
import {
  resolveEffectiveMode,
  writeWorkspaceDefaultMode,
  type EffectiveModeResolution,
} from '@/services/agent-context-prefs'
import {
  BUILTIN_DEFAULT_MODE,
  agentFormOf,
  composerModeName,
  defaultableComposerModes,
  hasWorkspaceDefaultMode,
  type AgentFormMode,
} from '@/workspace/composerMode'
import {
  currentUserId,
  loadAgentCatalog,
  loadAgentSettings,
  setAgentEnabled,
  useAgentSettings,
} from '@/services/agents'
import { SettingsAuthTierSection } from './SettingsAuthTierSection'
export interface SettingsAgentsPanelProps {
  style?: CSSProperties
}

/**
 * 1094 会话态可扩展轮（帧 17 已拍）：「本工作区默认会话态」这一节要同时显出**存的那层**与**生效的那层**，
 * 两者在降级/失效时不同值，故整节读同一条链的复算结果（`resolveEffectiveMode` 的唯一会话层以下用法）。
 */
interface DefaultModeLayer {
  workspaceId: string | null
  workspaceName: string | null
  /** 工作区层是否显式配过（未配过时「恢复内置默认」无意义，按钮置灰） */
  stored: boolean
  resolution: EffectiveModeResolution
}

/** 帧 17 的读法：工作区层 + 生效复算一次读完（写后即时复读同一函数，不缓存派生态） */
function readDefaultModeLayer(workspaceId: string | null, workspaceName: string | null): DefaultModeLayer {
  return {
    workspaceId,
    workspaceName,
    stored: hasWorkspaceDefaultMode(workspaceId),
    // 会话层传 null：设置页的「当前生效」是**新建会话**要落的值，与已开会话无关
    resolution: resolveEffectiveMode(null, workspaceId),
  }
}

/** 1070：设置中心「智能体管理」分区——查看已装配智能体并按账号启停（不支持自建）。 */
export function SettingsAgentsPanel({ style }: SettingsAgentsPanelProps) {
  const { t } = useI18n()
  const settings = useAgentSettings()
  const [agents, setAgents] = useState<AgentPresetDescriptor[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [defaultLayer, setDefaultLayer] = useState<DefaultModeLayer | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const list = await loadAgentCatalog()
        if (cancelled) return
        setAgents(list)
        await loadAgentSettings(currentUserId())
        if (!cancelled) setLoaded(true)
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : t('settings.agents.loadFailed'))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [t])

  function toggle(agentId: string, enabled: boolean) {
    void setAgentEnabled(currentUserId(), agentId, enabled).catch((cause) => {
      setError(cause instanceof Error ? cause.message : t('settings.agents.saveFailed'))
    })
  }

  /**
   * 帧 17：作用域徽章必须显出「改的是哪个工作区」——按工作区存之后，
   * 设置里的默认值不再是一个全局数。名称只读现成的工作区列表，取不到时退占位文案（值仍按 id 存取）。
   */
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const userId = currentUserId()
      const workspaceId = readLastWorkspace(userId)
      let workspaceName: string | null = null
      if (workspaceId) {
        try {
          const records = await listWorkspaces(userId, true)
          workspaceName =
            records.find((item) => item.id === workspaceId || item.remoteId === workspaceId)?.name ?? null
        } catch {
          workspaceName = null
        }
      }
      if (!cancelled) setDefaultLayer(readDefaultModeLayer(workspaceId, workspaceName))
    })()
    return () => {
      cancelled = true
    }
  }, [t])

  function writeDefaultMode(mode: AgentFormMode | null) {
    const workspaceId = defaultLayer?.workspaceId
    if (!workspaceId) return
    writeWorkspaceDefaultMode(workspaceId, mode)
    setDefaultLayer(readDefaultModeLayer(workspaceId, defaultLayer?.workspaceName ?? null))
  }

  /** 下拉只列注册表 `defaultable` 项：加一行注册表 = 这里自动多一项（帧 20 ① 第 5 步的判据） */
  const defaultModeOptions: UiSelectOption[] = defaultableComposerModes().map((row) => {
    const mode = agentFormOf(row.id)
    return { label: composerModeName(mode, t), value: mode, description: t(row.hintKey) }
  })

  const defaultMode = defaultLayer?.resolution
  const defaultModeSourceKey =
    defaultMode?.source === 'workspace'
      ? 'settings.agents.defaultModeSourceWorkspace'
      : defaultMode?.source === 'registry'
        ? 'settings.agents.defaultModeSourceRegistry'
        : 'settings.agents.defaultModeSourceBuiltin'

  /** 值失效（存着但这一层认不出来）时在来源行尾追加一次说明——只提示，绝不回填已存值（与 1089 B6 同口径） */
  const defaultModeSourceText = defaultMode
    ? t(defaultModeSourceKey) +
      (defaultMode.stale && defaultMode.staleValue
        ? ` · ${t('settings.agents.defaultModeStale', {
            value: defaultMode.staleValue,
            name: composerModeName(defaultMode.mode, t),
          })}`
        : '')
    : ''

  return (
    <section className="settings-page" aria-label={t('settings.agents.aria')} style={style}>
      <header className="settings-page-head">
        <span className="settings-eyebrow">{t('settings.agents.eyebrow')}</span>
        <h1 tabIndex={-1}>{t('settings.agents.title')}</h1>
        <p>{t('settings.agents.desc')}</p>
      </header>

      {error && (
        <p className="settings-inline-error" role="alert">
          {error}
        </p>
      )}

      {loaded && agents.length === 0 && <p className="settings-agents-empty">{t('settings.agents.empty')}</p>}

      <div className="settings-card">
        {agents.map((agent) => {
          const enabled = settings[agent.presetId] ?? true
          return (
            <div key={agent.presetId} className="settings-row">
              <div className="settings-row-copy">
                <b>
                  {agent.name}
                  <small className="settings-agents-id">{agent.presetId}</small>
                </b>
                <small>{agent.description ?? t('settings.agents.descFallback')}</small>
                {agent.plan && agent.plan.length > 0 && (
                  <small className="settings-agents-plan">
                    {agent.plan.map((step) => t(`agents.kind.${step.kind}`)).join(' → ')}
                  </small>
                )}
              </div>
              <div className="settings-agents-toggle">
                <span>{enabled ? t('settings.agents.enabled') : t('settings.agents.disabled')}</span>
                <UiSwitch
                  checked={enabled}
                  disabled={!agent.available}
                  onCheckedChange={(next) => toggle(agent.presetId, next)}
                  label={`${agent.name} ${enabled ? t('settings.agents.enabled') : t('settings.agents.disabled')}`}
                />
              </div>
            </div>
          )
        })}
      </div>

      {defaultLayer?.workspaceId && defaultMode && (
        <div className="settings-section">
          <div className="settings-section-head">
            <h2>{t('settings.agents.defaultModeTitle')}</h2>
            <span>
              {defaultLayer.workspaceName
                ? t('settings.agents.defaultModeScope', { name: defaultLayer.workspaceName })
                : t('settings.agents.defaultModeScopeUnknown')}
            </span>
          </div>
          <div className="settings-card">
            <div className="settings-row">
              <div className="settings-row-copy">
                <b>{t('settings.agents.defaultModeLabel')}</b>
                <small>{t('settings.agents.defaultModeNote')}</small>
              </div>
              <div className="settings-agents-value">
                <UiSelect
                  className="settings-row-select"
                  size="small"
                  aria-label={t('settings.agents.defaultModeLabel')}
                  options={defaultModeOptions}
                  value={defaultMode.mode}
                  onChange={(value) => {
                    if (typeof value === 'string') writeDefaultMode(value as AgentFormMode)
                  }}
                />
                <button
                  type="button"
                  className="settings-badge"
                  data-testid="settings-default-mode-reset"
                  disabled={!defaultLayer.stored}
                  onClick={() => writeDefaultMode(null)}
                >
                  {t('settings.agents.defaultModeReset')}
                </button>
              </div>
            </div>
            <div className="settings-row" data-testid="settings-default-mode-effective">
              <div className="settings-row-copy">
                <b>{t('settings.agents.defaultModeEffective')}</b>
                <small>{defaultModeSourceText}</small>
              </div>
              <div className="settings-agents-value">
                <span className="settings-badge is-accent">
                  {composerModeName(defaultMode.mode, t)}
                </span>
                <span className="settings-badge is-muted">
                  {t('settings.agents.defaultModeBuiltin', {
                    name: composerModeName(agentFormOf(BUILTIN_DEFAULT_MODE), t),
                  })}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 1097 L1-7 / F-12：默认授权档位＝模式轴那两行的形制镜像，本批零落库（L2-② 未授权） */}
      <SettingsAuthTierSection />

      <p className="settings-agents-note">{t('settings.agents.note')}</p>
    </section>
  )
}
