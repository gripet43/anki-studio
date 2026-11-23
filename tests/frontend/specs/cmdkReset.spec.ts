// ============================================================================
// Cmd+K Global Search reset behavior
// Closing and reopening global search must start with an empty query, zero
// stale results, reset selection index, and no lingering searching state.
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { section, test, equal, eq, ok } from '../harness';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';
import {
  CommandPaletteModal,
  formatAnkiSearchFilter,
} from '../../../frontend/src/components/search/CommandPaletteModal';

const SAMPLE_CARDS = [
  {
    id: 'c-1',
    noteId: 'n-1',
    deckId: 'd-1',
    deckName: 'English',
    front: 'serendipity',
    back: 'happy chance discovery',
    tags: ['vocab'],
    status: 'review' as const,
    reps: 3,
    intervalDays: 7,
    mastery: 80,
    stability: 6.5,
    difficultyLevel: 'medium' as const,
    suspended: false,
    flags: 0,
  },
];

section('store · global search reset on close/reopen');

test('closing Cmd+K clears previous search query, results, selection, and searching flag', () => {
  const prevCards = getAppState().libraryCards;
  try {
    setAppState({ libraryCards: SAMPLE_CARDS, cmdKOpen: false });
    setAppState({ cmdKOpen: true });
    appActions.searchCmdKDebounced('serendipity');
    setAppState({ cmdKSelectedIndex: 1 });

    equal(getAppState().cmdKQuery, 'serendipity');
    equal(getAppState().cmdKResults.length, 1);

    // Close the search dialog
    setAppState({ cmdKOpen: false });
    equal(getAppState().cmdKOpen, false);
    equal(getAppState().cmdKQuery, '');
    eq(getAppState().cmdKResults, []);
    equal(getAppState().cmdKSelectedIndex, 0);
    equal(getAppState().cmdKSearching, false);

    // Reopen search dialog: input and state remain completely clean
    setAppState({ cmdKOpen: true });
    equal(getAppState().cmdKOpen, true);
    equal(getAppState().cmdKQuery, '');
    eq(getAppState().cmdKResults, []);
    equal(getAppState().cmdKSelectedIndex, 0);
    equal(getAppState().cmdKSearching, false);
  } finally {
    setAppState({ cmdKOpen: false, libraryCards: prevCards });
  }
});

test('functional updater toggle (Cmd+K / Dashboard reopen) resets stale query even if pre-populated', () => {
  try {
    setAppState({ cmdKOpen: true, cmdKQuery: 'stale-term', cmdKSelectedIndex: 2 });
    // Toggle closed
    setAppState((prev) => ({ cmdKOpen: !prev.cmdKOpen }));
    equal(getAppState().cmdKOpen, false);
    equal(getAppState().cmdKQuery, '');
    equal(getAppState().cmdKSelectedIndex, 0);

    // Simulate stale query injected while closed before reopening
    setAppState({ cmdKQuery: 'leftover' });
    setAppState((prev) => ({ cmdKOpen: !prev.cmdKOpen }));
    equal(getAppState().cmdKOpen, true);
    equal(getAppState().cmdKQuery, '');
    eq(getAppState().cmdKResults, []);
  } finally {
    setAppState({ cmdKOpen: false });
  }
});

test('clearing query with empty string wipes results and cancels searching state', () => {
  const prevCards = getAppState().libraryCards;
  try {
    setAppState({ libraryCards: SAMPLE_CARDS, cmdKOpen: true });
    appActions.searchCmdKDebounced('serendipity');
    equal(getAppState().cmdKResults.length, 1);

    appActions.searchCmdKDebounced('');
    equal(getAppState().cmdKQuery, '');
    eq(getAppState().cmdKResults, []);
    equal(getAppState().cmdKTotalCount, 0);
    equal(getAppState().cmdKSearching, false);
  } finally {
    setAppState({ cmdKOpen: false, libraryCards: prevCards });
  }
});

test('formatAnkiSearchFilter quotes spaced or special deck/tag names cleanly', () => {
  equal(formatAnkiSearchFilter('deck', '4000 Words'), 'deck:"4000 Words"');
  equal(formatAnkiSearchFilter('deck', 'English::4000 Words'), 'deck:"English::4000 Words"');
  equal(formatAnkiSearchFilter('deck', 'Default'), 'deck:Default');
  equal(formatAnkiSearchFilter('deck', 'My "Core" Deck'), 'deck:"My \\"Core\\" Deck"');
  equal(formatAnkiSearchFilter('deck', ''), 'deck:');
  equal(formatAnkiSearchFilter('tag', 'vocab'), 'tag:vocab');
  equal(formatAnkiSearchFilter('tag', 'exam(2026)'), 'tag:"exam(2026)"');
});

test('Cmd+K renders buried/suspended quick pills, quotes spaced decks, and avoids false empty flash while searching', () => {
  const prev = getAppState();
  const cards = [
    ...SAMPLE_CARDS,
    {
      ...SAMPLE_CARDS[0],
      id: 'c-2',
      noteId: 'n-2',
      deckId: 'd-2',
      deckName: '4000 Words',
      fullDeckName: '4000 Words',
      front: 'ubiquitous',
      back: 'everywhere',
      status: 'buried' as const,
      buried: true,
      suspended: false,
    },
    {
      ...SAMPLE_CARDS[0],
      id: 'c-3',
      noteId: 'n-3',
      deckId: 'd-2',
      deckName: '4000 Words',
      fullDeckName: '4000 Words',
      front: 'ephemeral',
      back: 'short-lived',
      status: 'suspended' as const,
      buried: false,
      suspended: true,
    },
  ];
  try {
    setAppState({
      resolvedLang: 'zh-CN',
      cmdKOpen: true,
      libraryCards: cards,
      decks: [
        {
          id: 'd-2',
          parentId: null,
          name: '4000 Words',
          fullName: '4000 Words',
          depth: 0,
          isChild: false,
          totalCards: 3599,
          dueReview: 16,
          dueNew: 6,
          mastery: 1,
          icon: 'book',
          accent: 'indigo',
          childrenCount: 0,
        },
      ],
    });

    // Empty hero shows all 6 quick pills including 已搁置 & 已暂停
    const heroHtml = renderToStaticMarkup(React.createElement(CommandPaletteModal));
    ok(heroHtml.includes('待复习'), 'Cmd+K hero includes 待复习 quick pill');
    ok(heroHtml.includes('新卡片'), 'Cmd+K hero includes 新卡片 quick pill');
    ok(heroHtml.includes('已搁置'), 'Cmd+K hero includes 已搁置 quick pill');
    ok(heroHtml.includes('已暂停'), 'Cmd+K hero includes 已暂停 quick pill');
    ok(heroHtml.includes('4000 Words'), 'Cmd+K hero includes first deck quick pill');

    // Operator queries work accurately in non-native local fallback too
    appActions.searchCmdKDebounced('deck:"4000 Words"', { immediate: true });
    equal(getAppState().cmdKResults.length, 2, 'quoted spaced deck matches both cards in 4000 Words');
    equal(getAppState().cmdKTotalCount, 2);

    appActions.searchCmdKDebounced('is:buried', { immediate: true });
    equal(getAppState().cmdKResults.length, 1, 'is:buried matches buried card');
    equal(getAppState().cmdKResults[0].id, 'c-2');

    appActions.searchCmdKDebounced('is:suspended', { immediate: true });
    equal(getAppState().cmdKResults.length, 1, 'is:suspended matches suspended card');
    equal(getAppState().cmdKResults[0].id, 'c-3');

    // While searching with 0 results yet, render searching state instead of flashing "未找到"
    setAppState({
      cmdKQuery: 'deck:"4000 Words"',
      cmdKResults: [],
      cmdKTotalCount: 0,
      cmdKSearching: true,
    });
    const searchingHtml = renderToStaticMarkup(React.createElement(CommandPaletteModal));
    ok(searchingHtml.includes('检索中...'), 'Searching state renders calm loading indicator');
    ok(!searchingHtml.includes('未找到与'), 'Searching state must not falsely flash empty no-results copy');
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      cmdKOpen: false,
      libraryCards: prev.libraryCards,
      decks: prev.decks,
    });
  }
});
