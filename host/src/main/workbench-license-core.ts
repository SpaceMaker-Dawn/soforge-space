import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  verify,
  type KeyObject,
} from 'node:crypto'

export interface WorkbenchLicenseDeviceKey {
  privateKey: KeyObject
  /** DER/SPKI base64url；同时写入许可声明，防止跨设备复用。 */
  publicKey: string
}

export interface VerifiedWorkbenchLicense {
  userId: string
  sessionId: string
  deviceKey: string
  vipLevel: string
  vipExpireAt: number
  expiresAt: number
  issuedAt: number
  keyId: string
  issuer: string
}

interface WorkbenchLicensePayload {
  userId?: unknown
  sid?: unknown
  deviceKey?: unknown
  vipLevel?: unknown
  vipExpireAt?: unknown
  typ?: unknown
  sub?: unknown
  iss?: unknown
  iat?: unknown
  nbf?: unknown
  exp?: unknown
}

export function createWorkbenchDeviceKey(rawPrivateKey?: string | null): WorkbenchLicenseDeviceKey {
  let privateKey: KeyObject
  if (rawPrivateKey) {
    privateKey = createPrivateKey(rawPrivateKey)
  } else {
    privateKey = generateKeyPairSync('ed25519').privateKey
  }
  const publicDer = createPublicKey(privateKey).export({ type: 'spki', format: 'der' })
  return { privateKey, publicKey: Buffer.from(publicDer).toString('base64url') }
}

export function exportPrivateKeyPem(privateKey: KeyObject): string {
  return privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
}

export function publicKeyFingerprint(publicKeyPem: string): string {
  return createHash('sha256').update(publicKeyPem).digest('hex')
}

function decodeJsonPart(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not object')
    return parsed as Record<string, unknown>
  } catch {
    throw new Error('工作台许可编码不合法')
  }
}

export function verifyWorkbenchLicense(
  token: string,
  publicKeyPem: string,
  expected: {
    deviceKey: string
    sessionId: string
    keyId: string
    issuer?: string
    now?: number
  },
): VerifiedWorkbenchLicense {
  const parts = token.split('.')
  if (parts.length !== 3 || parts.some((part) => !part)) throw new Error('工作台许可格式不合法')
  const header = decodeJsonPart(parts[0]!)
  if (header.alg !== 'EdDSA') throw new Error('工作台许可签名算法不合法')
  if (header.kid !== expected.keyId) throw new Error('工作台许可签名密钥不匹配')
  const signature = Buffer.from(parts[2]!, 'base64url')
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8')
  let publicKey: KeyObject
  try {
    publicKey = createPublicKey(publicKeyPem)
  } catch {
    throw new Error('工作台验签公钥不合法')
  }
  if (!verify(null, signed, publicKey, signature)) throw new Error('工作台许可签名无效')

  const payload = decodeJsonPart(parts[1]!) as WorkbenchLicensePayload
  const now = expected.now ?? Date.now()
  const userId = typeof payload.userId === 'string' ? payload.userId : ''
  const subject = typeof payload.sub === 'string' ? payload.sub : ''
  const sessionId = typeof payload.sid === 'string' ? payload.sid : ''
  const deviceKey = typeof payload.deviceKey === 'string' ? payload.deviceKey : ''
  const vipLevel = typeof payload.vipLevel === 'string' ? payload.vipLevel.toLowerCase() : ''
  const vipExpireAt = typeof payload.vipExpireAt === 'number' ? Math.trunc(payload.vipExpireAt) : -1
  const expiresAt = typeof payload.exp === 'number' ? Math.trunc(payload.exp) * 1000 : 0
  const issuedAt = typeof payload.iat === 'number' ? Math.trunc(payload.iat) * 1000 : 0
  const notBefore = typeof payload.nbf === 'number' ? Math.trunc(payload.nbf) * 1000 : 0
  const issuer = typeof payload.iss === 'string' ? payload.iss : ''

  if (payload.typ !== 'workbench-license') throw new Error('工作台许可类型不合法')
  if (!userId || subject !== userId) throw new Error('工作台许可账号不合法')
  if (!sessionId || sessionId !== expected.sessionId) throw new Error('工作台许可登录会话不匹配')
  if (!deviceKey || deviceKey !== expected.deviceKey) throw new Error('工作台许可设备不匹配')
  if (vipLevel !== 'vip' && vipLevel !== 'svip') throw new Error('工作台许可会员等级不合法')
  if (!Number.isFinite(vipExpireAt) || vipExpireAt < 0) throw new Error('工作台许可会员到期时间不合法')
  if (vipExpireAt > 0 && vipExpireAt <= now) throw new Error('工作台许可会员已到期')
  if (!expiresAt || expiresAt <= now) throw new Error('工作台许可已过期')
  if (notBefore > now + 60_000 || issuedAt > now + 60_000) throw new Error('工作台许可时间不合法')
  if (expected.issuer && issuer !== expected.issuer) throw new Error('工作台许可签发方不匹配')
  return {
    userId,
    sessionId,
    deviceKey,
    vipLevel,
    vipExpireAt,
    expiresAt,
    issuedAt,
    keyId: expected.keyId,
    issuer,
  }
}

/** 仅供匹配服务端许可中的 sid；access token 本身已由服务端校验。 */
export function accessTokenSessionId(token: string): string {
  const parts = token.split('.')
  if (parts.length !== 3) return ''
  try {
    const payload = decodeJsonPart(parts[1]!)
    return typeof payload.sid === 'string' ? payload.sid : ''
  } catch {
    return ''
  }
}
