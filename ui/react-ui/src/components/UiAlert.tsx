import { CircleCheck, CircleX, Info, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { cx } from '../utils.js';

export type UiAlertType = 'info' | 'success' | 'warning' | 'error';

export interface UiAlertProps {
  type?: UiAlertType;
  title?: ReactNode;
  description?: ReactNode;
  closable?: boolean;
  onClose?: () => void;
  action?: ReactNode;
  className?: string;
}

const STATUS_ICONS = {
  info: Info,
  success: CircleCheck,
  warning: TriangleAlert,
  error: CircleX
} as const;

export function UiAlert({
  type = 'info',
  title,
  description,
  closable = false,
  onClose,
  action,
  className
}: UiAlertProps) {
  const StatusIcon = STATUS_ICONS[type];
  const [closed, setClosed] = useState(false);

  if (closed) return null;

  return (
    <div className={cx('ui-alert', `ui-alert--${type}`, className)} role="alert">
      <StatusIcon className="ui-alert__icon" size={16} aria-hidden="true" />
      <div className="ui-alert__content">
        {title != null && <div className="ui-alert__title">{title}</div>}
        {description != null && (
          <div className="ui-alert__description">{description}</div>
        )}
        {action}
      </div>
      {closable && (
        <button
          type="button"
          className="ui-icon-button ui-alert__close"
          aria-label="关闭提示"
          onClick={() => {
            setClosed(true);
            onClose?.();
          }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
