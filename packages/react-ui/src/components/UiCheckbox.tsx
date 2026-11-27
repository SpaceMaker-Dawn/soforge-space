import { useEffect, useId, useRef } from 'react';
import type { ChangeEvent, InputHTMLAttributes, ReactNode } from 'react';
import { cx, useControllableState } from '../utils.js';

export interface UiCheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'checked' | 'defaultChecked' | 'onChange' | 'type'> {
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  indeterminate?: boolean;
  disabled?: boolean;
  label?: ReactNode;
  description?: ReactNode;
}

function hasContent(value: ReactNode) {
  return value !== undefined && value !== null && value !== false && value !== '';
}

export function UiCheckbox({
  id,
  className,
  checked,
  defaultChecked = false,
  onCheckedChange,
  indeterminate = false,
  disabled = false,
  label,
  description,
  children,
  ...rest
}: UiCheckboxProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [isChecked, setIsChecked] = useControllableState<boolean>({
    value: checked,
    defaultValue: defaultChecked,
    onChange: onCheckedChange
  });
  const visibleLabel = children ?? label;
  const showBody = hasContent(visibleLabel) || hasContent(description);

  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate;
  }, [checked, defaultChecked, indeterminate, isChecked]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setIsChecked(event.currentTarget.checked);
  };

  return (
    <label
      className={cx('ui-checkbox', disabled && 'ui-checkbox--disabled', className)}
      htmlFor={inputId}
    >
      <input
        {...rest}
        ref={inputRef}
        id={inputId}
        className="ui-checkbox__native"
        type="checkbox"
        checked={isChecked}
        disabled={disabled}
        aria-checked={indeterminate ? 'mixed' : isChecked}
        onChange={handleChange}
      />
      <span
        className="ui-checkbox__box"
        aria-hidden="true"
        data-checked={isChecked}
        data-indeterminate={indeterminate}
      />
      {showBody ? (
        <span className="ui-checkbox__content">
          {hasContent(visibleLabel) ? visibleLabel : null}
          {hasContent(description) ? (
            <span className="ui-checkbox__description">{description}</span>
          ) : null}
        </span>
      ) : null}
    </label>
  );
}

export default UiCheckbox;
