// ============================================================================
// Native IPC Store Tests for GitHub Issue #9:
// 1. Toggling back from Native UI (`initFromAnki(true, { syncNativeActiveDeck: true })`)
//    adopts Anki's native `currentDeckId` (e.g. deep sub-deck N4) instead of
//    resetting to top-level `Language Learning` and overwriting native selection.
// 2. `startReview()` enters `reviewLoading: true` while awaiting IPC, and on
//    bridge rejection or backend `error` sets `reviewLoadError` with
//    `isSessionComplete: false` (NEVER falsely rendering "Session Complete").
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
let startReviewResponder = () => ({ cards: [], totalDue: 0, isPreviewOnly: false });
let dashboardCurrentDeckId = '15';

const sampleDecks = [
  {
    id: '10',
    parentId: null,
    name: 'Language Learning',
    fullName: 'Language Learning',
    depth: 0,
    isChild: false,
    totalCards: 100,
    dueReview: 5,
    dueNew: 5,
    mastery: 20,
    icon: 'book',
    accent: 'indigo',
    childrenCount: 1,
  },
  {
    id: '15',
    parentId: '14',
    name: 'N4',
    fullName: 'Language Learning::JLPT::N1::N2::N3::N4',
    depth: 5,
    isChild: true,
    totalCards: 40,
    dueReview: 4,
    dueNew: 6,
    mastery: 30,
    icon: 'book',
    accent: 'blue',
    childrenCount: 0,
  },
];

function makeCard(id, deckId, deckName) {
  return {
    id,
    noteId: `n-${id}`,
    noteTypeName: 'Basic',
    isCloze: false,
    cardType: 'new',
    deckId,
    deckName,
    fullDeckName: deckName,
    front: `Front ${id}`,
    reading: '',
    meaning: `Back ${id}`,
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: `Front ${id}`,
    frontAnswerHtml: `Front ${id}`,
    backHtml: `Back ${id}`,
    audioFiles: [],
    fields: { Front: `Front ${id}`, Back: `Back ${id}` },
    fieldOrder: ['Front', 'Back'],
    tags: [],
    reps: 0,
    lapses: 0,
    intervalDays: 0,
    stability: 1,
    difficulty: 5,
    lastReviewText: 'New',
    suspended: false,
    flags: 0,
    predictions: { again: '10m', hard: '1d', good: '3d', easy: '7d' },
    history: [],
  };
}

globalThis.window = {
  matchMedia: () => ({ matches: false }),
  pycmd: (cmd, cb) => {
    const raw = cmd.replace(/^modern_anki:/, '');
    const parsed = JSON.parse(raw);
    rpcLog.push(parsed);
    if (parsed.action === 'get_dashboard') {
      cb(
        JSON.stringify({
          status: 'success',
          data: {
            userName: 'Tester',
            greeting: 'Hi',
            dateDisplay: 'Today',
            synced: true,
            syncedAt: Date.now(),
            language: 'en',
            decks: sampleDecks,
            currentDeckId: dashboardCurrentDeckId,
            todayStats: {
              completed: 0,
              dailyGoal: 20,
              remainingForGoal: 10,
              estimatedMinutes: 3,
              dueReview: 5,
              dueNew: 5,
              totalPending: 10,
              correctRateToday: 0,
            },
            streak: { current: 1, longest: 1, weekActiveDays: 1, weekTotalDays: 7 },
            heatmap: { totalYearReviews: 0, weekTotalCards: 0, dailyAverage: 0, retentionRate: 0, wowChange: '0%', cells: [] },
            weeklyRhythm: { days: [], avgSecondsPerCard: 0, longestSessionMinutes: 0 },
          },
        })
      );
      return;
    }
    if (parsed.action === 'start_review') {
      const outcome = startReviewResponder(parsed.data);
      if (outcome && outcome.__error) {
        cb(JSON.stringify({ status: 'error', message: outcome.__error }));
        return;
      }
      cb(JSON.stringify({ status: 'success', data: outcome }));
      return;
    }
    cb(JSON.stringify({ status: 'success', data: {} }));
  },
};

const { appActions, getAppState, setAppState } = await import(dataUrl);

// 1. Toggling back from Native UI syncs deep sub-deck `N4` (id=15) instead of clobbering it with `10`
setAppState({
  isInitialSyncing: false,
  decks: sampleDecks,
  activeDeckId: '10',
  inReviewMode: true,
  isSessionComplete: true,
  reviewScopeDeckId: '10',
  reviewQueue: [],
});
rpcLog.length = 0;
dashboardCurrentDeckId = '15';
startReviewResponder = (data) => ({
  deckId: data.deckId,
  totalDue: 1,
  isPreviewOnly: false,
  cards: [makeCard('c-n4-1', '15', 'N4')],
});

await appActions.initFromAnki(true, { syncNativeActiveDeck: true });
assert.equal(getAppState().activeDeckId, '15', 'activeDeckId must sync to native N4');
assert.equal(getAppState().reviewScopeDeckId, '15', 'reviewScopeDeckId must adopt native N4');
assert.equal(getAppState().isSessionComplete, false, 'must exit stale completion screen when switching to native N4');
assert.equal(getAppState().reviewQueue.length, 1);
assert.equal(getAppState().reviewQueue[0].id, 'c-n4-1');
const startCalls = rpcLog.filter((r) => r.action === 'start_review');
assert.equal(startCalls.length, 1);
assert.equal(startCalls[0].data.deckId, '15', 'must NOT send stale top-level deck 10 back to Anki');

// 2. Bridge error in startReview sets reviewLoadError and NEVER sets isSessionComplete=true
startReviewResponder = () => ({ __error: 'Simulated bridge timeout' });
await appActions.startReview('15');
assert.equal(getAppState().reviewLoading, false);
assert.equal(getAppState().isSessionComplete, false, 'bridge error must NOT show Session Complete');
assert.ok(String(getAppState().reviewLoadError || '').includes('Simulated bridge timeout'));

// 3. Backend serialization error payload ({ cards: [], error: ... }) also sets reviewLoadError
startReviewResponder = () => ({ cards: [], totalDue: 3, isPreviewOnly: false, error: 'RuntimeError: corrupt card' });
await appActions.startReview('15');
assert.equal(getAppState().reviewLoading, false);
assert.equal(getAppState().isSessionComplete, false, 'backend serialization error must NOT show Session Complete');
assert.ok(String(getAppState().reviewLoadError || '').includes('corrupt card'));

// 4. Genuine empty deck ({ cards: [], totalDue: 0 }) cleanly marks isSessionComplete=true with no error
startReviewResponder = () => ({ cards: [], totalDue: 0, isPreviewOnly: false });
await appActions.startReview('15');
assert.equal(getAppState().reviewLoading, false);
assert.equal(getAppState().reviewLoadError, null);
assert.equal(getAppState().isSessionComplete, true);

console.log('ALL Issue #9 native IPC store tests passed!');
