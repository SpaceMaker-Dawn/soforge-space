import type { AuthLoadResult, AuthSession } from '@desktop/shared/ipc'

/** 登录态密文由主进程安全存储负责，渲染层只经桥接读写 */
export interface SecureStore {
  load(): Promise<AuthLoadResult>
  /** persist=false 只更新主进程内存中的当前会话，不写入磁盘。 */
  save(session: AuthSession, persist?: boolean): Promise<boolean>
  clear(): Promise<void>
}
