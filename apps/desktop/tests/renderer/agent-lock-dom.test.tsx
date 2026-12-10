import { useRef, useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { AgentLockModal } from '@/components/workspace/AgentLockModal'
import { lockedAgentOf, useAgentLockGuard } from '@/workspace/agentLock'
import type { SessionProjection } from '@/workspace/types'

/**
 * 1093 I-06（FE-15）：已绑定会话的换智能体确认面。
 *
 * 三条用户可见行为：
 * 1. 已绑定会话显示锁值（投影带 `selection.known` 时以锁值为准）；
 * 2. 选不同 preset 先弹确认面，取消 = 零改动（会话归属与当前智能体都不变）；
 * 3. 确认 = 新建会话并使用目标 preset（旧会话归属不动）。
 */

const AGENTS = [
  { presetId: 'agent-character', name: '角色设计' },
  { presetId: 'agent-scene', name: '场景设计' },
]

function lockedProjection(presetId: string): SessionProjection {
  return {
    selection: { known: true, agentPresetId: presetId, derivedFromSeq: 1 },
  } as unknown as SessionProjection
}

/**
 * 与 WorkspaceView 同形的接线：投影读 ref、`intercept` 为 false 才改本框归属；
 * 确认动作先把会话换成新会话，再落目标 preset。
 */
function LockHarness({ onCreateSession }: { onCreateSession: (presetId: string | null) => void }) {
  const [sessionId, setSessionId] = useState('session-1')
  const [activeAgentId, setActiveAgentId] = useState<string | null>('agent-character')
  const projectionRef = useRef<SessionProjection | null>(lockedProjection('agent-character'))
  const guard = useAgentLockGuard({
    projection: () => projectionRef.current,
    activeSessionId: () => sessionId,
    createSessionWith: (presetId) => {
      projectionRef.current = null
      setSessionId('session-2')
      setActiveAgentId(presetId)
      onCreateSession(presetId)
    },
  })
  const nameOf = (presetId: string | null) =>
    presetId ? AGENTS.find((item) => item.presetId === presetId)?.name ?? presetId : '无智能体'

  return (
    <>
      <span data-testid="active-agent">{nameOf(activeAgentId)}</span>
      <span data-testid="active-session">{sessionId}</span>
      <button
        type="button"
        onClick={() => {
          if (guard.intercept('agent-scene')) return
          setActiveAgentId('agent-scene')
        }}
      >
        pick-scene
      </button>
      {guard.prompt ? (
        <AgentLockModal
          currentName={nameOf(guard.prompt.lockedPresetId)}
          targetName={nameOf(guard.prompt.targetPresetId)}
          onCancel={guard.cancel}
          onConfirm={guard.confirm}
        />
      ) : null}
    </>
  )
}

describe('AgentLockModal（1093 I-06 FE-15）', () => {
  test('确认面把锁值与目标值写清楚，按钮文案带动目标名', () => {
    render(
      <AgentLockModal
        currentName="角色设计"
        targetName="场景设计"
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )
    const dialog = screen.getByRole('dialog')
    expect(screen.getByText('会话已绑定智能体')).toBeTruthy()
    const copy = dialog.querySelector('.ws-delete-copy') as HTMLElement
    expect(copy.textContent).toContain('角色设计')
    expect(copy.textContent).toContain('场景设计')
    expect(screen.getByRole('button', { name: '新建会话并使用 场景设计' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '取消' })).toBeTruthy()
  })

  test('已绑定会话显示锁值；选异值先确认，取消零改动，确认后新会话落目标 preset', async () => {
    const user = userEvent.setup()
    const onCreateSession = vi.fn()
    render(<LockHarness onCreateSession={onCreateSession} />)
    expect(screen.getByTestId('active-agent').textContent).toBe('角色设计')
    expect(screen.getByTestId('active-session').textContent).toBe('session-1')

    await user.click(screen.getByRole('button', { name: 'pick-scene' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    // 归属未动，确认面同时给出当前会话的锁值与目标值
    expect(screen.getByTestId('active-agent').textContent).toBe('角色设计')
    expect(screen.getByTestId('active-session').textContent).toBe('session-1')

    await user.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('active-agent').textContent).toBe('角色设计')
    expect(screen.getByTestId('active-session').textContent).toBe('session-1')
    expect(onCreateSession).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'pick-scene' }))
    await user.click(screen.getByRole('button', { name: '新建会话并使用 场景设计' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('active-agent').textContent).toBe('场景设计')
    expect(screen.getByTestId('active-session').textContent).toBe('session-2')
    expect(onCreateSession).toHaveBeenCalledWith('agent-scene')
  })

  test('锁值读法：unknown / 空值不算已绑定', () => {
    expect(lockedAgentOf(null)).toBeNull()
    expect(lockedAgentOf({ selection: { known: false, agentPresetId: null, derivedFromSeq: 0 } } as unknown as SessionProjection)).toBeNull()
    expect(lockedAgentOf({ selection: { known: true, agentPresetId: null, derivedFromSeq: 1 } } as unknown as SessionProjection)).toBeNull()
    expect(lockedAgentOf(lockedProjection('agent-character'))).toBe('agent-character')
  })
})
