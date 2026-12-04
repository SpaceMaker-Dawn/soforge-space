import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  UiButton,
  UiCheckboxGroup,
  UiDatePicker,
  UiField,
  UiInput,
  UiMessageHost,
  UiModal,
  UiPagination,
  UiSelect,
  UiSwitch,
  message
} from './index.js';

afterEach(() => {
  message.clear();
  vi.useRealTimers();
});

function readStyleRule(source: string, selector: string) {
  const start = source.indexOf(selector);
  expect(start).toBeGreaterThanOrEqual(0);
  return source.slice(source.indexOf('{', start) + 1, source.indexOf('}', start));
}

describe('component interactions', () => {
  it('keeps button content and blocks clicks while loading', () => {
    const onClick = vi.fn();
    render(<UiButton loading onClick={onClick}>保存</UiButton>);
    const button = screen.getByRole('button', { name: '保存' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button.querySelector('.ui-button__spinner')).toBeInTheDocument();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('preserves variant foreground colors for disabled and loading buttons', () => {
    const styles = readFileSync(resolve(process.cwd(), 'src/styles/styles.css'), 'utf8');
    const disabledRule = readStyleRule(styles, '.ui-button:disabled,');

    expect(disabledRule).toContain('opacity: .55');
    expect(disabledRule).not.toMatch(/(?:^|[;\s])color\s*:/);
    expect(styles).not.toContain('.ui-button--loading .ui-button__content');
  });

  it('uses the daylight on-primary token for primary button text', () => {
    const styles = readFileSync(resolve(process.cwd(), 'src/styles/styles.css'), 'utf8');
    const tokens = readFileSync(resolve(process.cwd(), 'src/styles/tokens.css'), 'utf8');
    const daylightTokens = readStyleRule(tokens, 'html[data-theme-style="daylight"]');
    const primaryRule = readStyleRule(styles, '.ui-button--primary {');

    expect(daylightTokens).toContain('--ui-color-on-primary: #fff;');
    expect(primaryRule).toContain('color: var(--ui-color-on-primary);');
    expect(styles).not.toContain('html[data-ui-theme] button {');
    expect(styles).toContain(':where(html[data-ui-theme]) :where(button, input, textarea, select)');
  });

  it('keeps date picker values aligned with their calendar icon', () => {
    const styles = readFileSync(resolve(process.cwd(), 'src/styles/styles.css'), 'utf8');
    const valueRule = readStyleRule(styles, '.ui-date-picker__value {');
    const affixRule = readStyleRule(
      styles,
      '.ui-control__prefix,\n.ui-control__suffix,\n.ui-control__affix {'
    );

    expect(valueRule).toContain('height: auto;');
    expect(valueRule).toContain('text-align: left;');
    expect(affixRule).toContain('flex: 0 0 auto;');
  });

  it('keeps divider lines, table focus and menu layering visible', () => {
    const styles = readFileSync(resolve(process.cwd(), 'src/styles/styles.css'), 'utf8');
    const verticalDividerRule = readStyleRule(styles, '.ui-divider--vertical::before,');
    const tableFocusRule = readStyleRule(styles, '.ui-table__row:focus-visible {');
    const menuPopupRule = readStyleRule(styles, '.ui-menu__popup {');

    expect(verticalDividerRule).toContain('height: 100%;');
    expect(styles).toContain(
      ".ui-divider__text[data-orientation='left']::before,\n.ui-divider__text[data-orientation='right']::after {\n  display: none;"
    );
    expect(tableFocusRule).toContain('outline: 2px solid var(--ui-color-focus);');
    expect(tableFocusRule).not.toContain('outline: 2px solid var(--ui-color-focus-ring);');
    expect(menuPopupRule).toContain('z-index: var(--ui-z-dropdown);');
    expect(menuPopupRule).toContain('box-shadow: var(--ui-shadow-popover);');
    expect(menuPopupRule).not.toMatch(/rgb\(/);
  });

  it('associates field errors with the input', () => {
    render(
      <UiField label="资产名称" error="不能为空">
        <UiInput id="asset-name" />
      </UiField>
    );
    const input = screen.getByLabelText('资产名称');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    const describedBy = input.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy ?? '')).toHaveTextContent('不能为空');
  });

  it('associates field errors with select and date controls', () => {
    render(
      <>
        <UiField label="资产类型" error="请选择资产类型">
          <UiSelect options={[{ label: '场景', value: 'scene' }]} />
        </UiField>
        <UiField label="目标日期" error="请选择目标日期">
          <UiDatePicker />
        </UiField>
      </>
    );

    for (const name of ['资产类型', '目标日期']) {
      const control = screen.getByRole('combobox', { name });
      expect(control).toHaveAttribute('aria-invalid', 'true');
      const describedBy = control.getAttribute('aria-describedby');
      expect(document.getElementById(describedBy ?? '')).toHaveTextContent('请选择');
    }
  });

  it('clears an uncontrolled input and keeps focus', () => {
    const { container } = render(<UiInput defaultValue="轨道维修站" clearable />);
    const input = screen.getByRole('textbox');
    fireEvent.click(container.querySelector('.ui-control__clear') as HTMLElement);
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
  });

  it('updates checkbox group values once', () => {
    const onValueChange = vi.fn();
    render(
      <UiCheckboxGroup
        value={['a']}
        onValueChange={onValueChange}
        options={[
          { label: '选项 A', value: 'a' },
          { label: '选项 B', value: 'b' }
        ]}
      />
    );
    fireEvent.click(screen.getByLabelText('选项 B'));
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith(['a', 'b']);
  });

  it('exposes switch state to assistive technology', () => {
    const onCheckedChange = vi.fn();
    render(<UiSwitch checked={false} onCheckedChange={onCheckedChange} label="自动同步" />);
    const control = screen.getByRole('switch', { name: '自动同步' });
    expect(control).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(control);
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('selects an option through the combobox', () => {
    const onValueChange = vi.fn();
    render(
      <UiSelect
        value="scene"
        onValueChange={onValueChange}
        options={[
          { label: '场景', value: 'scene' },
          { label: '角色', value: 'character' }
        ]}
      />
    );
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: '角色' }));
    expect(onValueChange).toHaveBeenCalledWith('character');
  });

  it('forwards an explicit aria-label to the select trigger', () => {
    const options = [
      { label: '分析模式', value: 'analyze' },
      { label: '创作模式', value: 'create' }
    ];
    const { unmount } = render(
      <UiSelect value="analyze" options={options} aria-label="输入形态 · 分析模式" />
    );
    const trigger = screen.getByRole('combobox', { name: '输入形态 · 分析模式' });
    expect(trigger).toHaveAttribute('aria-label', '输入形态 · 分析模式');
    // 标签只落在触发器上，不扩散到表单隐藏域
    expect(document.querySelector('input[type="hidden"]')).not.toHaveAttribute('aria-label');
    // 1089 第四批（B3）：不传时行为与此前一致——可访问名仍由可见值文本推导，不留空属性
    unmount();
    render(<UiSelect value="create" options={options} />);
    const plain = screen.getByRole('combobox');
    expect(plain).not.toHaveAttribute('aria-label');
    expect(plain).toHaveTextContent('创作模式');
  });

  it('moves calendar focus with arrow keys and selects the focused day', async () => {
    const onValueChange = vi.fn();
    render(
      <UiDatePicker
        value={new Date(2026, 10, 26).getTime()}
        onValueChange={onValueChange}
      />
    );
    fireEvent.click(screen.getByRole('combobox'));
    const selectedDay = screen.getByRole('button', { name: '2026-11-26' });
    expect(selectedDay).toHaveFocus();
    fireEvent.keyDown(selectedDay, { key: 'ArrowRight' });
    const nextDay = screen.getByRole('button', { name: '2026-11-27' });
    await waitFor(() => expect(nextDay).toHaveFocus());
    fireEvent.click(nextDay);
    expect(onValueChange).toHaveBeenCalledWith(new Date(2026, 10, 27).getTime());
  });

  it('clamps an out-of-range pagination value', () => {
    render(<UiPagination total={100} currentPage={99} pageSize={10} />);
    expect(screen.getByRole('button', { name: '10' })).toHaveClass('ui-pagination__item--active');
  });

  it('traps and restores focus around a modal', () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <UiButton onClick={() => setOpen(true)}>打开</UiButton>
          <UiModal open={open} onOpenChange={setOpen} title="确认">
            <UiButton data-autofocus>确认操作</UiButton>
          </UiModal>
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole('button', { name: '打开' });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '确认操作' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('limits messages and removes timed messages', () => {
    vi.useFakeTimers();
    render(<UiMessageHost />);
    act(() => {
      for (let index = 0; index < 6; index += 1) message.info(`消息 ${index}`);
    });
    expect(document.querySelectorAll('.ui-message')).toHaveLength(5);
    act(() => vi.runAllTimers());
    expect(document.querySelectorAll('.ui-message')).toHaveLength(0);
  });
});
