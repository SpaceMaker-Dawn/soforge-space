import { useEffect, useMemo } from 'react'
import { useI18n } from '@/i18n'

export interface LightboxItem {
  src: string
  caption: string
  alt: string
}

export interface ImageLightboxProps {
  items: LightboxItem[]
  index: number | null
  onClose: () => void
  onStep: (direction: number) => void
}

export function ImageLightbox({ items, index, onClose, onStep }: ImageLightboxProps) {
  const { t } = useI18n()

  const current = index === null ? null : items[index] ?? null
  const counter = useMemo(() => {
    if (index === null) return ''
    return `${String(index + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`
  }, [index, items.length])

  useEffect(() => {
    if (index === null) return
    function onKeydown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        onStep(-1)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        onStep(1)
      }
    }
    window.addEventListener('keydown', onKeydown)
    return () => window.removeEventListener('keydown', onKeydown)
  }, [index, onClose, onStep])

  if (!current) return null

  return (
    <div
      className="lightbox is-open"
      role="dialog"
      aria-modal="true"
      aria-label={t('workspace.generation.imageAlt', { label: current.caption })}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <button className="lightbox-close" type="button" aria-label={t('window.close')} onClick={onClose}>
        <svg className="icon">
          <use href="#i-close" />
        </svg>
      </button>
      <button
        className="lightbox-nav prev"
        type="button"
        aria-label={t('workspace.generation.prevImage')}
        onClick={() => onStep(-1)}
      >
        <svg className="icon">
          <use href="#i-chevron-left" />
        </svg>
      </button>
      <figure className="lightbox-figure">
        <img className="lightbox-img" src={current.src} alt={current.alt} />
        <figcaption className="lightbox-caption">
          <span>{current.caption}</span>
          <span className="mono">{counter}</span>
        </figcaption>
      </figure>
      <button
        className="lightbox-nav next"
        type="button"
        aria-label={t('workspace.generation.nextImage')}
        onClick={() => onStep(1)}
      >
        <svg className="icon">
          <use href="#i-chevron-right" />
        </svg>
      </button>
    </div>
  )
}