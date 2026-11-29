import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { net, safeStorage } from 'electron'
import type { WorkbenchLicenseFailureReason, WorkbenchLicenseStatus } from '@spaceforge/harness-protocol'
import {
  accessTokenSessionId,
  createWorkbenchDeviceKey,
  exportPrivateKeyPem,
  publicKeyFingerprint,
  verifyWorkbenchLicense,
  type VerifiedWorkbenchLicense,
  type WorkbenchLicenseDeviceKey,
} from './workbench-license-core'

interface StoredDevice {
  privateKeyPem: string
}

interface StoredLicenseKey {
  publicKeyPem: string
  keyId: string
  issuer: string
  fingerprint: string
}

interface StoredLicense {
  license: string
  publicKeyPem: string
  keyId: string
  issuer: string
  lastSeenAt: number
}

interface ApiEnvelope<T> {
  code: number
  message?: string
  data?: T
}

const CLOCK_ROLLBACK_TOLERANCE_MS = 5 * 60_000
const MAX_LICENSE_BYTES = 64 * 1024

export class WorkbenchLicenseError extends Error {
  constructor(
    readonly reason: WorkbenchLicenseFailureReason,
    message: string,
  ) {
    super(message)
    this.name = 'WorkbenchLicenseError'
  }
}

function readEncrypted<T>(file: string): T | null {
  if (!safeStorage.isEncryptionAvailable() || !existsSync(file)) return null
  try {
    const raw = readFileSync(file)
    if (raw.byteLength > MAX_LICENSE_BYTES) throw new Error('oversized')
    return JSON.parse(safeStorage.decryptString(raw)) as T
  } catch {
    try {
      rmSync(file, { force: true })
    } catch {}
    return null
  }
}

function writeEncrypted(file: string, value: unknown): void {
  if (!safeStorage.isEncryptionAvailable()) return
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, safeStorage.encryptString(JSON.stringify(value)), { mode: 0o600 })
}

function apiEnvelope<T>(value: unknown): T {
  const envelope = value as ApiEnvelope<T> | null
  if (!envelope || typeof envelope !== 'object' || envelope.code !== 0 || !envelope.data) {
    throw new Error(envelope?.message || '工作台许可服务响应不合法')
  }
  return envelope.data
}

/**
 * 主进程工作台准入事实源。
 *
 * 渲染层只能交入 access token；本类用固定 API 地址向服务端换取绑定当前设备公钥、
 * 由平台 Ed25519 私钥签名的短期许可。工作台 IPC 只认本地验签通过的许可，
 * 不再信任渲染层自行填写的 userId/vipLevel。
 */
export class WorkbenchLicenseManager {
  private readonly deviceFile: string
  private readonly keyFile: string
  private readonly licenseFile: string
  private device: WorkbenchLicenseDeviceKey | null = null
  private pinnedKey: StoredLicenseKey | null = null
  private cached: StoredLicense | null = null
  private loaded = false
  private lastPersistAt = 0
  private readonly touchTimer: NodeJS.Timeout

  constructor(
    userDataDir: string,
    private readonly apiBase: string,
    private readonly accessTokenProvider: () => string | null = () => null,
    private readonly fetcher: typeof net.fetch = net.fetch,
  ) {
    this.deviceFile = join(userDataDir, 'workbench-device.bin')
    this.keyFile = join(userDataDir, 'workbench-license-key.bin')
    this.licenseFile = join(userDataDir, 'workbench-license.bin')
    // 每分钟把本机已见时间写入密文，缩小系统时间回拨的窗口。
    this.touchTimer = setInterval(() => {
      try {
        this.requireAccess(undefined, this.accessTokenProvider() ?? undefined)
      } catch {}
    }, 60_000)
    this.touchTimer.unref?.()
  }

  private ensureLoaded(): void {
    if (this.loaded) return
    this.loaded = true
    const storedDevice = readEncrypted<StoredDevice>(this.deviceFile)
    if (storedDevice?.privateKeyPem) {
      try {
        this.device = createWorkbenchDeviceKey(storedDevice.privateKeyPem)
      } catch {
        this.device = null
      }
    }
    if (!this.device) {
      this.device = createWorkbenchDeviceKey()
      writeEncrypted(this.deviceFile, { privateKeyPem: exportPrivateKeyPem(this.device.privateKey) } satisfies StoredDevice)
    }
    this.pinnedKey = readEncrypted<StoredLicenseKey>(this.keyFile)
    this.cached = readEncrypted<StoredLicense>(this.licenseFile)
  }

  private getDevice(): WorkbenchLicenseDeviceKey {
    this.ensureLoaded()
    return this.device!
  }

  private async fetchPublicKey(): Promise<StoredLicenseKey> {
    if (this.pinnedKey?.publicKeyPem && this.pinnedKey.keyId) return this.pinnedKey
    const response = await this.fetcher(`${this.apiBase}/workbench/license-key`, { cache: 'no-store' })
    if (!response.ok) throw new Error(`工作台验签公钥获取失败（HTTP ${response.status}）`)
    const data = apiEnvelope<{ publicKey: string; keyId: string; issuer: string }>(await response.json())
    if (!data.publicKey || !data.keyId) throw new Error('工作台验签公钥响应不完整')
    const next: StoredLicenseKey = {
      publicKeyPem: data.publicKey,
      keyId: data.keyId,
      issuer: data.issuer || '',
      fingerprint: publicKeyFingerprint(data.publicKey),
    }
    if (this.pinnedKey && this.pinnedKey.fingerprint !== next.fingerprint) {
      throw new Error('工作台验签公钥已变更；请升级客户端或清除许可缓存后重新登录')
    }
    this.pinnedKey = next
    writeEncrypted(this.keyFile, next)
    return next
  }

  private statusOf(verified: VerifiedWorkbenchLicense): WorkbenchLicenseStatus {
    return {
      valid: true,
      userId: verified.userId,
      vipLevel: verified.vipLevel,
      vipExpireAt: verified.vipExpireAt,
      expiresAt: verified.expiresAt,
    }
  }

  private failure(reason: WorkbenchLicenseFailureReason): WorkbenchLicenseStatus {
    return { valid: false, userId: '', vipLevel: '', vipExpireAt: 0, expiresAt: 0, reason }
  }

  private verifyCached(now = Date.now(), accessToken?: string): VerifiedWorkbenchLicense {
    this.ensureLoaded()
    if (!this.cached) throw new WorkbenchLicenseError('notAuthenticated', '尚未取得工作台设备许可')
    const token = accessToken || this.accessTokenProvider() || ''
    if (!token) throw new WorkbenchLicenseError('notAuthenticated', '缺少登录会话')
    if (
      this.pinnedKey &&
      publicKeyFingerprint(this.cached.publicKeyPem) !== this.pinnedKey.fingerprint
    ) {
      throw new WorkbenchLicenseError('licenseInvalid', '工作台许可公钥与钉扎公钥不一致')
    }
    if (now + CLOCK_ROLLBACK_TOLERANCE_MS < this.cached.lastSeenAt) {
      throw new WorkbenchLicenseError('clockRollback', '检测到系统时间回拨，请联网重新校验会员身份')
    }
    let verified: VerifiedWorkbenchLicense
    try {
      verified = verifyWorkbenchLicense(this.cached.license, this.cached.publicKeyPem, {
        deviceKey: this.getDevice().publicKey,
        keyId: this.cached.keyId,
        issuer: this.cached.issuer || undefined,
        sessionId: accessTokenSessionId(token),
        now,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const reason: WorkbenchLicenseFailureReason = /设备/.test(message) ? 'deviceMismatch' : /过期/.test(message) ? 'licenseExpired' : 'licenseInvalid'
      throw new WorkbenchLicenseError(reason, message)
    }
    if (now >= verified.expiresAt) throw new WorkbenchLicenseError('licenseExpired', '工作台许可已过期')
    this.cached.lastSeenAt = Math.max(this.cached.lastSeenAt, now)
    if (now - this.lastPersistAt > 60_000) {
      this.lastPersistAt = now
      writeEncrypted(this.licenseFile, this.cached)
    }
    return verified
  }

  /** 供工作台 IPC 调用：验签失败、设备不符、会员到期或时间回拨均失败关闭。 */
  requireAccess(expectedUserId?: string, accessToken?: string): VerifiedWorkbenchLicense {
    const verified = this.verifyCached(Date.now(), accessToken)
    if (expectedUserId && verified.userId !== expectedUserId) {
      throw new WorkbenchLicenseError('deviceMismatch', '当前账号与工作台设备许可不匹配')
    }
    return verified
  }

  status(accessToken?: string, now = Date.now()): WorkbenchLicenseStatus {
    try {
      return this.statusOf(this.verifyCached(now, accessToken))
    } catch (error) {
      if (error instanceof WorkbenchLicenseError) return this.failure(error.reason)
      return this.failure('licenseInvalid')
    }
  }

  /** 在线换取/续签许可；网络失败时保留仍有效的本地签名许可。 */
  async refresh(accessToken: string): Promise<WorkbenchLicenseStatus> {
    if (!accessToken) return this.failure('notAuthenticated')
    const device = this.getDevice()
    let key: StoredLicenseKey
    try {
      key = await this.fetchPublicKey()
    } catch {
      return this.status(accessToken)
    }
    try {
      const response = await this.fetcher(`${this.apiBase}/workbench/license`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ devicePublicKey: device.publicKey }),
        cache: 'no-store',
      })
      if (response.status === 401) {
        this.clear()
        return this.failure('notAuthenticated')
      }
      if (response.status === 403) {
        this.clear()
        return this.failure('membershipRequired')
      }
      if (!response.ok) return this.status(accessToken)
      const data = apiEnvelope<{ license: string }>(await response.json())
      if (!data.license) {
        this.clear()
        return this.failure('licenseInvalid')
      }
      const now = Date.now()
      let verified: VerifiedWorkbenchLicense
      try {
        verified = verifyWorkbenchLicense(data.license, key.publicKeyPem, {
          deviceKey: device.publicKey,
          keyId: key.keyId,
          issuer: key.issuer || undefined,
          sessionId: accessTokenSessionId(accessToken),
          now,
        })
      } catch (error) {
        this.clear()
        throw error
      }
      this.cached = {
        license: data.license,
        publicKeyPem: key.publicKeyPem,
        keyId: key.keyId,
        issuer: key.issuer,
        lastSeenAt: now,
      }
      this.lastPersistAt = now
      writeEncrypted(this.licenseFile, this.cached)
      return this.statusOf(verified)
    } catch {
      return this.status(accessToken)
    }
  }

  flush(): void {
    if (!this.cached) return
    this.cached.lastSeenAt = Math.max(this.cached.lastSeenAt, Date.now())
    writeEncrypted(this.licenseFile, this.cached)
  }

  /** 登出或登录账号变化时丢弃旧许可；设备密钥与公钥钉扎保留。 */
  clear(): void {
    this.cached = null
    this.lastPersistAt = 0
    try {
      rmSync(this.licenseFile, { force: true })
    } catch {}
  }
}

/** 解析许可后端地址：环境变量 > 统一配置（config.yaml）> 打包态内置默认。 */
export function desktopApiBase(isPackaged: boolean, configuredBase = ''): string {
  const fromEnv = (
    process.env.SPACEFORGE_DESKTOP_API_BASE ||
    process.env.VITE_API_BASE_URL ||
    ''
  ).trim()
  if (fromEnv) return fromEnv.replace(/\/+$/, '')
  const fromConfig = configuredBase.trim()
  if (fromConfig) return fromConfig.replace(/\/+$/, '')
  return isPackaged ? 'https://api.krado.cn/api/v1' : 'http://127.0.0.1:8080/api/v1'
}
