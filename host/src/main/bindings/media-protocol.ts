import { existsSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { net, protocol } from 'electron'
import type { AuthStore } from '../auth-store'
import type { ComfyBridge } from '../comfy'
import type { WorkspaceDb } from '../workspace-db'
import { isThumbnailName } from '../workspace-assets'
import { mimeForPath } from '../workspace-output'

export const MEDIA_SCHEME = 'sf-media'

/**
 * sf-media 协议绑定（宿主投影）：工作区产物、缩略图与 ComfyUI 预览图。
 * 纯宿主能力：每请求现查当前账号，不经内核服务。
 */
export function registerMediaProtocol(comfy: ComfyBridge, db: WorkspaceDb, auth: AuthStore): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    try {
      const url = new URL(request.url)
      if (url.host === 'workspace' && url.pathname === '/view') {
        const workspaceId = url.searchParams.get('id') ?? ''
        const relPath = url.searchParams.get('path') ?? ''
        const userId = auth.currentUserId()
        if (!userId) return new Response('Not found', { status: 404 })
        const root = workspaceId ? db.workspacePath(userId, workspaceId) : null
        if (!root || !relPath) return new Response('Not found', { status: 404 })
        const outputsRoot = resolve(root, 'outputs')
        const target = resolve(root, relPath)
        if (!target.startsWith(outputsRoot + sep) || !existsSync(target)) {
          return new Response('Not found', { status: 404 })
        }
        const data = readFileSync(target)
        return new Response(new Uint8Array(data), {
          headers: { 'content-type': mimeForPath(target), 'cache-control': 'no-store' },
        })
      }
      if (url.host === 'thumbnails' && url.pathname === '/view') {
        const name = url.searchParams.get('name') ?? ''
        if (!isThumbnailName(name)) return new Response('Bad request', { status: 400 })
        const data = db.readThumbnail(name)
        if (!data) return new Response('Not found', { status: 404 })
        return new Response(new Uint8Array(data), {
          headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' },
        })
      }
      if (url.host !== 'comfy' || url.pathname !== '/view') {
        return new Response('Not found', { status: 404 })
      }
      const filename = url.searchParams.get('filename') ?? ''
      const subfolder = url.searchParams.get('subfolder') ?? ''
      const type = url.searchParams.get('type') ?? 'output'
      if (!filename || filename.includes('..') || subfolder.includes('..') || !/^[\w-]+$/.test(type)) {
        return new Response('Bad request', { status: 400 })
      }
      const endpoint = comfy.endpointFor(url.searchParams.get('endpoint') ?? '')
      const params = new URLSearchParams({ filename, subfolder, type })
      const response = await net.fetch(`${endpoint}/view?${params.toString()}`)
      const headers = new Headers(response.headers)
      headers.set('Cache-Control', 'no-store')
      return new Response(response.body, { status: response.status, headers })
    } catch {
      return new Response('Media unavailable', { status: 404 })
    }
  })
}
