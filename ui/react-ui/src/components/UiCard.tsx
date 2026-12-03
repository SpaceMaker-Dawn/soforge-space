import type { KeyboardEvent, MouseEventHandler, ReactNode } from 'react';
import { cx } from '../utils.js';

export interface UiCardProps {
  title?: ReactNode;
  description?: ReactNode;
  extra?: ReactNode;
  footer?: ReactNode;
  interactive?: boolean;
  onClick?: MouseEventHandler<HTMLDivElement>;
  children?: ReactNode;
  className?: string;
}

export function UiCard({
  title,
  description,
  extra,
  footer,
  interactive = false,
  onClick,
  children,
  className
}: UiCardProps) {
  const clickable = interactive && onClick !== undefined;
  const hasHeader = title != null || description != null || extra != null;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.currentTarget.click();
  }

  return (
    <div
      className={cx('ui-card', clickable && 'ui-card--interactive', className)}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? onClick : undefined}
      onKeyDown={clickable ? handleKeyDown : undefined}
    >
      {hasHeader && (
        <div className="ui-card__header">
          <div>
            {title != null && <h3 className="ui-card__title">{title}</h3>}
            {description != null && (
              <p className="ui-card__description">{description}</p>
            )}
          </div>
          {extra}
        </div>
      )}
      <div className="ui-card__body">{children}</div>
      {footer != null && <div className="ui-card__footer">{footer}</div>}
    </div>
  );
}
