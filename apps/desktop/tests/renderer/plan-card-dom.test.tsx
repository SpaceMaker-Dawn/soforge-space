import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import type { WorkspacePlanMessageDoc, WorkspaceTodoMessageDoc } from '@desktop/shared/workspace'
import { SessionPlanCard } from '@/components/workspace/SessionPlanCard'
import { SessionTodoCard } from '@/components/workspace/SessionTodoCard'

/**
 * 1093 I-05：计划卡与清单卡的用户可见面。
 *
 * - 规划中可编辑；缺标题给出内联原因并禁用保存/提交；
 * - 保存回调带当前正文；投影回读后卡片重开仍是同一份正文；
 * - 待评审/已批准只读，已批准卡仍展示正文（**不因批准而清空**）；
 * - 两卡展示同一个 `data-watermark`（同一次折叠的上界）。
 */

function planDoc(overrides: Partial<WorkspacePlanMessageDoc> = {}): WorkspacePlanMessageDoc {
  return {
    kind: 'plan',
    id: 'plan-sess-1',
    time: '12:00',
    runId: 'run-1',
    title: '海报计划',
    planning: true,
    body: '# 海报计划\n\n- [ ] 收集参考\n- [x] 定色调',
    review: 'none',
    phase: 'planning',
    total: 0,
    done: 0,
    steps: [],
    derivedFromSeq: 1,
    ...overrides,
  }
}

function todoDoc(overrides: Partial<WorkspaceTodoMessageDoc> = {}): WorkspaceTodoMessageDoc {
  return {
    kind: 'todo',
    id: 'todo-sess-1',
    time: '12:00',
    total: 2,
    done: 1,
    items: [
      { key: 'item-1', title: '收集参考', done: false },
      { key: 'item-2', title: '定色调', done: true },
    ],
    goalPhase: 'active',
    derivedFromSeq: 2,
    ...overrides,
  }
}

function renderCard(plan: WorkspacePlanMessageDoc, props: Partial<Parameters<typeof SessionPlanCard>[0]> = {}) {
  const handlers = {
    onSave: vi.fn(),
    onSubmit: vi.fn(),
    onOpenReview: vi.fn(),
  }
  const view = render(
    <SessionPlanCard plan={plan} watermark={plan.derivedFromSeq} {...handlers} {...props} />,
  )
  return { ...view, ...handlers }
}

describe('SessionPlanCard 规划态（1093 I-05）', () => {
  test('规划中可编辑；删掉标题行后给出内联原因并禁用保存与提交', async () => {
    const user = userEvent.setup()
    const { onSave, onSubmit } = renderCard(planDoc())

    expect(screen.getByTestId('plan-phase-chip')).toHaveTextContent('规划中')
    const editor = screen.getByRole('textbox', { name: '计划正文' })
    expect(editor).toHaveValue('# 海报计划\n\n- [ ] 收集参考\n- [x] 定色调')

    await user.clear(editor)
    fireEvent.change(editor, { target: { value: '没有标题的正文' } })
    expect(screen.getByRole('alert')).toHaveTextContent('缺少标题')
    expect(screen.getByTestId('plan-save')).toBeDisabled()
    expect(screen.getByTestId('plan-submit')).toBeDisabled()
    expect(onSave).not.toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  test('保存/提交把当前正文交给宿主；投影回读后编辑框跟着换正文', async () => {
    const user = userEvent.setup()
    const { onSave, onSubmit, rerender } = renderCard(planDoc())
    const editor = screen.getByRole('textbox', { name: '计划正文' })

    await user.clear(editor)
    fireEvent.change(editor, { target: { value: '# 新标题\n- [ ] A' } })
    await user.click(screen.getByTestId('plan-save'))
    expect(onSave).toHaveBeenCalledWith('# 新标题\n- [ ] A')
    await user.click(screen.getByTestId('plan-submit'))
    expect(onSubmit).toHaveBeenCalledWith('# 新标题\n- [ ] A')

    // 宿主写回后以投影为准：卡片不保留本地草稿的第二份真值。
    rerender(
      <SessionPlanCard
        plan={planDoc({ body: '# 宿主回读\n正文', title: '宿主回读', derivedFromSeq: 4 })}
        watermark={4}
        onSave={onSave}
        onSubmit={onSubmit}
        onOpenReview={vi.fn()}
      />,
    )
    expect(screen.getByRole('textbox', { name: '计划正文' })).toHaveValue('# 宿主回读\n正文')
    expect(screen.getByTestId('plan-card')).toHaveAttribute('data-watermark', '4')
  })

  test('待评审只读并可打开评审弹窗', async () => {
    const user = userEvent.setup()
    const { onOpenReview } = renderCard(
      planDoc({ phase: 'review', review: 'pending', planning: false, derivedFromSeq: 5 }),
    )
    expect(screen.getByTestId('plan-phase-chip')).toHaveTextContent('待评审')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByText('收集参考')).toBeVisible()
    await user.click(screen.getByTestId('plan-open-review'))
    expect(onOpenReview).toHaveBeenCalledTimes(1)
  })

  test('已批准锁定卡仍展示完整正文（批准不清空计划）', () => {
    renderCard(
      planDoc({ phase: 'locked', review: 'approved', planning: false, derivedFromSeq: 9 }),
    )
    expect(screen.getByTestId('plan-phase-chip')).toHaveTextContent('已批准')
    const markdown = screen.getByTestId('plan-markdown')
    expect(within(markdown).getByText('海报计划')).toBeVisible()
    expect(within(markdown).getByText('收集参考')).toBeVisible()
    expect(within(markdown).getByText('定色调')).toBeVisible()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByTestId('plan-open-review')).toBeNull()
    expect(screen.queryByTestId('plan-submit')).toBeNull()
  })
})

describe('SessionTodoCard 与计划卡同水位（1093 I-05）', () => {
  test('条目按投影顺序展示、勾选态可见、目标相位随卡返回', () => {
    render(<SessionTodoCard todo={todoDoc()} watermark={7} />)
    expect(screen.getByTestId('todo-count')).toHaveTextContent('1/2 完成')
    expect(screen.getByTestId('todo-goal')).toHaveTextContent('目标进行中')
    const items = screen.getAllByTestId('todo-item')
    expect(items.map((item) => item.lastElementChild?.textContent)).toEqual(['收集参考', '定色调'])
    expect(items[0]).not.toHaveClass('is-done')
    expect(items[1]).toHaveClass('is-done')
  })

  test('无目标相位显示未设置；空清单不伪造骨架', () => {
    render(<SessionTodoCard todo={todoDoc({ items: [], total: 0, done: 0, goalPhase: null })} watermark={3} />)
    expect(screen.getByTestId('todo-goal')).toHaveTextContent('未设置目标')
    expect(screen.getByText('暂无清单条目')).toBeVisible()
  })

  test('两张卡共享同一次折叠的 watermark', () => {
    render(
      <>
        <SessionPlanCard
          plan={planDoc({ derivedFromSeq: 11 })}
          watermark={11}
          onSave={vi.fn()}
          onSubmit={vi.fn()}
          onOpenReview={vi.fn()}
        />
        <SessionTodoCard todo={todoDoc({ derivedFromSeq: 11 })} watermark={11} />
      </>,
    )
    expect(screen.getByTestId('plan-card')).toHaveAttribute('data-watermark', '11')
    expect(screen.getByTestId('todo-card')).toHaveAttribute('data-watermark', '11')
  })
})
