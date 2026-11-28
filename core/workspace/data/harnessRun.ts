import type { HarnessInvokeArguments, HarnessRunSnapshot } from '@spaceforge/harness-protocol'
import type { IpcResult } from '../../types/ipc'

export interface HarnessRunBridge {
  harnessInvoke(args: HarnessInvokeArguments): Promise<IpcResult<HarnessRunSnapshot>>
  harnessRunGet(runId: string): Promise<IpcResult<HarnessRunSnapshot>>
  harnessRunCancel(runId: string): Promise<IpcResult<HarnessRunSnapshot>>
}

export interface SkillInvocationOptions {
  signal: AbortSignal
  intervalMs?: number
  onSnapshot?(snapshot: HarnessRunSnapshot): void
}

function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.data
}

function abortError(): DOMException {
  return new DOMException('Aborted', 'AbortError')
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(abortError())
    }, { once: true })
  })
}

/**
 * 渲染层技能调用：发起一次 skills.invoke，轮询到终态，取消时下发 runs.cancel。
 * 只负责协议语义，不碰 UI 状态或图片保存。
 */
export async function runSkillInvocation(
  bridge: HarnessRunBridge,
  args: HarnessInvokeArguments,
  options: SkillInvocationOptions,
): Promise<HarnessRunSnapshot> {
  const { signal, intervalMs = 700, onSnapshot } = options
  const invoked = unwrap(await bridge.harnessInvoke(args))
  onSnapshot?.(invoked)

  if (signal.aborted) {
    await bridge.harnessRunCancel(invoked.runId).catch(() => undefined)
    throw abortError()
  }

  let snapshot = invoked
  while (snapshot.status === 'queued' || snapshot.status === 'running') {
    await delay(intervalMs, signal)
    snapshot = unwrap(await bridge.harnessRunGet(snapshot.runId))
    onSnapshot?.(snapshot)
  }

  if (snapshot.status === 'cancelled') throw abortError()
  if (snapshot.status === 'failed') throw new Error(snapshot.error?.message ?? '生成失败')
  return snapshot
}
