import { describe, expect, test } from 'vitest'
import { localWorkspaceUser, requireLocalWorkspaceSession } from '../../src/main/workspace-access'

describe('localWorkspaceUser', () => {
  test('requires a signed-in account', () => {
    expect(requireLocalWorkspaceSession(() => 'user-1')).toBe('user-1')
    expect(() => requireLocalWorkspaceSession(() => null)).toThrow('未登录')
  })

  test('accepts the signed-in account', () => {
    expect(localWorkspaceUser(() => 'user-1', 'user-1')).toBe('user-1')
  })

  test('rejects signed-out access', () => {
    expect(() => localWorkspaceUser(() => null, 'user-1')).toThrow('未登录')
  })

  test('rejects missing user ids', () => {
    expect(() => localWorkspaceUser(() => 'user-1', undefined)).toThrow('缺少用户标识')
    expect(() => localWorkspaceUser(() => 'user-1', '')).toThrow('缺少用户标识')
  })

  test('rejects another account', () => {
    expect(() => localWorkspaceUser(() => 'user-1', 'user-2')).toThrow('不属于当前登录账号')
  })
})
