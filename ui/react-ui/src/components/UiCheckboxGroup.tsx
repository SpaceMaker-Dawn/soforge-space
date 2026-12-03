import type { HTMLAttributes, ReactNode } from 'react';
import { cx, useControllableState } from '../utils.js';
import UiCheckbox from './UiCheckbox.js';

export type UiCheckboxValue = string | number;
export type UiCheckboxGroupOrientation = 'horizontal' | 'vertical';

export interface UiCheckboxOption {
  label: ReactNode;
  value: UiCheckboxValue;
  description?: ReactNode;
  disabled?: boolean;
}

export type UiCheckboxGroupOption = UiCheckboxOption;

export interface UiCheckboxGroupProps
  extends Omit<HTMLAttributes<HTMLDivElement>, 'defaultValue' | 'onChange'> {
  options: readonly UiCheckboxOption[];
  value?: UiCheckboxValue[];
  defaultValue?: UiCheckboxValue[];
  onValueChange?: (value: UiCheckboxValue[]) => void;
  disabled?: boolean;
  orientation?: UiCheckboxGroupOrientation;
  name?: string;
}

export function UiCheckboxGroup({
  options,
  value,
  defaultValue = [],
  onValueChange,
  disabled = false,
  orientation = 'horizontal',
  name,
  className,
  ...rest
}: UiCheckboxGroupProps) {
  const [selectedValues, setSelectedValues] = useControllableState<UiCheckboxValue[]>({
    value,
    defaultValue,
    onChange: onValueChange
  });

  const toggle = (optionValue: UiCheckboxValue, checked: boolean) => {
    setSelectedValues((currentValues) =>
      checked
        ? [...currentValues.filter((item) => item !== optionValue), optionValue]
        : currentValues.filter((item) => item !== optionValue)
    );
  };

  return (
    <div
      {...rest}
      className={cx('ui-checkbox-group', `ui-checkbox-group--${orientation}`, className)}
      role="group"
    >
      {options.map((option) => (
        <UiCheckbox
          key={`${typeof option.value}:${String(option.value)}`}
          label={option.label}
          description={option.description}
          name={name}
          disabled={disabled || option.disabled}
          checked={selectedValues.includes(option.value)}
          onCheckedChange={(checked) => toggle(option.value, checked)}
        />
      ))}
    </div>
  );
}

export default UiCheckboxGroup;
