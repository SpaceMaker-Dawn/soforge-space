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

/**
 * 1093 第二批必修#2：加密容器**解不开**（≠ 数据库损坏）。
 *
 * - `header`：容器自身的帧头不合法（件被截断、被换成明文库、或根本不是本程序写的）；
 * - `auth`：帧头完好但密钥侧失败——`workspace.key.bin` 解不出（safeStorage 换机/账户重置），
 *   或 AES-GCM 认证不过（容器与密钥不成对，例如从别的机器还原了 `.enc`）。
 *   此时**原件是完整的**，成对还原密钥或交第三方即可抢救。
 *
 * 单列一类的理由：把它当「损坏」自动隔离 = 未经确认就搬走用户唯一的存档（DEF-20① 的根因）。
 * 调用方（`WorkspaceDb`）必须先经显式确认闸门才允许动件，默认分支是「保留原件并退出」。
 */
export class WorkspaceUnsealableError extends Error {
  readonly reason: 'header' | 'auth'

  constructor(reason: 'header' | 'auth', message: string) {
    super(message)
    this.name = 'WorkspaceUnsealableError'
    this.reason = reason
  }
}

const MAGIC = Buffer.from('SFDB1', 'ascii')
const IV_BYTES = 12
const TAG_BYTES = 16
const KEY_BYTES = 32

/**
 * 第四批应修#4：密文帧的固定开销 = MAGIC + IV + GCM tag。
 *
 * AES-256-GCM 的密文长度与明文逐字节等长，所以「明文镜像多长 ⇒ 容器该多长」是**可算的**，
 * 不必解密就能判出容器是否被外部删掉或换成了别的件（`WorkspaceDb.flushWrites()` 的同字节跳过要用它）。
 */
export function sealedByteLength(plainBytes: number): number {
  return plainBytes + MAGIC.byteLength + IV_BYTES + TAG_BYTES
}

/**
 * 工作台 SQLite 快照的静态加密容器。
 *
 * 数据库以内存页运行；落盘时序列化为整库快照，用随机 AES-256-GCM 数据密钥加密。
 * 数据密钥本身由 safeStorage 封装；系统安全存储不可用时只保留内存库，不写明文。
 */
export class EncryptedWorkspaceSnapshot implements WorkspaceBlobCipher {
  readonly dataFile: string
  readonly keyFile: string
  private readonly protector: WorkspaceKeyProtector
  private readonly key: Buffer
  readonly persistent: boolean
  /**
   * 1093 第二批必修#5：本轮构造是否**新建**了 `workspace.key.bin`。
   *
   * 构造期 `loadOrCreateKey()` 在密钥件缺失时会生成并落盘新密钥——它是「取消」路径上唯一的一次写盘，
   * 所以取消侧口径只能写成「除 `workspace.key.bin` 外不动存档」而非零副作用（该件与存档内容无关，但确实是启动期写入）。闸门文案据此如实说明。
   */
  readonly keyFileCreated: boolean

  constructor(userDataDir: string, protector: WorkspaceKeyProtector) {
    mkdirSync(userDataDir, { recursive: true })
    this.dataFile = join(userDataDir, 'workspace.db.enc')
    this.keyFile = join(userDataDir, 'workspace.key.bin')
    this.protector = protector
    this.persistent = protector.available()
    const loaded = this.loadOrCreateKey()
    this.key = loaded.key
    this.keyFileCreated = loaded.created
  }

  private loadOrCreateKey(): { key: Buffer; created: boolean } {
    if (!this.persistent) return { key: randomBytes(KEY_BYTES), created: false }
    if (existsSync(this.keyFile)) {
      const sealed = readFileSync(this.keyFile, 'utf8').trim()
      let decoded: { key?: unknown }
      try {
        decoded = JSON.parse(this.protector.open(sealed)) as { key?: unknown }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        throw new WorkspaceUnsealableError('auth', `工作台密钥无法解开：${message}`)
      }
      if (typeof decoded.key !== 'string') throw new Error('工作台加密密钥格式不合法')
      const key = Buffer.from(decoded.key, 'base64')
      if (key.byteLength !== KEY_BYTES) throw new Error('工作台加密密钥长度不合法')
      return { key, created: false }
    }
    const key = randomBytes(KEY_BYTES)
    this.writeFileAtomic(
      this.keyFile,
      this.protector.seal(JSON.stringify({ key: key.toString('base64') })),
    )
    return { key, created: true }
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
    // 帧头/长度不合 → 容器本身不是本程序写出的密文静件（`header`）。
    if (raw.byteLength < MAGIC.byteLength + IV_BYTES + TAG_BYTES || !raw.subarray(0, MAGIC.byteLength).equals(MAGIC)) {
      throw new WorkspaceUnsealableError('header', '工作台数据库快照格式不合法')
    }
    const ivStart = MAGIC.byteLength
    const tagStart = ivStart + IV_BYTES
    const bodyStart = tagStart + TAG_BYTES
    const iv = raw.subarray(ivStart, tagStart)
    const tag = raw.subarray(tagStart, bodyStart)
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv)
    decipher.setAuthTag(tag)
    try {
      return Buffer.concat([decipher.update(raw.subarray(bodyStart)), decipher.final()])
    } catch (error) {
      // GCM 认证失败（`auth`）：容器与本机密钥不成对。原件字节完好，绝不等于「数据坏了」。
      const message = error instanceof Error ? error.message : String(error)
      throw new WorkspaceUnsealableError('auth', `工作台存档与本机密钥不成对：${message}`)
    }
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
