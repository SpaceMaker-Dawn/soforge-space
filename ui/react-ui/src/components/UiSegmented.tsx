import { useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { cx, useControllableState } from '../utils.js';

export type UiSegmentedValue = string | number;
export type UiSegmentedSize = 'small' | 'default' | 'large';

export interface UiSegmentedOption {
  label: ReactNode;
  value: UiSegmentedValue;
  icon?: ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
}

export interface UiSegmentedProps {
  options: readonly UiSegmentedOption[];
  value?: UiSegmentedValue;
  defaultValue?: UiSegmentedValue;
  onValueChange?: (value: UiSegmentedValue) => void;
  size?: UiSegmentedSize;
  block?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

const navigationKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

export function UiSegmented({
  options,
  value,
  defaultValue,
  onValueChange,
  size = 'default',
  block = false,
  disabled = false,
  ariaLabel,
  className
}: UiSegmentedProps) {
  const [selectedValue, setSelectedValue] = useControllableState<UiSegmentedValue | undefined>({
    value,
    defaultValue,
    onChange: onValueChange
      ? (nextValue) => {
          if (nextValue !== undefined) onValueChange(nextValue);
        }
      : undefined
  });
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const enabledIndexes = options
    .map((option, index) => (!option.disabled ? index : -1))
    .filter((index) => index >= 0);
  const selectedEnabledIndex = options.findIndex(
    (option) => !option.disabled && option.value === selectedValue
  );
  const tabStopIndex = selectedEnabledIndex >= 0 ? selectedEnabledIndex : enabledIndexes[0];

  const select = (option: UiSegmentedOption) => {
    if (!disabled && !option.disabled) setSelectedValue(option.value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!navigationKeys.has(event.key) || disabled || enabledIndexes.length === 0) return;
    event.preventDefault();

    const currentPosition = enabledIndexes.indexOf(index);
    let nextPosition = currentPosition;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextPosition =
        currentPosition < 0
          ? enabledIndexes.length - 1
          : (currentPosition - 1 + enabledIndexes.length) % enabledIndexes.length;
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextPosition = currentPosition < 0 ? 0 : (currentPosition + 1) % enabledIndexes.length;
    } else if (event.key === 'Home') {
      nextPosition = 0;
    } else {
      nextPosition = enabledIndexes.length - 1;
    }

    const targetIndex = enabledIndexes[nextPosition];
    const target = options[targetIndex];
    if (!target) return;
    select(target);
    buttonRefs.current[targetIndex]?.focus();
  };

  return (
    <div
      className={cx(
        'ui-segmented',
        `ui-segmented--${size}`,
        block && 'ui-segmented--block',
        disabled && 'ui-segmented--disabled',
        className
      )}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-orientation="horizontal"
      aria-disabled={disabled || undefined}
    >
      {options.map((option, index) => {
        const selected = option.value === selectedValue;
        const optionDisabled = disabled || option.disabled;

        return (
          <button
            key={`${typeof option.value}:${String(option.value)}`}
            ref={(element) => {
              buttonRefs.current[index] = element;
            }}
            type="button"
            className="ui-segmented__option"
            role="radio"
            aria-label={option.ariaLabel}
            aria-checked={selected}
            tabIndex={!optionDisabled && index === tabStopIndex ? 0 : -1}
            disabled={optionDisabled}
            onClick={() => select(option)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {option.icon !== undefined && option.icon !== null && option.icon !== false ? (
              <span className="ui-segmented__icon" aria-hidden="true">
                {option.icon}
              </span>
            ) : null}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export default UiSegmented;
