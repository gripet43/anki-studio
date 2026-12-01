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
