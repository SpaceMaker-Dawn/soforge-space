import { render, screen } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import type {
  WorkspaceAgentMessage,
  WorkspaceAgentRunStatus,
  WorkspaceAgentStepDoc,
} from '@desktop/shared/workspace'
import { WorkspaceAgentCard } from '@/components/workspace/WorkspaceAgentCard'

/**
 * 1093 I-04 / IX-04：运行卡片的用户可见面。
 *
 * - 在途时显示轮次 + 本轮调用数（来自只增的 turnIndex/callIndex）；
 * - interrupted（崩溃对账）与 cancelled（用户取消）与 succeeded 的状态类名与文案
 *   两两不同，且中断卡片给出「在途已终止、产物保留」的解释；
 * - 1024×700 的徽标不截断由 CSS `white-space: nowrap` 保证，本用例锁定文案不被省略。
 */

function message(
  status: WorkspaceAgentRunStatus,
  steps: WorkspaceAgentStepDoc[] = [],
): WorkspaceAgentMessage {
  return {
    kind: 'agent',
    id: 'msg-1',
    time: '12:00',
    agentRunId: 'run-1',
    presetId: 'agent-a',
    agentName: '角色智能体',
    mode: 'create',
    input: '出两张图',
    status,
    steps,
    images: [],
  }
}

function renderCard(value: WorkspaceAgentMessage, live = false) {
  return render(
    <WorkspaceAgentCard
      message={value}
      live={live}
      onCancel={vi.fn()}
      onZoomImage={vi.fn()}
      onCopyInput={vi.fn()}
    />,
  )
}

describe('WorkspaceAgentCard 轮次/调用与终态区分（1093 I-04）', () => {
  test('在途显示轮次号与本轮调用数，轮次记录用独立种类文案', () => {
    const { container } = renderCard(message('running', [
      { key: 'turn-1', kind: 'llm', title: '第 1 轮', status: 'succeeded', turnIndex: 1 },
      { key: 'turn-2', kind: 'llm', title: '第 2 轮', status: 'succeeded', turnIndex: 2 },
      { key: 'turn-2-call-1', kind: 'skill', title: '文生图', status: 'succeeded', turnIndex: 2, callIndex: 1 },
      { key: 'turn-2-call-2', kind: 'skill', title: '文生图', status: 'running', turnIndex: 2, callIndex: 2 },
    ]), true)

    expect(screen.getByText('第 2 轮 · 本轮 2 次调用')).toBeVisible()
    expect(screen.getAllByText('轮次')).toHaveLength(2)
    expect(container.querySelector('.agent-card-status.is-running')).toHaveTextContent('进行中')
  })

  test('succeeded / interrupted / cancelled 的状态类名与文案两两不同，中断卡片给出保留产物的解释', () => {
    const succeeded = renderCard(message('succeeded'))
    const succeededBadge = succeeded.container.querySelector('.agent-card-status')
    expect(succeededBadge).toHaveClass('is-succeeded')
    expect(succeededBadge).toHaveTextContent('已完成')
    expect(succeeded.container.querySelector('.agent-card-interrupted')).toBeNull()
    succeeded.unmount()

    const cancelled = renderCard(message('cancelled'))
    const cancelledBadge = cancelled.container.querySelector('.agent-card-status')
    expect(cancelledBadge).toHaveClass('is-cancelled')
    expect(cancelledBadge).toHaveTextContent('已取消')
    expect(cancelled.container.querySelector('.agent-card-interrupted')).toBeNull()
    cancelled.unmount()

    const interrupted = renderCard(message('interrupted'))
    const interruptedBadge = interrupted.container.querySelector('.agent-card-status')
    expect(interruptedBadge).toHaveClass('is-interrupted')
    expect(interruptedBadge).toHaveTextContent('已中断')
    expect(screen.getByText('在途已终止：应用重启时该运行被标记为中断，已有产物保留。')).toBeVisible()

    expect(new Set([
      succeededBadge?.className,
      interruptedBadge?.className,
      cancelledBadge?.className,
    ]).size).toBe(3)
    expect(new Set(['已完成', '已中断', '已取消']).size).toBe(3)
  })

  test('failed / interrupted / awaiting-confirmation 均不出现续跑、确认或拒绝按钮（1093 I-06）', () => {
    for (const status of ['failed', 'interrupted', 'awaiting-confirmation'] as const) {
      const view = renderCard(message(status), true)
      expect(view.queryByRole('button', { name: /续跑|确认|拒绝/ }), `${status} 仍有确认门/续跑按钮`).toBeNull()
      expect(view.container.querySelector('.agent-card-gate')).toBeNull()
      view.unmount()
    }
  })
})
