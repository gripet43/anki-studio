// ============================================================================
// StudioDatePicker — Calendar Math, Bounds, Locale Formatting & Qt6 Crash Guard
// ============================================================================

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { eq, equal, ok, section, test } from '../harness';
import { StudioDatePicker } from '../../../frontend/src/components/common/StudioDatePicker';
import { getAppState, setAppState } from '../../../frontend/src/stores/useAppStore';
import {
  buildCalendarMonthCells,
  formatPickerDisplayDate,
  getFirstDayOfWeek,
  getPickerMonthLabels,
  getPickerWeekdayLabels,
  isDateOutOfBounds,
  parseIsoDateParts,
  shiftCalendarMonth,
  shiftIsoDateByDays,
} from '../../../frontend/src/utils/datePicker';

section('date picker · calendar math, bounds & Qt6 crash-free SSR');

test('parseIsoDateParts validates real calendar dates including leap years', () => {
  eq(parseIsoDateParts('2026-11-25'), { year: 2026, month: 11, day: 25 });
  eq(parseIsoDateParts('2028-02-29'), { year: 2028, month: 2, day: 29 });
  equal(parseIsoDateParts('2026-02-29'), null, 'non-leap Feb 29 rejected');
  equal(parseIsoDateParts('2026-04-31'), null, 'April 31 rejected');
  equal(parseIsoDateParts('invalid'), null);
  equal(parseIsoDateParts(''), null);
});

test('shiftCalendarMonth and shiftIsoDateByDays cross year boundaries cleanly', () => {
  eq(shiftCalendarMonth(2026, 12, 1), { year: 2027, month: 1 });
  eq(shiftCalendarMonth(2026, 1, -1), { year: 2025, month: 12 });
  equal(shiftIsoDateByDays('2026-12-31', 1), '2027-01-01');
  equal(shiftIsoDateByDays('2027-01-01', -1), '2026-12-31');
  equal(shiftIsoDateByDays('2028-02-28', 1), '2028-02-29');
});

test('buildCalendarMonthCells always emits 42 cells with accurate weekday alignment and min/max bounds', () => {
  // 2026-11-01 is a Sunday (UTC day 0).
  // Monday-start (zh-CN): 6 leading October days (Oct 26..31), 30 Nov days, 6 trailing Dec days.
  const zhCells = buildCalendarMonthCells(2026, 11, {
    firstDayOfWeek: getFirstDayOfWeek('zh-CN'),
    selectedIso: '2026-11-25',
    todayIso: '2026-11-23',
    minIso: '2026-11-23',
  });
  equal(zhCells.length, 42);
  equal(zhCells[0].iso, '2026-10-26');
  equal(zhCells[0].inCurrentMonth, false);
  equal(zhCells[0].disabled, true);
  equal(zhCells[6].iso, '2026-11-01');
  equal(zhCells[6].inCurrentMonth, true);
  equal(zhCells[6].disabled, true);

  const todayCell = zhCells.find((c) => c.iso === '2026-11-23');
  ok(Boolean(todayCell && todayCell.isToday && !todayCell.disabled), 'today at min is enabled');

  const selectedCell = zhCells.find((c) => c.iso === '2026-11-25');
  ok(Boolean(selectedCell && selectedCell.isSelected && !selectedCell.disabled));

  // Sunday-start (en): 0 leading days when month starts on Sunday
  const enCells = buildCalendarMonthCells(2026, 11, {
    firstDayOfWeek: getFirstDayOfWeek('en'),
    minIso: '2026-11-10',
    maxIso: '2026-11-20',
  });
  equal(enCells.length, 42);
  equal(enCells[0].iso, '2026-11-01');
  equal(enCells[0].inCurrentMonth, true);
  equal(isDateOutOfBounds('2026-11-09', '2026-11-10', '2026-11-20'), true);
  equal(isDateOutOfBounds('2026-11-15', '2026-11-10', '2026-11-20'), false);
  equal(isDateOutOfBounds('2026-11-21', '2026-11-10', '2026-11-20'), true);
});

test('weekday, month, and display formatting return non-empty localized labels', () => {
  equal(getPickerWeekdayLabels('zh-CN', 1).length, 7);
  equal(getPickerWeekdayLabels('en', 0).length, 7);
  equal(getPickerWeekdayLabels('ar', 0).length, 7);
  equal(getPickerMonthLabels('zh-CN').length, 12);
  equal(getPickerMonthLabels('en').length, 12);
  ok(formatPickerDisplayDate('2026-12-25', 'zh-CN').includes('2026'));
  ok(formatPickerDisplayDate('2026-12-25', 'en').includes('2026'));
});

test('StudioDatePicker SSR avoids native date input and table/gridcell roles', () => {
  const prev = getAppState();
  try {
    setAppState({ resolvedLang: 'zh-CN' });
    const html = renderToStaticMarkup(
      React.createElement(StudioDatePicker, {
        id: 'goal-date-test',
        name: 'target_date',
        value: '2026-12-25',
        min: '2026-11-25',
        todayIso: '2026-11-25',
        onChange: () => {},
      })
    );
    ok(html.includes('ui-datepicker-trigger'), 'renders custom trigger button');
    ok(html.includes('data-min="2026-11-25"'), 'exposes data-min attribute');
    ok(html.includes('data-value="2026-12-25"'), 'exposes data-value attribute');
    ok(html.includes('2026'), 'displays formatted date');
    ok(!html.includes('type="date"'), 'must never render native <input type="date">');
    ok(!html.includes('<table'), 'must never render <table>');
    ok(!html.includes('role="grid"'), 'must never render role="grid"');
    ok(!html.includes('role="gridcell"'), 'must never render role="gridcell"');
  } finally {
    setAppState(prev);
  }
});
