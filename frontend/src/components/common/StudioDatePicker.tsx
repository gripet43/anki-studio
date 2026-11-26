import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  type FloatingAlign,
  type FloatingSide,
  useFloatingPosition,
} from '../../hooks/useFloatingPosition';
import { usePresence } from '../../hooks/usePresence';
import { translate } from '../../i18n/translations';
import { useAppStore } from '../../stores/useAppStore';
import {
  buildCalendarMonthCells,
  clampDatePickerYear,
  DATE_PICKER_MAX_YEAR,
  DATE_PICKER_MIN_YEAR,
  formatIsoDateParts,
  formatPickerDayAriaLabel,
  formatPickerDisplayDate,
  formatPickerMonthYear,
  getDaysInMonth,
  getFirstDayOfWeek,
  getPickerMonthLabels,
  getPickerWeekdayLabels,
  isDateOutOfBounds,
  parseIsoDateParts,
  shiftCalendarMonth,
  shiftIsoDateByDays,
} from '../../utils/datePicker';
import { getClosestFromTarget } from '../../utils/domTarget';
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from './Icons';
import { Tooltip } from './Tooltip';

const PICKER_EXIT_MS = 95;

type CalendarView = 'days' | 'months';

export interface StudioDatePickerProps {
  id?: string;
  name?: string;
  value: string;
  onChange: (isoDate: string) => void;
  onBlur?: () => void;
  min?: string;
  max?: string;
  todayIso?: string;
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  ariaInvalid?: boolean;
  side?: FloatingSide;
  align?: FloatingAlign;
  offset?: number;
  className?: string;
  triggerRef?: React.Ref<HTMLButtonElement>;
}

function resolveInitialYearMonth(
  value: string,
  todayIso?: string,
  minIso?: string
): { year: number; month: number } {
  const fromVal = parseIsoDateParts(value);
  if (fromVal) return { year: fromVal.year, month: fromVal.month };
  const fromToday = parseIsoDateParts(todayIso);
  if (fromToday) return { year: fromToday.year, month: fromToday.month };
  const fromMin = parseIsoDateParts(minIso);
  if (fromMin) return { year: fromMin.year, month: fromMin.month };
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function resolveTodayIsoFallback(todayIso?: string): string {
  if (todayIso && parseIsoDateParts(todayIso)) return todayIso.trim();
  const now = new Date();
  return formatIsoDateParts(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Custom Anki Studio date picker replacing native `<input type="date">` / `showPicker()`.
 *
 * CRITICAL QT6 STABILITY INVARIANT:
 * Never render `<input type="date">`, `<table>`, `role="grid"`, or `role="gridcell"`
 * inside QtWebEngine. On macOS Qt6 (`libqcocoa.dylib`), Blink's native calendar popup
 * exposes `QAccessible::TableCellInterface` whose `table()` returns `nullptr`, causing
 * an immediate SIGSEGV crash in `-[QMacAccessibilityElement initWithId:]`.
 * Plain CSS Grid + standard `<button type="button">` elements keep the accessibility
 * tree strictly on `QAccessible::Button`, eliminating the crash completely while
 * delivering full 8-theme, dark-mode, 16-locale, RTL, and `<dialog>` Top-Layer parity.
 */
export function StudioDatePicker({
  id,
  name,
  value,
  onChange,
  onBlur,
  min,
  max,
  todayIso,
  placeholder,
  disabled = false,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  ariaInvalid = false,
  side = 'bottom',
  align = 'start',
  offset = 6,
  className = '',
  triggerRef: externalTriggerRef,
}: StudioDatePickerProps): React.JSX.Element {
  const { resolvedLang } = useAppStore();
  const autoId = useId();
  const rootId = `studio-datepicker-${autoId}`;
  const popoverId = `${rootId}-popover`;

  const resolvedTodayIso = useMemo(() => resolveTodayIsoFallback(todayIso), [todayIso]);
  const initialYM = useMemo(
    () => resolveInitialYearMonth(value, resolvedTodayIso, min),
    [value, resolvedTodayIso, min]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [calendarView, setCalendarView] = useState<CalendarView>('days');
  const [viewYear, setViewYear] = useState<number>(initialYM.year);
  const [viewMonth, setViewMonth] = useState<number>(initialYM.month);
  const [focusedIso, setFocusedIso] = useState<string>('');
  const [triggerEl, setTriggerEl] = useState<HTMLButtonElement | null>(null);
  const [floatingEl, setFloatingEl] = useState<HTMLDivElement | null>(null);

  const internalTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dayButtonRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());
  const monthButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pendingFocusIsoRef = useRef<string | null>(null);
  const onBlurRef = useRef(onBlur);
  onBlurRef.current = onBlur;

  const setTriggerNode = useCallback(
    (node: HTMLButtonElement | null) => {
      internalTriggerRef.current = node;
      setTriggerEl(node);
      if (typeof externalTriggerRef === 'function') {
        externalTriggerRef(node);
      } else if (externalTriggerRef && 'current' in externalTriggerRef) {
        (externalTriggerRef as React.MutableRefObject<HTMLButtonElement | null>).current = node;
      }
    },
    [externalTriggerRef]
  );

  const { mounted, state } = usePresence(isOpen, PICKER_EXIT_MS);

  const firstDayOfWeek = useMemo(() => getFirstDayOfWeek(resolvedLang), [resolvedLang]);
  const weekdayLabels = useMemo(
    () => getPickerWeekdayLabels(resolvedLang, firstDayOfWeek),
    [resolvedLang, firstDayOfWeek]
  );
  const monthLabels = useMemo(() => getPickerMonthLabels(resolvedLang), [resolvedLang]);
  const monthYearLabel = useMemo(
    () => formatPickerMonthYear(viewYear, viewMonth, resolvedLang),
    [viewYear, viewMonth, resolvedLang]
  );
  const displayValue = useMemo(
    () => formatPickerDisplayDate(value, resolvedLang),
    [value, resolvedLang]
  );
  const cells = useMemo(
    () =>
      buildCalendarMonthCells(viewYear, viewMonth, {
        firstDayOfWeek,
        selectedIso: value,
        todayIso: resolvedTodayIso,
        minIso: min,
        maxIso: max,
      }),
    [viewYear, viewMonth, firstDayOfWeek, value, resolvedTodayIso, min, max]
  );

  const todayDisabled = useMemo(
    () => isDateOutOfBounds(resolvedTodayIso, min, max),
    [resolvedTodayIso, min, max]
  );

  const canPrevMonth = viewYear > DATE_PICKER_MIN_YEAR || viewMonth > 1;
  const canNextMonth = viewYear < DATE_PICKER_MAX_YEAR || viewMonth < 12;
  const canPrevYear = viewYear > DATE_PICKER_MIN_YEAR;
  const canNextYear = viewYear < DATE_PICKER_MAX_YEAR;

  const closePopover = useCallback((restoreFocus = false, notifyBlur = false) => {
    setIsOpen(false);
    setCalendarView('days');
    pendingFocusIsoRef.current = null;
    if (restoreFocus && internalTriggerRef.current) {
      internalTriggerRef.current.focus({ preventScroll: true });
    }
    if (notifyBlur) {
      onBlurRef.current?.();
    }
  }, []);

  const openPopover = useCallback(() => {
    if (disabled) return;
    const ym = resolveInitialYearMonth(value, resolvedTodayIso, min);
    setViewYear(ym.year);
    setViewMonth(ym.month);
    setCalendarView('days');

    const candidate =
      (parseIsoDateParts(value) ? value.trim() : '') ||
      (!isDateOutOfBounds(resolvedTodayIso, min, max) ? resolvedTodayIso : '') ||
      (min && parseIsoDateParts(min) ? min.trim() : '') ||
      formatIsoDateParts(ym.year, ym.month, 1);

    setFocusedIso(candidate);
    pendingFocusIsoRef.current = candidate;
    setIsOpen(true);
  }, [disabled, value, resolvedTodayIso, min, max]);

  const commitDate = useCallback(
    (iso: string) => {
      if (isDateOutOfBounds(iso, min, max)) return;
      onChange(iso);
      closePopover(true, true);
    },
    [min, max, onChange, closePopover]
  );

  const { top, left, side: physicalSide, positioned } = useFloatingPosition({
    anchor: triggerEl,
    floatingEl,
    open: isOpen,
    side,
    align,
    offset,
    viewportPadding: 8,
    closeOnScroll: false,
    onAnchorLost: () => closePopover(false, false),
    repositionKey: `${viewYear}-${viewMonth}-${calendarView}`,
  });

  // Close if disabled while open
  useEffect(() => {
    if (disabled && isOpen) {
      closePopover(false, false);
    }
  }, [disabled, isOpen, closePopover]);

  // Focus active day cell when popover opens or keyboard navigation switches months
  useEffect(() => {
    if (!isOpen || calendarView !== 'days' || typeof window === 'undefined') return;
    const targetIso = pendingFocusIsoRef.current;
    if (!targetIso) return;
    const raf = window.requestAnimationFrame(() => {
      const btn = dayButtonRefs.current.get(targetIso);
      if (btn) {
        btn.focus({ preventScroll: true });
        pendingFocusIsoRef.current = null;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isOpen, calendarView, viewYear, viewMonth, focusedIso]);

  // Focus current month when switching into month-picker view
  useEffect(() => {
    if (!isOpen || calendarView !== 'months' || typeof window === 'undefined') return;
    const raf = window.requestAnimationFrame(() => {
      monthButtonRefs.current[viewMonth - 1]?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isOpen, calendarView, viewMonth]);

  // Outside click & capture-phase Escape (prevents closing parent <dialog>)
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;

    const handlePointerDown = (event: PointerEvent) => {
      if (getClosestFromTarget(event.target, `[data-studio-datepicker-root="${rootId}"]`)) {
        return;
      }
      closePopover(false, true);
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (getClosestFromTarget(event.target, `[data-studio-datepicker-root="${rootId}"]`)) {
        return;
      }
      closePopover(false, true);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closePopover(true, true);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, rootId, closePopover]);

  const navigateDayFocus = useCallback(
    (nextIso: string | null) => {
      if (!nextIso) return;
      let targetIso = nextIso;
      const cleanMin = min && parseIsoDateParts(min) ? min.trim() : '';
      const cleanMax = max && parseIsoDateParts(max) ? max.trim() : '';
      if (cleanMin && targetIso < cleanMin) {
        targetIso = cleanMin;
      }
      if (cleanMax && targetIso > cleanMax) {
        targetIso = cleanMax;
      }
      const parts = parseIsoDateParts(targetIso);
      if (!parts) return;
      setViewYear(parts.year);
      setViewMonth(parts.month);
      setFocusedIso(targetIso);
      pendingFocusIsoRef.current = targetIso;
    },
    [min, max]
  );

  const handleDayKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, iso: string) => {
    const isRtl =
      typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
    let deltaDays: number | null = null;
    if (e.key === 'ArrowLeft') {
      deltaDays = isRtl ? 1 : -1;
    } else if (e.key === 'ArrowRight') {
      deltaDays = isRtl ? -1 : 1;
    } else if (e.key === 'ArrowUp') {
      deltaDays = -7;
    } else if (e.key === 'ArrowDown') {
      deltaDays = 7;
    } else if (e.key === 'Home') {
      const parts = parseIsoDateParts(iso);
      if (parts) {
        const dow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
        const offsetInWeek = (dow - firstDayOfWeek + 7) % 7;
        deltaDays = -offsetInWeek;
      }
    } else if (e.key === 'End') {
      const parts = parseIsoDateParts(iso);
      if (parts) {
        const dow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
        const offsetInWeek = (dow - firstDayOfWeek + 7) % 7;
        deltaDays = 6 - offsetInWeek;
      }
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      const parts = parseIsoDateParts(iso);
      if (!parts) return;
      const monthDelta = (e.key === 'PageUp' ? -1 : 1) * (e.shiftKey ? 12 : 1);
      const nextYM = shiftCalendarMonth(parts.year, parts.month, monthDelta);
      const nextDay = Math.min(parts.day, getDaysInMonth(nextYM.year, nextYM.month));
      navigateDayFocus(formatIsoDateParts(nextYM.year, nextYM.month, nextDay));
      return;
    }

    if (deltaDays !== null) {
      e.preventDefault();
      navigateDayFocus(shiftIsoDateByDays(iso, deltaDays));
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openPopover();
      }
    }
  };

  const hostDialog =
    typeof document !== 'undefined' && triggerEl
      ? getClosestFromTarget(triggerEl, 'dialog[open]')
      : null;

  const resolvedPlaceholder =
    placeholder ?? translate(resolvedLang, 'datePickerPlaceholder');
  const prevMonthLabel = translate(resolvedLang, 'datePickerPrevMonth');
  const nextMonthLabel = translate(resolvedLang, 'datePickerNextMonth');
  const prevYearLabel = translate(resolvedLang, 'datePickerPrevYear');
  const nextYearLabel = translate(resolvedLang, 'datePickerNextYear');
  const selectMonthYearLabel = translate(resolvedLang, 'datePickerSelectMonthYear');
  const todayBtnLabel = translate(resolvedLang, 'todayLabel');

  const activeRovingIso =
    cells.some((c) => c.iso === focusedIso)
      ? focusedIso
      : cells.find((c) => c.isSelected)?.iso ||
        cells.find((c) => c.inCurrentMonth && !c.disabled)?.iso ||
        cells[0]?.iso ||
        '';

  return (
    <>
      {name ? <input type="hidden" name={name} value={value} readOnly /> : null}
      <button
        ref={setTriggerNode}
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid ? 'true' : 'false'}
        data-studio-datepicker-root={rootId}
        data-open={isOpen ? 'true' : 'false'}
        data-min={min || undefined}
        data-max={max || undefined}
        data-value={value || undefined}
        onClick={() => {
          if (isOpen) {
            closePopover(false, true);
          } else {
            openPopover();
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`ui-datepicker-trigger inline-flex items-center justify-between gap-2.5 text-start cursor-pointer select-none min-w-0 tabular-nums ${className}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <svg
            className="ui-datepicker-icon w-4 h-4 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4.5" width="18" height="16.5" rx="3" />
            <path d="M16 2.5v4" />
            <path d="M8 2.5v4" />
            <path d="M3 10h18" />
          </svg>
          <span
            className={`truncate ${
              displayValue ? '' : 'text-[var(--text-secondary)] font-normal'
            }`}
          >
            {displayValue || resolvedPlaceholder}
          </span>
        </span>
        <ChevronDownIcon
          className="ui-datepicker-chevron w-3.5 h-3.5 shrink-0"
          strokeWidth={2.2}
        />
      </button>

      {mounted && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={setFloatingEl}
              id={popoverId}
              data-studio-datepicker-root={rootId}
              data-studio-datepicker-open={isOpen ? 'true' : 'false'}
              data-state={state}
              data-side={physicalSide}
              className="ui-datepicker-popover modal-contain-scroll"
              style={{
                top,
                left,
                visibility: isOpen && !positioned ? 'hidden' : 'visible',
              }}
            >
              {/* Header: month/year navigation */}
              <div className="ui-datepicker-header">
                <Tooltip
                  variant="compact"
                  content={calendarView === 'days' ? prevMonthLabel : prevYearLabel}
                >
                  <button
                    type="button"
                    disabled={calendarView === 'days' ? !canPrevMonth : !canPrevYear}
                    aria-label={calendarView === 'days' ? prevMonthLabel : prevYearLabel}
                    onClick={() => {
                      if (calendarView === 'days') {
                        const prevYM = shiftCalendarMonth(viewYear, viewMonth, -1);
                        setViewYear(prevYM.year);
                        setViewMonth(prevYM.month);
                      } else {
                        setViewYear((y) => clampDatePickerYear(y - 1));
                      }
                    }}
                    className="ui-datepicker-nav-btn"
                  >
                    <ChevronLeftIcon className="w-4 h-4 rtl:scale-x-[-1]" strokeWidth={2.1} />
                  </button>
                </Tooltip>

                <button
                  type="button"
                  aria-label={selectMonthYearLabel}
                  aria-pressed={calendarView === 'months' ? 'true' : 'false'}
                  onClick={() =>
                    setCalendarView((prev) => (prev === 'days' ? 'months' : 'days'))
                  }
                  className="ui-datepicker-title-btn tabular-nums"
                >
                  <span>{calendarView === 'days' ? monthYearLabel : String(viewYear)}</span>
                  <ChevronDownIcon
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      calendarView === 'months' ? 'rotate-180' : ''
                    }`}
                    strokeWidth={2.1}
                  />
                </button>

                <Tooltip
                  variant="compact"
                  content={calendarView === 'days' ? nextMonthLabel : nextYearLabel}
                >
                  <button
                    type="button"
                    disabled={calendarView === 'days' ? !canNextMonth : !canNextYear}
                    aria-label={calendarView === 'days' ? nextMonthLabel : nextYearLabel}
                    onClick={() => {
                      if (calendarView === 'days') {
                        const nextYM = shiftCalendarMonth(viewYear, viewMonth, 1);
                        setViewYear(nextYM.year);
                        setViewMonth(nextYM.month);
                      } else {
                        setViewYear((y) => clampDatePickerYear(y + 1));
                      }
                    }}
                    className="ui-datepicker-nav-btn"
                  >
                    <ChevronRightIcon className="w-4 h-4 rtl:scale-x-[-1]" strokeWidth={2.1} />
                  </button>
                </Tooltip>
              </div>

              {calendarView === 'days' ? (
                <>
                  {/* Weekday header row (plain CSS Grid, zero table/gridcell roles) */}
                  <div className="ui-datepicker-weekdays" aria-hidden="true">
                    {weekdayLabels.map((lbl, idx) => (
                      <span key={idx} className="ui-datepicker-weekday truncate">
                        {lbl}
                      </span>
                    ))}
                  </div>

                  {/* 6x7 day button grid (pure buttons -> QAccessible::Button, crash-proof on macOS Qt6) */}
                  <div className="ui-datepicker-days">
                    {cells.map((cell) => {
                      const isTabStop = cell.iso === activeRovingIso;
                      return (
                        <button
                          key={cell.iso}
                          ref={(el) => {
                            if (el) {
                              dayButtonRefs.current.set(cell.iso, el);
                            } else {
                              dayButtonRefs.current.delete(cell.iso);
                            }
                          }}
                          type="button"
                          disabled={cell.disabled}
                          tabIndex={isTabStop ? 0 : -1}
                          aria-label={formatPickerDayAriaLabel(cell.iso, resolvedLang)}
                          aria-pressed={cell.isSelected ? 'true' : 'false'}
                          aria-current={cell.isToday ? 'date' : undefined}
                          data-outside={cell.inCurrentMonth ? 'false' : 'true'}
                          data-today={cell.isToday ? 'true' : 'false'}
                          data-selected={cell.isSelected ? 'true' : 'false'}
                          onClick={() => commitDate(cell.iso)}
                          onKeyDown={(e) => handleDayKeyDown(e, cell.iso)}
                          className="ui-datepicker-day tabular-nums"
                        >
                          <span>{cell.day}</span>
                          {cell.isToday && !cell.isSelected ? (
                            <span className="ui-datepicker-today-dot" aria-hidden="true" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                /* 3x4 month jump view for quick multi-month / multi-year selection */
                <div className="ui-datepicker-months">
                  {monthLabels.map((label, idx) => {
                    const m = idx + 1;
                    const isCurrentViewMonth = m === viewMonth;
                    const monthFirstIso = formatIsoDateParts(viewYear, m, 1);
                    const monthLastIso = formatIsoDateParts(
                      viewYear,
                      m,
                      getDaysInMonth(viewYear, m)
                    );
                    const wholeMonthDisabled =
                      Boolean(min && parseIsoDateParts(min) && monthLastIso < min.trim()) ||
                      Boolean(max && parseIsoDateParts(max) && monthFirstIso > max.trim());
                    return (
                      <button
                        key={m}
                        ref={(el) => {
                          monthButtonRefs.current[idx] = el;
                        }}
                        type="button"
                        disabled={wholeMonthDisabled}
                        aria-pressed={isCurrentViewMonth ? 'true' : 'false'}
                        data-selected={isCurrentViewMonth ? 'true' : 'false'}
                        onClick={() => {
                          setViewMonth(m);
                          setCalendarView('days');
                          const focusDay = formatIsoDateParts(viewYear, m, 1);
                          setFocusedIso(focusDay);
                          pendingFocusIsoRef.current = focusDay;
                        }}
                        className="ui-datepicker-month-btn"
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Subtle footer with logical-today jump */}
              <div className="ui-datepicker-footer">
                <button
                  type="button"
                  disabled={todayDisabled}
                  onClick={() => commitDate(resolvedTodayIso)}
                  className="ui-datepicker-today-btn"
                >
                  {todayBtnLabel}
                </button>
                {displayValue ? (
                  <span className="text-[11px] font-medium text-[var(--text-muted)] tabular-nums truncate">
                    {value}
                  </span>
                ) : null}
              </div>
            </div>,
            hostDialog ?? document.body
          )
        : null}
    </>
  );
}
