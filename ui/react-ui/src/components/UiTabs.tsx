import { useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { cx, useControllableState } from '../utils.js';

export interface UiTabItem {
  key: string;
  title: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
}

export interface UiTabsProps {
  items: UiTabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  stretch?: boolean;
  children?: ReactNode | ((activeKey: string) => ReactNode);
  className?: string;
}

export function UiTabs({
  items,
  value,
  defaultValue,
  onValueChange,
  stretch = false,
  children,
  className
}: UiTabsProps) {
  const instanceId = useId();
  const firstEnabledKey = items.find((item) => !item.disabled)?.key ?? '';
  const [activeKey, setActiveKey] = useControllableState<string>({
    value,
    defaultValue: defaultValue ?? firstEnabledKey,
    onChange: onValueChange
  });
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeItem = items.find((item) => item.key === activeKey);
  const firstEnabledIndex = items.findIndex((item) => !item.disabled);
  const panelId = `${instanceId}-panel`;

  function select(item: UiTabItem) {
    if (!item.disabled) setActiveKey(item.key);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();

    const enabledItems = items
      .map((item, itemIndex) => ({ item, itemIndex }))
      .filter(({ item }) => !item.disabled);
    if (enabledItems.length === 0) return;

    const currentIndex = enabledItems.findIndex(({ itemIndex }) => itemIndex === index);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowLeft') {
      nextIndex = currentIndex < 0 ? enabledItems.length - 1 : (currentIndex - 1 + enabledItems.length) % enabledItems.length;
    } else if (event.key === 'ArrowRight') {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % enabledItems.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else {
      nextIndex = enabledItems.length - 1;
    }

    const target = enabledItems[nextIndex];
    if (!target) return;
    select(target.item);
    tabRefs.current[target.itemIndex]?.focus();
  }

  return (
    <div className={cx('ui-tabs', stretch && 'ui-tabs--stretch', className)}>
      <div className="ui-tabs__list" role="tablist" aria-orientation="horizontal">
        {items.map((item, index) => {
          const selected = item.key === activeKey;
          const tabId = `${instanceId}-tab-${index}`;
          const tabbable = selected || (!activeItem && index === firstEnabledIndex);

          return (
            <button
              key={item.key}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              className="ui-tab"
              role="tab"
              id={tabId}
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={item.disabled ? -1 : tabbable ? 0 : -1}
              disabled={item.disabled}
              onClick={() => select(item)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              <span>{item.title}</span>
              {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
                <span className="ui-tab__badge">{item.badge}</span>
              )}
            </button>
          );
        })}
      </div>
      {activeItem && (
        <div
          className="ui-tabs__panel"
          role="tabpanel"
          id={panelId}
          aria-labelledby={`${instanceId}-tab-${items.indexOf(activeItem)}`}
          tabIndex={0}
        >
          {typeof children === 'function' ? children(activeKey) : children}
        </div>
      )}
    </div>
  );
}

export default UiTabs;
