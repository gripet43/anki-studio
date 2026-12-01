import type { AdvancedStatsData } from '../bridge/pycmd';

export interface StatsPeakInfo {
  dayOffset: number;
  label: string;
  total: number;
  avg7d: number;
  isSpike: boolean;
}

export type StatsInsightKind =
  | 'peak_ahead'
  | 'retention_low'
  | 'retention_high'
  | 'suspended_backlog'
  | 'steady_golden';

export type StatsInsightActionKind =
  | 'custom_study_ahead'
  | 'deck_options'
  | 'library_suspended'
  | null;

export interface StatsInsight {
  kind: StatsInsightKind;
  tone: 'warning' | 'success' | 'brand';
  actionKind: StatsInsightActionKind;
  params: Record<string, string | number>;
}

/**
 * Detects whether any upcoming day in the next 7 days (excluding today) forms a
 * meaningful review spike (>= 40 cards and >= 1.6x of the 7-day average or daily load).
 */
export function detectUpcomingForecastPeak(stats: AdvancedStatsData): StatsPeakInfo | null {
  const next7 = (stats.forecast30d || []).slice(1, 8);
  if (!next7.length) return null;
  let peak = next7[0];
  let sum = 0;
  for (const d of next7) {
    sum += d.total;
    if (d.total > peak.total) peak = d;
  }
  const avg7d = sum / next7.length;
  const baseline = Math.max(avg7d, stats.dailyLoad || 0, 15);
  const isSpike = peak.total >= 40 && peak.total >= baseline * 1.6;
  return {
    dayOffset: peak.dayOffset,
    label: peak.label,
    total: peak.total,
    avg7d: Math.round(avg7d),
    isSpike,
  };
}

/**
 * Derives a single, calm, actionable human-readable insight from the current stats scope.
 * Never piles up multiple warnings — surfaces at most 1 highest-value takeaway.
 */
export function buildPrimaryStatsInsight(
  stats: AdvancedStatsData,
  opts: { selectedDeckId: string }
): StatsInsight | null {
  const summary = stats.summary;
  const mb = stats.maturityBreakdown;
  const trActive =
    stats.trueRetention?.selectedPeriod?.overall ??
    stats.trueRetention?.last30d?.overall;
  const hasSingleDeck = opts.selectedDeckId !== 'all' && /^\d+$/.test(opts.selectedDeckId);
  const periodReviews = summary?.reviewsInPeriod ?? summary?.reviewsThisWeek ?? 0;
  const periodMatured = summary?.newlyMaturedInPeriod ?? summary?.newlyMatured7d ?? 0;

  const hasEnoughActivity =
    periodReviews > 0 ||
    (trActive?.total ?? 0) > 0 ||
    (mb?.total ?? 0) > 0;
  if (!hasEnoughActivity) return null;

  // 1. Upcoming 7-day spike -> invite gentle ahead-of-time smoothing
  const peak = detectUpcomingForecastPeak(stats);
  if (peak?.isSpike) {
    return {
      kind: 'peak_ahead',
      tone: 'warning',
      actionKind: 'custom_study_ahead',
      params: {
        days: peak.dayOffset,
        count: peak.total,
      },
    };
  }

  // 2. Selected-period retention noticeably below target (or < 82%)
  if (trActive && trActive.total >= 20) {
    const target = summary?.desiredRetention ?? 90;
    if (trActive.rate < Math.min(82, target - 6)) {
      return {
        kind: 'retention_low',
        tone: 'warning',
        actionKind: hasSingleDeck ? 'deck_options' : null,
        params: {
          rate: trActive.rate,
          target,
        },
      };
    }
    if (trActive.rate >= Math.max(94.5, target + 4.5)) {
      return {
        kind: 'retention_high',
        tone: 'success',
        actionKind: hasSingleDeck ? 'deck_options' : null,
        params: {
          rate: trActive.rate,
          target,
        },
      };
    }
  }

  // 3. Noticeable suspended backlog (>= 15 cards)
  if (mb && mb.suspended >= 15) {
    return {
      kind: 'suspended_backlog',
      tone: 'brand',
      actionKind: 'library_suspended',
      params: {
        count: mb.suspended,
      },
    };
  }

  // 4. Positive reinforcement with golden hour + newly matured cards
  if (summary?.bestHour || periodMatured > 0) {
    const bestHourStr = summary?.bestHour
      ? `${String(summary.bestHour.hourNum).padStart(2, '0')}:00`
      : '';
    return {
      kind: 'steady_golden',
      tone: 'success',
      actionKind: null,
      params: {
        hour: bestHourStr,
        accuracy: summary?.bestHour?.accuracy ?? Math.round(trActive?.rate ?? 0),
        matured: periodMatured,
      },
    };
  }

  return null;
}

/** Computes weekly review delta percentage (null when no prior baseline exists). */
export function computeWeeklyDeltaPct(
  thisWeek: number,
  lastWeek: number
): number | null {
  if (lastWeek <= 0) return null;
  return Math.round(((thisWeek - lastWeek) / lastWeek) * 100);
}
