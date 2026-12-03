import { createRef } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import UiCollapse from './components/UiCollapse.js';
import type { UiCollapseItem } from './components/UiCollapse.js';
import UiMenu from './components/UiMenu.js';
import type { UiMenuItem } from './components/UiMenu.js';
import UiPopconfirm from './components/UiPopconfirm.js';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const menuItems: UiMenuItem[] = [
  {
    key: 'workspace',
    label: '工作区',
    children: [
      { key: 'assets', label: '资产' },
      { key: 'members', label: '成员' },
      { key: 'disabled', label: '停用', disabled: true }
    ]
  },
  { key: 'settings', label: '设置' }
];

const collapseItems: UiCollapseItem[] = [
  { key: 'a', title: '标题 A', children: '内容 A' },
  { key: 'b', title: '标题 B', children: '内容 B' }
];

describe('UiMenu navigation', () => {
  it('opens inline children in place and selects an item once', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();
    const { container } = render(
      <UiMenu items={menuItems} onSelect={onSelect} onOpenChange={onOpenChange} />
    );
    const parent = screen.getByRole('menuitem', { name: '工作区' });

    expect(parent).toHaveAttribute('aria-haspopup', 'menu');
    expect(parent).toHaveAttribute('aria-expanded', 'false');
    await user.click(parent);

    const child = screen.getByRole('menuitem', { name: '资产' });
    expect(parent).toHaveAttribute('aria-expanded', 'true');
    expect(container).toContainElement(child);
    expect(onOpenChange).toHaveBeenCalledWith(['workspace']);

    await user.click(child);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(menuItems[0].children?.[0]);
    expect(child).toHaveAttribute('aria-current', 'page');
  });

  it('opens horizontal submenus with ArrowDown and only references mounted panels', async () => {
    render(<UiMenu items={menuItems} mode="horizontal" />);
    const parent = screen.getByRole('menuitem', { name: '工作区' });
    expect(parent).not.toHaveAttribute('aria-controls');
    parent.focus();

    fireEvent.keyDown(parent, { key: 'ArrowDown' });
    const firstChild = await screen.findByRole('menuitem', { name: '资产' });
    await waitFor(() => expect(firstChild).toHaveFocus());
    expect(parent).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(parent.getAttribute('aria-controls') ?? '')).toContainElement(firstChild);

    fireEvent.keyDown(firstChild, { key: 'Escape' });
    expect(parent).toHaveFocus();
    expect(parent).not.toHaveAttribute('aria-controls');
  });

  it('moves focus with arrows, Home and End and restores the parent on close', async () => {
    render(<UiMenu items={menuItems} mode="vertical" />);
    const parent = screen.getByRole('menuitem', { name: '工作区' });
    parent.focus();

    fireEvent.keyDown(parent, { key: 'ArrowRight' });
    const firstChild = await screen.findByRole('menuitem', { name: '资产' });
    await waitFor(() => expect(firstChild).toHaveFocus());

    fireEvent.keyDown(firstChild, { key: 'ArrowDown' });
    expect(screen.getByRole('menuitem', { name: '成员' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'End' });
    expect(screen.getByRole('menuitem', { name: '成员' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Home' });
    expect(firstChild).toHaveFocus();

    fireEvent.keyDown(firstChild, { key: 'ArrowLeft' });
    expect(parent).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('menuitem', { name: '资产' })).not.toBeInTheDocument());

    fireEvent.keyDown(parent, { key: 'ArrowRight' });
    const reopenedChild = await screen.findByRole('menuitem', { name: '资产' });
    await waitFor(() => expect(reopenedChild).toHaveFocus());
    fireEvent.keyDown(reopenedChild, { key: 'Escape' });
    expect(parent).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('menuitem', { name: '资产' })).not.toBeInTheDocument());
  });
});

describe('UiPopconfirm confirmation', () => {
  it('preserves trigger handlers and ref, focuses cancel, and restores focus on Escape', async () => {
    const user = userEvent.setup();
    const triggerRef = createRef<HTMLButtonElement>();
    const onClick = vi.fn();
    const onKeyDown = vi.fn();
    render(
      <UiPopconfirm title="确认删除？" description="此操作无法撤销">
        <button ref={triggerRef} onClick={onClick} onKeyDown={onKeyDown} type="button">
          删除
        </button>
      </UiPopconfirm>
    );
    const trigger = screen.getByRole('button', { name: '删除' });
    expect(triggerRef.current).toBe(trigger);

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    await user.click(trigger);
    expect(onClick).toHaveBeenCalledTimes(1);

    const dialog = screen.getByRole('dialog', { name: '确认删除？' });
    expect(dialog).not.toHaveAttribute('aria-modal', 'true');
    expect(document.getElementById(dialog.getAttribute('aria-describedby') ?? '')).toHaveTextContent(
      '此操作无法撤销'
    );
    expect(screen.getByRole('button', { name: '取消' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('deduplicates an async confirmation and disables both actions while pending', async () => {
    const user = userEvent.setup();
    const request = deferred();
    let confirmButton: HTMLElement | undefined;
    const onConfirm = vi.fn(() => {
      if (confirmButton) fireEvent.click(confirmButton);
      return request.promise;
    });
    render(
      <UiPopconfirm title="确认提交？" onConfirm={onConfirm}>
        <button type="button">提交</button>
      </UiPopconfirm>
    );
    const trigger = screen.getByRole('button', { name: '提交' });
    await user.click(trigger);
    const confirm = screen.getByRole('button', { name: '确定' });
    const cancel = screen.getByRole('button', { name: '取消' });
    confirmButton = confirm;

    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(confirm).toBeDisabled();
    expect(cancel).toBeDisabled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await act(async () => {
      request.resolve();
      await request.promise;
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('closes after rejection, reports the error, and restores trigger focus', async () => {
    const user = userEvent.setup();
    const error = new Error('提交失败');
    const onConfirmError = vi.fn();
    render(
      <UiPopconfirm
        title="确认提交？"
        onConfirm={() => Promise.reject(error)}
        onConfirmError={onConfirmError}
      >
        <button type="button">提交</button>
      </UiPopconfirm>
    );
    const trigger = screen.getByRole('button', { name: '提交' });
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: '确定' }));

    await waitFor(() => expect(onConfirmError).toHaveBeenCalledWith(error));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes on cancel or outside pointer down and returns focus', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <UiPopconfirm title="确认删除？" onCancel={onCancel}>
        <button type="button">删除</button>
      </UiPopconfirm>
    );
    const trigger = screen.getByRole('button', { name: '删除' });
    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: '取消' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
});

describe('UiCollapse panels', () => {
  it('keeps at most one accordion panel open and emits normalized keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<UiCollapse items={collapseItems} accordion defaultActiveKey="a" onChange={onChange} />);
    const first = screen.getByRole('button', { name: '标题 A' });
    const second = screen.getByRole('button', { name: '标题 B' });

    await user.click(second);
    expect(first).toHaveAttribute('aria-expanded', 'false');
    expect(second).toHaveAttribute('aria-expanded', 'true');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(['b']);
    expect(document.getElementById(first.getAttribute('aria-controls') ?? '')).toHaveAttribute('hidden');
    expect(screen.getByRole('region', { name: '标题 B' })).toBeVisible();
  });

  it('reports controlled changes without mutating the controlled active keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(
      <UiCollapse items={collapseItems} activeKey={['a']} onChange={onChange} />
    );
    const second = screen.getByRole('button', { name: '标题 B' });

    await user.click(second);
    expect(onChange).toHaveBeenCalledWith(['a', 'b']);
    expect(second).toHaveAttribute('aria-expanded', 'false');

    rerender(<UiCollapse items={collapseItems} activeKey={['b']} onChange={onChange} />);
    expect(second).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: '标题 A' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('hides retained panels and destroys inactive content with the item override', async () => {
    const user = userEvent.setup();
    render(
      <UiCollapse
        destroyInactive
        items={[
          { key: 'a', title: '保留', children: '保留内容', destroyInactive: false },
          { key: 'b', title: '销毁', children: '销毁内容' }
        ]}
      />
    );

    expect(screen.getByText('保留内容')).not.toBeVisible();
    expect(screen.queryByText('销毁内容')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '销毁' }));
    expect(screen.getByText('销毁内容')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '销毁' }));
    expect(screen.queryByText('销毁内容')).not.toBeInTheDocument();
  });
});
