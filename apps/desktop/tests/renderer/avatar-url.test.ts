import { describe, expect, test } from 'vitest'
import { resolveAccountAvatarUrl } from '@/services/avatar-url'

const ACCOUNT_API = 'https://api.krado.cn/api/v1'

describe('账号头像地址归一化', () => {
  test('相对媒体路径回落到账号 API origin，避免被 app:// 协议吞掉', () => {
    expect(resolveAccountAvatarUrl('/files/account/avatar/user.png', '', ACCOUNT_API)).toBe(
      'https://api.krado.cn/files/account/avatar/user.png',
    )
    expect(resolveAccountAvatarUrl('files/account/avatar/user.png', '', ACCOUNT_API)).toBe(
      'https://api.krado.cn/files/account/avatar/user.png',
    )
  })

  test('显式媒体基址优先', () => {
    expect(
      resolveAccountAvatarUrl('/files/account/avatar/user.png', 'https://media.krado.cn/', ACCOUNT_API),
    ).toBe('https://media.krado.cn/files/account/avatar/user.png')
  })

  test('绝对地址、协议相对地址与空值保持可用', () => {
    expect(
      resolveAccountAvatarUrl('https://cdn.example.test/avatar.png', '', ACCOUNT_API),
    ).toBe('https://cdn.example.test/avatar.png')
    expect(
      resolveAccountAvatarUrl('//cdn.example.test/avatar.png', '', ACCOUNT_API),
    ).toBe('https://cdn.example.test/avatar.png')
    expect(resolveAccountAvatarUrl('', 'https://media.krado.cn', ACCOUNT_API)).toBe('')
  })
})
