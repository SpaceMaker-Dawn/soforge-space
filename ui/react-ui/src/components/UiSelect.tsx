import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from 'react';
import { isValidElement } from 'react';
import type {
  AriaAttributes,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode
} from 'react';
import {
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions
} from '@floating-ui/react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cx, Portal, useControllableState } from '../utils.js';

export type UiSelectValue = string | number | null;

export interface UiSelectOption {
  label: ReactNode;
  value: UiSelectValue;
  description?: ReactNode;
  disabled?: boolean;
}

/**
 * 1089 第四批（B3，已授权跨包修）：白名单里补 `aria-label`，透传到下拉触发器
 * （`role="combobox"` 的按钮）。可选 prop、只增不改既有语义：不传时行为与此前完全一致，
 * 可访问名仍由可见值文本推导；传了则由调用方命名（芯片类控件的可见文本只有当前值，
 * 缺少「这是什么」）。其余未列出的 aria/原生属性仍不透传，避免把根节点结构变成隐式契约。
 */
export interface UiSelectProps
  extends Pick<
    AriaAttributes,
    'aria-describedby' | 'aria-invalid' | 'aria-label'
  > {
  options: UiSelectOption[];
  value?: UiSelectValue;
  defaultValue?: UiSelectValue;
  onValueChange?: (value: UiSelectValue) => void;
  searchable?: boolean;
  clearable?: boolean;
  invalid?: boolean;
  error?: ReactNode;
  disabled?: boolean;
  size?: 'small' | 'default' | 'large';
  placeholder?: string;
  name?: string;
  id?: string;
  className?: string;
  renderValue?: (option: UiSelectOption) => ReactNode;
  onChange?: (value: UiSelectValue) => void;
}

function getSearchText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (
    typeof node === 'string' ||
    typeof node === 'number' ||
    typeof node === 'bigint'
  ) {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(getSearchText).join(' ');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return getSearchText(node.props.children);
  }
  if (typeof node === 'object' && Symbol.iterator in node) {
    return Array.from(node as Iterable<ReactNode>).map(getSearchText).join(' ');
  }
  return '';
}

function filterOptions(options: UiSelectOption[], query: string) {
  const keyword = query.trim().toLowerCase();
  if (!keyword) return options;
  return options.filter((option) => {
    const label = getSearchText(option.label).toLowerCase();
    const description = getSearchText(option.description).toLowerCase();
    return label.includes(keyword) || description.includes(keyword);
  });
}

function firstEnabledIndex(options: UiSelectOption[], fromEnd = false) {
  if (fromEnd) {
    for (let index = options.length - 1; index >= 0; index -= 1) {
      if (!options[index].disabled) return index;
    }
    return -1;
  }
  return options.findIndex((option) => !option.disabled);
}

export function UiSelect({
  options,
  value,
  defaultValue = null,
  onValueChange,
  searchable = false,
  clearable = false,
  invalid = false,
  error,
  disabled = false,
  size = 'default',
  placeholder = '请选择',
  name,
  id,
  className,
  renderValue,
  onChange,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  'aria-label': ariaLabel
}: UiSelectProps) {
  const autoId = useId();
  const selectId = id ?? `ui-select-${autoId}`;
  const menuId = `${selectId}-listbox`;
  const errorId = `${selectId}-error`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const focusTimerRef = useRef<number | null>(null);

  const handleValueChange = useCallback(
    (nextValue: UiSelectValue) => {
      onValueChange?.(nextValue);
      onChange?.(nextValue);
    },
    [onChange, onValueChange]
  );
  const [selectedValue, setSelectedValue] = useControllableState<UiSelectValue>({
    value,
    defaultValue,
    onChange: handleValueChange
  });

  const focusTrigger = useCallback((defer = false) => {
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    const focus = () => triggerRef.current?.focus();
    if (defer && typeof window !== 'undefined') {
      focusTimerRef.current = window.setTimeout(() => {
        focusTimerRef.current = null;
        focus();
      }, 0);
    } else {
      focus();
    }
  }, []);

  const closeMenu = useCallback(
    (restoreFocus = true, deferFocus = false) => {
      setOpen(false);
      if (restoreFocus) focusTrigger(deferFocus);
    },
    [focusTrigger]
  );

  const openMenu = useCallback(
    (preferLast = false) => {
      if (disabled) return;
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      const selectedIndex = options.findIndex(
        (option) => option.value === selectedValue && !option.disabled
      );
      setQuery('');
      setActiveIndex(
        selectedIndex >= 0
          ? selectedIndex
          : firstEnabledIndex(options, preferLast)
      );
      setOpen(true);
    },
    [disabled, options, selectedValue]
  );

  const handleOpenChange = useCallback(
    (nextOpen: boolean, _event?: Event, reason?: string) => {
      if (nextOpen) {
        openMenu();
      } else {
        closeMenu(true, reason === 'outside-press');
      }
    },
    [closeMenu, openMenu]
  );

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: handleOpenChange,
    placement: 'bottom-start',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate
  });
  const dismiss = useDismiss(context, {
    outsidePress: (event) =>
      !(event.target instanceof Node && rootRef.current?.contains(event.target))
  });
  const { getFloatingProps } = useInteractions([dismiss]);

  const setTriggerRef = useCallback(
    (node: HTMLButtonElement | null) => {
      triggerRef.current = node;
      refs.setReference(node);
    },
    [refs]
  );
  const setMenuRef = useCallback(
    (node: HTMLDivElement | null) => {
      menuRef.current = node;
      refs.setFloating(node);
    },
    [refs]
  );

  const selectedOption = useMemo(
    () => options.find((option) => option.value === selectedValue) ?? null,
    [options, selectedValue]
  );
  const filteredOptions = useMemo(
    () => filterOptions(options, query),
    [options, query]
  );
  const activeOption =
    open && activeIndex >= 0 ? filteredOptions[activeIndex] : undefined;
  const activeDescendant =
    activeOption && !activeOption.disabled
      ? `${selectId}-option-${activeIndex}`
      : undefined;
  const isPlaceholder = selectedOption === null && selectedValue === null;
  const displayValue = selectedOption
    ? renderValue
      ? renderValue(selectedOption)
      : selectedOption.label
    : selectedValue === null
      ? placeholder
      : String(selectedValue);
  const showClear = clearable && selectedValue !== null && !disabled;
  const hasError = invalid || Boolean(error) || ariaInvalid === true || ariaInvalid === 'true';
  const describedBy =
    [ariaDescribedBy, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (open && searchable) searchRef.current?.focus();
  }, [open, searchable]);

  useEffect(() => {
    if (!open) return;
    if (
      activeIndex < 0 ||
      activeIndex >= filteredOptions.length ||
      filteredOptions[activeIndex]?.disabled
    ) {
      const nextIndex = firstEnabledIndex(filteredOptions);
      if (nextIndex !== activeIndex) setActiveIndex(nextIndex);
    }
  }, [activeIndex, filteredOptions, open]);

  useEffect(() => {
    if (!open || !activeOption) return;
    const menu = menuRef.current;
    const option = menu?.querySelector<HTMLElement>(
      `[data-index="${activeIndex}"]`
    );
    if (!menu || !option) return;
    if (option.offsetTop < menu.scrollTop) {
      menu.scrollTop = option.offsetTop;
    } else if (
      option.offsetTop + option.offsetHeight >
      menu.scrollTop + menu.clientHeight
    ) {
      menu.scrollTop = option.offsetTop + option.offsetHeight - menu.clientHeight;
    }
  }, [activeIndex, activeOption, open]);

  const moveActive = (step: number) => {
    if (!filteredOptions.length) {
      setActiveIndex(-1);
      return;
    }
    let nextIndex = activeIndex < 0 ? (step > 0 ? -1 : 0) : activeIndex;
    for (let attempt = 0; attempt < filteredOptions.length; attempt += 1) {
      nextIndex =
        (nextIndex + step + filteredOptions.length) % filteredOptions.length;
      if (!filteredOptions[nextIndex].disabled) {
        setActiveIndex(nextIndex);
        return;
      }
    }
    setActiveIndex(-1);
  };

  const chooseOption = (option: UiSelectOption) => {
    if (option.disabled) return;
    setSelectedValue(option.value);
    closeMenu(true);
  };

  const chooseActive = () => {
    if (activeOption) chooseOption(activeOption);
  };

  const handlePanelKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (!open) return;
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        break;
      case 'ArrowDown':
        event.preventDefault();
        moveActive(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        moveActive(-1);
        break;
      case 'Home':
        if (searchable && event.target === searchRef.current) return;
        event.preventDefault();
        setActiveIndex(firstEnabledIndex(filteredOptions));
        break;
      case 'End':
        if (searchable && event.target === searchRef.current) return;
        event.preventDefault();
        setActiveIndex(firstEnabledIndex(filteredOptions, true));
        break;
      case 'Enter':
        event.preventDefault();
        chooseActive();
        break;
      case ' ':
        if (searchable && event.target === searchRef.current) return;
        event.preventDefault();
        chooseActive();
        break;
      case 'Tab':
        closeMenu(true);
        break;
      default:
        break;
    }
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Home' ||
        event.key === 'End' ||
        event.key === 'Enter' ||
        event.key === ' '
      ) {
        event.preventDefault();
        openMenu(event.key === 'ArrowUp' || event.key === 'End');
      }
      return;
    }
    handlePanelKeyDown(event);
  };

  const clearSelection = () => {
    setSelectedValue(null);
    if (open) closeMenu(true);
    else triggerRef.current?.focus();
  };

  return (
    <div
      ref={rootRef}
      className={cx(
        'ui-select',
        `ui-select--${size}`,
        disabled && 'is-disabled',
        className
      )}
    >
      <input
        type="hidden"
        name={name}
        disabled={disabled}
        value={selectedValue === null ? '' : selectedValue}
        readOnly
      />
      <div className="ui-select__control" style={{ position: 'relative' }}>
      <button
        ref={setTriggerRef}
        id={selectId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        aria-activedescendant={activeDescendant}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        aria-label={ariaLabel}
        disabled={disabled}
        className={cx(
          'ui-control',
          'ui-select__trigger',
          size !== 'default' && `ui-control--${size}`,
          open && 'is-open',
          hasError && 'is-invalid ui-control--invalid',
          disabled && 'is-disabled ui-control--disabled'
        )}
        style={showClear ? { paddingRight: 38 } : undefined}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span
          className={cx(
            'ui-select__value',
            isPlaceholder && 'ui-select__value--placeholder'
          )}
        >
          {displayValue}
        </span>
        <ChevronDown
          className="ui-select__caret"
          size={16}
          aria-hidden="true"
        />
      </button>
      {showClear && (
        <button
          type="button"
          className="ui-control__clear ui-select__clear"
          aria-label="清空选择"
          style={{
            position: 'absolute',
            top: '50%',
            right: 30,
            transform: 'translateY(-50%)'
          }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={clearSelection}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
      </div>
      {error ? (
        <span id={errorId} className="ui-field__error" role="alert">
          {error}
        </span>
      ) : null}
      {open ? (
        <Portal>
          <div
            {...getFloatingProps({ onKeyDown: handlePanelKeyDown })}
            ref={setMenuRef}
            id={menuId}
            role="listbox"
            aria-label="选项"
            className="ui-popover ui-select__menu"
            style={{
              ...floatingStyles,
              minWidth: triggerRef.current?.offsetWidth || undefined,
              maxWidth: 'calc(100vw - 16px)'
            }}
          >
            {searchable ? (
              <div className="ui-control ui-select__search">
                <Search className="ui-control__prefix" size={14} aria-hidden="true" />
                <input
                  ref={searchRef}
                  type="text"
                  className="ui-control__input"
                  aria-label="搜索选项"
                  aria-controls={menuId}
                  aria-activedescendant={activeDescendant}
                  aria-autocomplete="list"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="搜索..."
                  value={query}
                  onChange={(event) => {
                    const nextQuery = event.target.value;
                    setQuery(nextQuery);
                    setActiveIndex(
                      firstEnabledIndex(filterOptions(options, nextQuery))
                    );
                  }}
                />
              </div>
            ) : null}
            {filteredOptions.map((option, index) => {
              const selected = option.value === selectedValue;
              return (
                <button
                  key={`${typeof option.value}-${String(option.value)}-${index}`}
                  id={`${selectId}-option-${index}`}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  disabled={option.disabled}
                  tabIndex={-1}
                  data-index={index}
                  data-active={index === activeIndex}
                  className="ui-option"
                  onMouseEnter={() => {
                    if (!option.disabled) setActiveIndex(index);
                  }}
                  onFocus={() => {
                    if (!option.disabled) setActiveIndex(index);
                  }}
                  onClick={() => chooseOption(option)}
                >
                  <span
                    className="ui-option__body"
                    style={{ display: 'flex', flex: 1, flexDirection: 'column', minWidth: 0 }}
                  >
                    <span className="ui-option__label">{option.label}</span>
                    {option.description !== undefined &&
                    option.description !== null &&
                    option.description !== false ? (
                      <span className="ui-option__description">
                        {option.description}
                      </span>
                    ) : null}
                  </span>
                  {selected ? (
                    <Check
                      className="ui-option__check"
                      size={14}
                      aria-hidden="true"
                    />
                  ) : null}
                </button>
              );
            })}
            {!filteredOptions.length ? (
              <div className="ui-option" role="status">
                无匹配选项
              </div>
            ) : null}
          </div>
        </Portal>
      ) : null}
    </div>
  );
}

export default UiSelect;
