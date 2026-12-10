import { readdirSync, unwatchFile, watchFile } from 'node:fs'
import { join } from 'node:path'

/**
 * 1093 I-03：技能目录热更新。
 *
 * 只用 `node:fs` 的 `watchFile` 轮询（不引入 chokidar）：每个已发现文件一个轮询句柄，
 * 另用 `setInterval` 重扫目录清单以发现新增/删除文件。变更做 150ms 去抖，
 * `close()` 清掉定时器并 `unwatchFile` 全部句柄——插件卸载后不留表。
 */
export interface SkillWatchHandle {
  close(): void
}

export interface SkillWatchOptions {
  /** 单个文件的 stat 轮询间隔（毫秒） */
  interval?: number
  /** 目录重扫间隔（毫秒） */
  scanInterval?: number
  /** 变更去抖（毫秒） */
  debounceMs?: number
}

export function watchSkillRoots(
  roots: readonly string[],
  onChange: () => void,
  options: SkillWatchOptions = {},
): SkillWatchHandle {
  const interval = options.interval ?? 800
  const scanInterval = options.scanInterval ?? 1200
  const debounceMs = options.debounceMs ?? 150
  const watched = new Set<string>()
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let closed = false

  const trigger = () => {
    if (closed) return
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      if (!closed) onChange()
    }, debounceMs)
  }

  const watch = (file: string): boolean => {
    if (watched.has(file)) return false
    watched.add(file)
    watchFile(file, { interval, persistent: false }, (current, previous) => {
      if (current.mtimeMs !== previous.mtimeMs || current.size !== previous.size) trigger()
    })
    return true
  }

  const unwatch = (file: string): boolean => {
    if (!watched.delete(file)) return false
    unwatchFile(file)
    return true
  }

  /** 目录清单变化（新增/删除文件）也是热更新：首次建表不触发，之后并入去抖。 */
  const sync = (notify = true) => {
    if (closed) return
    const next = new Set<string>()
    for (const root of roots) collectFiles(root, next)
    let changed = false
    for (const file of [...watched]) {
      if (!next.has(file)) changed = unwatch(file) || changed
    }
    for (const file of next) changed = watch(file) || changed
    if (changed && notify) trigger()
  }

  sync(false)
  const scanTimer = setInterval(sync, scanInterval)
  scanTimer.unref?.()

  return {
    close() {
      if (closed) return
      closed = true
      clearInterval(scanTimer)
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = null
      for (const file of watched) unwatchFile(file)
      watched.clear()
    },
  }
}

function collectFiles(root: string, target: Set<string>): void {
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.isSymbolicLink()) continue
    const absolute = join(root, entry.name)
    if (entry.isDirectory()) collectFiles(absolute, target)
    else if (entry.isFile()) target.add(absolute)
  }
}
