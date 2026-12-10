import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import type { WorkspacePlanMessageDoc } from '@desktop/shared/workspace'
import { PlanReviewModal } from '@/components/workspace/PlanReviewModal'

/**
 * 1093 I-05：评审弹窗的 DOM 契约。
 *
 * - 整个 dialog 内恰好两枚内容宽度按钮：继续规划（次要）/ 批准（主要）；
 *   返修后标题栏关闭图标不再渲染（`showClose={false}`），Esc/遮罩仍是逃生口；
 * - 批准前可改正文；缺标题禁用批准并给出内联原因，但「继续规划」仍可用（打回不被卡住）；
 * - 两个决策都把当前编辑框正文交回宿主（批准不清空正文，正文随后落在锁定卡上）。
 */

function planDoc(overrides: Partial<WorkspacePlanMessageDoc> = {}): WorkspacePlanMessageDoc {
  return {
    kind: 'plan',
    id: 'plan-sess-1',
    time: '12:00',
    runId: 'run-1',
    title: '海报计划',
    planning: false,
    body: '# 海报计划\n- [ ] 收集参考',
    review: 'pending',
    phase: 'review',
    total: 0,
    done: 0,
    steps: [],
    derivedFromSeq: 4,
    ...overrides,
  }
}

function renderModal(overrides: Partial<Parameters<typeof PlanReviewModal>[0]> = {}) {
  const handlers = {
    onClose: vi.fn(),
    onApprove: vi.fn(),
    onKeepPlanning: vi.fn(),
  }
  const view = render(<PlanReviewModal plan={planDoc()} {...handlers} {...overrides} />)
  return { ...view, ...handlers }
}

describe('PlanReviewModal（1093 I-05）', () => {
  test('整个 dialog 内恰好两枚按钮（无关闭图标），且都是内容宽度（非 block）', () => {
    renderModal()
    const dialog = screen.getByRole('dialog')
    const buttons = within(dialog).getAllByRole('button')
    expect(buttons).toHaveLength(2)
    expect(buttons[0]).toHaveAttribute('data-testid', 'plan-review-keep')
    expect(buttons[1]).toHaveAttribute('data-testid', 'plan-review-approve')
    expect(screen.queryByLabelText('关闭弹窗')).toBeNull()
    // 两键仍都落在动作区内，保持内容宽度。
    const actions = document.querySelector('.ws-plan-review-actions') as HTMLElement
    expect(actions.querySelectorAll('button')).toHaveLength(2)
    for (const button of buttons) {
      expect(button).toHaveClass('ui-button--small')
      expect(button).not.toHaveClass('ui-button--block')
    }
  })

  test('批准把编辑后的正文交回宿主', async () => {
    const user = userEvent.setup()
    const { onApprove } = renderModal()
    const editor = screen.getByRole('textbox', { name: '计划正文' })
    await user.clear(editor)
    fireEvent.change(editor, { target: { value: '# 改过的计划\n- [ ] 新步骤' } })
    await user.click(screen.getByTestId('plan-review-approve'))
    expect(onApprove).toHaveBeenCalledWith('# 改过的计划\n- [ ] 新步骤')
  })

  test('缺标题：批准被禁用并给出内联原因，继续规划仍可把草稿打回', async () => {
    const user = userEvent.setup()
    const { onApprove, onKeepPlanning } = renderModal()
    const editor = screen.getByRole('textbox', { name: '计划正文' })
    await user.clear(editor)
    fireEvent.change(editor, { target: { value: '没有标题的正文' } })

    expect(screen.getByTestId('plan-review-title-warning')).toHaveTextContent('缺少标题')
    expect(screen.getByTestId('plan-review-approve')).toBeDisabled()
    expect(screen.getByTestId('plan-review-keep')).toBeEnabled()

    await user.click(screen.getByTestId('plan-review-keep'))
    expect(onKeepPlanning).toHaveBeenCalledWith('没有标题的正文')
    expect(onApprove).not.toHaveBeenCalled()
  })
})
