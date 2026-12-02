import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode, TransitionEvent } from 'react';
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

/** 过渡时长读不出来时（jsdom、被样式覆盖等）的兜底退场时长 */
const EXIT_FALLBACK_MS = 200;
/** 动画帧之后再多等一帧，保证退场状态已落地 */
const EXIT_SETTLE_MS = 40;

function drawerTransitionMs(panel: HTMLElement | null): number {
  if (!panel || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return EXIT_FALLBACK_MS;
  }

  const raw = window.getComputedStyle(panel).transitionDuration || '';
  return raw.split(',').reduce((longest, part) => {
    const value = Number.parseFloat(part);
    if (!Number.isFinite(value)) return longest;
    const ms = part.trim().endsWith('ms') ? value : value * 1000;
    return Math.max(longest, ms);
  }, 0);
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
  const lastZIndexRef = useRef(0);
  // 挂载与展开态拆开：退场动画期间 DOM 仍在，动画结束才卸载
  const [visible, setVisible] = useState(open);
  const [expanded, setExpanded] = useState(false);
  const titleId = `${id}-title`;
  const descriptionId = `${id}-description`;
  const requestClose = () => {
    onCancel?.();
    onOpenChange(false);
  };

  // 入场：先以收起态挂载，等浏览器真正画过一帧再切展开态，位移过渡才有起点
  // （只等一次 rAF，React 可能把它和挂载更新合并到同一帧，过渡会被吞掉）
  useEffect(() => {
    if (!open) return;
    setVisible(true);
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setExpanded(true));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [open]);

  // 退场：先切回收起态，过渡结束后再卸载；过渡被禁用时按兜底时长收尾
  useEffect(() => {
    if (open) return;
    setExpanded(false);
    if (!visible) return;
    const timer = window.setTimeout(
      () => setVisible(false),
      drawerTransitionMs(panelRef.current) + EXIT_SETTLE_MS
    );
    return () => window.clearTimeout(timer);
  }, [open, visible]);

  const active = open && visible;
  const { zIndex, handleKeyDown } = useOverlay(active, panelRef, {
    closeOnEsc,
    onEscape: requestClose
  });

  useEffect(() => {
    if (zIndex > 0) lastZIndexRef.current = zIndex;
  }, [zIndex]);

  if (!visible) return null;

  const showHeader = title !== undefined && title !== null;
  // 退场时 useOverlay 已释放层级，沿用上一次的值，避免动画途中掉到别的浮层下面
  const overlayZIndex = zIndex > 0 ? zIndex : lastZIndexRef.current;
  const handlePanelTransitionEnd = (event: TransitionEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.propertyName !== 'transform' || open) return;
    setVisible(false);
  };

  return (
    <Portal>
      <div
        className="ui-drawer-overlay"
        role="presentation"
        data-state={expanded ? 'open' : 'closed'}
        aria-hidden={open ? undefined : true}
        style={overlayZIndex > 0 ? { zIndex: overlayZIndex } : undefined}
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
          onTransitionEnd={handlePanelTransitionEnd}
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
