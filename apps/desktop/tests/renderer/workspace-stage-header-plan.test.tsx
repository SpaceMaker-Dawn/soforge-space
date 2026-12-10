import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import type { WorkspacePlanPhase } from '@desktop/shared/workspace'
import { WorkspaceStageHeader } from '@/components/workspace/WorkspaceStageHeader'

/**
 * 1093 I-05：舞台标题栏的规划入口。
 *
 * 三相位各只有自己那一组按钮（不并列展示互相矛盾的动作）：
 * - 未知态（`phase: null`）：没有相位徽标，只有「进入规划」；
 * - 规划中：徽标 + 「退出规划」；
 * - 待评审：徽标 + 「查看评审」/「退出规划」；
 * - 已批准：徽标 + 「重新规划」。
 * 未传 `plan` 时整组入口不渲染（非会话视图不受影响）。
 */

function renderHeader(plan: { phase: WorkspacePlanPhase | null } | undefined) {
  const handlers = {
    onEnter: vi.fn(),
    onExit: vi.fn(),
    onReview: vi.fn(),
    onReplan: vi.fn(),
  }
  const view = render(
    <WorkspaceStageHeader
      title="一张海报"
      crumb="工作台 / 会话"
      state={null}
      plan={plan ? { phase: plan.phase, ...handlers } : undefined}
    />,
  )
  return { ...view, ...handlers }
}

describe('WorkspaceStageHeader 规划入口（1093 I-05）', () => {
  test('未知态没有相位徽标，只有「进入规划」', async () => {
    const user = userEvent.setup()
    const { onEnter } = renderHeader({ phase: null })
    expect(screen.getByTestId('stage-plan-actions')).toBeInTheDocument()
    expect(screen.queryByTestId('stage-plan-chip')).toBeNull()
    await user.click(screen.getByTestId('stage-plan-enter'))
    expect(onEnter).toHaveBeenCalledTimes(1)
  })

  test('规划中：徽标 + 退出规划', async () => {
    const user = userEvent.setup()
    const { onExit } = renderHeader({ phase: 'planning' })
    expect(screen.getByTestId('stage-plan-chip')).toHaveTextContent('规划中')
    await user.click(screen.getByTestId('stage-plan-exit'))
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('stage-plan-enter')).toBeNull()
    expect(screen.queryByTestId('stage-plan-replan')).toBeNull()
  })

  test('待评审：查看评审与退出规划各一枚', async () => {
    const user = userEvent.setup()
    const { onReview, onExit } = renderHeader({ phase: 'review' })
    expect(screen.getByTestId('stage-plan-chip')).toHaveTextContent('待评审')
    await user.click(screen.getByTestId('stage-plan-review'))
    await user.click(screen.getByTestId('stage-plan-exit'))
    expect(onReview).toHaveBeenCalledTimes(1)
    expect(onExit).toHaveBeenCalledTimes(1)
  })

  test('已批准：徽标为已批准，动作只剩重新规划', async () => {
    const user = userEvent.setup()
    const { onReplan } = renderHeader({ phase: 'locked' })
    expect(screen.getByTestId('stage-plan-chip')).toHaveTextContent('已批准')
    await user.click(screen.getByTestId('stage-plan-replan'))
    expect(onReplan).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('stage-plan-exit')).toBeNull()
    expect(screen.queryByTestId('stage-plan-enter')).toBeNull()
  })

  test('未传规划入口时整组不渲染', () => {
    renderHeader(undefined)
    expect(screen.queryByTestId('stage-plan-actions')).toBeNull()
  })
})
