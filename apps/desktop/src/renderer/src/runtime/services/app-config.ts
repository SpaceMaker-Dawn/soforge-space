import type { PublicAppConfig } from '@desktop/shared/config'

/**
 * 渲染层读取统一配置的唯一入口：主进程经 preload 注入 `window.sfConfig`
 * （PublicAppConfig，不含密钥与 dev 段）。未注入（web 形态、旧构建）时回 null，
 * 由各消费点回落到 VITE_* 构建期变量或既有常量。
 */
export function sfConfig(): PublicAppConfig | null {
  try {
    return window.sfConfig ?? null
  } catch {
    return null
  }
}

/** 站点根地址（外链入口）；未注入时回落既有站点常量。 */
export function sfSiteUrl(): string {
  return (sfConfig()?.backend.siteUrl || 'https://spaceforge.krado.cn').replace(/\/+$/, '')
}

/** 统一配置下发的 Comfy 引擎默认值；未注入时返回 undefined（用内置常量）。 */
export function sfEngineDefaults(): { attachEndpoint?: string; managedPort?: number } | undefined {
  const comfy = sfConfig()?.comfy
  if (!comfy) return undefined
  return { attachEndpoint: comfy.endpoint, managedPort: comfy.managedPort }
}
