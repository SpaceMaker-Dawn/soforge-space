import { useId } from 'react';
import type { ReactNode } from 'react';
import { clamp, cx } from '../utils.js';

export type UiProgressTone = 'default' | 'success' | 'warning' | 'danger';

export interface UiProgressProps {
  percent?: number;
  tone?: UiProgressTone;
  showValue?: boolean;
  label?: ReactNode;
  className?: string;
}

export function UiProgress({
  percent,
  tone = 'default',
  showValue = false,
  label,
  className
}: UiProgressProps) {
  const labelId = useId();
  const indeterminate = percent === undefined;
  const value = indeterminate ? 0 : clamp(Number.isNaN(percent) ? 0 : percent, 0, 100);

  return (
    <div
      className={cx(
        'ui-progress',
        indeterminate && 'ui-progress--indeterminate',
        tone !== 'default' && `ui-progress--${tone}`,
        className
      )}
      role="progressbar"
      aria-labelledby={label != null ? labelId : undefined}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : value}
    >
      {label != null && <span id={labelId} className="ui-progress__label">{label}</span>}
      <div className="ui-progress__track">
        <div
          className="ui-progress__bar"
          style={indeterminate ? undefined : { width: `${value}%` }}
        />
      </div>
      {showValue && (
        <span className="ui-progress__value">
          {indeterminate ? '…' : `${value}%`}
        </span>
      )}
    </div>
  );
}
