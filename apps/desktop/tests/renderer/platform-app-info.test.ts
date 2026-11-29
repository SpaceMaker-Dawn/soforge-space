import { afterEach, describe, expect, test } from 'vitest'
import { PlatformService } from '@/runtime/services/platform'

function setWebPreview(enabled: boolean) {
  if (enabled) {
    ;(globalThis as Record<string, unknown>).__SF_WEB_PREVIEW__ = true
    return
  }
  delete (globalThis as Record<string, unknown>).__SF_WEB_PREVIEW__
}

afterEach(() => setWebPreview(false))

describe('PlatformService.appInfo 启动门', () => {
  test('浏览器预览无桥时返回 web 形态信息，不阻塞启动', async () => {
    setWebPreview(true)
    const info = await new PlatformService().appInfo()
    expect(info.platform).toBe('web')
    expect(info.arch).toBe('preview')
    expect(info.name).toBe('SoForge Harness')
  })

  test('桌面构建缺 preload 时按桥接故障拒绝', async () => {
    await expect(new PlatformService().appInfo()).rejects.toMatchObject({
      code: 'bridge-unavailable',
    })
  })
})
