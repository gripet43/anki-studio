import type { TranslationKey } from '../i18n/translations';

export const CURRENT_ONBOARDING_ID = 'v1';
export const ONBOARDING_PENDING_ID = 'pending';
export const ONBOARDING_LEGACY_ID = 'legacy';
/** Open cleanly right after initial sync settles so fresh installs land directly in the welcome canvas. */
export const ONBOARDING_SETTLE_MS = 180;

export type OnboardingSlideId = 'welcome' | 'atmosphere' | 'rhythm' | 'zen' | 'toolbox';

export interface OnboardingSlide {
  id: OnboardingSlideId;
  titleKey: TranslationKey;
  descKey: TranslationKey;
}

export const ONBOARDING_SLIDES: readonly OnboardingSlide[] = [
  {
    id: 'welcome',
    titleKey: 'onboardingBadge',
    descKey: 'onboardingWelcomeDesc',
  },
  {
    id: 'atmosphere',
    titleKey: 'onboardingStep1Title',
    descKey: 'onboardingStep1Desc',
  },
  {
    id: 'rhythm',
    titleKey: 'onboardingStep2Title',
    descKey: 'onboardingStep2Desc',
  },
  {
    id: 'zen',
    titleKey: 'onboardingStep3Title',
    descKey: 'onboardingStep3Desc',
  },
  {
    id: 'toolbox',
    titleKey: 'onboardingStep4Title',
    descKey: 'onboardingStep4Desc',
  },
] as const;

export type OnboardingFinishMode = 'study' | 'explore' | 'empty';

/**
 * Resolves the tailored finish action based on the user's real collection state:
 * - `'empty'`: fresh collection with 0 cards -> import `.apkg` or create first card
 * - `'study'`: pending due/new cards today -> jump straight into review or explore
 * - `'explore'`: has cards, today's queue is already clear -> enter workspace
 */
export function resolveOnboardingFinishMode(
  totalCollectionCards: number,
  todayPendingCount: number
): OnboardingFinishMode {
  if (Math.max(0, totalCollectionCards) === 0) return 'empty';
  if (Math.max(0, todayPendingCount) > 0) return 'study';
  return 'explore';
}

export function normalizeOnboardingId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 64);
}

/**
 * Any non-empty onboarding ID other than `'pending'` (`'v1'`, `'legacy'`, or future versions)
 * counts as completed and will not auto-open the onboarding welcome screen.
 */
export function isOnboardingCompleted(rawId: unknown): boolean {
  const norm = normalizeOnboardingId(rawId);
  return Boolean(norm) && norm !== ONBOARDING_PENDING_ID;
}

export interface OnboardingAutoOpenCheck {
  completedId: unknown;
  hydrated: boolean;
  isInitialSyncing: boolean;
  syncing: boolean;
  activeTab: string;
  inReviewMode: boolean;
  zenMode: boolean;
  isBusyOrOverlayOpen: boolean;
  hasShownThisSession: boolean;
}

/**
 * Pure SSR-safe gate for presenting First-Launch Onboarding automatically only
 * for fresh installs (`onboardingCompletedId === 'pending'`) once Dashboard settles.
 */
export function shouldAutoOpenOnboarding(opts: OnboardingAutoOpenCheck): boolean {
  if (!opts.hydrated || opts.hasShownThisSession) return false;
  if (opts.isInitialSyncing || opts.syncing) return false;
  if (opts.activeTab !== 'dashboard') return false;
  if (opts.inReviewMode || opts.zenMode || opts.isBusyOrOverlayOpen) return false;
  return normalizeOnboardingId(opts.completedId) === ONBOARDING_PENDING_ID;
}

/**
 * SSR-safe frame-0 detector for `?onboarding=1` (injected by Python host on fresh installs)
 * so the welcome canvas paints immediately without flashing the Dashboard underneath.
 */
export function detectBootOnboardingPending(searchOverride?: string): boolean {
  if (typeof searchOverride === 'string') {
    return /(?:^|[?&])onboarding=1(?:&|$)/.test(searchOverride);
  }
  if (typeof window === 'undefined') return false;
  try {
    if (document.documentElement?.dataset?.bootOnboarding === '1') {
      return true;
    }
    return /(?:^|[?&])onboarding=1(?:&|$)/.test(window.location?.search || '');
  } catch {
    return false;
  }
}
