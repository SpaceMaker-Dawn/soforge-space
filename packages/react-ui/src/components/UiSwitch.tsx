import type { ButtonHTMLAttributes, MouseEventHandler } from 'react';
import { cx, useControllableState } from '../utils.js';

export interface UiSwitchProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'type'> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
}

export function UiSwitch({
  checked,
  defaultChecked = false,
  onCheckedChange,
  disabled = false,
  label,
  className,
  children,
  onClick,
  ...rest
}: UiSwitchProps) {
  const [isChecked, setIsChecked] = useControllableState<boolean>({
    value: checked,
    defaultValue: defaultChecked,
    onChange: onCheckedChange
  });

  const handleClick: MouseEventHandler<HTMLButtonElement> = (event) => {
    onClick?.(event);
    if (!event.defaultPrevented) setIsChecked((currentValue) => !currentValue);
  };

  return (
    <button
      {...rest}
      type="button"
      className={cx('ui-switch', disabled && 'ui-switch--disabled', className)}
      role="switch"
      aria-checked={isChecked}
      aria-label={label}
      disabled={disabled}
      onClick={handleClick}
    >
      <span className="ui-switch__track" aria-hidden="true">
        <span className="ui-switch__thumb" />
      </span>
      {children}
    </button>
  );
}

export default UiSwitch;
