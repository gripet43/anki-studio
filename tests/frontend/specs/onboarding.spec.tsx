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

test('ONBOARDING_SLIDES defines 4 focused steps (welcome -> atmosphere -> rhythm -> toolbox) and completeOnboardingModal marks both Onboarding and WhatsNew complete', () => {
  eq(
    ONBOARDING_SLIDES.map((s) => s.id),
    ['welcome', 'atmosphere', 'rhythm', 'toolbox']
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

    // Explicit source variants (start_study / skip) must close and mark completed identically
    for (const source of ['start_study', 'skip'] as const) {
      setAppState({
        onboardingModalOpen: true,
        onboardingManualOpen: false,
        onboardingShownThisSession: false,
        onboardingCompletedId: ONBOARDING_PENDING_ID,
        lastSeenWhatsNewId: '',
      });
      appActions.completeOnboardingModal(source);
      equal(getAppState().onboardingModalOpen, false, `source=${source} closes onboarding`);
      equal(getAppState().onboardingCompletedId, CURRENT_ONBOARDING_ID, `source=${source} marks onboarding done`);
      equal(getAppState().lastSeenWhatsNewId, CURRENT_WHATS_NEW_ID, `source=${source} marks whats new seen`);
    }
  } finally {
    setAppState(snapshot);
  }
});

test('OnboardingModal renders 4-step full-screen welcome arrival with trust caption, live paper stack preview, 2x2 Bento finale, and zero title=', async () => {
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
    cardPaperStyle: prev.cardPaperStyle,
    answerButtonMode: prev.answerButtonMode,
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
        !openHtml.includes('onboarding-welcome-trust') &&
        !openHtml.includes('onboarding-safety-inline') &&
        openHtml.includes('data-onboarding-begin="true"') &&
        openHtml.includes('data-onboarding-skip="true"') &&
        !openHtml.includes('<dialog') &&
        !openHtml.includes('whats-new-dialog') &&
        !openHtml.includes('onboarding-welcome-footer'),
      'open OnboardingModal lands on clean full-screen Step 1 Welcome arrival without defensive disclaimer or footer clutter'
    );
    ok(
      openHtml.includes(translate('zh-CN', 'onboardingSkipBtn')) &&
        openHtml.includes(translate('zh-CN', 'onboardingBadge')) &&
        openHtml.includes(translate('zh-CN', 'onboardingWelcomeDesc')) &&
        !translate('zh-CN', 'onboardingWelcomeDesc').includes('FSRS') &&
        openHtml.includes(translate('zh-CN', 'onboardingBeginBtn')) &&
        !openHtml.includes('onboarding-hero-rings') &&
        openHtml.includes('onboarding-welcome-btn--ink'),
      'Step 1 renders brand greeting, non-duplicative emotional tagline, monochrome ink Begin button without concentric rings, and Skip button'
    );
    equal((openHtml.match(/onboarding-dot-btn/g) || []).length, 4, 'renders 4 pagination dots');
    doesNotMatch(openHtml, /\btitle="/, 'OnboardingModal must not render raw HTML title= attributes');

    // Step 2 (atmosphere): Option A split-screen with 2x4 named color grid & 1:1 edge-bleed dashboard (zero fake traffic lights)
    const step2Html = renderToStaticMarkup(React.createElement(OnboardingModal, { initialStepIndex: 1 }));
    ok(step2Html.includes(translate('zh-CN', 'onboardingStep1Desc')), 'Step 2 renders atmosphere subtitle');
    ok(
      step2Html.includes('onboarding-split') &&
        step2Html.includes('onboarding-accent-grid') &&
        step2Html.includes('onboarding-accent-swatch') &&
        step2Html.includes('onboarding-preview-dashboard--real') &&
        step2Html.includes('onboarding-split-footer') &&
        !step2Html.includes('onboarding-preview-lights'),
      'Step 2 renders Option A split-screen inspector with 2x4 named color grid, 1:1 dashboard preview, and no fake traffic lights'
    );
    ok(
      step2Html.includes(`>${translate('zh-CN', 'onboardingPrevBtn')}<`) &&
        step2Html.includes(`>${translate('zh-CN', 'onboardingNextBtn')}<`) &&
        !step2Html.includes('>上一页<') &&
        !step2Html.includes('>下一页<'),
      'Onboarding footer must use step-based labels (上一步/下一步), not book-page labels'
    );

    // Step 3 (rhythm): Option A split-screen with 2x2 paper-stack cards + interactive try-a-card stage
    setAppState({ cardPaperStyle: 'note', answerButtonMode: 'binary', resolvedLang: 'zh-CN' });
    const step3NoteHtml = renderToStaticMarkup(React.createElement(OnboardingModal, { initialStepIndex: 2 }));
    ok(step3NoteHtml.includes('data-step="rhythm"'), 'Step 3 mounts rhythm slide');
    const cleanPos = step3NoteHtml.indexOf('data-paper-style="clean"');
    const notePos = step3NoteHtml.indexOf('data-paper-style="note"');
    const cottonPos = step3NoteHtml.indexOf('data-paper-style="cotton"');
    const gridPos = step3NoteHtml.indexOf('data-paper-style="grid"');
    ok(
      cleanPos !== -1 && cleanPos < notePos && notePos < cottonPos && cottonPos < gridPos,
      'Step 3 paper cards must render in order: clean -> note -> cotton -> grid'
    );
    ok(
      step3NoteHtml.includes('onboarding-paper-grid') &&
        step3NoteHtml.includes('onboarding-answer-grid') &&
        step3NoteHtml.includes('onboarding-preview-reviewer--interactive') &&
        step3NoteHtml.includes(translate('zh-CN', 'onboardingTryCardHint')) &&
        !step3NoteHtml.includes('onboarding-preview-lights'),
      'Step 3 renders 2x2 paper cards, answer cards, interactive try-a-card stage, and no fake traffic lights'
    );
    ok(
      step3NoteHtml.includes('card-paper-note') &&
        step3NoteHtml.includes('onboarding-pv-rev-under') &&
        step3NoteHtml.includes('rotate(-2.80deg)') &&
        step3NoteHtml.includes('rotate(3.20deg)'),
      'Step 3 live preview must render textured paper stack at authentic ReviewerView angles'
    );
    ok(!step3NoteHtml.includes('onboarding-pv-rev-tag'), 'Step 3 must not show artificial question badge above word');
    ok(
      step3NoteHtml.includes('onboarding-pv-rev-dock--binary') &&
        step3NoteHtml.includes('<button type="button" class="onboarding-pv-rate'),
      'Step 3 renders interactive binary rating buttons when selected'
    );
    ok(!step3NoteHtml.includes(translate('zh-CN', 'onboardingMacSwipeHint')), 'Step 3 must not emit stale macOS swipe hint');
    doesNotMatch(step3NoteHtml, /\btitle="/, 'Step 3 must not render raw title= attributes');

    setAppState({ cardPaperStyle: 'clean', answerButtonMode: 'four' });
    const step3CleanHtml = renderToStaticMarkup(React.createElement(OnboardingModal, { initialStepIndex: 2 }));
    ok(!step3CleanHtml.includes('onboarding-pv-rev-under'), 'clean paper style omits backing stack layers');
    ok(step3CleanHtml.includes('onboarding-pv-rev-dock--four'), 'Step 3 renders 4-button dock when selected');

    // Step 4 (toolbox): 2x2 Bento finale with explicit secondary 进入首页 alongside primary CTA
    const prevDecks = prev.decks;
    const prevDash = prev.dashboard;
    setAppState({
      decks: [{ id: '1', name: 'Demo', totalCards: 10, dueReview: 3, dueNew: 2, dueCount: 5, mastery: 40, isChild: false } as any],
      dashboard: { ...prevDash, todayStats: { ...prevDash.todayStats, totalPending: 5 } },
    });
    const step4StudyHtml = renderToStaticMarkup(React.createElement(OnboardingModal, { initialStepIndex: 3 }));
    ok(step4StudyHtml.includes('data-step="toolbox"'), 'Step 4 mounts toolbox slide');
    equal((step4StudyHtml.match(/onboarding-bento-card/g) || []).length, 4, 'Step 4 renders 4 Bento cards');
    ok(step4StudyHtml.includes(translate('zh-CN', 'zenModeBtn')), 'Step 4 Bento includes Zen Mode');
    ok(step4StudyHtml.includes(translate('zh-CN', 'onboardingTool4Title')), 'Step 4 Bento includes native tools card');
    ok(!step4StudyHtml.includes('onboarding-finish-safety-note'), 'Step 4 must not duplicate Step 1 safety footer');
    ok(
      step4StudyHtml.includes('data-onboarding-action="explore"') &&
        step4StudyHtml.includes('onboarding-welcome-btn--secondary') &&
        step4StudyHtml.includes('data-onboarding-action="start-study"') &&
        step4StudyHtml.includes(translate('zh-CN', 'onboardingExploreBtn')),
      'Step 4 study mode renders secondary 进入首页 alongside primary Start Studying CTA'
    );
    doesNotMatch(step4StudyHtml, /\btitle="/, 'Step 4 must not render raw title= attributes');

    setAppState({ decks: [], dashboard: { ...prevDash, todayStats: { ...prevDash.todayStats, totalPending: 0 } } });
    const step4EmptyHtml = renderToStaticMarkup(React.createElement(OnboardingModal, { initialStepIndex: 3 }));
    ok(
      step4EmptyHtml.includes('data-onboarding-action="enter-workspace"') &&
        step4EmptyHtml.includes(translate('zh-CN', 'onboardingExploreBtn')),
      'Step 4 empty mode also provides 进入首页 escape hatch'
    );
    setAppState({ decks: prevDecks, dashboard: prevDash });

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
