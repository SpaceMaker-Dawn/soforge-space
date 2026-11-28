export interface CancelToken {
  readonly aborted: boolean
  onAbort(listener: () => void): () => void
}

export interface CancelSource {
  token: CancelToken
  cancel(): void
}

/** 核心层不能依赖 DOM 的 AbortController，这里提供同语义的最小实现 */
export function createCancelSource(): CancelSource {
  let aborted = false
  const listeners = new Set<() => void>()
  const token: CancelToken = {
    get aborted() {
      return aborted
    },
    onAbort(listener) {
      if (aborted) {
        listener()
        return () => undefined
      }
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
  return {
    token,
    cancel() {
      if (aborted) return
      aborted = true
      for (const listener of [...listeners]) listener()
      listeners.clear()
    },
  }
}
