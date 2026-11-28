import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { WorkspaceBlobCipher } from './workspace-snapshot'

export const MAX_THUMBNAIL_BYTES = 512 * 1024
export const THUMBNAIL_NAME_RE = /^th-[0-9a-f]{16}\.jpg$/

const JPEG_DATA_URL_RE = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/

export function isThumbnailName(value: string): boolean {
  return THUMBNAIL_NAME_RE.test(value)
}

export interface StoredThumbnail {
  ref: string
  bytes: number
  reused: boolean
}

/** 用户数据目录下的固定图库：文件名由内容派生，写入幂等 */
export class WorkspaceAssets {
  readonly root: string

  constructor(
    root: string,
    private readonly cipher?: WorkspaceBlobCipher,
  ) {
    this.root = root
    mkdirSync(root, { recursive: true })
  }

  write(dataUrl: string): StoredThumbnail {
    const match = JPEG_DATA_URL_RE.exec(dataUrl)
    if (!match) throw new Error('缩略图只接受 JPEG 内联数据')
    const payload = match[1]!
    if (payload.length % 4 !== 0) throw new Error('缩略图数据不完整')
    const data = Buffer.from(payload, 'base64')
    if (!data.byteLength) throw new Error('缩略图数据为空')
    if (data.byteLength > MAX_THUMBNAIL_BYTES) throw new Error('缩略图超过 512 KiB 限制')
    const ref = `th-${createHash('sha256').update(data).digest('hex').slice(0, 16)}.jpg`
    const target = this.pathFor(ref)
    if (existsSync(target)) return { ref, bytes: statSync(target).size, reused: true }
    const temporary = join(this.root, `.tmp-${randomUUID()}`)
    const stored = this.cipher?.sealBlob(data) ?? data
    try {
      writeFileSync(temporary, stored, { flag: 'wx' })
      renameSync(temporary, target)
    } catch (error) {
      rmSync(temporary, { force: true })
      if (existsSync(target)) return { ref, bytes: statSync(target).size, reused: true }
      throw error
    }
    return { ref, bytes: data.byteLength, reused: false }
  }

  pathFor(name: string): string {
    if (!isThumbnailName(name)) throw new Error('缩略图名不合法')
    return join(this.root, name)
  }

  read(name: string): Buffer | null {
    if (!isThumbnailName(name)) return null
    const target = join(this.root, name)
    if (!existsSync(target)) return null
    const raw = readFileSync(target)
    return this.cipher?.openBlob(raw) ?? raw
  }

  bytesFor(name: string): number | null {
    if (!isThumbnailName(name)) return null
    const target = join(this.root, name)
    if (!existsSync(target)) return null
    return statSync(target).size
  }

  list(): string[] {
    return readdirSync(this.root).filter((name) => isThumbnailName(name))
  }

  /** 启动时把历史裸缩略图原地升级为密文，避免未访问文件长期明文残留。 */
  migrateAtRest(): void {
    if (!this.cipher) return
    for (const name of this.list()) {
      const target = join(this.root, name)
      const raw = readFileSync(target)
      if (this.cipher.isSealedBlob(raw)) continue
      const temporary = join(this.root, `.tmp-${randomUUID()}`)
      try {
        writeFileSync(temporary, this.cipher.sealBlob(raw), { flag: 'wx' })
        renameSync(temporary, target)
      } catch {
        rmSync(temporary, { force: true })
      }
    }
  }

  remove(name: string): void {
    if (!isThumbnailName(name)) return
    rmSync(join(this.root, name), { force: true })
  }
}