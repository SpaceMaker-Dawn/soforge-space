import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { app, BrowserWindow, dialog } from 'electron'
import type { PickedFile, SaveImageEntry, SaveImagesResult } from '@spaceforge/harness-protocol'
import type { WorkflowFilePick } from '@spaceforge/harness-domain'
import { tNative } from './locale'

const MAX_IMAGE_BYTES = 50 * 1024 * 1024
const MAX_WORKFLOW_BYTES = 8 * 1024 * 1024

function mimeFor(name: string): string {
  switch (extname(name).toLowerCase()) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    default:
      return 'image/png'
  }
}

function sanitizeName(value: string, fallback: string): string {
  const raw = basename(value || fallback)
  const cleaned = raw.replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '-').trim()
  return cleaned || fallback
}

export async function pickImages(window: BrowserWindow, multiple: boolean): Promise<PickedFile[]> {
  const result = await dialog.showOpenDialog(window, {
    title: tNative('dialog.pickImages'),
    properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [{ name: tNative('dialog.imageFilter'), extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
  })
  if (result.canceled) return []
  const files: PickedFile[] = []
  for (const path of result.filePaths.slice(0, 8)) {
    const buffer = readFileSync(path)
    if (!buffer.byteLength || buffer.byteLength > MAX_IMAGE_BYTES) {
      throw new Error(tNative('error.imageTooLarge', { name: basename(path) }))
    }
    const copy = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
    files.push({ name: sanitizeName(path, 'reference.png'), mimeType: mimeFor(path), bytes: copy })
  }
  return files
}

export async function pickWorkflow(window: BrowserWindow): Promise<WorkflowFilePick> {
  const result = await dialog.showOpenDialog(window, {
    title: tNative('dialog.pickWorkflow'),
    properties: ['openFile'],
    filters: [{ name: tNative('dialog.workflowFilter'), extensions: ['json'] }],
  })
  const path = result.filePaths[0]
  if (result.canceled || !path) return { canceled: true }
  const buffer = readFileSync(path)
  if (!buffer.byteLength) throw new Error(tNative('error.emptyWorkflow'))
  if (buffer.byteLength > MAX_WORKFLOW_BYTES) throw new Error(tNative('error.workflowTooLarge'))
  return { canceled: false, name: basename(path), content: buffer.toString('utf8') }
}

function uniquePath(directory: string, name: string): string {
  const ext = extname(name)
  const stem = ext ? name.slice(0, -ext.length) : name
  let candidate = join(directory, name)
  let index = 2
  while (existsSync(candidate)) {
    candidate = join(directory, `${stem}-${index}${ext}`)
    index += 1
  }
  return candidate
}

export async function saveImages(
  window: BrowserWindow,
  suggestedName: string,
  images: SaveImageEntry[],
): Promise<SaveImagesResult> {
  if (!Array.isArray(images) || !images.length) throw new Error(tNative('error.noImages'))
  if (images.length > 16) throw new Error(tNative('error.tooManyImages'))
  const fallback = sanitizeName(suggestedName, 'spaceforge.png')

  if (images.length === 1) {
    const entry = images[0]!
    if (!(entry.bytes instanceof ArrayBuffer) || entry.bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error(tNative('error.invalidImage'))
    }
    const result = await dialog.showSaveDialog(window, {
      title: tNative('dialog.saveImage'),
      defaultPath: join(app.getPath('downloads'), sanitizeName(entry.name || fallback, fallback)),
      filters: [{ name: tNative('dialog.imageFilter'), extensions: ['png', 'jpg', 'webp'] }],
    })
    if (result.canceled || !result.filePath) return { saved: false, canceled: true }
    writeFileSync(result.filePath, Buffer.from(entry.bytes))
    return { saved: true, canceled: false, directory: basename(result.filePath) }
  }

  const result = await dialog.showOpenDialog(window, {
    title: tNative('dialog.pickDirectory'),
    properties: ['openDirectory', 'createDirectory'],
  })
  const directory = result.filePaths[0]
  if (result.canceled || !directory) return { saved: false, canceled: true }

  for (const entry of images) {
    if (!(entry.bytes instanceof ArrayBuffer) || entry.bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error(tNative('error.invalidImage'))
    }
    const name = sanitizeName(entry.name, fallback)
    writeFileSync(uniquePath(directory, name), Buffer.from(entry.bytes))
  }
  return { saved: true, canceled: false, directory }
}
