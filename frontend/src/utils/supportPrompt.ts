import {
  callAnki,
  isAnkiNativeEnv,
  type SupportPromptState,
  type SupportPromptStatus,
} from '../bridge/pycmd';
import type { ResolvedLanguage } from '../i18n/translations';

export const XIAOHONGSHU_PROFILE_URL =
  'https://www.xiaohongshu.com/user/profile/6496d6f8000000001001ff0f';
export const GITHUB_REPO_URL = 'https://github.com/gripet43/anki-studio';
export const GITHUB_ISSUES_URL = 'https://github.com/gripet43/anki-studio/issues';
export const ANKIWEB_ADDON_URL = 'https://ankiweb.net/shared/info/1071937836';

export const SUPPORT_PROMPT_MIN_STREAK_DAYS = 3;
export const SUPPORT_PROMPT_MIN_ACTIVE_DAYS = 3;
export const SUPPORT_PROMPT_STREAK_BADGE_MIN_DAYS = 7;
export const SUPPORT_PROMPT_ACTIVE_BADGE_MIN_DAYS = 3;
export const SUPPORT_PROMPT_MIN_CORE_ACTIONS = 10;
export const SUPPORT_PROMPT_WORKSPACE_SETTLE_MS = 1000;
export const SUPPORT_PROMPT_CONFIRM_MIN_FOCUS_RETURN_MS = 2000;
export const SUPPORT_PROMPT_CONFIRM_FALLBACK_MS = 5000;
export const SUPPORT_PROMPT_MAX_ATTEMPTS = 3;
export const SUPPORT_PROMPT_MIN_SESSION_ACCURACY = 60;
export const SUPPORT_PROMPT_COOLDOWN_SECOND_SEC = 14 * 86400;
export const SUPPORT_PROMPT_COOLDOWN_FINAL_SEC = 30 * 86400;
export const SUPPORT_PROMPT_COOLDOWN_VERSION_BUMP_SEC = 14 * 86400;
export const SUPPORT_PROMPT_COOLDOWN_FEEDBACK_SEC = 21 * 86400;

export const DEFAULT_SUPPORT_PROMPT_STATE: SupportPromptState = {
  status: 'idle',
  promptCount: 0,
  lastPromptedAt: 0,
  lastVersion: '',
};

export type FeedbackChannel = 'xiaohongshu' | 'github';
export type SupportPromptTriggerSource = 'review' | 'workspace' | 'manual';
export type SupportPromptEyebrowSelection =
  | { kind: 'streak'; days: number }
  | { kind: 'active'; days: number }
  | { kind: 'none'; days: 0 };
export type SupportPromptOutcome =
  | 'liked'
  | 'opted_out'
  | 'feedback'
  | 'opened_unconfirmed'
  | 'snoozed';

const VALID_STATUSES: ReadonlySet<SupportPromptStatus> = new Set([
  'idle',
  'snoozed',
  'opened_unconfirmed',
  'feedback',
  'liked',
  'opted_out',
  'exhausted',
]);

function clampInt(raw: unknown, min: number, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.trunc(num)));
}

export function isValidDateKey(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw);
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeSupportPromptState(raw: unknown): SupportPromptState {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const rawStatus = String(obj.status ?? 'idle').trim().toLowerCase() as SupportPromptStatus;
    const status = VALID_STATUSES.has(rawStatus) ? rawStatus : 'idle';
    const rawCount = obj.promptCount ?? obj.prompt_count ?? 0;
    const rawTs = obj.lastPromptedAt ?? obj.last_prompted_at ?? 0;
    const rawVer = obj.lastVersion ?? obj.last_version ?? '';
    const activeDays = clampInt(obj.activeDays ?? obj.active_days ?? 0, 0, 36500);
    const rawDateCandidate = String(obj.lastActiveDate ?? obj.last_active_date ?? '').trim();
    const lastActiveDate = isValidDateKey(rawDateCandidate) ? rawDateCandidate : '';
    const coreActionCount = clampInt(
      obj.coreActionCount ?? obj.core_action_count ?? 0,
      0,
      1_000_000
    );
    return {
      status,
      promptCount: clampInt(rawCount, 0, SUPPORT_PROMPT_MAX_ATTEMPTS),
      lastPromptedAt: Math.max(0, clampInt(rawTs, 0, Number.MAX_SAFE_INTEGER)),
      lastVersion: String(rawVer ?? '').trim().slice(0, 32),
      ...(activeDays > 0 ? { activeDays } : {}),
      ...(lastActiveDate ? { lastActiveDate } : {}),
      ...(coreActionCount > 0 ? { coreActionCount } : {}),
    };
  }

  if (typeof raw === 'string') {
    const legacy = raw.trim().toLowerCase();
    if (legacy === 'liked') {
      return { status: 'liked', promptCount: 1, lastPromptedAt: 0, lastVersion: '' };
    }
    if (legacy === 'feedback') {
      return { status: 'feedback', promptCount: 1, lastPromptedAt: 0, lastVersion: '' };
    }
    if (legacy === 'dismissed') {
      return { status: 'snoozed', promptCount: 1, lastPromptedAt: 0, lastVersion: '' };
    }
  }

  return { ...DEFAULT_SUPPORT_PROMPT_STATE };
}

export function isSupportPromptTerminal(state: SupportPromptState): boolean {
  const st = normalizeSupportPromptState(state);
  return (
    st.status === 'liked' ||
    st.status === 'opted_out' ||
    st.status === 'exhausted' ||
    st.promptCount >= SUPPORT_PROMPT_MAX_ATTEMPTS
  );
}

function passesSupportPromptCadenceGate(
  st: SupportPromptState,
  studioVersion: string,
  nowSec?: number
): boolean {
  if (isSupportPromptTerminal(st)) {
    return false;
  }
  if (st.status === 'idle' && st.promptCount === 0) {
    return true;
  }

  const now =
    nowSec !== undefined && Number.isFinite(nowSec)
      ? Math.max(0, Math.floor(nowSec))
      : Math.floor(Date.now() / 1000);
  const elapsed =
    st.lastPromptedAt > 0 ? Math.max(0, now - st.lastPromptedAt) : Number.POSITIVE_INFINITY;
  const currentVer = String(studioVersion || '').trim();
  const prevVer = st.lastVersion.trim();
  const versionChanged = Boolean(currentVer && prevVer && currentVer !== prevVer);

  if (st.status === 'snoozed' || st.status === 'opened_unconfirmed') {
    if (st.promptCount <= 1) {
      return elapsed >= SUPPORT_PROMPT_COOLDOWN_SECOND_SEC;
    }
    if (st.promptCount === 2) {
      return (
        elapsed >= SUPPORT_PROMPT_COOLDOWN_FINAL_SEC ||
        (versionChanged && elapsed >= SUPPORT_PROMPT_COOLDOWN_VERSION_BUMP_SEC)
      );
    }
    return false;
  }

  if (st.status === 'feedback') {
    return versionChanged && elapsed >= SUPPORT_PROMPT_COOLDOWN_FEEDBACK_SEC;
  }

  return false;
}

export function shouldTriggerSupportPromptModal(input: {
  state: SupportPromptState;
  streakDays: number;
  sessionStudiedCount: number;
  sessionAccuracyPct: number;
  isPreviewSession: boolean;
  isNewDayReady: boolean;
  zenMode: boolean;
  studioVersion: string;
  nowSec?: number;
}): boolean {
  if (input.zenMode || input.isPreviewSession || input.isNewDayReady) return false;
  if (!Number.isFinite(input.sessionStudiedCount) || input.sessionStudiedCount <= 0) {
    return false;
  }
  if (
    !Number.isFinite(input.sessionAccuracyPct) ||
    input.sessionAccuracyPct < SUPPORT_PROMPT_MIN_SESSION_ACCURACY
  ) {
    return false;
  }
  const st = normalizeSupportPromptState(input.state);
  const streakDays = Number.isFinite(input.streakDays) ? input.streakDays : 0;
  const activeDays = st.activeDays ?? 0;
  if (streakDays < SUPPORT_PROMPT_MIN_STREAK_DAYS && activeDays < SUPPORT_PROMPT_MIN_ACTIVE_DAYS) {
    return false;
  }

  return passesSupportPromptCadenceGate(st, input.studioVersion, input.nowSec);
}

/**
 * Selects the Step-1 eyebrow badge tier based on trigger source and milestone depth:
 * - Test mode: always previews the high-achievement streak pill (>= 7 days).
 * - Review completion trigger with streak >= 7 days: celebrates the Anki learning streak.
 * - Workspace trigger (manage/search/edit) OR short streak (< 7 days): switches to
 *   Anki Studio active-days companion copy when activeDays >= 3.
 * - Otherwise omits the pill rather than displaying awkwardly tiny day counts.
 */
export function resolveSupportPromptEyebrow(input: {
  source: SupportPromptTriggerSource;
  streakDays: number;
  activeDays: number;
  testMode?: boolean;
}): SupportPromptEyebrowSelection {
  const streakDays = Number.isFinite(input.streakDays)
    ? Math.max(0, Math.trunc(input.streakDays))
    : 0;
  const activeDays = Number.isFinite(input.activeDays)
    ? Math.max(0, Math.trunc(input.activeDays))
    : 0;

  if (input.testMode) {
    return {
      kind: 'streak',
      days: Math.max(streakDays, SUPPORT_PROMPT_STREAK_BADGE_MIN_DAYS),
    };
  }

  if (input.source === 'review' && streakDays >= SUPPORT_PROMPT_STREAK_BADGE_MIN_DAYS) {
    return { kind: 'streak', days: streakDays };
  }

  if (activeDays >= SUPPORT_PROMPT_ACTIVE_BADGE_MIN_DAYS) {
    return { kind: 'active', days: activeDays };
  }

  return { kind: 'none', days: 0 };
}

export function shouldTriggerWorkspaceSupportPrompt(input: {
  state: SupportPromptState;
  streakDays: number;
  hasCompletedTaskInSession: boolean;
  zenMode: boolean;
  inReviewMode: boolean;
  isBusyOrOverlayOpen: boolean;
  studioVersion: string;
  nowSec?: number;
}): boolean {
  if (
    input.zenMode ||
    input.inReviewMode ||
    input.isBusyOrOverlayOpen ||
    !input.hasCompletedTaskInSession
  ) {
    return false;
  }

  const st = normalizeSupportPromptState(input.state);
  const activeDays = st.activeDays ?? 0;
  const coreActions = st.coreActionCount ?? 0;
  const streakDays = Number.isFinite(input.streakDays) ? input.streakDays : 0;

  if (coreActions < SUPPORT_PROMPT_MIN_CORE_ACTIONS) {
    return false;
  }
  if (activeDays < SUPPORT_PROMPT_MIN_ACTIVE_DAYS && streakDays < SUPPORT_PROMPT_MIN_STREAK_DAYS) {
    return false;
  }

  return passesSupportPromptCadenceGate(st, input.studioVersion, input.nowSec);
}

export function recordSupportPromptActivity(
  prev: SupportPromptState,
  options?: { dateKey?: string; actionDelta?: number }
): SupportPromptState {
  const safePrev = normalizeSupportPromptState(prev);
  if (isSupportPromptTerminal(safePrev)) {
    return safePrev;
  }

  const rawDelta = options?.actionDelta ?? 1;
  if (!Number.isFinite(rawDelta) || Math.trunc(rawDelta) <= 0) {
    return safePrev;
  }

  const delta = clampInt(rawDelta, 1, 50);
  const dateKey = isValidDateKey(options?.dateKey)
    ? options!.dateKey
    : formatLocalDateKey();
  const prevActiveDays = safePrev.activeDays ?? 0;
  const nextActiveDays =
    safePrev.lastActiveDate === dateKey
      ? Math.max(1, prevActiveDays)
      : Math.min(36500, prevActiveDays + 1);
  const nextCoreActions = Math.min(1_000_000, (safePrev.coreActionCount ?? 0) + delta);

  return normalizeSupportPromptState({
    ...safePrev,
    activeDays: nextActiveDays,
    lastActiveDate: dateKey,
    coreActionCount: nextCoreActions,
  });
}

export function applySupportPromptOutcome(
  prev: SupportPromptState,
  outcome: SupportPromptOutcome,
  studioVersion: string,
  nowSec?: number
): SupportPromptState {
  const safePrev = normalizeSupportPromptState(prev);
  const now =
    nowSec !== undefined && Number.isFinite(nowSec)
      ? Math.max(0, Math.floor(nowSec))
      : Math.floor(Date.now() / 1000);
  const ver = String(studioVersion || '').trim().slice(0, 32);
  const activityCarry = {
    ...(safePrev.activeDays ? { activeDays: safePrev.activeDays } : {}),
    ...(safePrev.lastActiveDate ? { lastActiveDate: safePrev.lastActiveDate } : {}),
    ...(safePrev.coreActionCount ? { coreActionCount: safePrev.coreActionCount } : {}),
  };

  if (outcome === 'liked') {
    return {
      status: 'liked',
      promptCount: Math.max(1, safePrev.promptCount),
      lastPromptedAt: now,
      lastVersion: ver,
      ...activityCarry,
    };
  }
  if (outcome === 'opted_out') {
    return {
      status: 'opted_out',
      promptCount: Math.max(1, safePrev.promptCount),
      lastPromptedAt: now,
      lastVersion: ver,
      ...activityCarry,
    };
  }
  if (outcome === 'feedback') {
    return {
      status: 'feedback',
      promptCount: Math.min(SUPPORT_PROMPT_MAX_ATTEMPTS, safePrev.promptCount + 1),
      lastPromptedAt: now,
      lastVersion: ver,
      ...activityCarry,
    };
  }

  const nextCount = Math.min(SUPPORT_PROMPT_MAX_ATTEMPTS, safePrev.promptCount + 1);
  return {
    status: nextCount >= SUPPORT_PROMPT_MAX_ATTEMPTS ? 'exhausted' : outcome,
    promptCount: nextCount,
    lastPromptedAt: now,
    lastVersion: ver,
    ...activityCarry,
  };
}

export function resolveFeedbackChannel(lang: ResolvedLanguage | string): {
  channel: FeedbackChannel;
  url: string;
} {
  if (lang === 'zh-CN' || lang === 'zh-TW') {
    return { channel: 'xiaohongshu', url: XIAOHONGSHU_PROFILE_URL };
  }
  return { channel: 'github', url: GITHUB_ISSUES_URL };
}

/**
 * Open external URLs in the system browser because Qt WebView loads from file://.
 */
export function openExternalUrl(url: string): void {
  if (isAnkiNativeEnv()) {
    callAnki('open_external_url', { url }).catch(() => {});
  } else if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export interface ExternalRateConfirmSchedulerDeps {
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
  win?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
  doc?:
    | (Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'> & {
        hasFocus?: () => boolean;
      })
    | null;
  minFocusReturnMs?: number;
  fallbackMs?: number;
}

/**
 * Desktop-aware hybrid transition from Step 2 (Like) -> Step 3 (Confirming)
 * after opening AnkiWeb in an external browser:
 * - Keeps Step 2 and the Rate This micro-guide visible while the browser launches.
 * - Advances immediately once the user leaves and returns to Anki after >= 2s.
 * - Quietly falls back after 5s so single-screen users return to a ready Step 3,
 *   dual-screen users get uninterrupted guide visibility, and no-blur environments never stall.
 */
export function scheduleExternalRateConfirmTransition(
  onAdvance: () => void,
  deps: ExternalRateConfirmSchedulerDeps = {}
): () => void {
  const now = deps.now ?? (() => Date.now());
  const setTimer =
    deps.setTimer ??
    ((fn: () => void, ms: number) =>
      (typeof window !== 'undefined' ? window.setTimeout : setTimeout)(fn, ms));
  const clearTimer =
    deps.clearTimer ??
    ((id: ReturnType<typeof setTimeout>) =>
      (typeof window !== 'undefined' ? window.clearTimeout : clearTimeout)(id));
  const win = deps.win !== undefined ? deps.win : typeof window !== 'undefined' ? window : null;
  const doc =
    deps.doc !== undefined ? deps.doc : typeof document !== 'undefined' ? document : null;
  const minFocusReturnMs = deps.minFocusReturnMs ?? SUPPORT_PROMPT_CONFIRM_MIN_FOCUS_RETURN_MS;
  const fallbackMs = deps.fallbackMs ?? SUPPORT_PROMPT_CONFIRM_FALLBACK_MS;

  const startedAt = now();
  let sawAway = Boolean(
    doc &&
      ((typeof doc.hasFocus === 'function' && !doc.hasFocus()) || doc.visibilityState === 'hidden')
  );
  let settled = false;
  let fallbackId: ReturnType<typeof setTimeout> | undefined;

  const cleanup = () => {
    settled = true;
    if (fallbackId !== undefined) {
      clearTimer(fallbackId);
      fallbackId = undefined;
    }
    win?.removeEventListener('blur', handleBlur);
    win?.removeEventListener('focus', handleFocus);
    doc?.removeEventListener('visibilitychange', handleVisibilityChange);
  };

  const advance = () => {
    if (settled) return;
    cleanup();
    onAdvance();
  };

  const handleBlur = () => {
    sawAway = true;
  };

  const handleFocus = () => {
    if (sawAway && now() - startedAt >= minFocusReturnMs) {
      advance();
    }
  };

  const handleVisibilityChange = () => {
    if (!doc) return;
    if (doc.visibilityState === 'hidden') {
      sawAway = true;
    } else if (
      doc.visibilityState === 'visible' &&
      sawAway &&
      now() - startedAt >= minFocusReturnMs
    ) {
      advance();
    }
  };

  fallbackId = setTimer(advance, fallbackMs);
  win?.addEventListener('blur', handleBlur);
  win?.addEventListener('focus', handleFocus);
  doc?.addEventListener('visibilitychange', handleVisibilityChange);

  return cleanup;
}
