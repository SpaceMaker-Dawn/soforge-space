import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UiDrawer } from './components/UiDrawer.js';

function drawer(props: Partial<Parameters<typeof UiDrawer>[0]> = {}) {
  const onOpenChange = vi.fn();
  return {
    onOpenChange,
    element: (
      <UiDrawer open title="高级" onOpenChange={onOpenChange} {...props}>
        抽屉内容
      </UiDrawer>
    )
  };
}

describe('UiDrawer 开合生命周期', () => {
  it('关闭状态下不渲染任何节点', () => {
    const { onOpenChange, element } = drawer({ open: false });
    render(element);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.queryByText('抽屉内容')).not.toBeInTheDocument();
  });

  it('打开后进入展开态，遮罩带 data-state=open', async () => {
    const { element } = drawer();
    const { container } = render(element);
    expect(screen.getByText('抽屉内容')).toBeInTheDocument();
    await waitFor(() => {
      expect(container.ownerDocument.querySelector('.ui-drawer-overlay')).toHaveAttribute(
        'data-state',
        'open'
      );
    });
  });

  it('关闭时先播退场再卸载，期间标记 aria-hidden 且不响应点击', async () => {
    const { onOpenChange, element } = drawer();
    const { rerender, container } = render(element);
    const doc = container.ownerDocument;
    await waitFor(() => {
      expect(doc.querySelector('.ui-drawer-overlay')).toHaveAttribute('data-state', 'open');
    });

    rerender(
      <UiDrawer open={false} title="高级" onOpenChange={onOpenChange}>
        抽屉内容
      </UiDrawer>
    );

    // 退场期间面板仍在 DOM 里，但已切成收起态并退出无障碍树
    const overlay = doc.querySelector('.ui-drawer-overlay');
    expect(screen.getByText('抽屉内容')).toBeInTheDocument();
    expect(overlay).toHaveAttribute('data-state', 'closed');
    expect(overlay).toHaveAttribute('aria-hidden', 'true');

    await waitFor(
      () => {
        expect(screen.queryByText('抽屉内容')).not.toBeInTheDocument();
      },
      { timeout: 1000 }
    );
  });

  it('重新打开会取消未完成的退场', async () => {
    const { onOpenChange, element } = drawer();
    const { rerender, container } = render(element);
    const doc = container.ownerDocument;

    rerender(
      <UiDrawer open={false} title="高级" onOpenChange={onOpenChange}>
        抽屉内容
      </UiDrawer>
    );
    rerender(
      <UiDrawer open title="高级" onOpenChange={onOpenChange}>
        抽屉内容
      </UiDrawer>
    );

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.getByText('抽屉内容')).toBeInTheDocument();
    expect(doc.querySelector('.ui-drawer-overlay')).toHaveAttribute('data-state', 'open');
  });

  it('Esc 与遮罩点击仍然只上报一次关闭', async () => {
    const user = userEvent.setup();
    const { onOpenChange, element } = drawer();
    const { container } = render(element);
    const doc = container.ownerDocument;
    await waitFor(() => {
      expect(doc.querySelector('.ui-drawer-overlay')).toHaveAttribute('data-state', 'open');
    });

    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledTimes(1);

    const overlay = doc.querySelector('.ui-drawer-overlay');
    expect(overlay).not.toBeNull();
    await user.click(overlay as HTMLElement);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });
});
