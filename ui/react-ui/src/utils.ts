import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

export function cx(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(' ');
}

interface ControlledStateOptions<T> {
  value?: T;
  defaultValue: T;
  onChange?: (value: T) => void;
}

export function useControllableState<T>({
  value,
  defaultValue,
  onChange
}: ControlledStateOptions<T>) {
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const controlled = value !== undefined;
  const currentValue = controlled ? value : uncontrolledValue;
  const valueRef = useRef(currentValue);

  valueRef.current = currentValue;

  const setValue = useCallback(
    (nextValue: T | ((previousValue: T) => T)) => {
      const previousValue = valueRef.current;
      const resolvedValue =
        typeof nextValue === 'function'
          ? (nextValue as (previousValue: T) => T)(previousValue)
          : nextValue;

      if (Object.is(previousValue, resolvedValue)) return;

      valueRef.current = resolvedValue;
      if (!controlled) setUncontrolledValue(resolvedValue);
      onChange?.(resolvedValue);
    },
    [controlled, onChange]
  );

  return [currentValue, setValue] as const;
}

export function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

export function range(start: number, end: number) {
  return Array.from({ length: Math.max(end - start + 1, 0) }, (_, index) => start + index);
}

export function Portal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

export function isDisabledKey(key: string) {
  return key === 'Enter' || key === ' ';
}

export function stopPropagation(event: React.SyntheticEvent) {
  event.stopPropagation();
}
