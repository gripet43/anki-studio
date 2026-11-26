// ============================================================================
// Native IPC Store Tests for Issues #6 & #7:
// 1. 30m skip never calls answer_card, and Cmd+Z undo after skip NEVER calls
//    native `undo`, while a second Cmd+Z DOES undo the prior rated card.
// 2. Scoped Custom Study session continuation (`continueReviewSession`) calls
//    `start_review` with `{ cardIds, onlyIntradayLearning: true }` and never
//    pulls unrelated deck cards, while filtering out actively snoozed cards.
// ============================================================================

import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = require(path.resolve(__dirname, '../frontend/node_modules/esbuild'));

const storeEntry = path.resolve(__dirname, '../frontend/src/stores/useAppStore.ts');

const bundled = await esbuild.build({
  entryPoints: [storeEntry],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node18',
  loader: { '.ts': 'ts', '.tsx': 'tsx' },
});

const dataUrl = `data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`;

const rpcLog = [];

function makeCard(id, front) {
  return {
    id,
    noteId: `n-${id}`,
    noteTypeName: 'Basic',
    isCloze: false,
    cardType: 'new',
    deckId: '1',
    deckName: 'Math',
    fullDeckName: 'Math',
    front,
    reading: '',
    meaning: `Back ${id}`,
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: front,
    frontAnswerHtml: front,
    backHtml: `Back ${id}`,
    audioFiles: [],
    fields: { Front: front, Back: `Back ${id}` },
    fieldOrder: ['Front', 'Back'],
    tags: [],
    reps: 0,
    lapses: 0,
    intervalDays: 0,
    stability: 0,
    difficulty: 5,
    lastReviewText: 'New',
    suspended: false,
    flags: 0,
    predictions: { again: '1m', hard: '6m', good: '10m', easy: '4d' },
    history: [],
  };
}

let mockStartReviewCards = [];

globalThis.window = {
  pycmd: (raw, cb) => {
    const req = JSON.parse(raw.slice('modern_anki:'.length));
    rpcLog.push({ action: req.action, data: req.data });
    let resp = {};
    if (req.action === 'answer_card') {
      resp = {
        answered: true,
        cardId: req.data.cardId,
        ease: req.data.ease,
        updatedQueue: 1,
        predictions: { again: '1m', hard: '10m', good: '1d', easy: '4d' },
      };
    } else if (req.action === 'start_review') {
      resp = { cards: mockStartReviewCards, isPreviewOnly: false };
    } else if (req.action === 'start_custom_study') {
      resp = {
        success: true,
        cards: [makeCard('101', 'C101'), makeCard('102', 'C102')],
        cardIds: ['101', '102'],
        count: 2,
        totalMatched: 2,
        isPreviewOnly: false,
      };
    } else if (req.action === 'undo') {
      resp = { undone: true, label: 'Undone' };
    }
    if (typeof cb === 'function') {
      queueMicrotask(() => cb(JSON.stringify({ status: 'success', data: resp })));
    }
  },
  addEventListener: () => {},
  removeEventListener: () => {},
  matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
};
globalThis.pycmd = globalThis.window.pycmd;

const { appActions, getAppState } = await import(dataUrl);

// 1. Start unified library Custom Study session (real FSRS, not preview)
const started = await appActions.startCustomStudySession({
  preset: 'library',
  cardIds: ['101', '102'],
  sortOrder: 'keep_order',
  limit: 'all',
  isPreviewOnly: false,
});
assert.equal(started.success, true);
assert.equal(getAppState().isPreviewSession, false);
assert.deepEqual(getAppState().scopedSessionCardIds, ['101', '102']);

// 2. Answer Card 101 with Good -> calls answer_card, moves to Card 102
await appActions.answerCurrentCard(3);
assert.equal(rpcLog.filter((r) => r.action === 'answer_card').length, 1);
assert.equal(getAppState().reviewQueue[getAppState().currentCardIndex]?.id, '102');

// 3. Skip Card 102 for 30m -> NO answer_card call; continuation requests ONLY scoped intraday learning cards
//    and filters out actively snoozed 102 even if backend returned it.
mockStartReviewCards = [makeCard('101', 'C101 Step 2'), makeCard('102', 'C102 Snoozed')];
await appActions.snoozeCurrentReviewCard();
assert.equal(rpcLog.filter((r) => r.action === 'answer_card').length, 1, 'skip must never call answer_card');

const contCall = rpcLog.find((r) => r.action === 'start_review');
assert.ok(contCall, 'finishing batch in scoped FSRS session must call start_review');
assert.deepEqual(contCall.data.cardIds, ['101', '102']);
assert.equal(contCall.data.onlyIntradayLearning, true);
// Card 102 is actively snoozed, so continuation queue must contain ONLY Card 101!
assert.deepEqual(
  getAppState().reviewQueue.map((c) => c.id),
  ['101']
);

// 4. First Cmd+Z undo reverts ONLY the skip of Card 102 — MUST NOT call native `undo`!
await appActions.undoLastReview();
assert.equal(
  rpcLog.filter((r) => r.action === 'undo').length,
  0,
  'undoing a 30m skip must NEVER call native Anki undo'
);
assert.equal(getAppState().reviewQueue[getAppState().currentCardIndex]?.id, '102');
assert.equal(getAppState().snoozedCards['102'], undefined);

// 5. Second Cmd+Z undo reverts the actual FSRS rating of Card 101 — MUST call native `undo`!
await appActions.undoLastReview();
assert.equal(
  rpcLog.filter((r) => r.action === 'undo').length,
  1,
  'undoing a real FSRS rating must call native Anki undo'
);
assert.equal(getAppState().reviewQueue[getAppState().currentCardIndex]?.id, '101');

appActions.exitReview();
console.log('[Snooze & Scoped Custom Study Store Test] ALL CHECKS PASSED!');
