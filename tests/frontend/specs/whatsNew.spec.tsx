// ============================================================================
// What's New Illustrated Splash Modal, Eligibility Gates & Settings Replay
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { eq, equal, ok, section, test } from '../harness';
import { WhatsNewModal } from '../../../frontend/src/components/common/WhatsNewModal';
import { SettingsModal } from '../../../frontend/src/components/settings/SettingsModal';
import {
  CURRENT_WHATS_NEW_ID,
  normalizeWhatsNewId,
  shouldAutoOpenWhatsNew,
  WHATS_NEW_DISPLAY_VERSION,
  WHATS_NEW_SLIDES,
} from '../../../frontend/src/utils/whatsNew';
import { runWhatsNewSlideTransition } from '../../../frontend/src/utils/viewTransition';
import {
  ensureLanguageLoaded,
  SUPPORTED_LANGUAGES,
  translate,
} from '../../../frontend/src/i18n/translations';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

section('whats new · trigger eligibility, store transitions, SSR & 16-language coverage');

test('shouldAutoOpenWhatsNew enforces hydration, dashboard calm state, and global seen id', () => {
  const base = {
    lastSeenId: '',
    currentId: CURRENT_WHATS_NEW_ID,
    hydrated: true,
    isInitialSyncing: false,
    syncing: false,
    activeTab: 'dashboard',
    inReviewMode: false,
    zenMode: false,
    isBusyOrOverlayOpen: false,
    hasShownThisSession: false,
  };

  equal(shouldAutoOpenWhatsNew(base), true, 'fresh install after Dashboard settle must auto-open');
  equal(
    shouldAutoOpenWhatsNew({ ...base, lastSeenId: '1.7-highlights' }),
    true,
    'upgrading user from older highlights ID must auto-open'
  );
  equal(
    shouldAutoOpenWhatsNew({ ...base, lastSeenId: `  ${CURRENT_WHATS_NEW_ID}  ` }),
    false,
    'matching trimmed current ID must stay silent'
  );
  equal(shouldAutoOpenWhatsNew({ ...base, hydrated: false }), false, 'must wait for backend hydration');
  equal(shouldAutoOpenWhatsNew({ ...base, isInitialSyncing: true }), false, 'must wait for initial sync');
  equal(shouldAutoOpenWhatsNew({ ...base, syncing: true }), false, 'must not interrupt active sync');
  equal(shouldAutoOpenWhatsNew({ ...base, activeTab: 'decks' }), false, 'must only auto-open on Dashboard');
  equal(shouldAutoOpenWhatsNew({ ...base, inReviewMode: true }), false, 'must not interrupt review');
  equal(shouldAutoOpenWhatsNew({ ...base, zenMode: true }), false, 'must not interrupt Zen Mode');
  equal(shouldAutoOpenWhatsNew({ ...base, isBusyOrOverlayOpen: true }), false, 'must not stack over another modal');
  equal(shouldAutoOpenWhatsNew({ ...base, hasShownThisSession: true }), false, 'must not reopen twice in one session');

  equal(normalizeWhatsNewId('  1.8-highlights  '), '1.8-highlights');
  equal(normalizeWhatsNewId(null), '');
  equal(normalizeWhatsNewId('x'.repeat(100)).length, 64);
});

test('WHATS_NEW_SLIDES defines the 4 pure showcase slides and store open/close marks seen without navigation jumps', () => {
  eq(
    WHATS_NEW_SLIDES.map((s) => s.id),
    ['card_paper_texture', 'native_dialogs_compat', 'easy_days_scheduling', 'multi_goal_peak']
  );
  equal(WHATS_NEW_SLIDES[3].chipKeys, undefined);

  const prev = getAppState();
  const snapshot = {
    activeTab: prev.activeTab,
    whatsNewModalOpen: prev.whatsNewModalOpen,
    whatsNewManualOpen: prev.whatsNewManualOpen,
    whatsNewShownThisSession: prev.whatsNewShownThisSession,
    lastSeenWhatsNewId: prev.lastSeenWhatsNewId,
    studyGoalsModalOpen: prev.studyGoalsModalOpen,
    zenMode: prev.zenMode,
  };

  try {
    setAppState({
      activeTab: 'dashboard',
      whatsNewModalOpen: false,
      whatsNewManualOpen: false,
      whatsNewShownThisSession: false,
      lastSeenWhatsNewId: '',
      studyGoalsModalOpen: false,
      zenMode: false,
    });

    appActions.openWhatsNewModal(false);
    equal(getAppState().whatsNewModalOpen, true);
    equal(getAppState().whatsNewManualOpen, false);
    equal(getAppState().whatsNewShownThisSession, true);
    equal(getAppState().lastSeenWhatsNewId, CURRENT_WHATS_NEW_ID);

    appActions.closeWhatsNewModal();
    equal(getAppState().whatsNewModalOpen, false);
    equal(getAppState().activeTab, 'dashboard');
    equal(getAppState().studyGoalsModalOpen, false);
    equal(getAppState().zenMode, false);

    appActions.openWhatsNewModal(true);
    equal(getAppState().whatsNewModalOpen, true);
    equal(getAppState().whatsNewManualOpen, true);
  } finally {
    setAppState(snapshot);
  }
});

test('WhatsNewModal renders native <dialog> without in-slide action buttons + Settings About exposes manual replay button', async () => {
  for (const lang of SUPPORTED_LANGUAGES) {
    await ensureLanguageLoaded(lang.id);
  }

  const prev = getAppState();
  const snapshot = {
    whatsNewModalOpen: prev.whatsNewModalOpen,
    settingsOpen: prev.settingsOpen,
    settingsInitialTab: prev.settingsInitialTab,
    resolvedLang: prev.resolvedLang,
    accentColor: prev.accentColor,
  };

  try {
    setAppState({ whatsNewModalOpen: false, resolvedLang: 'zh-CN', accentColor: 'indigo' });
    equal(renderToStaticMarkup(React.createElement(WhatsNewModal)), '', 'closed WhatsNewModal must render nothing');

    setAppState({ whatsNewModalOpen: true });
    const openHtml = renderToStaticMarkup(React.createElement(WhatsNewModal));
    ok(
      openHtml.includes('<dialog') &&
        openHtml.includes('class="whats-new-dialog"') &&
        openHtml.includes('closedby="none"') &&
        !openHtml.includes('whats-new-icon-btn') &&
        !openHtml.includes('role="dialog"') &&
        !openHtml.includes('aria-modal'),
      'open WhatsNewModal uses native <dialog closedby="none"> without top-right close button or redundant ARIA dialog attributes'
    );
    ok(
      openHtml.includes('whats-new-viewport') &&
        openHtml.includes('data-slide-dir="none"') &&
        openHtml.includes('whats-new-paper-style-glyph') &&
        openHtml.includes(translate('zh-CN', 'whatsNewBadge', { version: WHATS_NEW_DISPLAY_VERSION })) &&
        openHtml.includes(translate('zh-CN', 'whatsNewSlide1Title')) &&
        openHtml.includes('whats-new-where') &&
        openHtml.includes(translate('zh-CN', 'whatsNewSlide1Where')) &&
        !openHtml.includes('whats-new-cta-btn') &&
        openHtml.includes(translate('zh-CN', 'whatsNewNextBtn')),
      'first slide renders viewport wrapper, neutral initial direction, countdown mascot illustration, version badge, copy, entry hint, Next button, and zero CTA action buttons'
    );
    equal((openHtml.match(/whats-new-dot-btn/g) || []).length, 4, 'renders 4 pagination dots');

    setAppState({ resolvedLang: 'ar' });
    const arHtml = renderToStaticMarkup(React.createElement(WhatsNewModal));
    ok(arHtml.includes(translate('ar', 'whatsNewSlide1Title')), 'Arabic locale renders localized slide title');

    setAppState({
      whatsNewModalOpen: false,
      settingsOpen: true,
      settingsInitialTab: 'about',
      resolvedLang: 'en',
    });
    const settingsAboutHtml = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(
      settingsAboutHtml.includes('data-whats-new-replay="settings-about"') &&
        settingsAboutHtml.includes(translate('en', 'whatsNewReplayBtn')),
      'Settings About tab must expose What’s New manual replay button'
    );
  } finally {
    setAppState(snapshot);
  }
});

test('runWhatsNewSlideTransition degrades safely in SSR and skips when unavailable', () => {
  let applied = 0;
  let usedVt: boolean | null = null;
  const ran = runWhatsNewSlideTransition(null, 'forward', (vt) => {
    applied += 1;
    usedVt = vt;
  });
  equal(ran, false, 'SSR environment must fall back without View Transitions');
  equal(applied, 1, 'update callback must still run synchronously');
  equal(usedVt, false, 'fallback must report usedViewTransition=false');
});
