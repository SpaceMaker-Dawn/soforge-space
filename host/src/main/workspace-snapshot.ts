import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** 由主进程实现：用操作系统安全存储保护 AES 数据密钥。测试可注入内存实现。 */
export interface WorkspaceKeyProtector {
  available(): boolean
  seal(value: string): string
  open(value: string): string
}

export interface WorkspaceBlobCipher {
  sealBlob(data: Uint8Array): Buffer
  openBlob(data: Buffer): Buffer
  isSealedBlob(data: Buffer): boolean
}

const MAGIC = Buffer.from('SFDB1', 'ascii')
const IV_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 32

/**
 * 工作台 SQLite 快照的静态加密容器。
 *
 * 数据库以内存页运行；落盘时序列化为整库快照，用随机 AES-256-GCM 数据密钥加密。
 * 数据密钥本身由 safeStorage 封装；系统安全存储不可用时只保留内存库，不写明文。
 */
export class EncryptedWorkspaceSnapshot implements WorkspaceBlobCipher {
  readonly dataFile: string
  private readonly keyFile: string
  private readonly protector: WorkspaceKeyProtector
  private readonly key: Buffer
  readonly persistent: boolean

  constructor(userDataDir: string, protector: WorkspaceKeyProtector) {
    mkdirSync(userDataDir, { recursive: true })
    this.dataFile = join(userDataDir, 'workspace.db.enc')
    this.keyFile = join(userDataDir, 'workspace.key.bin')
    this.protector = protector
    this.persistent = protector.available()
    this.key = this.loadOrCreateKey()
  }

  private loadOrCreateKey(): Buffer {
    if (!this.persistent) return randomBytes(KEY_BYTES)
    if (existsSync(this.keyFile)) {
      const sealed = readFileSync(this.keyFile, 'utf8').trim()
      const decoded = JSON.parse(this.protector.open(sealed)) as { key?: unknown }
      if (typeof decoded.key !== 'string') throw new Error('工作台加密密钥格式不合法')
      const key = Buffer.from(decoded.key, 'base64')
      if (key.byteLength !== KEY_BYTES) throw new Error('工作台加密密钥长度不合法')
      return key
    }
    const key = randomBytes(KEY_BYTES)
    this.writeFileAtomic(
      this.keyFile,
      this.protector.seal(JSON.stringify({ key: key.toString('base64') })),
    )
    return key
  }

  hasSnapshot(): boolean {
    return this.persistent && existsSync(this.dataFile)
  }

  load(): Uint8Array | null {
    if (!this.hasSnapshot()) return null
    return this.decrypt(readFileSync(this.dataFile))
  }

  save(bytes: Uint8Array): void {
    if (!this.persistent) return
    this.writeFileAtomic(this.dataFile, this.encrypt(bytes))
  }

  /** 内部备份同样写加密容器，避免备份目录成为明文侧信道。 */
  saveTo(destination: string, bytes: Uint8Array): void {
    if (!this.persistent) throw new Error('系统安全存储不可用，无法创建加密备份')
    this.writeFileAtomic(destination, this.encrypt(bytes))
  }

  remove(): void {
    rmSync(this.dataFile, { force: true })
  }

  sealBlob(data: Uint8Array): Buffer {
    return this.encrypt(data)
  }

  isSealedBlob(data: Buffer): boolean {
    return data.byteLength >= MAGIC.byteLength && data.subarray(0, MAGIC.byteLength).equals(MAGIC)
  }

  /** 旧版本缩略图仍是裸 JPEG；读取时兼容，下一次写入自动升级为密文。 */
  openBlob(data: Buffer): Buffer {
    if (data.byteLength < MAGIC.byteLength || !data.subarray(0, MAGIC.byteLength).equals(MAGIC)) {
      return data
    }
    return Buffer.from(this.decrypt(data))
  }

  private encrypt(bytes: Uint8Array): Buffer {
    const iv = randomBytes(IV_BYTES)
    const cipher = createCipheriv('aes-256-gcm', this.key, iv)
    const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()])
    return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), ciphertext])
  }

  private decrypt(raw: Buffer): Uint8Array {
    if (raw.byteLength < MAGIC.byteLength + IV_BYTES + TAG_BYTES || !raw.subarray(0, MAGIC.byteLength).equals(MAGIC)) {
      throw new Error('工作台数据库快照格式不合法')
    }
    const ivStart = MAGIC.byteLength
    const tagStart = ivStart + IV_BYTES
    const bodyStart = tagStart + TAG_BYTES
    const iv = raw.subarray(ivStart, tagStart)
    const tag = raw.subarray(tagStart, bodyStart)
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(raw.subarray(bodyStart)), decipher.final()])
  }

  private writeFileAtomic(destination: string, content: string | Buffer): void {
    mkdirSync(dirname(destination), { recursive: true })
    const temporary = `${destination}.${randomBytes(8).toString('hex')}.tmp`
    try {
      writeFileSync(temporary, content, { mode: 0o600 })
      try {
        renameSync(temporary, destination)
      } catch {
        // Windows 不允许 rename 覆盖既有文件；删除后再替换。
        rmSync(destination, { force: true })
        renameSync(temporary, destination)
      }
    } catch (error) {
      rmSync(temporary, { force: true })
      throw error
    }
  }
}
