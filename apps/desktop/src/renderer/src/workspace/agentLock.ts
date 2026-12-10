import { useState } from 'react'
import type { SessionProjection } from '@/workspace/types'

/**
 * 1093 I-06（FE-15）：会话锁在渲染层的**读法**与**换智能体确认面**。
 *
 * 锁的唯一权威仍是宿主：`session_events` 的 `agent/select` 投影（`selection`），
 * 写门禁 `assertSessionLock` 只在宿主 `selectSessionAgent` 一处。这里不做复检，
 * 只负责两件事：
 * 1. 投影带锁值时，界面照锁值显示并同步按会话记忆（本机旧偏好不得覆盖锁值）；
 * 2. 已绑定会话里选不同 preset（含清空）时，先弹确认面——取消 = 零改动；
 *    确认 = 走既有 `newSession()` 新建会话再落目标 preset（新会话首次运行时绑定）。
 */

/** 锁值读法：`selection.known` 且带非空 preset 才算会话已绑定。 */
export function lockedAgentOf(projection: SessionProjection | null | undefined): string | null {
  const selection = projection?.selection
  if (!selection?.known) return null
  const presetId = selection.agentPresetId
  return typeof presetId === 'string' && presetId ? presetId : null
}

export interface AgentLockPrompt {
  /** 当前会话已绑定的 preset（权威值） */
  lockedPresetId: string
  /** 用户想切换到的 preset；null = 清空智能体 */
  targetPresetId: string | null
}

export interface AgentLockGuardOptions {
  /** 当前活动会话的投影读法（传 ref 读取，避免闭包拿到旧值） */
  projection(): SessionProjection | null
  /** 当前活动会话 id；没有会话时不拦（还没绑定过） */
  activeSessionId(): string | null
  /** 确认后：新建会话并使用目标 preset（新会话在首次运行时绑定） */
  createSessionWith(presetId: string | null): void
}

export interface AgentLockGuard {
  prompt: AgentLockPrompt | null
  /** 返回 true = 已弹确认面，调用方必须停下，不得改动当前会话归属 */
  intercept(presetId: string | null): boolean
  cancel(): void
  confirm(): void
}

export function useAgentLockGuard(options: AgentLockGuardOptions): AgentLockGuard {
  const [prompt, setPrompt] = useState<AgentLockPrompt | null>(null)

  function intercept(presetId: string | null): boolean {
    const locked = lockedAgentOf(options.projection())
    if (!options.activeSessionId() || !locked || locked === presetId) return false
    setPrompt({ lockedPresetId: locked, targetPresetId: presetId })
    return true
  }

  function cancel(): void {
    setPrompt(null)
  }

  function confirm(): void {
    const target = prompt?.targetPresetId ?? null
    setPrompt(null)
    options.createSessionWith(target)
  }

  return { prompt, intercept, cancel, confirm }
}
