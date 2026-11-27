// ============================================================================
// Celebratory Support Modal, Scientific Cadence & About AnkiWeb Guide Tests
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { eq, equal, ok, section, test } from '../harness';
import { SupportPromptModal } from '../../../frontend/src/components/common/SupportPromptModal';
import { DashboardView } from '../../../frontend/src/components/dashboard/DashboardView';
import type { ReviewCardItem, SupportPromptState } from '../../../frontend/src/bridge/pycmd';
import { translate } from '../../../frontend/src/i18n/translations';
import { defaultShowIllustrationsForAccent } from '../../../frontend/src/utils/themeTokens';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';
import {
  ANKIWEB_ADDON_URL,
  applySupportPromptOutcome,
  DEFAULT_SUPPORT_PROMPT_STATE,
  GITHUB_ISSUES_URL,
  isSupportPromptTerminal,
  normalizeSupportPromptState,
  recordSupportPromptActivity,
  resolveFeedbackChannel,
  resolveSupportPromptEyebrow,
  scheduleExternalRateConfirmTransition,
  shouldTriggerSupportPromptModal,
  shouldTriggerWorkspaceSupportPrompt,
  SUPPORT_PROMPT_ACTIVE_BADGE_MIN_DAYS,
  SUPPORT_PROMPT_CONFIRM_FALLBACK_MS,
  SUPPORT_PROMPT_CONFIRM_MIN_FOCUS_RETURN_MS,
  SUPPORT_PROMPT_COOLDOWN_FEEDBACK_SEC,
  SUPPORT_PROMPT_COOLDOWN_FINAL_SEC,
  SUPPORT_PROMPT_COOLDOWN_SECOND_SEC,
  SUPPORT_PROMPT_COOLDOWN_VERSION_BUMP_SEC,
  SUPPORT_PROMPT_MIN_ACTIVE_DAYS,
  SUPPORT_PROMPT_MIN_CORE_ACTIONS,
  SUPPORT_PROMPT_MIN_SESSION_ACCURACY,
  SUPPORT_PROMPT_MIN_STREAK_DAYS,
  SUPPORT_PROMPT_STREAK_BADGE_MIN_DAYS,
  XIAOHONGSHU_PROFILE_URL,
} from '../../../frontend/src/utils/supportPrompt';

section('support prompt · scientific reminder cadence, transitions & SSR');

const NOW = 1_795_400_000;

test('normalizeSupportPromptState handles structured dicts, invalid values, and legacy strings', () => {
  eq(normalizeSupportPromptState(undefined), DEFAULT_SUPPORT_PROMPT_STATE);
  eq(normalizeSupportPromptState('liked'), {
    status: 'liked',
    promptCount: 1,
    lastPromptedAt: 0,
    lastVersion: '',
  });
  eq(normalizeSupportPromptState('dismissed'), {
    status: 'snoozed',
    promptCount: 1,
    lastPromptedAt: 0,
    lastVersion: '',
  });
  eq(
    normalizeSupportPromptState({
      status: 'INVALID',
      prompt_count: 10,
      last_prompted_at: -10,
      last_version: ' 1.7.3 ',
    }),
    { status: 'idle', promptCount: 3, lastPromptedAt: 0, lastVersion: '1.7.3' }
  );
});

test('shouldTriggerSupportPromptModal enforces streak, Peak-End quality, cooldowns, and hard cap', () => {
  equal(SUPPORT_PROMPT_MIN_STREAK_DAYS, 3);
  equal(SUPPORT_PROMPT_MIN_SESSION_ACCURACY, 60);

  const base = {
    state: { ...DEFAULT_SUPPORT_PROMPT_STATE },
    streakDays: 3,
    sessionStudiedCount: 12,
    sessionAccuracyPct: 85,
    isPreviewSession: false,
    isNewDayReady: false,
    zenMode: false,
    studioVersion: '1.7.3',
    nowSec: NOW,
  };

  equal(shouldTriggerSupportPromptModal(base), true, 'Day 3 smooth session must trigger prompt #1');
  equal(
    shouldTriggerSupportPromptModal({ ...base, streakDays: 2 }),
    false,
    'streak < 3 must not trigger prompt'
  );
  equal(
    shouldTriggerSupportPromptModal({ ...base, sessionAccuracyPct: 59 }),
    false,
    'frustrated session (< 60% accuracy) must suppress prompt under Peak-End rule'
  );
  equal(
    shouldTriggerSupportPromptModal({ ...base, zenMode: true }),
    false,
    'Zen Mode must never show support modal'
  );
  equal(
    shouldTriggerSupportPromptModal({ ...base, isPreviewSession: true }),
    false,
    'preview session must suppress modal'
  );
  equal(
    shouldTriggerSupportPromptModal({ ...base, isNewDayReady: true }),
    false,
    'new-day rollover screen must suppress modal'
  );
  equal(
    shouldTriggerSupportPromptModal({ ...base, sessionStudiedCount: 0 }),
    false,
    'zero studied cards must suppress modal'
  );

  for (const terminal of ['liked', 'opted_out', 'exhausted'] as const) {
    equal(
      shouldTriggerSupportPromptModal({
        ...base,
        streakDays: 30,
        state: { status: terminal, promptCount: 1, lastPromptedAt: 1, lastVersion: '1.7.0' },
      }),
      false,
      `terminal status ${terminal} must stay permanently silent`
    );
  }

  // Attempt #2 cooldown: 14 days for snoozed / opened_unconfirmed
  for (const pendingStatus of ['snoozed', 'opened_unconfirmed'] as const) {
    const attempt1: SupportPromptState = {
      status: pendingStatus,
      promptCount: 1,
      lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_SECOND_SEC + 60,
      lastVersion: '1.7.3',
    };
    equal(
      shouldTriggerSupportPromptModal({ ...base, state: attempt1 }),
      false,
      `${pendingStatus} count=1 must wait full 14 days`
    );
    equal(
      shouldTriggerSupportPromptModal({
        ...base,
        state: { ...attempt1, lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_SECOND_SEC },
      }),
      true,
      `${pendingStatus} count=1 triggers at 14 days`
    );
  }

  // Attempt #3 cooldown: 30 days same version OR 14 days after version upgrade
  const attempt2SameVer: SupportPromptState = {
    status: 'snoozed',
    promptCount: 2,
    lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_VERSION_BUMP_SEC,
    lastVersion: '1.7.3',
  };
  equal(
    shouldTriggerSupportPromptModal({ ...base, state: attempt2SameVer, studioVersion: '1.7.3' }),
    false,
    'count=2 on same version must wait full 30 days'
  );
  equal(
    shouldTriggerSupportPromptModal({ ...base, state: attempt2SameVer, studioVersion: '1.7.4' }),
    true,
    'count=2 triggers after 14 days when studioVersion bumped'
  );
  equal(
    shouldTriggerSupportPromptModal({
      ...base,
      state: { ...attempt2SameVer, lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_FINAL_SEC },
      studioVersion: '1.7.3',
    }),
    true,
    'count=2 triggers at 30 days even without version bump'
  );

  // Hard cap: promptCount >= 3 never triggers again
  equal(
    shouldTriggerSupportPromptModal({
      ...base,
      state: { status: 'snoozed', promptCount: 3, lastPromptedAt: 0, lastVersion: '1.0.0' },
    }),
    false,
    'promptCount >= 3 must hit hard cap'
  );

  // Feedback recovery gate: 21+ days AND version bump required
  const fbState: SupportPromptState = {
    status: 'feedback',
    promptCount: 1,
    lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_FEEDBACK_SEC,
    lastVersion: '1.7.3',
  };
  equal(
    shouldTriggerSupportPromptModal({ ...base, state: fbState, studioVersion: '1.7.3' }),
    false,
    'feedback state must not re-prompt until user upgrades version'
  );
  equal(
    shouldTriggerSupportPromptModal({
      ...base,
      state: { ...fbState, lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_FEEDBACK_SEC + 10 },
      studioVersion: '1.8.0',
    }),
    false,
    'feedback state with version bump must still wait 21 days'
  );
  equal(
    shouldTriggerSupportPromptModal({ ...base, state: fbState, studioVersion: '1.8.0' }),
    true,
    'feedback state triggers gentle check-in after 21 days + version bump'
  );
});

test('applySupportPromptOutcome transitions counts and promotes 3rd defer to exhausted', () => {
  const s1 = applySupportPromptOutcome(DEFAULT_SUPPORT_PROMPT_STATE, 'opened_unconfirmed', '1.7.3', NOW);
  eq(s1, { status: 'opened_unconfirmed', promptCount: 1, lastPromptedAt: NOW, lastVersion: '1.7.3' });

  const s2 = applySupportPromptOutcome(s1, 'snoozed', '1.7.3', NOW + 100);
  eq(s2, { status: 'snoozed', promptCount: 2, lastPromptedAt: NOW + 100, lastVersion: '1.7.3' });

  const s3 = applySupportPromptOutcome(s2, 'opened_unconfirmed', '1.7.4', NOW + 200);
  eq(s3, { status: 'exhausted', promptCount: 3, lastPromptedAt: NOW + 200, lastVersion: '1.7.4' });

  const liked = applySupportPromptOutcome(s2, 'liked', '1.7.3', NOW + 300);
  eq(liked, { status: 'liked', promptCount: 2, lastPromptedAt: NOW + 300, lastVersion: '1.7.3' });

  const optedOut = applySupportPromptOutcome(s1, 'opted_out', '1.7.3', NOW + 400);
  eq(optedOut, { status: 'opted_out', promptCount: 1, lastPromptedAt: NOW + 400, lastVersion: '1.7.3' });

  const fb = applySupportPromptOutcome(DEFAULT_SUPPORT_PROMPT_STATE, 'feedback', '1.7.3', NOW + 500);
  eq(fb, { status: 'feedback', promptCount: 1, lastPromptedAt: NOW + 500, lastVersion: '1.7.3' });
});

test('resolveFeedbackChannel routes zh-CN/zh-TW to Xiaohongshu and all other locales to GitHub', () => {
  eq(resolveFeedbackChannel('zh-CN'), { channel: 'xiaohongshu', url: XIAOHONGSHU_PROFILE_URL });
  eq(resolveFeedbackChannel('zh-TW'), { channel: 'xiaohongshu', url: XIAOHONGSHU_PROFILE_URL });
  for (const lang of ['en', 'ja', 'ko', 'de', 'fr', 'es', 'ar', 'ru'] as const) {
    eq(
      resolveFeedbackChannel(lang),
      { channel: 'github', url: GITHUB_ISSUES_URL },
      `${lang} should route feedback to GitHub Issues`
    );
  }
  ok(!ANKIWEB_ADDON_URL.includes('?cb='), 'ANKIWEB_ADDON_URL should be canonical without cb query');
});

test('SupportPromptModal renders cleanly via SSR and Dashboard omits dev test trigger', () => {
  const prev = getAppState();
  const snapshot = {
    supportPromptModalOpen: prev.supportPromptModalOpen,
    supportPromptModalTestMode: prev.supportPromptModalTestMode,
    supportPromptModalSource: prev.supportPromptModalSource,
    supportPrompt: prev.supportPrompt,
    customNickname: prev.customNickname,
    resolvedLang: prev.resolvedLang,
    dashboard: prev.dashboard,
    decks: prev.decks,
    isInitialSyncing: prev.isInitialSyncing,
    syncing: prev.syncing,
  };

  try {
    setAppState({
      resolvedLang: 'zh-CN',
      isInitialSyncing: false,
      syncing: false,
      supportPromptModalOpen: false,
      supportPromptModalSource: 'review',
      customNickname: '耀',
      supportPrompt: { status: 'idle', promptCount: 0, lastPromptedAt: 0, lastVersion: '1.7.3' },
      dashboard: {
        ...prev.dashboard,
        userName: '测试账号',
        streak: { ...prev.dashboard.streak, current: 10 },
      },
    });

    const dashHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(
      !dashHtml.includes('data-support-prompt-test="dashboard"'),
      'production DashboardView must NOT expose temporary support-prompt test button'
    );

    const closedModalHtml = renderToStaticMarkup(React.createElement(SupportPromptModal));
    equal(closedModalHtml, '', 'closed SupportPromptModal must render nothing');

    setAppState({
      supportPromptModalOpen: true,
      supportPromptModalTestMode: false,
      supportPromptModalSource: 'review',
    });
    const askHtml = renderToStaticMarkup(React.createElement(SupportPromptModal));
    ok(
      askHtml.includes('<dialog') &&
        askHtml.includes('class="support-dialog"') &&
        askHtml.includes('closedby="closerequest"') &&
        !askHtml.includes('role="dialog"') &&
        !askHtml.includes('aria-modal'),
      'open modal renders native <dialog class="support-dialog" closedby="closerequest"> without backdrop light-dismiss or redundant ARIA'
    );
    ok(askHtml.includes('./creator-avatar.jpg'), 'ask stage renders creator avatar');
    ok(
      askHtml.includes(translate('zh-CN', 'supportPromptStreakGreeting', { name: '耀', days: 10 })),
      'review trigger with >= 7d streak renders personalized streak greeting'
    );
    ok(
      askHtml.includes('support-heart-svg'),
      'Positive choice card includes hover-illuminated heart icon'
    );
    ok(
      askHtml.includes(translate('zh-CN', 'supportPromptPositiveBtn')) &&
        askHtml.includes(translate('zh-CN', 'supportPromptNegativeBtn')),
      'default ask stage renders two-step Positive/Negative choice cards'
    );
    ok(
      !askHtml.includes(translate('zh-CN', 'supportPromptAlreadyLikedBtn')) &&
        !askHtml.includes(translate('zh-CN', 'supportPromptLaterBtn')),
      'Step 1 default ask stage omits premature "already liked" and redundant "maybe later" links'
    );

    setAppState({
      supportPrompt: {
        status: 'opened_unconfirmed',
        promptCount: 1,
        lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_SECOND_SEC,
        lastVersion: '1.7.3',
      },
    });
    const returnAskHtml = renderToStaticMarkup(React.createElement(SupportPromptModal));
    ok(
      returnAskHtml.includes(translate('zh-CN', 'supportPromptReturnAskTitle')) &&
        returnAskHtml.includes(translate('zh-CN', 'supportPromptConfirmLikedBtn')) &&
        returnAskHtml.includes(translate('zh-CN', 'supportPromptOptOutBtn')),
      'opened_unconfirmed re-prompt renders return-check question and explicit Opt-Out link'
    );
  } finally {
    setAppState(snapshot);
  }
});

test('answerCurrentCard advances Day-2 streak to Day-3 on first review without double-increment and undo restores it', () => {
  const makeCard = (id: string): ReviewCardItem => ({
    id,
    noteId: `n-${id}`,
    noteTypeName: 'Basic',
    isCloze: false,
    cardType: 'review',
    deckId: '1',
    deckName: 'Default',
    fullDeckName: 'Default',
    front: `Q-${id}`,
    reading: '',
    meaning: `A-${id}`,
    etymology: '',
    example: '',
    extraHint: '',
    frontHtml: `Q-${id}`,
    frontAnswerHtml: `Q-${id}`,
    backHtml: `A-${id}`,
    audioFiles: [],
    fields: { Front: `Q-${id}`, Back: `A-${id}` },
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
  const snapshot = {
    inReviewMode: prev.inReviewMode,
    isSessionComplete: prev.isSessionComplete,
    isPreviewSession: prev.isPreviewSession,
    isCardFlipped: prev.isCardFlipped,
    reviewQueue: prev.reviewQueue,
    currentCardIndex: prev.currentCardIndex,
    undoStack: prev.undoStack,
    sessionStudiedCount: prev.sessionStudiedCount,
    sessionCorrectCount: prev.sessionCorrectCount,
    sessionTotalTimeMs: prev.sessionTotalTimeMs,
    pendingDayRollover: prev.pendingDayRollover,
    dayBoundary: prev.dayBoundary,
    toastMessage: prev.toastMessage,
    zenMode: prev.zenMode,
    dashboard: prev.dashboard,
    supportPrompt: prev.supportPrompt,
    supportPromptTaskCompleted: prev.supportPromptTaskCompleted,
  };

  try {
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      isPreviewSession: false,
      isCardFlipped: true,
      zenMode: false,
      reviewQueue: [makeCard('301'), makeCard('302'), makeCard('303')],
      currentCardIndex: 0,
      undoStack: [],
      sessionStudiedCount: 0,
      sessionCorrectCount: 0,
      sessionTotalTimeMs: 0,
      pendingDayRollover: null,
      dayBoundary: null,
      dashboard: {
        ...prev.dashboard,
        todayStats: {
          ...prev.dashboard.todayStats,
          completed: 0,
          dueReview: 3,
          dueNew: 0,
          totalPending: 3,
        },
        streak: { ...prev.dashboard.streak, current: 2, longest: 2 },
      },
    });

    void appActions.answerCurrentCard(3);
    equal(getAppState().dashboard.todayStats.completed, 1);
    equal(
      getAppState().dashboard.streak.current,
      3,
      'first review of the day must optimistically advance Day-2 streak to Day-3'
    );
    equal(getAppState().dashboard.streak.longest, 3, 'longest streak updates alongside current streak');

    void appActions.answerCurrentCard(3);
    equal(getAppState().dashboard.todayStats.completed, 2);
    equal(
      getAppState().dashboard.streak.current,
      3,
      'subsequent reviews on the same day must not double-increment streak'
    );

    void appActions.undoLastReview();
    equal(getAppState().dashboard.todayStats.completed, 1);
    equal(getAppState().dashboard.streak.current, 3, 'undoing second card keeps today streak at 3');

    void appActions.undoLastReview();
    equal(getAppState().dashboard.todayStats.completed, 0);
    equal(getAppState().dashboard.streak.current, 2, 'undoing first card of the day restores Day-2 streak');
    equal(getAppState().dashboard.streak.longest, 2, 'undoing first card restores previous longest streak');
  } finally {
    setAppState(snapshot);
  }
});

test('recordSupportPromptActivity deduplicates same-day actions, ignores terminal states, and preserves counts', () => {
  equal(SUPPORT_PROMPT_MIN_ACTIVE_DAYS, 3);
  equal(SUPPORT_PROMPT_MIN_CORE_ACTIONS, 10);

  let st = { ...DEFAULT_SUPPORT_PROMPT_STATE };
  st = recordSupportPromptActivity(st, { dateKey: '2026-11-24', actionDelta: 1 });
  eq(st, {
    status: 'idle',
    promptCount: 0,
    lastPromptedAt: 0,
    lastVersion: '',
    activeDays: 1,
    lastActiveDate: '2026-11-24',
    coreActionCount: 1,
  });

  // Multiple actions on the same day do not increment activeDays again
  st = recordSupportPromptActivity(st, { dateKey: '2026-11-24', actionDelta: 4 });
  equal(st.activeDays, 1);
  equal(st.coreActionCount, 5);

  // Subsequent distinct dates advance activeDays
  st = recordSupportPromptActivity(st, { dateKey: '2026-11-25', actionDelta: 2 });
  st = recordSupportPromptActivity(st, { dateKey: '2026-11-26', actionDelta: 3 });
  equal(st.activeDays, 3);
  equal(st.lastActiveDate, '2026-11-26');
  equal(st.coreActionCount, 10);

  // Outcome transitions preserve sparse activity counters
  const snoozed = applySupportPromptOutcome(st, 'snoozed', '1.8.0', NOW);
  equal(snoozed.activeDays, 3);
  equal(snoozed.lastActiveDate, '2026-11-26');
  equal(snoozed.coreActionCount, 10);

  // Terminal states (liked / opted_out / exhausted) are immutable no-ops
  for (const terminal of ['liked', 'opted_out', 'exhausted'] as const) {
    const termState: SupportPromptState = {
      status: terminal,
      promptCount: terminal === 'exhausted' ? 3 : 1,
      lastPromptedAt: NOW,
      lastVersion: '1.8.0',
      activeDays: 3,
      lastActiveDate: '2026-11-26',
      coreActionCount: 10,
    };
    equal(isSupportPromptTerminal(termState), true);
    eq(recordSupportPromptActivity(termState, { dateKey: '2026-11-27', actionDelta: 5 }), termState);
  }
});

test('shouldTriggerWorkspaceSupportPrompt covers search/creation/partial-review users with calm gates & cooldowns', () => {
  const qualified: SupportPromptState = {
    status: 'idle',
    promptCount: 0,
    lastPromptedAt: 0,
    lastVersion: '',
    activeDays: 3,
    lastActiveDate: '2026-11-26',
    coreActionCount: 10,
  };

  const base = {
    state: qualified,
    streakDays: 0,
    hasCompletedTaskInSession: true,
    zenMode: false,
    inReviewMode: false,
    isBusyOrOverlayOpen: false,
    studioVersion: '1.8.0',
    nowSec: NOW,
  };

  equal(
    shouldTriggerWorkspaceSupportPrompt(base),
    true,
    'non-reviewer with activeDays>=3 & coreActionCount>=10 must qualify on calm Dashboard'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({
      ...base,
      state: { ...qualified, activeDays: 2 },
      streakDays: 3,
    }),
    true,
    'partial-review user with streakDays>=3 & coreActionCount>=10 must also qualify'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({ ...base, hasCompletedTaskInSession: false }),
    false,
    'must not trigger cold on startup without completing a task in this session'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({ ...base, isBusyOrOverlayOpen: true }),
    false,
    'must suppress when an overlay, modal, sync, or inline editor is active'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({ ...base, inReviewMode: true }),
    false,
    'must suppress while actively inside reviewer'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({ ...base, zenMode: true }),
    false,
    'must suppress in Zen Mode'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({
      ...base,
      state: { ...qualified, coreActionCount: 9 },
    }),
    false,
    'coreActionCount < 10 must wait for deeper usage'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({
      ...base,
      state: { ...qualified, activeDays: 2 },
      streakDays: 2,
    }),
    false,
    'activeDays < 3 and streakDays < 3 must not trigger'
  );

  // Shares identical cooldown & hard-cap state machine
  equal(
    shouldTriggerWorkspaceSupportPrompt({
      ...base,
      state: {
        ...qualified,
        status: 'snoozed',
        promptCount: 1,
        lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_SECOND_SEC + 30,
        lastVersion: '1.8.0',
      },
    }),
    false,
    'workspace trigger obeys 14d cooldown'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({
      ...base,
      state: {
        ...qualified,
        status: 'snoozed',
        promptCount: 1,
        lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_SECOND_SEC,
        lastVersion: '1.8.0',
      },
    }),
    true,
    'workspace trigger resumes after 14d cooldown'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({
      ...base,
      state: {
        ...qualified,
        status: 'feedback',
        promptCount: 1,
        lastPromptedAt: NOW - SUPPORT_PROMPT_COOLDOWN_FEEDBACK_SEC,
        lastVersion: '1.7.9',
      },
      studioVersion: '1.8.0',
    }),
    true,
    'workspace trigger obeys 21d + version bump rule for feedback state'
  );
  equal(
    shouldTriggerWorkspaceSupportPrompt({
      ...base,
      state: { ...qualified, status: 'exhausted', promptCount: 3, lastPromptedAt: 1, lastVersion: '1.0.0' },
    }),
    false,
    'workspace trigger respects 3-attempt hard cap'
  );
});

test('SupportPromptModal adapts eyebrow tier by trigger source, 7-day streak threshold, and activeDays', () => {
  equal(SUPPORT_PROMPT_STREAK_BADGE_MIN_DAYS, 7);
  equal(SUPPORT_PROMPT_ACTIVE_BADGE_MIN_DAYS, 3);

  // Unit assertions for pure resolveSupportPromptEyebrow
  eq(
    resolveSupportPromptEyebrow({ source: 'review', streakDays: 36, activeDays: 10 }),
    { kind: 'streak', days: 36 },
    'review trigger with >= 7d streak shows streak tier'
  );
  eq(
    resolveSupportPromptEyebrow({ source: 'review', streakDays: 6, activeDays: 12 }),
    { kind: 'active', days: 12 },
    'review trigger with short streak (< 7d) falls back to active-days companion copy'
  );
  eq(
    resolveSupportPromptEyebrow({ source: 'review', streakDays: 4, activeDays: 2 }),
    { kind: 'none', days: 0 },
    'review trigger with short streak (< 7d) and tiny activeDays (< 3d) omits pill cleanly'
  );
  eq(
    resolveSupportPromptEyebrow({ source: 'workspace', streakDays: 120, activeDays: 5 }),
    { kind: 'active', days: 5 },
    'workspace trigger prefers active-days companion copy even if synced mobile streak is high'
  );
  eq(
    resolveSupportPromptEyebrow({ source: 'workspace', streakDays: 120, activeDays: 1 }),
    { kind: 'none', days: 0 },
    'workspace trigger with activeDays < 3 omits pill instead of boasting 1 day'
  );
  eq(
    resolveSupportPromptEyebrow({ source: 'manual', streakDays: 2, activeDays: 0, testMode: true }),
    { kind: 'streak', days: 7 },
    'testMode always previews >= 7d streak badge'
  );

  // Alternate-day learner (streak < 3 but activeDays >= 3) now qualifies on review completion too
  equal(
    shouldTriggerSupportPromptModal({
      state: {
        ...DEFAULT_SUPPORT_PROMPT_STATE,
        activeDays: 3,
        lastActiveDate: '2026-11-27',
        coreActionCount: 3,
      },
      streakDays: 1,
      sessionStudiedCount: 12,
      sessionAccuracyPct: 85,
      isPreviewSession: false,
      isNewDayReady: false,
      zenMode: false,
      studioVersion: '1.8.0',
      nowSec: NOW,
    }),
    true,
    'alternate-day learner with activeDays >= 3 qualifies even when streakDays < 3'
  );

  // SSR integration verification across workspace, short-streak, and empty-fallback states
  const prev = getAppState();
  const snapshot = {
    supportPromptModalOpen: prev.supportPromptModalOpen,
    supportPromptModalTestMode: prev.supportPromptModalTestMode,
    supportPromptModalSource: prev.supportPromptModalSource,
    supportPrompt: prev.supportPrompt,
    customNickname: prev.customNickname,
    resolvedLang: prev.resolvedLang,
    dashboard: prev.dashboard,
  };

  try {
    setAppState({
      resolvedLang: 'zh-CN',
      supportPromptModalOpen: true,
      supportPromptModalTestMode: false,
      supportPromptModalSource: 'workspace',
      customNickname: '耀',
      supportPrompt: {
        status: 'idle',
        promptCount: 0,
        lastPromptedAt: 0,
        lastVersion: '1.8.0',
        activeDays: 4,
        lastActiveDate: '2026-11-26',
        coreActionCount: 14,
      },
      dashboard: {
        ...prev.dashboard,
        userName: '测试账号',
        streak: { ...prev.dashboard.streak, current: 80 },
      },
    });

    const workspaceHtml = renderToStaticMarkup(React.createElement(SupportPromptModal));
    ok(
      workspaceHtml.includes(translate('zh-CN', 'supportPromptActiveGreeting', { name: '耀', days: 4 })),
      'workspace trigger renders active-days greeting instead of synced mobile streak'
    );
    ok(!workspaceHtml.includes('80 天'), 'workspace trigger does not claim mobile streak in eyebrow');

    // Review trigger with short streak (4d < 7d) & low activeDays (1d < 3d) omits pill entirely
    setAppState({
      supportPromptModalSource: 'review',
      supportPrompt: {
        status: 'idle',
        promptCount: 0,
        lastPromptedAt: 0,
        lastVersion: '1.8.0',
        activeDays: 1,
        lastActiveDate: '2026-11-27',
        coreActionCount: 1,
      },
      dashboard: {
        ...prev.dashboard,
        streak: { ...prev.dashboard.streak, current: 4 },
      },
    });
    const omitHtml = renderToStaticMarkup(React.createElement(SupportPromptModal));
    ok(!omitHtml.includes('support-streak-eyebrow'), 'omits eyebrow pill when neither streak>=7 nor activeDays>=3');
  } finally {
    setAppState(snapshot);
  }
});

test('store search, quick-add, and exitReview actions track workspace completion safely', () => {
  const prev = getAppState();
  const snapshot = {
    supportPrompt: prev.supportPrompt,
    supportPromptTaskCompleted: prev.supportPromptTaskCompleted,
    librarySearchQuery: prev.librarySearchQuery,
    filterStatus: prev.filterStatus,
    filterDifficulty: prev.filterDifficulty,
    filterFlag: prev.filterFlag,
    filterTag: prev.filterTag,
    filterDeckId: prev.filterDeckId,
    librarySortBy: prev.librarySortBy,
    libraryCards: prev.libraryCards,
    libraryTotalCount: prev.libraryTotalCount,
    libraryFilteredCount: prev.libraryFilteredCount,
    cmdKResults: prev.cmdKResults,
    inReviewMode: prev.inReviewMode,
    isSessionComplete: prev.isSessionComplete,
    isPreviewSession: prev.isPreviewSession,
    sessionStudiedCount: prev.sessionStudiedCount,
    sessionCorrectCount: prev.sessionCorrectCount,
    decks: prev.decks,
    toastMessage: prev.toastMessage,
  };

  try {
    setAppState({
      supportPrompt: { ...DEFAULT_SUPPORT_PROMPT_STATE },
      supportPromptTaskCompleted: false,
      librarySearchQuery: '',
      filterStatus: 'all',
      filterDifficulty: 'all',
      filterFlag: 'all',
      filterTag: 'all',
      filterDeckId: 'all',
      decks: [
        {
          id: '1',
          name: 'Default',
          fullName: 'Default',
          dueNew: 5,
          dueReview: 5,
          totalCards: 10,
          mastered: 0,
        },
      ],
    });

    // 1. Meaningful library search marks task completion and increments coreActionCount
    appActions.searchLibraryDebounced({ query: 'cloze' });
    equal(getAppState().supportPromptTaskCompleted, true);
    equal(getAppState().supportPrompt.coreActionCount, 1);

    // 2. Quick add card records completion + activity (runs synchronously in offline mode)
    setAppState({ supportPromptTaskCompleted: false });
    void appActions.quickAddCard({
      deckId: '1',
      deckName: 'Default',
      front: 'Q-new',
      back: 'A-new',
      tags: [],
    });
    equal(getAppState().supportPromptTaskCompleted, true);
    equal(getAppState().supportPrompt.coreActionCount, 2);

    // 3. Partial exitReview with < 60% accuracy suppresses workspace completion flag (Peak-End rule)
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      isPreviewSession: false,
      sessionStudiedCount: 5,
      sessionCorrectCount: 2,
      supportPromptTaskCompleted: false,
    });
    appActions.exitReview();
    equal(getAppState().supportPromptTaskCompleted, false);
    equal(getAppState().supportPrompt.coreActionCount, 3);

    // 4. Smooth partial exitReview (>= 60% accuracy, >= 3 studied cards) marks task completed
    setAppState({
      inReviewMode: true,
      isSessionComplete: false,
      isPreviewSession: false,
      sessionStudiedCount: 5,
      sessionCorrectCount: 4,
      supportPromptTaskCompleted: false,
    });
    appActions.exitReview();
    equal(getAppState().supportPromptTaskCompleted, true);
    equal(getAppState().supportPrompt.coreActionCount, 4);

    // 5. Exiting from Session Complete clears task flag to avoid double prompting on Dashboard
    setAppState({
      inReviewMode: true,
      isSessionComplete: true,
      sessionStudiedCount: 5,
      sessionCorrectCount: 5,
      supportPromptTaskCompleted: true,
    });
    appActions.exitReview();
    equal(getAppState().supportPromptTaskCompleted, false);
  } finally {
    setAppState(snapshot);
  }
});

test('support prompt like stage copy separates Rate This micro-guide from primary CTA and indigo defaults illustrations on', () => {
  equal(defaultShowIllustrationsForAccent('indigo'), true, 'indigo defaults mascot illustrations on');
  const guideZh = translate('zh-CN', 'supportPromptLikeGuide');
  const guideEn = translate('en', 'supportPromptLikeGuide');
  const btnZh = translate('zh-CN', 'supportPromptLikeBtn');
  const btnEn = translate('en', 'supportPromptLikeBtn');
  const openingZh = translate('zh-CN', 'supportPromptOpeningBtn');
  const openingEn = translate('en', 'supportPromptOpeningBtn');
  ok(guideZh.includes('{btn}') && guideEn.includes('{btn}'), 'micro-guide keeps {btn} Rate This placeholder');
  ok(!btnZh.includes('{btn}') && !btnEn.includes('{btn}'), 'primary CTA button is a crisp direct verb without {btn}');
  ok(openingZh.length > 0 && openingEn.length > 0, 'opening transitional button label is defined');
});

test('scheduleExternalRateConfirmTransition uses 5s hybrid policy (ignore <2s focus bounce, advance on >=2s return, fallback at 5s, cancel cleanly)', () => {
  equal(SUPPORT_PROMPT_CONFIRM_MIN_FOCUS_RETURN_MS, 2000);
  equal(SUPPORT_PROMPT_CONFIRM_FALLBACK_MS, 5000);

  const createEnv = () => {
    let clock = 10_000;
    let nextTimerId = 1;
    const timers = new Map<number, { fn: () => void; ms: number }>();
    const winListeners = new Map<string, Set<() => void>>();
    const docListeners = new Map<string, Set<() => void>>();
    let visibilityState: DocumentVisibilityState = 'visible';

    const win = {
      addEventListener(ev: string, cb: EventListenerOrEventListenerObject) {
        const set = winListeners.get(ev) ?? new Set();
        set.add(cb as () => void);
        winListeners.set(ev, set);
      },
      removeEventListener(ev: string, cb: EventListenerOrEventListenerObject) {
        winListeners.get(ev)?.delete(cb as () => void);
      },
    };
    const doc = {
      get visibilityState() {
        return visibilityState;
      },
      hasFocus: () => true,
      addEventListener(ev: string, cb: EventListenerOrEventListenerObject) {
        const set = docListeners.get(ev) ?? new Set();
        set.add(cb as () => void);
        docListeners.set(ev, set);
      },
      removeEventListener(ev: string, cb: EventListenerOrEventListenerObject) {
        docListeners.get(ev)?.delete(cb as () => void);
      },
    };
    const emitWin = (ev: string) => {
      for (const cb of [...(winListeners.get(ev) ?? [])]) cb();
    };
    const emitVisibility = (state: DocumentVisibilityState) => {
      visibilityState = state;
      for (const cb of [...(docListeners.get('visibilitychange') ?? [])]) cb();
    };

    return {
      advanceClock: (ms: number) => {
        clock += ms;
      },
      emitWin,
      emitVisibility,
      timers,
      winListeners,
      docListeners,
      deps: {
        now: () => clock,
        setTimer: (fn: () => void, ms: number) => {
          const id = nextTimerId++;
          timers.set(id, { fn, ms });
          return id as unknown as ReturnType<typeof setTimeout>;
        },
        clearTimer: (id: ReturnType<typeof setTimeout>) => {
          timers.delete(id as unknown as number);
        },
        win: win as unknown as Pick<Window, 'addEventListener' | 'removeEventListener'>,
        doc: doc as unknown as Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'> & {
          hasFocus?: () => boolean;
        },
      },
    };
  };

  // 1. Focus bounce before 2s is ignored; focus return at >= 2s advances immediately & cleans up timer
  {
    const env = createEnv();
    let count = 0;
    scheduleExternalRateConfirmTransition(() => {
      count += 1;
    }, env.deps);

    equal(count, 0, 'must NOT advance synchronously on click');
    equal(env.timers.size, 1, 'schedules exactly one 5s fallback timer');
    const [scheduled] = [...env.timers.values()];
    equal(scheduled.ms, 5000);

    env.advanceClock(300);
    env.emitWin('blur');
    env.advanceClock(700); // elapsed = 1000ms < 2000ms
    env.emitWin('focus');
    equal(count, 0, 'focus bounce before 2s must not jump prematurely');

    env.advanceClock(1200); // elapsed = 2200ms >= 2000ms
    env.emitWin('focus');
    equal(count, 1, 'focus return after >= 2s advances immediately');
    equal(env.timers.size, 0, 'fallback timer is cleared after focus-return advance');
    equal(env.winListeners.get('focus')?.size ?? 0, 0, 'focus listener detached');
  }

  // 2. Fallback timer advances cleanly at 5s when user stays away (or no blur fired)
  {
    const env = createEnv();
    let count = 0;
    scheduleExternalRateConfirmTransition(() => {
      count += 1;
    }, env.deps);

    env.advanceClock(5000);
    const [scheduled] = [...env.timers.values()];
    scheduled.fn();
    equal(count, 1, 'fallback timer advances at 5s');
    equal(env.timers.size, 0);
    env.emitWin('blur');
    env.emitWin('focus');
    equal(count, 1, 'subsequent focus events never double-fire after fallback');
  }

  // 3. Early cleanup (Back / Close pressed during wait) cancels timer and listeners completely
  {
    const env = createEnv();
    let count = 0;
    const cancel = scheduleExternalRateConfirmTransition(() => {
      count += 1;
    }, env.deps);

    cancel();
    equal(env.timers.size, 0, 'cleanup cancels pending fallback timer');
    env.advanceClock(3000);
    env.emitVisibility('hidden');
    env.emitVisibility('visible');
    env.emitWin('blur');
    env.emitWin('focus');
    equal(count, 0, 'cancelled transition must never ghost-jump after Back/Close');
  }
});
