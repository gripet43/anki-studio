// ============================================================================
// Card Paper Style & Physical Stationery Stack Specs
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { section, test, ok, equal } from '../harness';
import {
  CARD_PAPER_STYLES,
  getCardPaperStackSlots,
  getExpandedStackPoses,
  isNoteStockPaper,
  normalizeCardPaperStyle,
} from '../../../frontend/src/utils/cardPaperStyle';
import { ACCENT_COLOR_LIST } from '../../../frontend/src/utils/themeTokens';
import { ReviewerView } from '../../../frontend/src/components/reviewer/ReviewerView';
import { SettingsModal } from '../../../frontend/src/components/settings/SettingsModal';
import { ReviewCardItem } from '../../../frontend/src/bridge/pycmd';
import { getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

function makeCard(overrides: Partial<ReviewCardItem> = {}): ReviewCardItem {
  return {
    id: '501',
    noteId: 'n-501',
    notetypeId: 'nt-basic',
    noteTypeName: 'Basic',
    isCloze: false,
    cardType: 'review',
    deckId: '1',
    deckName: 'Default',
    fullDeckName: 'Default',
    front: 'Serendipity',
    reading: '',
    meaning: '意外之喜',
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: 'Serendipity',
    frontAnswerHtml: 'Serendipity',
    backHtml: '意外之喜',
    audioFiles: [],
    fields: { Front: 'Serendipity', Back: '意外之喜' },
    fieldOrder: ['Front', 'Back'],
    tags: [],
    reps: 2,
    lapses: 0,
    intervalDays: 4,
    stability: 4,
    difficulty: 5,
    lastReviewText: '4d',
    suspended: false,
    flags: 0,
    predictions: { again: '10m', hard: '3d', good: '6d', easy: '12d' },
    history: [],
    ...overrides,
  };
}

section('Card Paper Style · Stack Slot Invariants & UI Integration');

test('CARD_PAPER_STYLES places clean (Default) first while normalizeCardPaperStyle falls back safely to note', () => {
  equal(CARD_PAPER_STYLES[0], 'clean');
  equal(CARD_PAPER_STYLES.join(','), 'clean,note,cotton,grid');
  equal(normalizeCardPaperStyle('note'), 'note');
  equal(normalizeCardPaperStyle('cotton'), 'cotton');
  equal(normalizeCardPaperStyle('grid'), 'grid');
  equal(normalizeCardPaperStyle('clean'), 'clean');
  equal(normalizeCardPaperStyle(undefined), 'note');
  equal(normalizeCardPaperStyle('unknown'), 'note');
  equal(isNoteStockPaper('note'), true);
  equal(isNoteStockPaper('cotton'), true);
  equal(isNoteStockPaper('grid'), false);
  equal(isNoteStockPaper('clean'), false);
});

test('getCardPaperStackSlots preserves zero-teleport promotion invariant across all accents & themes', () => {
  for (const accent of ACCENT_COLOR_LIST) {
    for (const isDark of [false, true]) {
      for (const style of CARD_PAPER_STYLES) {
        if (style === 'clean') continue;
        for (let i = 0; i < 6; i++) {
          const cur = getCardPaperStackSlots(accent.id, isDark, style, i);
          const next = getCardPaperStackSlots(accent.id, isDark, style, i + 1);
          equal(
            next.current.bg,
            cur.next.bg,
            `${accent.id}/${isDark ? 'dark' : 'light'}/${style} step ${i}: current must match previous next`
          );
          equal(
            next.next.bg,
            cur.afterNext.bg,
            `${accent.id}/${isDark ? 'dark' : 'light'}/${style} step ${i}: next must match previous afterNext`
          );
        }
      }
    }
  }
});

test('getExpandedStackPoses flips parity cleanly', () => {
  const even = getExpandedStackPoses(1);
  const odd = getExpandedStackPoses(-1);
  equal(even.layer2Promoted.x, odd.layer1.x);
  equal(even.layer2Promoted.rot, odd.layer1.rot);
  equal(even.layer2Promoted.scale, odd.layer1.scale);
});

test('ReviewerView applies paper surface to Track A, renders backing layers & Aa swatches, and exempts Track B', () => {
  const prev = getAppState();
  try {
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      inlineEditing: false,
      resolvedLang: 'zh-CN',
      theme: 'light',
      systemDark: false,
      accentColor: 'amber',
      cardPaperStyle: 'note',
      deckCardIndex: 0,
      compatMode: false,
      reviewQueue: [makeCard({ id: '1' }), makeCard({ id: '2' }), makeCard({ id: '3' })],
      currentCardIndex: 0,
    });
    const htmlTrackA = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(htmlTrackA.includes('card-paper-note'), 'Track A reviewer card must render .card-paper-note');
    ok(htmlTrackA.includes('>卡片纸面<'), 'Aa Display Popover must render card paper fieldset legend');
    for (const label of ['>默认<', '>便签<', '>棉绒<', '>点阵<']) {
      ok(htmlTrackA.includes(label), `Aa Display Popover must include ${label}`);
    }
    const paperFieldsetStart = htmlTrackA.indexOf('>卡片纸面<');
    const defaultPos = htmlTrackA.indexOf('>默认<', paperFieldsetStart);
    const notePos = htmlTrackA.indexOf('>便签<', paperFieldsetStart);
    ok(paperFieldsetStart !== -1 && defaultPos > paperFieldsetStart && defaultPos < notePos, 'Aa Display Popover must render Default before Note Paper');
    ok(!htmlTrackA.includes(' title='), 'ReviewerView must not emit native title= attributes');
    ok(
      htmlTrackA.includes('rotate(-2.80deg)') && htmlTrackA.includes('rotate(3.20deg)'),
      'Remaining queue >= 3 must render both angled backing cards'
    );

    // Track B sandbox card must be strictly exempt from stationery paper texture & stack
    setAppState({
      compatMode: true,
      reviewQueue: [
        makeCard({
          id: '10',
          sandboxFrontHtml: '<div>Native Template</div>',
          sandboxBackHtml: '<div>Back Template</div>',
        }),
      ],
      currentCardIndex: 0,
    });
    const htmlTrackB = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(
      !htmlTrackB.includes('reviewer-card-shell w-full rounded-[22px] border z-10 px-5 py-4 sm:px-6 sm:py-4 relative transition-[background-color,border-color,box-shadow] duration-[var(--dur-base)] shadow-sm  card-paper-'),
      'Track B sandbox card shell must not receive .card-paper-* class'
    );
    ok(!htmlTrackB.includes('rotate(-2.80deg)'), 'Track B sandbox card must not render angled backing cards');
  } finally {
    setAppState({
      inReviewMode: prev.inReviewMode,
      isSessionComplete: prev.isSessionComplete,
      inlineEditing: prev.inlineEditing,
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
      accentColor: prev.accentColor,
      cardPaperStyle: prev.cardPaperStyle,
      deckCardIndex: prev.deckCardIndex,
      compatMode: prev.compatMode,
      reviewQueue: prev.reviewQueue,
      currentCardIndex: prev.currentCardIndex,
    });
  }
});

test('SettingsModal Answer tab renders 4 cardstock paper radio cards (and Appearance tab does not) without native title=', () => {
  const prev = getAppState();
  try {
    setAppState({
      settingsOpen: true,
      settingsInitialTab: 'answer',
      resolvedLang: 'zh-CN',
      theme: 'light',
      systemDark: false,
      accentColor: 'indigo',
      cardPaperStyle: 'cotton',
    });
    const html = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(html.includes('卡片纸面材质'), 'SettingsModal Answer tab must render Card Paper Surface title');
    for (const label of ['默认', '拟真便签', '棉绒和纸', '点阵手账']) {
      ok(html.includes(label), `SettingsModal Answer tab must render ${label} option`);
    }
    const settingsDefaultPos = html.indexOf('>默认<');
    const settingsNotePos = html.indexOf('拟真便签');
    ok(settingsDefaultPos !== -1 && settingsNotePos !== -1 && settingsDefaultPos < settingsNotePos, 'SettingsModal must render Default before Note Paper');
    ok(!html.includes(' title='), 'SettingsModal Answer tab must not emit native title= attributes');

    setAppState({ settingsInitialTab: 'appearance' });
    const appearanceHtml = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(!appearanceHtml.includes('卡片纸面材质'), 'SettingsModal Appearance tab must not render Card Paper Surface title');
  } finally {
    setAppState({
      settingsOpen: prev.settingsOpen,
      settingsInitialTab: prev.settingsInitialTab,
      resolvedLang: prev.resolvedLang,
      theme: prev.theme,
      systemDark: prev.systemDark,
      accentColor: prev.accentColor,
      cardPaperStyle: prev.cardPaperStyle,
    });
  }
});
