import {
  cloneElement,
  Fragment,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState
} from 'react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { Check } from 'lucide-react';
import { cx, Portal } from '../utils.js';

export interface UiDropdownItem {
  key: string;
  label?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  divider?: boolean;
  checked?: boolean;
}

export type UiDropdownPlacement =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-start'
  | 'top-end'
  | 'bottom-start'
  | 'bottom-end'
  | 'left-start'
  | 'left-end'
  | 'right-start'
  | 'right-end';

export interface UiDropdownProps {
  items: UiDropdownItem[];
  value?: string;
  onSelect?: (item: UiDropdownItem) => void;
  placement?: UiDropdownPlacement;
  trigger?: 'click' | 'hover';
  disabled?: boolean;
  label?: ReactNode;
  children?: ReactNode;
  className?: string;
}

interface TriggerProps {
  'aria-haspopup'?: 'menu';
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
  'aria-disabled'?: boolean | 'true' | 'false';
  disabled?: boolean;
}

const FLOATING_MIDDLEWARE = [offset(6), flip(), shift({ padding: 8 })];
const MENU_KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];

export function UiDropdown({
  items,
  value,
  onSelect,
  placement = 'bottom-start',
  trigger = 'click',
  disabled = false,
  label,
  children,
  className
}: UiDropdownProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const childTrigger =
    isValidElement<TriggerProps>(children) && children.type !== Fragment ? children : null;
  const isDisabled =
    disabled ||
    childTrigger?.props.disabled === true ||
    childTrigger?.props['aria-disabled'] === true ||
    childTrigger?.props['aria-disabled'] === 'true';
  const menuLabel =
    typeof label === 'string'
      ? label
      : typeof children === 'string'
        ? children
        : '菜单';

  const { refs, floatingStyles } = useFloating({
    open,
    onOpenChange: setOpen,
    placement,
    strategy: 'fixed',
    middleware: FLOATING_MIDDLEWARE,
    whileElementsMounted: autoUpdate
  });

  function clearCloseTimer() {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function openMenu() {
    if (isDisabled || open) return;
    clearCloseTimer();
    setOpen(true);
  }

  function restoreTriggerFocus() {
    const target =
      triggerRef.current?.querySelector<HTMLElement>(
        'button:not(:disabled), a[href], [role="button"], [tabindex]:not([tabindex="-1"])'
      ) ?? triggerRef.current;
    target?.focus();
  }

  function closeMenu(restoreFocus = false) {
    clearCloseTimer();
    setOpen(false);
    if (restoreFocus) restoreTriggerFocus();
  }

  function scheduleHoverClose() {
    if (trigger !== 'hover' || !open) return;
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => closeMenu(true), 120);
  }

  function choose(item: UiDropdownItem) {
    if (item.disabled || item.divider) return;
    onSelect?.(item);
    closeMenu(true);
  }

  function handleTriggerClick(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented) return;
    if (isDisabled) {
      event.preventDefault();
      return;
    }
    if (open) closeMenu(true);
    else openMenu();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.defaultPrevented || isDisabled) return;
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (!open && (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      openMenu();
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (!MENU_KEYS.includes(event.key)) return;
    event.preventDefault();

    const enabledItems = items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => !item.disabled && !item.divider);
    if (enabledItems.length === 0) return;

    const currentIndex = enabledItems.findIndex(
      ({ index }) => itemRefs.current[index] === document.activeElement
    );
    let nextIndex = currentIndex;
    if (event.key === 'ArrowDown') {
      nextIndex = currentIndex < 0 ? 0 : (currentIndex + 1) % enabledItems.length;
    } else if (event.key === 'ArrowUp') {
      nextIndex = currentIndex < 0 ? enabledItems.length - 1 : (currentIndex - 1 + enabledItems.length) % enabledItems.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else {
      nextIndex = enabledItems.length - 1;
    }

    const target = enabledItems[nextIndex];
    if (target) itemRefs.current[target.index]?.focus();
  }

  useEffect(() => {
    if (isDisabled) setOpen(false);
  }, [isDisabled]);

  useEffect(() => {
    if (!open) return;
    const firstItem = itemRefs.current.find(
      (element): element is HTMLButtonElement => element !== null
    );
    firstItem?.focus();

    function handleOutsidePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      clearCloseTimer();
      setOpen(false);
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [open]);

  useEffect(() => clearCloseTimer, []);

  const triggerA11yProps: TriggerProps = {
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    'aria-disabled': isDisabled || undefined
  };

  let triggerElement: ReactNode;
  if (childTrigger) {
    const nativeDisabledProps =
      typeof childTrigger.type === 'string' && childTrigger.type === 'button'
        ? { disabled: isDisabled }
        : 'disabled' in childTrigger.props
          ? { disabled: isDisabled }
          : {};
    triggerElement = cloneElement(childTrigger, {
      ...triggerA11yProps,
      ...nativeDisabledProps
    });
  } else if (children !== undefined && children !== null) {
    triggerElement = (
      <span role="button" tabIndex={isDisabled ? -1 : 0} {...triggerA11yProps}>
        {children}
      </span>
    );
  } else {
    triggerElement = (
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={isDisabled}
        {...triggerA11yProps}
      >
        {label ?? '菜单'}
      </button>
    );
  }

  return (
    <>
      <div
        ref={(element) => {
          triggerRef.current = element;
          refs.setReference(element);
        }}
        className={cx('ui-dropdown', className)}
        tabIndex={-1}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        onMouseEnter={() => {
          if (trigger === 'hover') openMenu();
        }}
        onMouseLeave={scheduleHoverClose}
      >
        {triggerElement}
      </div>
      {open && (
        <Portal>
          <div
            ref={(element) => {
              menuRef.current = element;
              refs.setFloating(element);
            }}
            className={cx('ui-dropdown__menu', 'ui-popover')}
            style={floatingStyles}
            role="menu"
            aria-label={menuLabel}
            tabIndex={-1}
            onKeyDown={handleMenuKeyDown}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleHoverClose}
          >
            {items.map((item, index) => {
              if (item.divider) {
                return <div key={item.key} className="ui-dropdown__divider" role="separator" />;
              }

              const checkbox = item.checked !== undefined;
              const showCheck = item.checked === true || (!checkbox && item.key === value);
              return (
                <button
                  key={item.key}
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  type="button"
                  className={cx('ui-dropdown__item', item.danger && 'ui-dropdown__item--danger')}
                  role={checkbox ? 'menuitemcheckbox' : 'menuitem'}
                  aria-checked={checkbox ? item.checked : undefined}
                  disabled={item.disabled}
                  onClick={() => choose(item)}
                >
                  {item.icon !== undefined && item.icon !== null && (
                    <span aria-hidden="true">{item.icon}</span>
                  )}
                  <span className="ui-dropdown__label">
                    {item.label}
                    {item.description !== undefined && item.description !== null && (
                      <>
                        <br />
                        <span className="ui-dropdown__description">{item.description}</span>
                      </>
                    )}
                  </span>
                  {showCheck && <Check className="ui-dropdown__check" size={14} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </Portal>
      )}
    </>
  );
}

export default UiDropdown;
