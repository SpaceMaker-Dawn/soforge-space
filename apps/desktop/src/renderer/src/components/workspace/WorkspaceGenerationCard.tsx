import type { CSSProperties, ReactNode } from 'react'
import { archiveImageRatios } from '@/workspace/data/config'
import { skillTitle } from '@/services/skills'
import type { WorkspaceGenerationMessage, WorkspaceImage } from '@/workspace/types'
import { SlotHost } from '@/ui'
import { WorkspaceShotCard } from './WorkspaceShotCard'
import { useI18n } from '@/i18n'

export interface WorkspaceGenerationCardProps {
  message: WorkspaceGenerationMessage
  canUploadArchive?: boolean
  onZoom: (image: WorkspaceImage) => void
  onDownload: (image: WorkspaceImage) => void
  onArchive: (image: WorkspaceImage) => void
  onCopyPrompt: () => void
  onDownloadAll: () => void
  onArchiveAll: () => void
  onIterate: () => void
  onRegenerate: () => void
  onUpload: () => void
  onSettings: () => void
}

export function WorkspaceGenerationCard({
  message,
  canUploadArchive,
  onZoom,
  onDownload,
  onArchive,
  onCopyPrompt,
  onDownloadAll,
  onArchiveAll,
  onIterate,
  onRegenerate,
  onUpload,
  onSettings,
}: WorkspaceGenerationCardProps) {
  const { t } = useI18n()

  const running = message.status === 'running'
  const failed = message.status === 'error'
  const cancelled = message.status === 'cancelled'
  const archive = message.mode === 'archive'
  const archiveStage = message.stageIndex ?? 0
  const archiveSheets = message.images.slice(1)
  const gridStyle = { '--shot-ratio': message.ratioCss } as CSSProperties
  const modelLabel = `COMFYUI · ${skillTitle(message.mode)}`
  const statusLine = running
    ? `FORGE RUNNING · ${message.time}`
    : failed
      ? t('workspace.generation.statusFailed', { time: message.time })
      : cancelled
        ? t('workspace.generation.statusCancelled', { time: message.time })
        : t('workspace.generation.statusDone', {
            duration: message.duration ?? '',
            time: message.time,
          })
  const archiveStageName = t(`workspace.stages.${message.stage ?? 'main'}`)
  const runningTitle =
    message.stage === 'upload'
      ? t('workspace.generation.uploading')
      : archive
        ? t('workspace.generation.runningArchive', { stage: archiveStageName })
        : t('workspace.generation.samplingHint')

  const archiveStageIds = ['main', 'turnaround', 'breakdown'] as const

  function openImage(image: WorkspaceImage): void {
    onZoom(image)
  }

  function stageLabel(index: number) {
    if (archive) {
      const stage = archiveStageIds[index - 1]
      return stage ? t(`workspace.stages.${stage}`) : t('workspace.generation.stageFallback', { n: index })
    }
    return `${message.batch} · ${String(index).padStart(2, '0')}`
  }

  function stageClass(index: number) {
    if (!archive) return 'skeleton'
    if (index - 1 < archiveStage) return 'shot-stage-done'
    if (index - 1 === archiveStage) return 'skeleton'
    return 'shot-queued'
  }

  function shotRatio(index: number) {
    if (!archive) return message.ratioCss
    return archiveImageRatios[index - 1] ?? message.ratioCss
  }

  function slotImage(index: number): WorkspaceImage | undefined {
    return message.images[index - 1]
  }

  function renderRunningSlot(index: number): ReactNode {
    const image = slotImage(index)
    if (image) {
      return (
        <>
          <img src={image.src} alt={stageLabel(index)} loading="lazy" />
          <figcaption className="shot-caption">
            <span>{stageLabel(index)}</span>
            <span className="state">{t('workspace.generation.done')}</span>
          </figcaption>
        </>
      )
    }
    if (archive && index - 1 < archiveStage) {
      return (
        <>
          <svg className="icon" aria-hidden="true">
            <use href="#i-check" />
          </svg>
          <b>{stageLabel(index)}</b>
          <small>{t('workspace.generation.stageDone')}</small>
          <figcaption className="shot-caption">
            <span>{stageLabel(index)}</span>
            <span className="state">{t('workspace.generation.done')}</span>
          </figcaption>
        </>
      )
    }
    if (!archive || index - 1 === archiveStage) {
      return (
        <>
          <div className="sk-core">
            <span className="sk-ring" aria-hidden="true" />
            <span className="sk-label">DIFFUSING</span>
          </div>
          <figcaption className="shot-caption">
            <span>{stageLabel(index)}</span>
            <span className="state">{t('workspace.generation.generating')}</span>
          </figcaption>
        </>
      )
    }
    return (
      <>
        <svg className="icon" aria-hidden="true">
          <use href="#i-clock" />
        </svg>
        <b>QUEUED // {String(index).padStart(2, '0')}</b>
        <small>{t('workspace.generation.queuedHint')}</small>
        <figcaption className="shot-caption">
          <span>{stageLabel(index)}</span>
          <span className="state">{t('workspace.generation.queued')}</span>
        </figcaption>
      </>
    )
  }

  return (
    <article className={`msg msg-forge${failed ? ' is-failed' : ''}${cancelled ? ' is-cancelled' : ''}`}>
      <div className="forge-head">
        <span className="forge-avatar" aria-hidden="true">
          <svg className="icon">
            <use href="#i-sparkles" />
          </svg>
        </span>
        <div className="forge-id">
          <b>{modelLabel}</b>
          <span>{statusLine}</span>
        </div>
        {running ? <span className="forge-run-hint">{runningTitle}</span> : null}
        <div className="forge-params">
          {running ? (
            <>
              <span>{t('workspace.generation.imageCount', message.count)}</span>
              <span>{message.ratio}</span>
              {archive ? (
                <span>{t('workspace.generation.stageCount')}</span>
              ) : (
                <span>CFG {message.cfg}</span>
              )}
              <span>{t('workspace.generation.sampling')}</span>
            </>
          ) : (
            <>
              <span>{t('workspace.generation.imageCount', message.count)}</span>
              <span>{message.ratio}</span>
              <span>{message.resolution}</span>
              {archive ? (
                <span>{t('workspace.generation.stageCount')}</span>
              ) : (
                <span>{t('workspace.generation.steps', message.steps)}</span>
              )}
              <span>SEED {message.seed}</span>
            </>
          )}
        </div>
        {running ? null : (
          <button
            className="icon-btn"
            type="button"
            aria-label={t('workspace.generation.regenerateAria')}
            onClick={onRegenerate}
          >
            <svg className="icon" aria-hidden="true">
              <use href="#i-refresh" />
            </svg>
          </button>
        )}
      </div>

      {failed ? (
        <div className="gen-error" role="alert">
          <b>WORKFLOW FAILED</b>
          <p>{message.error || t('workspace.generation.failedDefault')}</p>
        </div>
      ) : null}

      {cancelled ? (
        <div className="gen-notice" role="status">
          <b>WORKFLOW ABORTED</b>
          <p>{t('workspace.generation.cancelledNote')}</p>
        </div>
      ) : null}

      {!failed && !cancelled ? (
        <div className={`shot-grid${archive && !running ? ' is-archive' : ''}`} style={gridStyle}>
          {running ? (
            <>
              {Array.from({ length: message.count }, (_, offset) => offset + 1).map((index) => (
                <figure
                  key={index}
                  className={`shot ${stageClass(index)}${slotImage(index) ? ' has-image' : ''}`}
                  style={{ '--shot-ratio': shotRatio(index) } as CSSProperties}
                >
                  {renderRunningSlot(index)}
                </figure>
              ))}
            </>
          ) : archive && message.images[0] ? (
            <>
              <WorkspaceShotCard
                image={message.images[0]}
                ratioCss={message.ratioCss}
                ordinal="01"
                className="shot-main"
                onZoom={onZoom}
                onDownload={onDownload}
                onArchive={onArchive}
              />
              <div className="shot-stack">
                {archiveSheets.map((image, index) => (
                  <WorkspaceShotCard
                    key={image.id}
                    image={image}
                    ratioCss={message.ratioCss}
                    ordinal={String(index + 2).padStart(2, '0')}
                    onZoom={onZoom}
                    onDownload={onDownload}
                    onArchive={onArchive}
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              {message.images.map((image, index) => (
                <WorkspaceShotCard
                  key={image.id}
                  image={image}
                  ratioCss={message.ratioCss}
                  ordinal={String(index + 1).padStart(2, '0')}
                  onZoom={onZoom}
                  onDownload={onDownload}
                  onArchive={onArchive}
                />
              ))}
            </>
          )}
        </div>
      ) : null}

      {failed ? (
        <div className="result-bar">
          <div className="result-note">CONNECTION // {message.error ? 'FAILED' : 'OFFLINE'}</div>
          <div className="result-actions">
            <button className="btn btn-ghost btn-sm" type="button" onClick={onRegenerate}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-refresh" />
              </svg>
              {t('settings.connection.probe')}
            </button>
            <button className="btn btn-primary btn-sm" type="button" onClick={onSettings}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-ws-gear" />
              </svg>
              {t('settings.connection.title')}
            </button>
            <SlotHost
              slot="workspace.generation.actions"
              context={{ message, session: null, openImage }}
            />
          </div>
        </div>
      ) : null}

      {!running && !failed && !cancelled ? (
        <div className="result-bar">
          <div className="result-note">
            BATCH <b>{message.batch}</b> · {t('workspace.generation.seedLocked')} ·{' '}
            {t('workspace.generation.batchYield', message.count)}
          </div>
          <div className="result-actions">
            <button className="btn btn-ghost btn-sm" type="button" onClick={onCopyPrompt}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-copy" />
              </svg>
              {t('workspace.generation.copyPrompt')}
            </button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={onDownloadAll}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-download" />
              </svg>
              {t('workspace.generation.downloadAll')}
            </button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={onArchiveAll}>
              <svg className="icon" aria-hidden="true">
                <use href="#i-bookmark" />
              </svg>
              {t('workspace.generation.archiveAll')}
            </button>
            {archive && canUploadArchive ? (
              <button className="btn btn-primary btn-sm" type="button" onClick={onUpload}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-upload" />
                </svg>
                {t('workspace.archiveUpload.title')}
              </button>
            ) : (
              <button className="btn btn-primary btn-sm" type="button" onClick={onIterate}>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-sparkles" />
                </svg>
                {t('workspace.generation.iterate')}
              </button>
            )}
            <SlotHost
              slot="workspace.generation.actions"
              context={{ message, session: null, openImage }}
            />
          </div>
        </div>
      ) : null}
    </article>
  )
}