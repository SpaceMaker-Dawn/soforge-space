import { Children } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { cx } from '../utils.js';

export type UiBadgeTone =
  | 'default'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info';
export type UiBadgeSize = 'small' | 'default';

export interface UiBadgeProps {
  children?: ReactNode;
  count?: number;
  dot?: boolean;
  max?: number;
  showZero?: boolean;
  tone?: UiBadgeTone;
  size?: UiBadgeSize;
  offset?: [number, number];
  standalone?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function UiBadge({
  children,
  count = 0,
  dot = false,
  max = 99,
  showZero = false,
  tone = 'default',
  size = 'default',
  offset,
  standalone = false,
  ariaLabel,
  className
}: UiBadgeProps) {
  const normalizedCount = Number.isFinite(count) ? Math.max(0, count) : 0;
  const displayCount =
    normalizedCount > max ? `${max}+` : String(normalizedCount);
  const hasChildren = Children.toArray(children).length > 0;
  const isStandalone = standalone || !hasChildren;
  const visible = dot || normalizedCount > 0 || showZero;
  const badgeStyle = offset
    ? ({
        '--ui-badge-offset-x': `${offset[0]}px`,
        '--ui-badge-offset-y': `${offset[1]}px`
      } as CSSProperties)
    : undefined;
  const accessibleLabel =
    ariaLabel ??
    (dot && normalizedCount === 0
      ? '有未读消息'
      : `${normalizedCount} 条未读消息`);

  return (
    <span className={cx('ui-badge-wrapper', className)}>
      {hasChildren && (
        <span className="ui-badge-wrapper__content">{children}</span>
      )}
      {visible && (
        <span
          className={cx(
            'ui-badge',
            `ui-badge--${tone}`,
            `ui-badge--${size}`,
            dot && 'ui-badge--dot',
            isStandalone && 'ui-badge--standalone'
          )}
          style={badgeStyle}
          role="status"
          aria-label={accessibleLabel}
          aria-atomic="true"
        >
          {!dot && displayCount}
        </span>
      )}
    </span>
  );
}

export default UiBadge;
