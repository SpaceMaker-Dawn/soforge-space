import { useEffect, useRef, useState } from 'react'
import { UiModal, UiSwitch } from '@soforge/react-ui'
import type {
  SkillPackageDescriptor,
  SkillPackageSource,
  SkillRootDescriptor,
  SkillRootSource,
} from '@desktop/shared/ipc'
import { useI18n } from '@/i18n'
import {
  confirmSkillTrust,
  listSkillPackages,
  listSkillRoots,
  onSkillChanged,
  pickSkillRoot,
  revokeSkillTrust,
  setSkillPackageEnabled,
  setSkillRoot,
} from '@/services/desktop'

/**
 * 1093 I-03 / FE-07：文件系统技能包列表。
 *
 * 这是与旧「自定义工作流」编辑器并存的**独立来源分区**：目录包由 provider 扫描
 * project/custom/user 三类根，旧 `custom_skills` 记录与写入面保持原样。
 * 含可执行内容的包在首次启用前必须过一次显式信任确认；同包同哈希不再询问。
 */
export interface SkillPackagesSectionProps {
  userId: string
  query: string
}

const DIRECTORY_SOURCES: readonly SkillRootSource[] = ['project', 'custom', 'user']
/** 主目录前缀（Windows 盘符与 POSIX 根都吃）：`C:\Users\x`、`/Users/x`、`/home/x` */
const HOME_ROOT_RE = /^(?:[A-Za-z]:)?[\\/](?:Users|home)[\\/][^\\/]+/
/**
 * 1096 第 5 轮轻①：技能根只是「告诉用户往哪儿放包」的层级提示，不得把本机绝对路径原样铺进界面
 * （N3-02 同一条红线：DOM 文本与 `title` 属性一样可被采集）。命中主目录的写法折成 `~/…`，
 * 其余（如项目根 `process.cwd()` 下挂的目录）只留末两段并冠 `…/`。
 */
export function rootPathHint(path: string | undefined): string {
  if (!path) return ''
  const home = HOME_ROOT_RE.exec(path)
  if (home) {
    const rest = path.slice(home[0].length).replace(/[\\/]+/g, '/').replace(/^\/+/, '')
    return rest ? `~/${rest}` : '~'
  }
  const parts = path.replace(/[\\/]+/g, '/').split('/').filter(Boolean)
  return parts.length ? `…/${parts.slice(-2).join('/')}` : ''
}
const SOURCE_LABEL_KEYS: Record<SkillPackageSource, string> = {
  builtin: 'settings.skills.sourceBuiltin',
  project: 'settings.skills.sourceProject',
  custom: 'settings.skills.sourceCustom',
  user: 'settings.skills.sourceUser',
}

export function SkillPackagesSection({ userId, query }: SkillPackagesSectionProps) {
  const { t } = useI18n()
  const [packages, setPackages] = useState<SkillPackageDescriptor[]>([])
  const [roots, setRoots] = useState<SkillRootDescriptor[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [trustTarget, setTrustTarget] = useState<SkillPackageDescriptor | null>(null)
  const [busy, setBusy] = useState(false)
  const [hotUpdated, setHotUpdated] = useState(false)
  const hotTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const reload = async () => {
    try {
      const [nextPackages, nextRoots] = await Promise.all([
        listSkillPackages(userId),
        listSkillRoots(userId),
      ])
      setPackages(nextPackages)
      setRoots(nextRoots)
      setError('')
    } catch {
      setError(t('settings.skills.packagesLoadFailed'))
    }
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void Promise.all([listSkillPackages(userId), listSkillRoots(userId)])
      .then(([nextPackages, nextRoots]) => {
        if (cancelled) return
        setPackages(nextPackages)
        setRoots(nextRoots)
        setError('')
      })
      .catch(() => {
        if (!cancelled) setError(t('settings.skills.packagesLoadFailed'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    const unsubscribe = onSkillChanged(() => {
      if (cancelled) return
      setHotUpdated(true)
      if (hotTimer.current) clearTimeout(hotTimer.current)
      hotTimer.current = setTimeout(() => setHotUpdated(false), 2400)
      void reload()
    })
    return () => {
      cancelled = true
      unsubscribe()
      if (hotTimer.current) clearTimeout(hotTimer.current)
    }
    // 语言切换只影响错误文案，不需要重新取数
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const queryText = query.trim().toLowerCase()
  const directoryPackages = packages.filter((item) => item.source !== 'builtin')
  const groups = DIRECTORY_SOURCES.map((source) => ({
    source,
    items: directoryPackages.filter(
      (item) =>
        item.source === source &&
        (!queryText || `${item.name} ${item.description} ${item.id}`.toLowerCase().includes(queryText)),
    ),
  })).filter((group) => group.items.length > 0)

  const rootOf = (source: SkillRootSource) => roots.find((item) => item.source === source)

  async function toggleRoot(source: SkillRootSource, enabled: boolean) {
    setBusy(true)
    try {
      setRoots(await setSkillRoot(userId, source, { enabled }))
      await reload()
    } catch {
      setError(t('settings.skills.packagesToggleFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function chooseRoot(source: SkillRootSource) {
    setBusy(true)
    try {
      const picked = await pickSkillRoot(userId)
      if (!picked) return
      setRoots(await setSkillRoot(userId, source, { path: picked }))
      await reload()
    } catch {
      setError(t('settings.skills.packagesToggleFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function togglePackage(item: SkillPackageDescriptor, enabled: boolean) {
    if (enabled && item.executable && !item.trusted) {
      setTrustTarget(item)
      return
    }
    setBusy(true)
    try {
      setPackages(await setSkillPackageEnabled(userId, item.id, enabled))
      setError('')
    } catch {
      setError(t('settings.skills.packagesToggleFailed'))
      await reload()
    } finally {
      setBusy(false)
    }
  }

  async function confirmTrustTarget() {
    if (!trustTarget) return
    setBusy(true)
    try {
      setPackages(await confirmSkillTrust(userId, trustTarget.id, trustTarget.hash))
      setTrustTarget(null)
      setError('')
    } catch {
      setError(t('settings.skills.trustFailed'))
    } finally {
      setBusy(false)
    }
  }

  async function revoke(item: SkillPackageDescriptor) {
    setBusy(true)
    try {
      setPackages(await revokeSkillTrust(userId, item.id))
      setError('')
    } catch {
      setError(t('settings.skills.trustFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="skills-packages" data-testid="skill-packages-section">
      <div className="skills-group-label">
        {t('settings.skills.packagesMono')}
        <em>{directoryPackages.length}</em>
      </div>
      <p className="skills-packages-hint" data-testid="skill-hot-hint">
        {t('settings.skills.hotUpdateHint')}
        {hotUpdated && <b data-testid="skill-hot-updated">{t('settings.skills.hotUpdated')}</b>}
      </p>

      <details className="skills-roots" data-testid="skill-roots">
        <summary>{t('settings.skills.rootsTitle')}</summary>
        {DIRECTORY_SOURCES.map((source) => {
          const root = rootOf(source)
          return (
            <div className="skills-root-row" data-testid={`skill-root-${source}`} key={source}>
              <span className="skills-root-name">
                {t(SOURCE_LABEL_KEYS[source])}
                {source === 'project' && <i>{t('settings.skills.rootFixed')}</i>}
              </span>
              <UiSwitch
                className="skills-root-switch"
                checked={root?.enabled ?? false}
                disabled={busy || source === 'project'}
                onCheckedChange={(next) => void toggleRoot(source, next)}
                label={t('settings.skills.rootSwitchAria', { source: t(SOURCE_LABEL_KEYS[source]) })}
                data-testid={`skill-root-toggle-${source}`}
              />
              <span className="skills-root-path" title={rootPathHint(root?.path)} data-testid={`skill-root-path-${source}`}>
                {rootPathHint(root?.path) || t('settings.skills.rootNotScanned')}
              </span>
              {source !== 'project' && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm skills-root-pick"
                  disabled={busy}
                  onClick={() => void chooseRoot(source)}
                  data-testid={`skill-root-pick-${source}`}
                >
                  {t('settings.skills.rootChoose')}
                </button>
              )}
            </div>
          )
        })}
      </details>

      {error && (
        <p className="skills-packages-error" role="alert" data-testid="skill-packages-error">
          {error}
        </p>
      )}

      {groups.length === 0 ? (
        <p className="skills-empty" data-testid="skill-packages-empty">
          {loading ? t('settings.skills.packagesLoading') : t('settings.skills.packagesEmpty')}
        </p>
      ) : (
        groups.map((group) => (
          <div className="skills-group" data-testid={`skill-source-${group.source}`} key={group.source}>
            <span className="skills-group-label">
              {t(SOURCE_LABEL_KEYS[group.source])}
              <em>{group.items.length}</em>
            </span>
            {group.items.map((item) => (
              <div
                className={`skills-item${item.enabled ? '' : ' is-off'}`}
                data-testid={`skill-package-${item.source}-${item.id}`}
                key={`${item.source}:${item.id}`}
              >
                <span className="skills-item-icon" aria-hidden="true">
                  <svg className="icon">
                    <use href={`#${item.executable ? 'i-shield' : 'i-folder'}`} />
                  </svg>
                </span>
                <span className="skills-item-copy">
                  <b>
                    {item.name}
                    {item.executable && (
                      <i className="skills-draft-tag">{t('settings.skills.packageExecutable')}</i>
                    )}
                    {item.executable && !item.trusted && (
                      <i className="skills-draft-tag is-warn">{t('settings.skills.packageUntrusted')}</i>
                    )}
                  </b>
                  <small>{item.error || item.description || t('settings.skills.noDescription')}</small>
                </span>
                {item.executable && item.trusted && (
                  <button
                    type="button"
                    className="skills-package-action"
                    disabled={busy}
                    onClick={() => void revoke(item)}
                    data-testid={`skill-package-revoke-${item.source}-${item.id}`}
                  >
                    {t('settings.skills.packageRevoke')}
                  </button>
                )}
                <UiSwitch
                  className="skills-item-switch"
                  checked={item.enabled}
                  disabled={busy || Boolean(item.error)}
                  onCheckedChange={(next) => void togglePackage(item, next)}
                  label={t('settings.skills.switchAria', { name: item.name })}
                  data-testid={`skill-package-switch-${item.source}-${item.id}`}
                />
              </div>
            ))}
          </div>
        ))
      )}

      <UiModal
        open={trustTarget !== null}
        onOpenChange={(open) => {
          if (!open) setTrustTarget(null)
        }}
        title={t('settings.skills.trustTitle', { name: trustTarget?.name ?? '' })}
        description={t('settings.skills.trustBody')}
        size="small"
        confirmText={t('settings.skills.trustConfirm')}
        cancelText={t('settings.skills.trustCancel')}
        confirmLoading={busy}
        onConfirm={() => void confirmTrustTarget()}
        onCancel={() => setTrustTarget(null)}
        className="skills-trust-modal"
      >
        {trustTarget && (
          <div className="skills-trust-summary" data-testid="skill-trust-dialog">
            <p>
              <span>{t('settings.skills.trustSource')}</span>
              <code>{trustTarget.path}</code>
            </p>
            <p>
              <span>{t('settings.skills.trustFiles', { count: trustTarget.resourceCount })}</span>
              <code>{trustTarget.hash.slice(0, 8)}</code>
            </p>
            <p className="skills-trust-note">{t('settings.skills.trustNoExec')}</p>
          </div>
        )}
      </UiModal>
    </div>
  )
}
