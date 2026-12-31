// ============================================================================
// Anki Studio — Pure SSR-Safe Native Easy Days Preview Helpers
// Mirrors bridge/easy_days.py thresholds & weekday mapping (0 = Mon .. 6 = Sun).
// ============================================================================

import type { EasyDaysSummary } from '../bridge/pycmd';

export const EASY_DAYS_MIN_THRESHOLD = 0.01;
export const EASY_DAYS_NORMAL_THRESHOLD = 0.99;

export interface RescueEasyDaysPreview {
  perDayEstimate: number;
  activeStudyDays: number;
  skippedMinDays: number;
  effectiveShiftDays: number;
  shiftAdjustedFromRestDay: boolean;
}

export interface VacationEasyDaysPreview {
  showToggle: boolean;
  returnDayIsMinimum: boolean;
  isNonMultipleOfSeven: boolean;
}

/**
 * Parses an ISO date string (YYYY-MM-DD) into a local Date without UTC shift.
 * Falls back to current local date if missing/malformed.
 */
function parseLogicalDate(logicalDateIso?: string): Date {
  if (logicalDateIso && /^\d{4}-\d{2}-\d{2}$/.test(logicalDateIso)) {
    const [y, m, d] = logicalDateIso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Converts JS Date.getDay() (0=Sun..6=Sat) to Anki/Python weekday index (0=Mon..6=Sun).
 */
export function jsDateToAnkiWeekday(dt: Date): number {
  return (dt.getDay() + 6) % 7;
}

function addDays(base: Date, offset: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
}

function findNextNonMinimumOffset(
  today: Date,
  startOffset: number,
  weights: number[]
): number {
  for (let step = 0; step < 7; step += 1) {
    const cand = startOffset + step;
    const wd = jsDateToAnkiWeekday(addDays(today, cand));
    if ((weights[wd] ?? 1) > EASY_DAYS_MIN_THRESHOLD) {
      return cand;
    }
  }
  return startOffset;
}

export function estimateRescuePreview(params: {
  totalDue: number;
  mode: 'amortize' | 'shift';
  days: number;
  logicalDateIso?: string;
  easyDays?: EasyDaysSummary | null;
  respectEasyDays: boolean;
}): RescueEasyDaysPreview {
  const safeDays = Math.max(1, Math.round(params.days || 1));
  const safeTotal = Math.max(0, Math.round(params.totalDue || 0));
  const weights =
    params.respectEasyDays &&
    params.easyDays?.enabled &&
    !params.easyDays.mixedPresets &&
    Array.isArray(params.easyDays.effectiveWeights) &&
    params.easyDays.effectiveWeights.length === 7
      ? params.easyDays.effectiveWeights
      : null;

  if (!weights) {
    return {
      perDayEstimate: Math.ceil(safeTotal / safeDays),
      activeStudyDays: safeDays,
      skippedMinDays: 0,
      effectiveShiftDays: safeDays,
      shiftAdjustedFromRestDay: false,
    };
  }

  const today = parseLogicalDate(params.logicalDateIso);

  if (params.mode === 'shift') {
    const effectiveShiftDays = findNextNonMinimumOffset(today, safeDays, weights);
    return {
      perDayEstimate: safeTotal,
      activeStudyDays: 1,
      skippedMinDays: Math.max(0, effectiveShiftDays - safeDays),
      effectiveShiftDays,
      shiftAdjustedFromRestDay: effectiveShiftDays > safeDays,
    };
  }

  // Amortize mode: count non-minimum days and weighted sum inside 1..safeDays
  let activeStudyDays = 0;
  let skippedMinDays = 0;
  let totalWeight = 0;
  let maxWeight = 0;
  for (let d = 1; d <= safeDays; d += 1) {
    const wd = jsDateToAnkiWeekday(addDays(today, d));
    const w = Math.max(0, Math.min(1, Number(weights[wd] ?? 1)));
    if (w <= EASY_DAYS_MIN_THRESHOLD) {
      skippedMinDays += 1;
    } else {
      activeStudyDays += 1;
      totalWeight += w;
      if (w > maxWeight) maxWeight = w;
    }
  }

  if (activeStudyDays === 0 || totalWeight <= 0) {
    const nextOpen = findNextNonMinimumOffset(today, safeDays + 1, weights);
    return {
      perDayEstimate: safeTotal,
      activeStudyDays: 1,
      skippedMinDays,
      effectiveShiftDays: nextOpen,
      shiftAdjustedFromRestDay: true,
    };
  }

  // Normal-day per-day estimate reflects proportional load on a peak-weight (Normal) day
  const perDayEstimate =
    safeTotal > 0 ? Math.ceil((safeTotal * maxWeight) / totalWeight) : 0;

  return {
    perDayEstimate,
    activeStudyDays,
    skippedMinDays,
    effectiveShiftDays: safeDays,
    shiftAdjustedFromRestDay: false,
  };
}

export function summarizeVacationEasyDaysPreview(params: {
  days: number;
  logicalDateIso?: string;
  easyDays?: EasyDaysSummary | null;
  shiftReviewCards: boolean;
  respectEasyDays: boolean;
}): VacationEasyDaysPreview {
  const safeDays = Math.max(1, Math.round(params.days || 1));
  const showToggle = Boolean(
    params.shiftReviewCards &&
      params.easyDays?.enabled &&
      params.easyDays?.hasMinimumDays
  );
  if (!showToggle) {
    return {
      showToggle: false,
      returnDayIsMinimum: false,
      isNonMultipleOfSeven: safeDays % 7 !== 0,
    };
  }

  const today = parseLogicalDate(params.logicalDateIso);
  const returnWd = jsDateToAnkiWeekday(addDays(today, safeDays));
  const returnDayIsMinimum = Boolean(
    params.easyDays?.minimumWeekdays?.includes(returnWd)
  );

  return {
    showToggle: true,
    returnDayIsMinimum,
    isNonMultipleOfSeven: safeDays % 7 !== 0,
  };
}
