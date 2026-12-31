import type { TranslationKey } from '../i18n/translations';

export type GuideAnchorId =
  | 'settings.maintenance.initMcq'
  | 'settings.answer.mcqShuffle'
  | 'settings.answer.buttons'
  | 'settings.answer.dock'
  | 'settings.answer.swipe'
  | 'settings.appearance.accent'
  | 'settings.appearance.illustrations'
  | 'settings.native.switch'
  | 'decks.firstRow.suspend'
  | 'library.multiSelectBtn'
  | 'stats.shareBtn'
  | 'quickAdd.noteType'
  | 'cmdk.input'
  | 'goals.formInput'
  | 'vacation.panel'
  | 'rescue.panel'
  | 'reviewer.scratchpadBtn'
  | 'reviewer.editBtn'
  | 'reviewer.moreMenuBtn';

export type GuidePrepareAction =
  | 'open_settings_maintenance'
  | 'open_settings_answer'
  | 'open_settings_appearance'
  | 'open_settings_native'
  | 'open_decks'
  | 'open_library'
  | 'open_stats'
  | 'open_quick_add'
  | 'open_cmdk'
  | 'open_goals_create'
  | 'open_vacation'
  | 'open_rescue'
  | 'toggle_zen';

export type ReviewerHintId = 'scratchpad' | 'snooze' | 'native_editor';

export interface GuideTourStep {
  anchor: GuideAnchorId;
  titleKey: TranslationKey;
  bodyKey: TranslationKey;
  fallbackBodyKey?: TranslationKey;
  prepare?: GuidePrepareAction;
  /** Clicking the highlighted real control advances the tour (default: true). */
  advanceOnAnchorClick?: boolean;
}

export interface ActiveGuideTour {
  tourId: string;
  stepIndex: number;
  steps: readonly GuideTourStep[];
}

export const GUIDE_TOURS: Record<string, readonly GuideTourStep[]> = {
  mcq: [
    {
      anchor: 'quickAdd.noteType',
      titleKey: 'guideTourMcqStep1Title',
      bodyKey: 'guideTourMcqStep1Body',
      prepare: 'open_quick_add',
      advanceOnAnchorClick: false,
    },
    {
      anchor: 'settings.answer.mcqShuffle',
      titleKey: 'guideTourMcqStep2Title',
      bodyKey: 'guideTourMcqStep2Body',
      prepare: 'open_settings_answer',
      advanceOnAnchorClick: false,
    },
  ],
  appearance_illustrations: [
    {
      anchor: 'settings.appearance.accent',
      titleKey: 'guideTourAppearanceStep1Title',
      bodyKey: 'guideTourAppearanceStep1Body',
      prepare: 'open_settings_appearance',
      advanceOnAnchorClick: false,
    },
    {
      anchor: 'settings.appearance.illustrations',
      titleKey: 'guideTourAppearanceStep2Title',
      bodyKey: 'guideTourAppearanceStep2Body',
      prepare: 'open_settings_appearance',
      advanceOnAnchorClick: false,
    },
  ],
  deck_batch_suspend: [
    {
      anchor: 'decks.firstRow.suspend',
      titleKey: 'guideTourDeckSuspendStep1Title',
      bodyKey: 'guideTourDeckSuspendStep1Body',
      fallbackBodyKey: 'guideTourDeckSuspendFallback',
      prepare: 'open_decks',
      advanceOnAnchorClick: true,
    },
  ],
  library_batch: [
    {
      anchor: 'library.multiSelectBtn',
      titleKey: 'guideTourLibraryBatchStep1Title',
      bodyKey: 'guideTourLibraryBatchStep1Body',
      prepare: 'open_library',
      advanceOnAnchorClick: true,
    },
  ],
  global_search: [
    {
      anchor: 'cmdk.input',
      titleKey: 'guideTourSearchStep1Title',
      bodyKey: 'guideTourSearchStep1Body',
      prepare: 'open_cmdk',
      advanceOnAnchorClick: false,
    },
  ],
  quick_add: [
    {
      anchor: 'quickAdd.noteType',
      titleKey: 'guideTourQuickAddStep1Title',
      bodyKey: 'guideTourQuickAddStep1Body',
      prepare: 'open_quick_add',
      advanceOnAnchorClick: false,
    },
  ],
  countdown: [
    {
      anchor: 'goals.formInput',
      titleKey: 'guideTourCountdownStep1Title',
      bodyKey: 'guideTourCountdownStep1Body',
      prepare: 'open_goals_create',
      advanceOnAnchorClick: false,
    },
  ],
  vacation: [
    {
      anchor: 'vacation.panel',
      titleKey: 'guideTourVacationStep1Title',
      bodyKey: 'guideTourVacationStep1Body',
      prepare: 'open_vacation',
      advanceOnAnchorClick: false,
    },
  ],
  rescue: [
    {
      anchor: 'rescue.panel',
      titleKey: 'guideTourRescueStep1Title',
      bodyKey: 'guideTourRescueStep1Body',
      prepare: 'open_rescue',
      advanceOnAnchorClick: false,
    },
  ],
  stats_share: [
    {
      anchor: 'stats.shareBtn',
      titleKey: 'guideTourStatsStep1Title',
      bodyKey: 'guideTourStatsStep1Body',
      prepare: 'open_stats',
      advanceOnAnchorClick: true,
    },
  ],
  layout_gestures: [
    {
      anchor: 'settings.answer.buttons',
      titleKey: 'guideTourLayoutStep1Title',
      bodyKey: 'guideTourLayoutStep1Body',
      prepare: 'open_settings_answer',
      advanceOnAnchorClick: false,
    },
    {
      anchor: 'settings.answer.dock',
      titleKey: 'guideTourLayoutStep2Title',
      bodyKey: 'guideTourLayoutStep2Body',
      prepare: 'open_settings_answer',
      advanceOnAnchorClick: false,
    },
    {
      anchor: 'settings.answer.swipe',
      titleKey: 'guideTourLayoutStep3Title',
      bodyKey: 'guideTourLayoutStep3Body',
      prepare: 'open_settings_answer',
      advanceOnAnchorClick: false,
    },
  ],
  native_switch: [
    {
      anchor: 'settings.native.switch',
      titleKey: 'guideTourNativeStep1Title',
      bodyKey: 'guideTourNativeStep1Body',
      prepare: 'open_settings_native',
      advanceOnAnchorClick: false,
    },
  ],
};

export const REVIEWER_HINT_TOURS: Record<ReviewerHintId, GuideTourStep> = {
  scratchpad: {
    anchor: 'reviewer.scratchpadBtn',
    titleKey: 'guideTourScratchpadStep1Title',
    bodyKey: 'guideTourScratchpadStep1Body',
    advanceOnAnchorClick: true,
  },
  snooze: {
    anchor: 'reviewer.moreMenuBtn',
    titleKey: 'guideTourSnoozeStep1Title',
    bodyKey: 'guideTourSnoozeStep1Body',
    advanceOnAnchorClick: true,
  },
  native_editor: {
    anchor: 'reviewer.editBtn',
    titleKey: 'guideTourNativeEditorStep1Title',
    bodyKey: 'guideTourNativeEditorStep1Body',
    advanceOnAnchorClick: true,
  },
};

export function collectAllTourAnchors(): GuideAnchorId[] {
  const seen = new Set<GuideAnchorId>();
  for (const steps of Object.values(GUIDE_TOURS)) {
    for (const s of steps) seen.add(s.anchor);
  }
  for (const s of Object.values(REVIEWER_HINT_TOURS)) {
    seen.add(s.anchor);
  }
  return Array.from(seen);
}
