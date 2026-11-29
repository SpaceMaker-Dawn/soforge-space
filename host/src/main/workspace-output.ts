import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { net } from 'electron'
import type { SaveWorkspaceOutputArgs, WorkspaceOutputSaved } from '@spaceforge/harness-protocol'
import type { WorkspaceDb } from './workspace-db'

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
}

function safeSegment(value: string, fallback: string) {
  const cleaned = value
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[-.]+/, '')
    .slice(0, 120)
  return cleaned || fallback
}

function assertEndpoint(raw: string) {
  const url = new URL(raw)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('ComfyUI 只支持 http/https')
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

export function mimeForPath(path: string) {
  return MIME[extname(path).toLowerCase()] ?? 'application/octet-stream'
}

export async function saveComfyOutput(
  db: WorkspaceDb,
  userId: string,
  args: SaveWorkspaceOutputArgs,
): Promise<WorkspaceOutputSaved> {
  const root = db.workspacePath(userId, args.workspaceId)
  if (!root) throw new Error('工作区不存在，无法保存产出')
  if (!args.image || typeof args.image.filename !== 'string' || !args.image.filename) {
    throw new Error('ComfyUI 未返回产出文件名')
  }

  const endpoint = assertEndpoint(args.endpoint)
  const params = new URLSearchParams({
    filename: args.image.filename,
    subfolder: args.image.subfolder ?? '',
    type: args.image.type ?? 'output',
  })
  const response = await net.fetch(`${endpoint}/view?${params.toString()}`)
  if (!response.ok) throw new Error(`读取 ComfyUI 产出失败（HTTP ${response.status}）`)
  const bytes = Buffer.from(await response.arrayBuffer())

  const sessionDir = safeSegment(args.sessionId, 'session')
  const directory = join(root, 'outputs', sessionDir)
  mkdirSync(directory, { recursive: true })
  const suffix = extname(args.image.filename) || '.png'
  const stem = safeSegment(args.name, 'image')
  let file = join(directory, `${stem}${suffix}`)
  let serial = 1
  while (existsSync(file)) {
    file = join(directory, `${stem}-${serial}${suffix}`)
    serial += 1
  }
  writeFileSync(file, bytes)
  return { workspaceId: args.workspaceId, relPath: `outputs/${sessionDir}/${basename(file)}` }
}
