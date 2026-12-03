import { cloneElement, isValidElement, useId } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils.js';

export interface UiFieldProps extends HTMLAttributes<HTMLDivElement> {
  label: ReactNode;
  labelEn?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  wide?: boolean;
  htmlFor?: string;
  forId?: string;
}

interface UiFieldChildProps {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'false' | 'true' | 'grammar' | 'spelling';
}

function hasContent(value: ReactNode) {
  return value !== undefined && value !== null && value !== false && value !== '';
}

function mergeIds(...values: Array<string | undefined>) {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value)))).join(' ') || undefined;
}

export function UiField({
  label,
  labelEn,
  hint,
  error,
  required = false,
  wide = false,
  htmlFor,
  forId,
  className,
  children,
  ...rest
}: UiFieldProps) {
  const generatedId = useId();
  const child = isValidElement<UiFieldChildProps>(children) ? children : null;
  const childId =
    typeof child?.props.id === 'string' && child.props.id.length > 0
      ? child.props.id
      : undefined;
  const explicitId = htmlFor ?? forId;
  const controlId = explicitId ?? childId ?? generatedId;
  const errorId = `${controlId}-error`;
  const hintId = `${controlId}-hint`;
  const showError = hasContent(error);
  const showHint = !showError && hasContent(hint);
  const describedBy = mergeIds(
    child?.props['aria-describedby'],
    showError ? errorId : undefined,
    showHint ? hintId : undefined
  );
  const ariaInvalid = showError ? true : child?.props['aria-invalid'];

  let content: ReactNode = children;
  if (child) {
    const injectedProps: UiFieldChildProps = { id: childId ?? controlId };
    if (describedBy) injectedProps['aria-describedby'] = describedBy;
    if (ariaInvalid !== undefined) injectedProps['aria-invalid'] = ariaInvalid;
    content = cloneElement(child, injectedProps);
  }

  return (
    <div
      {...rest}
      className={cx('ui-field', wide && 'ui-field--wide', showError && 'ui-field--error', className)}
    >
      <label className="ui-field__label" htmlFor={controlId}>
        {label}
        {required ? (
          <span className="ui-field__required" aria-hidden="true">
            *
          </span>
        ) : null}
        {hasContent(labelEn) ? <span className="ui-field__label-en">{labelEn}</span> : null}
      </label>
      {content}
      {showError ? (
        <p className="ui-field__error" id={errorId}>
          {error}
        </p>
      ) : null}
      {showHint ? (
        <p className="ui-field__hint" id={hintId}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export default UiField;
