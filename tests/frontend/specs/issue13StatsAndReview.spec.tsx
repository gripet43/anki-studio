import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { section, test } from '../harness';
import { IcuRescueModal } from '../../../frontend/src/components/vacation/IcuRescueModal';
import { ReviewerView } from '../../../frontend/src/components/reviewer/ReviewerView';
import {
  appActions,
  getAppState,
  setAppState,
  type ReviewCardItem,
} from '../../../frontend/src/stores/useAppStore';

function makeCard(id: string, deckId: string, deckName: string, fullDeckName = deckName): ReviewCardItem {
  return {
    id,
    noteId: `n_${id}`,
    noteTypeName: 'Basic',
    cardType: 'review',
    deckId,
    deckName,
    fullDeckName,
    front: `Q ${id}`,
    reading: '',
    meaning: `A ${id}`,
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: `<div>Q ${id}</div>`,
    backHtml: `<div>A ${id}</div>`,
    fields: { Front: `Q ${id}`, Back: `A ${id}` },
    tags: [],
    reps: 2,
    cardMod: 1700000000,
    lapses: 0,
    intervalDays: 7,
    stability: 7,
    difficulty: 5,
    lastReviewText: '7d',
    suspended: false,
    buried: false,
    flags: 0,
    predictions: { again: '<10m', hard: '3d', good: '7d', easy: '14d' },
    history: [],
  };
}

section('GitHub Issue #13 — Rescue stats, reviewer scope, unique cards & in-flight lock');

test('3A: IcuRescueModal shows 0 overdue review cards instead of falling back to totalPending (new cards)', () => {
  const prev = getAppState();
  try {
    setAppState({
      resolvedLang: 'en',
      icuModalOpen: true,
      icuModalTab: 'rescue',
      dashboard: {
        ...prev.dashboard,
        todayStats: {
          ...prev.dashboard.todayStats,
          dueNew: 50,
          dueReview: 0,
          totalPending: 50,
        },
        backlog: {
          totalDue: 0,
          overdueCount: 0,
          todayDueReviewCount: 3,
          hasAvalanche: false,
          suggestedDays: 3,
          perDayEstimate: 0,
        },
      },
    });
    const html = renderToStaticMarkup(React.createElement(IcuRescueModal));
    assert.ok(html.includes('Overdue review cards'), 'must label overdue review cards');
    assert.ok(html.includes('0 '), 'must show 0 overdue review cards');
    assert.equal(html.includes('>50<'), false, 'must NOT fall back to 50 new cards from totalPending');
    assert.ok(
      html.includes('Also include review cards due today (+3)'),
      'must render opt-in checkbox for today-due normal review cards'
    );
    assert.ok(
      html.includes('No overdue review cards to redistribute'),
      'must display clear zero-overdue hint'
    );
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      icuModalOpen: prev.icuModalOpen,
      icuModalTab: prev.icuModalTab,
      dashboard: prev.dashboard,
    });
  }
});

test('3B: ReviewerView distinguishes global/parent session scope from current card sub-deck name', () => {
  const prev = getAppState();
  try {
    const subCard = makeCard('1001', '20', 'SubDeck', 'Parent::SubDeck');
    setAppState({
      resolvedLang: 'en',
      inReviewMode: true,
      isSessionComplete: false,
      reviewLoading: false,
      reviewLoadError: null,
      reviewScopeDeckId: 'all',
      reviewQueue: [subCard, makeCard('1002', '30', 'OtherDeck')],
      currentCardIndex: 0,
      sessionStudiedCount: 0,
      sessionUniqueCardIds: [],
      sessionNativeRemainingCount: 12,
    });
    const html = renderToStaticMarkup(React.createElement(ReviewerView));
    assert.ok(html.includes('SubDeck'), 'must show current card deck name');
    assert.ok(
      html.includes('All Decks · 1 / 12'),
      'must prefix progress with All Decks scope so global count is not mistaken for sub-deck count'
    );
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      reviewLoading: prev.reviewLoading,
      reviewLoadError: prev.reviewLoadError,
      reviewScopeDeckId: prev.reviewScopeDeckId,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      sessionStudiedCount: prev.sessionStudiedCount,
      sessionUniqueCardIds: prev.sessionUniqueCardIds,
      sessionNativeRemainingCount: prev.sessionNativeRemainingCount,
    });
  }
});

test('3C: ReviewerView completion screen distinguishes unique cards from total answers on repeat reviews', () => {
  const prev = getAppState();
  try {
    setAppState({
      resolvedLang: 'zh-CN',
      inReviewMode: true,
      isSessionComplete: true,
      reviewLoading: false,
      reviewLoadError: null,
      reviewScopeDeckId: 'all',
      reviewQueue: [makeCard('1001', '1', 'DeckA'), makeCard('1002', '1', 'DeckA')],
      currentCardIndex: 1,
      sessionStudiedCount: 3,
      sessionUniqueCardIds: ['1001', '1002'],
      sessionCorrectCount: 2,
      sessionTotalTimeMs: 9000,
    });
    const html = renderToStaticMarkup(React.createElement(ReviewerView));
    assert.ok(html.includes('<span>2</span>'), 'must show 2 unique cards as primary metric');
    assert.ok(html.includes('共 3 次答题'), 'must show total 3 answers subtitle when repeat answers occurred');
  } finally {
    setAppState({
      resolvedLang: prev.resolvedLang,
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      reviewLoading: prev.reviewLoading,
      reviewLoadError: prev.reviewLoadError,
      reviewScopeDeckId: prev.reviewScopeDeckId,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      sessionStudiedCount: prev.sessionStudiedCount,
      sessionUniqueCardIds: prev.sessionUniqueCardIds,
      sessionCorrectCount: prev.sessionCorrectCount,
      sessionTotalTimeMs: prev.sessionTotalTimeMs,
    });
  }
});

test('2B: answerCurrentCard in-flight mutex blocks concurrent double-submit', async () => {
  const prev = getAppState();
  const card1 = makeCard('2001', '1', 'DeckA');
  const card2 = makeCard('2002', '1', 'DeckA');
  try {
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      isPreviewSession: false,
      reviewQueue: [card1, card2],
      currentCardIndex: 0,
      sessionStudiedCount: 0,
      sessionUniqueCardIds: [],
      sessionNativeRemainingCount: null,
    });
    // In offline/Node mode answerCurrentCard executes synchronously up to microtask;
    // firing two calls back-to-back must only record 1 answer while the first is in-flight.
    const p1 = appActions.answerCurrentCard(3, { skipFeedbackSound: true });
    const p2 = appActions.answerCurrentCard(3, { skipFeedbackSound: true });
    await Promise.all([p1, p2]);
    const after = getAppState();
    assert.equal(after.sessionStudiedCount, 1, 'second concurrent call must be ignored by in-flight lock');
    assert.deepEqual(after.sessionUniqueCardIds, ['2001']);
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      isPreviewSession: prev.isPreviewSession,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      sessionStudiedCount: prev.sessionStudiedCount,
      sessionUniqueCardIds: prev.sessionUniqueCardIds,
      sessionNativeRemainingCount: prev.sessionNativeRemainingCount,
      undoStack: prev.undoStack,
    });
  }
});
