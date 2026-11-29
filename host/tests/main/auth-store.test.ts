import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AuthSession } from '@spaceforge/harness-protocol'

const mocks = vi.hoisted(() => ({ encryptionAvailable: true, renameError: false }))

vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => mocks.encryptionAvailable,
    encryptString: (value: string) => Buffer.from(`encrypted:${value}`).toString('base64'),
    decryptString: (value: Buffer) => Buffer.from(value.toString('utf8'), 'base64').toString().replace(/^encrypted:/, ''),
  },
}))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    renameSync: (from: string, to: string) => {
      if (mocks.renameError) throw new Error('rename failed')
      actual.renameSync(from, to)
    },
  }
})

import { AuthStore } from '@host/main/auth-store'

const roots: string[] = []

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'sf-auth-store-'))
  roots.push(root)
  return root
}

function session(userId = 'user-a', token = 'test-access-token'): AuthSession {
  return {
    token,
    refreshToken: `test-refresh-${userId}`,
    expiresAt: 2_000_000_000_000,
    user: {
      id: userId,
      email: `${userId}@example.test`,
      nickname: userId,
      avatarUrl: '',
      role: 'member',
      levelCode: '',
      vipLevel: 'none',
      vipExpireAt: -1,
    },
  }
}

beforeEach(() => {
  mocks.encryptionAvailable = true
  mocks.renameError = false
})

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('AuthStore 持久化', () => {
  test('保持登录的密文可由新实例恢复', () => {
    const root = tempRoot()
    const store = new AuthStore(root)
    expect(store.save(session(), true)).toBe(true)
    expect(readFileSync(join(root, 'auth.bin'), 'utf8')).not.toContain('test-access-token')

    const reopened = new AuthStore(root)
    expect(reopened.load()).toEqual({ session: session(), persisted: true })
    expect(reopened.currentUserId()).toBe('user-a')
  })

  test('仅内存会话不会因为系统支持加密而被标为已持久化', () => {
    const store = new AuthStore(tempRoot())
    expect(store.save(session(), false)).toBe(false)
    expect(store.load()).toEqual({ session: session(), persisted: false })
  })

  test('不保持登录会删除旧磁盘凭证', () => {
    const root = tempRoot()
    const store = new AuthStore(root)
    store.save(session('user-old'), true)
    expect(store.save(session('user-new'), false)).toBe(false)
    expect(existsSync(join(root, 'auth.bin'))).toBe(false)
    expect(new AuthStore(root).load()).toEqual({ session: null, persisted: false })
    expect(store.currentUserId()).toBe('user-new')
  })

  test('安全存储不可用时只保留内存会话', () => {
    const root = tempRoot()
    mocks.encryptionAvailable = false
    const store = new AuthStore(root)
    expect(store.save(session(), true)).toBe(false)
    expect(store.currentAccessToken()).toBe('test-access-token')
    expect(existsSync(join(root, 'auth.bin'))).toBe(false)
    expect(new AuthStore(root).load()).toEqual({ session: null, persisted: false })
  })

  test('损坏凭证被清理并回到未登录态', () => {
    const root = tempRoot()
    writeFileSync(join(root, 'auth.bin'), 'not-encrypted-json')
    expect(new AuthStore(root).load()).toEqual({ session: null, persisted: false })
    expect(existsSync(join(root, 'auth.bin'))).toBe(false)
  })

  test('原子替换失败保留旧凭证并清理临时文件', () => {
    const root = tempRoot()
    const store = new AuthStore(root)
    store.save(session('user-old'), true)
    const before = readFileSync(join(root, 'auth.bin'))

    mocks.renameError = true
    expect(() => store.save(session('user-new'), true)).toThrow('rename failed')
    expect(readFileSync(join(root, 'auth.bin'))).toEqual(before)
    expect(existsSync(join(root, 'auth.bin.tmp'))).toBe(false)
    expect(store.currentUserId()).toBe('user-old')
    expect(store.load()).toEqual({ session: session('user-old'), persisted: true })
  })
})
