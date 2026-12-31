// Reviewer full-stage scratchpad unit & SSR render tests
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test, section, ok, equal } from '../harness';
import {
  ReviewerScratchpadOverlay,
  ScratchpadIcon,
  ScratchpadToolbar,
  hitTestScratchpadStroke,
  normalizeScratchpadPrefs,
  resolveScratchpadStrokeColor,
  resolveScratchpadStrokeWidth,
  type ScratchpadStroke,
} from '../../../frontend/src/components/reviewer/ReviewerScratchpad';
import { translate } from '../../../frontend/src/i18n/translations';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

section('reviewerScratchpad · geometry, colors, persistence & SSR');

test('normalizeScratchpadPrefs validates persisted tool/color/size and falls back safely', () => {
  const valid = normalizeScratchpadPrefs({ tool: 'highlighter', colorId: 'danger', sizeId: 'lg' });
  equal(valid.tool, 'highlighter');
  equal(valid.colorId, 'danger');
  equal(valid.sizeId, 'lg');

  const fallback = normalizeScratchpadPrefs({ tool: 'eraser', colorId: 'invalid', sizeId: 'xl' });
  equal(fallback.tool, 'pen');
  equal(fallback.colorId, 'ink');
  equal(fallback.sizeId, 'md');
});

test('hitTestScratchpadStroke accurately detects object-level eraser hits and misses', () => {
  const stroke: ScratchpadStroke = {
    id: 1,
    tool: 'pen',
    colorId: 'ink',
    sizeId: 'md',
    points: [
      { x: 10, y: 10 },
      { x: 110, y: 10 },
    ],
  };
  ok(hitTestScratchpadStroke(stroke, 60, 12, 14), 'point near segment center should hit');
  ok(hitTestScratchpadStroke(stroke, 10, 20, 14), 'point near endpoint within radius should hit');
  equal(hitTestScratchpadStroke(stroke, 60, 50, 14), false, 'point far from segment should miss');
});

test('resolveScratchpadStrokeColor and width adapt to theme and tool', () => {
  equal(resolveScratchpadStrokeColor('ink', false, '#3076C3'), '#1D1D1F');
  equal(resolveScratchpadStrokeColor('ink', true, '#3E8AD9'), '#F2F3F7');
  equal(resolveScratchpadStrokeColor('brand', false, '#247A4F'), '#247A4F');
  ok(
    resolveScratchpadStrokeWidth('highlighter', 'md') > resolveScratchpadStrokeWidth('pen', 'md'),
    'highlighter width must exceed pen width'
  );
  ok(renderToStaticMarkup(<ScratchpadIcon />).includes('<svg'), 'ScratchpadIcon renders SVG');
});

test('ScratchpadToolbar and ReviewerScratchpadOverlay render cleanly in SSR without native title=', () => {
  const t = (key: Parameters<typeof translate>[1]) => translate('zh-CN', key);
  const noop = () => {};
  const toolbarHtml = renderToStaticMarkup(
    <ScratchpadToolbar
      tool="pen"
      colorId="ink"
      sizeId="md"
      canUndo={true}
      canRedo={false}
      hasStrokes={true}
      isDark={false}
      brandHex="#3076C3"
      onSelectTool={noop}
      onSelectColor={noop}
      onSelectSize={noop}
      onUndo={noop}
      onRedo={noop}
      onClear={noop}
      onClose={noop}
      t={t}
    />
  );
  ok(toolbarHtml.includes('role="toolbar"'), 'toolbar role present');
  ok(toolbarHtml.includes('aria-pressed="true"'), 'active tool/color/size marked aria-pressed');
  ok(!/\stitle=/.test(toolbarHtml), 'no native title= attribute allowed');

  const overlayHtml = renderToStaticMarkup(
    <ReviewerScratchpadOverlay
      open={true}
      strokes={[]}
      tool="highlighter"
      colorId="brand"
      sizeId="lg"
      isDark={false}
      brandHex="#3076C3"
      showInlineToolbar={true}
      canUndo={false}
      canRedo={false}
      onCommitStroke={noop}
      onEraseStrokeIds={noop}
      onSelectTool={noop}
      onSelectColor={noop}
      onSelectSize={noop}
      onUndo={noop}
      onRedo={noop}
      onClear={noop}
      onClose={noop}
      t={t}
    />
  );
  ok(overlayHtml.includes('reviewer-scratchpad-overlay'), 'overlay class rendered');
  ok(overlayHtml.includes('data-scratchpad-tool="highlighter"'), 'active tool data attribute rendered');
  ok(overlayHtml.includes('<canvas'), 'canvas mounted when open');
});

test('scratchpadOpen lives in global store and resets on exitReview, enterZenMode, and handleProfileChanged', async () => {
  equal(getAppState().scratchpadOpen, false, 'scratchpadOpen defaults to false');

  setAppState({ scratchpadOpen: true, inReviewMode: true });
  ok(getAppState().scratchpadOpen, 'scratchpadOpen can be toggled true');
  appActions.enterZenMode();
  equal(getAppState().scratchpadOpen, false, 'enterZenMode clears scratchpadOpen');
  appActions.exitZenMode();

  setAppState({ scratchpadOpen: true, inReviewMode: true });
  appActions.exitReview();
  equal(getAppState().scratchpadOpen, false, 'exitReview clears scratchpadOpen');

  setAppState({ scratchpadOpen: true });
  await appActions.handleProfileChanged();
  equal(getAppState().scratchpadOpen, false, 'handleProfileChanged clears scratchpadOpen');
});

test('handleNativeEditorClosed marks libraryStale and prunes deleted target/sibling cards', () => {
  const prev = getAppState();
  setAppState({
    activeTab: 'dashboard',
    inReviewMode: true,
    libraryStale: false,
    reviewQueue: [
      {
        id: '101',
        noteId: '201',
        noteTypeName: 'Basic',
        isCloze: false,
        cardType: 'review',
        deckId: '1',
        deckName: 'Default',
        fullDeckName: 'Default',
        front: 'Q1',
        reading: '',
        meaning: 'A1',
        etymology: '',
        example: '',
        extraHint: '',
        frontHtml: 'Q1',
        frontAnswerHtml: 'Q1',
        backHtml: 'A1',
        audioFiles: [],
        fields: { Front: 'Q1', Back: 'A1' },
        fieldOrder: ['Front', 'Back'],
        tags: [],
        reps: 1,
        lapses: 0,
        intervalDays: 1,
        stability: 1,
        difficulty: 5,
        lastReviewText: '1d',
        suspended: false,
        flags: 0,
        predictions: { again: '10m', hard: '2d', good: '4d', easy: '9d' },
        history: [],
      },
      {
        id: '102',
        noteId: '201',
        noteTypeName: 'Basic',
        isCloze: false,
        cardType: 'review',
        deckId: '1',
        deckName: 'Default',
        fullDeckName: 'Default',
        front: 'Q2',
        reading: '',
        meaning: 'A2',
        etymology: '',
        example: '',
        extraHint: '',
        frontHtml: 'Q2',
        frontAnswerHtml: 'Q2',
        backHtml: 'A2',
        audioFiles: [],
        fields: { Front: 'Q2', Back: 'A2' },
        fieldOrder: ['Front', 'Back'],
        tags: [],
        reps: 1,
        lapses: 0,
        intervalDays: 1,
        stability: 1,
        difficulty: 5,
        lastReviewText: '1d',
        suspended: false,
        flags: 0,
        predictions: { again: '10m', hard: '2d', good: '4d', easy: '9d' },
        history: [],
      },
    ],
    libraryCards: [
      {
        id: '101',
        noteId: '201',
        deckId: '1',
        deckName: 'Default',
        fullDeckName: 'Default',
        front: 'Q1',
        back: 'A1',
        tags: [],
        status: 'due',
        dueText: 'Due',
        difficultyLevel: 'medium',
        stability: 1,
        intervalDays: 1,
        mastery: 50,
        reps: 1,
        lapses: 0,
        suspended: false,
        flags: 0,
      },
      {
        id: '102',
        noteId: '201',
        deckId: '1',
        deckName: 'Default',
        fullDeckName: 'Default',
        front: 'Q2',
        back: 'A2',
        tags: [],
        status: 'due',
        dueText: 'Due',
        difficultyLevel: 'medium',
        stability: 1,
        intervalDays: 1,
        mastery: 50,
        reps: 1,
        lapses: 0,
        suspended: false,
        flags: 0,
      },
    ],
  });
  try {
    appActions.handleNativeEditorClosed({
      cardId: '101',
      prunedCardIds: ['101', '102'],
    });
    const next = getAppState();
    equal(next.libraryStale, true, 'native editor close sets libraryStale');
    equal(next.reviewQueue.length, 0, 'prunedCardIds removed from reviewQueue');
    equal(next.libraryCards.length, 0, 'prunedCardIds removed from libraryCards');
  } finally {
    setAppState({
      activeTab: prev.activeTab,
      inReviewMode: prev.inReviewMode,
      libraryStale: prev.libraryStale,
      reviewQueue: prev.reviewQueue,
      libraryCards: prev.libraryCards,
      undoStack: prev.undoStack,
    });
  }
});

test('review_session analytics event fires once across completion, Undo, and re-completion', async () => {
  const prev = getAppState();
  const prevWindow = (globalThis as any).window;
  const sessionEvents: number[] = [];

  try {
    await appActions.startReview('1', false, false, {
      preloadedCards: [
        {
          id: '501',
          noteId: '601',
          noteTypeName: 'Basic',
          isCloze: false,
          cardType: 'review',
          deckId: '1',
          deckName: 'Default',
          fullDeckName: 'Default',
          front: 'Q',
          reading: '',
          meaning: 'A',
          etymology: '',
          example: '',
          extraHint: '',
          frontHtml: 'Q',
          frontAnswerHtml: 'Q',
          backHtml: 'A',
          audioFiles: [],
          fields: { Front: 'Q', Back: 'A' },
          fieldOrder: ['Front', 'Back'],
          tags: [],
          reps: 1,
          lapses: 0,
          intervalDays: 1,
          stability: 1,
          difficulty: 5,
          lastReviewText: '1d',
          suspended: false,
          flags: 0,
          predictions: { again: '10m', hard: '2d', good: '4d', easy: '9d' },
          history: [],
        },
      ],
    });
    setAppState({ analyticsEnabled: true });
    (globalThis as any).window = {
      ...(prevWindow || {}),
      pycmd: (cmd: string, cb: (raw: string) => void) => {
        const parsed = JSON.parse(cmd.slice('modern_anki:'.length));
        if (parsed.action === 'analytics_track' && parsed.data?.event === 'review_session') {
          sessionEvents.push(Number(parsed.data.cards || 0));
          cb(JSON.stringify({ status: 'success', data: { ok: true } }));
          return;
        }
        if (parsed.action === 'answer_card') {
          cb(JSON.stringify({ status: 'success', data: { answered: true, rated: true } }));
          return;
        }
        if (parsed.action === 'get_review_queue') {
          cb(JSON.stringify({ status: 'success', data: { cards: [] } }));
          return;
        }
        cb(JSON.stringify({ status: 'success', data: { undone: true } }));
      },
    };

    await appActions.answerCurrentCard(3);
    equal(sessionEvents.length, 1, 'completing session logs review_session once');
    await appActions.undoLastReview();
    await appActions.answerCurrentCard(3);
    equal(sessionEvents.length, 1, 're-completing after Undo must not duplicate review_session');
  } finally {
    (globalThis as any).window = prevWindow;
    appActions.exitReview();
    setAppState({
      analyticsEnabled: prev.analyticsEnabled,
      inReviewMode: prev.inReviewMode,
      reviewQueue: prev.reviewQueue,
      undoStack: prev.undoStack,
      dashboard: prev.dashboard,
    });
  }
});

test('editing and saving a card with learning-step repeats preserves currentCardIndex and advances on answer', () => {
  const prev = getAppState();
  const prevWindow = (globalThis as any).window;
  const makeCard = (id: string, noteId: string, front: string, back: string, reps = 1) => ({
    id,
    noteId,
    noteTypeName: 'Basic',
    isCloze: false,
    cardType: 'learning' as const,
    deckId: '1',
    deckName: 'Default',
    fullDeckName: 'Default',
    front,
    reading: '',
    meaning: back,
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: front,
    frontAnswerHtml: front,
    backHtml: back,
    audioFiles: [],
    fields: { Front: front, Back: back },
    fieldOrder: ['Front', 'Back'],
    tags: [],
    reps,
    cardReps: reps,
    lapses: 0,
    intervalDays: 0,
    stability: 1,
    difficulty: 5,
    lastReviewText: '1m',
    suspended: false,
    flags: 0,
    predictions: { again: '1m', hard: '6m', good: '10m', easy: '4d' },
    history: [],
  });

  try {
    const cardA0 = makeCard('901', '1901', 'A', 'back A', 0);
    const cardB = makeCard('902', '1902', 'B', 'back B', 0);
    const cardARepeat = makeCard('901', '1901', 'A', 'back A', 1);
    const cardC = makeCard('903', '1903', 'C', 'back C', 0);

    // Case 1: Queue has [A, B, A] with active index at 2 (learning-step repeat of A).
    // Simulate handleNativeEditorClosed (synchronous applyInlineUpdateResponse) updating A in place.
    setAppState({
      inReviewMode: true,
      isPreviewSession: false,
      isSessionComplete: false,
      scopedSessionCardIds: null,
      reviewScopeDeckId: '1',
      activeDeckId: '1',
      reviewQueue: [cardA0, cardB, cardARepeat],
      currentCardIndex: 2,
      sessionStudiedCount: 2,
      isCardFlipped: true,
      snoozedCards: {},
    });

    appActions.handleNativeEditorClosed({
      cardId: '901',
      noteId: '1901',
      reviewCard: makeCard('901', '1901', 'A edited', 'back A edited', 1),
    });
    const afterEditA = getAppState();
    equal(afterEditA.reviewQueue.length, 3, 'history prefix must not be deduplicated away');
    equal(afterEditA.currentCardIndex, 2, 'currentCardIndex must stay aligned to active card A');
    equal(afterEditA.reviewQueue[2].front, 'A edited', 'active repeated card must receive edited content');
    equal(afterEditA.reviewQueue[0].front, 'A edited', 'history copy should also reflect updated note content');

    // Case 2: Queue has [A, B, A, B, C] at index 4; updating C must keep index 4 and update C.
    setAppState({
      reviewQueue: [cardA0, cardB, cardARepeat, makeCard('902', '1902', 'B', 'back B', 1), cardC],
      currentCardIndex: 4,
      isSessionComplete: false,
    });
    appActions.handleNativeEditorClosed({
      cardId: '903',
      noteId: '1903',
      reviewCard: makeCard('903', '1903', 'C edited', 'back C edited', 0),
    });
    const afterEditC = getAppState();
    equal(afterEditC.reviewQueue.length, 5, 'queue with prior duplicates must retain length 5');
    equal(afterEditC.currentCardIndex, 4, 'currentCardIndex must remain 4');
    equal(afterEditC.reviewQueue[4].front, 'C edited', 'active card C must be updated');

    // Case 3: Duplicate card ID inside the upcoming slice (>= currentCardIndex) is still deduplicated cleanly.
    setAppState({
      reviewQueue: [cardA0, cardB, cardARepeat, makeCard('901', '1901', 'A dup', 'back A', 1), cardC],
      currentCardIndex: 2,
      isSessionComplete: false,
    });
    appActions.handleNativeEditorClosed({
      cardId: '901',
      noteId: '1901',
      reviewCard: makeCard('901', '1901', 'A deduped', 'back A', 1),
    });
    const afterDedup = getAppState();
    equal(afterDedup.reviewQueue.length, 4, 'upcoming duplicate should be deduplicated while history remains');
    equal(afterDedup.currentCardIndex, 2, 'currentCardIndex stays at active A');
    equal(afterDedup.reviewQueue[2].id, '901', 'active card remains A');
    equal(afterDedup.reviewQueue[3].id, '903', 'next card after dedup is C');

    // Case 4: Offline saveCardEdits (sync fast path) updates the active repeated occurrence, not only index 0.
    setAppState({
      reviewQueue: [cardA0, cardB, cardARepeat],
      currentCardIndex: 2,
      isSessionComplete: false,
    });
    void appActions.saveCardEdits({
      cardId: '901',
      noteId: '1901',
      deckId: '1',
      deckName: 'Default',
      front: 'A modal edited',
      back: 'back A modal edited',
      tags: ['fixed'],
      fields: { Front: 'A modal edited', Back: 'back A modal edited' },
    });
    const afterModalSave = getAppState();
    equal(afterModalSave.reviewQueue.length, 3, 'saveCardEdits retains repeated queue length');
    equal(afterModalSave.currentCardIndex, 2, 'saveCardEdits retains currentCardIndex');
    equal(afterModalSave.reviewQueue[2].front, 'A modal edited', 'active repeated card receives modal edit');
    equal(afterModalSave.reviewQueue[0].front, 'A modal edited', 'history copy also receives modal edit');
  } finally {
    (globalThis as any).window = prevWindow;
    setAppState({
      inReviewMode: prev.inReviewMode,
      isPreviewSession: prev.isPreviewSession,
      isSessionComplete: prev.isSessionComplete,
      scopedSessionCardIds: prev.scopedSessionCardIds,
      reviewScopeDeckId: prev.reviewScopeDeckId,
      activeDeckId: prev.activeDeckId,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      sessionStudiedCount: prev.sessionStudiedCount,
      isCardFlipped: prev.isCardFlipped,
      snoozedCards: prev.snoozedCards,
      libraryCards: prev.libraryCards,
      cmdKResults: prev.cmdKResults,
      undoStack: prev.undoStack,
      libraryStale: prev.libraryStale,
    });
  }
});

test('handleNativeEditorClosed adjusts currentCardIndex and completion state when cards are pruned', () => {
  const prev = getAppState();
  const makeCard = (id: string, noteId: string, front: string) => ({
    id,
    noteId,
    noteTypeName: 'Basic',
    isCloze: false,
    cardType: 'review' as const,
    deckId: '1',
    deckName: 'Default',
    fullDeckName: 'Default',
    front,
    reading: '',
    meaning: 'back',
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: front,
    frontAnswerHtml: front,
    backHtml: 'back',
    audioFiles: [],
    fields: { Front: front, Back: 'back' },
    fieldOrder: ['Front', 'Back'],
    tags: [],
    reps: 1,
    lapses: 0,
    intervalDays: 1,
    stability: 1,
    difficulty: 5,
    lastReviewText: '1d',
    suspended: false,
    flags: 0,
    predictions: { again: '10m', hard: '2d', good: '4d', easy: '9d' },
    history: [],
  });

  try {
    // Prune a history card before currentCardIndex -> index decrements to keep pointing at active card C.
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      reviewQueue: [makeCard('1', '11', 'A'), makeCard('2', '12', 'B'), makeCard('3', '13', 'C')],
      currentCardIndex: 2,
    });
    appActions.handleNativeEditorClosed({ cardId: '1', prunedCardIds: ['1'] });
    equal(getAppState().currentCardIndex, 1, 'pruning history card decrements currentCardIndex');
    equal(getAppState().reviewQueue[getAppState().currentCardIndex]?.id, '3', 'active card remains C');
    equal(getAppState().isSessionComplete, false, 'session stays active');

    // Prune active card when an upcoming card exists -> advances cleanly to upcoming card.
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      reviewQueue: [makeCard('1', '11', 'A'), makeCard('2', '12', 'B'), makeCard('3', '13', 'C')],
      currentCardIndex: 1,
    });
    appActions.handleNativeEditorClosed({ cardId: '2', prunedCardIds: ['2'] });
    equal(getAppState().currentCardIndex, 1, 'pruning active card keeps index pointing to upcoming card');
    equal(getAppState().reviewQueue[getAppState().currentCardIndex]?.id, '3', 'active card shifts to C');
    equal(getAppState().isSessionComplete, false, 'session stays active when upcoming card exists');

    // Prune active card when only history cards remain -> marks session complete.
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      reviewQueue: [makeCard('1', '11', 'A'), makeCard('2', '12', 'B')],
      currentCardIndex: 1,
    });
    appActions.handleNativeEditorClosed({ cardId: '2', prunedCardIds: ['2'] });
    equal(getAppState().isSessionComplete, true, 'pruning final active card marks session complete');
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      libraryStale: prev.libraryStale,
      profileGeneration: prev.profileGeneration + 1,
    });
  }
});
