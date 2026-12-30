// ============================================================================
// Overseas Commercialization Polish Specs:
// - detectTrackACardIssue (compat auto-prompt rules & non-triggering)
// - localizeVacationReason (preset translation & custom passthrough)
// - SettingsModal About tab channel split (Xiaohongshu only for zh-CN/zh-TW)
// - ReviewerView compat prompt banner & per-notetype sandbox activation
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { section, test, ok, equal } from '../harness';
import { detectTrackACardIssue } from '../../../frontend/src/utils/compatHint';
import { localizeVacationReason } from '../../../frontend/src/utils/vacationReason';
import { translate } from '../../../frontend/src/i18n/translations';
import { SettingsModal } from '../../../frontend/src/components/settings/SettingsModal';
import { ReviewerView } from '../../../frontend/src/components/reviewer/ReviewerView';
import { LibraryView } from '../../../frontend/src/components/search/LibraryView';
import { ReviewCardItem } from '../../../frontend/src/bridge/pycmd';
import { getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

function makeCard(overrides: Partial<ReviewCardItem> = {}): ReviewCardItem {
  return {
    id: '901',
    noteId: 'n-901',
    notetypeId: 'nt-compat-test',
    noteTypeName: 'Custom',
    isCloze: false,
    cardType: 'review',
    deckId: '1',
    deckName: 'Default',
    fullDeckName: 'Default',
    front: 'Question',
    reading: '',
    meaning: 'Answer',
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: '<div>Question</div>',
    frontAnswerHtml: '<div>Question</div>',
    backHtml: '<div>Answer</div>',
    sandboxFrontHtml: '<div class="q">Question</div>',
    sandboxBackHtml: '<div class="a">Answer</div>',
    audioFiles: [],
    fields: { Front: 'Question', Back: 'Answer' },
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
    ...overrides,
  };
}

section('Overseas Polish · Compat Auto-Prompt, Vacation Reason & About Split');

test('detectTrackACardIssue identifies script, interactive, broken_media, raw_template, empty_render cleanly', () => {
  equal(detectTrackACardIssue(makeCard(), { isFlipped: false }), null);
  equal(detectTrackACardIssue(makeCard(), { isFlipped: true }), null);

  // Backend-flagged script / interactive
  equal(
    detectTrackACardIssue(
      makeCard({ compatSuggested: true, compatSuggestReason: 'script' }),
      { isFlipped: false }
    ),
    'script'
  );
  equal(
    detectTrackACardIssue(
      makeCard({ compatSuggested: true, compatSuggestReason: 'interactive' }),
      { isFlipped: false }
    ),
    'interactive'
  );

  // Runtime broken media
  equal(
    detectTrackACardIssue(makeCard(), { isFlipped: false, runtimeBrokenMedia: true }),
    'broken_media'
  );

  // Raw unrendered mustache tag (must NOT match cloze {{c1::...}})
  equal(
    detectTrackACardIssue(
      makeCard({ frontHtml: '<div>{{UnknownField}}</div>' }),
      { isFlipped: false }
    ),
    'raw_template'
  );
  equal(
    detectTrackACardIssue(
      makeCard({ frontHtml: '<div>{{c1::Cloze}}</div>' }),
      { isFlipped: false }
    ),
    null
  );

  // Empty back on flip when sandbox has content
  equal(
    detectTrackACardIssue(
      makeCard({ backHtml: '<div></div>', meaning: '' }),
      { isFlipped: true }
    ),
    'empty_render'
  );

  // MCQ cards never prompt compat mode
  equal(
    detectTrackACardIssue(
      makeCard({
        compatSuggested: true,
        compatSuggestReason: 'script',
        mcq: {
          mode: 'single',
          questionHtml: 'Q?',
          options: [{ index: 0, html: 'A', plain: 'A', anchorLast: false }],
          correctIndices: [0],
          explanationHtml: '',
        },
      }),
      { isFlipped: false }
    ),
    null
  );
});

test('localizeVacationReason translates presets across locales and preserves custom reasons', () => {
  const tEn = (k: any) => translate('en', k);
  const tZh = (k: any) => translate('zh-CN', k);

  ok(!/[\u4e00-\u9fff]/.test(localizeVacationReason('身心休整', tEn)), 'EN must not leak raw 身心休整');
  equal(localizeVacationReason('身心休整', tEn), tEn('vacationReasonRest'));
  equal(localizeVacationReason('差旅出行', tEn), tEn('vacationReasonTrip'));
  equal(localizeVacationReason('', tEn), tEn('vacationReasonRest'));
  equal(localizeVacationReason('Custom Trip', tEn), 'Custom Trip');
  equal(localizeVacationReason('身心休整', tZh), tZh('vacationReasonRest'));
});

test('SettingsModal About tab shows Xiaohongshu only for zh-CN/zh-TW and GitHub Issues for overseas', () => {
  const prev = getAppState();
  try {
    setAppState({ settingsOpen: true, settingsInitialTab: 'about', resolvedLang: 'en' });
    const enHtml = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(!enHtml.includes('xiaohongshu.com'), 'EN About tab must not show Xiaohongshu');
    ok(enHtml.includes('github.com/gripet43/anki-studio/issues'), 'EN About tab must show GitHub Issues');

    setAppState({ settingsOpen: true, settingsInitialTab: 'about', resolvedLang: 'de' });
    const deHtml = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(!deHtml.includes('xiaohongshu.com'), 'DE About tab must not show Xiaohongshu');

    setAppState({ settingsOpen: true, settingsInitialTab: 'about', resolvedLang: 'zh-CN' });
    const zhHtml = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(zhHtml.includes('xiaohongshu.com'), 'zh-CN About tab keeps Xiaohongshu');
  } finally {
    setAppState(prev);
  }
});

test('SettingsModal Native tab renders refined 常用原生工具 grid without title=', () => {
  const prev = getAppState();
  try {
    setAppState({ settingsOpen: true, settingsInitialTab: 'native', resolvedLang: 'zh-CN' });
    const html = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(html.includes('常用原生工具'), 'Expected updated title 常用原生工具');
    ok(!html.includes('单点原生工具'), 'Old title 单点原生工具 must be replaced');
    for (const key of ['openNativePrefsBtn', 'openNativeAddonsBtn', 'openNativeNotetypesBtn', 'openNativeBrowserBtn'] as const) {
      ok(html.includes(translate('zh-CN', key)), `Expected native tool button ${key}`);
    }
    ok(!html.includes(' title='), 'SettingsModal native tab must not emit title=');
  } finally {
    setAppState(prev);
  }
});

test('LibraryView drops redundant 排序 prefix and groups Gallery/Table switcher after Sort', () => {
  const prev = getAppState();
  try {
    setAppState({
      resolvedLang: 'zh-CN',
      librarySortBy: 'newest',
      libraryViewMode: 'gallery',
      decks: [],
      libraryCards: [],
      libraryTotalCount: 0,
    });
    const html = renderToStaticMarkup(React.createElement(LibraryView));
    ok(!html.includes('>排序<'), 'Sort trigger must not render redundant 排序 label span');
    const sortText = translate('zh-CN', 'sortNewest');
    const sortPos = html.indexOf(sortText);
    const galleryBtnLabel = `aria-label="${translate('zh-CN', 'galleryViewBtn')}"`;
    const switcherPos = html.indexOf(galleryBtnLabel);
    ok(sortPos !== -1 && switcherPos !== -1 && sortPos < switcherPos, 'Gallery/Table switcher must appear after Sort trigger');
    ok(!html.includes(' title='), 'LibraryView must not emit native title= attributes');
  } finally {
    setAppState(prev);
  }
});

test('ReviewerView renders compat auto-prompt on Track A issue and switches to sandbox when notetypeId enabled', () => {
  const prev = getAppState();
  try {
    const flaggedCard = makeCard({
      compatSuggested: true,
      compatSuggestReason: 'script',
    });
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      inlineEditing: false,
      resolvedLang: 'en',
      compatMode: false,
      sandboxNoteTypeIds: [],
      reviewQueue: [flaggedCard],
      currentCardIndex: 0,
      isCardFlipped: false,
    });
    const trackAHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(
      trackAHtml.includes(translate('en', 'compatPromptEnableTemplateBtn')),
      'Expected compat auto-prompt button when Track A card flags script issue'
    );
    ok(!trackAHtml.includes('<iframe'), 'Should stay Track A before user enables sandbox');

    setAppState({ sandboxNoteTypeIds: ['nt-compat-test'] });
    const sandboxedHtml = renderToStaticMarkup(React.createElement(ReviewerView));
    ok(sandboxedHtml.includes('<iframe'), 'Should switch to SandboxCardFrame when notetypeId is enabled');
    ok(
      !sandboxedHtml.includes(translate('en', 'compatPromptEnableTemplateBtn')),
      'Prompt must hide once note type sandbox is active'
    );
  } finally {
    setAppState(prev);
  }
});

test('SettingsModal Native tab renders refined 常用原生工具 grid without title=', () => {
  const prev = getAppState();
  try {
    setAppState({ settingsOpen: true, settingsInitialTab: 'native', resolvedLang: 'zh-CN' });
    const html = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(html.includes('常用原生工具'), 'Expected updated title 常用原生工具');
    ok(!html.includes('单点原生工具'), 'Old title 单点原生工具 must be replaced');
    for (const key of ['openNativePrefsBtn', 'openNativeAddonsBtn', 'openNativeNotetypesBtn', 'openNativeBrowserBtn'] as const) {
      ok(html.includes(translate('zh-CN', key)), `Expected native tool button ${key}`);
    }
    ok(!html.includes(' title='), 'SettingsModal native tab must not emit title=');
  } finally {
    setAppState(prev);
  }
});

test('LibraryView drops redundant 排序 prefix and groups Gallery/Table switcher after Sort', () => {
  const prev = getAppState();
  try {
    setAppState({
      resolvedLang: 'zh-CN',
      librarySortBy: 'newest',
      libraryViewMode: 'gallery',
      decks: [],
      libraryCards: [],
      libraryTotalCount: 0,
    });
    const html = renderToStaticMarkup(React.createElement(LibraryView));
    ok(!html.includes('>排序<'), 'Sort trigger must not render redundant 排序 label span');
    const sortText = translate('zh-CN', 'sortNewest');
    const sortPos = html.indexOf(sortText);
    const galleryBtnLabel = `aria-label="${translate('zh-CN', 'galleryViewBtn')}"`;
    const switcherPos = html.indexOf(galleryBtnLabel);
    ok(sortPos !== -1 && switcherPos !== -1 && sortPos < switcherPos, 'Gallery/Table switcher must appear after Sort trigger');
    ok(!html.includes(' title='), 'LibraryView must not emit native title= attributes');
  } finally {
    setAppState(prev);
  }
});
