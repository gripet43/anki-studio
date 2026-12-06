import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { section, test, eq, equal, ok, doesNotMatch } from '../harness';
import {
  buildShuffledMcqOptions,
  buildWebChatAiPrompt,
  evaluateMcqSelection,
  formatMcqAnswerLetters,
  isAnchoredLastOption,
  parseMcqAnswerInput,
  parseMcqOptionsInput,
} from '../../../frontend/src/utils/mcq';
import { McqReviewCard } from '../../../frontend/src/components/reviewer/McqReviewCard';
import type { McqCardData, McqOptionItem } from '../../../frontend/src/bridge/pycmd';

section('MCQ utils & SSR rendering');

  test('parseMcqOptionsInput cleans prefixes and blank lines', () => {
    const parsed = parseMcqOptionsInput('A. First option\n\n2) Second option\n- 第三项\n');
    equal(parsed.length, 3);
    equal(parsed[0], 'First option');
    equal(parsed[1], 'Second option');
    equal(parsed[2], '第三项');
  });

  test('parseMcqAnswerInput & formatMcqAnswerLetters normalize A-Z and digits', () => {
    equal(JSON.stringify(parseMcqAnswerInput('C, A', 4)), '[0,2]');
    equal(JSON.stringify(parseMcqAnswerInput('2 4', 4)), '[1,3]');
    equal(JSON.stringify(parseMcqAnswerInput('BD', 5)), '[1,3]');
    equal(formatMcqAnswerLetters([2, 0, 2]), 'AC');
  });

  test('isAnchoredLastOption and buildShuffledMcqOptions pin bottom options deterministically', () => {
    ok(isAnchoredLastOption('以上皆是'));
    ok(isAnchoredLastOption('以上都不对'));
    ok(isAnchoredLastOption('All of the above'));
    ok(!isAnchoredLastOption('Regular choice'));

    const options: McqOptionItem[] = [
      { index: 0, html: 'Alpha', plain: 'Alpha', anchorLast: false },
      { index: 1, html: 'Beta', plain: 'Beta', anchorLast: false },
      { index: 2, html: 'Gamma', plain: 'Gamma', anchorLast: false },
      { index: 3, html: 'All of the above', plain: 'All of the above', anchorLast: true },
    ];

    const unshuffled = buildShuffledMcqOptions(options, 'card-42', false);
    equal(JSON.stringify(unshuffled.map((o) => o.index)), '[0,1,2,3]');

    const s1 = buildShuffledMcqOptions(options, 'card-42', true);
    const s2 = buildShuffledMcqOptions(options, 'card-42', true);
    equal(JSON.stringify(s1.map((o) => o.index)), JSON.stringify(s2.map((o) => o.index)));
    equal(s1[s1.length - 1].index, 3);
  });

  test('evaluateMcqSelection enforces strict multi-select and suggests calm ease', () => {
    const singleOk = evaluateMcqSelection('single', [1], [1]);
    equal(singleOk.isCorrect, true);
    equal(singleOk.recommendedEase, 3);

    const singleBad = evaluateMcqSelection('single', [0], [1]);
    equal(singleBad.isCorrect, false);
    equal(singleBad.recommendedEase, 1);

    const multiPartial = evaluateMcqSelection('multiple', [0], [0, 2]);
    equal(multiPartial.isCorrect, false);
    equal(multiPartial.recommendedEase, 1);
    equal(JSON.stringify(multiPartial.missedIndices), '[2]');
    equal(JSON.stringify(multiPartial.wrongIndices), '[]');

    const multiOver = evaluateMcqSelection('multiple', [0, 1, 2], [0, 2]);
    equal(multiOver.isCorrect, false);
    equal(JSON.stringify(multiOver.wrongIndices), '[1]');

    const multiExact = evaluateMcqSelection('multiple', [2, 0], [0, 2]);
    equal(multiExact.isCorrect, true);
    equal(multiExact.recommendedEase, 3);
  });

  test('buildWebChatAiPrompt covers zh-CN, zh-TW, and en', () => {
    ok(buildWebChatAiPrompt('zh-CN').includes('single_choice'));
    ok(buildWebChatAiPrompt('zh-TW').includes('multiple_choice'));
    ok(buildWebChatAiPrompt('en').includes('JSON'));
  });

  test('McqReviewCard renders cleanly via SSR in unsubmitted and submitted states', () => {
    const sampleMcq: McqCardData = {
      mode: 'multiple',
      questionHtml: 'Select <b>even</b> numbers:',
      options: [
        { index: 0, html: '1', plain: '1', anchorLast: false },
        { index: 1, html: '2', plain: '2', anchorLast: false },
        { index: 2, html: '4', plain: '4', anchorLast: false },
      ],
      correctIndices: [1, 2],
      explanationHtml: '2 and 4 are even.',
    };

    const htmlFront = renderToStaticMarkup(
      <McqReviewCard
        mcq={sampleMcq}
        cardKey="ssr-card-1"
        language="en"
        shuffleOptions={false}
        showShortcutHints={true}
        selectedIndices={[1]}
        submitted={false}
        onSelectOption={() => {}}
        onConfirmMultiple={() => {}}
      />
    );
    ok(htmlFront.includes('Multiple Choice'));
    ok(htmlFront.includes('Confirm Answer'));
    doesNotMatch(htmlFront, /Explanation/);

    const htmlSubmitted = renderToStaticMarkup(
      <McqReviewCard
        mcq={sampleMcq}
        cardKey="ssr-card-1"
        language="en"
        shuffleOptions={false}
        showShortcutHints={false}
        selectedIndices={[0, 1]}
        submitted={true}
        onSelectOption={() => {}}
        onConfirmMultiple={() => {}}
      />
    );
    ok(htmlSubmitted.includes('mcq-option-wrong'));
    ok(htmlSubmitted.includes('mcq-option-correct'));
    ok(htmlSubmitted.includes('mcq-option-missed'));
    ok(htmlSubmitted.includes('animate-draw-check'));
    ok(htmlSubmitted.includes('Answer: B, C'));
    ok(htmlSubmitted.includes('1 missed'));
    ok(htmlSubmitted.includes('2 and 4 are even.'));

    // Multiple-choice partial (picked only one right answer, zero wrong) shows Incomplete + Missed
    const htmlPartial = renderToStaticMarkup(
      <McqReviewCard
        mcq={sampleMcq}
        cardKey="ssr-card-1"
        language="en"
        shuffleOptions={false}
        showShortcutHints={false}
        selectedIndices={[1]}
        submitted={true}
        onSelectOption={() => {}}
        onConfirmMultiple={() => {}}
      />
    );
    ok(htmlPartial.includes('Incomplete'));
    ok(htmlPartial.includes('mcq-option-missed'));

    // Direct reveal with no selection must NEVER show "Missed"
    const htmlDirectReveal = renderToStaticMarkup(
      <McqReviewCard
        mcq={sampleMcq}
        cardKey="ssr-card-1"
        language="en"
        shuffleOptions={false}
        showShortcutHints={false}
        selectedIndices={[]}
        submitted={true}
        onSelectOption={() => {}}
        onConfirmMultiple={() => {}}
      />
    );
    ok(htmlDirectReveal.includes('Answer revealed'));
    ok(htmlDirectReveal.includes('mcq-correct-pill'));
    doesNotMatch(htmlDirectReveal, /mcq-option-missed|Missed|missed/);

    // Single-choice wrong answer must show green Correct Answer pill, NEVER Missed
    const singleMcq: McqCardData = {
      mode: 'single',
      questionHtml: '2 + 2 = ?',
      options: [
        { index: 0, html: '3', plain: '3', anchorLast: false },
        { index: 1, html: '4', plain: '4', anchorLast: false },
      ],
      correctIndices: [1],
      explanationHtml: 'Basic arithmetic.',
    };
    const htmlSingleWrong = renderToStaticMarkup(
      <McqReviewCard
        mcq={singleMcq}
        cardKey="ssr-single-1"
        language="en"
        shuffleOptions={false}
        showShortcutHints={false}
        selectedIndices={[0]}
        submitted={true}
        onSelectOption={() => {}}
        onConfirmMultiple={() => {}}
      />
    );
    ok(htmlSingleWrong.includes('mcq-option-wrong'));
    ok(htmlSingleWrong.includes('mcq-option-correct'));
    ok(htmlSingleWrong.includes('mcq-correct-pill'));
    ok(htmlSingleWrong.includes('Answer: B'));
    doesNotMatch(htmlSingleWrong, /mcq-option-missed|Missed|missed/);
  });

  test('Issue #14: parseMcqAnswerInput parses 2||4||5, Answer: B C, full-width Ａ、Ｃ, and compact 245', () => {
    eq(parseMcqAnswerInput('2||4||5', 5), [1, 3, 4]);
    eq(parseMcqAnswerInput('Answer: B, C', 5), [1, 2]);
    eq(parseMcqAnswerInput('正确答案：Ａ、Ｃ、Ｅ', 5), [0, 2, 4]);
    eq(parseMcqAnswerInput('245', 5), [1, 3, 4]);
  });
