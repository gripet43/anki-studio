// ============================================================================
// Frontend unit tests for native Anki Easy Days preview & modal integration.
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { section, test, equal, ok } from '../harness';
import {
  estimateRescuePreview,
  jsDateToAnkiWeekday,
  summarizeVacationEasyDaysPreview,
} from '../../../frontend/src/utils/easyDaysPreview';
import { formatWeekdayShort } from '../../../frontend/src/i18n/translations';
import { appActions, useAppStore } from '../../../frontend/src/stores/useAppStore';
import { IcuRescueModal } from '../../../frontend/src/components/vacation/IcuRescueModal';
import { VacationModal } from '../../../frontend/src/components/vacation/VacationModal';

section('easyDaysPreview — pure estimation & weekday helpers', () => {
  test('jsDateToAnkiWeekday maps Monday=0 through Sunday=6', () => {
    equal(jsDateToAnkiWeekday(new Date(2026, 0, 5)), 0); // Mon
    equal(jsDateToAnkiWeekday(new Date(2026, 0, 10)), 5); // Sat
    equal(jsDateToAnkiWeekday(new Date(2026, 0, 11)), 6); // Sun
  });

  test('formatWeekdayShort works across zh-CN, zh-TW, en, ja, ar under SSR', () => {
    equal(formatWeekdayShort(0, 'zh-CN'), '周一');
    equal(formatWeekdayShort(6, 'zh-CN'), '周日');
    equal(formatWeekdayShort(6, 'zh-TW'), '週日');
    equal(formatWeekdayShort(6, 'en'), 'Sun');
    ok(formatWeekdayShort(6, 'ja').length > 0, 'ja weekday non-empty');
    ok(formatWeekdayShort(6, 'ar').length > 0, 'ar weekday non-empty');
  });

  test('estimateRescuePreview amortize skips Minimum and weights Reduced', () => {
    // 2026-01-05 is Mon; 7 days -> 5 normal (1.0) + 1 Sat (0.5) + 1 Sun (0.0) = totalWeight 5.5
    const preview = estimateRescuePreview({
      totalDue: 110,
      mode: 'amortize',
      days: 7,
      logicalDateIso: '2026-01-05',
      easyDays: {
        enabled: true,
        hasMinimumDays: true,
        hasReducedDays: true,
        minimumWeekdays: [6],
        reducedWeekdays: [5],
        presetCount: 1,
        mixedPresets: false,
        effectiveWeights: [1, 1, 1, 1, 1, 0.5, 0],
      },
      respectEasyDays: true,
    });
    equal(preview.skippedMinDays, 1);
    equal(preview.activeStudyDays, 6);
    equal(preview.perDayEstimate, 20);
    equal(preview.shiftAdjustedFromRestDay, false);
  });

  test('estimateRescuePreview shift advances when target day is a Minimum rest day', () => {
    // 2026-01-08 is Thu; +3 -> Sun (0.0) -> advances to Mon (+4)
    const preview = estimateRescuePreview({
      totalDue: 40,
      mode: 'shift',
      days: 3,
      logicalDateIso: '2026-01-08',
      easyDays: {
        enabled: true,
        hasMinimumDays: true,
        hasReducedDays: false,
        minimumWeekdays: [6],
        reducedWeekdays: [],
        presetCount: 1,
        mixedPresets: false,
        effectiveWeights: [1, 1, 1, 1, 1, 1, 0],
      },
      respectEasyDays: true,
    });
    equal(preview.effectiveShiftDays, 4);
    equal(preview.shiftAdjustedFromRestDay, true);
    equal(preview.skippedMinDays, 1);
  });

  test('summarizeVacationEasyDaysPreview hides toggle when shiftReviewCards is false or no Minimum days', () => {
    const res1 = summarizeVacationEasyDaysPreview({
      days: 3,
      logicalDateIso: '2026-01-08',
      easyDays: {
        enabled: true,
        hasMinimumDays: false,
        hasReducedDays: true,
        minimumWeekdays: [],
        reducedWeekdays: [5],
        presetCount: 1,
        mixedPresets: false,
        effectiveWeights: [1, 1, 1, 1, 1, 0.5, 1],
      },
      shiftReviewCards: true,
      respectEasyDays: true,
    });
    equal(res1.showToggle, false);

    const res2 = summarizeVacationEasyDaysPreview({
      days: 3,
      logicalDateIso: '2026-01-08',
      easyDays: {
        enabled: true,
        hasMinimumDays: true,
        hasReducedDays: false,
        minimumWeekdays: [6],
        reducedWeekdays: [],
        presetCount: 1,
        mixedPresets: false,
        effectiveWeights: [1, 1, 1, 1, 1, 1, 0],
      },
      shiftReviewCards: true,
      respectEasyDays: true,
    });
    equal(res2.showToggle, true);
    equal(res2.returnDayIsMinimum, true);
    equal(res2.isNonMultipleOfSeven, true);
  });

  test('IcuRescueModal & VacationModal SSR smoke without native title=', () => {
    // Keep modals closed in default state so static markup is clean and doesn't mutate global state
    const htmlIcu = renderToStaticMarkup(React.createElement(IcuRescueModal));
    const htmlVac = renderToStaticMarkup(React.createElement(VacationModal));
    ok(!htmlIcu.includes(' title='), 'IcuRescueModal must not emit native title=');
    ok(!htmlVac.includes(' title='), 'VacationModal must not emit native title=');
    ok(typeof appActions.rescueBacklog === 'function', 'rescueBacklog action exists');
    ok(typeof useAppStore === 'function', 'useAppStore hook exists');
  });
});
