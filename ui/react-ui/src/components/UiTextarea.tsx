import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import type {
  ChangeEvent,
  CSSProperties,
  KeyboardEventHandler,
  TextareaHTMLAttributes
} from 'react';
import { cx, useControllableState } from '../utils.js';

export type UiTextareaSize = 'small' | 'default' | 'large';
export type UiTextareaResize = 'none' | 'vertical' | 'both';

export interface UiTextareaProps
  extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'defaultValue' | 'onChange' | 'size' | 'value'> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  size?: UiTextareaSize;
  invalid?: boolean;
  error?: string;
  showCount?: boolean;
  autoResize?: boolean;
  resize?: UiTextareaResize;
  onEnter?: KeyboardEventHandler<HTMLTextAreaElement>;
}

const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;

function mergeIds(...values: Array<string | undefined>) {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value)))).join(' ') || undefined;
}

export function UiTextarea({
  id,
  className,
  value,
  defaultValue,
  onValueChange,
  size = 'default',
  invalid = false,
  error,
  showCount = false,
  autoResize = false,
  resize = 'vertical',
  onEnter,
  rows = 3,
  disabled = false,
  readOnly = false,
  maxLength,
  style,
  onKeyDown,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  ...rest
}: UiTextareaProps) {
  const generatedId = useId();
  const textareaId = id ?? generatedId;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [displayValue, setDisplayValue] = useControllableState<string>({
    value,
    defaultValue: defaultValue ?? '',
    onChange: onValueChange
  });
  const hasError = Boolean(error);
  const isInvalid = invalid || hasError;
  const errorId = `${textareaId}-error`;
  const describedBy = mergeIds(ariaDescribedBy, hasError ? errorId : undefined);
  const styleHeight = style?.height;

  useIsomorphicLayoutEffect(() => {
    const element = textareaRef.current;
    if (!element || !autoResize) return;

    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight}px`;

    return () => {
      element.style.height =
        styleHeight === undefined
          ? ''
          : typeof styleHeight === 'number'
            ? `${styleHeight}px`
            : styleHeight;
    };
  }, [autoResize, displayValue, rows, styleHeight]);

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    setDisplayValue(event.currentTarget.value);
  };

  const handleKeyDown: KeyboardEventHandler<HTMLTextAreaElement> = (event) => {
    onKeyDown?.(event);
    if (
      !event.defaultPrevented &&
      event.key === 'Enter' &&
      !event.nativeEvent.isComposing &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      onEnter?.(event);
    }
  };

  const mergedStyle: CSSProperties | undefined = autoResize
    ? { ...style, overflowY: 'hidden' }
    : style;

  return (
    <div
      className={cx(
        'ui-textarea',
        `ui-textarea--${size}`,
        isInvalid && 'ui-textarea--invalid',
        disabled && 'ui-textarea--disabled',
        className
      )}
    >
      <textarea
        {...rest}
        ref={textareaRef}
        id={textareaId}
        className="ui-textarea__native"
        value={displayValue}
        rows={rows}
        disabled={disabled}
        readOnly={readOnly}
        maxLength={maxLength}
        style={mergedStyle}
        data-resize={autoResize ? 'none' : resize}
        aria-invalid={isInvalid ? true : ariaInvalid}
        aria-describedby={describedBy}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
      />
      {hasError || showCount ? (
        <div className="ui-textarea__footer">
          {hasError ? (
            <span className="ui-field__error" id={errorId}>
              {error}
            </span>
          ) : null}
          {showCount ? (
            <span className="ui-textarea__count">
              {displayValue.length}
              {maxLength ? ` / ${maxLength}` : null}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default UiTextarea;
