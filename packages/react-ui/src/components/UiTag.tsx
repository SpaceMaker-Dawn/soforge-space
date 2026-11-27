import { X } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cx, useControllableState } from '../utils.js';

export type UiTagTone = 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
export type UiTagSize = 'small' | 'default' | 'large';

export interface UiTagProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: UiTagTone;
  size?: UiTagSize;
  mono?: boolean;
  dot?: boolean;
  icon?: ReactNode;
  bordered?: boolean;
  disabled?: boolean;
  closable?: boolean;
  closeAriaLabel?: string;
  visible?: boolean;
  defaultVisible?: boolean;
  onVisibleChange?: (visible: boolean) => void;
  onClose?: () => void;
}

export function UiTag({
  tone = 'default',
  size = 'default',
  mono = false,
  dot = false,
  icon,
  bordered = false,
  disabled = false,
  closable = false,
  closeAriaLabel = '关闭标签',
  visible,
  defaultVisible = true,
  onVisibleChange,
  onClose,
  children,
  className,
  ...rest
}: UiTagProps) {
  const [isVisible, setIsVisible] = useControllableState<boolean>({
    value: visible,
    defaultValue: defaultVisible,
    onChange: onVisibleChange
  });

  if (!isVisible) return null;

  return (
    <span
      {...rest}
      className={cx(
        'ui-tag',
        `ui-tag--${tone}`,
        `ui-tag--${size}`,
        mono && 'ui-tag--mono',
        bordered && 'ui-tag--bordered',
        disabled && 'ui-tag--disabled',
        className
      )}
      aria-disabled={disabled || undefined}
    >
      {icon != null && <span className="ui-tag__icon" aria-hidden="true">{icon}</span>}
      {dot && <span className="ui-tag__dot" aria-hidden="true" />}
      {children}
      {closable && (
        <button
          type="button"
          className="ui-tag__close"
          aria-label={closeAriaLabel}
          disabled={disabled}
          onClick={(event) => {
            event.stopPropagation();
            if (disabled) return;
            setIsVisible(false);
            onClose?.();
          }}
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}

export default UiTag;
