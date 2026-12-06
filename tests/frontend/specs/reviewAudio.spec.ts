// ============================================================================
// Card Audio Auto-Play & Side Separation Pure Logic Tests
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { section, test, eq, equal, ok } from '../harness';
import { ReviewerView } from '../../../frontend/src/components/reviewer/ReviewerView';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';
import {
  REVIEW_COMPLETE_SOUND_URL,
  REVIEW_CORRECT_SOUND_URL,
  REVIEW_WRONG_SOUND_URL,
  resetReviewFeedbackAudioCache,
} from '../../../frontend/src/utils/reviewFeedbackAudio';
import {
  getSandboxPlayAudioFile,
  normalizeAudioList,
  resolveAudioFilesToPlay,
  resolveAutoPlayAudioFiles,
  resolveManualPlayAudioFiles,
  resolveVisibleAudioFiles,
} from '../../../frontend/src/utils/reviewAudio';

section('reviewAudio · auto-play & side separation');

test('resolveAutoPlayAudioFiles respects independent front/back switches', () => {
  const card = {
    audioFiles: ['q1.mp3', 'q2.mp3', 'a1.mp3'],
    frontAudioFiles: ['q1.mp3', 'q2.mp3'],
    backAudioFiles: ['a1.mp3'],
  };

  eq(
    resolveAutoPlayAudioFiles(card, 'front', { autoPlayFrontAudio: false, autoPlayBackAudio: true }),
    []
  );
  eq(
    resolveAutoPlayAudioFiles(card, 'front', { autoPlayFrontAudio: true, autoPlayBackAudio: false }),
    ['q1.mp3', 'q2.mp3']
  );
  eq(
    resolveAutoPlayAudioFiles(card, 'back', { autoPlayFrontAudio: true, autoPlayBackAudio: true }),
    ['a1.mp3']
  );
  eq(
    resolveAutoPlayAudioFiles(card, 'back', { autoPlayFrontAudio: true, autoPlayBackAudio: false }),
    []
  );
});

test('resolveAutoPlayAudioFiles falls back to front audio on flip when back has no independent audio', () => {
  const frontOnlyCard = {
    audioFiles: ['front.mp3', 'front2.mp3'],
    frontAudioFiles: ['front.mp3', 'front2.mp3'],
    backAudioFiles: [],
  };

  eq(
    resolveAutoPlayAudioFiles(frontOnlyCard, 'back', {
      autoPlayFrontAudio: false,
      autoPlayBackAudio: true,
    }),
    ['front.mp3', 'front2.mp3']
  );

  eq(
    resolveAutoPlayAudioFiles(frontOnlyCard, 'back', {
      autoPlayFrontAudio: true,
      autoPlayBackAudio: false,
    }),
    []
  );
});

test('resolveAutoPlayAudioFiles never leaks back-only audio onto front', () => {
  const backOnlyCard = {
    audioFiles: ['answer.mp3'],
    frontAudioFiles: [],
    backAudioFiles: ['answer.mp3'],
  };

  eq(
    resolveAutoPlayAudioFiles(backOnlyCard, 'front', {
      autoPlayFrontAudio: true,
      autoPlayBackAudio: true,
    }),
    []
  );
  eq(
    resolveAutoPlayAudioFiles(backOnlyCard, 'back', {
      autoPlayFrontAudio: false,
      autoPlayBackAudio: true,
    }),
    ['answer.mp3']
  );
});

test('manual play and visible audio chips stay scoped per card side', () => {
  const splitCard = {
    audioFiles: ['q.mp3', 'a.mp3'],
    frontAudioFiles: ['q.mp3'],
    backAudioFiles: ['a.mp3'],
  };
  eq(resolveManualPlayAudioFiles(splitCard, false), ['q.mp3']);
  eq(resolveManualPlayAudioFiles(splitCard, true), ['a.mp3']);
  eq(resolveVisibleAudioFiles(splitCard, false), ['q.mp3']);
  eq(resolveVisibleAudioFiles(splitCard, true), ['q.mp3', 'a.mp3']);

  const frontOnly = {
    audioFiles: ['only_q.mp3'],
    frontAudioFiles: ['only_q.mp3'],
    backAudioFiles: [],
  };
  eq(resolveManualPlayAudioFiles(frontOnly, false), ['only_q.mp3']);
  eq(resolveManualPlayAudioFiles(frontOnly, true), ['only_q.mp3']);

  const backOnly = {
    audioFiles: ['only_a.mp3'],
    frontAudioFiles: [],
    backAudioFiles: ['only_a.mp3'],
  };
  eq(resolveManualPlayAudioFiles(backOnly, false), []);
  eq(resolveVisibleAudioFiles(backOnly, false), []);
  eq(resolveManualPlayAudioFiles(backOnly, true), ['only_a.mp3']);

  const extraOnly = {
    audioFiles: ['extra.mp3'],
    frontAudioFiles: [],
    backAudioFiles: [],
  };
  eq(resolveManualPlayAudioFiles(extraOnly, true), ['extra.mp3']);
});

test('getSandboxPlayAudioFile resolves play:q:N and play:a:N accurately for Cloze and fallback', () => {
  const clozeSandboxCard = {
    audioFiles: ['prompt.mp3', 'cloze_ans.mp3'],
    frontAudioFiles: ['prompt.mp3'],
    backAudioFiles: ['cloze_ans.mp3'],
    sandboxQuestionAudioFiles: ['prompt.mp3'],
    sandboxAnswerAudioFiles: ['prompt.mp3', 'cloze_ans.mp3'],
  };

  equal(getSandboxPlayAudioFile(clozeSandboxCard, 'q', 0), 'prompt.mp3');
  equal(getSandboxPlayAudioFile(clozeSandboxCard, 'a', 0), 'prompt.mp3');
  equal(getSandboxPlayAudioFile(clozeSandboxCard, 'a', 1), 'cloze_ans.mp3');

  const basicFallback = {
    audioFiles: ['f.mp3', 'b.mp3'],
    frontAudioFiles: ['f.mp3'],
    backAudioFiles: ['b.mp3'],
  };
  equal(getSandboxPlayAudioFile(basicFallback, 'q', 0), 'f.mp3');
  equal(getSandboxPlayAudioFile(basicFallback, 'a', 0), 'b.mp3');
  equal(getSandboxPlayAudioFile(undefined, 'a', 0), undefined);
});

test('normalizeAudioList and resolveAudioFilesToPlay deduplicate and trim', () => {
  eq(normalizeAudioList([' a.mp3 ', '', 'a.mp3', 'b.mp3']), ['a.mp3', 'b.mp3']);
  eq(resolveAudioFilesToPlay(' word.mp3 '), ['word.mp3']);
  eq(resolveAudioFilesToPlay([' 1.mp3 ', '2.mp3', '1.mp3']), ['1.mp3', '2.mp3']);
  eq(resolveAudioFilesToPlay('   '), []);
});

function extractAudioPopoverHtml(fullHtml: string): string {
  const start = fullHtml.indexOf('popover="auto"');
  const audioIdx = start !== -1 ? fullHtml.indexOf('--reviewer-audio-anchor', start) : -1;
  ok(start !== -1 && audioIdx !== -1, 'expected ReviewerView to render audio popover anchor');
  const openTagStart = fullHtml.lastIndexOf('<div', audioIdx);
  const flagIdx = fullHtml.indexOf('--reviewer-flag-anchor', audioIdx);
  const flagTagStart = flagIdx !== -1 ? fullHtml.lastIndexOf('<div', flagIdx) : -1;
  ok(openTagStart !== -1 && flagTagStart !== -1, 'expected bounded audio popover slice');
  return fullHtml.slice(openTagStart, flagTagStart);
}

test('audio popover matches Display popover surface, bordered header, .anki-switch-sm checkboxes, and card-tile action link', () => {
  const prev = getAppState();
  setAppState({
    inReviewMode: true,
    isSessionComplete: false,
    inlineEditing: false,
    resolvedLang: 'zh-CN',
    theme: 'light',
    systemDark: false,
    autoPlayFrontAudio: true,
    autoPlayBackAudio: true,
    reviewQueue: [
      {
        id: '301',
        noteId: 'n-301',
        notetypeId: 'nt-basic',
        noteTypeName: 'Basic',
        isCloze: false,
        cardType: 'review',
        deckId: '1',
        deckName: 'Default',
        fullDeckName: 'Default',
        front: 'Prompt',
        reading: '',
        meaning: 'Answer',
        etymology: '',
        example: '',
        extraHint: '',
        frontHtml: 'Prompt',
        frontAnswerHtml: 'Prompt',
        backHtml: 'Answer',
        audioFiles: [],
        fields: { Front: 'Prompt', Back: 'Answer' },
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
    currentCardIndex: 0,
  });
  try {
    const html = renderToStaticMarkup(React.createElement(ReviewerView));
    const pop = extractAudioPopoverHtml(html);

    ok(pop.includes('w-[300px]'), 'expected uniform 300px popover width matching Display popover');
    ok(pop.includes('bg-[var(--bg-card)]'), 'expected warm card surface matching Display popover');
    ok(!/backdrop-blur|\/96/.test(pop), 'audio popover must remain opaque without backdrop-blur');
    ok(pop.includes('flex flex-col gap-3'), 'expected flex gap-3 container matching Display popover');
    ok(pop.includes('h-9 pb-3 border-b'), 'expected bordered header bar matching Display popover');
    ok(pop.includes('>声音与朗读<'), 'expected overarching Audio & Sound header title');
    ok(pop.includes('>卡片朗读<'), 'expected Card Audio section label');
    ok(pop.includes('data-card-audio-volume-slider="true"'), 'expected card audio volume slider');
    ok(!pop.includes('>Q + A<'), 'audio popover header should not render redundant Q + A pill');

    ok(pop.includes('>学习提示音<'), 'expected Study sound effects switch label in audio popover');
    ok(pop.includes('答对、答错及牌组完成时播放'), 'expected Study sound effects subtitle in audio popover');
    ok(pop.includes('data-feedback-sound-volume-slider="true"'), 'expected study feedback sound volume slider');

    const switchInputs = Array.from(
      pop.matchAll(/<input\b[^>]*id="([^"]+)"[^>]*class="anki-switch anki-switch-sm[^"]*"[^>]*>/g)
    );
    equal(switchInputs.length, 3, 'expected three .anki-switch.anki-switch-sm toggles');
    for (const m of switchInputs) {
      ok(pop.includes(`<label for="${m[1]}"`), `expected explicit <label for="${m[1]}"> linked to switch`);
    }
    ok(pop.includes('前往「答题设置」'), 'expected lightweight footer link to Answer Settings');
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      inlineEditing: prev.inlineEditing,
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
      autoPlayFrontAudio: prev.autoPlayFrontAudio,
      autoPlayBackAudio: prev.autoPlayBackAudio,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
    });
  }
});

test('answerCurrentCard honors skipFeedbackSound on non-final cards while preserving completion fanfare', () => {
  const playedUrls: string[] = [];
  const prevWindow = (globalThis as any).window;

  class FakeAudio {
    src: string;
    preload = '';
    volume = 1;
    currentTime = 0;
    paused = true;
    constructor(url: string) {
      this.src = url;
    }
    load() {}
    pause() {
      this.paused = true;
    }
    play() {
      this.paused = false;
      playedUrls.push(this.src);
      return Promise.resolve();
    }
  }

  (globalThis as any).window = {
    Audio: FakeAudio,
    location: { protocol: 'file:' },
  };
  resetReviewFeedbackAudioCache();

  const makeCard = (id: string) => ({
    id,
    noteId: `n-${id}`,
    notetypeId: 'nt-basic',
    noteTypeName: 'Basic',
    isCloze: false,
    cardType: 'review' as const,
    deckId: '1',
    deckName: 'Default',
    fullDeckName: 'Default',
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

  const prev = getAppState();
  try {
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      zenMode: false,
      reviewFeedbackSound: true,
      isPreviewSession: true,
      reviewQueue: [makeCard('c1'), makeCard('c2'), makeCard('c3')],
      currentCardIndex: 0,
      isCardFlipped: true,
      undoStack: [],
    });

    // 1. Pre-played at gesture commit -> answerCurrentCard skips duplicate correct chime
    void appActions.answerCurrentCard(3, { skipFeedbackSound: true });
    eq(playedUrls, []);

    // 2. Direct call without skipFeedbackSound still plays wrong tone
    void appActions.answerCurrentCard(1);
    eq(playedUrls, [REVIEW_WRONG_SOUND_URL]);

    // 3. Final card completing session still plays fanfare even if skipFeedbackSound is passed
    playedUrls.length = 0;
    setAppState({
      reviewQueue: [makeCard('c-last')],
      currentCardIndex: 0,
      isSessionComplete: false,
      isCardFlipped: true,
    });
    void appActions.answerCurrentCard(3, { skipFeedbackSound: true });
    eq(playedUrls, [REVIEW_COMPLETE_SOUND_URL]);

    // 4. Direct correct answer on non-final card plays correct chime
    playedUrls.length = 0;
    setAppState({
      reviewQueue: [makeCard('c-a'), makeCard('c-b')],
      currentCardIndex: 0,
      isSessionComplete: false,
      isCardFlipped: true,
    });
    void appActions.answerCurrentCard(3);
    eq(playedUrls, [REVIEW_CORRECT_SOUND_URL]);
  } finally {
    resetReviewFeedbackAudioCache();
    (globalThis as any).window = prevWindow;
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      zenMode: prev.zenMode,
      reviewFeedbackSound: prev.reviewFeedbackSound,
      isPreviewSession: prev.isPreviewSession,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
      isCardFlipped: prev.isCardFlipped,
      undoStack: prev.undoStack,
    });
  }
});
