import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../utils.js';

export type UiButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type UiButtonSize = 'small' | 'default' | 'large';

export interface UiButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: UiButtonVariant;
  size?: UiButtonSize;
  loading?: boolean;
  disabled?: boolean;
  block?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  icon?: ReactNode;
}

export const UiButton = forwardRef<HTMLButtonElement, UiButtonProps>(function UiButton({
  variant = 'primary',
  size = 'default',
  type = 'button',
  loading = false,
  disabled = false,
  block = false,
  leftIcon,
  rightIcon,
  icon,
  className,
  children,
  ...rest
}, ref) {
  const isDisabled = disabled || loading;
  const leadingIcon = leftIcon !== undefined ? leftIcon : icon;

  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      className={cx(
        'ui-button',
        `ui-button--${variant}`,
        `ui-button--${size}`,
        loading && 'ui-button--loading',
        block && 'ui-button--block',
        className
      )}
      disabled={isDisabled}
      aria-busy={loading || undefined}
    >
      <span className="ui-button__content">
        {loading ? <span className="ui-spinner ui-button__spinner" aria-hidden="true" /> : leadingIcon}
        {children}
        {rightIcon}
      </span>
    </button>
  );
});

export default UiButton;
