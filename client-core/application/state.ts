export type StateListener<T> = (state: T) => void

export interface StateSource<T> {
  getState(): T
  subscribe(listener: StateListener<T>): () => void
}

export interface StateSubject<T> extends StateSource<T> {
  publish(): void
}

/** 用例状态只对外给快照：每次发布都重新取当前快照，避免调用方持有可变引用 */
export function createStateSubject<T>(snapshot: () => T): StateSubject<T> {
  const listeners = new Set<StateListener<T>>()
  return {
    getState: snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    publish() {
      const state = snapshot()
      for (const listener of [...listeners]) listener(state)
    },
  }
}
