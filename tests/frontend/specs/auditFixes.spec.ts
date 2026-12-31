// ============================================================================
// Regression specs for v1.7.5 full codebase audit fixes (Frontend)
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { section, test, equal, ok, doesNotMatch } from '../harness';
import { renderMathAndRichHtml, sanitizeClientCardHtml } from '../../../frontend/src/utils/mathRenderer';
import { SandboxCardFrame } from '../../../frontend/src/components/reviewer/SandboxCardFrame';
import { CardEditorModal } from '../../../frontend/src/components/quick-add/CardEditorModal';
import { VacationModal } from '../../../frontend/src/components/vacation/VacationModal';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

section('Audit Fixes · Client Track A HTML Sanitizer');

test('sanitizeClientCardHtml blocks slash handlers, > inside attrs, iframe srcdoc, svg animate, and js URIs', () => {
  const dirty =
    '<img src="x"/onerror="window.pycmd(1)">' +
    '<img alt="a>b" onerror="window.pycmd(2)" src="ok.png">' +
    '<iframe srcdoc="<script>parent.pycmd(3)</script>">drop</iframe>' +
    '<svg viewBox="0 0 10 10"><path d="M0 0"/><animate onbegin="pycmd(4)"/></svg>' +
    '<a href="&#106;avascript:window.pycmd(5)">link</a>' +
    '<img src="data:image/png;base64,iVBORw0KGgo=" alt="safe">';

  const clean = sanitizeClientCardHtml(dirty);
  const low = clean.toLowerCase();
  doesNotMatch(low, /onerror|onbegin|<iframe|srcdoc|<script|<animate|javascript:/);
  ok(clean.includes('src="ok.png"'), 'keeps safe relative img src');
  ok(clean.includes('src="data:image/png;base64,iVBORw0KGgo="'), 'keeps safe raster data URI');

  const mathPreserved = renderMathAndRichHtml(
    '<style>.dark .anki-native-card{background:transparent}.anki-native-card .x{color:red}</style>\\( a < b \\)<img src="x"/onerror="alert(1)">'
  );
  doesNotMatch(mathPreserved.toLowerCase(), /onerror/);
  ok(mathPreserved.includes('.dark .anki-native-card{background:transparent}'), 'preserves dark-aware card preamble');
  ok(mathPreserved.includes('.anki-native-card .x{color:red}'), 'preserves scoped card styles');
  ok(mathPreserved.includes('&lt;'), 'preserves LaTeX inequality inside math span');

  // Issue #20: preserve safe desktop app backlinks on <a href>, while blocking on <img src> and blocking dangerous schemes
  const backlinks =
    '<a href="obsidian://open?vault=default&amp;file=Example.md" class="obsidian-link">Obsidian</a>' +
    '<a href="zotero://select/library/items/123">Zotero</a>' +
    '<a href="ms-msdt:/id/PCWDiagnostic">Bad</a>' +
    '<img src="obsidian://open?vault=default&file=Example.md">';
  const cleanBacklinks = sanitizeClientCardHtml(backlinks);
  ok(
    cleanBacklinks.includes('href="obsidian://open?vault=default&amp;file=Example.md"'),
    'preserves obsidian:// backlink href on anchor'
  );
  ok(
    cleanBacklinks.includes('href="zotero://select/library/items/123"'),
    'preserves zotero:// backlink href on anchor'
  );
  doesNotMatch(cleanBacklinks.toLowerCase(), /ms-msdt:|src="obsidian:/);
});

section('Audit Fixes · Library Selection Reset on Filter Change');

test('searchLibraryDebounced clears selectedCardIds on filter/query change but preserves on sort-only change', () => {
  const prev = getAppState();
  setAppState({
    librarySearchQuery: '',
    filterStatus: 'all',
    filterDifficulty: 'all',
    filterFlag: 'all',
    filterTag: 'all',
    filterDeckId: 'all',
    librarySortBy: 'newest',
    selectedCardIds: ['101', '102'],
  });
  try {
    // Sort-only change keeps selection
    appActions.searchLibraryDebounced({ sortBy: 'lapses_desc' });
    equal(getAppState().selectedCardIds.length, 2, 'sort-only change keeps selectedCardIds');

    // Narrowing deck filter clears stale hidden selections
    appActions.searchLibraryDebounced({ deckId: '2' });
    equal(getAppState().selectedCardIds.length, 0, 'deck filter change clears selectedCardIds');

    setAppState({ selectedCardIds: ['201'] });
    appActions.searchLibraryDebounced({ query: 'anatomy' });
    equal(getAppState().selectedCardIds.length, 0, 'search query change clears selectedCardIds');
  } finally {
    setAppState({
      librarySearchQuery: prev.librarySearchQuery,
      filterStatus: prev.filterStatus,
      filterDifficulty: prev.filterDifficulty,
      filterFlag: prev.filterFlag,
      filterTag: prev.filterTag,
      filterDeckId: prev.filterDeckId,
      librarySortBy: prev.librarySortBy,
      selectedCardIds: prev.selectedCardIds,
    });
  }
});

section('Audit Fixes · SandboxCardFrame Flipped Render & Vacation Logical Date');

test('SandboxCardFrame renders backHtml directly in srcDoc when mounted flipped (e.g. dark-mode toggle)', () => {
  const html = renderToStaticMarkup(
    React.createElement(SandboxCardFrame, {
      cardId: '501',
      frontHtml: '<div>FRONT_ONLY_TOKEN</div>',
      backHtml: '<div>BACK_ANSWER_TOKEN</div>',
      cssText: '.card { color: black; }',
      isFlipped: true,
      isDark: true,
    })
  );
  ok(html.includes('BACK_ANSWER_TOKEN'), 'srcDoc must bake backHtml when isFlipped=true');
  ok(!html.includes('FRONT_ONLY_TOKEN'), 'srcDoc must not revert to frontHtml when flipped');
});

test('VacationModal date range preview uses Anki dayBoundary.logicalDate instead of wall-clock date', () => {
  const prev = getAppState();
  setAppState({
    vacationModalOpen: true,
    vacationModalTab: 'status',
    resolvedLang: 'en',
    dayBoundary: {
      available: true,
      schedToday: 100,
      dayCutoff: 1795550400,
      dayStartSec: 1795464000,
      logicalDate: '2026-03-10',
      rolloverHour: 4,
      serverNow: 1795540000,
    },
    dashboard: {
      ...prev.dashboard,
      vacation: {
        isActive: false,
        startDate: '',
        endDate: '',
        days: 0,
        remainingDays: 0,
        reason: '',
        freezeNewCards: true,
        frozenDates: [],
      },
    },
  });
  try {
    const html = renderToStaticMarkup(React.createElement(VacationModal));
    ok(
      html.includes('3/10') && html.includes('3/12'),
      '3-day vacation preview from logicalDate 2026-03-10 should render 3/10 – 3/12'
    );
  } finally {
    setAppState({
      vacationModalOpen: prev.vacationModalOpen,
      vacationModalTab: prev.vacationModalTab,
      resolvedLang: prev.resolvedLang,
      dayBoundary: prev.dayBoundary,
      dashboard: prev.dashboard,
    });
  }
});

test('openQuickAdd sets target activeDeckId cleanly without leaking "all"', () => {
  const prev = getAppState();
  setAppState({
    activeDeckId: 'all',
    quickAddOpen: false,
    editingCardData: null,
    decks: [
      {
        id: '1',
        name: 'Deck A',
        fullName: 'Deck A',
        depth: 0,
        isChild: false,
        totalCards: 1,
        dueReview: 0,
        dueNew: 1,
        learnCount: 0,
        reviewCount: 0,
        mastery: 0,
        icon: 'book',
        accent: 'indigo',
        childrenCount: 0,
      },
      {
        id: '2',
        name: 'Deck B',
        fullName: 'Deck B',
        depth: 0,
        isChild: false,
        totalCards: 1,
        dueReview: 0,
        dueNew: 1,
        learnCount: 0,
        reviewCount: 0,
        mastery: 0,
        icon: 'book',
        accent: 'indigo',
        childrenCount: 0,
      },
    ],
  });
  try {
    appActions.openQuickAdd('2');
    equal(getAppState().activeDeckId, '2');
    equal(getAppState().quickAddOpen, true);
    const modalMarkup = renderToStaticMarkup(React.createElement(CardEditorModal));
    ok(modalMarkup.length > 0, 'CardEditorModal renders cleanly when opened via openQuickAdd');
  } finally {
    setAppState({
      activeDeckId: prev.activeDeckId,
      quickAddOpen: prev.quickAddOpen,
      editingCardData: prev.editingCardData,
      decks: prev.decks,
    });
  }
});
