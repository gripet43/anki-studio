import type { ResolvedLanguage } from '../i18n/translations';

export interface IsoDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export interface CalendarDayCell {
  iso: string;
  year: number;
  month: number;
  day: number;
  inCurrentMonth: boolean;
  isSelected: boolean;
  isToday: boolean;
  disabled: boolean;
}

export const DATE_PICKER_MIN_YEAR = 1970;
export const DATE_PICKER_MAX_YEAR = 2099;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function clampDatePickerYear(year: number): number {
  if (!Number.isFinite(year)) return new Date().getFullYear();
  return Math.max(DATE_PICKER_MIN_YEAR, Math.min(DATE_PICKER_MAX_YEAR, Math.trunc(year)));
}

export function parseIsoDateParts(iso: string | null | undefined): IsoDateParts | null {
  const m = ISO_DATE_RE.exec(String(iso || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatIsoDateParts(year: number, month: number, day: number): string {
  const y = String(Math.trunc(year)).padStart(4, '0');
  const m = String(Math.trunc(month)).padStart(2, '0');
  const d = String(Math.trunc(day)).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function shiftCalendarMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + Math.trunc(deltaMonths);
  const minTotal = DATE_PICKER_MIN_YEAR * 12;
  const maxTotal = DATE_PICKER_MAX_YEAR * 12 + 11;
  const clamped = Math.max(minTotal, Math.min(maxTotal, total));
  return {
    year: Math.floor(clamped / 12),
    month: (clamped % 12) + 1,
  };
}

export function shiftIsoDateByDays(iso: string, deltaDays: number): string | null {
  const parts = parseIsoDateParts(iso);
  if (!parts) return null;
  const ms = Date.UTC(parts.year, parts.month - 1, parts.day) + Math.trunc(deltaDays) * 86400000;
  const dt = new Date(ms);
  const year = dt.getUTCFullYear();
  if (year < DATE_PICKER_MIN_YEAR || year > DATE_PICKER_MAX_YEAR) return null;
  return formatIsoDateParts(year, dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function isDateOutOfBounds(
  iso: string,
  minIso?: string,
  maxIso?: string
): boolean {
  const cleanMin = minIso && parseIsoDateParts(minIso) ? minIso.trim() : '';
  const cleanMax = maxIso && parseIsoDateParts(maxIso) ? maxIso.trim() : '';
  if (cleanMin && iso < cleanMin) return true;
  if (cleanMax && iso > cleanMax) return true;
  return false;
}

export function getFirstDayOfWeek(lang: ResolvedLanguage): 0 | 1 {
  // Sunday-start locales vs Monday-start locales
  if (lang === 'en' || lang === 'ja' || lang === 'ko' || lang === 'pt-BR' || lang === 'ar') {
    return 0;
  }
  return 1;
}

export function buildCalendarMonthCells(
  year: number,
  month: number,
  options: {
    firstDayOfWeek: 0 | 1;
    selectedIso?: string;
    todayIso?: string;
    minIso?: string;
    maxIso?: string;
  }
): CalendarDayCell[] {
  const safeYear = clampDatePickerYear(year);
  const safeMonth = Math.max(1, Math.min(12, Math.trunc(month)));
  const firstDow = new Date(Date.UTC(safeYear, safeMonth - 1, 1)).getUTCDay();
  const leadingCount = (firstDow - options.firstDayOfWeek + 7) % 7;

  const daysInCurrent = getDaysInMonth(safeYear, safeMonth);
  const prevYM = shiftCalendarMonth(safeYear, safeMonth, -1);
  const daysInPrev = getDaysInMonth(prevYM.year, prevYM.month);
  const nextYM = shiftCalendarMonth(safeYear, safeMonth, 1);

  const selected = options.selectedIso?.trim() || '';
  const today = options.todayIso?.trim() || '';

  const cells: CalendarDayCell[] = [];

  for (let i = leadingCount - 1; i >= 0; i -= 1) {
    const day = daysInPrev - i;
    const iso = formatIsoDateParts(prevYM.year, prevYM.month, day);
    cells.push({
      iso,
      year: prevYM.year,
      month: prevYM.month,
      day,
      inCurrentMonth: false,
      isSelected: iso === selected,
      isToday: iso === today,
      disabled: isDateOutOfBounds(iso, options.minIso, options.maxIso),
    });
  }

  for (let day = 1; day <= daysInCurrent; day += 1) {
    const iso = formatIsoDateParts(safeYear, safeMonth, day);
    cells.push({
      iso,
      year: safeYear,
      month: safeMonth,
      day,
      inCurrentMonth: true,
      isSelected: iso === selected,
      isToday: iso === today,
      disabled: isDateOutOfBounds(iso, options.minIso, options.maxIso),
    });
  }

  const trailingCount = 42 - cells.length;
  for (let day = 1; day <= trailingCount; day += 1) {
    const iso = formatIsoDateParts(nextYM.year, nextYM.month, day);
    cells.push({
      iso,
      year: nextYM.year,
      month: nextYM.month,
      day,
      inCurrentMonth: false,
      isSelected: iso === selected,
      isToday: iso === today,
      disabled: isDateOutOfBounds(iso, options.minIso, options.maxIso),
    });
  }

  return cells;
}

export function formatPickerDisplayDate(iso: string, lang: ResolvedLanguage): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return '';
  try {
    return new Intl.DateTimeFormat(lang, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(parts.year, parts.month - 1, parts.day));
  } catch {
    return formatIsoDateParts(parts.year, parts.month, parts.day);
  }
}

export function formatPickerDayAriaLabel(iso: string, lang: ResolvedLanguage): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  try {
    return new Intl.DateTimeFormat(lang, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      weekday: 'long',
    }).format(new Date(parts.year, parts.month - 1, parts.day));
  } catch {
    return formatIsoDateParts(parts.year, parts.month, parts.day);
  }
}

export function formatPickerMonthYear(
  year: number,
  month: number,
  lang: ResolvedLanguage
): string {
  try {
    return new Intl.DateTimeFormat(lang, {
      year: 'numeric',
      month: 'long',
    }).format(new Date(year, month - 1, 1));
  } catch {
    return `${year}-${String(month).padStart(2, '0')}`;
  }
}

export function getPickerWeekdayLabels(
  lang: ResolvedLanguage,
  firstDayOfWeek: 0 | 1
): string[] {
  const style: 'narrow' | 'short' =
    lang === 'zh-CN' || lang === 'zh-TW' || lang === 'ja' || lang === 'ko'
      ? 'narrow'
      : 'short';
  const labels: string[] = [];
  // 2024-01-07 is a Sunday (UTC day 0)
  for (let i = 0; i < 7; i += 1) {
    const dow = (firstDayOfWeek + i) % 7;
    const dt = new Date(Date.UTC(2024, 0, 7 + dow, 12));
    try {
      const formatted = new Intl.DateTimeFormat(lang, {
        weekday: style,
        timeZone: 'UTC',
      }).format(dt);
      labels.push(formatted);
    } catch {
      const fallback = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
      labels.push(fallback[dow]);
    }
  }
  return labels;
}

export function getPickerMonthLabels(lang: ResolvedLanguage): string[] {
  const labels: string[] = [];
  for (let m = 0; m < 12; m += 1) {
    const dt = new Date(Date.UTC(2024, m, 15, 12));
    try {
      labels.push(
        new Intl.DateTimeFormat(lang, {
          month: 'short',
          timeZone: 'UTC',
        }).format(dt)
      );
    } catch {
      labels.push(String(m + 1));
    }
  }
  return labels;
}
