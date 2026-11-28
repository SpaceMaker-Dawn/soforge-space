/** 偏好、上次会话与扩展启用状态等非敏感键值，运行时落在 localStorage */
export interface KeyValueStore {
  get<T>(key: string): T | null
  set<T>(key: string, value: T): void
  remove(key: string): void
}
