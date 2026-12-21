// Stats 2.0 Phase 2 Achievement Share Card (Ticket & Polaroid) unit & SSR tests
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test, section, ok, equal } from '../harness';
import {
  StatsShareCardModal,
  buildShareCardMetrics,
  fitCanvasText,
  formatPolaroidQuote,
  getQuotesForLang,
} from '../../../frontend/src/components/stats/StatsShareCardModal';
import { SUPPORTED_LANGUAGES, translate } from '../../../frontend/src/i18n/translations';
import type { AdvancedStatsData } from '../../../frontend/src/bridge/pycmd';

const sampleStats: AdvancedStatsData = {
  maturityBreakdown: {
    newCards: 10,
    learning: 5,
    young: 35,
    mature: 50,
    suspended: 0,
    buried: 0,
    total: 100,
  },
  forecast30d: [],
  retentionCurve: [],
  hourlyDistribution: [],
  answerButtons: {
    again: 5,
    hard: 10,
    good: 80,
    easy: 15,
    total: 110,
    young: { pass: 40, total: 45, rate: 88.9 },
    mature: { pass: 60, total: 65, rate: 92.3 },
  },
  trueRetention: {
    last30d: {
      young: { pass: 40, total: 45, rate: 88.9 },
      mature: { pass: 60, total: 65, rate: 92.3 },
      overall: { pass: 100, total: 110, rate: 90.9 },
    },
    allTime: {
      young: { pass: 40, total: 45, rate: 88.9 },
      mature: { pass: 60, total: 65, rate: 92.3 },
      overall: { pass: 100, total: 110, rate: 90.9 },
    },
  },
  dailyLoad: 18,
  summary: {
    deckId: '10',
    newlyMatured7d: 16,
    newlyMatured30d: 48,
    reviewsThisWeek: 210,
    reviewsLastWeek: 180,
    focusMinutesThisWeek: 95,
    desiredRetention: 90,
    bestHour: { hour: '21:00', hourNum: 21, count: 42, accuracy: 95 },
  },
};

section('statsShareCard · Ticket & Polaroid stationery metrics, quotes & SSR');

test('buildShareCardMetrics formats milestone/weekly numbers and respects hideDeckName', () => {
  const t = (key: Parameters<typeof translate>[1], p?: Record<string, string | number>) =>
    translate('zh-CN', key, p);

  const milestoneAll = buildShareCardMetrics({
    stats: sampleStats,
    mode: 'milestone',
    deckLabel: '全部牌组',
    isSingleDeck: false,
    hideDeckName: false,
    streakDays: 11,
    totalYearReviews: 14483,
    t,
  });
  equal(milestoneAll.heroValue, '14,483');
  equal(milestoneAll.stampBottom, '11 天');
  ok(milestoneAll.detailLines.some((l) => l.includes('21:00')), 'includes golden hour line');

  const milestoneDeck = buildShareCardMetrics({
    stats: sampleStats,
    mode: 'milestone',
    deckLabel: '公考数量关系',
    isSingleDeck: true,
    hideDeckName: true,
    streakDays: 11,
    totalYearReviews: 14483,
    t,
  });
  equal(milestoneDeck.heroValue, '50');
  equal(milestoneDeck.scopeTitle, translate('zh-CN', 'statsSharePrivateScope'));

  const weekly = buildShareCardMetrics({
    stats: sampleStats,
    mode: 'weekly',
    deckLabel: '公考数量关系',
    isSingleDeck: true,
    hideDeckName: false,
    streakDays: 11,
    totalYearReviews: 14483,
    t,
  });
  equal(weekly.heroValue, '210');
  ok(weekly.detailLines[0].includes('1h 35m'), 'includes weekly focus duration');
  ok(getQuotesForLang('zh-CN').length >= 8, 'provides curated persistence quotes');
});

test('StatsShareCardModal renders Ticket & Polaroid style switcher cleanly in SSR', () => {
  const html = renderToStaticMarkup(
    <StatsShareCardModal
      open={true}
      onClose={() => {}}
      stats={sampleStats}
      deckLabel="全部牌组"
      isSingleDeck={false}
      streakDays={11}
      totalYearReviews={14483}
      userDisplayName="张耀"
      customAvatar={{ kind: 'initial' }}
      accentColor="indigo"
      resolvedTheme="light"
      resolvedLang="zh-CN"
      onNotify={() => {}}
    />
  );
  ok(html.includes('<dialog'), 'uses native <dialog>');
  ok(html.includes('stats-share-dialog'), 'applies stats-share-dialog class');
  ok(html.includes('书店票根'), 'renders Ticket style option');
  ok(html.includes('拍立得'), 'renders Polaroid style option');
  ok(html.includes('换一句'), 'renders quote shuffle button');
  ok(html.includes('<canvas'), 'renders preview canvas');
  ok(html.includes('data-share-canvas-loading="true"'), 'shows loading placeholder before first Canvas draw');
  ok(html.includes('正在绘制分享卡…'), 'renders localized rendering status copy');
  ok(!/\stitle=/.test(html), 'no native title= attribute allowed');
});

test('share card provides native quotes for all 16 locales and grapheme-safe truncation', () => {
  const enQuotes = getQuotesForLang('en');
  for (const lang of SUPPORTED_LANGUAGES) {
    const q = getQuotesForLang(lang.id);
    ok(q.length >= 5, `${lang.id} must have curated quotes`);
    if (lang.id !== 'en') {
      ok(q[0] !== enQuotes[0], `${lang.id} quotes must not silently fall back to English`);
    }
  }
  equal(formatPolaroidQuote('Test', 'fr'), '«Test»');
  equal(formatPolaroidQuote('テスト', 'ja'), '「テスト」');
  equal(formatPolaroidQuote('Test', 'de'), '“Test”');

  // Surrogate-pair emoji truncation must never split UTF-16 code units
  const emojiFit = fitCanvasText(
    { measureText: (s) => ({ width: Array.from(s).length * 10 }) },
    '🎉🎊✨📚🔥',
    40
  );
  ok(!/[\uD800-\uDFFF]/.test(emojiFit.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')), 'no lone UTF-16 surrogate');
});
