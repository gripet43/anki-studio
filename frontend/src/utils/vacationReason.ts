// ============================================================================
// Pure SSR-safe localization helper for Vacation Mode preset reasons
// ============================================================================

export const VACATION_REASON_PRESETS: ReadonlyArray<{ raw: string; labelKey: string }> = [
  { raw: '身心休整', labelKey: 'vacationReasonRest' },
  { raw: '临时值班', labelKey: 'vacationReasonShift' },
  { raw: '差旅出行', labelKey: 'vacationReasonTrip' },
  { raw: '备考冲刺', labelKey: 'vacationReasonExam' },
];

export function localizeVacationReason(
  rawReason: string | undefined | null,
  t: (key: any) => string
): string {
  const trimmed = typeof rawReason === 'string' ? rawReason.trim() : '';
  if (!trimmed) {
    return t('vacationReasonRest');
  }
  const matched = VACATION_REASON_PRESETS.find((r) => r.raw === trimmed);
  if (matched) {
    return t(matched.labelKey);
  }
  return trimmed;
}
