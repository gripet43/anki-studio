// Stats 2.0 Phase 1 insight & peak detection unit tests
import { test, section, ok, equal } from '../harness';
import {
  buildPrimaryStatsInsight,
  computeWeeklyDeltaPct,
  detectUpcomingForecastPeak,
  shouldShowDashboardUpcomingPeak,
  snapAheadPresetDays,
} from '../../../frontend/src/utils/statsInsights';
import type { AdvancedStatsData } from '../../../frontend/src/bridge/pycmd';

function makeStats(overrides?: Partial<AdvancedStatsData>): AdvancedStatsData {
  return {
    maturityBreakdown: {
      newCards: 20,
      learning: 10,
      young: 30,
      mature: 40,
      suspended: 2,
      buried: 0,
      total: 102,
    },
    forecast30d: Array.from({ length: 30 }, (_, i) => ({
      dayOffset: i,
      label: i === 0 ? '今天' : `+${i}d`,
      total: 20,
      mature: 12,
      young: 8,
    })),
    retentionCurve: [],
    hourlyDistribution: [],
    answerButtons: {
      again: 10,
      hard: 15,
      good: 120,
      easy: 25,
      total: 170,
      young: { pass: 50, total: 60, rate: 83.3 },
      mature: { pass: 100, total: 110, rate: 90.9 },
    },
    trueRetention: {
      last30d: {
        young: { pass: 45, total: 50, rate: 90.0 },
        mature: { pass: 91, total: 100, rate: 91.0 },
        overall: { pass: 136, total: 150, rate: 90.7 },
      },
      allTime: {
        young: { pass: 45, total: 50, rate: 90.0 },
        mature: { pass: 91, total: 100, rate: 91.0 },
        overall: { pass: 136, total: 150, rate: 90.7 },
      },
    },
    dailyLoad: 20,
    summary: {
      deckId: 'all',
      newlyMatured7d: 14,
      newlyMatured30d: 42,
      reviewsThisWeek: 180,
      reviewsLastWeek: 150,
      focusMinutesThisWeek: 45,
      desiredRetention: 90,
      bestHour: { hour: '21:00', hourNum: 21, count: 48, accuracy: 94 },
    },
    ...overrides,
  };
}

section('statsInsights · peak detection, human diagnosis & weekly delta');

test('detectUpcomingForecastPeak flags a 7-day spike and ignores flat load', () => {
  const flat = detectUpcomingForecastPeak(makeStats());
  ok(flat !== null && !flat.isSpike, 'flat 20/day load should not trigger spike');

  const spiky = makeStats();
  spiky.forecast30d[3] = { dayOffset: 3, label: '+3d', total: 95, mature: 60, young: 35 };
  const peak = detectUpcomingForecastPeak(spiky);
  ok(peak !== null && peak.isSpike, '95-card day vs ~20 baseline must flag spike');
  equal(peak?.dayOffset, 3);
  equal(peak?.total, 95);
});

test('buildPrimaryStatsInsight prioritizes peak -> retention -> suspended -> steady golden', () => {
  const spiky = makeStats();
  spiky.forecast30d[2] = { dayOffset: 2, label: '+2d', total: 110, mature: 70, young: 40 };
  const peakInsight = buildPrimaryStatsInsight(spiky, { selectedDeckId: 'all' });
  equal(peakInsight?.kind, 'peak_ahead');
  equal(peakInsight?.actionKind, 'custom_study_ahead');

  const lowRet = makeStats({
    trueRetention: {
      last30d: {
        young: { pass: 30, total: 50, rate: 60 },
        mature: { pass: 72, total: 100, rate: 72 },
        overall: { pass: 102, total: 150, rate: 68 },
      },
      allTime: {
        young: { pass: 30, total: 50, rate: 60 },
        mature: { pass: 72, total: 100, rate: 72 },
        overall: { pass: 102, total: 150, rate: 68 },
      },
    },
  });
  const lowInsight = buildPrimaryStatsInsight(lowRet, { selectedDeckId: '10' });
  equal(lowInsight?.kind, 'retention_low');
  equal(lowInsight?.actionKind, 'deck_options');

  const steadyInsight = buildPrimaryStatsInsight(makeStats(), { selectedDeckId: 'all' });
  equal(steadyInsight?.kind, 'steady_golden');
  equal(steadyInsight?.params.hour, '21:00');
  equal(steadyInsight?.params.matured, 14);
});

test('computeWeeklyDeltaPct computes signed percentage and handles zero baseline', () => {
  equal(computeWeeklyDeltaPct(180, 150), 20);
  equal(computeWeeklyDeltaPct(120, 150), -20);
  equal(computeWeeklyDeltaPct(50, 0), null);
});

test('buildPrimaryStatsInsight reads selectedPeriod and newlyMaturedInPeriod when present', () => {
  const periodStats = makeStats({
    trueRetention: {
      last30d: {
        young: { pass: 45, total: 50, rate: 90.0 },
        mature: { pass: 91, total: 100, rate: 91.0 },
        overall: { pass: 136, total: 150, rate: 90.7 },
      },
      selectedPeriod: {
        young: { pass: 20, total: 30, rate: 66.7 },
        mature: { pass: 35, total: 50, rate: 70.0 },
        overall: { pass: 55, total: 80, rate: 68.8 },
      },
      allTime: {
        young: { pass: 45, total: 50, rate: 90.0 },
        mature: { pass: 91, total: 100, rate: 91.0 },
        overall: { pass: 136, total: 150, rate: 90.7 },
      },
    },
    summary: {
      deckId: '10',
      period: '7d',
      periodDays: 7,
      newlyMatured7d: 5,
      newlyMatured30d: 20,
      newlyMaturedInPeriod: 9,
      reviewsThisWeek: 80,
      reviewsLastWeek: 60,
      reviewsInPeriod: 80,
      reviewsPrevPeriod: 60,
      focusMinutesThisWeek: 25,
      focusMinutesInPeriod: 25,
      desiredRetention: 90,
      bestHour: { hour: '21:00', hourNum: 21, count: 48, accuracy: 94 },
    },
  });
  const lowInsight = buildPrimaryStatsInsight(periodStats, { selectedDeckId: '10' });
  equal(lowInsight?.kind, 'retention_low');
  equal(lowInsight?.params.rate, 68.8);

  const steadyStats = makeStats({
    summary: {
      deckId: 'all',
      period: '90d',
      periodDays: 90,
      newlyMatured7d: 5,
      newlyMatured30d: 20,
      newlyMaturedInPeriod: 64,
      reviewsThisWeek: 80,
      reviewsLastWeek: 60,
      reviewsInPeriod: 520,
      reviewsPrevPeriod: 400,
      focusMinutesThisWeek: 25,
      focusMinutesInPeriod: 180,
      desiredRetention: 90,
      bestHour: { hour: '21:00', hourNum: 21, count: 48, accuracy: 94 },
    },
  });
  const steady = buildPrimaryStatsInsight(steadyStats, { selectedDeckId: 'all' });
  equal(steady?.kind, 'steady_golden');
  equal(steady?.params.matured, 64);
});

import { stepRovingIndex } from '../../../frontend/src/hooks/useChartRovingFocus';
import { compareDeckHealthRows, getRetentionTone } from '../../../frontend/src/components/stats/StatsView';
import type { DeckHealthRow } from '../../../frontend/src/bridge/pycmd';

section('useChartRovingFocus · roving keyboard step calculation');

test('stepRovingIndex handles LTR, RTL, Home, End, clamping, and empty counts', () => {
  equal(stepRovingIndex(0, 'ArrowRight', 5, false), 1);
  equal(stepRovingIndex(4, 'ArrowRight', 5, false), 4);
  equal(stepRovingIndex(0, 'ArrowLeft', 5, false), 0);
  equal(stepRovingIndex(2, 'ArrowLeft', 5, false), 1);
  equal(stepRovingIndex(2, 'Home', 5, false), 0);
  equal(stepRovingIndex(2, 'End', 5, false), 4);
  equal(stepRovingIndex(2, 'ArrowRight', 5, true), 1);
  equal(stepRovingIndex(2, 'ArrowLeft', 5, true), 3);
  equal(stepRovingIndex(0, 'ArrowRight', 0, false), null);
  equal(stepRovingIndex(2, 'Enter', 5, false), null);
});

test('getRetentionTone distinguishes 0.0% danger from null neutral and compareDeckHealthRows keeps small samples last', () => {
  equal(getRetentionTone(null, 90), 'neutral');
  equal(getRetentionTone(Number.NaN, 90), 'neutral');
  equal(getRetentionTone(0, 90), 'danger');
  equal(getRetentionTone(85, 90), 'warning');
  equal(getRetentionTone(91, 90), 'success');

  const mkRow = (id: string, total: number, rate: number): DeckHealthRow => ({
    deckId: id,
    deckName: `Deck ${id}`,
    totalCards: 50,
    matureCards: 20,
    maturePct: 40,
    periodReviews: total,
    againRate: 10,
    dueNext7d: 5,
    desiredRetention: 90,
    trueRetention: { pass: Math.round((total * rate) / 100), total, rate },
  });

  const rows = [mkRow('lowSample', 5, 100), mkRow('mid', 20, 82), mkRow('high', 30, 95)];
  const asc = [...rows].sort((a, b) => compareDeckHealthRows(a, b, { key: 'trueRetention', dir: 'asc' }));
  const desc = [...rows].sort((a, b) => compareDeckHealthRows(a, b, { key: 'trueRetention', dir: 'desc' }));
  equal(asc[0].deckId, 'mid');
  equal(asc[1].deckId, 'high');
  equal(asc[2].deckId, 'lowSample', 'insufficient sample (--) must stay last on ascending sort');
  equal(desc[0].deckId, 'high');
  equal(desc[1].deckId, 'mid');
  equal(desc[2].deckId, 'lowSample', 'insufficient sample (--) must stay last on descending sort');
});

test('buildPrimaryStatsInsight respects high desiredRetention and suppresses steady_golden without bestHour', () => {
  const highTargetLowRet = makeStats({
    trueRetention: {
      last30d: {
        young: { pass: 44, total: 50, rate: 88.0 },
        mature: { pass: 88, total: 100, rate: 88.0 },
        overall: { pass: 132, total: 150, rate: 88.0 },
      },
      allTime: {
        young: { pass: 44, total: 50, rate: 88.0 },
        mature: { pass: 88, total: 100, rate: 88.0 },
        overall: { pass: 132, total: 150, rate: 88.0 },
      },
    },
    summary: {
      deckId: '10',
      newlyMatured7d: 5,
      newlyMatured30d: 20,
      reviewsThisWeek: 120,
      reviewsLastWeek: 100,
      focusMinutesThisWeek: 30,
      desiredRetention: 95,
      bestHour: { hour: '21:00', hourNum: 21, count: 48, accuracy: 94 },
    },
  });
  const insight = buildPrimaryStatsInsight(highTargetLowRet, { selectedDeckId: '10' });
  equal(insight?.kind, 'retention_low');

  const noBestHour = makeStats({
    summary: {
      deckId: 'all',
      newlyMatured7d: 10,
      newlyMatured30d: 25,
      reviewsThisWeek: 80,
      reviewsLastWeek: 60,
      focusMinutesThisWeek: 25,
      desiredRetention: 90,
      bestHour: null,
    },
  });
  equal(buildPrimaryStatsInsight(noBestHour, { selectedDeckId: 'all' }), null);
});

test('snapAheadPresetDays maps offsets to CustomStudyModal ahead chips', () => {
  equal(snapAheadPresetDays(1), 1);
  equal(snapAheadPresetDays(2), 3);
  equal(snapAheadPresetDays(3), 3);
  equal(snapAheadPresetDays(4), 5);
  equal(snapAheadPresetDays(5), 5);
  equal(snapAheadPresetDays(6), 7);
  equal(snapAheadPresetDays(7), 7);
});

test('shouldShowDashboardUpcomingPeak enforces all suppression gates', () => {
  const peak = {
    dayOffset: 3,
    targetDate: '2026-11-26',
    count: 108,
    avg7d: 25,
    dailyLoad: 22,
  };
  equal(
    shouldShowDashboardUpcomingPeak({
      peak,
      isSyncPending: false,
      isVacationActive: false,
      hasAvalanche: false,
      dismissedTargetDate: null,
    }),
    true
  );
  equal(
    shouldShowDashboardUpcomingPeak({
      peak: null,
      isSyncPending: false,
      isVacationActive: false,
      hasAvalanche: false,
      dismissedTargetDate: null,
    }),
    false
  );
  equal(
    shouldShowDashboardUpcomingPeak({
      peak: { ...peak, count: 39 },
      isSyncPending: false,
      isVacationActive: false,
      hasAvalanche: false,
      dismissedTargetDate: null,
    }),
    false
  );
  equal(
    shouldShowDashboardUpcomingPeak({
      peak,
      isSyncPending: true,
      isVacationActive: false,
      hasAvalanche: false,
      dismissedTargetDate: null,
    }),
    false
  );
  equal(
    shouldShowDashboardUpcomingPeak({
      peak,
      isSyncPending: false,
      isVacationActive: true,
      hasAvalanche: false,
      dismissedTargetDate: null,
    }),
    false
  );
  equal(
    shouldShowDashboardUpcomingPeak({
      peak,
      isSyncPending: false,
      isVacationActive: false,
      hasAvalanche: true,
      dismissedTargetDate: null,
    }),
    false
  );
  equal(
    shouldShowDashboardUpcomingPeak({
      peak,
      isSyncPending: false,
      isVacationActive: false,
      hasAvalanche: false,
      dismissedTargetDate: '2026-11-26',
    }),
    false
  );
  equal(
    shouldShowDashboardUpcomingPeak({
      peak,
      isSyncPending: false,
      isVacationActive: false,
      hasAvalanche: false,
      dismissedTargetDate: '2026-11-20',
    }),
    true
  );
});
