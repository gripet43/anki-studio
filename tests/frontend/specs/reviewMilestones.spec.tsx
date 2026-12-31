import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test, equal, eq, ok } from '../harness';
import {
  evaluateReviewMilestoneProgress,
  getActiveReviewMilestones,
  getCocoMilestoneChoreography,
  getCocoProgressStage,
  resolveCocoWalkerMode,
  type ReviewMilestonePercent,
} from '../../../frontend/src/utils/reviewMilestones';
import {
  playReviewMilestoneChime,
  resetReviewFeedbackAudioCache,
  setReviewFeedbackAudioVolume,
} from '../../../frontend/src/utils/reviewFeedbackAudio';
import { ReviewerProgressBar } from '../../../frontend/src/components/reviewer/ReviewerProgressBar';
import { SettingsModal } from '../../../frontend/src/components/settings/SettingsModal';
import { translate, type TranslationKey } from '../../../frontend/src/i18n/translations';
import { getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';

const tZh = (key: TranslationKey, params?: Record<string, string | number>) =>
  translate('zh-CN', key, params);

test('reviewMilestones: adaptive milestone density scales cleanly by session size', () => {
  eq([...getActiveReviewMilestones(0)], [], '0 cards -> no intermediate milestones');
  eq([...getActiveReviewMilestones(7)], [], '< 8 cards -> no intermediate milestones');
  eq([...getActiveReviewMilestones(8)], [50], '8 cards -> halfway only');
  eq([...getActiveReviewMilestones(11)], [50], '11 cards -> halfway only');
  eq([...getActiveReviewMilestones(12)], [25, 50, 75], '12 cards -> 25/50/75');
  eq([...getActiveReviewMilestones(120)], [25, 50, 75], 'large deck -> 25/50/75');
});

test('reviewMilestones: evaluates true completed count and enforces monotonic session dedup across undo', () => {
  const celebrated = new Set<ReviewMilestonePercent>();

  // Before answering any card (completedCount = 0), nothing is reached or triggered
  const start = evaluateReviewMilestoneProgress({
    completedCount: 0,
    totalSessionCards: 12,
    isSessionComplete: false,
    celebrated,
  });
  equal(start.newlyTriggered, null, '0 completed cards must not trigger milestone');
  equal(start.milestones[0].reached, false, '25% unreached at start');
  equal(start.milestones[0].remainingCards, 3, '3 cards to reach 25% of 12');

  // Completing 3/12 triggers 25%
  const q1 = evaluateReviewMilestoneProgress({
    completedCount: 3,
    totalSessionCards: 12,
    isSessionComplete: false,
    celebrated,
  });
  equal(q1.newlyTriggered, 25, '3/12 triggers 25% milestone');
  equal(q1.milestones[0].reached, true, '25% marked reached');
  equal(q1.milestones[1].reached, false, '50% still unreached');
  celebrated.add(25);

  // Undo back to 2/12: visual node drops back cleanly
  const afterUndo = evaluateReviewMilestoneProgress({
    completedCount: 2,
    totalSessionCards: 12,
    isSessionComplete: false,
    celebrated,
  });
  equal(afterUndo.milestones[0].reached, false, 'undo unlights 25% node');
  equal(afterUndo.newlyTriggered, null, 'undo does not trigger celebration');

  // Re-crossing 3/12 relights node quietly without re-firing celebration
  const recross = evaluateReviewMilestoneProgress({
    completedCount: 3,
    totalSessionCards: 12,
    isSessionComplete: false,
    celebrated,
  });
  equal(recross.milestones[0].reached, true, 're-crossing relights 25% node');
  equal(recross.newlyTriggered, null, 'already-celebrated 25% does not re-trigger');

  // Crossing 50% (6/12) triggers 50%
  const halfway = evaluateReviewMilestoneProgress({
    completedCount: 6,
    totalSessionCards: 12,
    isSessionComplete: false,
    celebrated,
  });
  equal(halfway.newlyTriggered, 50, '6/12 triggers 50% milestone');

  // Session complete marks all nodes reached without firing mid-session whisper
  const done = evaluateReviewMilestoneProgress({
    completedCount: 12,
    totalSessionCards: 12,
    isSessionComplete: true,
    celebrated,
  });
  equal(done.newlyTriggered, null, 'complete session suppresses mid-session whisper');
  ok(
    done.milestones.every((m) => m.reached),
    'all milestone nodes lit on session complete'
  );
});

test('reviewMilestones: Coco choreography & 4-stage emotional evolution map cleanly across progress bands', () => {
  eq(getCocoMilestoneChoreography(25), { propId: 'sprout-right', stage: 1 });
  eq(getCocoMilestoneChoreography(50), { propId: 'tail-left', stage: 2 });
  eq(getCocoMilestoneChoreography(75), { propId: 'pencil', stage: 2 });

  equal(getCocoProgressStage(0), 1, '0% -> stage 1 sleeping');
  equal(getCocoProgressStage(24.9), 1, '24.9% -> stage 1 sleeping');
  equal(getCocoProgressStage(25), 2, '25% -> stage 2 drowsy');
  equal(getCocoProgressStage(49.9), 2, '49.9% -> stage 2 drowsy');
  equal(getCocoProgressStage(50), 3, '50% -> stage 3 focused');
  equal(getCocoProgressStage(74.9), 3, '74.9% -> stage 3 focused');
  equal(getCocoProgressStage(75), 4, '75% -> stage 4 excited');
  equal(getCocoProgressStage(99), 4, '99% -> stage 4 excited');

  equal(resolveCocoWalkerMode(false, 10), 'idle', 'stationary Coco stays calm idle');
  equal(resolveCocoWalkerMode(false, 85), 'idle', 'stationary Coco at 85% stays calm idle');
  equal(resolveCocoWalkerMode(true, 40), 'walk', 'advancing before 75% uses 6-frame walk stride');
  equal(resolveCocoWalkerMode(true, 75), 'sprint', 'advancing at >= 75% bursts into 6-frame sprint');
});

test('reviewMilestones: ReviewerProgressBar SSR renders logical positioning, whisper pill, compact mode, and zero native title', () => {
  const snap = evaluateReviewMilestoneProgress({
    completedCount: 6,
    totalSessionCards: 12,
    isSessionComplete: false,
    celebrated: new Set<ReviewMilestonePercent>([25]),
  });

  const wideHtml = renderToStaticMarkup(
    <ReviewerProgressBar
      value={6}
      max={12}
      progressPct={50}
      completedCount={6}
      totalSessionCards={12}
      color="#3076C3"
      milestones={snap.milestones}
      showMilestones
      justReachedPercent={50}
      whisperPercent={50}
      t={tZh}
    />
  );

  ok(wideHtml.includes('class="reviewer-progress"'), 'keeps native progress bar');
  ok(wideHtml.includes('value="6" max="12"'), 'progress bar fill aligns strictly with completedCount');
  ok(wideHtml.includes('inset-inline-start:calc(50% - 9px)'), 'uses logical inset-inline-start for RTL');
  ok(wideHtml.includes('data-coco-runner="true"'), 'renders animated walking Coco sprite runner at progress leading edge');
  ok(wideHtml.includes('data-coco-stage="3"'), '50% maps Coco runner to stage 3');
  ok(wideHtml.includes('data-coco-mode="walk"'), 'crossing 50% activates 6-frame walk stride');
  ok(wideHtml.includes('data-celebrating="true"'), 'hops Coco runner when crossing a milestone');
  ok(wideHtml.includes('data-milestone-percent="50"'), 'renders 50% milestone slot');
  ok(wideHtml.includes('data-just-reached="true"'), 'marks newly reached badge for single ripple');
  ok(wideHtml.includes('50% · 进度过半'), 'renders milestone whisper pill copy');
  ok(!wideHtml.includes(' title="'), 'must never emit native title attributes');

  const noCocoHtml = renderToStaticMarkup(
    <ReviewerProgressBar
      value={6}
      max={12}
      progressPct={50}
      completedCount={6}
      totalSessionCards={12}
      color="#3076C3"
      milestones={snap.milestones}
      showMilestones
      showCocoRunner={false}
      t={tZh}
    />
  );
  ok(!noCocoHtml.includes('data-coco-runner="true"'), 'hides Coco runner when illustrations are disabled');

  const completeHtml = renderToStaticMarkup(
    <ReviewerProgressBar
      value={12}
      max={12}
      progressPct={100}
      completedCount={12}
      totalSessionCards={12}
      color="#2F9461"
      milestones={snap.milestones}
      showMilestones
      isCompleteBar
      t={tZh}
    />
  );
  ok(!completeHtml.includes('reviewer-milestone-layer'), 'hides milestone dots on complete bar');
  ok(!completeHtml.includes('data-coco-runner="true"'), 'hides Coco runner on complete bar');

  const compactHtml = renderToStaticMarkup(
    <ReviewerProgressBar
      value={7}
      max={12}
      progressPct={58}
      completedCount={6}
      totalSessionCards={12}
      color="#3076C3"
      milestones={snap.milestones}
      showMilestones
      compact
      whisperPercent={50}
      t={tZh}
    />
  );
  ok(
    compactHtml.includes('reviewer-milestone-whisper-anchor--compact'),
    'compact side-dock centers whisper pill cleanly inside narrow rail'
  );

  const disabledHtml = renderToStaticMarkup(
    <ReviewerProgressBar
      value={7}
      max={12}
      progressPct={58}
      completedCount={6}
      totalSessionCards={12}
      color="#3076C3"
      milestones={snap.milestones}
      showMilestones={false}
      whisperPercent={50}
      t={tZh}
    />
  );
  ok(!disabledHtml.includes('reviewer-milestone-layer'), 'hides milestones completely when disabled');
  ok(!disabledHtml.includes('reviewer-milestone-whisper'), 'hides whisper pill when disabled');
});

test('reviewMilestones: playReviewMilestoneChime is SSR-safe and SettingsModal renders toggle', () => {
  resetReviewFeedbackAudioCache();
  setReviewFeedbackAudioVolume(0);
  playReviewMilestoneChime(25);
  setReviewFeedbackAudioVolume(60);
  playReviewMilestoneChime(50);
  playReviewMilestoneChime(75);
  resetReviewFeedbackAudioCache();

  const prev = getAppState();
  try {
    setAppState({
      settingsOpen: true,
      settingsInitialTab: 'answer',
      resolvedLang: 'zh-CN',
      showReviewMilestones: true,
    });
    const html = renderToStaticMarkup(<SettingsModal />);
    ok(html.includes('进度里程碑提示'), 'Answer settings tab renders progress milestones switch');
  } finally {
    setAppState({
      settingsOpen: prev.settingsOpen,
      settingsInitialTab: prev.settingsInitialTab,
      resolvedLang: prev.resolvedLang,
      showReviewMilestones: prev.showReviewMilestones,
    });
  }
});
