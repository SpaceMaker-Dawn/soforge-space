import { useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useOverlay } from '../overlay.js';
import { cx, Portal } from '../utils.js';

export interface UiDrawerProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'default' | 'large';
  closeOnEsc?: boolean;
  closeOnBackdrop?: boolean;
  showClose?: boolean;
  onCancel?: () => void;
  className?: string;
}

export function UiDrawer({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'default',
  closeOnEsc = true,
  closeOnBackdrop = true,
  showClose = true,
  onCancel,
  className
}: UiDrawerProps) {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const requestClose = () => {
    onCancel?.();
    onOpenChange(false);
  };
  const { zIndex, handleKeyDown } = useOverlay(open, panelRef, {
    closeOnEsc,
    onEscape: requestClose
  });

  if (!open) return null;

  const showHeader = title !== undefined && title !== null;

  return (
    <Portal>
      <div
        className="ui-drawer-overlay"
        role="presentation"
        style={zIndex > 0 ? { zIndex } : undefined}
        onClick={(event) => {
          if (event.target === event.currentTarget && closeOnBackdrop) requestClose();
        }}
      >
        <div
          ref={panelRef}
          className={cx('ui-drawer', size === 'large' && 'ui-drawer--large', className)}
          role="dialog"
          aria-modal="true"
          aria-labelledby={showHeader ? titleId : undefined}
          aria-describedby={
            description !== undefined && description !== null ? descriptionId : undefined
          }
          tabIndex={-1}
          onKeyDown={handleKeyDown}
        >
          {(showHeader || (description !== undefined && description !== null) || showClose) && (
            <header className="ui-drawer__header">
              <div>
                {showHeader && (
                  <h2 id={titleId} className="ui-drawer__title">
                    {title}
                  </h2>
                )}
                {description !== undefined && description !== null && (
                  <p id={descriptionId} className="ui-drawer__description">
                    {description}
                  </p>
                )}
              </div>
              {showClose && (
                <button
                  type="button"
                  className="ui-icon-button ui-drawer__close"
                  aria-label="关闭抽屉"
                  onClick={requestClose}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </header>
          )}

          <div className="ui-drawer__body">{children}</div>

          {footer !== undefined && footer !== null && (
            <footer className="ui-drawer__footer">{footer}</footer>
          )}
        </div>
      </div>
    </Portal>
  );
}
