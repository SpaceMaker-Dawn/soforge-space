import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState
} from 'react';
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
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cx, Portal, useControllableState } from '../utils.js';

export type UiDateMode = 'date' | 'datetime' | 'month';

export interface UiDatePickerProps
  extends Pick<AriaAttributes, 'aria-describedby' | 'aria-invalid'> {
  value?: number | null;
  defaultValue?: number | null;
  onValueChange?: (value: number | null) => void;
  mode?: UiDateMode;
  size?: 'small' | 'default' | 'large';
  invalid?: boolean;
  error?: ReactNode;
  disabled?: boolean;
  placeholder?: string;
  id?: string;
  name?: string;
  min?: number;
  max?: number;
  className?: string;
  onChange?: (value: number | null) => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const MONTHS = [
  '1月',
  '2月',
  '3月',
  '4月',
  '5月',
  '6月',
  '7月',
  '8月',
  '9月',
  '10月',
  '11月',
  '12月'
];

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function isValidTimestamp(timestamp: number | null | undefined): timestamp is number {
  return (
    typeof timestamp === 'number' &&
    Number.isFinite(timestamp) &&
    !Number.isNaN(new Date(timestamp).getTime())
  );
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfDay(date: Date) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999
  );
}

function isSameDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

function isSameMonth(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth()
  );
}

function formatDate(timestamp: number | null, mode: UiDateMode) {
  if (!isValidTimestamp(timestamp)) return '';
  const date = new Date(timestamp);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  if (mode === 'month') return day.slice(0, 7);
  if (mode === 'datetime') {
    return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
  return day;
}

function formatTime(date: Date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function normalizeBoundary(
  timestamp: number | undefined,
  mode: UiDateMode
): number | undefined {
  if (!isValidTimestamp(timestamp)) return undefined;
  const date = new Date(timestamp);
  if (mode === 'month') return startOfMonth(date).getTime();
  if (mode === 'date') return startOfDay(date).getTime();
  return timestamp;
}

function isOutsideRange(
  timestamp: number,
  mode: UiDateMode,
  min?: number,
  max?: number
) {
  const value = normalizeBoundary(timestamp, mode) ?? timestamp;
  const minimum = normalizeBoundary(min, mode);
  const maximum = normalizeBoundary(max, mode);
  return (
    (minimum !== undefined && value < minimum) ||
    (maximum !== undefined && value > maximum)
  );
}

function isDayOutsideRange(
  date: Date,
  mode: UiDateMode,
  min?: number,
  max?: number
) {
  if (mode !== 'datetime') {
    return isOutsideRange(startOfDay(date).getTime(), mode, min, max);
  }
  const dayStart = startOfDay(date).getTime();
  const dayEnd = endOfDay(date).getTime();
  return (
    (isValidTimestamp(min) && dayEnd < min) ||
    (isValidTimestamp(max) && dayStart > max)
  );
}

function clampToRange(timestamp: number, min?: number, max?: number) {
  let result = timestamp;
  if (isValidTimestamp(min) && result < min) result = min;
  if (isValidTimestamp(max) && result > max) result = max;
  return result;
}

function timeBoundForDay(bound: number | undefined, day: Date) {
  if (!isValidTimestamp(bound)) return undefined;
  const date = new Date(bound);
  return isSameDay(date, day) ? formatTime(date) : undefined;
}

export function UiDatePicker({
  value,
  defaultValue = null,
  onValueChange,
  mode = 'date',
  size = 'default',
  invalid = false,
  error,
  disabled = false,
  placeholder = '请选择日期',
  id,
  name,
  min,
  max,
  className,
  onChange,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid
}: UiDatePickerProps) {
  const autoId = useId();
  const pickerId = id ?? `ui-date-picker-${autoId}`;
  const calendarId = `${pickerId}-calendar`;
  const titleId = `${calendarId}-title`;
  const errorId = `${pickerId}-error`;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const calendarRef = useRef<HTMLDivElement | null>(null);

  const handleValueChange = useCallback(
    (nextValue: number | null) => {
      onValueChange?.(nextValue);
      onChange?.(nextValue);
    },
    [onChange, onValueChange]
  );
  const [selectedValue, setSelectedValue] = useControllableState<number | null>({
    value,
    defaultValue,
    onChange: handleValueChange
  });

  const initialDate = isValidTimestamp(selectedValue)
    ? new Date(selectedValue)
    : new Date();
  const [viewDate, setViewDate] = useState(() => startOfMonth(initialDate));
  const [draftDate, setDraftDate] = useState(() => new Date(initialDate));

  const closeCalendar = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const openCalendar = useCallback(() => {
    if (disabled) return;
    const selectedDate = isValidTimestamp(selectedValue)
      ? new Date(selectedValue)
      : new Date();
    setDraftDate(new Date(selectedDate));
    setViewDate(startOfMonth(selectedDate));
    setOpen(true);
  }, [disabled, selectedValue]);

  const handleOpenChange = useCallback(
    (nextOpen: boolean, _event?: Event, reason?: string) => {
      if (nextOpen) {
        openCalendar();
      } else {
        closeCalendar(reason !== 'outside-press');
      }
    },
    [closeCalendar, openCalendar]
  );

  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: handleOpenChange,
    placement: 'bottom-start',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate
  });
  const dismiss = useDismiss(context);
  const { getFloatingProps } = useInteractions([dismiss]);

  const setTriggerRef = useCallback(
    (node: HTMLButtonElement | null) => {
      triggerRef.current = node;
      refs.setReference(node);
    },
    [refs]
  );
  const setCalendarRef = useCallback(
    (node: HTMLDivElement | null) => {
      calendarRef.current = node;
      refs.setFloating(node);
    },
    [refs]
  );

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open]);

  useEffect(() => {
    if (isValidTimestamp(selectedValue)) {
      const date = new Date(selectedValue);
      setDraftDate(date);
      if (open) setViewDate(startOfMonth(date));
    }
  }, [open, selectedValue]);

  useEffect(() => {
    if (!open) return;
    const calendar = calendarRef.current;
    const target =
      calendar?.querySelector<HTMLButtonElement>(
        '.ui-date-picker__day--selected:not(:disabled)'
      ) ??
      calendar?.querySelector<HTMLButtonElement>(
        '.ui-date-picker__day--today:not(:disabled)'
      ) ??
      calendar?.querySelector<HTMLButtonElement>('.ui-date-picker__day:not(:disabled)') ??
      calendar;
    target?.focus();
  }, [open]);

  const commitValue = (nextValue: number | null) => {
    if (nextValue !== null) setDraftDate(new Date(nextValue));
    setSelectedValue(nextValue);
  };

  const chooseDay = (date: Date) => {
    const candidate =
      mode === 'datetime'
        ? new Date(
            date.getFullYear(),
            date.getMonth(),
            date.getDate(),
            draftDate.getHours(),
            draftDate.getMinutes()
          ).getTime()
        : startOfDay(date).getTime();
    if (isDayOutsideRange(date, mode, min, max)) return;
    const nextValue =
      mode === 'datetime' ? clampToRange(candidate, min, max) : candidate;
    setViewDate(startOfMonth(date));
    commitValue(nextValue);
    if (mode !== 'datetime') closeCalendar(true);
  };

  const chooseMonth = (month: number) => {
    const candidate = new Date(viewDate.getFullYear(), month, 1).getTime();
    if (isOutsideRange(candidate, mode, min, max)) return;
    commitValue(candidate);
    closeCalendar(true);
  };

  const changeTime = (rawTime: string) => {
    const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(rawTime);
    if (!match) return;
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3] ?? 0);
    if (hours > 23 || minutes > 59 || seconds > 59) return;
    const candidate = new Date(
      draftDate.getFullYear(),
      draftDate.getMonth(),
      draftDate.getDate(),
      hours,
      minutes,
      seconds
    ).getTime();
    if (isOutsideRange(candidate, mode, min, max)) return;
    setDraftDate(new Date(candidate));
    commitValue(candidate);
  };

  const moveView = (amount: number) => {
    setViewDate(
      (current) =>
        new Date(
          current.getFullYear(),
          current.getMonth() + amount,
          1
        )
    );
  };

  const focusDay = (date: Date) => {
    if (isDayOutsideRange(date, mode, min, max)) return;
    setViewDate(startOfMonth(date));
    window.setTimeout(() => {
      calendarRef.current
        ?.querySelector<HTMLButtonElement>(
          `[data-date="${formatDate(date.getTime(), 'date')}"]`
        )
        ?.focus();
    }, 0);
  };

  const handleDayKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    date: Date
  ) => {
    const weekday = (date.getDay() + 6) % 7;
    let nextDate: Date;

    switch (event.key) {
      case 'ArrowLeft':
        nextDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1);
        break;
      case 'ArrowRight':
        nextDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
        break;
      case 'ArrowUp':
        nextDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 7);
        break;
      case 'ArrowDown':
        nextDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7);
        break;
      case 'Home':
        nextDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() - weekday);
        break;
      case 'End':
        nextDate = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 6 - weekday);
        break;
      default:
        return;
    }

    event.preventDefault();
    focusDay(nextDate);
  };

  const focusMonth = (date: Date) => {
    if (isOutsideRange(date.getTime(), mode, min, max)) return;
    setViewDate(startOfMonth(date));
    window.setTimeout(() => {
      calendarRef.current
        ?.querySelector<HTMLButtonElement>(`[data-month="${date.getMonth()}"]`)
        ?.focus();
    }, 0);
  };

  const handleMonthKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    month: number
  ) => {
    let nextMonth: number;

    switch (event.key) {
      case 'ArrowLeft':
        nextMonth = month - 1;
        break;
      case 'ArrowRight':
        nextMonth = month + 1;
        break;
      case 'ArrowUp':
        nextMonth = month - 4;
        break;
      case 'ArrowDown':
        nextMonth = month + 4;
        break;
      case 'Home':
        nextMonth = 0;
        break;
      case 'End':
        nextMonth = 11;
        break;
      case 'PageUp':
        nextMonth = month - 12;
        break;
      case 'PageDown':
        nextMonth = month + 12;
        break;
      default:
        return;
    }

    event.preventDefault();
    focusMonth(new Date(viewDate.getFullYear(), nextMonth, 1));
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeCalendar(true);
      return;
    }
    if (
      !open &&
      (event.key === 'ArrowDown' ||
        event.key === 'ArrowUp' ||
        event.key === 'Home' ||
        event.key === 'End' ||
        event.key === 'Enter' ||
        event.key === ' ')
    ) {
      event.preventDefault();
      openCalendar();
    }
  };

  const handleCalendarKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeCalendar(true);
  };

  const selectedDate = isValidTimestamp(selectedValue)
    ? new Date(selectedValue)
    : null;
  const displayValue = selectedDate ? formatDate(selectedValue, mode) : '';
  const hasError = invalid || Boolean(error) || ariaInvalid === true || ariaInvalid === 'true';
  const describedBy =
    [ariaDescribedBy, error ? errorId : undefined].filter(Boolean).join(' ') || undefined;
  const firstDay = startOfMonth(viewDate);
  const leadingDays = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(
    viewDate.getFullYear(),
    viewDate.getMonth() + 1,
    0
  ).getDate();
  const today = new Date();
  const timeDisabled =
    disabled || isDayOutsideRange(draftDate, 'datetime', min, max);
  const calendarTitle =
    mode === 'month'
      ? `${viewDate.getFullYear()}年`
      : `${viewDate.getFullYear()}年${viewDate.getMonth() + 1}月`;

  return (
    <div
      className={cx(
        'ui-date-picker',
        `ui-date-picker--${size}`,
        disabled && 'is-disabled',
        className
      )}
    >
      <input
        type="hidden"
        name={name}
        disabled={disabled}
        value={isValidTimestamp(selectedValue) ? selectedValue : ''}
        readOnly
      />
      <button
        ref={setTriggerRef}
        id={pickerId}
        type="button"
        role="combobox"
        aria-readonly="true"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={calendarId}
        aria-invalid={hasError || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        className={cx(
          'ui-control',
          'ui-date-picker__trigger',
          size !== 'default' && `ui-control--${size}`,
          open && 'is-open',
          hasError && 'is-invalid ui-control--invalid',
          disabled && 'is-disabled ui-control--disabled'
        )}
        onClick={() => (open ? closeCalendar(false) : openCalendar())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="ui-control__affix">
          <CalendarDays size={16} aria-hidden="true" />
        </span>
        <span
          className={cx(
            'ui-control__input',
            'ui-date-picker__value',
            'ui-select__value',
            !displayValue && 'ui-date-picker__value--placeholder ui-select__value--placeholder'
          )}
        >
          {displayValue || placeholder}
        </span>
        <ChevronDown
          className="ui-select__caret"
          size={16}
          aria-hidden="true"
        />
      </button>
      {error ? (
        <span id={errorId} className="ui-field__error" role="alert">
          {error}
        </span>
      ) : null}
      {open ? (
        <Portal>
          <div
            {...getFloatingProps({ onKeyDown: handleCalendarKeyDown })}
            ref={setCalendarRef}
            id={calendarId}
            role="dialog"
            aria-modal="false"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="ui-popover ui-date-picker__calendar"
            style={{
              ...floatingStyles,
              maxWidth: 'calc(100vw - 16px)'
            }}
          >
            <div className="ui-date-picker__header">
              <button
                type="button"
                className="ui-icon-button"
                aria-label={mode === 'month' ? '上一年' : '上个月'}
                onClick={() => moveView(mode === 'month' ? -12 : -1)}
              >
                <ChevronLeft size={16} aria-hidden="true" />
              </button>
              <div id={titleId} className="ui-date-picker__title" aria-live="polite">
                {calendarTitle}
              </div>
              <button
                type="button"
                className="ui-icon-button"
                aria-label={mode === 'month' ? '下一年' : '下个月'}
                onClick={() => moveView(mode === 'month' ? 12 : 1)}
              >
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            {mode === 'month' ? (
              <div
                className="ui-date-picker__grid"
                style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}
              >
                {MONTHS.map((label, month) => {
                  const candidate = new Date(viewDate.getFullYear(), month, 1);
                  const selected =
                    selectedDate !== null && isSameMonth(candidate, selectedDate);
                  const isToday = isSameMonth(candidate, today);
                  const dayDisabled =
                    disabled || isOutsideRange(candidate.getTime(), mode, min, max);
                  return (
                    <button
                      key={month}
                      type="button"
                      aria-label={`${viewDate.getFullYear()}年${month + 1}月`}
                      aria-pressed={selected}
                      disabled={dayDisabled}
                      data-month={month}
                      data-date={formatDate(candidate.getTime(), 'date')}
                      onKeyDown={(event) => handleMonthKeyDown(event, month)}
                      className={cx(
                        'ui-date-picker__day',
                        selected && 'ui-date-picker__day--selected',
                        isToday && 'ui-date-picker__day--today'
                      )}
                      onClick={() => chooseMonth(month)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <div className="ui-date-picker__grid">
                  {WEEKDAYS.map((weekday) => (
                    <span
                      key={weekday}
                      className="ui-date-picker__weekday"
                      aria-hidden="true"
                    >
                      {weekday}
                    </span>
                  ))}
                  {Array.from({ length: leadingDays }, (_, index) => (
                    <span key={`empty-${index}`} aria-hidden="true" />
                  ))}
                  {Array.from({ length: daysInMonth }, (_, index) => {
                    const date = new Date(
                      viewDate.getFullYear(),
                      viewDate.getMonth(),
                      index + 1
                    );
                    const candidate =
                      mode === 'datetime'
                        ? new Date(
                            date.getFullYear(),
                            date.getMonth(),
                            date.getDate(),
                            draftDate.getHours(),
                            draftDate.getMinutes()
                          ).getTime()
                        : startOfDay(date).getTime();
                    const selected =
                      selectedDate !== null && isSameDay(date, selectedDate);
                    const isToday = isSameDay(date, today);
                    const dayDisabled =
                      disabled || isDayOutsideRange(date, mode, min, max);
                    return (
                      <button
                        key={index + 1}
                        type="button"
                        aria-label={formatDate(candidate, 'date')}
                        aria-pressed={selected}
                        disabled={dayDisabled}
                        data-date={formatDate(candidate, 'date')}
                        onKeyDown={(event) => handleDayKeyDown(event, date)}
                        className={cx(
                          'ui-date-picker__day',
                          selected && 'ui-date-picker__day--selected',
                          isToday && 'ui-date-picker__day--today'
                        )}
                        onClick={() => chooseDay(date)}
                      >
                        {index + 1}
                      </button>
                    );
                  })}
                </div>
                {mode === 'datetime' ? (
                  <div className="ui-date-picker__time">
                    <label
                      style={{
                        display: 'flex',
                        flex: 1,
                        alignItems: 'center',
                        gap: 8,
                        minWidth: 0
                      }}
                    >
                      <span>时间</span>
                      <input
                        type="time"
                        aria-label="时间"
                        className="ui-input"
                        step={60}
                        value={formatTime(draftDate)}
                        min={timeBoundForDay(min, draftDate)}
                        max={timeBoundForDay(max, draftDate)}
                        disabled={timeDisabled}
                        onChange={(event) => changeTime(event.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className="ui-button ui-button--secondary ui-button--small"
                      onClick={() => closeCalendar(true)}
                    >
                      完成
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </Portal>
      ) : null}
    </div>
  );
}

export default UiDatePicker;
