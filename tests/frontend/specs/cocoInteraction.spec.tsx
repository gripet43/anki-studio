import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test, equal, ok } from '../harness';
import {
  COCO_BOOK_DIZZY_DURATION_MS,
  COCO_BOOK_DIZZY_THRESHOLD_MS,
  COCO_PROP_MIN_BEAT_MS,
  COCO_PROP_STAGE3_GUARD_MS,
  COCO_PROP_STAGE_DURATIONS_MS,
  COCO_PROP_STREAK_WINDOW_MS,
  buildCocoPropKeyframes,
  createCocoPropState,
  shouldTriggerBookDizzy,
  stepCocoProp,
} from '../../../frontend/src/utils/cocoInteraction';
import {
  CelebrationIllustration,
  GreetingVignette,
  ReviewerCornerDecor,
} from '../../../frontend/src/components/common/ThemeIllustrations';

test('cocoInteraction: consecutive taps advance stages 1 -> 2 -> 3 -> 1 with minimum beat & stage 3 payoff guard', () => {
  const state = createCocoPropState();

  const r1 = stepCocoProp(state, 'tail-right', 1000);
  equal(r1.accepted, true, 'tap 1 accepted');
  equal(r1.stage, 1, 'tap 1 starts at stage 1');

  // Rapid click inside minimum playback beat is ignored so animation never freezes on frame 1
  const spam = stepCocoProp(state, 'tail-right', 1000 + COCO_PROP_MIN_BEAT_MS - 30);
  equal(spam.accepted, false, 'rapid click inside min beat rejected');
  equal(spam.stage, 1, 'stage unchanged');

  // Sibling prop remains completely independent
  const sibling = stepCocoProp(state, 'sprout-right', 1100);
  equal(sibling.accepted, true, 'sibling prop independent');
  equal(sibling.stage, 1, 'sibling starts at stage 1');

  // Consecutive taps within streak window progress 2 -> 3
  const r2 = stepCocoProp(state, 'tail-right', 1500);
  equal(r2.accepted, true, 'tap 2 accepted');
  equal(r2.stage, 2, 'tap 2 advances to stage 2');

  const r3 = stepCocoProp(state, 'tail-right', 2000);
  equal(r3.accepted, true, 'tap 3 accepted');
  equal(r3.stage, 3, 'tap 3 advances to stage 3 (hide & peek)');

  // Stage 3 theatrical hide-and-peek is protected against accidental immediate cancellation
  const earlyCancel = stepCocoProp(state, 'tail-right', 2000 + COCO_PROP_STAGE3_GUARD_MS - 100);
  equal(earlyCancel.accepted, false, 'stage 3 payoff protected during guard window');

  const r4 = stepCocoProp(state, 'tail-right', 2000 + COCO_PROP_STAGE3_GUARD_MS + 50);
  equal(r4.accepted, true, 'tap after stage 3 guard accepted');
  equal(r4.stage, 1, 'cycles cleanly back to stage 1');
});

test('cocoInteraction: streak resets cleanly to stage 1 after idle window', () => {
  const state = createCocoPropState();
  stepCocoProp(state, 'pencil', 1000);
  const r2 = stepCocoProp(state, 'pencil', 1450);
  equal(r2.stage, 2, 'reached stage 2');

  const afterIdle = stepCocoProp(state, 'pencil', 1450 + COCO_PROP_STREAK_WINDOW_MS + 100);
  equal(afterIdle.accepted, true, 'tap after idle accepted');
  equal(afterIdle.stage, 1, 'stage resets to 1 after streak window');
});

test('cocoInteraction: physics sampler emits dense smooth GPU keyframes and blends live mid-flight transform', () => {
  const bundle = buildCocoPropKeyframes('tail-left', 2, 'matrix(0.99, -0.1, 0.1, 0.99, 0, 0)');
  ok(bundle.primary.length >= 25, 'high-density physics frames for 60/120Hz smoothness');
  equal(
    bundle.primary[0].transform,
    'matrix(0.99, -0.1, 0.1, 0.99, 0, 0)',
    'frame 0 preserves live mid-flight transform for seamless interruption'
  );
  ok(
    String(bundle.primary[bundle.primary.length - 1].transform).includes('translate3d('),
    'final frame uses GPU translate3d'
  );

  const teaS3 = buildCocoPropKeyframes('tea', 3);
  ok(Boolean(teaS3.secondary && teaS3.secondary.length >= 20), 'tea stage 3 drives hand-drawn stars layer');

  ok(Boolean(bundle.secondary && bundle.secondary.length >= 25), 'tail-left coordinates Coco head tilt/nuzzle');
  ok(Boolean(bundle.tertiary && bundle.tertiary.length >= 25), 'tail-left coordinates Coco open eyes');
  ok(Boolean(bundle.eyesHappy && bundle.eyesHappy.length >= 25), 'tail-left stage 2 cross-fades to happy crescent eyes');
  ok(
    (bundle.tertiary || []).every((f) => !String(f.transform || '').includes('scale(')),
    'open eyes never use scaleY around shared midpoint (prevents asymmetric vertical drift)'
  );
  const tailLeftS3 = buildCocoPropKeyframes('tail-left', 3);
  ok(Boolean(tailLeftS3.eyesClosed && tailLeftS3.eyesClosed.length >= 40), 'tail-left stage 3 drives sleepy nod-off eyelids');

  const pencilS2 = buildCocoPropKeyframes('pencil', 2);
  ok(
    Boolean(pencilS2.secondary && pencilS2.tertiary && pencilS2.eyesClosed && pencilS2.quaternary),
    'pencil tap coordinates Coco head/eyes/eyelids/tail reaction'
  );
});

test('cocoInteraction: every prop defines all 3 stage durations within sensible bounds', () => {
  const keys = Object.keys(COCO_PROP_STAGE_DURATIONS_MS) as Array<
    keyof typeof COCO_PROP_STAGE_DURATIONS_MS
  >;
  ok(keys.length >= 9, 'all 9 per-illustration props registered');
  for (const key of keys) {
    for (const stage of [1, 2, 3] as const) {
      const dur = COCO_PROP_STAGE_DURATIONS_MS[key][stage];
      ok(dur >= 500 && dur <= 2500, `prop ${key} stage ${stage} duration (${dur}ms) in bounds`);
    }
  }
});

test('cocoInteraction: GreetingVignette renders GPU motion wrappers without foreign SVGs', () => {
  const normalHtml = renderToStaticMarkup(
    <GreetingVignette accentColor="indigo" enabled />
  );
  ok(normalHtml.includes('coco-prop-motion--greeting-hourglass'), 'hourglass motion wrapper rendered');
  ok(normalHtml.includes('coco-prop-motion--greeting-sprout'), 'sprout motion wrapper rendered');
  ok(normalHtml.includes('data-coco-interactive="greeting-book"'), 'book hotspot rendered');
  ok(!normalHtml.includes('<svg'), 'zero foreign vector SVG particles');

  const doneHtml = renderToStaticMarkup(
    <GreetingVignette accentColor="indigo" enabled allDone />
  );
  ok(doneHtml.includes('coco-prop-motion--done-steam'), 'tea steam motion wrapper rendered');
  ok(doneHtml.includes('coco-prop-motion--done-stars'), 'tea stars motion wrapper rendered');
  ok(!doneHtml.includes('<svg'), 'zero foreign vector SVG particles in done desk');
});

test('cocoInteraction: ReviewerCornerDecor renders clipped right-tail motion wrapper and suppresses when scratchpad is open', () => {
  const openHtml = renderToStaticMarkup(
    <ReviewerCornerDecor accentColor="indigo" enabled />
  );
  ok(openHtml.includes('coco-prop-motion--left-cat'), 'left seamless cat motion wrapper rendered');
  ok(openHtml.includes('coco-prop-motion--left-eyes'), 'left eyes motion wrapper rendered');
  ok(openHtml.includes('coco-prop-motion--left-eyes-closed'), 'left closed eyelids motion wrapper rendered');
  ok(openHtml.includes('coco-prop-motion--left-eyes-happy'), 'left happy crescent eyes motion wrapper rendered');
  ok(openHtml.includes('coco-prop-motion--left-tail'), 'left tail motion wrapper rendered');
  ok(openHtml.includes('coco-prop-motion--left-pencil'), 'left pencil motion wrapper rendered');
  ok(openHtml.includes('coco-prop-motion--right-sprout'), 'right sprout motion wrapper rendered');
  ok(openHtml.includes('coco-tail-right-clip'), 'right fluffy tail clipped behind book stack');
  ok(openHtml.includes('coco-prop-motion--right-tail'), 'right tail motion wrapper rendered');
  ok(!openHtml.includes('<svg'), 'zero foreign vector SVG particles in corner decor');

  const suppressedHtml = renderToStaticMarkup(
    <ReviewerCornerDecor accentColor="indigo" enabled scratchpadOpen />
  );
  ok(
    !suppressedHtml.includes('data-coco-interactive='),
    'hotspots are removed when scratchpad overlay is open'
  );
});

test('cocoInteraction: CelebrationIllustration renders WAAPI motion wrappers only when animated', () => {
  const staticHtml = renderToStaticMarkup(
    <CelebrationIllustration accentColor="indigo" enabled animated={false} />
  );
  ok(!staticHtml.includes('data-coco-interactive="celebration"'), 'static celebration stays non-interactive');

  const animatedHtml = renderToStaticMarkup(
    <CelebrationIllustration accentColor="indigo" enabled animated />
  );
  ok(animatedHtml.includes('data-coco-interactive="celebration"'), 'animated celebration is clickable');
  ok(animatedHtml.includes('coco-prop-motion--celebration-hero'), 'hero motion wrapper present');
  ok(animatedHtml.includes('coco-prop-motion--celebration-stars'), 'stars motion wrappers present');
  ok(!animatedHtml.includes('<svg'), 'zero foreign vector SVG particles in celebration');
});

test('cocoInteraction: continuous book flipping triggers dizzy state at 3s threshold', () => {
  equal(COCO_BOOK_DIZZY_THRESHOLD_MS, 3000, 'dizzy threshold is 3 seconds');
  ok(COCO_BOOK_DIZZY_DURATION_MS >= 2500 && COCO_BOOK_DIZZY_DURATION_MS <= 5000, 'dizzy recovery duration in sensible bounds');
  equal(shouldTriggerBookDizzy(null, 10000), false, 'not dizzy when not flipping');
  equal(shouldTriggerBookDizzy(1000, 3999), false, 'not dizzy before 3 seconds');
  equal(shouldTriggerBookDizzy(1000, 4000), true, 'triggers dizzy at 3 seconds of continuous flipping');
});
