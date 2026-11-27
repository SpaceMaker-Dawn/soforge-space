import { describe, expect, test } from 'vitest'
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import {
  createWorkbenchDeviceKey,
  exportPrivateKeyPem,
  verifyWorkbenchLicense,
} from '../../src/main/workbench-license-core'

function tokenFor(
  overrides: Record<string, unknown> = {},
  signedWith?: ReturnType<typeof generateKeyPairSync>['privateKey'],
): { token: string; deviceKey: string; publicKey: string } {
  const device = signedWith
    ? {
        privateKey: signedWith,
        publicKey: Buffer.from(
          createPublicKey(signedWith).export({ type: 'spki', format: 'der' }),
        ).toString('base64url'),
      }
    : createWorkbenchDeviceKey()
  const nowSeconds = Math.floor(Date.now() / 1000)
  const header = Buffer.from(JSON.stringify({ alg: 'EdDSA', kid: 'account-1' })).toString('base64url')
  const payload = Buffer.from(
    JSON.stringify({
      userId: 'user-1',
      sid: 'sid-1',
      sub: 'user-1',
      deviceKey: device.publicKey,
      vipLevel: 'vip',
      vipExpireAt: Date.now() + 60 * 60 * 1000,
      typ: 'workbench-license',
      iss: 'spaceforge-account',
      iat: nowSeconds,
      nbf: nowSeconds,
      exp: nowSeconds + 60 * 60,
      ...overrides,
    }),
  ).toString('base64url')
  const signature = sign(
    null,
    Buffer.from(`${header}.${payload}`, 'utf8'),
    device.privateKey,
  ).toString('base64url')
  const publicKey = createPublicKey(device.privateKey).export({ type: 'spki', format: 'pem' }).toString()
  return { token: `${header}.${payload}.${signature}`, deviceKey: device.publicKey, publicKey }
}

describe('工作台设备许可验签', () => {
  test('正确签名、设备与会员状态可通过', () => {
    const { token, deviceKey, publicKey } = tokenFor()
    const verified = verifyWorkbenchLicense(token, publicKey, {
      deviceKey,
      sessionId: 'sid-1',
      keyId: 'account-1',
      issuer: 'spaceforge-account',
    })
    expect(verified.userId).toBe('user-1')
    expect(verified.vipLevel).toBe('vip')
  })

  test('换设备、篡改载荷与过期许可均拒绝', () => {
    const { token, publicKey, deviceKey } = tokenFor()
    expect(() =>
      verifyWorkbenchLicense(token, publicKey, {
        deviceKey: 'other-device-key',
        sessionId: 'sid-1',
        keyId: 'account-1',
      }),
    ).toThrow('设备不匹配')
    expect(() =>
      verifyWorkbenchLicense(token, publicKey, {
        deviceKey,
        sessionId: 'other-session',
        keyId: 'account-1',
      }),
    ).toThrow('登录会话不匹配')

    const [header, payload, signature] = token.split('.')
    const tampered = Buffer.from(
      JSON.stringify({ ...JSON.parse(Buffer.from(payload!, 'base64url').toString()), userId: 'user-2' }),
    ).toString('base64url')
    expect(() =>
      verifyWorkbenchLicense(`${header}.${tampered}.${signature}`, publicKey, {
        deviceKey: JSON.parse(Buffer.from(payload!, 'base64url').toString()).deviceKey,
        sessionId: 'sid-1',
        keyId: 'account-1',
      }),
    ).toThrow('签名无效')

    const expired = tokenFor({ exp: Math.floor(Date.now() / 1000) - 1 })
    expect(() =>
      verifyWorkbenchLicense(expired.token, expired.publicKey, {
        deviceKey: expired.deviceKey,
        sessionId: 'sid-1',
        keyId: 'account-1',
      }),
    ).toThrow('已过期')
  })

  test('设备私钥可导出后恢复且公钥保持一致', () => {
    const generated = generateKeyPairSync('ed25519')
    const first = {
      privateKey: generated.privateKey,
      publicKey: Buffer.from(
        createPublicKey(generated.privateKey).export({ type: 'spki', format: 'der' }),
      ).toString('base64url'),
    }
    const restored = createPrivateKey(exportPrivateKeyPem(generated.privateKey))
    const restoredKey = Buffer.from(
      createPublicKey(restored).export({ type: 'spki', format: 'der' }),
    ).toString('base64url')
    expect(restoredKey).toBe(first.publicKey)
  })
})
