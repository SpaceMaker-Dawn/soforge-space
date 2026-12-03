import type { ReactNode } from 'react';
import { cx, useControllableState } from '../utils.js';

export interface UiMobileNavItem {
  key: string;
  label: ReactNode;
  icon: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
}

export interface UiMobileNavProps {
  items: UiMobileNavItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  fixed?: boolean;
  className?: string;
}

export function UiMobileNav({
  items,
  value,
  defaultValue,
  onValueChange,
  fixed = true,
  className
}: UiMobileNavProps) {
  const firstEnabledKey = items.find((item) => !item.disabled)?.key ?? '';
  const [activeKey, setActiveKey] = useControllableState<string>({
    value,
    defaultValue: defaultValue ?? firstEnabledKey,
    onChange: onValueChange
  });

  return (
    <nav
      className={cx('ui-mobile-nav', className)}
      aria-label="移动导航"
      style={fixed ? undefined : { position: 'static' }}
    >
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            className="ui-mobile-nav__item"
            aria-current={active ? 'page' : undefined}
            disabled={item.disabled}
            onClick={() => {
              if (!item.disabled) setActiveKey(item.key);
            }}
          >
            <span aria-hidden="true">{item.icon}</span>
            <span>{item.label}</span>
            {item.badge !== undefined && item.badge !== null && item.badge !== '' && (
              <span className="ui-mobile-nav__badge">{item.badge}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

export default UiMobileNav;
