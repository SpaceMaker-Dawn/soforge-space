import { Children } from 'react';
import type { HTMLAttributes } from 'react';
import { cx } from '../utils.js';

export interface UiDividerProps extends HTMLAttributes<HTMLDivElement> {
  type?: 'horizontal' | 'vertical';
  orientation?: 'left' | 'center' | 'right';
  dashed?: boolean;
  plain?: boolean;
  children?: HTMLAttributes<HTMLDivElement>['children'];
}

export function UiDivider({
  type = 'horizontal',
  orientation = 'center',
  dashed = false,
  plain = false,
  children,
  className,
  ...rest
}: UiDividerProps) {
  const hasText = type === 'horizontal' && Children.toArray(children).length > 0;

  return (
    <div
      {...rest}
      className={cx(
        'ui-divider',
        `ui-divider--${type}`,
        dashed && 'ui-divider--dashed',
        plain && 'ui-divider--plain',
        className
      )}
      role="separator"
      aria-orientation={type}
    >
      {hasText && (
        <span className="ui-divider__text" data-orientation={orientation}>
          {children}
        </span>
      )}
    </div>
  );
}

export default UiDivider;
