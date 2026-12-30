import type { TranslationKey } from '../i18n/translations';
import type { WhatsNewIllustrationVariant } from '../components/common/ThemeIllustrations';

export const CURRENT_WHATS_NEW_ID = '1.11-highlights';
export const WHATS_NEW_DISPLAY_VERSION = '1.11';
export const WHATS_NEW_SETTLE_MS = 650;

export type WhatsNewSlideId =
  | 'card_paper_texture'
  | 'native_dialogs_compat'
  | 'easy_days_scheduling'
  | 'multi_goal_peak';

export interface WhatsNewSlide {
  id: WhatsNewSlideId;
  illustration: WhatsNewIllustrationVariant;
  titleKey: TranslationKey;
  descKey: TranslationKey;
  whereKey?: TranslationKey;
  chipKeys?: readonly TranslationKey[];
}

export const WHATS_NEW_SLIDES: readonly WhatsNewSlide[] = [
  {
    id: 'card_paper_texture',
    illustration: 'paper_style',
    titleKey: 'whatsNewSlide1Title',
    descKey: 'whatsNewSlide1Desc',
    whereKey: 'whatsNewSlide1Where',
  },
  {
    id: 'native_dialogs_compat',
    illustration: 'native_dialogs',
    titleKey: 'whatsNewSlide2Title',
    descKey: 'whatsNewSlide2Desc',
    whereKey: 'whatsNewSlide2Where',
  },
  {
    id: 'easy_days_scheduling',
    illustration: 'easy_days',
    titleKey: 'whatsNewSlide3Title',
    descKey: 'whatsNewSlide3Desc',
    whereKey: 'whatsNewSlide3Where',
  },
  {
    id: 'multi_goal_peak',
    illustration: 'goals_peak',
    titleKey: 'whatsNewSlide4Title',
    descKey: 'whatsNewSlide4Desc',
    whereKey: 'whatsNewSlide4Where',
  },
] as const;

export function normalizeWhatsNewId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 64);
}

export interface WhatsNewAutoOpenCheck {
  lastSeenId: string;
  currentId?: string;
  hydrated: boolean;
  isInitialSyncing: boolean;
  syncing: boolean;
  activeTab: string;
  inReviewMode: boolean;
  zenMode: boolean;
  isBusyOrOverlayOpen: boolean;
  hasShownThisSession: boolean;
  onboardingPendingOrShown?: boolean;
}

/**
 * Pure SSR-safe gate for automatically presenting the What's New showcase once
 * per release highlights ID after Dashboard initial sync has settled.
 */
export function shouldAutoOpenWhatsNew(opts: WhatsNewAutoOpenCheck): boolean {
  if (!opts.hydrated || opts.hasShownThisSession || opts.onboardingPendingOrShown) return false;
  if (opts.isInitialSyncing || opts.syncing) return false;
  if (opts.activeTab !== 'dashboard') return false;
  if (opts.inReviewMode || opts.zenMode || opts.isBusyOrOverlayOpen) return false;
  const targetId = opts.currentId ?? CURRENT_WHATS_NEW_ID;
  return normalizeWhatsNewId(opts.lastSeenId) !== targetId;
}
