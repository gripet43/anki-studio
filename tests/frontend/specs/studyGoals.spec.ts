// ============================================================================
// Dashboard Date-Row Study Countdown & Exam Pacing Calculator Tests
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { eq, equal, ok, section, test } from '../harness';
import type { DeckItem, StudyGoalItem } from '../../../frontend/src/bridge/pycmd';
import { DashboardView } from '../../../frontend/src/components/dashboard/DashboardView';
import { StudyGoalsModal } from '../../../frontend/src/components/dashboard/StudyGoalsModal';
import { EMPTY_DASHBOARD } from '../../../frontend/src/data/mockData';
import { appActions, getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';
import {
  buildStudyGoalTimelineSegments,
  computeLiveGoalPreview,
  computeOfflineStudyGoalsSnapshot,
  ensureSoleActiveGoalPinned,
  getGoalBehindAdjustableDecks,
  getGoalCapsuleTone,
  hasGoalPacingWarning,
  isStudyGoalPinRequired,
  partitionStudyGoals,
  resolveDeckUnseenCount,
  resolveDefaultWizardBufferDays,
  selectPrimaryStudyGoal,
  summarizeActiveStudyGoals,
} from '../../../frontend/src/utils/studyGoals';

section('study goals · primary selection, pacing forecast & SSR');

const SAMPLE_DECKS: DeckItem[] = [
  {
    id: '10',
    parentId: null,
    name: 'Core',
    fullName: 'Core',
    depth: 0,
    isChild: false,
    totalCards: 100,
    dueReview: 5,
    dueNew: 10,
    learnCount: 0,
    reviewCount: 5,
    mastery: 60,
    masteryBreakdown: { mature: 0.4, review: 0.2, learning: 0, new: 0.4 }, // 40 unseen new
    icon: 'book',
    accent: 'indigo',
    childrenCount: 1,
    options: {
      deckId: '10',
      deckName: 'Core',
      presetId: '1',
      presetName: 'Default',
      newPerDay: 10,
      revPerDay: 200,
      learningSteps: '1m 10m',
      relearningSteps: '10m',
      leechThreshold: 8,
      desiredRetention: 0.9,
    },
  },
  {
    id: '12',
    parentId: '10',
    name: 'Sub',
    fullName: 'Core::Sub',
    depth: 1,
    isChild: true,
    totalCards: 40,
    dueReview: 0,
    dueNew: 5,
    learnCount: 0,
    reviewCount: 0,
    mastery: 50,
    masteryBreakdown: { mature: 0.5, review: 0, learning: 0, new: 0.5 },
    icon: 'book',
    accent: 'indigo',
    childrenCount: 0,
    options: {
      deckId: '12',
      deckName: 'Core::Sub',
      presetId: '1',
      presetName: 'Default',
      newPerDay: 10,
      revPerDay: 200,
      learningSteps: '1m 10m',
      relearningSteps: '10m',
      leechThreshold: 8,
      desiredRetention: 0.9,
    },
  },
  {
    id: '20',
    parentId: null,
    name: 'Vocab',
    fullName: 'Vocab',
    depth: 0,
    isChild: false,
    totalCards: 100,
    dueReview: 0,
    dueNew: 5,
    learnCount: 0,
    reviewCount: 0,
    mastery: 40,
    masteryBreakdown: { mature: 0.4, review: 0, learning: 0, new: 0.6 }, // 60 unseen new
    icon: 'sparkles',
    accent: 'emerald',
    childrenCount: 0,
    options: {
      deckId: '20',
      deckName: 'Vocab',
      presetId: '2',
      presetName: 'Intensive',
      newPerDay: 5,
      revPerDay: 200,
      learningSteps: '1m 10m',
      relearningSteps: '10m',
      leechThreshold: 8,
      desiredRetention: 0.9,
    },
  },
];

test('computeOfflineStudyGoalsSnapshot handles dedup, buffer, vacation deduction, and behind multi-deck totals', () => {
  const snapshot = computeOfflineStudyGoalsSnapshot(
    [
      {
        id: 'g1',
        title: '考研初试',
        targetDate: '2026-12-03', // logical today = 2026-11-23 -> daysLeft = 10
        deckIds: ['10', '12', '20'], // '12' deduplicated under '10'
        bufferDays: 3, // window = 7 days (Nov 23..Nov 29)
        pinned: true,
        archived: false,
        createdAt: '2026-11-20',
      },
    ],
    SAMPLE_DECKS,
    '2026-11-23',
    {
      isActive: true,
      startDate: '2026-11-25',
      endDate: '2026-11-26', // overlaps 2 days -> effectiveStudyDays = 5
      days: 2,
      remainingDays: 2,
      reason: '休整',
      freezeNewCards: true,
      frozenDates: [],
    }
  );

  equal(snapshot.logicalDate, '2026-11-23');
  equal(snapshot.goals.length, 1);
  const goal = snapshot.goals[0];
  equal(goal.daysLeft, 10);
  equal(goal.pacing.deckCount, 2);
  equal(goal.pacing.unseenNew, 100);
  equal(goal.pacing.effectiveStudyDays, 5);
  equal(goal.pacing.vacationOverlapDays, 2);
  equal(goal.pacing.status, 'behind');
  equal(goal.pacing.currentNewPerDayTotal, 15);
  equal(goal.pacing.suggestedNewPerDayTotal, 22);
  ok(goal.pacing.decks[0].isPresetShared, 'Core shares Default preset with Core::Sub');
  ok(!goal.pacing.decks[1].isPresetShared, 'Vocab uses exclusive Intensive preset');
  equal(hasGoalPacingWarning(goal), true);
  equal(getGoalCapsuleTone(goal), 'neutral');
});

test('selectPrimaryStudyGoal & partitionStudyGoals follow pinned, nearest, and gentle expiry rules', () => {
  const baseGoals = computeOfflineStudyGoalsSnapshot(
    [
      {
        id: 'passed_recent',
        title: '一模',
        targetDate: '2026-11-20',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: false,
        createdAt: '2026-11-01',
      },
      {
        id: 'far_pinned',
        title: '二战目标',
        targetDate: '2026-12-23',
        deckIds: [],
        bufferDays: 7,
        pinned: true,
        archived: false,
        createdAt: '2026-11-01',
      },
      {
        id: 'near_unpinned',
        title: '英语四级',
        targetDate: '2026-11-28',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: false,
        createdAt: '2026-11-01',
      },
      {
        id: 'arch',
        title: '已归档',
        targetDate: '2026-12-01',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: true,
        createdAt: '2026-11-01',
      },
    ],
    [],
    '2026-11-23'
  ).goals;

  equal(selectPrimaryStudyGoal(baseGoals)?.id, 'far_pinned', 'pinned upcoming goal takes precedence');
  const unpinned = baseGoals.map((g) => ({ ...g, pinned: false }));
  equal(selectPrimaryStudyGoal(unpinned)?.id, 'near_unpinned', 'nearest upcoming wins when none pinned');
  equal(getGoalCapsuleTone(baseGoals[2]), 'urgent', '1..7 days remaining yields urgent tone');

  const onlyPassed = baseGoals.filter((g) => g.daysLeft < 0);
  const partitionPassed = partitionStudyGoals(onlyPassed);
  equal(partitionPassed.primaryGoal?.id, 'passed_recent');
  equal(getGoalCapsuleTone(onlyPassed[0]), 'passed');
  eq(partitionPassed.overviewGoals.map((g) => g.id), ['passed_recent']);

  const allArchived = baseGoals.map((g) => ({ ...g, archived: true }));
  equal(selectPrimaryStudyGoal(allArchived), null);
});

test('DashboardView and StudyGoalsModal render countdown triggers, capsule warning dot, vacation suppression, and modal views', () => {
  const prevState = getAppState();
  try {
    // 1. Empty state renders hover-reveal add trigger alongside date
    setAppState({
      isInitialSyncing: false,
      syncing: false,
      resolvedLang: 'zh-CN',
      decks: SAMPLE_DECKS,
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        studyGoals: { logicalDate: '2026-11-23', goals: [] },
      },
    });
    const emptyHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(emptyHtml.includes('dashboard-date-row'), 'Dashboard renders date-row wrapper');
    ok(emptyHtml.includes('dashboard-goal-empty-trigger'), 'Empty state renders subtle + add countdown trigger');

    // 2. Active goal with behind pacing renders capsule + warning dot
    const populatedSnapshot = computeOfflineStudyGoalsSnapshot(
      [
        {
          id: 'g_ssr',
          title: '考研初试',
          targetDate: '2026-12-03',
          deckIds: ['10', '20'],
          bufferDays: 3,
          pinned: true,
          archived: false,
          createdAt: '2026-11-20',
        },
      ],
      SAMPLE_DECKS,
      '2026-11-23'
    );
    setAppState({
      decks: SAMPLE_DECKS,
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        studyGoals: populatedSnapshot,
      },
    });
    const goalHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(goalHtml.includes('dashboard-goal-pill'), 'Dashboard renders goal trigger when goal exists');
    ok(goalHtml.includes('11月23日 周一'), 'Date display removes redundant middle dot and extra CJK spacing');
    ok(goalHtml.includes('dashboard-date-divider'), 'Date row separates date and goal countdown with hairline divider');
    ok(
      goalHtml.includes('dashboard-goal-pill-meta') &&
        goalHtml.includes('dashboard-goal-pill-title min-w-0 truncate') &&
        goalHtml.includes('dashboard-goal-pill-days'),
      'Goal countdown separates prefix/unit meta, truncatable title (min-w-0), and highlighted days figure'
    );
    ok(
      goalHtml.includes('>距</span>') &&
        goalHtml.includes('>考研初试</span>') &&
        goalHtml.includes('>10</span>') &&
        goalHtml.includes('> 天</span>'),
      'zh-CN header renders natural inline copy 距考研初试 10 天 with only the number accented'
    );
    ok(goalHtml.includes('bg-[var(--status-warning)]'), 'Behind goal renders subtle warning dot');
    ok(
      goalHtml.includes('class="sr-only"'),
      'Behind goal includes sr-only text so pacing status is not conveyed by color alone'
    );

    // 3. Vacation Sanctuary hides countdown capsule completely
    setAppState({
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        vacation: {
          isActive: true,
          startDate: '2026-11-23',
          endDate: '2026-11-25',
          days: 3,
          remainingDays: 3,
          reason: '休息',
          freezeNewCards: true,
          frozenDates: ['2026-11-23'],
        },
        studyGoals: populatedSnapshot,
      },
    });
    const vacHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(!vacHtml.includes('dashboard-goal-pill'), 'Vacation Sanctuary suppresses countdown capsule');

    // 4. StudyGoalsModal renders native <dialog> overview cleanly
    setAppState({
      studyGoalsModalOpen: true,
      studyGoalsModalMode: 'overview',
      studyGoalsInitialGoalId: 'g_ssr',
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        studyGoals: populatedSnapshot,
      },
    });
    const modalHtml = renderToStaticMarkup(React.createElement(StudyGoalsModal));
    ok(modalHtml.includes('class="study-goals-dialog"'), 'StudyGoalsModal renders native dialog class');
    ok(modalHtml.includes('closedby="closerequest"'), 'StudyGoalsModal enforces closerequest policy');
    ok(modalHtml.includes('考研初试'), 'StudyGoalsModal renders goal title and pacing breakdown');
    ok(modalHtml.includes('Core'), 'StudyGoalsModal lists linked deck pacing rows');

    // 5. Create wizard renders calm slim 3-step progress bar, conversational Step 1 & <output> countdown
    setAppState({
      studyGoalsModalOpen: true,
      studyGoalsModalMode: 'create',
      studyGoalsInitialGoalId: null,
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        studyGoals: { logicalDate: '2026-11-23', goals: [] },
      },
    });
    const wizardHtml = renderToStaticMarkup(React.createElement(StudyGoalsModal));
    ok(wizardHtml.includes('study-goals-stepper'), 'Create wizard renders slim 3-step progress bar');
    ok(wizardHtml.includes('aria-current="step"'), 'Active wizard step declares aria-current="step"');
    ok(wizardHtml.includes('study-goal-big-input'), 'Step 1 renders calm underline title input');
    ok(wizardHtml.includes('study-goal-date-card'), 'Step 1 renders soft date card');
    ok(wizardHtml.includes('ui-datepicker-trigger'), 'Step 1 uses crash-safe StudioDatePicker trigger');
    ok(wizardHtml.includes('data-min="2026-11-23"'), 'New goal date picker dims past dates via min bound');
    ok(!wizardHtml.includes('type="date"'), 'StudyGoalsModal must not render native <input type="date">');
    ok(wizardHtml.includes('study-goal-quick-chip'), 'Step 1 renders natural-language date quick chips');
    ok(wizardHtml.includes('<output'), 'Wizard renders native <output> live calculation element');
    ok(wizardHtml.includes('aria-invalid="false"'), 'Untouched required fields initialize aria-invalid="false"');
    ok(!wizardHtml.includes('role="alert"'), 'Validation feedback avoids assertive role="alert" interruptions');
    ok(wizardHtml.includes('invisible'), 'Footer reserves non-shifting space for unsaved-changes confirmation');
    ok(!wizardHtml.includes('name="pinned"'), 'Pin toggle is deferred to Step 3 rather than cluttering Step 1');
  } finally {
    setAppState(prevState);
  }
});

test('resolveDefaultWizardBufferDays and buildStudyGoalTimelineSegments produce calm proportional timelines', () => {
  equal(resolveDefaultWizardBufferDays(30), 7);
  equal(resolveDefaultWizardBufferDays(90), 7);
  equal(resolveDefaultWizardBufferDays(14), 3);
  equal(resolveDefaultWizardBufferDays(7), 1);
  equal(resolveDefaultWizardBufferDays(1), 0);

  // Exact 30-day timeline: 1 today + 22 study + 7 review
  const seg30 = buildStudyGoalTimelineSegments(30, 7);
  equal(seg30.length, 30);
  equal(seg30[0], 'today');
  equal(seg30.filter((k) => k === 'review').length, 7);
  equal(seg30.filter((k) => k === 'today' || k === 'study').length, 23);

  // Long 120-day exam caps smoothly at 45 bars proportionally
  const seg120 = buildStudyGoalTimelineSegments(120, 24);
  equal(seg120.length, 45);
  equal(seg120[0], 'today');
  equal(seg120.filter((k) => k === 'review').length, 9);

  // Zero buffer => all study, 0 days => empty
  const segNoBuf = buildStudyGoalTimelineSegments(10, 0);
  equal(segNoBuf.filter((k) => k === 'review').length, 0);
  equal(buildStudyGoalTimelineSegments(0, 3).length, 0);
});

test('computeLiveGoalPreview uses exact activeCards/unseenNewCards and recalculates live as buffer & decks change', () => {
  const exactDecks: DeckItem[] = [
    {
      ...SAMPLE_DECKS[0],
      totalCards: 120, // includes 20 suspended cards
      activeCards: 100,
      unseenNewCards: 50,
    },
    {
      ...SAMPLE_DECKS[2],
      totalCards: 80,
      activeCards: 75,
      unseenNewCards: 25,
    },
  ];
  eq(resolveDeckUnseenCount(exactDecks[0]), { activeCards: 100, unseenNew: 50 });

  // Target in 17 days: buffer=7 -> 10 study days; 50 unseen -> 5/day
  const p1 = computeLiveGoalPreview(
    { title: '法考', targetDate: '2026-12-10', deckIds: ['10'], bufferDays: 7 },
    exactDecks,
    '2026-11-23'
  );
  ok(p1 !== null);
  equal(p1!.pacing.activeTotal, 100);
  equal(p1!.pacing.unseenNew, 50);
  equal(p1!.pacing.effectiveStudyDays, 10);
  equal(p1!.pacing.suggestedNewPerDayTotal, 5);

  // Add second deck + increase buffer to 12 -> 5 study days; total unseen=75 -> D1 needs 10/d, D2 needs 5/d
  const p2 = computeLiveGoalPreview(
    { title: '法考', targetDate: '2026-12-10', deckIds: ['10', '20'], bufferDays: 12 },
    exactDecks,
    '2026-11-23'
  );
  ok(p2 !== null);
  equal(p2!.pacing.activeTotal, 175);
  equal(p2!.pacing.unseenNew, 75);
  equal(p2!.pacing.effectiveStudyDays, 5);
  equal(p2!.pacing.suggestedNewPerDayTotal, 15);
});

test('sole active goal locks homepage pin ON and auto-promotes after archive/delete', () => {
  const snapshot = computeOfflineStudyGoalsSnapshot(
    [
      {
        id: 'active_1',
        title: '考研',
        targetDate: '2026-12-23',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: false,
        createdAt: '2026-11-23',
      },
      {
        id: 'archived_1',
        title: '旧目标',
        targetDate: '2026-12-20',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: true,
        createdAt: '2026-11-01',
      },
      {
        id: 'expired_1',
        title: '已过考试',
        targetDate: '2026-11-20',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: false,
        createdAt: '2026-11-01',
      },
    ],
    [],
    '2026-11-23'
  ).goals;

  const onlyArchivedAndExpired = snapshot.filter((g) => g.id !== 'active_1');
  const twoActive = [
    snapshot[0],
    { ...snapshot[0], id: 'active_2', title: '法考', pinned: true },
  ];

  // Creating first active goal (empty, or only archived/expired exist) MUST lock pin ON
  equal(isStudyGoalPinRequired([], null, 30), true, 'creating first goal locks pin ON');
  equal(
    isStudyGoalPinRequired(onlyArchivedAndExpired, null, 30),
    true,
    'archived/expired goals do not unlock pin for the first active upcoming goal'
  );
  // Editing the sole active goal MUST lock pin ON
  equal(
    isStudyGoalPinRequired(snapshot, 'active_1', 30),
    true,
    'editing the sole active upcoming goal locks pin ON'
  );
  // Creating a 2nd active goal or editing when 2+ active goals exist allows toggling freely
  equal(
    isStudyGoalPinRequired(snapshot, null, 30),
    false,
    'creating a second active goal allows toggling pin freely'
  );
  equal(
    isStudyGoalPinRequired(twoActive, 'active_1', 30),
    false,
    'editing one of two active goals allows toggling pin freely'
  );
  // Editing sole unarchived expired goal still locks pin ON; with another active goal it does not
  const onlyExpired = snapshot.filter((g) => g.id === 'expired_1');
  equal(isStudyGoalPinRequired(onlyExpired, 'expired_1', -3), true);
  equal(isStudyGoalPinRequired(snapshot, 'expired_1', -3), false);

  // ensureSoleActiveGoalPinned promotes a sole unpinned active goal without touching multi-goal lists
  const promoted = ensureSoleActiveGoalPinned(
    [
      {
        id: 'sole',
        title: '考研',
        targetDate: '2026-12-23',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: false,
        createdAt: '2026-11-23',
      },
      {
        id: 'arch',
        title: '归档',
        targetDate: '2026-12-25',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: true,
        createdAt: '2026-11-01',
      },
    ],
    '2026-11-23'
  );
  equal(promoted[0].pinned, true, 'sole active upcoming goal is promoted to pinned=true');
  equal(promoted[1].pinned, false, 'archived goal stays pinned=false');

  const multi = ensureSoleActiveGoalPinned(
    [
      {
        id: 'g1',
        title: '考研',
        targetDate: '2026-12-23',
        deckIds: [],
        bufferDays: 7,
        pinned: true,
        archived: false,
        createdAt: '2026-11-23',
      },
      {
        id: 'g2',
        title: '法考',
        targetDate: '2026-12-28',
        deckIds: [],
        bufferDays: 7,
        pinned: false,
        archived: false,
        createdAt: '2026-11-23',
      },
    ],
    '2026-11-23'
  );
  equal(multi[0].pinned, true);
  equal(multi[1].pinned, false);

  // Overview treats a legacy sole active goal with pinned=false as effectively pinned (no bogus "Pin" button)
  const prevState = getAppState();
  try {
    setAppState({
      studyGoalsModalOpen: true,
      studyGoalsModalMode: 'overview',
      studyGoalsInitialGoalId: 'active_1',
      resolvedLang: 'zh-CN',
      decks: SAMPLE_DECKS,
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        studyGoals: { logicalDate: '2026-11-23', goals: [snapshot[0]] },
      },
    });
    const overviewHtml = renderToStaticMarkup(React.createElement(StudyGoalsModal));
    ok(overviewHtml.includes('已置顶首页'), 'Sole active goal renders pinned badge in overview');
    ok(!overviewHtml.includes('>置顶首页<'), 'Sole active goal must not show redundant Pin button');
  } finally {
    setAppState(prevState);
  }
});

test('per-deck daily limit saves isolate sibling decks sharing Default preset', () => {
  const prevState = getAppState();
  try {
    setAppState({
      decks: SAMPLE_DECKS.map((d) => ({
        ...d,
        options: d.options ? { ...d.options } : undefined,
      })),
    });

    // SAMPLE_DECKS[0] (Core, id=10) and SAMPLE_DECKS[1] (Core::Sub, id=12) both share presetId='1' (Default, newPerDay=10)
    void appActions.saveDeckOptions({
      deckId: '10',
      newPerDay: 6,
      revPerDay: 200,
      learningSteps: '1m 10m',
      relearningSteps: '10m',
      leechThreshold: 8,
      desiredRetention: 0.9,
    });
    const afterDeckSave = getAppState().decks;
    equal(afterDeckSave.find((d) => d.id === '10')?.options?.newPerDay, 6, 'target deck updates to 6');
    equal(afterDeckSave.find((d) => d.id === '12')?.options?.newPerDay, 10, 'sibling on shared preset stays untouched at 10');

    void appActions.applyStudyGoalDeckLimit('10', 14);
    const afterGoalApply = getAppState().decks;
    equal(afterGoalApply.find((d) => d.id === '10')?.options?.newPerDay, 14, 'goal apply updates target deck');
    equal(afterGoalApply.find((d) => d.id === '12')?.options?.newPerDay, 10, 'goal apply keeps sibling deck untouched');

    void appActions.saveDeckOptions({
      deckId: '12',
      newPerDay: 18,
      revPerDay: 200,
      limitScope: 'preset',
      learningSteps: '1m 10m',
      relearningSteps: '10m',
      leechThreshold: 8,
      desiredRetention: 0.9,
    });
    const afterPresetSave = getAppState().decks;
    equal(afterPresetSave.find((d) => d.id === '12')?.options?.newPerDay, 18, 'preset scope updates deck without override');
    equal(afterPresetSave.find((d) => d.id === '10')?.options?.newPerDay, 14, 'deck with explicit per-deck override stays isolated');
  } finally {
    setAppState(prevState);
  }
});

test('DashboardView renders one-time study goal discovery dot and permanently dismisses it on modal open', () => {
  const prevState = getAppState();
  try {
    // 1. Fresh user with 0 goals & studyGoalHintSeen=false sees discovery trigger + dot
    setAppState({
      isInitialSyncing: false,
      syncing: false,
      syncJustFinished: false,
      onboardingModalOpen: false,
      studyGoalHintSeen: false,
      resolvedLang: 'zh-CN',
      decks: SAMPLE_DECKS,
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        studyGoals: { logicalDate: '2026-11-23', goals: [] },
      },
    });
    const discoveryHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(
      discoveryHtml.includes('data-discovery="true"'),
      'Unseen empty state exposes data-discovery="true" so trigger is visible without hover'
    );
    ok(
      discoveryHtml.includes('dashboard-goal-discovery-dot'),
      'Unseen empty state renders one-time soft red discovery dot'
    );

    // 2. Onboarding modal suppresses the discovery dot while open
    setAppState({ onboardingModalOpen: true });
    const onboardingHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(
      !onboardingHtml.includes('dashboard-goal-discovery-dot'),
      'Discovery dot is suppressed while Onboarding modal is open'
    );

    // 3. Users with archived goals (goals.length > 0, even if primaryStudyGoal is null) never see the dot
    const archivedOnly = computeOfflineStudyGoalsSnapshot(
      [
        {
          id: 'g_arch',
          title: '历史目标',
          targetDate: '2026-06-01',
          deckIds: [],
          bufferDays: 7,
          pinned: false,
          archived: true,
          createdAt: '2026-01-01',
        },
      ],
      SAMPLE_DECKS,
      '2026-11-23'
    );
    setAppState({
      onboardingModalOpen: false,
      studyGoalHintSeen: false,
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        studyGoals: archivedOnly,
      },
    });
    const archivedHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(
      !archivedHtml.includes('dashboard-goal-discovery-dot') &&
        !archivedHtml.includes('data-discovery="true"'),
      'Users with archived goals are treated as already aware and never see the discovery dot'
    );

    // 4. Opening StudyGoalsModal permanently sets studyGoalHintSeen=true and reverts trigger to hover-only
    setAppState({
      studyGoalHintSeen: false,
      dashboard: {
        ...EMPTY_DASHBOARD,
        dateDisplay: '11 月 23 日 周一',
        studyGoals: { logicalDate: '2026-11-23', goals: [] },
      },
    });
    appActions.openStudyGoalsModal(null, 'create');
    equal(
      getAppState().studyGoalHintSeen,
      true,
      'Opening StudyGoalsModal immediately marks studyGoalHintSeen=true'
    );
    appActions.closeStudyGoalsModal();
    const afterSeenHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(
      afterSeenHtml.includes('dashboard-goal-empty-trigger') &&
        !afterSeenHtml.includes('data-discovery="true"') &&
        !afterSeenHtml.includes('dashboard-goal-discovery-dot'),
      'After dismissal, trigger reverts to quiet hover-only mode without discovery dot'
    );
  } finally {
    setAppState(prevState);
  }
});

test('completed bound decks do not inflate suggestedNewPerDayTotal or currentNewPerDayTotal', () => {
  const buildDeck = (id: string, name: string, overrides: Partial<DeckItem>): DeckItem => ({
    ...SAMPLE_DECKS[0],
    id,
    name,
    fullName: name,
    ...overrides,
  });

  const decks: DeckItem[] = [
    ...Array.from({ length: 5 }, (_, i) =>
      buildDeck(`done_${i}`, `已完成${i}`, {
        totalCards: 200,
        activeCards: 200,
        unseenNewCards: 0,
        options: { newPerDay: 100, reviewPerDay: 200, presetId: '1', presetName: 'Default' },
      })
    ),
    buildDeck('rem_1', '未学1', {
      totalCards: 100,
      activeCards: 100,
      unseenNewCards: 10,
      options: { newPerDay: 100, reviewPerDay: 200, presetId: '1', presetName: 'Default' },
    }),
    buildDeck('rem_2', '未学2', {
      totalCards: 100,
      activeCards: 100,
      unseenNewCards: 3,
      options: { newPerDay: 100, reviewPerDay: 200, presetId: '1', presetName: 'Default' },
    }),
  ];

  // 35 days left, 7 review buffer => 28 study days; 13 unseen across 2 incomplete decks => 1 + 1 = 2/day (not 502!)
  const snap = computeOfflineStudyGoalsSnapshot(
    [
      {
        id: 'final_exam',
        title: '期末考试',
        targetDate: '2027-01-14',
        deckIds: decks.map((d) => d.id),
        bufferDays: 7,
        pinned: true,
        archived: false,
      },
    ],
    decks,
    '2026-12-10'
  );
  const p = snap.goals[0].pacing;
  equal(p.unseenNew, 13);
  equal(p.suggestedNewPerDayTotal, 2, 'completed decks contribute 0 to suggestedNewPerDayTotal');
  equal(p.currentNewPerDayTotal, 200, 'completed decks do not inflate active currentNewPerDayTotal');
  equal(p.status, 'on_track');

  // Mixed behind case: completed deck (100/day) must not leak into suggestedNewPerDayTotal when another deck is behind
  const behindDecks: DeckItem[] = [
    buildDeck('done_big', '已完成', {
      totalCards: 300,
      activeCards: 300,
      unseenNewCards: 0,
      options: { newPerDay: 100, reviewPerDay: 200, presetId: '1', presetName: 'Default' },
    }),
    buildDeck('behind_one', '落后牌组', {
      totalCards: 100,
      activeCards: 100,
      unseenNewCards: 60,
      options: { newPerDay: 5, reviewPerDay: 200, presetId: '2', presetName: 'Slow' },
    }),
  ];
  const snapBehind = computeOfflineStudyGoalsSnapshot(
    [
      {
        id: 'behind_goal',
        title: '冲刺',
        targetDate: '2026-12-20',
        deckIds: ['done_big', 'behind_one'],
        bufferDays: 0,
        pinned: true,
        archived: false,
      },
    ],
    behindDecks,
    '2026-12-10'
  );
  const pb = snapBehind.goals[0].pacing;
  equal(pb.status, 'behind');
  equal(pb.suggestedNewPerDayTotal, 6, 'ceil(60/10)=6 without leaking completed deck 100/day');
  equal(pb.currentNewPerDayTotal, 5);
});

section('issue #19 · multi-goal overview, one-click adopt & quiet peak whisper');

test('summarizeActiveStudyGoals rolls up secondary warning and getGoalBehindAdjustableDecks never lowers ahead decks', () => {
  const aheadDeck: DeckItem = {
    ...SAMPLE_DECKS[0],
    id: 'ahead_1',
    name: 'AheadDeck',
    fullName: 'AheadDeck',
    totalCards: 100,
    masteryBreakdown: { mature: 0.7, review: 0.2, learning: 0, new: 0.1 }, // 10 unseen
    options: {
      ...SAMPLE_DECKS[0].options!,
      deckId: 'ahead_1',
      deckName: 'AheadDeck',
      newPerDay: 30,
    },
  };
  const behindDeck: DeckItem = {
    ...SAMPLE_DECKS[2],
    id: 'behind_1',
    name: 'BehindDeck',
    fullName: 'BehindDeck',
    totalCards: 100,
    masteryBreakdown: { mature: 0.2, review: 0.2, learning: 0, new: 0.6 }, // 60 unseen
    options: {
      ...SAMPLE_DECKS[2].options!,
      deckId: 'behind_1',
      deckName: 'BehindDeck',
      newPerDay: 2,
    },
  };
  const snapshot = computeOfflineStudyGoalsSnapshot(
    [
      {
        id: 'g_primary_ok',
        title: '英语',
        targetDate: '2026-12-20',
        deckIds: ['ahead_1'],
        bufferDays: 0,
        pinned: true,
        archived: false,
        createdAt: '2026-11-01',
      },
      {
        id: 'g_secondary_behind',
        title: '高数',
        targetDate: '2026-12-03',
        deckIds: ['ahead_1', 'behind_1'],
        bufferDays: 0,
        pinned: false,
        archived: false,
        createdAt: '2026-11-01',
      },
    ],
    [aheadDeck, behindDeck],
    '2026-11-23'
  );
  const summary = summarizeActiveStudyGoals(snapshot.goals);
  equal(summary.primary?.id, 'g_primary_ok');
  equal(summary.totalActiveCount, 2);
  equal(summary.extraCount, 1);
  ok(summary.hasAnyWarning, 'hasAnyWarning rolls up warning from secondary goal');
  equal(summary.warningGoals.length, 1);
  equal(summary.warningGoals[0].id, 'g_secondary_behind');

  const secondaryGoal = snapshot.goals.find((g) => g.id === 'g_secondary_behind')!;
  const adjustable = getGoalBehindAdjustableDecks(secondaryGoal);
  equal(adjustable.length, 1, 'only behind deck is included; ahead deck is never lowered');
  equal(adjustable[0].deckId, 'behind_1');
  ok(adjustable[0].suggestedNewPerDay > adjustable[0].currentNewPerDay);
});

test('Dashboard multi-goal capsule shows count + warning rollup, and quiet peak whisper respects Silence = Healthy', () => {
  const prevState = getAppState();
  try {
    const multiSnap = computeOfflineStudyGoalsSnapshot(
      [
        {
          id: 'g_ok',
          title: '英语',
          targetDate: '2026-12-23',
          deckIds: ['10'],
          bufferDays: 0,
          pinned: true,
          archived: false,
          createdAt: '2026-11-01',
        },
        {
          id: 'g_behind',
          title: '高数',
          targetDate: '2026-12-03',
          deckIds: ['20'],
          bufferDays: 0,
          pinned: false,
          archived: false,
          createdAt: '2026-11-01',
        },
      ],
      SAMPLE_DECKS,
      '2026-11-23'
    );

    // 1. Calm state (upcomingPeak: null) -> NO peak whisper, multi-goal count + amber dot visible
    setAppState({
      isInitialSyncing: false,
      syncing: false,
      resolvedLang: 'zh-CN',
      decks: SAMPLE_DECKS,
      dashboard: {
        ...EMPTY_DASHBOARD,
        studyGoals: multiSnap,
        upcomingPeak: null,
        backlog: { totalDue: 10, overdueCount: 0, hasAvalanche: false, suggestedDays: 7 },
        vacation: { ...EMPTY_DASHBOARD.vacation!, isActive: false },
      },
    });
    const calmHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(calmHtml.includes('dashboard-goal-pill-count'), 'Multi-goal count renders in header capsule');
    ok(calmHtml.includes('共 2 项'), 'Shows localized multi-goal count');
    ok(calmHtml.includes('bg-[var(--status-warning)]'), 'Shows amber dot when secondary goal needs pace adjustment');
    ok(!calmHtml.includes('dashboard-peak-whisper'), 'Renders nothing when no upcoming spike exists');

    // 2. Real upcoming spike -> renders whisper
    setAppState({
      dashboard: {
        ...EMPTY_DASHBOARD,
        studyGoals: multiSnap,
        upcomingPeak: { dayOffset: 3, targetDate: '2026-11-26', count: 108, avg7d: 25, dailyLoad: 22 },
        backlog: { totalDue: 10, overdueCount: 0, hasAvalanche: false, suggestedDays: 7 },
        vacation: { ...EMPTY_DASHBOARD.vacation!, isActive: false },
      },
    });
    const spikeHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(spikeHtml.includes('dashboard-peak-whisper'), 'Renders calm upcoming peak whisper on spike');
    ok(spikeHtml.includes('108'), 'Includes projected peak review count');

    // 3. Avalanche active -> suppresses whisper so banners never stack
    setAppState({
      dashboard: {
        ...EMPTY_DASHBOARD,
        studyGoals: multiSnap,
        upcomingPeak: { dayOffset: 3, targetDate: '2026-11-26', count: 108, avg7d: 25, dailyLoad: 22 },
        backlog: { totalDue: 200, overdueCount: 150, hasAvalanche: true, suggestedDays: 7 },
        vacation: { ...EMPTY_DASHBOARD.vacation!, isActive: false },
      },
    });
    const avalancheHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(!avalancheHtml.includes('dashboard-peak-whisper'), 'Suppresses whisper when backlog avalanche is active');

    // 4. Vacation active -> suppresses whisper
    setAppState({
      dashboard: {
        ...EMPTY_DASHBOARD,
        studyGoals: multiSnap,
        upcomingPeak: { dayOffset: 3, targetDate: '2026-11-26', count: 108, avg7d: 25, dailyLoad: 22 },
        backlog: { totalDue: 10, overdueCount: 0, hasAvalanche: false, suggestedDays: 7 },
        vacation: { ...EMPTY_DASHBOARD.vacation!, isActive: true, days: 5, remainingDays: 5 },
      },
    });
    const vacHtml = renderToStaticMarkup(React.createElement(DashboardView));
    ok(!vacHtml.includes('dashboard-peak-whisper'), 'Suppresses whisper during vacation');
  } finally {
    setAppState(prevState);
  }
});

test('StudyGoalsModal renders multi-goal comparison list & verdict one-click adopt without nested buttons', () => {
  const prevState = getAppState();
  try {
    const multiSnap = computeOfflineStudyGoalsSnapshot(
      [
        {
          id: 'g_ok',
          title: '英语',
          targetDate: '2026-12-23',
          deckIds: ['10'],
          bufferDays: 0,
          pinned: false,
          archived: false,
          createdAt: '2026-11-01',
        },
        {
          id: 'g_behind',
          title: '高数',
          targetDate: '2026-12-03',
          deckIds: ['20'],
          bufferDays: 0,
          pinned: true,
          archived: false,
          createdAt: '2026-11-01',
        },
      ],
      SAMPLE_DECKS,
      '2026-11-23'
    );
    setAppState({
      resolvedLang: 'zh-CN',
      studyGoalsModalOpen: true,
      studyGoalsModalMode: 'overview',
      studyGoalsInitialGoalId: 'g_behind',
      decks: SAMPLE_DECKS,
      dashboard: {
        ...EMPTY_DASHBOARD,
        studyGoals: multiSnap,
      },
    });
    const html = renderToStaticMarkup(React.createElement(StudyGoalsModal));
    ok(html.includes('role="list"'), 'Renders multi-goal comparison list');
    ok(html.includes('进行中的目标（2）'), 'Renders multi-goal overview title');
    ok(html.includes('采纳建议'), 'Renders quick-adopt button on behind goal row');
    ok(html.includes('按计划可完成'), 'Renders neutral on-pace pill on healthy goal row');
    ok(html.includes('一键采纳建议上限'), 'Renders goal-level adopt CTA inside verdict banner');
    ok(!/<button[^>]*>(?:(?!<\/button>).)*<button\b/.test(html), 'Contains no nested <button> tags');
  } finally {
    setAppState(prevState);
  }
});

test('appActions.applyStudyGoalSuggestedLimits updates behind decks offline and flips goal to on_track', () => {
  const prevState = getAppState();
  try {
    const behindDecks: DeckItem[] = [
      {
        ...SAMPLE_DECKS[0],
        id: 'd_ahead',
        name: 'Ahead',
        fullName: 'Ahead',
        totalCards: 100,
        masteryBreakdown: { mature: 0.9, review: 0, learning: 0, new: 0.1 }, // 10 unseen
        options: { ...SAMPLE_DECKS[0].options!, deckId: 'd_ahead', newPerDay: 25 },
      },
      {
        ...SAMPLE_DECKS[2],
        id: 'd_behind_1',
        name: 'Behind1',
        fullName: 'Behind1',
        totalCards: 100,
        masteryBreakdown: { mature: 0.4, review: 0, learning: 0, new: 0.6 }, // 60 unseen
        options: { ...SAMPLE_DECKS[2].options!, deckId: 'd_behind_1', newPerDay: 2 },
      },
    ];
    const snap = computeOfflineStudyGoalsSnapshot(
      [
        {
          id: 'g_batch',
          title: '冲刺目标',
          targetDate: '2026-12-03', // 10 days from 2026-11-23
          deckIds: ['d_ahead', 'd_behind_1'],
          bufferDays: 0,
          pinned: true,
          archived: false,
          createdAt: '2026-11-01',
        },
      ],
      behindDecks,
      '2026-11-23'
    );
    equal(snap.goals[0].pacing.status, 'behind');
    const updates = getGoalBehindAdjustableDecks(snap.goals[0]).map((d) => ({
      deckId: d.deckId,
      newPerDay: d.suggestedNewPerDay,
    }));
    equal(updates.length, 1);

    setAppState({
      resolvedLang: 'zh-CN',
      decks: behindDecks,
      dashboard: { ...EMPTY_DASHBOARD, decks: behindDecks, studyGoals: snap },
    });
    // Offline branch mutates state synchronously before returning its resolved Promise.
    void appActions.applyStudyGoalSuggestedLimits(updates);
    const afterState = getAppState();
    equal(afterState.decks.find((d) => d.id === 'd_ahead')?.options?.newPerDay, 25, 'Ahead deck unchanged');
    equal(afterState.decks.find((d) => d.id === 'd_behind_1')?.options?.newPerDay, 6, 'Behind deck updated to ceil(60/10)=6');
    equal(afterState.dashboard.studyGoals?.goals[0].pacing.status, 'on_track', 'Goal flips to on_track');
  } finally {
    setAppState(prevState);
  }
});
