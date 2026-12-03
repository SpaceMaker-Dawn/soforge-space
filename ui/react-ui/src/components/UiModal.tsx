import { useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { useOverlay } from '../overlay.js';
import { cx, Portal } from '../utils.js';
import { UiButton } from './UiButton.js';

export interface UiModalProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  size?: 'small' | 'default' | 'large' | 'fullscreen';
  children: ReactNode;
  footer?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  showFooter?: boolean;
  confirmLoading?: boolean;
  confirmDisabled?: boolean;
  closeOnEsc?: boolean;
  closeOnBackdrop?: boolean;
  showClose?: boolean;
  onConfirm?: () => void | Promise<void>;
  onCancel?: () => void;
  className?: string;
}

export function UiModal({
  open,
  onOpenChange,
  title,
  description,
  size = 'default',
  children,
  footer,
  confirmText = '确定',
  cancelText = '取消',
  showFooter = true,
  confirmLoading = false,
  confirmDisabled = false,
  closeOnEsc = true,
  closeOnBackdrop = true,
  showClose = true,
  onConfirm,
  onCancel,
  className
}: UiModalProps) {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);
  const confirmingRef = useRef(false);
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const requestClose = () => onOpenChange(false);
  const { zIndex, handleKeyDown } = useOverlay(open, panelRef, {
    closeOnEsc,
    onEscape: requestClose
  });

  if (!open) return null;

  const loading = confirmLoading || confirming;
  const hasCustomFooter = footer !== undefined && footer !== null;
  const showHeader = title !== undefined && title !== null;

  const handleConfirm = async () => {
    if (!onConfirm || confirmingRef.current || confirmLoading || confirmDisabled) return;

    confirmingRef.current = true;
    try {
      const result = onConfirm();
      if (result) {
        setConfirming(true);
        await result;
      }
    } finally {
      confirmingRef.current = false;
      setConfirming(false);
    }
  };

  const handleCancel = () => {
    onCancel?.();
    requestClose();
  };

  return (
    <Portal>
      <div
        className="ui-modal-overlay"
        role="presentation"
        style={zIndex > 0 ? { zIndex } : undefined}
        onClick={(event) => {
          if (event.target === event.currentTarget && closeOnBackdrop) requestClose();
        }}
      >
        <div
          ref={panelRef}
          className={cx(
            'ui-modal',
            size !== 'default' && `ui-modal--${size}`,
            className
          )}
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
            <header className="ui-modal__header">
              <div>
                {showHeader && (
                  <h2 id={titleId} className="ui-modal__title">
                    {title}
                  </h2>
                )}
                {description !== undefined && description !== null && (
                  <p id={descriptionId} className="ui-modal__description">
                    {description}
                  </p>
                )}
              </div>
              {showClose && (
                <button
                  type="button"
                  className="ui-icon-button ui-modal__close"
                  aria-label="关闭弹窗"
                  onClick={requestClose}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </header>
          )}

          <div className="ui-modal__body">{children}</div>

          {(showFooter || hasCustomFooter) && (
            <footer className="ui-modal__footer">
              {hasCustomFooter ? (
                footer
              ) : (
                <>
                  <UiButton variant="secondary" size="small" onClick={handleCancel}>
                    {cancelText}
                  </UiButton>
                  <UiButton
                    variant="primary"
                    size="small"
                    disabled={confirmDisabled}
                    loading={loading}
                    onClick={handleConfirm}
                  >
                    {confirmText}
                  </UiButton>
                </>
              )}
            </footer>
          )}
        </div>
      </div>
    </Portal>
  );
}
