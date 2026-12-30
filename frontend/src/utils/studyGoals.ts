import type {
  DayBoundaryInfo,
  DeckItem,
  StudyGoalDeckPacing,
  StudyGoalDraft,
  StudyGoalItem,
  StudyGoalPacingStatus,
  StudyGoalsSnapshot,
  VacationState,
} from '../bridge/pycmd';
import type { ResolvedLanguage } from '../i18n/translations';

export const MAX_STUDY_GOALS = 10;
export const MAX_STUDY_GOAL_TITLE_LEN = 40;
export const DEFAULT_STUDY_GOAL_BUFFER_DAYS = 7;
export const STUDY_GOAL_BUFFER_PRESETS = [0, 3, 7, 14] as const;
export const STUDY_GOAL_QUICK_DAY_OFFSETS = [14, 30, 60, 90] as const;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDateUtcMs(isoDate: string): number | null {
  const m = ISO_DATE_RE.exec(String(isoDate || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

export function formatUtcMsAsIsoDate(utcMs: number): string {
  const dt = new Date(utcMs);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveLocalLogicalDate(boundary?: DayBoundaryInfo | null): string {
  const fromBoundary = String(boundary?.logicalDate || '').trim();
  if (parseIsoDateUtcMs(fromBoundary) !== null) {
    return fromBoundary;
  }
  const now = new Date();
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffIsoDays(targetIso: string, baseIso: string): number {
  const tMs = parseIsoDateUtcMs(targetIso);
  const bMs = parseIsoDateUtcMs(baseIso);
  if (tMs === null || bMs === null) return 0;
  return Math.round((tMs - bMs) / 86400000);
}

export function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const ms = parseIsoDateUtcMs(isoDate);
  if (ms === null) return '';
  return formatUtcMsAsIsoDate(ms + Math.round(deltaDays) * 86400000);
}

export function formatGoalDateShort(
  isoDate: string,
  lang: ResolvedLanguage,
  referenceIso?: string
): string {
  const m = ISO_DATE_RE.exec(String(isoDate || '').trim());
  if (!m) return isoDate;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const refMatch = referenceIso ? ISO_DATE_RE.exec(referenceIso.trim()) : null;
  const includeYear = refMatch ? Number(refMatch[1]) !== year : false;
  try {
    return new Intl.DateTimeFormat(lang, {
      ...(includeYear ? { year: 'numeric' } : {}),
      month: 'short',
      day: 'numeric',
    }).format(new Date(year, month - 1, day));
  } catch {
    return includeYear ? `${year}-${month}-${day}` : `${month}/${day}`;
  }
}

export function toStudyGoalDrafts(goals: StudyGoalItem[] | undefined | null): StudyGoalDraft[] {
  if (!Array.isArray(goals)) return [];
  return goals.map((g) => ({
    id: g.id,
    title: g.title,
    targetDate: g.targetDate,
    deckIds: [...(g.deckIds || [])],
    bufferDays: g.bufferDays,
    pinned: Boolean(g.pinned),
    archived: Boolean(g.archived),
    createdAt: g.createdAt,
  }));
}

export function selectPrimaryStudyGoal(
  goals: StudyGoalItem[] | undefined | null
): StudyGoalItem | null {
  if (!Array.isArray(goals) || goals.length === 0) return null;
  const activeUpcoming = goals.filter((g) => !g.archived && g.daysLeft >= 0);
  if (activeUpcoming.length > 0) {
    const pinned = activeUpcoming.find((g) => g.pinned);
    if (pinned) return pinned;
    return activeUpcoming.reduce((best, cur) =>
      cur.daysLeft < best.daysLeft ? cur : best
    );
  }

  const passedUnarchived = goals.filter((g) => !g.archived && g.daysLeft < 0);
  if (passedUnarchived.length > 0) {
    return passedUnarchived.reduce((best, cur) => {
      if (cur.daysLeft !== best.daysLeft) {
        return cur.daysLeft > best.daysLeft ? cur : best;
      }
      return cur.pinned && !best.pinned ? cur : best;
    });
  }

  return null;
}

/**
 * Returns true when the goal being created or edited will be the sole active
 * goal eligible for the dashboard countdown capsule. Because
 * `selectPrimaryStudyGoal` always surfaces the sole active goal on Home as the
 * entry point into Study Goals, its pin toggle must remain locked ON.
 */
export function isStudyGoalPinRequired(
  goals: StudyGoalItem[] | undefined | null,
  editingGoalId?: string | null,
  draftDaysLeft?: number | null
): boolean {
  const excludeId = editingGoalId || '';
  const others = (goals || []).filter((g) => !g.archived && g.id !== excludeId);
  const otherUpcoming = others.filter((g) => g.daysLeft >= 0);
  if (draftDaysLeft == null || draftDaysLeft >= 0) {
    return otherUpcoming.length === 0;
  }
  return others.length === 0;
}

/**
 * Guarantees that if exactly one active upcoming goal exists after a create,
 * edit, archive, or delete mutation, it is marked `pinned: true` so storage
 * stays consistent with what `selectPrimaryStudyGoal` displays on Home.
 */
export function ensureSoleActiveGoalPinned(
  drafts: StudyGoalDraft[],
  logicalDate: string
): StudyGoalDraft[] {
  const activeUpcomingIds: string[] = [];
  for (const draft of drafts) {
    if (draft.archived) continue;
    if (parseIsoDateUtcMs(draft.targetDate) === null) continue;
    if (diffIsoDays(draft.targetDate, logicalDate) >= 0) {
      activeUpcomingIds.push(draft.id);
    }
  }
  if (activeUpcomingIds.length !== 1) return drafts;
  const soleId = activeUpcomingIds[0];
  let changed = false;
  const next = drafts.map((draft) => {
    const shouldPin = draft.id === soleId;
    if (Boolean(draft.pinned) !== shouldPin) {
      changed = true;
      return { ...draft, pinned: shouldPin };
    }
    return draft;
  });
  return changed ? next : drafts;
}

export function partitionStudyGoals(goals: StudyGoalItem[] | undefined | null): {
  primaryGoal: StudyGoalItem | null;
  overviewGoals: StudyGoalItem[];
  endedGoals: StudyGoalItem[];
} {
  if (!Array.isArray(goals) || goals.length === 0) {
    return { primaryGoal: null, overviewGoals: [], endedGoals: [] };
  }
  const primaryGoal = selectPrimaryStudyGoal(goals);
  const upcomingActive = goals.filter((g) => !g.archived && g.daysLeft >= 0);
  if (upcomingActive.length > 0) {
    const sortedActive = [...upcomingActive].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return a.daysLeft - b.daysLeft;
    });
    const endedGoals = goals.filter((g) => g.archived || g.daysLeft < 0);
    return { primaryGoal, overviewGoals: sortedActive, endedGoals };
  }

  const latestPassed = primaryGoal;
  const overviewGoals = latestPassed ? [latestPassed] : [];
  const endedGoals = goals.filter((g) => g.id !== latestPassed?.id);
  return { primaryGoal, overviewGoals, endedGoals };
}

export function getGoalCapsuleTone(
  goal: Pick<StudyGoalItem, 'daysLeft' | 'isToday' | 'isPassed'>
): 'neutral' | 'urgent' | 'today' | 'passed' {
  if (goal.isToday || goal.daysLeft === 0) return 'today';
  if (goal.isPassed || goal.daysLeft < 0) return 'passed';
  if (goal.daysLeft >= 1 && goal.daysLeft <= 7) return 'urgent';
  return 'neutral';
}

export function hasGoalPacingWarning(goal: Pick<StudyGoalItem, 'pacing'>): boolean {
  const { pacing } = goal;
  if (!pacing || !pacing.hasBoundDecks) return false;
  return (
    pacing.status === 'behind' ||
    (pacing.status === 'sprint' && pacing.projectedShortfall > 0)
  );
}

/**
 * Returns bound decks with unseen new cards whose suggested daily rate is strictly higher
 * than the current limit. Goal-level one-click adopt only raises behind decks so it never
 * silently throttles decks the user intentionally studies faster.
 */
export function getGoalBehindAdjustableDecks(goal: StudyGoalItem): StudyGoalDeckPacing[] {
  if (goal.daysLeft <= 0 || !goal.pacing?.hasBoundDecks) return [];
  return goal.pacing.decks.filter(
    (d) => d.unseenNew > 0 && d.suggestedNewPerDay > d.currentNewPerDay
  );
}

export interface ActiveStudyGoalsSummary {
  overviewGoals: StudyGoalItem[];
  activeGoals: StudyGoalItem[];
  primary: StudyGoalItem | null;
  secondaryGoals: StudyGoalItem[];
  warningGoals: StudyGoalItem[];
  totalActiveCount: number;
  extraCount: number;
  hasAnyWarning: boolean;
}

export function summarizeActiveStudyGoals(
  goals: StudyGoalItem[] | undefined | null
): ActiveStudyGoalsSummary {
  const { primaryGoal, overviewGoals } = partitionStudyGoals(goals);
  const warningGoals = overviewGoals.filter((g) => hasGoalPacingWarning(g));
  const secondaryGoals = overviewGoals
    .filter((g) => g.id !== primaryGoal?.id)
    .sort((a, b) => {
      const aWarn = hasGoalPacingWarning(a);
      const bWarn = hasGoalPacingWarning(b);
      if (aWarn !== bWarn) return aWarn ? -1 : 1;
      return 0;
    });

  return {
    overviewGoals,
    activeGoals: overviewGoals,
    primary: primaryGoal,
    secondaryGoals,
    warningGoals,
    totalActiveCount: overviewGoals.length,
    extraCount: Math.max(0, overviewGoals.length - 1),
    hasAnyWarning: warningGoals.length > 0,
  };
}

/**
 * Computes descendant-deduplicated minimal deck IDs matching backend `_dedupe_bound_root_decks`.
 */
export function dedupeSelectedDeckIds(deckIds: string[], decks: DeckItem[]): string[] {
  const byId = new Map(decks.map((d) => [d.id, d]));
  const selected: DeckItem[] = [];
  const seen = new Set<string>();
  for (const id of deckIds) {
    const deck = byId.get(id);
    if (deck && !seen.has(id)) {
      seen.add(id);
      selected.push(deck);
    }
  }
  return selected
    .filter((d) => {
      const myFull = d.fullName || d.name;
      return !selected.some((other) => {
        if (other.id === d.id) return false;
        const otherFull = other.fullName || other.name;
        return Boolean(otherFull) && myFull.startsWith(`${otherFull}::`);
      });
    })
    .map((d) => d.id);
}

/**
 * Pure offline/mock estimator mirroring backend `DeckService.build_study_goals_snapshot`
 * for unit tests and local Vite preview without Anki backend.
 */
export function computeOfflineStudyGoalsSnapshot(
  drafts: StudyGoalDraft[],
  decks: DeckItem[],
  logicalDate: string,
  vacation?: VacationState | null
): StudyGoalsSnapshot {
  const safeLogicalDate =
    parseIsoDateUtcMs(logicalDate) !== null
      ? logicalDate
      : resolveLocalLogicalDate(null);
  const todayMs = parseIsoDateUtcMs(safeLogicalDate)!;

  let vacStartMs: number | null = null;
  let vacEndMs: number | null = null;
  if (vacation?.isActive && vacation.startDate && vacation.endDate) {
    const s = parseIsoDateUtcMs(vacation.startDate);
    const e = parseIsoDateUtcMs(vacation.endDate);
    if (s !== null && e !== null && e >= s && e >= todayMs) {
      vacStartMs = s;
      vacEndMs = e;
    }
  }

  const byId = new Map(decks.map((d) => [d.id, d]));
  const presetMembers = new Map<string, Array<{ id: string; fullName: string }>>();
  for (const d of decks) {
    const presetId = String(d.options?.presetId || '1');
    const list = presetMembers.get(presetId) || [];
    list.push({ id: d.id, fullName: d.fullName || d.name });
    presetMembers.set(presetId, list);
  }

  let seenPinned = false;
  const sanitized = (drafts || []).slice(0, MAX_STUDY_GOALS).filter((item) => {
    const title = String(item?.title || '').trim();
    const targetMs = parseIsoDateUtcMs(String(item?.targetDate || '').trim());
    return Boolean(title) && targetMs !== null;
  });

  const goals: StudyGoalItem[] = sanitized.map((raw, idx) => {
    const title = String(raw.title).trim().slice(0, MAX_STUDY_GOAL_TITLE_LEN);
    const targetDate = String(raw.targetDate).trim();
    const bufferDays = Math.max(0, Math.min(60, Math.round(Number(raw.bufferDays ?? 7))));
    const archived = Boolean(raw.archived);
    let pinned = Boolean(raw.pinned) && !archived;
    if (pinned) {
      if (seenPinned) pinned = false;
      else seenPinned = true;
    }

    const targetMs = parseIsoDateUtcMs(targetDate)!;
    const daysLeft = Math.round((targetMs - todayMs) / 86400000);

    let newCardWindowDays = 0;
    let inSprintBuffer = false;
    let effectiveBufferDays = 0;
    if (daysLeft > 0) {
      if (bufferDays > 0 && daysLeft > bufferDays) {
        newCardWindowDays = daysLeft - bufferDays;
        effectiveBufferDays = bufferDays;
      } else {
        newCardWindowDays = daysLeft;
        inSprintBuffer = bufferDays > 0 && daysLeft <= bufferDays;
      }
    }

    let vacationOverlapDays = 0;
    if (newCardWindowDays > 0 && vacStartMs !== null && vacEndMs !== null) {
      const winEndMs = todayMs + (newCardWindowDays - 1) * 86400000;
      const ovStart = Math.max(todayMs, vacStartMs);
      const ovEnd = Math.min(winEndMs, vacEndMs);
      if (ovEnd >= ovStart) {
        vacationOverlapDays = Math.round((ovEnd - ovStart) / 86400000) + 1;
      }
    }
    const effectiveStudyDays = Math.max(0, newCardWindowDays - vacationOverlapDays);

    const rootIds = dedupeSelectedDeckIds(raw.deckIds || [], decks);
    const deckPacings: StudyGoalDeckPacing[] = rootIds
      .map((id) => byId.get(id))
      .filter((d): d is DeckItem => Boolean(d))
      .map((d) => {
        const hasExactActive =
          typeof d.activeCards === 'number' && Number.isFinite(d.activeCards);
        const hasExactUnseen =
          typeof d.unseenNewCards === 'number' && Number.isFinite(d.unseenNewCards);
        const activeTotal = Math.max(
          0,
          hasExactActive ? Math.round(d.activeCards!) : d.totalCards || 0
        );
        const unseenNew = Math.min(
          activeTotal,
          Math.max(
            0,
            hasExactUnseen
              ? Math.round(d.unseenNewCards!)
              : d.masteryBreakdown
              ? Math.round(activeTotal * (d.masteryBreakdown.new || 0))
              : d.dueNew || 0
          )
        );
        const studiedCount = Math.max(0, activeTotal - unseenNew);
        const studiedPct = activeTotal > 0 ? Math.round((studiedCount / activeTotal) * 100) : 0;
        const currentNewPerDay = Math.max(0, Math.round(d.options?.newPerDay ?? 20));
        const presetId = String(d.options?.presetId || '1');
        const presetName = String(d.options?.presetName || 'Default');
        const sharedDeckNames = (presetMembers.get(presetId) || [])
          .filter((m) => m.id !== d.id)
          .map((m) => m.fullName);

        let status: StudyGoalDeckPacing['status'];
        let suggestedNewPerDay = currentNewPerDay;
        let projectedShortfall = 0;
        let daysNeededAtCurrent: number | null = 0;

        if (unseenNew === 0) {
          status = 'completed';
          suggestedNewPerDay = 0;
        } else if (daysLeft <= 0) {
          status = 'passed';
          projectedShortfall = unseenNew;
          daysNeededAtCurrent =
            currentNewPerDay > 0 ? Math.ceil(unseenNew / currentNewPerDay) : null;
        } else {
          const denomDays = Math.max(1, effectiveStudyDays);
          suggestedNewPerDay = Math.ceil(unseenNew / denomDays);
          daysNeededAtCurrent =
            currentNewPerDay > 0 ? Math.ceil(unseenNew / currentNewPerDay) : null;
          projectedShortfall = Math.max(0, unseenNew - currentNewPerDay * effectiveStudyDays);
          status =
            currentNewPerDay > 0 && effectiveStudyDays > 0 && projectedShortfall === 0
              ? 'on_track'
              : 'behind';
        }

        return {
          deckId: d.id,
          deckName: d.name,
          fullName: d.fullName || d.name,
          activeTotal,
          studiedCount,
          unseenNew,
          studiedPct,
          currentNewPerDay,
          suggestedNewPerDay,
          daysNeededAtCurrent,
          projectedShortfall,
          status,
          presetId,
          presetName,
          isPresetShared: sharedDeckNames.length > 0,
          sharedDeckNames,
        };
      });

    const activeTotal = deckPacings.reduce((s, d) => s + d.activeTotal, 0);
    const unseenNew = deckPacings.reduce((s, d) => s + d.unseenNew, 0);
    const studiedCount = deckPacings.reduce((s, d) => s + d.studiedCount, 0);
    const studiedPct = activeTotal > 0 ? Math.round((studiedCount / activeTotal) * 100) : 0;
    const incompletePacings = deckPacings.filter((d) => d.unseenNew > 0);
    const currentNewPerDayTotal = (
      incompletePacings.length > 0 ? incompletePacings : deckPacings
    ).reduce((s, d) => s + d.currentNewPerDay, 0);
    const projectedShortfall = deckPacings.reduce((s, d) => s + d.projectedShortfall, 0);
    const suggestedNewPerDayTotal =
      projectedShortfall > 0
        ? incompletePacings.reduce(
            (s, d) => s + Math.max(d.currentNewPerDay, d.suggestedNewPerDay),
            0
          )
        : incompletePacings.reduce((s, d) => s + d.suggestedNewPerDay, 0);

    let estimatedFinishDate: string | null = null;
    let aggDaysNeeded: number | null = unseenNew === 0 ? 0 : null;
    let reviewDaysBeforeExam: number | null = null;
    let status: StudyGoalPacingStatus;

    if (deckPacings.length === 0) {
      status = 'unbound';
    } else if (unseenNew === 0) {
      status = 'completed';
      reviewDaysBeforeExam = Math.max(0, daysLeft);
    } else {
      const hasZeroLimit = deckPacings.some(
        (d) => d.unseenNew > 0 && d.currentNewPerDay <= 0
      );
      if (!hasZeroLimit) {
        aggDaysNeeded = Math.max(
          ...deckPacings
            .filter((d) => d.unseenNew > 0)
            .map((d) => d.daysNeededAtCurrent || 0)
        );
        if (aggDaysNeeded > 0) {
          let offsetDays = aggDaysNeeded - 1;
          if (vacStartMs !== null && vacEndMs !== null) {
            const preVacDays = Math.max(0, Math.round((vacStartMs - todayMs) / 86400000));
            if (aggDaysNeeded > preVacDays) {
              const effVacStart = Math.max(todayMs, vacStartMs);
              const blocked = Math.max(0, Math.round((vacEndMs - effVacStart) / 86400000) + 1);
              offsetDays += blocked;
            }
          }
          if (offsetDays <= 36500) {
            const estMs = todayMs + offsetDays * 86400000;
            estimatedFinishDate = formatUtcMsAsIsoDate(estMs);
            if (daysLeft > 0) {
              reviewDaysBeforeExam = Math.max(
                0,
                Math.round((targetMs - estMs) / 86400000) - 1
              );
            }
          }
        }
      }

      if (daysLeft <= 0) {
        status = 'passed';
      } else if (inSprintBuffer) {
        status = 'sprint';
      } else if (
        projectedShortfall === 0 &&
        deckPacings.every((d) => d.status === 'completed' || d.status === 'on_track')
      ) {
        status = 'on_track';
      } else {
        status = 'behind';
      }
    }

    return {
      id: raw.id || `goal_${idx}`,
      title,
      targetDate,
      deckIds: [...(raw.deckIds || [])],
      bufferDays,
      pinned,
      archived,
      createdAt: raw.createdAt || safeLogicalDate,
      daysLeft,
      isToday: daysLeft === 0,
      isPassed: daysLeft < 0,
      pacing: {
        hasBoundDecks: deckPacings.length > 0,
        deckCount: deckPacings.length,
        activeTotal,
        studiedCount,
        unseenNew,
        studiedPct,
        bufferDays,
        effectiveBufferDays,
        inSprintBuffer,
        newCardWindowDays,
        vacationOverlapDays,
        effectiveStudyDays,
        currentNewPerDayTotal,
        suggestedNewPerDayTotal,
        projectedShortfall,
        daysNeededAtCurrent: aggDaysNeeded,
        estimatedFinishDate,
        reviewDaysBeforeExam,
        status,
        decks: deckPacings,
      },
    };
  });

  return {
    logicalDate: safeLogicalDate,
    goals,
  };
}

/**
 * Computes an instant, exact live preview of a single goal draft (using per-deck
 * backend `activeCards` / `unseenNewCards` when available) while editing steps.
 */
export function computeLiveGoalPreview(
  draft: {
    id?: string;
    title: string;
    targetDate: string;
    deckIds: string[];
    bufferDays: number;
    pinned?: boolean;
  },
  decks: DeckItem[],
  logicalDate: string,
  vacation?: VacationState | null
): StudyGoalItem | null {
  if (parseIsoDateUtcMs(draft.targetDate) === null) return null;
  const placeholderTitle = draft.title.trim() || 'preview';
  const snap = computeOfflineStudyGoalsSnapshot(
    [
      {
        id: draft.id || 'draft_preview',
        title: placeholderTitle,
        targetDate: draft.targetDate,
        deckIds: draft.deckIds,
        bufferDays: draft.bufferDays,
        pinned: Boolean(draft.pinned),
        archived: false,
        createdAt: logicalDate,
      },
    ],
    decks,
    logicalDate,
    vacation
  );
  return snap.goals[0] || null;
}

export function resolveDeckUnseenCount(deck: DeckItem): { activeCards: number; unseenNew: number } {
  const activeCards = Math.max(
    0,
    typeof deck.activeCards === 'number' && Number.isFinite(deck.activeCards)
      ? Math.round(deck.activeCards)
      : deck.totalCards || 0
  );
  const unseenNew = Math.min(
    activeCards,
    Math.max(
      0,
      typeof deck.unseenNewCards === 'number' && Number.isFinite(deck.unseenNewCards)
        ? Math.round(deck.unseenNewCards)
        : deck.masteryBreakdown
        ? Math.round(activeCards * (deck.masteryBreakdown.new || 0))
        : deck.dueNew || 0
    )
  );
  return { activeCards, unseenNew };
}

export type StudyGoalTimelineBarKind = 'today' | 'study' | 'review';

/**
 * Recommends a sensible untouched review buffer for newly created goals based on
 * the countdown length (e.g. 30d+ -> 7d, 14d -> 3d, 7d -> 1d, <=3d -> 0d).
 */
export function resolveDefaultWizardBufferDays(daysLeft: number): number {
  const safeDays = Math.max(0, Math.round(Number(daysLeft) || 0));
  if (safeDays <= 1) return 0;
  return Math.min(DEFAULT_STUDY_GOAL_BUFFER_DAYS, Math.floor(safeDays / 4));
}

/**
 * Builds discrete proportional bars for the Step 3 pacing timeline
 * ("new-card study phase" vs "pre-exam review-only buffer").
 */
export function buildStudyGoalTimelineSegments(
  daysLeft: number,
  effectiveBufferDays: number,
  maxBars = 45
): StudyGoalTimelineBarKind[] {
  const safeDays = Math.max(0, Math.round(Number(daysLeft) || 0));
  if (safeDays <= 0) return [];
  const cap = Math.max(1, Math.round(maxBars));
  const totalBars = Math.min(safeDays, cap);
  const safeBuffer = Math.max(0, Math.min(safeDays - 1, Math.round(Number(effectiveBufferDays) || 0)));
  const bufferBars =
    safeBuffer > 0 && totalBars > 1
      ? Math.min(totalBars - 1, Math.max(1, Math.round((safeBuffer / safeDays) * totalBars)))
      : 0;
  const studyBars = Math.max(1, totalBars - bufferBars);

  const segments: StudyGoalTimelineBarKind[] = [];
  for (let i = 0; i < totalBars; i += 1) {
    if (i === 0) {
      segments.push('today');
    } else if (i < studyBars) {
      segments.push('study');
    } else {
      segments.push('review');
    }
  }
  return segments;
}
