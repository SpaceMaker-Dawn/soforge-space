import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { clamp, range, useControllableState } from './utils.js';

function ControlledHarness({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState('initial');
  const [current, update] = useControllableState({ value, defaultValue: 'fallback', onChange });

  return (
    <div>
      <span data-testid="current">{current}</span>
      <button onClick={() => update('next')}>update</button>
      <button onClick={() => setValue('external')}>external</button>
    </div>
  );
}

function UncontrolledHarness({ onChange }: { onChange: (value: number) => void }) {
  const [value, setValue] = useControllableState({ defaultValue: 0, onChange });
  return <button onClick={() => setValue((previous) => previous + 1)}>{value}</button>;
}

describe('component utilities', () => {
  it('emits controlled changes once without mutating the prop', () => {
    const onChange = vi.fn();
    render(<ControlledHarness onChange={onChange} />);
    fireEvent.click(screen.getByText('update'));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('next');
    expect(screen.getByTestId('current')).toHaveTextContent('initial');

    fireEvent.click(screen.getByText('external'));
    expect(screen.getByTestId('current')).toHaveTextContent('external');
  });

  it('updates uncontrolled state through functional changes', () => {
    const onChange = vi.fn();
    render(<UncontrolledHarness onChange={onChange} />);
    const button = screen.getByRole('button');
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toHaveTextContent('2');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenNthCalledWith(1, 1);
    expect(onChange).toHaveBeenNthCalledWith(2, 2);
  });

  it('clamps values and creates inclusive ranges', () => {
    expect(clamp(12, 0, 10)).toBe(10);
    expect(clamp(-2, 0, 10)).toBe(0);
    expect(range(2, 5)).toEqual([2, 3, 4, 5]);
    expect(range(3, 2)).toEqual([]);
  });
});
