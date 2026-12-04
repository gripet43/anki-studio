// ============================================================================
// Issues #6 & #7 — Library Unified Custom Study & 30-Minute Review Skip Tests
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { section, test, equal, eq, ok, doesNotMatch } from '../harness';
import {
  appActions,
  getActiveSnoozedEntriesForSession,
  getAppState,
  REVIEW_SNOOZE_DURATION_MS,
  setAppState,
} from '../../../frontend/src/stores/useAppStore';
import type { LibraryCardItem, ReviewCardItem } from '../../../frontend/src/bridge/pycmd';
import {
  buildLibraryCustomStudyContext,
  expandSelectedLibraryCardIds,
} from '../../../frontend/src/utils/libraryCustomStudy';
import { CustomStudyModal } from '../../../frontend/src/components/study/CustomStudyModal';
import { LibraryView } from '../../../frontend/src/components/search/LibraryView';
import { ReviewerView } from '../../../frontend/src/components/reviewer/ReviewerView';
import { buildSandboxSrcDoc } from '../../../frontend/src/components/reviewer/SandboxCardFrame';

function makeReviewCard(id: string, front: string, deckId = '1'): ReviewCardItem {
  return {
    id,
    noteId: `n-${id}`,
    noteTypeName: 'Basic',
    isCloze: false,
    cardType: 'review',
    deckId,
    deckName: 'Math',
    fullDeckName: 'Math',
    front,
    reading: '',
    meaning: `Answer ${id}`,
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: front,
    frontAnswerHtml: front,
    backHtml: `Answer ${id}`,
    audioFiles: [],
    fields: { Front: front, Back: `Answer ${id}` },
    fieldOrder: ['Front', 'Back'],
    tags: [],
    reps: 1,
    lapses: 0,
    intervalDays: 2,
    stability: 2,
    difficulty: 5,
    lastReviewText: '2d',
    suspended: false,
    flags: 0,
    predictions: { again: '10m', hard: '2d', good: '4d', easy: '9d' },
    history: [],
  };
}

function makeLibraryCard(
  id: string,
  overrides: Partial<LibraryCardItem> = {}
): LibraryCardItem {
  return {
    id,
    noteId: `note-${id}`,
    deckId: '1',
    deckName: 'Math',
    fullDeckName: 'Math',
    front: `Card ${id}`,
    back: `Back ${id}`,
    tags: ['algebra'],
    status: 'due',
    dueText: 'Due',
    difficultyLevel: 'medium',
    stability: 4,
    intervalDays: 4,
    reps: 2,
    lapses: 0,
    suspended: false,
    flags: 0,
    ...overrides,
  };
}

section('Issue #6 · Library unified Custom Study context & modal SSR');

test('expandSelectedLibraryCardIds expands multi-cloze siblingCardIds in display order and dedupes', () => {
  const lib: LibraryCardItem[] = [
    makeLibraryCard('10', { siblingCardIds: ['10', '11', '12'] }),
    makeLibraryCard('20'),
    makeLibraryCard('30', { siblingCardIds: ['30', '31'] }),
  ];

  const expanded = expandSelectedLibraryCardIds(['30', '10', '999'], lib);
  eq(expanded, ['10', '11', '12', '30', '31', '999']);
});

test('buildLibraryCustomStudyContext switches cleanly between selection, filter, and idle modes', () => {
  const lib: LibraryCardItem[] = [
    makeLibraryCard('10', { siblingCardIds: ['10', '11'] }),
    makeLibraryCard('20'),
  ];

  // 1. Checked items -> selection mode with expanded siblings
  const selCtx = buildLibraryCustomStudyContext({
    selectedCardIds: ['10'],
    libraryCards: lib,
    query: '',
    status: 'all',
    difficulty: 'all',
    flag: 'all',
    tag: 'all',
    deckId: 'all',
    sortBy: 'newest',
    filteredCount: 2,
    labels: {},
  });
  ok(selCtx && selCtx.mode === 'selection');
  eq(selCtx!.cardIds, ['10', '11']);
  equal(selCtx!.selectedNoteCount, 1);

  // 2. Active filters with no selection -> filter mode with summary chips
  const filterCtx = buildLibraryCustomStudyContext({
    selectedCardIds: [],
    libraryCards: lib,
    query: 'Brouwer',
    status: 'new',
    difficulty: 'high',
    flag: '1',
    tag: 'topology',
    deckId: '1',
    sortBy: 'due_asc',
    filteredCount: 18,
    labels: {
      deckName: 'Math',
      statusLabel: 'New',
      difficultyLabel: 'Hard',
      flagLabel: 'Red',
    },
  });
  ok(filterCtx && filterCtx.mode === 'filter');
  equal(filterCtx!.libraryFilter?.query, 'Brouwer');
  equal(filterCtx!.libraryFilter?.sortBy, 'due_asc');
  eq(filterCtx!.filterSummaryChips, ['"Brouwer"', 'Math', 'New', 'Hard', 'Red', '#topology']);

  // 3. No selection and no filters -> null (falls back to standard presets)
  const idleCtx = buildLibraryCustomStudyContext({
    selectedCardIds: [],
    libraryCards: lib,
    query: '   ',
    status: 'all',
    difficulty: 'all',
    flag: 'all',
    tag: 'all',
    deckId: 'all',
    sortBy: 'newest',
    filteredCount: 2,
    labels: {},
  });
  equal(idleCtx, null);
});

test('CustomStudyModal SSR renders unified Library selection card, All limit, and Keep Current Order when opened with library context', () => {
  const prev = getAppState();
  const libCards = [makeLibraryCard('10', { status: 'new' }), makeLibraryCard('11', { status: 'due' })];
  setAppState({
    resolvedLang: 'zh-CN',
    libraryCards: libCards,
    customStudyModalOpen: true,
    customStudyInitialPreset: 'library',
    customStudyInitialDeckId: null,
    customStudyLibraryContext: {
      mode: 'selection',
      cardIds: ['10', '11'],
      selectedNoteCount: 1,
      estimatedCount: 2,
    },
  });
  try {
    const html = renderToStaticMarkup(React.createElement(CustomStudyModal));
    ok(html.includes('卡片库已选卡片'), 'should render contextual Library selection card');
    ok(html.includes('全部'), 'should render All limit option in library preset');
    ok(html.includes('保持当前顺序'), 'should render Keep Current Order sort option');
    // Standard modal without library context omits the library card and shows the Pick-in-Library relay strip
    setAppState({
      customStudyInitialPreset: 'mistakes',
      customStudyLibraryContext: null,
      selectedCardIds: [],
    });
    const stdHtml = renderToStaticMarkup(React.createElement(CustomStudyModal));
    doesNotMatch(stdHtml, /卡片库已选卡片/);
    ok(stdHtml.includes('想自由挑选指定卡片学习？'), 'standard modal should surface Pick-in-Library discoverability strip');
    ok(stdHtml.includes('去卡片库挑选'), 'standard modal relay should say Pick in Library when nothing is selected');

    // When Library already has checked cards, relay strip adapts to "Use Selected (N)"
    setAppState({ selectedCardIds: ['10', '11'] });
    const withSelHtml = renderToStaticMarkup(React.createElement(CustomStudyModal));
    ok(withSelHtml.includes('使用已选 (2)'), 'relay strip should offer immediate Use Selected (2) when cards are already checked');
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      libraryCards: prev.libraryCards,
      selectedCardIds: prev.selectedCardIds,
      customStudyModalOpen: prev.customStudyModalOpen,
      customStudyInitialPreset: prev.customStudyInitialPreset,
      customStudyInitialDeckId: prev.customStudyInitialDeckId,
      customStudyLibraryContext: prev.customStudyLibraryContext,
    });
  }
});

test('openLibraryForCustomStudy relays cleanly into Library multi-select with target deck and guided banner', () => {
  const prev = getAppState();
  setAppState({
    activeTab: 'dashboard',
    resolvedLang: 'zh-CN',
    customStudyModalOpen: true,
    librarySelectionMode: false,
    libraryCustomStudyPickMode: false,
    filterDeckId: 'all',
    selectedCardIds: [],
    libraryCards: [makeLibraryCard('10', { deckId: '42' })],
  });
  try {
    appActions.openLibraryForCustomStudy('42');
    const s = getAppState();
    equal(s.customStudyModalOpen, false);
    equal(s.activeTab, 'library');
    equal(s.librarySelectionMode, true);
    equal(s.libraryCustomStudyPickMode, true);
    equal(s.filterDeckId, '42');

    const guidedEmptyHtml = renderToStaticMarkup(React.createElement(LibraryView));
    ok(guidedEmptyHtml.includes('勾选想学的卡片'), 'guided picking banner should appear after relay');

    setAppState({ selectedCardIds: ['10'] });
    const guidedSelectedHtml = renderToStaticMarkup(React.createElement(LibraryView));
    ok(guidedSelectedHtml.includes('已选 1 项，点击下方'), 'guided banner should reflect live selected count');

    appActions.setLibrarySelectionMode(false);
    equal(getAppState().libraryCustomStudyPickMode, false, 'exiting multi-select should dismiss guided banner');
  } finally {
    setAppState({
      activeTab: prev.activeTab,
      resolvedLang: prev.resolvedLang,
      customStudyModalOpen: prev.customStudyModalOpen,
      librarySelectionMode: prev.librarySelectionMode,
      libraryCustomStudyPickMode: prev.libraryCustomStudyPickMode,
      filterDeckId: prev.filterDeckId,
      selectedCardIds: prev.selectedCardIds,
      libraryCards: prev.libraryCards,
    });
  }
});

test('LibraryView surfaces Custom Study contextually on active filters or checked selection without cluttering idle header', () => {
  const prev = getAppState();
  const libCards = [
    makeLibraryCard('10', { status: 'due', tags: ['topology'] }),
    makeLibraryCard('11', { status: 'new', tags: ['topology'] }),
  ];
  setAppState({
    isLoading: false,
    isInitialSyncing: false,
    syncing: false,
    resolvedLang: 'zh-CN',
    libraryCards: libCards,
    libraryTotalCount: 2,
    libraryFilteredCount: 2,
    librarySearchQuery: '',
    filterStatus: 'all',
    filterDifficulty: 'all',
    filterFlag: 'all',
    filterTag: 'all',
    filterDeckId: 'all',
    selectedCardIds: [],
    librarySelectionMode: false,
  });
  try {
    // Filtered scope -> shows contextual Custom Study pill beside matched count
    setAppState({ filterTag: 'topology' });
    const filteredHtml = renderToStaticMarkup(React.createElement(LibraryView));
    ok(filteredHtml.includes('自定义学习'), 'filtered LibraryView should show contextual Custom Study button');

    // Checked cards in batch bar -> shows responsive role="toolbar" + Custom Study + popover overflow menu (no 50vw left-1/2 or fixed h-12 trap)
    setAppState({ filterTag: 'all', selectedCardIds: ['10'], librarySelectionMode: true });
    const selectedHtml = renderToStaticMarkup(React.createElement(LibraryView));
    ok(selectedHtml.includes('自定义学习'), 'batch action bar should include unified Custom Study entry');
    ok(selectedHtml.includes('class="library-batch-dock"'), 'batch bar should use full-width sticky dock, never 50vw left-1/2 trap');
    ok(selectedHtml.includes('role="toolbar"'), 'batch bar should expose ARIA toolbar semantics');
    ok(selectedHtml.includes('focusgroup="toolbar wrap"'), 'batch bar should declare native focusgroup="toolbar wrap"');
    ok(selectedHtml.includes('popover="auto"'), 'secondary batch actions should live inside native top-layer overflow popover');
    doesNotMatch(selectedHtml, /fixed bottom-6 left-1\/2 -translate-x-1\/2/, 'must not use left-1/2 50vw shrink-to-fit trap');
    const batchDockSlice = selectedHtml.slice(selectedHtml.indexOf('class="library-batch-dock"'));
    doesNotMatch(batchDockSlice, /aria-haspopup="menu"/, 'button-group popover trigger must not declare aria-haspopup="menu"');
  } finally {
    setAppState({
      isLoading: prev.isLoading,
      isInitialSyncing: prev.isInitialSyncing,
      syncing: prev.syncing,
      resolvedLang: prev.resolvedLang,
      libraryCards: prev.libraryCards,
      libraryTotalCount: prev.libraryTotalCount,
      libraryFilteredCount: prev.libraryFilteredCount,
      librarySearchQuery: prev.librarySearchQuery,
      filterStatus: prev.filterStatus,
      filterDifficulty: prev.filterDifficulty,
      filterFlag: prev.filterFlag,
      filterTag: prev.filterTag,
      filterDeckId: prev.filterDeckId,
      selectedCardIds: prev.selectedCardIds,
      librarySelectionMode: prev.librarySelectionMode,
    });
  }
});

section('Issue #7 · 30-minute review skip, wake, resume & toolbar SSR');

test('snoozeCurrentReviewCard defers card for 30m with nativeUndoable=false, wakes when due, and undo restores cleanly', () => {
  const prev = getAppState();
  const c1 = makeReviewCard('501', 'Alpha');
  const c2 = makeReviewCard('502', 'Beta');
  const c3 = makeReviewCard('503', 'Gamma');

  setAppState({
    inReviewMode: true,
    isSessionComplete: false,
    isPreviewSession: false,
    reviewScopeDeckId: '1',
    scopedSessionCardIds: null,
    reviewQueue: [c1, c2, c3],
    currentCardIndex: 0,
    isCardFlipped: false,
    sessionStudiedCount: 0,
    undoStack: [],
    snoozedCards: {},
    resolvedLang: 'zh-CN',
  });

  try {
    const beforeMs = Date.now();
    void appActions.snoozeCurrentReviewCard();
    const afterSkip = getAppState();

    equal(afterSkip.reviewQueue.map((c) => c.id).join(','), '502,503');
    equal(afterSkip.currentCardIndex, 0);
    equal(afterSkip.sessionStudiedCount, 0, 'skip must not increment studied count');
    equal(afterSkip.undoStack.length, 1);
    equal(afterSkip.undoStack[0].nativeUndoable, false, 'skip undo snapshot must disable native Anki undo');
    ok(afterSkip.snoozedCards['501'], 'skipped card must enter snoozedCards');
    ok(
      afterSkip.snoozedCards['501'].dueAtMs >= beforeMs + REVIEW_SNOOZE_DURATION_MS - 100,
      'dueAtMs should be ~30 minutes in the future'
    );

    // Before 30m: wakeDueSnoozedCards inserts nothing
    const wokeEarly = appActions.wakeDueSnoozedCards(beforeMs + 10 * 60 * 1000);
    equal(wokeEarly, 0);
    equal(getAppState().reviewQueue.length, 2);

    // Undo restores card 501 and removes it from snoozedCards
    void appActions.undoLastReview();
    const afterUndo = getAppState();
    equal(afterUndo.reviewQueue.map((c) => c.id).join(','), '501,502,503');
    equal(afterUndo.currentCardIndex, 0);
    equal(afterUndo.snoozedCards['501'], undefined);

    // Skip again, then simulate 30m elapsing -> wakes right at currentCardIndex + 1
    void appActions.snoozeCurrentReviewCard();
    const dueTime = getAppState().snoozedCards['501'].dueAtMs;
    const wokeNow = appActions.wakeDueSnoozedCards(dueTime + 1000);
    equal(wokeNow, 1);
    equal(getAppState().reviewQueue.map((c) => c.id).join(','), '502,501,503');
    equal(getAppState().snoozedCards['501'], undefined);
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      isPreviewSession: prev.isPreviewSession,
      reviewScopeDeckId: prev.reviewScopeDeckId,
      scopedSessionCardIds: prev.scopedSessionCardIds,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      isCardFlipped: prev.isCardFlipped,
      sessionStudiedCount: prev.sessionStudiedCount,
      undoStack: prev.undoStack,
      snoozedCards: prev.snoozedCards,
      resolvedLang: prev.resolvedLang,
    });
  }
});

test('skipping the last card completes queue with active snoozed banner, and resumeSnoozedCardsNow brings it back', () => {
  const prev = getAppState();
  const c1 = makeReviewCard('601', 'Solo Card');

  setAppState({
    inReviewMode: true,
    isSessionComplete: false,
    isPreviewSession: true,
    reviewScopeDeckId: '1',
    scopedSessionCardIds: ['601'],
    reviewQueue: [c1],
    currentCardIndex: 0,
    undoStack: [],
    snoozedCards: {},
    resolvedLang: 'zh-CN',
  });

  try {
    void appActions.snoozeCurrentReviewCard();
    const s = getAppState();
    equal(s.isSessionComplete, true);
    equal(getActiveSnoozedEntriesForSession(s).length, 1);

    // Session complete screen renders snoozed banner & Study Now button
    const completeHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(completeHtml.includes('还有 1 张已跳过卡片'), 'complete screen should show snoozed countdown');
    ok(completeHtml.includes('立即学习 (1)'), 'complete screen should offer immediate resume button');

    // Clicking resume brings card 601 immediately back into review
    const resumed = appActions.resumeSnoozedCardsNow();
    equal(resumed, 1);
    equal(getAppState().isSessionComplete, false);
    equal(getAppState().reviewQueue[0]?.id, '601');
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      isPreviewSession: prev.isPreviewSession,
      reviewScopeDeckId: prev.reviewScopeDeckId,
      scopedSessionCardIds: prev.scopedSessionCardIds,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      undoStack: prev.undoStack,
      snoozedCards: prev.snoozedCards,
      resolvedLang: prev.resolvedLang,
    });
  }
});

test('ReviewerView tucks Skip (30m) inside ··· inspector drawer (keeping top toolbar clean) and SandboxCardFrame forwards S key', () => {
  const prev = getAppState();
  const c1 = makeReviewCard('701', 'Toolbar Card');

  setAppState({
    inReviewMode: true,
    isSessionComplete: false,
    inlineEditing: false,
    inspectorOpen: false,
    resolvedLang: 'en',
    reviewDockPosition: 'bottom',
    reviewQueue: [c1],
    currentCardIndex: 0,
  });

  try {
    const bottomClosedHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    doesNotMatch(
      bottomClosedHtml,
      /aria-label="Skip \(Return in 30m\)"/,
      'Skip button must stay tucked inside ··· drawer, not bottom-dock top toolbar'
    );

    setAppState({ reviewDockPosition: 'side', inspectorOpen: false });
    const sideClosedHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    doesNotMatch(
      sideClosedHtml,
      /aria-label="Skip \(Return in 30m\)"/,
      'Skip button must stay tucked inside ··· drawer, not side-dock toolbar'
    );

    setAppState({ reviewDockPosition: 'bottom', inspectorOpen: true });
    const openHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(
      openHtml.includes('aria-label="Skip (Return in 30m)"') &&
        openHtml.includes('>Skip (Return in 30m)<'),
      'opening ··· inspector drawer should render Skip (Return in 30m) action button'
    );

    const sandboxDoc = buildSandboxSrcDoc({
      cardId: '701',
      initialBody: '<p>Test</p>',
      cssText: '',
      isDark: false,
      initialZoom: 1,
      forwardedShortcuts: ['S'],
    });
    ok(
      sandboxDoc.includes('var forwardedShortcuts = ["S"]') &&
        sandboxDoc.includes('forwardedShortcuts.indexOf(sandboxEventShortcut(e))'),
      'SandboxCardFrame must forward configured unmodified S shortcut to parent window'
    );
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      inlineEditing: prev.inlineEditing,
      inspectorOpen: prev.inspectorOpen,
      resolvedLang: prev.resolvedLang,
      reviewDockPosition: prev.reviewDockPosition,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
    });
  }
});
