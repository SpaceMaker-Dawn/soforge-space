import { translate } from '@/i18n'
import { writeClipboard } from '@/services/desktop'
import { skillTitle } from '@/services/skills'
import type { WorkspaceImageLabel } from './types'

const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function createUlid(now = Date.now()) {
  let time = Math.max(0, Math.floor(now))
  let timePart = ''
  for (let index = 0; index < 10; index += 1) {
    timePart = ULID_ALPHABET[time % 32]! + timePart
    time = Math.floor(time / 32)
  }

  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }

  let randomPart = ''
  for (const byte of bytes) randomPart += ULID_ALPHABET[byte % 32]!
  return timePart + randomPart
}

export function createImageThumbnail(file: Blob, maxSize = 480): Promise<string> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const image = new Image()
    const finish = (result: string) => {
      URL.revokeObjectURL(url)
      resolve(result)
    }
    image.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      const context = canvas.getContext('2d')
      if (!context) {
        finish('')
        return
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      finish(canvas.toDataURL('image/jpeg', 0.82))
    }
    image.onerror = () => finish('')
    image.src = url
  })
}

export function imageLabelText(label: WorkspaceImageLabel): string {
  if (label.kind === 'stage') return translate(`workspace.stages.${label.stage}`)
  return `${skillTitle(label.mode)} · ${String(label.index + 1).padStart(2, '0')}`
}

export function imageAltText(label: WorkspaceImageLabel): string {
  return translate('workspace.generation.imageAlt', { label: imageLabelText(label) })
}

export async function copyPlainText(text: string): Promise<boolean> {
  try {
    await writeClipboard(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  }
}

export function downloadImage(src: string, filename: string) {
  const link = document.createElement('a')
  link.href = src
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
}

export function formatDate(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
}