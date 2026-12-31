// ============================================================================
// Dashboard hero progress ring percentage & ARIA contract tests
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { section, test, equal, ok, doesNotMatch } from '../harness';
import {
  computeHeroProgressRing,
  DashboardView,
  HERO_RING_CIRCUMFERENCE,
  HERO_RING_RADIUS,
} from '../../../frontend/src/components/dashboard/DashboardView';
import { DeckItem } from '../../../frontend/src/bridge/pycmd';
import { getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

function approxEqual(actual: number, expected: number, label: string): void {
  ok(
    Math.abs(actual - expected) < 1e-6,
    `${label}: expected ${expected}, got ${actual}`
  );
}

function renderDashboardWithStats(overrides: {
  completed: number;
  totalTodayWorkload: number;
  totalPending: number;
  dueReview?: number;
  dueNew?: number;
  syncing?: boolean;
  isInitialSyncing?: boolean;
  resolvedLang?: 'zh-CN' | 'en';
  decks?: DeckItem[];
}): string {
  const prev = getAppState();
  try {
    setAppState({
      resolvedLang: overrides.resolvedLang ?? 'zh-CN',
      syncing: overrides.syncing ?? false,
      isInitialSyncing: overrides.isInitialSyncing ?? false,
      syncJustFinished: false,
      decks: overrides.decks ?? prev.decks,
      dashboard: {
        ...prev.dashboard,
        vacation: {
          ...prev.dashboard.vacation,
          isActive: false,
        },
        todayStats: {
          ...prev.dashboard.todayStats,
          completed: overrides.completed,
          totalTodayWorkload: overrides.totalTodayWorkload,
          dailyGoal: overrides.totalTodayWorkload,
          remainingForGoal: overrides.totalPending,
          totalPending: overrides.totalPending,
          dueReview: overrides.dueReview ?? overrides.totalPending,
          dueNew: overrides.dueNew ?? 0,
        },
      },
    });
    const html = renderToStaticMarkup(React.createElement(DashboardView));
    ok(html.length > 0, 'DashboardView rendered empty markup');
    doesNotMatch(html, /undefined|NaN/, 'DashboardView markup leaked undefined or NaN');
    return html;
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      syncing: prev.syncing,
      isInitialSyncing: prev.isInitialSyncing,
      syncJustFinished: prev.syncJustFinished,
      decks: prev.decks,
      dashboard: prev.dashboard,
    });
  }
}

section('dashboard · hero progress ring math & edge cases');

test('empty totalWorkload === 0 with 0 completed yields 0% and full dashoffset', () => {
  const m = computeHeroProgressRing(0, 0);
  equal(HERO_RING_RADIUS, 48);
  equal(m.pct, 0);
  equal(m.progressPct, 0);
  approxEqual(m.strokeDashoffset, HERO_RING_CIRCUMFERENCE, 'empty strokeDashoffset');
});

test('partial workload computes rounded integer percentage and proportional strokeDashoffset', () => {
  const half = computeHeroProgressRing(14, 28);
  equal(half.pct, 0.5);
  equal(half.progressPct, 50);
  approxEqual(half.strokeDashoffset, HERO_RING_CIRCUMFERENCE * 0.5, '50% strokeDashoffset');

  const third = computeHeroProgressRing(1, 3);
  equal(third.progressPct, 33);

  const twoThirds = computeHeroProgressRing(2, 3);
  equal(twoThirds.progressPct, 67);

  const twelveOfTwentyEight = computeHeroProgressRing(12, 28);
  equal(twelveOfTwentyEight.progressPct, 43);
});

test('100% completion and overflow clamp cleanly to 100% and 0 strokeDashoffset', () => {
  const exact = computeHeroProgressRing(28, 28);
  equal(exact.pct, 1);
  equal(exact.progressPct, 100);
  equal(exact.strokeDashoffset, 0);

  const overflow = computeHeroProgressRing(35, 28);
  equal(overflow.pct, 1);
  equal(overflow.progressPct, 100);
  equal(overflow.strokeDashoffset, 0);

  const completedWithZeroWorkload = computeHeroProgressRing(5, 0);
  equal(completedWithZeroWorkload.pct, 1);
  equal(completedWithZeroWorkload.progressPct, 100);
  equal(completedWithZeroWorkload.strokeDashoffset, 0);
});

test('negative or non-finite inputs are clamped safely to zero', () => {
  const negative = computeHeroProgressRing(-4, 10);
  equal(negative.completed, 0);
  equal(negative.progressPct, 0);

  const nonFinite = computeHeroProgressRing(Number.NaN, Number.POSITIVE_INFINITY);
  equal(nonFinite.completed, 0);
  equal(nonFinite.totalWorkload, 0);
  equal(nonFinite.progressPct, 0);
});

section('dashboard · hero progress ring SSR markup & ARIA');

test('normal progress renders 0-100 percentage progressbar ARIA without completed/total subtext', () => {
  const html = renderDashboardWithStats({
    completed: 14,
    totalTodayWorkload: 28,
    totalPending: 14,
    resolvedLang: 'en',
  });
  ok(html.includes('role="progressbar"'), 'missing progressbar role');
  ok(html.includes('aria-valuenow="50"'), 'aria-valuenow should reflect 0-100 percentage (50)');
  ok(html.includes('aria-valuemin="0"'), 'aria-valuemin should be 0');
  ok(html.includes('aria-valuemax="100"'), 'aria-valuemax should be 100 for percentage mode');
  ok(
    html.includes('aria-valuetext="50% · Completed 14 of 28 cards today"'),
    'aria-valuetext should pair percentage with localized tooltip text'
  );
  doesNotMatch(html, /14 \/ 28/, 'ring center should omit completed / totalWorkload subtext');
  ok(html.includes('>%<'), 'ring centerpiece must include % unit');
  ok(html.includes('tabular-nums'), 'ring metrics must use tabular-nums');
  ok(html.includes('dashboard-progress-ring-center'), 'ring center overlay class should be present');
  ok(html.includes('dashboard-progress-ring-value'), 'ring value class should be present for text-box trim');
  ok(html.includes('dashboard-progress-ring-unit'), 'ring unit class should be present for text-box trim');
});

test('0% empty day and 100% done render expected progressbar bounds', () => {
  const emptyHtml = renderDashboardWithStats({
    completed: 0,
    totalTodayWorkload: 0,
    totalPending: 0,
  });
  ok(emptyHtml.includes('aria-valuenow="0"'));
  ok(emptyHtml.includes('aria-valuemax="100"'));
  doesNotMatch(emptyHtml, /0 \/ 0/);

  const doneHtml = renderDashboardWithStats({
    completed: 28,
    totalTodayWorkload: 28,
    totalPending: 0,
  });
  ok(doneHtml.includes('aria-valuenow="100"'));
  ok(doneHtml.includes('aria-valuemax="100"'));
  ok(doneHtml.includes('var(--status-success)'), '100% completion should highlight ring in status-success');
  doesNotMatch(doneHtml, /28 \/ 28/);
});

test('sync-pending state switches progressbar to indeterminate busy mode', () => {
  const syncingHtml = renderDashboardWithStats({
    completed: 14,
    totalTodayWorkload: 28,
    totalPending: 14,
    syncing: true,
  });
  ok(syncingHtml.includes('aria-busy="true"'), 'syncing progressbar should set aria-busy');
  ok(!syncingHtml.includes('aria-valuenow='), 'indeterminate syncing progressbar should omit aria-valuenow');
  ok(syncingHtml.includes('animate-spin'), 'syncing state must keep spinning indicator');
});

test('dashboard hero secondary actions and deck card actions render icon-only with accessible names', () => {
  const sampleDecks: DeckItem[] = [
    {
      id: 'deck-1',
      name: 'Default',
      fullName: 'Default',
      depth: 0,
      isChild: false,
      totalCards: 100,
      dueReview: 10,
      dueNew: 5,
      learnCount: 0,
      reviewCount: 10,
      mastery: 90,
      icon: 'book',
      accent: 'emerald',
      childrenCount: 0,
    },
    {
      id: 'deck-2',
      name: 'DoneDeck',
      fullName: 'DoneDeck',
      depth: 0,
      isChild: false,
      totalCards: 50,
      dueReview: 0,
      dueNew: 0,
      learnCount: 0,
      reviewCount: 0,
      mastery: 100,
      icon: 'code',
      accent: 'indigo',
      childrenCount: 0,
    },
  ];
  const html = renderDashboardWithStats({
    completed: 5,
    totalTodayWorkload: 20,
    totalPending: 15,
    resolvedLang: 'zh-CN',
    decks: sampleDecks,
  });
  ok(html.includes('<span>开始今日学习</span>'), 'primary CTA keeps visible text label');
  ok(html.includes('aria-label="禅模式"'), 'zen mode icon button must have aria-label');
  ok(html.includes('aria-label="自定义学习"'), 'custom study icon button must have aria-label');
  ok(!html.includes('aria-label="轻量复习"'), 'light session entry must be hidden');
  ok(!html.includes('<span>禅模式</span>'), 'zen mode button must omit visible text label');
  ok(!html.includes('<span>自定义学习</span>'), 'custom study button must omit visible text label');
  ok(!html.includes('deck-view-label'), 'deck view button must omit visible text label');
  ok(!html.includes('<span>学习</span>'), 'deck study button must omit visible text label');
  ok(html.includes('aria-label="Default · 去卡片库查看"'), 'deck view button should expose deck-scoped aria-label');
  ok(html.includes('aria-label="Default · 开始今日学习"'), 'deck study button should expose deck-scoped aria-label');
  ok(html.includes('aria-label="DoneDeck · 明日再来"'), 'completed deck study button should expose completion aria-label');
  ok(html.includes('aria-disabled="true"'), 'completed deck study button should use aria-disabled for tooltip/focus access');
});

test('simplified dashboard omits redundant chrome labels and zero-card placeholders', () => {
  const decks: DeckItem[] = [
    {
      id: 'deck-a',
      name: 'Alpha',
      fullName: 'Alpha',
      depth: 0,
      isChild: false,
      totalCards: 40,
      dueReview: 6,
      dueNew: 0,
      learnCount: 0,
      reviewCount: 6,
      mastery: 88,
      icon: 'book',
      accent: 'emerald',
      childrenCount: 0,
    },
    {
      id: 'deck-b',
      name: 'Beta',
      fullName: 'Beta',
      depth: 0,
      isChild: false,
      totalCards: 20,
      dueReview: 0,
      dueNew: 0,
      learnCount: 0,
      reviewCount: 0,
      mastery: 97,
      icon: 'code',
      accent: 'indigo',
      childrenCount: 0,
    },
    {
      id: 'deck-c',
      name: 'Empty',
      fullName: 'Empty',
      depth: 0,
      isChild: false,
      totalCards: 0,
      dueReview: 0,
      dueNew: 0,
      learnCount: 0,
      reviewCount: 0,
      mastery: 0,
      icon: 'folder',
      accent: 'amber',
      childrenCount: 0,
    },
  ];
  const html = renderDashboardWithStats({
    completed: 2,
    totalTodayWorkload: 8,
    totalPending: 6,
    resolvedLang: 'zh-CN',
    decks,
  });
  ok(!html.includes('>今日学习进度<'), 'Hero Zone 2 should omit redundant 今日学习进度 eyebrow');
  ok(!html.includes('<circle cx="8" cy="8" r="6.5"'), 'Streak area should omit standalone info circle icon');
  ok(!html.includes('共 3 个牌组'), 'Section header should omit redundant deck total when no subdecks are collapsed');
  ok(html.includes('group/tip'), 'Dashboard header should keep inline learning tips line');
  ok(!html.includes('>熟记度<'), 'Deck card should omit visible 熟记度 label under percentage');
  ok(!html.includes('无新卡'), 'Deck card should omit zero-value 无新卡 indicator');
  ok(html.includes('待复习 6'), 'Deck card with due reviews keeps due review count');
  ok(html.includes('今日已学完'), 'Completed non-empty 0/0 deck card displays 今日已学完 indicator');
  ok(html.includes('暂无卡片'), 'Empty 0-card deck card displays 暂无卡片 instead of 今日已学完');
  ok(!html.includes('今日暂无到期卡片'), 'Deck cards should not reuse passive 今日暂无到期卡片 copy');
  ok(!html.includes('最近 7 天 · 单位：张'), 'Weekly rhythm card should omit redundant subtitle');
});

test('weekly rhythm bars, avg line, and analytics pills share unified dashboard chart classes', () => {
  const prev = getAppState();
  try {
    setAppState({
      isLoading: false,
      isInitialSyncing: false,
      syncing: false,
      resolvedLang: 'zh-CN',
      accentColor: 'emerald',
      dashboard: {
        ...prev.dashboard,
        vacation: { ...prev.dashboard.vacation, isActive: false },
        heatmap: {
          ...prev.dashboard.heatmap,
          wowChange: '较前 7 天 +39%',
          wowDeltaPct: 39,
        },
        weeklyRhythm: {
          avgSecondsPerCard: 12,
          longestSessionMinutes: 33,
          days: [
            { label: '一', date: '2026-11-16', count: 74, minutes: 15, isToday: false },
            { label: '日', date: '2026-11-22', count: 68, minutes: 14, isToday: true },
          ],
        },
      },
    });
    const html = renderToStaticMarkup(React.createElement(DashboardView));
    ok(html.includes('dashboard-rhythm-bar'), 'Weekly rhythm bars must use .dashboard-rhythm-bar');
    ok(html.includes('data-today="true"'), 'Today bar must expose data-today="true"');
    ok(html.includes('dashboard-rhythm-avg-line'), 'Weekly average line must use .dashboard-rhythm-avg-line');
    ok(html.includes('dashboard-chart-pill'), 'Today pill must use .dashboard-chart-pill');
    ok(html.includes('dashboard-chart-pill--success'), 'Positive WoW pill must use .dashboard-chart-pill--success');
    ok(html.includes('近 7 天已学'), 'Heatmap footer must label rolling 7-day total as 近 7 天已学');
    ok(!html.includes('本周已学'), 'Heatmap footer must not mislabel rolling 7-day total as 本周已学');
    ok(html.includes('较前 7 天 +39%'), 'Heatmap footer must format wowDeltaPct with localized vsPrev7Days');
    ok(html.includes('本周复习节奏'), 'Weekly rhythm card keeps calendar week title 本周复习节奏');
    ok(!html.includes('background-color:#247A4F') && !html.includes('background-color:#BBE2CD'), 'Weekly rhythm bars must not hardcode inline sRGB hexes');

    // Negative delta & non-zh locale must render via frontend i18n instead of backend English fallback
    setAppState({
      resolvedLang: 'en',
      dashboard: {
        ...getAppState().dashboard,
        heatmap: {
          ...getAppState().dashboard.heatmap,
          wowChange: '较前 7 天 -12%',
          wowDeltaPct: -12,
        },
      },
    });
    const htmlEn = renderToStaticMarkup(React.createElement(DashboardView));
    ok(htmlEn.includes('Last 7 Days'), 'English heatmap footer must display Last 7 Days');
    ok(htmlEn.includes('vs prev 7d -12%'), 'English WoW pill must format negative wowDeltaPct via i18n');
    ok(!htmlEn.includes('dashboard-chart-pill--success'), 'Negative wowDeltaPct must not use positive success pill');

    // Null wowDeltaPct falls back cleanly to raw wowChange ('+100%' / '--')
    setAppState({
      resolvedLang: 'zh-CN',
      dashboard: {
        ...getAppState().dashboard,
        heatmap: {
          ...getAppState().dashboard.heatmap,
          wowChange: '+100%',
          wowDeltaPct: null,
        },
      },
    });
    const htmlFallback = renderToStaticMarkup(React.createElement(DashboardView));
    ok(htmlFallback.includes('+100%'), 'Null wowDeltaPct must fall back to raw wowChange string');
    ok(htmlFallback.includes('dashboard-chart-pill--success'), '+100% fallback must keep positive tone');
  } finally {
    setAppState({
      isLoading: prev.isLoading,
      isInitialSyncing: prev.isInitialSyncing,
      syncing: prev.syncing,
      resolvedLang: prev.resolvedLang,
      accentColor: prev.accentColor,
      dashboard: prev.dashboard,
    });
  }
});

test('dashboard greeting subtitle keeps date-row stacked in flow during sync so GreetingVignette never shifts', () => {
  const prev = getAppState();
  try {
    const baseDashboard = {
      ...prev.dashboard,
      greeting: '晚上好',
      userName: '张耀',
      dateDisplay: '11 月 26 日 星期四',
      vacation: { ...prev.dashboard.vacation, isActive: false },
    };

    setAppState({
      isLoading: false,
      isInitialSyncing: false,
      syncing: true,
      syncJustFinished: false,
      showIllustrations: true,
      resolvedLang: 'zh-CN',
      dashboard: baseDashboard,
    });
    const syncingHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(
      syncingHtml.includes('col-start-1 row-start-1 dashboard-date-row') &&
        syncingHtml.includes('invisible pointer-events-none select-none') &&
        syncingHtml.includes('aria-hidden="true"') &&
        (syncingHtml.includes('tabIndex="-1"') || syncingHtml.includes('tabindex="-1"')),
      'Syncing state must keep dashboard-date-row stacked invisibly in the same grid track with tabIndex=-1'
    );
    ok(
      syncingHtml.includes('正在与 AnkiWeb 云端同步') && syncingHtml.includes('greeting-watermark-stage'),
      'Syncing state displays sync status alongside stable greeting watermark'
    );

    setAppState({
      syncing: false,
      syncJustFinished: true,
    });
    const doneHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(
      doneHtml.includes('col-start-1 row-start-1 dashboard-date-row') &&
        doneHtml.includes('invisible pointer-events-none select-none') &&
        doneHtml.includes('同步完成'),
      'syncJustFinished state must keep dashboard-date-row reserved while showing syncCompleted'
    );

    setAppState({
      syncing: false,
      syncJustFinished: false,
    });
    const idleHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(
      idleHtml.includes('col-start-1 row-start-1 dashboard-date-row') &&
        !idleHtml.includes('invisible pointer-events-none select-none'),
      'Idle state reveals dashboard-date-row in the exact same grid cell'
    );
  } finally {
    setAppState({
      isLoading: prev.isLoading,
      isInitialSyncing: prev.isInitialSyncing,
      syncing: prev.syncing,
      syncJustFinished: prev.syncJustFinished,
      showIllustrations: prev.showIllustrations,
      resolvedLang: prev.resolvedLang,
      dashboard: prev.dashboard,
    });
  }
});

test('weekly rhythm footer shows em-dash placeholders when current week has zero reviews', () => {
  const prev = getAppState();
  try {
    setAppState({
      isLoading: false,
      isInitialSyncing: false,
      syncing: false,
      resolvedLang: 'zh-CN',
      dashboard: {
        ...prev.dashboard,
        weeklyRhythm: {
          avgSecondsPerCard: 0,
          longestSessionMinutes: 0,
          days: [
            { label: '一', date: '2026-12-28', count: 0, minutes: 0, isToday: true },
            { label: '二', date: '2026-12-29', count: 0, minutes: 0, isToday: false },
          ],
        },
      },
    });
    const htmlZh = renderToStaticMarkup(React.createElement(DashboardView));
    ok(htmlZh.includes('—'), 'Zero weekly rhythm metrics must render em-dash placeholder');
    ok(!htmlZh.includes('>0秒<'), 'Zero avgSecondsPerCard must not render 0秒');
    ok(!htmlZh.includes('>0 分钟<'), 'Zero longestSessionMinutes must not render 0 分钟');

    setAppState({ resolvedLang: 'en' });
    const htmlEn = renderToStaticMarkup(React.createElement(DashboardView));
    ok(htmlEn.includes('—'), 'English zero weekly rhythm metrics must render em-dash placeholder');
    ok(!htmlEn.includes('>0s<'), 'English zero avgSecondsPerCard must not render 0s');
  } finally {
    setAppState({
      isLoading: prev.isLoading,
      isInitialSyncing: prev.isInitialSyncing,
      syncing: prev.syncing,
      resolvedLang: prev.resolvedLang,
      dashboard: prev.dashboard,
    });
  }
});
