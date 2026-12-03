import { ChevronRight } from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';
import { cx, useControllableState } from '../utils.js';

export interface UiCollapseItem {
  key: string;
  title: ReactNode;
  label?: ReactNode;
  children: ReactNode;
  disabled?: boolean;
  showArrow?: boolean;
  extra?: ReactNode;
  destroyInactive?: boolean;
}

export interface UiCollapseProps {
  items: readonly UiCollapseItem[];
  activeKey?: string | string[];
  defaultActiveKey?: string | string[];
  onChange?: (keys: string[]) => void;
  accordion?: boolean;
  bordered?: boolean;
  ghost?: boolean;
  destroyInactive?: boolean;
  ariaLabel?: string;
  className?: string;
}

function normalizeKeys(value: string | string[] | undefined): string[] {
  const keys = value === undefined ? [] : Array.isArray(value) ? value : [value];
  return [...new Set(keys)];
}

export function UiCollapse({
  items,
  activeKey,
  defaultActiveKey,
  onChange,
  accordion = false,
  bordered = true,
  ghost = false,
  destroyInactive = false,
  ariaLabel,
  className
}: UiCollapseProps) {
  const instanceId = useId();
  const [currentKeys, setActiveKeys] = useControllableState<string[]>({
    value: activeKey === undefined ? undefined : normalizeKeys(activeKey),
    defaultValue: normalizeKeys(defaultActiveKey),
    onChange
  });
  const activeKeys = accordion ? currentKeys.slice(0, 1) : currentKeys;

  function toggleItem(key: string) {
    const expanded = activeKeys.includes(key);
    const nextKeys = accordion
      ? expanded ? [] : [key]
      : expanded
        ? activeKeys.filter((active) => active !== key)
        : [...activeKeys, key];
    setActiveKeys(nextKeys);
  }

  return (
    <div
      className={cx(
        'ui-collapse',
        bordered && 'ui-collapse--bordered',
        ghost && 'ui-collapse--ghost',
        accordion && 'ui-collapse--accordion',
        className
      )}
      role="group"
      aria-label={ariaLabel}
    >
      {items.map((item, index) => {
        const expanded = activeKeys.includes(item.key);
        const triggerId = `${instanceId}-trigger-${index}`;
        const panelId = `${instanceId}-panel-${index}`;
        const showArrow = item.showArrow ?? true;
        const destroy = item.destroyInactive ?? destroyInactive;

        return (
          <div
            key={item.key}
            className={cx(
              'ui-collapse__item',
              expanded && 'ui-collapse__item--active',
              item.disabled && 'ui-collapse__item--disabled'
            )}
          >
            <button
              id={triggerId}
              type="button"
              className="ui-collapse__trigger"
              disabled={item.disabled}
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => toggleItem(item.key)}
            >
              <span className="ui-collapse__title">{item.title}</span>
              {item.label !== undefined && item.label !== null && (
                <span className="ui-collapse__label">{item.label}</span>
              )}
              {showArrow && (
                <span className="ui-collapse__arrow" aria-hidden="true">
                  <ChevronRight size={16} />
                </span>
              )}
            </button>
            {item.extra !== undefined && item.extra !== null && (
              <div className="ui-collapse__extra">{item.extra}</div>
            )}
            <div
              id={panelId}
              className="ui-collapse__panel"
              role="region"
              aria-labelledby={triggerId}
              hidden={!expanded}
            >
              {(!destroy || expanded) && item.children}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default UiCollapse;
