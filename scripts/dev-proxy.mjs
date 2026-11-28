/**
 * 开发态反向代理：与 deploy/gateway/Caddyfile 的分流逐条一致（1030）。
 *
 * account：平台认证、账号安全、会话、社交绑定、账号管理与平台 JWKS。
 * oauth2：标准 OAuth2、开发者应用、授权管理与同意页（可选服务）。
 * business：角色/权限、业务用户、资料、资产、评论与运营。
 *
 * 上游优先级：显式入参 > VITE_DEV_* 环境变量 > config/config.local.yaml 的 dev.proxy > 内置默认。
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parse } from 'yaml'

/** account 在开发机上的监听地址 */
export const ACCOUNT_ORIGIN = 'http://localhost:8081'
/** oauth2 在开发机上的监听地址 */
export const OAUTH2_ORIGIN = 'http://localhost:8082'
/** 业务服务在开发机上的监听地址 */
export const BUSINESS_ORIGIN = 'http://localhost:8080'

/** 先于 account/oauth2 前缀命中的业务路径 */
export const BUSINESS_OVERRIDES = [
  '/api/v1/admin/users',
  '/api/v1/user/permissions',
]

/** account 服务前缀 */
export const ACCOUNT_PREFIXES = [
  '/api/v1/auth',
  '/api/v1/user/security',
  '/api/v1/user/sessions',
  '/api/v1/user/account',
  '/api/v1/user/social',
  '/api/v1/admin/account',
  '/api/v1/admin/social',
  '/api/v1/admin/system/security-policy',
  '/.well-known/jwks.json',
]

/** oauth2 服务前缀（顺序敏感：/oauth/ 先于 /api） */
export const OAUTH2_PREFIXES = [
  '/oauth/',
  '/api/v1/oauth',
  '/api/v1/user/oauth',
  '/api/v1/admin/oauth',
  '/api/v1/developer',
]

let cachedProxy = null

/** 从当前工作目录向上定位仓库根 config/，读取 config.local.yaml 的 dev.proxy */
function devProxyPatch() {
  if (cachedProxy) return cachedProxy
  cachedProxy = {}
  let dir = resolve(process.cwd())
  for (;;) {
    const file = join(dir, 'config', 'config.local.yaml')
    if (existsSync(file)) {
      try {
        const doc = parse(readFileSync(file, 'utf8'))
        const proxy = doc && typeof doc === 'object' ? doc.dev?.proxy : null
        if (proxy && typeof proxy === 'object') cachedProxy = proxy
      } catch (error) {
        console.warn(`[dev-proxy] ${file} 解析失败，按缺失处理: ${error.message}`)
      }
      break
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return cachedProxy
}

const rule = (target) => ({ target, changeOrigin: true, secure: false, ws: true })

/**
 * 生成 vite server.proxy 配置。
 * @param {{ account?: string, oauth2?: string, business?: string }} origins 覆盖默认上游
 */
export function devProxy(origins = {}) {
  const patch = devProxyPatch()
  const account = origins.account || process.env.VITE_DEV_ACCOUNT_ORIGIN || patch.account || ACCOUNT_ORIGIN
  const oauth2 = origins.oauth2 || process.env.VITE_DEV_OAUTH2_ORIGIN || patch.oauth2 || OAUTH2_ORIGIN
  const business = origins.business || process.env.VITE_DEV_BUSINESS_ORIGIN || patch.business || BUSINESS_ORIGIN
  /** @type {Record<string, ReturnType<typeof rule>>} */
  const proxy = {}
  for (const context of BUSINESS_OVERRIDES) proxy[context] = rule(business)
  for (const prefix of ACCOUNT_PREFIXES) proxy[prefix] = rule(account)
  for (const prefix of OAUTH2_PREFIXES) proxy[prefix] = rule(oauth2)
  proxy['/api'] = rule(business)
  proxy['/files'] = rule(business)
  return proxy
}
