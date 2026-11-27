import type { AppInfo } from '@desktop/shared/ipc'
import { useI18n } from '@/i18n'
import { Icon } from '@/ui'

export type BootStepKey = 'shell' | 'secure' | 'auth' | 'sessions' | 'engine'
export type BootStepState = 'waiting' | 'active' | 'done' | 'failed'

export interface BootStep {
  key: BootStepKey
  state: BootStepState
}

interface BootScreenProps {
  steps: BootStep[]
  progress: number
  activeDetail: string
  info: AppInfo | null
  failed: boolean
  failureMessage: string
  onRetry: () => void
  onExit: () => void
}

export function BootScreen({
  steps,
  progress,
  activeDetail,
  info,
  failed,
  failureMessage,
  onRetry,
  onExit,
}: BootScreenProps) {
  const { t } = useI18n()
  const percent = Math.min(100, Math.max(0, Math.round(progress)))
  const buildLabel = t('boot.build', {
    version: info?.version ?? '0.1.1',
    platform: `${info?.platform ?? 'win32'} ${info?.arch ?? 'x64'}`.toUpperCase(),
  })

  function stepLabel(step: BootStep) {
    if (step.state === 'done') return t('boot.state.ready')
    if (step.state === 'active') return t('boot.state.active')
    if (step.state === 'failed') return t('boot.state.failed')
    return t('boot.state.waiting')
  }

  return (
    <section className="boot-screen" aria-labelledby="bootTitle">
      <div className="boot-backdrop" aria-hidden="true"></div>

      <div className="boot-content">
        <header className="boot-bar">
          <span className="boot-seq">
            <i aria-hidden="true"></i>
            {t('boot.seq')}
          </span>
          <span className="boot-build">{buildLabel}</span>
        </header>

        <div className="boot-stage">
          <div className="boot-intro">
            <p className="boot-eyebrow">
              SOFORGE HARNESS <span>//</span> LOCAL WORKSPACE
            </p>
            <h1 id="bootTitle">
              {t('boot.titleLead')}
              <span>{t('boot.titleAccent')}</span>
            </h1>
            <p className="boot-lede">{t('boot.lede')}</p>

            {!failed && (
              <div
                className="boot-progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
              >
                <div className="boot-progress-head">
                  <span className="boot-progress-state">
                    <i aria-hidden="true"></i>
                    {t('boot.initializing')}
                  </span>
                  <b>
                    {percent}
                    <small>%</small>
                  </b>
                </div>
                <div className="boot-progress-track" aria-hidden="true">
                  <span style={{ width: `${percent}%` }}></span>
                </div>
                <div className="boot-progress-meta">
                  <span>{activeDetail}</span>
                  <span>{t('boot.eta')}</span>
                </div>
              </div>
            )}

            {!failed && (
              <div className="boot-console" aria-hidden="true">
                <span>{t('boot.console.secure')}</span>
                <em className={steps[1]?.state === 'active' ? 'is-live' : undefined}>
                  {steps[1]?.state === 'done' ? 'READY' : steps[1]?.state === 'failed' ? 'FAILED' : '…'}
                </em>
                <span>{t('boot.console.services')}</span>
                <em className={steps[1]?.state === 'active' ? 'is-live' : undefined}>
                  {steps[1]?.state === 'done' ? 'READY' : '…'}
                </em>
                <span>{t('boot.console.auth')}</span>
                <em className={steps[2]?.state === 'active' ? 'is-live' : undefined}>
                  {steps[2]?.state === 'done'
                    ? 'READY'
                    : steps[2]?.state === 'failed'
                      ? 'FAILED'
                      : 'RESTORING'}
                </em>
              </div>
            )}

            {failed && (
              <div className="boot-failure" role="alert">
                <b>{t('boot.failureTitle')}</b>
                <p>{failureMessage || t('boot.failureDesc')}</p>
                <div className="boot-failure-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
                    <Icon name="refresh" />
                    {t('boot.retry')}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={onExit}>
                    {t('boot.exit')}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="boot-visual" aria-hidden="true">
            <span className="boot-axis boot-axis--h"></span>
            <span className="boot-axis boot-axis--v"></span>
            <div className="boot-rotor">
              <span className="boot-ring boot-ring--ticks"></span>
              <span className="boot-ring boot-ring--outer"></span>
              <span className="boot-sweep"></span>
              <span className="boot-ring boot-ring--inner"></span>
              <span className="boot-node boot-node--a"></span>
              <span className="boot-node boot-node--b"></span>
              <span className="boot-node boot-node--c"></span>
              <span className="boot-core">
                <span>SF</span>
                <i>HARNESS</i>
              </span>
            </div>
            <span className="boot-tag boot-tag--a">{t('boot.tags.safe')}</span>
            <span className="boot-tag boot-tag--b">{t('boot.tags.runtime')}</span>
            <span className="boot-tag boot-tag--c">{t('boot.tags.engine')}</span>
          </div>
        </div>

        <ol className="boot-steps" aria-label={t('boot.stepsAria')}>
          {steps.map((step, index) => (
            <li key={step.key} className={`is-${step.state}`}>
              <span className="boot-step-no">{String(index + 1).padStart(2, '0')}</span>
              <span className="boot-step-copy">
                <b>{t(`boot.steps.${step.key}.title`)}</b>
                <small>{t(`boot.steps.${step.key}.mono`)}</small>
              </span>
              <em>
                {step.state === 'done' && <Icon name="check" />}
                {step.state === 'active' && <i aria-hidden="true"></i>}
                {stepLabel(step)}
              </em>
            </li>
          ))}
        </ol>

        <footer className="boot-foot">
          <span className="boot-privacy">
            <Icon name="shield" />
            {t('boot.privacy')}
          </span>
          <span className="boot-runtime">{t('boot.runtime')}</span>
        </footer>
      </div>
    </section>
  )
}
