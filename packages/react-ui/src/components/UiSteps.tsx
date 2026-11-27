import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../utils.js';

export interface UiStepItem {
  title: ReactNode;
  description?: ReactNode;
}

export type UiStepStatus = 'complete' | 'current' | 'pending';

export interface UiStepsProps {
  items: UiStepItem[];
  current?: number;
  className?: string;
}

export function UiSteps({ items, current = 1, className }: UiStepsProps) {
  return (
    <ol className={cx('ui-steps', className)}>
      {items.map((item, index) => {
        const step = index + 1;
        const status: UiStepStatus = step < current ? 'complete' : step === current ? 'current' : 'pending';

        return (
          <li
            key={index}
            className="ui-step"
            data-status={status}
            aria-current={status === 'current' ? 'step' : undefined}
          >
            <span className="ui-step__index" aria-hidden="true">
              {status === 'complete' ? <Check size={14} strokeWidth={2.5} /> : step}
            </span>
            <span className="ui-step__content">
              <span className="ui-step__title">{item.title}</span>
              {item.description !== undefined && item.description !== null && (
                <span className="ui-step__description">{item.description}</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default UiSteps;
