import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { section, test, ok, eq, equal } from '../harness';
import {
  computeLibrarySelectionState,
  normalizeSelectedCardIds,
  selectVisibleCardIds,
  toggleSelectAllVisible,
} from '../../../frontend/src/utils/librarySelection';
import { buildLibraryCustomStudyContext } from '../../../frontend/src/utils/libraryCustomStudy';
import { LibraryView } from '../../../frontend/src/components/search/LibraryView';
import {
  appActions,
  createEmptyLibraryState,
  getAppState,
  setAppState,
} from '../../../frontend/src/stores/useAppStore';
import type { LibraryCardItem } from '../../../frontend/src/bridge/pycmd';

function makeCard(id: string, front: string): LibraryCardItem {
  return {
    id,
    noteId: `n-${id}`,
    front,
    back: `Back ${id}`,
    deckId: '1',
    deckName: 'Default',
    fullDeckName: 'Default',
    tags: [],
    status: 'due',
    suspended: false,
    buried: false,
    flags: 0,
    dueText: 'Today',
    mastery: 50,
    reps: 3,
    intervalDays: 5,
  };
}

section('librarySelection — Multi-select Select All, indeterminate & cross-page upgrade', () => {
  test('computeLibrarySelectionState handles empty, partial (indeterminate), full visible, and cross-page matching states', () => {
    const visible = ['1', '2', '3'];

    const none = computeLibrarySelectionState({
      visibleCardIds: visible,
      selectedCardIds: [],
      totalMatchedCount: 10,
      allFilteredSelected: false,
    });
    equal(none.allVisibleSelected, false);
    equal(none.isIndeterminate, false);
    equal(none.canSelectAllMatching, false);
    equal(none.isAllMatchingSelected, false);

    const partial = computeLibrarySelectionState({
      visibleCardIds: visible,
      selectedCardIds: ['2'],
      totalMatchedCount: 10,
      allFilteredSelected: false,
    });
    equal(partial.allVisibleSelected, false);
    equal(partial.someVisibleSelected, true);
    equal(partial.isIndeterminate, true);
    equal(partial.canSelectAllMatching, false);

    const allPage = computeLibrarySelectionState({
      visibleCardIds: visible,
      selectedCardIds: ['1', '2', '3'],
      totalMatchedCount: 10,
      allFilteredSelected: false,
    });
    equal(allPage.allVisibleSelected, true);
    equal(allPage.isIndeterminate, false);
    equal(allPage.canSelectAllMatching, true);
    equal(allPage.isAllMatchingSelected, false);

    const allMatching = computeLibrarySelectionState({
      visibleCardIds: visible,
      selectedCardIds: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'],
      totalMatchedCount: 10,
      allFilteredSelected: true,
    });
    equal(allMatching.allVisibleSelected, true);
    equal(allMatching.canSelectAllMatching, false);
    equal(allMatching.isAllMatchingSelected, true);
  });

  test('toggleSelectAllVisible selects all visible IDs, deduplicates, and clears when all visible are already checked', () => {
    eq(normalizeSelectedCardIds([' 1 ', '', '2', '1']), ['1', '2']);
    eq(toggleSelectAllVisible(['1', '2', '3'], []), ['1', '2', '3']);
    eq(toggleSelectAllVisible(['1', '2', '3'], ['2']), ['2', '1', '3']);
    eq(toggleSelectAllVisible(['1', '2', '3'], ['1', '2', '3']), []);
    eq(selectVisibleCardIds(['1', '2', '3'], ['2']), ['2', '1', '3']);
    // selectVisibleCardIds (Cmd/Ctrl+A) stays idempotent without unselecting
    eq(selectVisibleCardIds(['1', '2', '3'], ['1', '2', '3']), ['1', '2', '3']);
  });

  test('buildLibraryCustomStudyContext honors preExpandedCardIds from cross-page Select All', () => {
    const cards = [makeCard('1', 'Q1')];
    const ctx = buildLibraryCustomStudyContext({
      selectedCardIds: ['1', '2'],
      preExpandedCardIds: ['1', '101', '2', '202'],
      libraryCards: cards,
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
    ok(ctx !== null && ctx.mode === 'selection', 'Selection context should be built');
    eq(ctx!.cardIds, ['1', '101', '2', '202']);
    equal(ctx!.selectedNoteCount, 2);
    equal(ctx!.estimatedCount, 4);
  });

  test('store toggleSelectAllVisibleCards, selectAllFilteredLibraryCards, and clearCardSelection manage flags cleanly', () => {
    const prev = getAppState();
    try {
      const cards = [makeCard('10', 'Alpha'), makeCard('20', 'Beta'), makeCard('30', 'Gamma')];
      setAppState({
        ...createEmptyLibraryState(),
        libraryLoaded: true,
        libraryCards: cards,
        libraryFilteredCount: 3,
        libraryTotalCount: 3,
        librarySelectionMode: true,
      });

      appActions.toggleSelectAllVisibleCards(['10', '20']);
      eq(getAppState().selectedCardIds, ['10', '20']);
      equal(getAppState().libraryAllFilteredSelected, false);

      // Toggling a single card out drops selection cleanly
      appActions.toggleCardSelection('10');
      eq(getAppState().selectedCardIds, ['20']);

      // Re-selecting visible restores all visible IDs
      appActions.toggleSelectAllVisibleCards(['10', '20']);
      eq(getAppState().selectedCardIds, ['20', '10']);

      // Toggling again when all visible are selected clears selection
      appActions.toggleSelectAllVisibleCards(['10', '20']);
      eq(getAppState().selectedCardIds, []);

      // Non-native fallback selects all filtered IDs
      appActions.selectAllFilteredLibraryCards(['10', '20', '30']);
      eq(getAppState().selectedCardIds, ['10', '20', '30']);
      equal(getAppState().libraryAllFilteredSelected, true);

      // Clearing selection resets flag
      appActions.clearCardSelection();
      eq(getAppState().selectedCardIds, []);
      equal(getAppState().libraryAllFilteredSelected, false);
    } finally {
      setAppState(prev);
    }
  });

  test('LibraryView SSR renders selection bar and table header Select-All checkbox in multi-select mode', () => {
    const prev = getAppState();
    try {
      const cards = [makeCard('101', 'Front A'), makeCard('102', 'Front B')];
      setAppState({
        ...createEmptyLibraryState(),
        isLoading: false,
        isInitialSyncing: false,
        syncing: false,
        libraryLoaded: true,
        libraryCards: cards,
        libraryFilteredCount: 2,
        libraryTotalCount: 2,
        librarySelectionMode: true,
        libraryViewMode: 'gallery',
        resolvedLang: 'zh-CN',
      });

      const galleryHtml = renderToStaticMarkup(React.createElement(LibraryView));
      ok(galleryHtml.includes('library-selection-bar'), 'Gallery multi-select must render .library-selection-bar');
      ok(galleryHtml.includes('library-select-all-toggle'), 'Gallery multi-select must render Select All toggle');
      ok(galleryHtml.includes('全选'), 'Gallery multi-select must show localized Select All label');

      setAppState({ libraryViewMode: 'table', selectedCardIds: ['101'] });
      const tableHtml = renderToStaticMarkup(React.createElement(LibraryView));
      ok(tableHtml.includes('library-selection-bar'), 'Table multi-select must render .library-selection-bar');
      ok(tableHtml.includes('library-batch-toolbar'), 'Floating batch toolbar must render when cards are selected');
      ok(tableHtml.includes('清空选择'), 'Clear selection button must render when cards are selected');
    } finally {
      setAppState(prev);
    }
  });
});
