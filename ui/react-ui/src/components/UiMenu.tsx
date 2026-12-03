import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { ChevronRight } from 'lucide-react';
import {
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode, Ref } from 'react';
import { cx, Portal, useControllableState } from '../utils.js';

export type UiMenuMode = 'inline' | 'vertical' | 'horizontal';

export interface UiMenuItem {
  key: string;
  label?: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
  danger?: boolean;
  divider?: boolean;
  badge?: ReactNode;
  children?: UiMenuItem[];
}

export interface UiMenuProps {
  items: readonly UiMenuItem[];
  mode?: UiMenuMode;
  selectedKey?: string;
  defaultSelectedKey?: string;
  onSelect?: (item: UiMenuItem) => void;
  openKeys?: string[];
  defaultOpenKeys?: string[];
  onOpenChange?: (keys: string[]) => void;
  collapsed?: boolean;
  ariaLabel?: string;
  className?: string;
}

interface MenuContextValue {
  instanceId: string;
  mode: UiMenuMode;
  collapsed: boolean;
  selectedKey?: string;
  expandedKeys: string[];
  focusedKey?: string;
  toggleOpen: (key: string) => void;
  openSubmenu: (key: string) => void;
  closeSubmenu: (key: string) => void;
  focusItem: (key: string) => void;
  focusKey: (key: string) => void;
  registerTrigger: (key: string, element: HTMLButtonElement | null) => void;
  registerPopup: (key: string, element: HTMLUListElement | null) => void;
  selectItem: (item: UiMenuItem) => void;
  handleKeyDown: (
    event: KeyboardEvent<HTMLButtonElement>,
    item: UiMenuItem,
    siblings: readonly UiMenuItem[],
    parentKey: string | undefined
  ) => void;
}

const MenuContext = createContext<MenuContextValue | null>(null);
const SUBMENU_MIDDLEWARE = [offset(6), flip(), shift({ padding: 8 })];

function useMenuContext() {
  const context = useContext(MenuContext);
  if (!context) throw new Error('UiMenu subcomponents must be rendered inside UiMenu');
  return context;
}

function getText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number' || typeof node === 'bigint') {
    return String(node);
  }
  if (Array.isArray(node)) return node.map(getText).join(' ');
  if (isValidElement<{ children?: ReactNode }>(node)) return getText(node.props.children);
  if (typeof node === 'object' && Symbol.iterator in node) {
    return Array.from(node as Iterable<ReactNode>).map(getText).join(' ');
  }
  return '';
}

function collectSubmenuKeys(items: readonly UiMenuItem[], keys = new Set<string>()) {
  for (const item of items) {
    if (item.divider) continue;
    if (item.children?.length) {
      keys.add(item.key);
      collectSubmenuKeys(item.children, keys);
    }
  }
  return keys;
}

function enabledItems(items: readonly UiMenuItem[]) {
  return items.filter((item) => !item.disabled && !item.divider);
}

function MenuList({
  items,
  depth,
  parentKey,
  parentPath = [],
  id,
  popup = false,
  style,
  listRef
}: {
  items: readonly UiMenuItem[];
  depth: number;
  parentKey?: string;
  parentPath?: string[];
  id?: string;
  popup?: boolean;
  style?: CSSProperties;
  listRef?: Ref<HTMLUListElement>;
}) {
  const { mode } = useMenuContext();

  return (
    <ul
      ref={listRef}
      id={id}
      className={cx('ui-menu__list', popup && 'ui-menu__popup')}
      role="menu"
      aria-orientation={mode === 'horizontal' && depth === 0 ? 'horizontal' : 'vertical'}
      style={style}
    >
      {items.map((item) => (
        <MenuNode
          key={item.key}
          item={item}
          siblings={items}
          depth={depth}
          parentKey={parentKey}
          path={[...parentPath, item.key]}
        />
      ))}
    </ul>
  );
}

function MenuNode({
  item,
  siblings,
  depth,
  parentKey,
  path
}: {
  item: UiMenuItem;
  siblings: readonly UiMenuItem[];
  depth: number;
  parentKey?: string;
  path: string[];
}) {
  const {
    instanceId,
    mode,
    collapsed,
    selectedKey,
    expandedKeys,
    focusedKey,
    toggleOpen,
    openSubmenu,
    registerTrigger,
    registerPopup,
    selectItem,
    focusKey,
    handleKeyDown
  } = useMenuContext();
  const hasChildren = !item.divider && Boolean(item.children?.length);
  const expanded = hasChildren && !item.disabled && expandedKeys.includes(item.key);
  const selected = !item.divider && !hasChildren && item.key === selectedKey;
  const label = getText(item.label);
  const collapsedName = label || (item.label === undefined || item.label === null ? item.key : undefined);
  const itemId = `${instanceId}-item-${path.map(encodeURIComponent).join('-')}`;
  const submenuId = `${itemId}-submenu`;
  const available = enabledItems(siblings);
  const focusedSibling = available.find((sibling) => sibling.key === focusedKey);
  const selectedSibling = available.find((sibling) => sibling.key === selectedKey);
  const tabbableKey = focusedSibling?.key ?? selectedSibling?.key ?? available[0]?.key;
  const { refs, floatingStyles } = useFloating({
    open: expanded && mode !== 'inline',
    placement: mode === 'horizontal' && depth === 0 ? 'bottom-start' : 'right-start',
    strategy: 'fixed',
    middleware: SUBMENU_MIDDLEWARE,
    whileElementsMounted: autoUpdate
  });

  if (item.divider) {
    return <li key={item.key} className="ui-menu__divider" role="separator" />;
  }

  const nestedList = expanded && item.children ? (
    <MenuList
      items={item.children}
      depth={depth + 1}
      parentKey={item.key}
      parentPath={path}
      id={submenuId}
      popup={mode !== 'inline'}
      style={mode === 'inline' ? undefined : floatingStyles}
      listRef={
        mode === 'inline'
          ? undefined
          : (element) => {
              registerPopup(item.key, element);
              refs.setFloating(element);
            }
      }
    />
  ) : null;

  return (
    <li
      className={cx(
        'ui-menu__item',
        hasChildren && 'ui-menu__submenu',
        selected && 'ui-menu__item--selected',
        item.danger && 'ui-menu__item--danger',
        item.disabled && 'ui-menu__item--disabled'
      )}
    >
      <button
        ref={(element) => {
          registerTrigger(item.key, element);
          refs.setReference(element);
        }}
        id={itemId}
        type="button"
        role="menuitem"
        className="ui-menu__trigger"
        disabled={item.disabled}
        tabIndex={item.disabled ? -1 : item.key === tabbableKey ? 0 : -1}
        aria-current={selected ? 'page' : undefined}
        aria-label={collapsed ? collapsedName : undefined}
        aria-haspopup={hasChildren ? 'menu' : undefined}
        aria-expanded={hasChildren ? expanded : undefined}
        aria-controls={hasChildren && expanded ? submenuId : undefined}
        onFocus={() => focusKey(item.key)}
        onClick={() => {
          if (item.disabled) return;
          focusKey(item.key);
          if (hasChildren) toggleOpen(item.key);
          else selectItem(item);
        }}
        onKeyDown={(event) => handleKeyDown(event, item, siblings, parentKey)}
        onMouseEnter={() => {
          if (hasChildren && !item.disabled && mode !== 'inline') openSubmenu(item.key);
        }}
      >
        {item.icon !== undefined && item.icon !== null && (
          <span className="ui-menu__icon" aria-hidden="true">
            {item.icon}
          </span>
        )}
        <span className="ui-menu__label">{item.label}</span>
        {collapsed && item.label !== undefined && item.label !== null && (
          <span className="ui-sr-only">{item.label}</span>
        )}
        {item.badge !== undefined && item.badge !== null && (
          <span className="ui-menu__badge">{item.badge}</span>
        )}
        {hasChildren && (
          <span className="ui-menu__arrow" aria-hidden="true">
            <ChevronRight size={14} />
          </span>
        )}
      </button>
      {mode === 'inline' ? nestedList : expanded ? <Portal>{nestedList}</Portal> : null}
    </li>
  );
}

export function UiMenu({
  items,
  mode = 'inline',
  selectedKey,
  defaultSelectedKey,
  onSelect,
  openKeys,
  defaultOpenKeys = [],
  onOpenChange,
  collapsed = false,
  ariaLabel,
  className
}: UiMenuProps) {
  const instanceId = useId();
  const navRef = useRef<HTMLElement | null>(null);
  const triggerRefs = useRef(new Map<string, HTMLButtonElement>());
  const popupRefs = useRef(new Map<string, HTMLUListElement>());
  const pendingFocusRef = useRef<string | null>(null);
  const [focusedKey, setFocusedKey] = useState<string>();
  const validSubmenuKeys = useMemo(() => collectSubmenuKeys(items), [items]);
  const [currentSelectedKey, setSelectedKey] = useControllableState<string | undefined>({
    value: selectedKey,
    defaultValue: defaultSelectedKey
  });
  const [currentOpenKeys, setOpenKeys] = useControllableState<string[]>({
    value: openKeys,
    defaultValue: defaultOpenKeys,
    onChange: onOpenChange
  });
  const expandedKeys = useMemo(
    () => [...new Set(currentOpenKeys)].filter((key) => validSubmenuKeys.has(key)),
    [currentOpenKeys, validSubmenuKeys]
  );

  const updateOpenKeys = useCallback(
    (keys: string[]) => {
      setOpenKeys([...new Set(keys)].filter((key) => validSubmenuKeys.has(key)));
    },
    [setOpenKeys, validSubmenuKeys]
  );

  const focusItem = useCallback((key: string) => {
    setFocusedKey(key);
    const element = triggerRefs.current.get(key);
    if (element?.isConnected) element.focus();
    else pendingFocusRef.current = key;
  }, []);

  const registerTrigger = useCallback((key: string, element: HTMLButtonElement | null) => {
    if (element) triggerRefs.current.set(key, element);
    else triggerRefs.current.delete(key);
  }, []);

  const registerPopup = useCallback((key: string, element: HTMLUListElement | null) => {
    if (element) popupRefs.current.set(key, element);
    else popupRefs.current.delete(key);
  }, []);

  const openSubmenu = useCallback(
    (key: string) => {
      if (!validSubmenuKeys.has(key) || expandedKeys.includes(key)) return;
      updateOpenKeys([...expandedKeys, key]);
    },
    [expandedKeys, updateOpenKeys, validSubmenuKeys]
  );

  const toggleOpen = useCallback(
    (key: string) => {
      if (!validSubmenuKeys.has(key)) return;
      updateOpenKeys(
        expandedKeys.includes(key)
          ? expandedKeys.filter((openKey) => openKey !== key)
          : [...expandedKeys, key]
      );
    },
    [expandedKeys, updateOpenKeys, validSubmenuKeys]
  );

  const closeSubmenu = useCallback(
    (key: string) => {
      updateOpenKeys(expandedKeys.filter((openKey) => openKey !== key));
      focusItem(key);
    },
    [expandedKeys, focusItem, updateOpenKeys]
  );

  useEffect(() => {
    const key = pendingFocusRef.current;
    if (!key) return;
    const element = triggerRefs.current.get(key);
    if (!element) return;
    pendingFocusRef.current = null;
    element.focus();
    setFocusedKey(key);
  }, [expandedKeys, items, mode]);

  useEffect(() => {
    if (mode === 'inline' || expandedKeys.length === 0) return;

    function handleOutsidePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (navRef.current?.contains(target)) return;
      for (const popup of popupRefs.current.values()) {
        if (popup.contains(target)) return;
      }
      setFocusedKey(undefined);
      updateOpenKeys([]);
    }

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [expandedKeys, mode, updateOpenKeys]);

  function moveFocus(
    event: KeyboardEvent<HTMLButtonElement>,
    siblings: readonly UiMenuItem[],
    direction: number,
    edge?: 'Home' | 'End'
  ) {
    const available = enabledItems(siblings);
    if (available.length === 0) return;
    const resolvedIndex = available.findIndex(
      (sibling) => triggerRefs.current.get(sibling.key) === event.currentTarget
    );
    const nextIndex = edge === 'Home' ? 0 : edge === 'End' ? available.length - 1 :
      resolvedIndex < 0 ? (direction > 0 ? 0 : available.length - 1) :
        (resolvedIndex + direction + available.length) % available.length;
    const target = available[nextIndex];
    if (target) focusItem(target.key);
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    item: UiMenuItem,
    siblings: readonly UiMenuItem[],
    parentKey: string | undefined
  ) {
    if (event.defaultPrevented || item.disabled) return;
    const hasChildren = !item.divider && Boolean(item.children?.length);

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (hasChildren) closeSubmenu(item.key);
      else if (parentKey) closeSubmenu(parentKey);
      return;
    }

    if (
      (event.key === 'ArrowRight' ||
        (event.key === 'ArrowDown' && mode === 'horizontal' && !parentKey)) &&
      hasChildren
    ) {
      event.preventDefault();
      event.stopPropagation();
      openSubmenu(item.key);
      const firstChild = item.children ? enabledItems(item.children)[0] : undefined;
      if (firstChild) focusItem(firstChild.key);
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      event.stopPropagation();
      if (hasChildren) closeSubmenu(item.key);
      else if (parentKey) closeSubmenu(parentKey);
      else if (mode === 'horizontal') moveFocus(event, siblings, -1);
      return;
    }

    if (event.key === 'ArrowRight' && !hasChildren && !parentKey && mode === 'horizontal') {
      event.preventDefault();
      moveFocus(event, siblings, 1);
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      moveFocus(event, siblings, event.key === 'ArrowDown' ? 1 : -1);
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      moveFocus(event, siblings, 0, event.key);
    }
  }

  function selectItem(item: UiMenuItem) {
    if (item.disabled || item.divider || item.children?.length) return;
    setSelectedKey(item.key);
    onSelect?.(item);
  }

  const context: MenuContextValue = {
    instanceId,
    mode,
    collapsed,
    selectedKey: currentSelectedKey,
    expandedKeys,
    focusedKey,
    toggleOpen,
    openSubmenu,
    closeSubmenu,
    focusItem,
    focusKey: setFocusedKey,
    registerTrigger,
    registerPopup,
    selectItem,
    handleKeyDown
  };

  return (
    <MenuContext.Provider value={context}>
      <nav
        ref={navRef}
        className={cx('ui-menu', `ui-menu--${mode}`, collapsed && 'ui-menu--collapsed', className)}
        aria-label={ariaLabel}
      >
        <MenuList items={items} depth={0} />
      </nav>
    </MenuContext.Provider>
  );
}

export default UiMenu;
