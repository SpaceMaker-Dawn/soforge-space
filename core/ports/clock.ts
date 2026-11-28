/** 时间端口：墙钟用于持久化与分组，单调时钟用于时长与超时，sleep 供启动/重试等待 */
export interface Clock {
  now(): number
  mark(): number
  sleep(ms: number): Promise<void>
}
