// dev-proxy.mjs 的类型声明：两端 vite.config.ts 在 vue-tsc 下按 TS 校验，
// 无声明文件会报 TS7016（隐式 any）。实现仍以 .mjs 为唯一事实源。
export declare const IDENTITY_ORIGIN: string
export declare const BUSINESS_ORIGIN: string
export declare const IDENTITY_PREFIXES: string[]

export interface DevProxyOrigins {
  identity?: string
  business?: string
}

export interface DevProxyRule {
  target: string
  changeOrigin: boolean
  secure: boolean
}

export declare function devProxy(origins?: DevProxyOrigins): Record<string, DevProxyRule>
