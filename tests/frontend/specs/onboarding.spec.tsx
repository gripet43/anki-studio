// ============================================================================
// First-Launch Full-Screen Welcome Onboarding, Live Preview & Settings Replay
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { doesNotMatch, eq, equal, ok, section, test } from '../harness';
import { OnboardingModal } from '../../../frontend/src/components/common/OnboardingModal';
import { SettingsModal } from '../../../frontend/src/components/settings/SettingsModal';
import {
  CURRENT_ONBOARDING_ID,
  detectBootOnboardingPending,
  isOnboardingCompleted,
  normalizeOnboardingId,
  ONBOARDING_LEGACY_ID,
  ONBOARDING_PENDING_ID,
  ONBOARDING_SETTLE_MS,
  ONBOARDING_SLIDES,
  resolveOnboardingFinishMode,
  shouldAutoOpenOnboarding,
} from '../../../frontend/src/utils/onboarding';
import { CURRENT_WHATS_NEW_ID, shouldAutoOpenWhatsNew } from '../../../frontend/src/utils/whatsNew';
import {
  ensureLanguageLoaded,
  SUPPORTED_LANGUAGES,
  translate,
} from '../../../frontend/src/i18n/translations';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

section('onboarding · eligibility, WhatsNew mutual exclusion, dynamic finish & SSR');

test('shouldAutoOpenOnboarding only opens for pending fresh installs and locks out WhatsNew', () => {
  equal(ONBOARDING_SETTLE_MS, 180, 'full-screen welcome opens promptly once initial sync settles');

  const base = {
    completedId: ONBOARDING_PENDING_ID,
    hydrated: true,
    isInitialSyncing: false,
    syncing: false,
    activeTab: 'dashboard',
    inReviewMode: false,
    zenMode: false,
    isBusyOrOverlayOpen: false,
    hasShownThisSession: false,
  };

  equal(shouldAutoOpenOnboarding(base), true, 'fresh install pending state must auto-open');
  equal(
    shouldAutoOpenOnboarding({ ...base, completedId: '' }),
    false,
    'unseeded empty state waits for backend seeding'
  );
  equal(
    shouldAutoOpenOnboarding({ ...base, completedId: ONBOARDING_LEGACY_ID }),
    false,
    'legacy upgraded users stay silent'
  );
  equal(
    shouldAutoOpenOnboarding({ ...base, completedId: CURRENT_ONBOARDING_ID }),
    false,
    'completed users stay silent'
  );
  equal(shouldAutoOpenOnboarding({ ...base, hydrated: false }), false);
  equal(shouldAutoOpenOnboarding({ ...base, isInitialSyncing: true }), false);
  equal(shouldAutoOpenOnboarding({ ...base, syncing: true }), false);
  equal(shouldAutoOpenOnboarding({ ...base, activeTab: 'library' }), false);
  equal(shouldAutoOpenOnboarding({ ...base, inReviewMode: true }), false);
  equal(shouldAutoOpenOnboarding({ ...base, zenMode: true }), false);
  equal(shouldAutoOpenOnboarding({ ...base, isBusyOrOverlayOpen: true }), false);
  equal(shouldAutoOpenOnboarding({ ...base, hasShownThisSession: true }), false);

  equal(isOnboardingCompleted(ONBOARDING_PENDING_ID), false);
  equal(isOnboardingCompleted(''), false);
  equal(isOnboardingCompleted(ONBOARDING_LEGACY_ID), true);
  equal(isOnboardingCompleted(CURRENT_ONBOARDING_ID), true);
  equal(normalizeOnboardingId('  v1  '), 'v1');
  equal(normalizeOnboardingId('x'.repeat(100)).length, 64);

  equal(resolveOnboardingFinishMode(0, 0), 'empty');
  equal(resolveOnboardingFinishMode(120, 18), 'study');
  equal(resolveOnboardingFinishMode(120, 0), 'explore');

  equal(detectBootOnboardingPending(''), false);
  equal(detectBootOnboardingPending('?foo=bar'), false);
  equal(detectBootOnboardingPending('?onboarding=1'), true);
  equal(detectBootOnboardingPending('?foo=bar&onboarding=1&baz=2'), true);
  equal(detectBootOnboardingPending('?onboarding=10'), false);

  // WhatsNew must stay suppressed while onboarding is pending or has shown in the same session
  equal(
    shouldAutoOpenWhatsNew({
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
      onboardingPendingOrShown: true,
    }),
    false,
    'WhatsNew must not stack behind pending/shown onboarding'
  );
});

test('ONBOARDING_SLIDES defines 5 focused steps (welcome -> atmosphere -> rhythm -> zen -> toolbox) and completeOnboardingModal marks both Onboarding and WhatsNew complete', () => {
  eq(
    ONBOARDING_SLIDES.map((s) => s.id),
    ['welcome', 'atmosphere', 'rhythm', 'zen', 'toolbox']
  );

  const prev = getAppState();
  const snapshot = {
    onboardingModalOpen: prev.onboardingModalOpen,
    onboardingManualOpen: prev.onboardingManualOpen,
    onboardingShownThisSession: prev.onboardingShownThisSession,
    onboardingCompletedId: prev.onboardingCompletedId,
    lastSeenWhatsNewId: prev.lastSeenWhatsNewId,
  };

  try {
    setAppState({
      onboardingModalOpen: false,
      onboardingManualOpen: false,
      onboardingShownThisSession: false,
      onboardingCompletedId: ONBOARDING_PENDING_ID,
      lastSeenWhatsNewId: '',
    });

    appActions.openOnboardingModal(false);
    equal(getAppState().onboardingModalOpen, true);
    equal(getAppState().onboardingManualOpen, false);
    equal(getAppState().onboardingShownThisSession, true);
    equal(getAppState().onboardingCompletedId, ONBOARDING_PENDING_ID);

    appActions.completeOnboardingModal();
    equal(getAppState().onboardingModalOpen, false);
    equal(getAppState().onboardingCompletedId, CURRENT_ONBOARDING_ID);
    equal(getAppState().lastSeenWhatsNewId, CURRENT_WHATS_NEW_ID);
  } finally {
    setAppState(snapshot);
  }
});

test('OnboardingModal renders 3-step full-screen welcome arrival with Begin CTA, safety pill, Skip, zero title=, and Settings replay works', async () => {
  for (const lang of SUPPORTED_LANGUAGES) {
    await ensureLanguageLoaded(lang.id);
  }

  const prev = getAppState();
  const snapshot = {
    onboardingModalOpen: prev.onboardingModalOpen,
    settingsOpen: prev.settingsOpen,
    settingsInitialTab: prev.settingsInitialTab,
    resolvedLang: prev.resolvedLang,
    accentColor: prev.accentColor,
  };

  try {
    setAppState({ onboardingModalOpen: false, resolvedLang: 'zh-CN', accentColor: 'indigo' });
    equal(renderToStaticMarkup(React.createElement(OnboardingModal)), '', 'closed OnboardingModal renders empty');

    setAppState({ onboardingModalOpen: true });
    const openHtml = renderToStaticMarkup(React.createElement(OnboardingModal));
    ok(
      openHtml.includes('<section') &&
        openHtml.includes('onboarding-welcome') &&
        openHtml.includes('data-step="welcome"') &&
        openHtml.includes('onboarding-hero-welcome') &&
        openHtml.includes('data-onboarding-begin="true"') &&
        openHtml.includes('data-onboarding-skip="true"') &&
        !openHtml.includes('<dialog') &&
        !openHtml.includes('whats-new-dialog') &&
        !openHtml.includes('onboarding-welcome-footer'),
      'open OnboardingModal lands on dedicated full-screen Step 1 Welcome arrival without bottom footer clutter'
    );
    ok(
      openHtml.includes(translate('zh-CN', 'onboardingSkipBtn')) &&
        openHtml.includes(translate('zh-CN', 'onboardingBadge')) &&
        openHtml.includes(translate('zh-CN', 'onboardingWelcomeDesc')) &&
        openHtml.includes(translate('zh-CN', 'onboardingBeginBtn')) &&
        !openHtml.includes('onboarding-hero-rings') &&
        openHtml.includes('onboarding-welcome-btn--ink'),
      'Step 1 renders brand greeting, welcome description, monochrome ink Begin button without concentric rings, and Skip button'
    );
    equal((openHtml.match(/onboarding-dot-btn/g) || []).length, 5, 'renders 5 pagination dots');
    doesNotMatch(openHtml, /\btitle="/, 'OnboardingModal must not render raw HTML title= attributes');

    setAppState({ resolvedLang: 'ar' });
    const arHtml = renderToStaticMarkup(React.createElement(OnboardingModal));
    ok(arHtml.includes(translate('ar', 'onboardingBadge')), 'Arabic locale renders localized welcome heading');

    setAppState({
      onboardingModalOpen: false,
      settingsOpen: true,
      settingsInitialTab: 'about',
      resolvedLang: 'en',
    });
    const settingsHtml = renderToStaticMarkup(React.createElement(SettingsModal));
    ok(
      settingsHtml.includes('data-onboarding-replay="settings-about"') &&
        settingsHtml.includes(translate('en', 'onboardingReplayBtn')),
      'Settings About tab exposes manual Onboarding replay button'
    );
  } finally {
    setAppState(snapshot);
  }
});
