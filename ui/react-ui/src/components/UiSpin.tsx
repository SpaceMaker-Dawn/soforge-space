import type { ReactNode } from 'react';
import { cx } from '../utils.js';

export interface UiSpinProps {
  spinning?: boolean;
  overlay?: boolean;
  label?: ReactNode;
  children?: ReactNode;
  className?: string;
}

function SpinContent({ label }: { label?: ReactNode }) {
  return (
    <div className="ui-spin" role="status" aria-live="polite">
      <div>
        <div className="ui-spinner" aria-hidden="true" />
        {label != null && <div className="ui-spin__text">{label}</div>}
      </div>
    </div>
  );
}

export function UiSpin({
  spinning = true,
  overlay = false,
  label,
  children,
  className
}: UiSpinProps) {
  const hasChildren = children !== undefined && children !== null;
  const overlayMode = overlay || hasChildren;

  if (overlayMode) {
    return (
      <div
        className={cx(
          'ui-spin',
          'ui-spin--overlay',
          !hasChildren && 'ui-spin--standalone',
          className
        )}
        aria-busy={spinning}
      >
        {children}
        {spinning && (
          <div className="ui-spin__overlay">
            <SpinContent label={label} />
          </div>
        )}
      </div>
    );
  }

  if (!spinning) return null;

  return (
    <div
      className={cx('ui-spin', 'ui-spin--standalone', className)}
      aria-busy="true"
    >
      <SpinContent label={label} />
    </div>
  );
}
