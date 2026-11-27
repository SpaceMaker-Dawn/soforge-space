import { useMemo, useState, type CSSProperties, type MouseEvent } from 'react'
import { imageAltText, imageLabelText } from '@/workspace/utils'
import type { WorkspaceImage } from '@/workspace/types'
import { useI18n } from '@/i18n'

export interface WorkspaceShotCardProps {
  image: WorkspaceImage
  ratioCss: string
  ordinal: string
  className?: string
  onZoom: (image: WorkspaceImage) => void
  onDownload: (image: WorkspaceImage) => void
  onArchive: (image: WorkspaceImage) => void
}

export function WorkspaceShotCard({
  image,
  ratioCss,
  ordinal,
  className,
  onZoom,
  onDownload,
  onArchive,
}: WorkspaceShotCardProps) {
  const { t } = useI18n()
  const [broken, setBroken] = useState(false)

  const shotStyle = useMemo(
    () => ({ '--shot-ratio': image.ratioCss || ratioCss }) as CSSProperties,
    [image.ratioCss, ratioCss],
  )
  const shortCaption = imageLabelText(image.label).split(' · ').slice(0, 2).join(' · ')
  const altText = imageAltText(image.label)

  function onFigureClick(event: MouseEvent<HTMLElement>) {
    if ((event.target as HTMLElement | null)?.closest('button')) return
    onZoom(image)
  }

  return (
    <figure
      className={`shot${image.archived ? ' is-archived' : ''}${className ? ` ${className}` : ''}`}
      style={shotStyle}
      onClick={onFigureClick}
    >
      {broken ? null : <img src={image.src} alt={altText} onError={() => setBroken(true)} />}
      <span className="shot-index">{ordinal}</span>
      <div className="shot-tools">
        <button
          type="button"
          aria-label={t('workspace.shot.preview', { n: ordinal })}
          onClick={() => onZoom(image)}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#i-zoom" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={t('workspace.shot.download', { n: ordinal })}
          onClick={() => onDownload(image)}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#i-download" />
          </svg>
        </button>
        <button
          type="button"
          className={image.archived ? 'is-on' : undefined}
          aria-label={t('workspace.shot.archive', { n: ordinal })}
          aria-pressed={image.archived}
          onClick={() => onArchive(image)}
        >
          <svg className="icon" aria-hidden="true">
            <use href="#i-bookmark" />
          </svg>
        </button>
      </div>
      <figcaption className="shot-caption">
        <span>{shortCaption}</span>
        <span className="state">
          {image.archived ? t('workspace.shot.archived') : t('workspace.shot.pending')}
        </span>
      </figcaption>
    </figure>
  )
}