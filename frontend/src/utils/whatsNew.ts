import type { TranslationKey } from '../i18n/translations';
import type { WhatsNewIllustrationVariant } from '../components/common/ThemeIllustrations';

export const CURRENT_WHATS_NEW_ID = '1.8-highlights';
export const WHATS_NEW_DISPLAY_VERSION = '1.8';
export const WHATS_NEW_SETTLE_MS = 650;

export type WhatsNewSlideId = 'countdown' | 'custom_study' | 'zen' | 'study_flow';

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
    id: 'countdown',
    illustration: 'countdown',
    titleKey: 'whatsNewSlide1Title',
    descKey: 'whatsNewSlide1Desc',
    whereKey: 'whatsNewSlide1Where',
  },
  {
    id: 'custom_study',
    illustration: 'custom_study',
    titleKey: 'whatsNewSlide2Title',
    descKey: 'whatsNewSlide2Desc',
    whereKey: 'whatsNewSlide2Where',
  },
  {
    id: 'zen',
    illustration: 'zen',
    titleKey: 'whatsNewSlide3Title',
    descKey: 'whatsNewSlide3Desc',
    whereKey: 'whatsNewSlide3Where',
  },
  {
    id: 'study_flow',
    illustration: 'study_flow',
    titleKey: 'whatsNewSlide4Title',
    descKey: 'whatsNewSlide4Desc',
    chipKeys: [
      'whatsNewSlide4Chip1',
      'whatsNewSlide4Chip3',
    ],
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
