// ============================================================================
// Render smoke tests (server-side, no DOM needed)
// React 19's renderToStaticMarkup lets us exercise real component code paths in
// Node without jsdom. These are the leaf, prop-driven components — the ones a
// broken refactor silently turns into blank markup.
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { section, test, equal, ok, doesNotMatch } from '../harness';
import { AnkiStudioLogo } from '../../../frontend/src/components/common/AnkiStudioLogo';
import { SyncStateIcon } from '../../../frontend/src/components/common/SyncStateIcon';
import { StreakFlameBackdrop } from '../../../frontend/src/components/dashboard/StreakFlameBackdrop';
import { SyncStatusPill } from '../../../frontend/src/components/dashboard/SyncStatusPill';
import { CardEditorModal } from '../../../frontend/src/components/quick-add/CardEditorModal';
import { DecksView } from '../../../frontend/src/components/decks/DecksView';
import { ReviewerView } from '../../../frontend/src/components/reviewer/ReviewerView';
import { ReviewerImageLightbox } from '../../../frontend/src/components/reviewer/ReviewerImageLightbox';
import { SettingsModal } from '../../../frontend/src/components/settings/SettingsModal';
import { StatsView } from '../../../frontend/src/components/stats/StatsView';
import { VacationModal } from '../../../frontend/src/components/vacation/VacationModal';
import { IcuRescueModal } from '../../../frontend/src/components/vacation/IcuRescueModal';
import {
  BacklogReliefIllustration,
  CelebrationIllustration,
  CountdownCreatedIllustration,
  EmptyStateIllustration,
  GreetingVignette,
  ReviewerCornerDecor,
  SearchEmptyIllustration,
  StatsEmptyIllustration,
  ThanksHeartIllustration,
  ThemedDeckEmblem,
  VacationNapIllustration,
} from '../../../frontend/src/components/common/ThemeIllustrations';
import { ACCENT_COLOR_LIST, defaultShowIllustrationsForAccent } from '../../../frontend/src/utils/themeTokens';
import { translate } from '../../../frontend/src/i18n/translations';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';
import {
  resetReviewFeedbackAudioCache,
  REVIEW_COMPLETE_SOUND_URL,
  REVIEW_CORRECT_SOUND_URL,
  REVIEW_FEEDBACK_AUDIO_VOLUME,
  REVIEW_WRONG_SOUND_URL,
  setReviewFeedbackAudioVolume,
} from '../../../frontend/src/utils/reviewFeedbackAudio';
import {
  ChartTooltipContent,
  ChartTooltipPortal,
  Tooltip,
  TOOLTIP_VARIANT_CLASSES,
} from '../../../frontend/src/components/common/Tooltip';
import {
  HoverCard,
  HOVERCARD_SIZE_CLASSES,
} from '../../../frontend/src/components/common/HoverCard';
import {
  StudioSelect,
  STUDIO_SELECT_SIZE_CLASSES,
} from '../../../frontend/src/components/common/StudioSelect';

function render(element: React.ReactElement): string {
  const html = renderToStaticMarkup(element);
  ok(html.length > 0, 'component rendered empty markup');
  doesNotMatch(html, /undefined|NaN/, 'rendered markup leaked a JS sentinel');
  return html;
}

section('render · AnkiStudioLogo');

test('default logo renders the matte dual-tone titanium split-prism SVG at 24px across all themes', () => {
  const html = render(React.createElement(AnkiStudioLogo));
  ok(html.startsWith('<svg'), `expected an <svg> root, got ${html.slice(0, 30)}`);
  ok(html.includes('width="24"') && html.includes('height="24"'), 'default size is 24px');
  ok(html.includes('viewBox="0 0 24 24"'), 'logo viewBox is part of the brand asset contract');
  ok(html.includes('aria-label="Anki Studio Logo"'), 'logo needs an accessible name');
  ok(html.includes('fill-[#B8BEC8]') && html.includes('dark:fill-[#787E8C]'), 'left facet uses solid matte titanium silver');
  ok(html.includes('fill-[#474C56]') && html.includes('dark:fill-[#E4E7EE]'), 'right facet uses solid slate titanium');
  ok((html.match(/<path/g) || []).length >= 2, 'both prism facets must be present');

  const brandHtml = render(React.createElement(AnkiStudioLogo, { variant: 'brand' }));
  ok(brandHtml.includes('#A1C1E4'), 'brand variant left facet uses soft studio blue');
  ok(brandHtml.includes('#3076C3'), 'brand variant right facet uses primary brand blue');
});

test('size and facet colours are overridable', () => {
  const html = render(
    React.createElement(AnkiStudioLogo, {
      size: 48,
      leftColor: '#111111',
      rightColor: '#222222',
      className: 'brand-mark',
    })
  );
  ok(html.includes('width="48"') && html.includes('height="48"'));
  ok(html.includes('#111111') && html.includes('#222222'));
  ok(html.includes('brand-mark'), 'custom className must be forwarded');
});

section('render · SyncStateIcon');

test('all four sync states render distinct, non-empty markup', () => {
  const states = ['syncing', 'justFinished', 'snapshot', 'unsynced'] as const;
  const markup = states.map((state) => render(React.createElement(SyncStateIcon, { state })));
  equal(new Set(markup).size, states.length, 'each sync state must be visually distinct');
});

test('syncing state spins and justFinished draws a check', () => {
  const syncing = render(React.createElement(SyncStateIcon, { state: 'syncing' }));
  ok(syncing.includes('motion-safe:animate-spin'), 'syncing indicator must animate');
  const finished = render(React.createElement(SyncStateIcon, { state: 'justFinished' }));
  ok(finished.includes('polyline'), 'finished state draws the check polyline');
  ok(finished.includes('--status-success'), 'finished state uses the success token');
});

test('unsynced and snapshot states stay shape-distinct', () => {
  const unsynced = render(React.createElement(SyncStateIcon, { state: 'unsynced' }));
  const snapshot = render(React.createElement(SyncStateIcon, { state: 'snapshot' }));
  ok(unsynced.includes('M2 2l20 20'), 'unsynced state keeps the strike-through diagonal');
  ok(snapshot.includes('M17.5 19H9'), 'snapshot state keeps the cloud path');
  ok(snapshot.includes('--brand-text'), 'snapshot state is brand-tinted');
});

test('size presets map onto the documented Tailwind classes', () => {
  equal(render(React.createElement(SyncStateIcon, { state: 'snapshot', size: 'xs' })).includes('w-3 h-3'), true);
  equal(render(React.createElement(SyncStateIcon, { state: 'snapshot', size: 'sm' })).includes('w-3.5 h-3.5'), true);
  equal(render(React.createElement(SyncStateIcon, { state: 'snapshot', size: 'lg' })).includes('w-4 h-4'), true);
});

section('render · StreakFlameBackdrop');

test('decorative flame is hidden from the accessibility tree', () => {
  const html = render(React.createElement(StreakFlameBackdrop, { isDark: false }));
  ok(html.includes('aria-hidden="true"'), 'pure decoration must not be announced by screen readers');
  ok(html.includes('viewBox="0 0 220 156"'), 'flame viewBox is part of the hero layout contract');
  ok(html.includes('<defs>') && html.includes('radialGradient'), 'flame uses gradient layers');
});

test('dark mode changes the flame atmosphere without changing its geometry', () => {
  const light = render(React.createElement(StreakFlameBackdrop, { isDark: false }));
  const dark = render(React.createElement(StreakFlameBackdrop, { isDark: true }));
  ok(light !== dark, 'isDark must actually affect the rendered output');
  ok(dark.includes('0.38') && light.includes('0.28'), 'dark mode uses stronger flame opacity');
  equal((light.match(/<path/g) || []).length, (dark.match(/<path/g) || []).length, 'geometry must be identical across themes');
});

test('repeated renders stay deterministic in shape', () => {
  const first = render(React.createElement(StreakFlameBackdrop, { isDark: true }));
  const second = render(React.createElement(StreakFlameBackdrop, { isDark: true }));
  equal(first.length, second.length, 'markup length must be stable across renders');
});

section('render · Tooltip & HoverCard (SSR)');

test('Tooltip renders intrinsic enabled trigger cleanly in SSR (closed & controlled open)', () => {
  const closedHtml = render(
    React.createElement(
      Tooltip,
      { content: 'Command Palette', shortcut: 'Cmd+K' },
      React.createElement('button', { type: 'button', 'aria-label': 'Command Palette' }, 'K'),
    ),
  );
  ok(closedHtml.startsWith('<button'), 'enabled intrinsic trigger should not be extra-wrapped');
  ok(closedHtml.includes('aria-label="Command Palette"'));

  const openSsrHtml = render(
    React.createElement(
      Tooltip,
      { content: 'Zoom In', variant: 'compact', open: true },
      React.createElement('button', { type: 'button' }, '+'),
    ),
  );
  ok(openSsrHtml.startsWith('<button') && openSsrHtml.includes('>+<' + '/button>'));
  ok(
    openSsrHtml.includes('aria-describedby='),
    'supplementary open Tooltip must bind aria-describedby on trigger',
  );
  const openDuplicateHtml = render(
    React.createElement(
      Tooltip,
      { content: 'Zoom In', variant: 'compact', open: true },
      React.createElement('button', { type: 'button', 'aria-label': 'Zoom In' }, '+'),
    ),
  );
  ok(
    !openDuplicateHtml.includes('aria-describedby='),
    'auto ariaLabelMode must suppress duplicate aria-describedby when aria-label matches plain content',
  );
  ok(
    TOOLTIP_VARIANT_CLASSES.compact.includes('max-w-[260px]') &&
      TOOLTIP_VARIANT_CLASSES.chart.includes('tabular-nums'),
    'variant class maps must expose compact and chart specs',
  );
});

test('Tooltip wraps disabled native triggers and forwards layout utility tokens', () => {
  const html = render(
    React.createElement(
      Tooltip,
      { content: 'Come back tomorrow', triggerClassName: 'shrink-0' },
      React.createElement(
        'button',
        { type: 'button', disabled: true, className: 'w-full flex-1' },
        'Study',
      ),
    ),
  );
  ok(html.startsWith('<span'), 'disabled native trigger must be wrapped so hover stays active');
  ok(html.includes('w-full') && html.includes('flex-1') && html.includes('shrink-0'));
  ok(html.includes('pointer-events:none'), 'inner disabled button must delegate pointer events');
});

test('ChartTooltipContent and ChartTooltipPortal render SSR-safe chart markup', () => {
  const contentHtml = render(
    React.createElement(ChartTooltipContent, {
      eyebrow: '2026-11-14',
      heading: 'Reviewed 42',
      rows: [
        { label: 'Good', value: '36', tone: 'success' },
        { label: 'Hard', value: '4', tone: 'warning' },
        { label: 'Again', value: '2', tone: 'danger' },
      ],
      footer: 'Retention 95%',
    }),
  );
  ok(contentHtml.includes('tabular-nums'));
  ok(contentHtml.includes('2026-11-14') && contentHtml.includes('Reviewed 42'));
  ok(contentHtml.includes('--status-success-text') && contentHtml.includes('--status-warning-text'));
  ok(contentHtml.includes('Retention 95%'));

  const portalHtml = renderToStaticMarkup(
    React.createElement(ChartTooltipPortal, {
      open: true,
      anchorEl: null,
      content: React.createElement('span', null, '42'),
    }),
  );
  equal(portalHtml, '', 'ChartTooltipPortal must safely render empty string during SSR');
});

test('HoverCard renders disclosure semantics and stays SSR-safe when open', () => {
  const html = render(
    React.createElement(
      HoverCard,
      {
        size: 'sm',
        open: true,
        content: React.createElement('div', null, 'Retention breakdown'),
      },
      React.createElement('button', { type: 'button' }, 'Info'),
    ),
  );
  ok(html.includes('<button type="button"'));
  ok(html.includes('aria-expanded="true"'), 'toggleOnClick HoverCard must expose aria-expanded');
  ok(html.includes('data-hovercard-root='), 'HoverCard must stamp outside-click root marker');
  ok(HOVERCARD_SIZE_CLASSES.sm.includes('w-[220px]') && HOVERCARD_SIZE_CLASSES.md.includes('w-[248px]'));
});

section('render · SyncStatusPill');

test('SyncStatusPill renders full English label without overflow-hidden or leading-none descender clipping', () => {
  const prevState = getAppState();
  try {
    setAppState({
      resolvedLang: 'en',
      syncing: false,
      isInitialSyncing: false,
      syncJustFinished: false,
      lastSyncedTimestamp: Date.now() - 65_000,
    });
    const html = render(React.createElement(SyncStatusPill));
    ok(!html.includes('>Last synced<'), 'Inline sync pill should omit verbose "Last synced" prefix');
    ok(html.includes('aria-label="Last synced '), 'Accessible aria-label should retain full sync context');
    ok(html.includes('1m ago') || html.includes('1'), 'Relative sync timestamp must render');
    ok(!html.includes('overflow-hidden'), 'Snapshot sync pill label must not clip descenders via overflow-hidden');
    ok(!html.includes('leading-none'), 'Sync pill label must avoid leading-none so g/y descenders stay intact');
    ok(html.includes('leading-[1.4]') && html.includes('whitespace-nowrap'));
  } finally {
    setAppState({
      resolvedLang: prevState.resolvedLang,
      syncing: prevState.syncing,
      isInitialSyncing: prevState.isInitialSyncing,
      syncJustFinished: prevState.syncJustFinished,
      lastSyncedTimestamp: prevState.lastSyncedTimestamp,
    });
  }
});

test('SyncStatusPill renders single leading icon across unsynced, snapshot, syncing, justFinished, and shortcut hint states', () => {
  const prevState = getAppState();
  try {
    // 1. Unsynced idle: single muted refresh icon + label
    setAppState({
      resolvedLang: 'zh-CN',
      syncing: false,
      isInitialSyncing: false,
      syncJustFinished: false,
      lastSyncedTimestamp: 0,
      showShortcutHints: false,
    });
    const unsyncedHtml = render(React.createElement(SyncStatusPill));
    equal((unsyncedHtml.match(/<svg\b/g) || []).length, 1, 'unsynced pill should render exactly one SVG icon');
    ok(unsyncedHtml.includes('未同步') && unsyncedHtml.includes('group-hover:rotate-180'));
    ok(!unsyncedHtml.includes('<kbd'), 'shortcut hint hidden when showShortcutHints is false');

    // 2. Synced snapshot + shortcut hint: single refresh icon + <time> + Y keycap
    setAppState({
      lastSyncedTimestamp: Date.now() - 180_000,
      showShortcutHints: true,
    });
    const snapshotHtml = render(React.createElement(SyncStatusPill));
    equal((snapshotHtml.match(/<svg\b/g) || []).length, 1, 'snapshot pill should render exactly one SVG icon');
    ok(snapshotHtml.includes('<time') && snapshotHtml.includes('>Y</kbd>'));

    // 3. Syncing active: single spinning amber refresh icon + shimmer sweep, no ping dot
    setAppState({ syncing: true, syncJustFinished: false });
    const syncingHtml = render(React.createElement(SyncStatusPill));
    equal((syncingHtml.match(/<svg\b/g) || []).length, 1, 'syncing pill should render exactly one SVG icon');
    ok(syncingHtml.includes('motion-safe:animate-spin') && syncingHtml.includes('animate-shimmer-sweep'));
    ok(!syncingHtml.includes('animate-ping'), 'syncing pill should not stack a separate ping dot alongside spinner');

    // 4. Just finished: single green check icon + success label
    setAppState({ syncing: false, syncJustFinished: true });
    const finishedHtml = render(React.createElement(SyncStatusPill));
    equal((finishedHtml.match(/<svg\b/g) || []).length, 1, 'justFinished pill should render exactly one SVG icon');
    ok(finishedHtml.includes('animate-draw-check') && finishedHtml.includes('--status-success'));
  } finally {
    setAppState({
      resolvedLang: prevState.resolvedLang,
      syncing: prevState.syncing,
      isInitialSyncing: prevState.isInitialSyncing,
      syncJustFinished: prevState.syncJustFinished,
      lastSyncedTimestamp: prevState.lastSyncedTimestamp,
      showShortcutHints: prevState.showShortcutHints,
    });
  }
});

section('render · CardEditorModal');

test('open card editor modal renders ui-modal-backdrop without GPU backdrop-blur layers', () => {
  const prevState = getAppState();
  setAppState({
    quickAddOpen: true,
    editingCardData: null,
  });

  try {
    const html = render(React.createElement(CardEditorModal));
    ok(html.includes('ui-modal-backdrop'), 'expected ui-modal-backdrop overlay class');
    ok(html.includes('ui-modal-panel'), 'expected ui-modal-panel container class');
    doesNotMatch(
      html,
      /backdrop-blur/,
      'card editor modal should not mount live backdrop-blur layers over Windows QtWebEngine',
    );
  } finally {
    setAppState({
      quickAddOpen: prevState.quickAddOpen,
      editingCardData: prevState.editingCardData,
    });
  }
});

test('edit mode card editor displays actual noteTypeName instead of mislabeling as basic', () => {
  const prevState = getAppState();
  setAppState({
    resolvedLang: 'zh-CN',
    quickAddOpen: true,
    editingCardData: {
      id: '9001',
      noteId: '9001',
      deckId: '1',
      deckName: 'Default',
      notetypeId: '1795790002',
      noteTypeName: 'Anki Studio Multiple Choice',
      isCloze: false,
      front: '村民 不懂不会 的对策',
      back: '宣传教育引导',
      meaning: '宣传教育引导',
      frontHtml: '村民 不懂不会 的对策',
      backHtml: '宣传教育引导',
      fieldOrder: ['Question', 'Answer', 'Options', 'Explanation'],
      fields: {
        Question: '村民 不懂不会 的对策',
        Answer: '宣传教育引导',
        Options: '',
        Explanation: '',
      },
      tags: [],
      flags: 0,
      suspended: false,
      reps: 1,
      lapses: 0,
      intervalDays: 1,
      stability: 1,
      difficulty: 5,
      lastReviewText: '',
      reading: '',
      etymology: '',
      example: '',
      extraHint: '',
      fullDeckName: 'Default',
      predictions: { again: '<10m', hard: '1d', good: '6d', easy: '10d' },
      history: [],
    } as any,
  });

  try {
    const html = render(React.createElement(CardEditorModal));
    ok(
      html.includes('Anki Studio Multiple Choice'),
      'edit mode header chip must display the card actual noteTypeName'
    );
    doesNotMatch(
      html,
      />基础问答卡</,
      'edit mode header chip must not mislabel an MCQ note as 基础问答卡'
    );
  } finally {
    setAppState({
      resolvedLang: prevState.resolvedLang,
      quickAddOpen: prevState.quickAddOpen,
      editingCardData: prevState.editingCardData,
    });
  }
});

section('render · ThemeIllustrations (unified artworks)');

test('indigo defaults illustrations on and renders zero illustration markup when showIllustrations=false', () => {
  equal(defaultShowIllustrationsForAccent('indigo'), true, 'indigo should default illustrations on');
  const prevState = getAppState();
  setAppState({ accentColor: 'indigo', showIllustrations: false });
  try {
    for (const Comp of [
      GreetingVignette,
      ReviewerCornerDecor,
      CelebrationIllustration,
      EmptyStateIllustration,
      CountdownCreatedIllustration,
      VacationNapIllustration,
      SearchEmptyIllustration,
      BacklogReliefIllustration,
      StatsEmptyIllustration,
      ThanksHeartIllustration,
    ]) {
      equal(renderToStaticMarkup(React.createElement(Comp, { accentColor: 'indigo' })), '');
    }
    equal(
      renderToStaticMarkup(React.createElement(ThemedDeckEmblem, { accentColor: 'indigo', deckAccent: 'indigo' })),
      ''
    );
  } finally {
    setAppState({
      accentColor: prevState.accentColor,
      showIllustrations: prevState.showIllustrations,
    });
  }
});

test('all 8 accent colors (including indigo when enabled) render valid accessible masked unified illustrations across light and dark modes', () => {
  const allAccents = ACCENT_COLOR_LIST.map((a) => a.id);
  const deckSlots = ['indigo', 'blue', 'emerald', 'amber', 'rose', 'purple'] as const;
  for (const accent of allAccents) {
    for (const isDark of [false, true]) {
      const greetingHtml = render(React.createElement(GreetingVignette, { accentColor: accent, isDark, enabled: true }));
      ok(
        greetingHtml.includes('greeting-watermark-stage') &&
          greetingHtml.includes('greeting-watermark-glyph') &&
          greetingHtml.includes(`data-accent="${accent}"`) &&
          greetingHtml.includes('aria-hidden="true"'),
        `${accent}: expected accessible masked greeting watermark`
      );

      const cornerHtml = render(React.createElement(ReviewerCornerDecor, { accentColor: accent, isDark, enabled: true }));
      ok(
        cornerHtml.includes('reviewer-corner-decor') &&
          cornerHtml.includes('reviewer-corner-glyph--left') &&
          cornerHtml.includes('reviewer-corner-glyph--right') &&
          cornerHtml.includes(`data-accent="${accent}"`) &&
          cornerHtml.includes('aria-hidden="true"') &&
          cornerHtml.includes(isDark ? 'opacity-45' : 'opacity-65') &&
          !cornerHtml.includes('<svg'),
        `${accent}/${isDark ? 'dark' : 'light'}: expected accessible masked ReviewerCornerDecor without inline SVG`
      );

      const cornerInspectorHtml = render(
        React.createElement(ReviewerCornerDecor, { accentColor: accent, isDark, enabled: true, inspectorOpen: true })
      );
      ok(
        cornerInspectorHtml.includes('opacity-0'),
        `${accent}: expected ReviewerCornerDecor to hide with opacity-0 when inspectorOpen=true`
      );

      const celebrationHtml = render(React.createElement(CelebrationIllustration, { accentColor: accent, isDark, enabled: true }));
      ok(
        celebrationHtml.includes('celebration-illustration-stage') &&
          celebrationHtml.includes('celebration-illustration-glyph') &&
          celebrationHtml.includes(`data-accent="${accent}"`) &&
          celebrationHtml.includes('aria-hidden="true"') &&
          !celebrationHtml.includes('<svg'),
        `${accent}: expected accessible masked CelebrationIllustration without inline SVG`
      );

      const emptyHtml = render(React.createElement(EmptyStateIllustration, { accentColor: accent, isDark, enabled: true }));
      ok(
        emptyHtml.includes('empty-illustration-stage') &&
          emptyHtml.includes('empty-illustration-glyph') &&
          emptyHtml.includes(`data-accent="${accent}"`) &&
          emptyHtml.includes('aria-hidden="true"') &&
          !emptyHtml.includes('<svg'),
        `${accent}: expected accessible masked EmptyStateIllustration without inline SVG`
      );

      const greetingDoneHtml = render(
        React.createElement(GreetingVignette, { accentColor: accent, isDark, enabled: true, allDone: true })
      );
      ok(
        greetingDoneHtml.includes('greeting-watermark-glyph--done') &&
          greetingDoneHtml.includes('data-done="true"') &&
          greetingDoneHtml.includes(`data-accent="${accent}"`),
        `${accent}: expected off-duty tea-time GreetingVignette when allDone=true`
      );

      const countdownHtml = render(React.createElement(CountdownCreatedIllustration, { accentColor: accent, isDark, enabled: true }));
      ok(
        countdownHtml.includes('countdown-illustration-stage') &&
          countdownHtml.includes('countdown-illustration-glyph') &&
          countdownHtml.includes(`data-accent="${accent}"`) &&
          countdownHtml.includes('aria-hidden="true"') &&
          !countdownHtml.includes('<svg'),
        `${accent}: expected accessible masked CountdownCreatedIllustration without inline SVG`
      );

      for (const [Comp, stageCls, glyphCls] of [
        [VacationNapIllustration, 'vacation-illustration-stage', 'vacation-illustration-glyph'],
        [SearchEmptyIllustration, 'search-empty-illustration-stage', 'search-empty-illustration-glyph'],
        [BacklogReliefIllustration, 'rescue-illustration-stage', 'rescue-illustration-glyph'],
        [StatsEmptyIllustration, 'stats-empty-illustration-stage', 'stats-empty-illustration-glyph'],
        [ThanksHeartIllustration, 'thanks-illustration-stage', 'thanks-illustration-glyph'],
      ] as const) {
        const html = render(React.createElement(Comp, { accentColor: accent, isDark, enabled: true }));
        ok(
          html.includes(stageCls) &&
            html.includes(glyphCls) &&
            html.includes(`data-accent="${accent}"`) &&
            html.includes('aria-hidden="true"') &&
            !html.includes('<svg'),
          `${accent}: expected accessible masked ${stageCls} without inline SVG`
        );
      }

      for (const Comp of [
      GreetingVignette,
      ReviewerCornerDecor,
      CelebrationIllustration,
      EmptyStateIllustration,
      CountdownCreatedIllustration,
      VacationNapIllustration,
      SearchEmptyIllustration,
      BacklogReliefIllustration,
      StatsEmptyIllustration,
      ThanksHeartIllustration,
    ]) {
        equal(
          renderToStaticMarkup(React.createElement(Comp, { accentColor: accent, isDark, enabled: false })),
          '',
          `${accent}: expected enabled=false override to suppress illustration`
        );
      }

      for (const deckAccent of deckSlots) {
        const html = render(
          React.createElement(ThemedDeckEmblem, { accentColor: accent, deckAccent, isDark, enabled: true })
        );
        ok(html.includes('<svg') && html.includes('aria-hidden="true"'), `${accent}/${deckAccent}: expected emblem SVG`);
      }
    }
  }
});

test('showIllustrations=false suppresses all theme illustrations and appearance tab renders Show Illustrations switch', () => {
  const prevState = getAppState();
  setAppState({
    showIllustrations: false,
    accentColor: 'rose',
    resolvedLang: 'zh-CN',
    settingsOpen: true,
    settingsInitialTab: 'appearance',
  });
  try {
    for (const Comp of [
      GreetingVignette,
      ReviewerCornerDecor,
      CelebrationIllustration,
      EmptyStateIllustration,
      CountdownCreatedIllustration,
      VacationNapIllustration,
      SearchEmptyIllustration,
      BacklogReliefIllustration,
      StatsEmptyIllustration,
      ThanksHeartIllustration,
    ]) {
      equal(renderToStaticMarkup(React.createElement(Comp, { accentColor: 'rose' })), '');
    }
    equal(
      renderToStaticMarkup(React.createElement(ThemedDeckEmblem, { accentColor: 'rose', deckAccent: 'indigo' })),
      ''
    );

    const modalHtml = render(React.createElement(SettingsModal));
    ok(modalHtml.includes('显示插画'), 'expected Show Illustrations label in appearance tab');
    ok(
      modalHtml.includes('type="checkbox"') &&
        modalHtml.includes('switch=""') &&
        modalHtml.includes('anki-switch-sm'),
      'expected accessible switch control for 显示插画 in theme color header'
    );
    doesNotMatch(
      modalHtml,
      /纯净默认 · 无插画|植物手账|京都和纸|窗边咖啡馆|橘猫伴读|星夜天文台|云端纸飞机|古典藏书阁/,
      'theme color swatches must not leak obsolete v1.6.0 per-theme illustration pack names'
    );
    ok(
      modalHtml.includes('aria-label="经典蓝"') &&
        modalHtml.includes('aria-label="青瓷绿"'),
      'theme color swatches should expose concise color names'
    );
  } finally {
    setAppState({
      showIllustrations: prevState.showIllustrations,
      accentColor: prevState.accentColor,
      resolvedLang: prevState.resolvedLang,
      settingsOpen: prevState.settingsOpen,
      settingsInitialTab: prevState.settingsInitialTab,
    });
  }
});

section('render · SettingsModal (About tab)');

test('about tab renders only version info, creator info, and accessible anonymous feedback switch', () => {
  const prevState = getAppState();
  setAppState({
    settingsOpen: true,
    settingsInitialTab: 'about',
    resolvedLang: 'zh-CN',
    analyticsEnabled: true,
    envInfo: {
      ...prevState.envInfo,
      studioVersion: '1.6.9',
      platformBadge: 'macOS · 26.9',
    },
  });

  try {
    const html = render(React.createElement(SettingsModal));
    ok(html.includes('v1.6.9'), 'expected version badge');
    const versionMatches = html.match(/v1\.6\.9/g) || [];
    equal(versionMatches.length, 1, 'version badge should appear once without duplication');
    ok(html.includes('macOS · 26.9'), 'expected platform badge');
    ok(html.includes('FSRS Ready'), 'expected engine status');
    ok(
      html.includes('gripet') &&
        html.includes('作者') &&
        html.includes('兴趣驱动 AI 产品建筑师') &&
        html.includes('src="./creator-avatar.jpg"') &&
        html.includes('about-creator-links'),
      'expected refined creator card with name, role badge, photo avatar, and intrinsic flex link row'
    );
    ok(
      html.includes('rel="noopener noreferrer"') &&
        html.includes('github.com/gripet43/anki-studio') &&
        html.includes('https://ankiweb.net/shared/info/1071937836') &&
        !html.includes('?cb=1794962974753') &&
        html.includes(translate('zh-CN', 'aboutAnkiwebLikeHint')),
      'expected secure external links including clean AnkiWeb upvote link and top-right Rate This hint'
    );
    ok(
      html.includes('type="checkbox"') && html.includes('switch=""') && html.includes('aria-describedby='),
      'expected accessible native switch input linked to description'
    );
    ok(html.includes('role="list"'), 'expected Safari-safe explicit list role');
    doesNotMatch(
      html,
      /沉浸式桌面界面|设计理念：把专注还给你|已开启|匿名使用统计/,
      'about tab should omit legacy cards, duplicate version, and duplicate feedback status labels'
    );
  } finally {
    setAppState({
      settingsOpen: prevState.settingsOpen,
      settingsInitialTab: prevState.settingsInitialTab,
      resolvedLang: prevState.resolvedLang,
      analyticsEnabled: prevState.analyticsEnabled,
      envInfo: prevState.envInfo,
    });
  }
});

test('ReviewerView session-complete screen renders semantic article, subgrid stats, and unified equal-height action buttons', () => {
  const prev = getAppState();
  setAppState({
    inReviewMode: true,
    isSessionComplete: true,
    resolvedLang: 'zh-CN',
    theme: 'light',
    systemDark: false,
    accentColor: 'emerald',
    sessionStudiedCount: 12,
    sessionCorrectCount: 11,
    sessionTotalTimeMs: 150000,
    reviewScopeDeckId: '1',
    pendingDayRollover: null,
  });
  try {
    const html = renderToStaticMarkup(React.createElement(ReviewerView));
    const rootClassMatch = html.match(/^<div class="([^"]+)"/);
    ok(Boolean(rootClassMatch), 'expected session-complete root container');
    ok(
      !rootClassMatch![1].includes('ui-view-enter'),
      'session-complete fullscreen backdrop must stay opaque without ui-view-enter (prevents underlying Dashboard/Sidebar flash)'
    );
    ok(
      html.includes('<article class="reviewer-card-shell reviewer-complete-card ui-card-enter'),
      'expected semantic <article> card container with smooth inner ui-card-enter animation'
    );
    ok(html.includes('<header class="reviewer-complete-header">'), 'expected <header> region inside completion card');
    ok(html.includes('<h2 class="reviewer-complete-title">恭喜完成当前牌组复习！</h2>'), 'expected balanced heading');
    ok(html.includes('<div class="reviewer-complete-stats">'), 'expected 3-col subgrid stats container');
    ok(html.includes('reviewer-complete-stat-value--success'), 'expected single semantic success accent on accuracy only');
    ok(html.includes('<footer class="reviewer-complete-actions">'), 'expected <footer> action group');
    const btns = Array.from(html.matchAll(/class="reviewer-complete-btn reviewer-complete-btn--(primary|secondary)"/g));
    equal(btns.length, 2, 'expected both session-complete actions to share .reviewer-complete-btn sizing');
    ok(!html.includes('>Esc<'), 'session-complete footer hides Esc hint when showShortcutHints is false');
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
      accentColor: prev.accentColor,
      sessionStudiedCount: prev.sessionStudiedCount,
      sessionCorrectCount: prev.sessionCorrectCount,
      sessionTotalTimeMs: prev.sessionTotalTimeMs,
      reviewScopeDeckId: prev.reviewScopeDeckId,
      pendingDayRollover: prev.pendingDayRollover,
    });
  }
});

test('ReviewerView respects showShortcutHints toggle for Show Answer Space, Flag Cmd 1-7, and footer hints', () => {
  const prev = getAppState();
  const sampleCard = {
    id: '101',
    noteId: '201',
    deckId: '1',
    deckName: 'Default',
    front: 'Front Question',
    back: 'Back Answer',
    tags: [],
    flag: 0,
    audioFiles: [],
    frontAudioFiles: [],
    backAudioFiles: [],
    hints: [],
    history: [],
    fields: { Front: 'Front Question', Back: 'Back Answer' },
    predictions: { again: '1m', hard: '6m', good: '10m', easy: '4d' },
  } as any;
  try {
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      isCardFlipped: false,
      inspectorOpen: true,
      showShortcutHints: false,
      resolvedLang: 'zh-CN',
      reviewQueue: [sampleCard],
      currentCardIndex: 0,
    });
    const hiddenHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(hiddenHtml.includes('显示答案'), 'Show Answer button still renders label');
    ok(!hiddenHtml.includes('<kbd'), 'ReviewerView renders zero <kbd> badges when showShortcutHints is false');
    ok(!hiddenHtml.includes('Cmd 1-7'), 'Flag panels hide Cmd 1-7 hint when showShortcutHints is false');

    setAppState({ showShortcutHints: true });
    const visibleHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(visibleHtml.includes('Space / Enter'), 'Show Answer reveals Space / Enter when showShortcutHints is true');
    ok(visibleHtml.includes('Cmd 1-7'), 'Flag panels reveal Cmd 1-7 when showShortcutHints is true');
    ok(visibleHtml.includes('reviewer-dock-grid'), 'renders single-row three-column reviewer dock');
    ok(visibleHtml.includes('reviewer-dock-wing--start'), 'renders session studied start wing');
    ok(visibleHtml.includes('reviewer-dock-wing--end'), 'renders session accuracy end wing');
    ok(!visibleHtml.includes('reviewer-meta-btn'), 'does not duplicate bottom Card Info button');
    ok(visibleHtml.includes('data-hidden-by-inspector="true"'), 'fades end wing when inspector is open');

    setAppState({ inspectorOpen: false, showShortcutHints: false });
    const closedInspectorHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(closedInspectorHtml.includes('data-hidden-by-inspector="false"'), 'shows end wing when inspector is closed');
    ok(closedInspectorHtml.includes('py-4') && closedInspectorHtml.includes('px-6 py-5 sm:px-7 sm:py-6'), 'uses calm padding for standard cards');

    setAppState({
      reviewQueue: [
        {
          ...sampleCard,
          needsSandbox: true,
          sandboxFrontHtml: '<div>Complex Medical Card</div>',
          sandboxBackHtml: '<div>Answer</div>',
        },
      ],
    });
    const sandboxHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(sandboxHtml.includes('py-3'), 'tightens stage vertical padding on sandbox cards');
    ok(sandboxHtml.includes('px-5 py-4 sm:px-6 sm:py-4'), 'tightens outer card shell padding on sandbox cards');
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      isCardFlipped: prev.isCardFlipped,
      inspectorOpen: prev.inspectorOpen,
      showShortcutHints: prev.showShortcutHints,
      resolvedLang: prev.resolvedLang,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
    });
  }
});

test('ReviewerView side dock renders full-height reading stage, right control rail with two-line spacious actions, and non-shifting inspector', () => {
  const prev = getAppState();
  const sampleCard = {
    id: '202',
    noteId: 'n-202',
    notetypeId: 'nt-basic',
    noteTypeName: 'Basic',
    deckId: '1',
    deckName: 'Salivary Pathology',
    front: 'Pleomorphic adenoma',
    back: 'Mixed tumor',
    meaning: 'Mixed tumor',
    frontHtml: 'Pleomorphic adenoma',
    backHtml: 'Mixed tumor',
    tags: [],
    flags: 0,
    audioFiles: [],
    frontAudioFiles: [],
    backAudioFiles: [],
    history: [],
    fields: { Front: 'Pleomorphic adenoma', Back: 'Mixed tumor' },
    predictions: { again: '<10m', hard: '4d', good: '5d', easy: '7d' },
  } as any;
  try {
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      inlineEditing: false,
      inspectorOpen: false,
      isCardFlipped: false,
      answerButtonMode: 'binary',
      reviewDockPosition: 'side',
      resolvedLang: 'zh-CN',
      reviewQueue: [sampleCard],
      currentCardIndex: 0,
    });
    const unflippedHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(unflippedHtml.includes('data-dock-position="side"'), 'expected data-dock-position="side" on root');
    ok(unflippedHtml.includes('reviewer-side-rail'), 'expected right-side control rail');
    ok(unflippedHtml.includes('reviewer-side-stage'), 'expected full-height left reading stage');
    ok(unflippedHtml.includes('reviewer-side-cta-flip'), 'expected full-width Show Answer action in rail');
    ok(unflippedHtml.includes('reviewer-pull-flip-icon'), 'expected rotatable pull-flip chevron icon');
    ok(
      unflippedHtml.indexOf('reviewer-pull-flip-pill') !== -1 &&
        unflippedHtml.indexOf('reviewer-pull-flip-pill') <
          unflippedHtml.indexOf('reviewer-gesture-stage'),
      'pull-to-flip pill must mount outside scrollable stageScrollRef container'
    );
    ok(!unflippedHtml.includes('reviewer-bottom-dock'), 'side mode must not render bottom dock');
    ok(!unflippedHtml.includes('reviewer-header'), 'side mode must not render top header bar');

    setAppState({ isCardFlipped: true, answerButtonMode: 'binary' });
    const binaryHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(
      binaryHtml.includes('reviewer-swipe-stamp-ivl') &&
        binaryHtml.includes('5d') &&
        binaryHtml.includes('&lt;10m'),
      'swipe stamps should render FSRS interval predictions'
    );
    ok(
      binaryHtml.includes('bg-[var(--status-success-soft)]') &&
        binaryHtml.includes('text-[var(--status-success)]'),
      'side binary Good button must keep fixed semantic success colors'
    );
    ok(binaryHtml.includes('本轮完成卡片') && binaryHtml.includes('记忆正确率'), 'expected session stats footer inside rail');

    setAppState({ isCardFlipped: true, answerButtonMode: 'four', inspectorOpen: true });
    const fourInspectorHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(fourInspectorHtml.includes('reviewer-side-cta-btn'), 'expected two-line spacious 4-button actions in rail');
    ok(
      fourInspectorHtml.includes('data-shifted="false"') &&
        !fourInspectorHtml.includes('-translate-x-28'),
      'side mode stage must not shift horizontally when inspector opens'
    );
    ok(fourInspectorHtml.includes('reviewer-inspector'), 'inspector drawer must still mount in side mode');
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      inlineEditing: prev.inlineEditing,
      inspectorOpen: prev.inspectorOpen,
      isCardFlipped: prev.isCardFlipped,
      answerButtonMode: prev.answerButtonMode,
      reviewDockPosition: prev.reviewDockPosition,
      resolvedLang: prev.resolvedLang,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
    });
  }
});

test('DecksView create deck CTA renders single leading plus without duplicate prefix', () => {
  const prev = getAppState();
  setAppState({ resolvedLang: 'zh-CN', theme: 'light', systemDark: false });
  try {
    const zhHtml = renderToStaticMarkup(React.createElement(DecksView));
    ok(zhHtml.includes('<span>+ 新建牌组</span>'), 'expected single + prefix for newDeckBtn in zh-CN');
    doesNotMatch(zhHtml, /\+\s*\+/, 'must never render double plus prefix (+ +)');

    setAppState({ resolvedLang: 'en' });
    const enHtml = renderToStaticMarkup(React.createElement(DecksView));
    ok(enHtml.includes('<span>+ New Deck</span>'), 'expected single + prefix for newDeckBtn in en');
    doesNotMatch(enHtml, /\+\s*\+/, 'must never render double plus prefix (+ +)');
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
    });
  }
});

section('render · SettingsModal comprehensive audit refactor');

test('SettingsModal enforces ARIA tablist semantics, de-noised tabs, schematics, separated keycaps, and safe native action', () => {
  const prev = getAppState();
  try {
    // 1. Appearance tab + shell
    setAppState({
      settingsOpen: true,
      settingsInitialTab: 'appearance',
      resolvedLang: 'zh-CN',
      theme: 'light',
      systemDark: false,
      customNickname: '张耀',
      dashboard: { ...prev.dashboard, userName: '张耀' },
      reviewContentScale: 110,
      reviewStageWidth: 'wide',
    });
    const appHtml = render(React.createElement(SettingsModal));
    ok(appHtml.includes('role="tablist"'), 'expected vertical tablist semantics');
    ok(appHtml.includes('aria-orientation="vertical"'), 'expected vertical tablist orientation');
    ok(appHtml.includes('role="tab"'), 'expected role="tab" on sidebar buttons');
    ok(appHtml.includes('role="tabpanel"'), 'expected role="tabpanel" on content pane');
    ok(appHtml.includes('ui-tab-enter'), 'expected subtle .ui-tab-enter wrapper for tab switches');
    ok(appHtml.includes('overscroll-contain'), 'expected scroll containment on tabpanel');
    ok(appHtml.includes('<details class="group studio-details">'), 'expected collapsible <details> disclosure with .studio-details for language selector');
    ok(appHtml.includes('settings-text-input'), 'expected crisp accessible .settings-text-input field');
    ok(appHtml.includes('aria-label="清空"'), 'expected 1-click clear button when nickname is populated');
    ok(
      appHtml.indexOf('aria-label="上传头像"') !== -1 &&
        appHtml.indexOf('aria-label="上传头像"') < appHtml.indexOf('aria-label="默认首字母"'),
      'upload action should sit in the header row rather than wrapping below presets'
    );
    doesNotMatch(appHtml, /当前生效名称：张耀/, 'duplicate active-name helper should hide when input already shows it');
    doesNotMatch(appHtml, /明亮柔和纸感/, 'appearance theme cards must omit marketing prose');
    doesNotMatch(appHtml, /所有偏好自动持久化至本地插件配置/, 'appearance tab must omit top essay subtitle');
    doesNotMatch(appHtml, /\btitle="/, 'SettingsModal must never emit raw HTML title= attributes');
    doesNotMatch(
      appHtml,
      /backdrop-blur/,
      'SettingsModal should not mount live backdrop-blur layers over Windows QtWebEngine'
    );

    // 2. Answer tab
    setAppState({ settingsInitialTab: 'answer' });
    const ansHtml = render(React.createElement(SettingsModal));
    ok(ansHtml.includes('<fieldset class="reviewer-width-fieldset"'), 'expected semantic <fieldset> radio groups');
    ok(ansHtml.includes('name="settings-answer-mode"'), 'expected native radio inputs for answer mode');
    ok(ansHtml.includes('name="settings-review-scale"'), 'expected native radio inputs for scale track');
    ok(ansHtml.includes('settings-segmented-bar'), 'expected full-width unified segmented bar for scale options');
    ok(ansHtml.includes('name="settings-stage-width"'), 'expected native radio inputs for stage width');
    ok(ansHtml.includes('name="settings-dock-position"'), 'expected native radio inputs for dock position');
    ok(ansHtml.includes('divide-y'), 'expected clean hairline divider separating scale and width sections');
    ok(ansHtml.includes('<svg'), 'expected AnswerModeGlyph & ReviewerWidthGlyph schematics in settings answer tab');
    doesNotMatch(ansHtml, /max-w-md|1 · 2/, 'answer mode cards should span full width with schematics instead of 1 · 2 text');
    ok(ansHtml.includes('恢复默认'), 'expected contextual reset link when scale or width is customized');
    doesNotMatch(ansHtml, /揭示答案时自动播放背面音频/, 'answer audio toggles must avoid duplicate stacked subtitles');
    ok(ansHtml.includes('触控板滑动手势'), 'expected Trackpad Swipe Gestures toggle card in Answer tab');
    ok(
      ansHtml.includes('class="anki-switch shrink-0"') && ansHtml.includes('aria-checked="true"'),
      'swipe gestures switch should render as accessible enabled anki-switch'
    );
    ok(
      ansHtml.includes('左滑动作') && ansHtml.includes('右滑动作') && ansHtml.includes('role="combobox"'),
      'expected customizable Left/Right swipe action StudioSelect controls in Answer tab'
    );
    doesNotMatch(ansHtml, /<select\b/, 'Answer tab must use StudioSelect rather than native <select>');
    doesNotMatch(ansHtml, /\btitle="/, 'SettingsModal Answer tab must never emit raw HTML title= attributes');
    doesNotMatch(ansHtml, /backdrop-blur/, 'SettingsModal Answer tab must not mount live backdrop-blur layers');

    // 3. Shortcuts tab
    setAppState({ settingsInitialTab: 'shortcuts' });
    const scHtml = render(React.createElement(SettingsModal));
    ok(scHtml.includes('<dl'), 'expected semantic description list for shortcuts');
    ok(scHtml.includes('settings-keycap'), 'expected optically trimmed .settings-keycap keycaps');
    doesNotMatch(scHtml, /<kbd[^>]*>[^<]*遗忘/, 'rating prose must never be wrapped inside <kbd>');
    ok(scHtml.includes('卡片信息') && scHtml.includes('旗标') && scHtml.includes('展开下一条提示'), 'expected complete reviewer shortcut entries');

    // 4. Sync tab (crisp vector SyncArrowsIcon, no Unicode ⟳ glyph)
    setAppState({ settingsInitialTab: 'sync' });
    const syncHtml = render(React.createElement(SettingsModal));
    ok(syncHtml.includes('<svg') && syncHtml.includes('立即同步'), 'expected crisp SVG icon inside sync CTA button');
    doesNotMatch(syncHtml, /⟳/, 'sync CTA must use crisp vector SVG rather than Unicode ⟳ glyph');

    // 5. Maintenance tab
    setAppState({ settingsInitialTab: 'maintenance' });
    const maintHtml = render(React.createElement(SettingsModal));
    ok(maintHtml.includes('divide-y'), 'expected single-level divide-y diagnostics card without box-in-box nesting');
    ok(maintHtml.includes('role="status"') && maintHtml.includes('aria-live="polite"'), 'expected polite live status regions');
    doesNotMatch(maintHtml, />\s*[↓↑]\s*</, 'import/export cards must render SVG Download/Upload icons rather than text arrows');
    doesNotMatch(maintHtml, /1\.\s*检查数据库完整性|2\.\s*清理空白卡片|3\.\s*检查冗余媒体文件/, 'independent diagnostics must omit fake step numbers');

    // 5. Native tab
    setAppState({ settingsInitialTab: 'native' });
    const nativeHtml = render(React.createElement(SettingsModal));
    ok(nativeHtml.includes('btn-secondary'), 'expected neutral secondary action button for safe native mode switch');
    doesNotMatch(nativeHtml, /--status-danger/, 'safe reversible native mode tab must never use danger red');
  } finally {
    setAppState({
      settingsOpen: prev.settingsOpen,
      settingsInitialTab: prev.settingsInitialTab,
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
      reviewContentScale: prev.reviewContentScale,
      reviewStageWidth: prev.reviewStageWidth,
      customNickname: prev.customNickname,
      dashboard: prev.dashboard,
    });
  }
});

section('render · VacationModal & IcuRescueModal');

test('VacationModal renders StudioDurationControl presets + slider without cryptic 3d suffix', () => {
  const prev = getAppState();
  setAppState({
    vacationModalOpen: true,
    vacationModalTab: 'status',
    resolvedLang: 'zh-CN',
    theme: 'light',
    systemDark: false,
    dashboard: {
      ...prev.dashboard,
      vacation: { isActive: false },
    },
  });
  try {
    const html = renderToStaticMarkup(React.createElement(VacationModal));
    ok(html.includes('role="tablist"') && html.includes('role="tab"') && html.includes('role="tabpanel"'), 'expected semantic tablist/tab/tabpanel roles');
    ok(html.includes('<fieldset class="vacation-duration-fieldset">'), 'expected semantic fieldset for duration presets');
    ok(html.includes('class="studio-range-slider"') && html.includes('type="range"'), 'expected branded native range slider');
    ok(/<label for="([^"]+)"[^>]*>休假时长<\/label>/.test(html), 'expected <label for> bound to duration range input');
    ok(html.includes('aria-valuetext="3 天"'), 'expected localized aria-valuetext on slider');
    ok(/aria-pressed="true"[^>]*>[\s\S]*?<span>3[\s\S]*?天<\/span><\/button>/.test(html), 'expected active preset button with check indicator');
    ok(html.includes('vacation-safeguards-chevron') && html.includes('anki-switch anki-switch-sm'), 'expected disclosure chevron and native/fallback switches for safeguards');
    doesNotMatch(html, />\s*3d\s*</, 'must not render cryptic English 3d abbreviation');
  } finally {
    setAppState({
      vacationModalOpen: prev.vacationModalOpen,
      vacationModalTab: prev.vacationModalTab,
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
      dashboard: prev.dashboard,
    });
  }
});

test('IcuRescueModal shares Studio modal shell, choice cards, range slider, and semantic history tab', () => {
  const prev = getAppState();
  setAppState({
    icuModalOpen: true,
    icuModalTab: 'rescue',
    resolvedLang: 'zh-CN',
    theme: 'light',
    systemDark: false,
    dashboard: {
      ...prev.dashboard,
      backlog: { ...prev.dashboard.backlog, totalDue: 28, suggestedDays: 7 },
    },
  });
  try {
    const html = renderToStaticMarkup(React.createElement(IcuRescueModal));
    ok(html.includes('vacation-modal-panel') && html.includes('role="tablist"'), 'expected unified Studio modal shell & tablist');
    ok(html.includes('减负记录') && !html.includes('休假记录'), 'expected rescue-specific history tab label');
    ok(html.includes('vacation-choice-card') && html.includes('aria-pressed="true"'), 'expected unified strategy choice cards');
    ok(html.includes('class="studio-range-slider"') && html.includes('min="2"') && html.includes('max="30"'), 'expected shared range slider 2..30');
    ok(html.includes('aria-valuetext="7 天"') && html.includes('执行平摊方案 (7 天)'), 'expected localized unit on slider & CTA');
    doesNotMatch(html, /\(\s*7d\s*\)|>\s*2d\s*<|>\s*30d\s*</, 'must not render raw d suffixes');
  } finally {
    setAppState({
      icuModalOpen: prev.icuModalOpen,
      icuModalTab: prev.icuModalTab,
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
      dashboard: prev.dashboard,
    });
  }
});

section('render · ReviewerImageLightbox');

test('ReviewerImageLightbox renders unified .reviewer-lightbox presence container and stage', () => {
  const html = render(
    React.createElement(ReviewerImageLightbox, {
      target: { mode: 'img', src: 'https://example.invalid/sample.png', alt: 'Sample' },
      presenceState: 'entering',
      onClose: () => {},
    })
  );
  ok(html.includes('reviewer-lightbox'), 'expected .reviewer-lightbox root class');
  ok(html.includes('reviewer-lightbox-stage'), 'expected .reviewer-lightbox-stage zoom isolation wrapper');
  ok(html.includes('data-state="entering"'), 'expected presence state data-state attribute');
});

section('render · StudioSelect');

test('StudioSelect renders accessible combobox trigger and SSR-safe closed state', () => {
  const html = render(
    React.createElement(StudioSelect, {
      id: 'deck-select-test',
      value: 'deck-2',
      options: [
        { value: 'deck-1', label: '4000 Words' },
        { value: 'deck-2', label: 'Default' },
        { value: 'deck-3', label: '错题' },
      ],
      onChange: () => {},
      ariaLabel: 'Deck',
      size: 'md',
    }),
  );
  ok(html.includes('role="combobox"'), 'StudioSelect trigger must expose role="combobox"');
  ok(html.includes('aria-haspopup="listbox"'), 'StudioSelect trigger must declare listbox popup');
  ok(html.includes('aria-expanded="false"'), 'Closed StudioSelect must set aria-expanded="false"');
  ok(html.includes('id="deck-select-test"'), 'StudioSelect must forward id for label htmlFor binding');
  ok(html.includes('>Default<'), 'StudioSelect must display active option label');
  ok(html.includes('ui-select-trigger') && html.includes('ui-select-chevron'), 'StudioSelect classes must be present');
  ok(
    STUDIO_SELECT_SIZE_CLASSES.sm.includes('h-8') &&
      STUDIO_SELECT_SIZE_CLASSES.md.includes('h-9') &&
      STUDIO_SELECT_SIZE_CLASSES.lg.includes('h-10'),
    'StudioSelect size scale must expose sm/md/lg heights',
  );
});

section('render · StatsView');

test('StatsView renders minimal headers, SVG retention spline, proportional bars, and accessible retention table', () => {
  const prev = getAppState();
  setAppState({
    resolvedLang: 'zh-CN',
    theme: 'light',
    systemDark: false,
    isInitialSyncing: false,
    syncing: false,
    syncJustFinished: false,
    dashboard: {
      ...prev.dashboard,
      heatmap: {
        ...prev.dashboard.heatmap,
        totalYearReviews: 13925,
        retentionRate: 90,
      },
    },
    advancedStats: {
      maturityBreakdown: {
        mature: 1582,
        young: 148,
        learning: 1,
        newCards: 3579,
        suspended: 51,
        buried: 0,
        total: 5361,
      },
      forecast30d: Array.from({ length: 30 }, (_, i) => ({
        dayOffset: i,
        label: i === 0 ? '今天' : `+${i}d`,
        mature: i % 3 === 0 ? 0 : 25,
        young: i % 3 === 0 ? 0 : 15,
        total: i % 3 === 0 ? 0 : 40,
      })),
      retentionCurve: Array.from({ length: 12 }, (_, i) => ({
        period: `W-${12 - i}`,
        retentionRate: i === 11 ? 89.8 : 85 + (i % 5),
        lapseRate: 10,
        reviews: 120 + i * 10,
      })),
      hourlyDistribution: Array.from({ length: 24 }, (_, h) => ({
        hour: `${String(h).padStart(2, '0')}:00`,
        count: h === 20 ? 2174 : h * 15,
        accuracy: h === 20 ? 91 : 85,
      })),
      answerButtons: {
        again: 1577,
        hard: 127,
        good: 9589,
        easy: 2632,
        total: 13925,
        young: { pass: 850, total: 1000, rate: 85 },
        mature: { pass: 910, total: 1000, rate: 91 },
      },
      trueRetention: {
        last30d: {
          overall: { pass: 855, total: 994, rate: 86 },
          young: { pass: 87, total: 100, rate: 87 },
          mature: { pass: 768, total: 894, rate: 85.9 },
        },
        allTime: {
          overall: { pass: 9794, total: 11073, rate: 88.4 },
          young: { pass: 892, total: 1000, rate: 89.2 },
          mature: { pass: 8902, total: 10073, rate: 88.4 },
        },
      },
      dailyLoad: 40.8,
    },
  });
  try {
    const html = render(React.createElement(StatsView));
    ok(html.includes('>学习统计<'), 'expected concise single-line page title');
    doesNotMatch(html, /基于 Anki 原生 revlog/, 'verbose marketing page subtitle must stay off page face');
    doesNotMatch(html, /20:00:00/, 'peak hour badge must not double-append :00');
    ok(html.includes('20:00 · 91%'), 'expected concise peak hour badge');
    doesNotMatch(html, /#FF9F0A/i, 'low-contrast hardcoded #FF9F0A must be removed');
    doesNotMatch(html, /\(30d \/ All\)/, 'hardcoded English (30d / All) must be replaced by localized table headers');
    ok(html.includes('86.0%') && html.includes('88.4%'), 'True Retention KPIs must use consistent 1-decimal formatting');
    ok(html.includes('<svg viewBox="0 0 420 140"') && html.includes('vector-effect="non-scaling-stroke"'), 'retention card must render smooth SVG spline');
    ok(html.includes('aria-valuemax="100"'), 'Answer Buttons progress bars must scale against 100% total share');
    ok(html.includes('<table') && html.includes('scope="col"') && html.includes('scope="row"'), 'True Retention breakdown must use an accessible semantic table');
    ok(html.includes('dashboard-surface') && html.includes('max-w-[1440px]'), 'StatsView must share Dashboard surface & max-width shell');
    ok(
      html.includes('stats-overview-shell') &&
        html.includes('stats-kpi-grid') &&
        (html.match(/<article[^>]*stats-kpi-card/g) || []).length === 4,
      'StatsView overview must render 4 semantic <article> KPI cards for all-decks scope inside container-queried bento grid'
    );
    ok(
      html.includes('stats-kpi-meter') && html.includes('group/tip'),
      'StatsView overview must render micro meters and inline header insight tip when suspended backlog exists'
    );
    ok(
      html.includes('opacity-55 hover:opacity-100') && html.includes('aria-label="关闭"'),
      'StatsView inline insight tip dismiss button must stay subtly visible and keep accessible label'
    );
    doesNotMatch(html, /\btitle="/, 'StatsView must never emit native HTML title= attributes');
    doesNotMatch(html, /#8E8E93/i, 'StatsView must use semantic --text-secondary rather than hardcoded #8E8E93');
    ok(
      html.includes('>5天后<') && html.includes('>11周前<') && html.includes('>本周<'),
      'X-axis day/week ticks must be localized to active language',
    );
    doesNotMatch(html, />\+\d+d<|>-\d+w</, 'X-axis ticks must not hardcode English d/w units in zh-CN');
    ok(
      html.includes('stats-period-fieldset') &&
        html.includes('settings-segmented-bar stats-period-bar') &&
        html.includes('type="radio"') &&
        html.includes('近 7 天') &&
        html.includes('近 30 天') &&
        html.includes('近 90 天') &&
        html.includes('>全部<'),
      'StatsView header must render semantic fieldset radio segmented control for the 4 period options',
    );
    ok(
      html.includes('<figure') &&
        html.includes('<figcaption class="sr-only">') &&
        html.includes('tabindex="0"') &&
        html.includes('tabindex="-1"') &&
        html.includes('stats-chart-card') &&
        html.includes('selectable-text') &&
        html.includes('stats-maturity-unseen') &&
        html.includes('stats-golden-dot') &&
        html.includes('stats-kpi-pill--neutral') &&
        html.includes('stats-kpi-pill--warning'),
      'StatsView must include audit upgrades: figure/sr-only captions, roving tabindex, container query cards, selectable-text, diagonal unseen segment, golden hour dot, and semantic retention/scope pills',
    );
    ok(
      !html.includes('牌组健康度对比'),
      'Deck Health Comparison Table must stay hidden when fewer than 2 decks are returned',
    );

    // Verify Deck Health Comparison Table renders in all-decks scope when >= 2 decks exist, and hides in single-deck scope
    setAppState({
      statsDeckId: 'all',
      statsPeriod: '30d',
      advancedStats: {
        ...getAppState().advancedStats,
        deckComparison: [
          {
            deckId: '10',
            deckName: 'English',
            totalCards: 420,
            matureCards: 210,
            maturePct: 50,
            periodReviews: 320,
            trueRetention: { pass: 270, total: 300, rate: 90.0 },
            desiredRetention: 90,
            againRate: 8.5,
            dueNext7d: 45,
          },
          {
            deckId: '20',
            deckName: 'Math',
            totalCards: 180,
            matureCards: 60,
            maturePct: 33.3,
            periodReviews: 120,
            trueRetention: { pass: 78, total: 100, rate: 78.0 },
            desiredRetention: 90,
            againRate: 21.5,
            dueNext7d: 28,
          },
        ],
      },
    });
    const compareHtml = render(React.createElement(StatsView));
    ok(
      compareHtml.includes('牌组健康度对比') &&
        compareHtml.includes('English') &&
        compareHtml.includes('Math') &&
        compareHtml.includes('90.0%') &&
        compareHtml.includes('78.0%'),
      'Deck Health Comparison Table must render top-level decks and retention metrics in all-decks scope',
    );

    setAppState({ statsDeckId: '10' });
    const singleDeckHtml = render(React.createElement(StatsView));
    ok(
      !singleDeckHtml.includes('牌组健康度对比'),
      'Deck Health Comparison Table must hide in single-deck scope',
    );
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
      isInitialSyncing: prev.isInitialSyncing,
      syncing: prev.syncing,
      syncJustFinished: prev.syncJustFinished,
      statsDeckId: prev.statsDeckId,
      statsPeriod: prev.statsPeriod,
      dashboard: prev.dashboard,
      advancedStats: prev.advancedStats,
    });
  }
});

test('showReviewRatingToast preference controls post-rating toast in normal review while Zen Mode stays silent', () => {
  const prev = getAppState();
  const prevWindow = (globalThis as any).window;
  const sampleCards = [
    {
      id: '9001',
      noteId: '9001',
      deckId: '1',
      deckName: 'Test Deck',
      fullDeckName: 'Test Deck',
      front: 'Q1',
      reading: '',
      meaning: 'A1',
      etymology: '',
      example: '',
      extraHint: '',
      frontHtml: 'Q1',
      backHtml: 'A1',
      fields: { Front: 'Q1', Back: 'A1' },
      tags: [],
      reps: 1,
      lapses: 0,
      intervalDays: 1,
      stability: 1,
      difficulty: 5,
      lastReviewText: '',
      suspended: false,
      flags: 0,
      predictions: { again: '1m', hard: '6m', good: '10m', easy: '4d' },
      history: [],
    },
    {
      id: '9002',
      noteId: '9002',
      deckId: '1',
      deckName: 'Test Deck',
      fullDeckName: 'Test Deck',
      front: 'Q2',
      reading: '',
      meaning: 'A2',
      etymology: '',
      example: '',
      extraHint: '',
      frontHtml: 'Q2',
      backHtml: 'A2',
      fields: { Front: 'Q2', Back: 'A2' },
      tags: [],
      reps: 1,
      lapses: 0,
      intervalDays: 1,
      stability: 1,
      difficulty: 5,
      lastReviewText: '',
      suspended: false,
      flags: 0,
      predictions: { again: '1m', hard: '6m', good: '10m', easy: '4d' },
      history: [],
    },
  ];

  try {
    (globalThis as any).window = undefined;
    setAppState({
      resolvedLang: 'zh-CN',
      settingsOpen: true,
      settingsInitialTab: 'answer',
      showReviewRatingToast: true,
      toastMessage: null,
      zenMode: false,
      inReviewMode: true,
      isSessionComplete: false,
      isPreviewSession: false,
      reviewQueue: sampleCards,
      currentCardIndex: 0,
      isCardFlipped: true,
    });

    const settingsHtml = render(React.createElement(SettingsModal));
    ok(settingsHtml.includes('评分后显示提示'), 'Answer settings tab should render showReviewRatingToast toggle');
    ok(
      settingsHtml.includes('评分后在顶部显示评分与预计间隔；关闭后不再弹出提示。'),
      'zh-CN description should be mode-agnostic for binary and four-button modes'
    );

    void appActions.answerCurrentCard(3);
    ok(
      typeof getAppState().toastMessage === 'string' && getAppState().toastMessage!.includes('10m'),
      'grading with showReviewRatingToast=true should display interval toast'
    );

    setAppState({
      showReviewRatingToast: false,
      toastMessage: null,
      reviewQueue: sampleCards,
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
    });

    void appActions.answerCurrentCard(3);
    equal(getAppState().toastMessage, null, 'grading with showReviewRatingToast=false must suppress rating toast');
    equal(getAppState().currentCardIndex, 1, 'grading must still advance to next card when toast is hidden');

    setAppState({
      showReviewRatingToast: true,
      zenMode: true,
      toastMessage: null,
      reviewQueue: sampleCards,
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
    });

    void appActions.answerCurrentCard(3);
    equal(getAppState().toastMessage, null, 'Zen Mode must remain silent even when showReviewRatingToast=true');
  } finally {
    (globalThis as any).window = prevWindow;
    setAppState({
      resolvedLang: prev.resolvedLang,
      settingsOpen: prev.settingsOpen,
      settingsInitialTab: prev.settingsInitialTab,
      showReviewRatingToast: prev.showReviewRatingToast,
      toastMessage: prev.toastMessage,
      zenMode: prev.zenMode,
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      isPreviewSession: prev.isPreviewSession,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      isCardFlipped: prev.isCardFlipped,
      undoStack: prev.undoStack,
      sessionStudiedCount: prev.sessionStudiedCount,
      sessionCorrectCount: prev.sessionCorrectCount,
    });
  }
});

test('reviewFeedbackSound plays bundled WAV samples on normal card grading, skips built-in MCQ double-chime, and stays silent in Zen Mode', () => {
  const prev = getAppState();
  const prevWindow = (globalThis as any).window;
  const playedUrls: string[] = [];
  const playedVolumes: number[] = [];

  class FakeAudio {
    src: string;
    preload = 'auto';
    volume = 1;
    currentTime = 0;
    constructor(src: string) {
      this.src = src;
    }
    pause() {}
    play() {
      playedUrls.push(this.src);
      playedVolumes.push(this.volume);
      return Promise.resolve();
    }
  }

  const makeCard = (id: string, withMcq = false) =>
    ({
      id,
      noteId: id,
      deckId: '1',
      deckName: 'Test Deck',
      fullDeckName: 'Test Deck',
      front: `Q-${id}`,
      reading: '',
      meaning: `A-${id}`,
      etymology: '',
      example: '',
      extraHint: '',
      frontHtml: `Q-${id}`,
      backHtml: `A-${id}`,
      fields: { Front: `Q-${id}`, Back: `A-${id}` },
      tags: [],
      reps: 1,
      lapses: 0,
      intervalDays: 1,
      stability: 1,
      difficulty: 5,
      lastReviewText: '',
      suspended: false,
      flags: 0,
      predictions: { again: '1m', hard: '6m', good: '10m', easy: '4d' },
      history: [],
      ...(withMcq
        ? {
            mcq: {
              mode: 'single' as const,
              questionHtml: 'Q',
              options: [
                { key: 'A', labelHtml: 'Opt A' },
                { key: 'B', labelHtml: 'Opt B' },
              ],
              correctKeys: ['A'],
              explanationHtml: '',
            },
          }
        : {}),
    }) as any;

  try {
    resetReviewFeedbackAudioCache();
    (globalThis as any).window = { Audio: FakeAudio };

    // 1. Normal card + reviewFeedbackSound=true + ease=3 (correct) -> review-correct.wav
    playedUrls.length = 0;
    setAppState({
      reviewFeedbackSound: true,
      zenMode: false,
      inReviewMode: true,
      isSessionComplete: false,
      isPreviewSession: false,
      reviewQueue: [makeCard('9101'), makeCard('9102')],
      currentCardIndex: 0,
      isCardFlipped: true,
    });
    void appActions.answerCurrentCard(3);
    equal(playedUrls.length, 1, 'grading remembered should trigger one audio play');
    equal(playedUrls[0], REVIEW_CORRECT_SOUND_URL, 'grading remembered should play review-correct.wav');
    equal(playedVolumes[0], REVIEW_FEEDBACK_AUDIO_VOLUME, 'feedback audio volume should be 0.51 (60% of 0.85)');

    // 2. Normal card + reviewFeedbackSound=true + ease=1 (wrong/again) -> review-wrong.wav
    playedUrls.length = 0;
    setAppState({
      reviewQueue: [makeCard('9103'), makeCard('9104')],
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
    });
    void appActions.answerCurrentCard(1);
    equal(playedUrls.length, 1, 'grading again should trigger one audio play');
    equal(playedUrls[0], REVIEW_WRONG_SOUND_URL, 'grading again should play review-wrong.wav');

    // 3. Normal card + reviewFeedbackSound=false -> silent
    playedUrls.length = 0;
    setAppState({
      reviewFeedbackSound: false,
      reviewQueue: [makeCard('9105'), makeCard('9106')],
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
    });
    void appActions.answerCurrentCard(3);
    equal(playedUrls.length, 0, 'grading with reviewFeedbackSound=false must stay silent');

    // 4. Zen Mode + reviewFeedbackSound=true -> reviewFeedbackAudio must stay silent
    playedUrls.length = 0;
    setAppState({
      reviewFeedbackSound: true,
      zenMode: true,
      zenSoundEnabled: false,
      reviewQueue: [makeCard('9107'), makeCard('9108')],
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
    });
    void appActions.answerCurrentCard(3);
    equal(playedUrls.length, 0, 'Zen Mode must never play reviewFeedbackSound');

    // 5. Built-in MCQ card (not last) + reviewFeedbackSound=true -> answerCurrentCard must not double-chime
    playedUrls.length = 0;
    setAppState({
      reviewFeedbackSound: true,
      zenMode: false,
      reviewQueue: [makeCard('9109', true), makeCard('9110')],
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
    });
    void appActions.answerCurrentCard(3);
    equal(playedUrls.length, 0, 'built-in MCQ card must not double-chime during answerCurrentCard');

    // 6. Final card completing deck -> plays review-complete.mp3 fanfare instead of normal chime
    playedUrls.length = 0;
    setAppState({
      reviewFeedbackSound: true,
      zenMode: false,
      reviewQueue: [makeCard('9111')],
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
      isPreviewSession: true,
    });
    void appActions.answerCurrentCard(3);
    equal(getAppState().isSessionComplete, true, 'grading final card should complete session');
    equal(playedUrls.length, 1, 'completing deck should trigger one completion fanfare');
    equal(playedUrls[0], REVIEW_COMPLETE_SOUND_URL, 'completing deck should play review-complete.mp3');

    // 7. Dynamic feedback volume scaling: 100% -> 0.85, 0% -> silent
    playedUrls.length = 0;
    playedVolumes.length = 0;
    setReviewFeedbackAudioVolume(100);
    setAppState({
      reviewFeedbackSound: true,
      zenMode: false,
      reviewQueue: [makeCard('9112'), makeCard('9113')],
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
    });
    void appActions.answerCurrentCard(3);
    equal(playedVolumes[0], 0.85, '100% feedback volume should restore 0.85 max gain');

    playedUrls.length = 0;
    setReviewFeedbackAudioVolume(0);
    setAppState({
      reviewQueue: [makeCard('9114'), makeCard('9115')],
      currentCardIndex: 0,
      isCardFlipped: true,
      isSessionComplete: false,
    });
    void appActions.answerCurrentCard(3);
    equal(playedUrls.length, 0, '0% feedback volume should stay silent');
  } finally {
    resetReviewFeedbackAudioCache();
    (globalThis as any).window = prevWindow;
    setAppState({
      reviewFeedbackSound: prev.reviewFeedbackSound,
      zenMode: prev.zenMode,
      zenSoundEnabled: prev.zenSoundEnabled,
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      isPreviewSession: prev.isPreviewSession,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      isCardFlipped: prev.isCardFlipped,
      undoStack: prev.undoStack,
      sessionStudiedCount: prev.sessionStudiedCount,
      sessionCorrectCount: prev.sessionCorrectCount,
      toastMessage: prev.toastMessage,
    });
  }
});




