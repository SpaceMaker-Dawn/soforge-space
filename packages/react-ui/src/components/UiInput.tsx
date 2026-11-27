import { useId, useRef, useState } from 'react';
import type {
  ChangeEvent,
  InputHTMLAttributes,
  KeyboardEventHandler,
  ReactNode
} from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { cx, useControllableState } from '../utils.js';

export type UiInputSize = 'small' | 'default' | 'large';

export interface UiInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'defaultValue' | 'onChange' | 'prefix' | 'size' | 'value'> {
  value?: string | number | null;
  defaultValue?: string | number | null;
  onValueChange?: (value: string) => void;
  size?: UiInputSize;
  invalid?: boolean;
  error?: string;
  clearable?: boolean;
  showCount?: boolean;
  prefix?: ReactNode;
  suffix?: ReactNode;
  onClear?: () => void;
  onEnter?: KeyboardEventHandler<HTMLInputElement>;
}

function mergeIds(...values: Array<string | undefined>) {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value)))).join(' ') || undefined;
}

export function UiInput({
  id,
  className,
  value,
  defaultValue,
  onValueChange,
  size = 'default',
  invalid = false,
  error,
  clearable = false,
  showCount = false,
  prefix,
  suffix,
  onClear,
  onEnter,
  type = 'text',
  disabled = false,
  readOnly = false,
  maxLength,
  autoComplete = 'off',
  onKeyDown,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  ...rest
}: UiInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [displayValue, setDisplayValue] = useControllableState<string>({
    value: value === undefined ? undefined : value === null ? '' : String(value),
    defaultValue: defaultValue === undefined || defaultValue === null ? '' : String(defaultValue),
    onChange: onValueChange
  });
  const hasError = Boolean(error);
  const isInvalid = invalid || hasError;
  const errorId = `${inputId}-error`;
  const describedBy = mergeIds(ariaDescribedBy, hasError ? errorId : undefined);
  const canClear = clearable && displayValue.length > 0 && !disabled && !readOnly;
  const actualType = type === 'password' && passwordVisible ? 'text' : type;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setDisplayValue(event.currentTarget.value);
  };

  const handleClear = () => {
    setDisplayValue('');
    onClear?.();
    inputRef.current?.focus();
  };

  const handleKeyDown: KeyboardEventHandler<HTMLInputElement> = (event) => {
    onKeyDown?.(event);
    if (
      !event.defaultPrevented &&
      event.key === 'Enter' &&
      !event.nativeEvent.isComposing
    ) {
      onEnter?.(event);
    }
  };

  return (
    <div className={cx('ui-input-wrapper', className)}>
      <div
        className={cx(
          'ui-control',
          `ui-control--${size}`,
          isInvalid && 'ui-control--invalid',
          disabled && 'ui-control--disabled'
        )}
      >
        {prefix !== undefined && prefix !== null ? (
          <span className="ui-control__prefix">{prefix}</span>
        ) : null}
        <input
          {...rest}
          ref={inputRef}
          id={inputId}
          className="ui-control__input"
          type={actualType}
          value={displayValue}
          disabled={disabled}
          readOnly={readOnly}
          maxLength={maxLength}
          autoComplete={autoComplete}
          aria-invalid={isInvalid ? true : ariaInvalid}
          aria-describedby={describedBy}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
        />
        {canClear ? (
          <button
            type="button"
            className="ui-control__clear"
            aria-label="清空输入"
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleClear}
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
        {type === 'password' ? (
          <button
            type="button"
            className="ui-control__clear"
            disabled={disabled}
            aria-label={passwordVisible ? '隐藏密码' : '显示密码'}
            aria-pressed={passwordVisible}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            {passwordVisible ? (
              <EyeOff size={14} aria-hidden="true" />
            ) : (
              <Eye size={14} aria-hidden="true" />
            )}
          </button>
        ) : null}
        {suffix !== undefined && suffix !== null ? (
          <span className="ui-control__suffix">{suffix}</span>
        ) : null}
        {showCount ? (
          <span className="ui-control__count">
            {displayValue.length}
            {maxLength ? ` / ${maxLength}` : null}
          </span>
        ) : null}
      </div>
      {hasError ? (
        <p className="ui-field__error" id={errorId}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

export default UiInput;
