import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import UiBreadcrumb from './components/UiBreadcrumb.js';
import UiDescriptions from './components/UiDescriptions.js';
import { UiRadioGroup } from './components/UiRadio.js';
import UiSegmented from './components/UiSegmented.js';
import UiTimeline from './components/UiTimeline.js';

describe('selection and navigation components', () => {
  it('keeps radio group selection exclusive and skips disabled options', () => {
    const onValueChange = vi.fn();
    render(
      <UiRadioGroup
        ariaLabel="选项"
        name="choice"
        defaultValue="a"
        onValueChange={onValueChange}
        options={[
          { label: '选项 A', value: 'a' },
          { label: '选项 B', value: 'b' },
          { label: '禁用选项', value: 'disabled', disabled: true }
        ]}
      />
    );

    const first = screen.getByRole('radio', { name: '选项 A' }) as HTMLInputElement;
    const second = screen.getByRole('radio', { name: '选项 B' }) as HTMLInputElement;
    const disabled = screen.getByRole('radio', { name: '禁用选项' }) as HTMLInputElement;
    expect(first).toBeChecked();
    expect(second).not.toBeChecked();
    expect(first).toHaveAttribute('name', 'choice');
    expect(second).toHaveAttribute('name', 'choice');

    fireEvent.click(second);
    expect(first).not.toBeChecked();
    expect(second).toBeChecked();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith('b');

    expect(disabled).toBeDisabled();
    expect(second).toBeChecked();
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it('moves segmented selection and focus with the keyboard while skipping disabled options', () => {
    const onValueChange = vi.fn();
    render(
      <UiSegmented
        ariaLabel="视图"
        defaultValue="a"
        onValueChange={onValueChange}
        options={[
          { label: 'A', value: 'a' },
          { label: 'B', value: 'b', disabled: true },
          { label: 'C', value: 'c' },
          { label: 'D', value: 'd', disabled: true },
          { label: 'E', value: 'e' }
        ]}
      />
    );

    const group = screen.getByRole('radiogroup', { name: '视图' });
    const first = screen.getByRole('radio', { name: 'A' });
    const third = screen.getByRole('radio', { name: 'C' });
    const last = screen.getByRole('radio', { name: 'E' });
    const disabled = screen.getByRole('radio', { name: 'B' });
    expect(first).toHaveAttribute('tabindex', '0');
    expect(third).toHaveAttribute('tabindex', '-1');

    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(third).toHaveFocus();
    expect(third).toHaveAttribute('aria-checked', 'true');
    expect(first).toHaveAttribute('aria-checked', 'false');
    expect(first).toHaveAttribute('tabindex', '-1');
    expect(third).toHaveAttribute('tabindex', '0');

    fireEvent.keyDown(third, { key: 'ArrowDown' });
    expect(last).toHaveFocus();
    expect(last).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(last, { key: 'Home' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: 'ArrowUp' });
    expect(last).toHaveFocus();
    expect(onValueChange).toHaveBeenLastCalledWith('e');

    fireEvent.click(disabled);
    expect(disabled).toHaveAttribute('aria-checked', 'false');
    expect(within(group).getAllByRole('radio', { checked: true })).toHaveLength(1);
  });

  it('collapses breadcrumb middle items and marks the current page', () => {
    render(
      <UiBreadcrumb
        ariaLabel="面包屑"
        maxItems={3}
        items={[
          { key: 'home', title: '首页', href: '/' },
          { key: 'hidden', title: '隐藏页面', href: '/hidden' },
          { key: 'docs', title: '文档', href: '/docs' },
          { key: 'current', title: '当前页面' }
        ]}
      />
    );

    expect(screen.getByRole('navigation', { name: '面包屑' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '首页' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('隐藏页面')).not.toBeInTheDocument();
    expect(screen.queryByText('文档')).not.toBeInTheDocument();
    expect(screen.getByText('…')).toHaveClass('ui-breadcrumb__ellipsis');
    expect(screen.getByText('当前页面')).toHaveClass('ui-breadcrumb__current');
    expect(screen.getByText('当前页面')).toHaveAttribute('aria-current', 'page');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(document.querySelectorAll('.ui-breadcrumb__separator svg')).toHaveLength(2);
  });

  it('renders disabled breadcrumb destinations as non-interactive text', () => {
    const onClick = vi.fn();
    render(
      <UiBreadcrumb
        items={[
          { key: 'disabled', title: '禁用页面', href: '/disabled', onClick, disabled: true },
          { key: 'action', title: '操作页面', onClick },
          { key: 'current', title: '当前页面' }
        ]}
      />
    );

    const disabled = screen.getByText('禁用页面');
    expect(disabled.tagName).toBe('SPAN');
    expect(disabled).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('link', { name: '禁用页面' })).not.toBeInTheDocument();
    fireEvent.click(disabled);
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '操作页面' })).toBeInTheDocument();
  });

  it('clamps description columns and spans and exposes semantic metadata', () => {
    const { container } = render(
      <UiDescriptions
        columns={9}
        bordered
        size="large"
        layout="vertical"
        title="资产详情"
        extra={<button type="button">编辑</button>}
        items={[
          { key: 'name', label: '名称', children: '轨道站', span: 8 },
          { key: 'status', label: '状态', children: '运行中', span: 0 }
        ]}
      />
    );

    const root = container.firstElementChild as HTMLElement;
    const entries = container.querySelectorAll<HTMLElement>('.ui-descriptions__item');
    expect(root).toHaveClass('ui-descriptions--bordered', 'ui-descriptions--large', 'ui-descriptions--vertical');
    expect(root.style.getPropertyValue('--ui-descriptions-columns')).toBe('4');
    expect(entries[0].style.getPropertyValue('--ui-description-span')).toBe('4');
    expect(entries[1].style.getPropertyValue('--ui-description-span')).toBe('1');
    expect(container.querySelector('dl')).toBeInTheDocument();
    expect(screen.getByText('名称').tagName).toBe('DT');
    expect(screen.getByText('轨道站').tagName).toBe('DD');
    expect(screen.getByText('资产详情')).toHaveClass('ui-descriptions__title');
  });

  it('reverses timeline items, appends pending content, and exposes clickable text', () => {
    const onClick = vi.fn();
    const items = [
      { key: 'first', title: 'First' },
      { key: 'second', title: 'Second', tone: 'success' as const },
      { key: 'third', title: 'Third', content: 'Details', tone: 'danger' as const, onClick }
    ];
    const { container } = render(
      <UiTimeline items={items} mode="alternate" reverse pending="Waiting" />
    );

    const root = container.firstElementChild as HTMLElement;
    const entries = Array.from(container.querySelectorAll<HTMLElement>('.ui-timeline__item'));
    expect(root).toHaveClass('ui-timeline--alternate', 'ui-timeline--reverse');
    expect(entries.map((entry) => entry.querySelector('.ui-timeline__title')?.textContent)).toEqual([
      'Third',
      'Second',
      'First',
      undefined
    ]);
    expect(entries[0]).toHaveClass('ui-timeline__item--danger');
    expect(entries[1]).toHaveClass('ui-timeline__item--success');
    expect(entries[3]).toHaveClass('ui-timeline__item--pending');
    expect(entries[3]).toHaveTextContent('Waiting');

    fireEvent.click(screen.getByRole('button', { name: /Third/ }));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(items.map((item) => item.key)).toEqual(['first', 'second', 'third']);
  });
});
