import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { StudyGoalDraft, StudyGoalItem } from '../../bridge/pycmd';
import { usePresence } from '../../hooks/usePresence';
import { translate, type TranslationKey } from '../../i18n/translations';
import { appActions, useAppStore } from '../../stores/useAppStore';
import {
  addDaysToIsoDate,
  computeLiveGoalPreview,
  dedupeSelectedDeckIds,
  DEFAULT_STUDY_GOAL_BUFFER_DAYS,
  diffIsoDays,
  formatGoalDateShort,
  getGoalCapsuleTone,
  hasGoalPacingWarning,
  MAX_STUDY_GOAL_TITLE_LEN,
  MAX_STUDY_GOALS,
  parseIsoDateUtcMs,
  partitionStudyGoals,
  resolveDeckUnseenCount,
  resolveLocalLogicalDate,
  STUDY_GOAL_BUFFER_PRESETS,
  STUDY_GOAL_QUICK_DAY_OFFSETS,
  toStudyGoalDrafts,
} from '../../utils/studyGoals';
import { CheckIcon, CloseIcon } from '../common/Icons';
import { Tooltip } from '../common/Tooltip';

type ModalViewMode = 'overview' | 'form';
type WizardStep = 1 | 2 | 3;

let supportsGoalsDisplayTransitionCache: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (supportsGoalsDisplayTransitionCache !== undefined) {
    return supportsGoalsDisplayTransitionCache;
  }
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !window.CSS?.supports?.('transition-behavior', 'allow-discrete') ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  window.getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsGoalsDisplayTransitionCache = window.getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsGoalsDisplayTransitionCache;
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.CSS?.supports?.('overlay', 'auto')) &&
    canTransitionDisplay()
  );
}

function createGoalId(seed: number): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `goal_${Date.now().toString(36)}_${seed}_${rand}`;
}

export const StudyGoalsModal: React.FC = () => {
  const {
    studyGoalsModalOpen,
    studyGoalsModalMode,
    studyGoalsInitialGoalId,
    dashboard,
    decks,
    dayBoundary,
    resolvedLang,
  } = useAppStore();

  const t = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);

  const supportsNativeSwitch = useMemo(
    () =>
      typeof HTMLInputElement !== 'undefined' &&
      'switch' in HTMLInputElement.prototype,
    []
  );

  const presence = usePresence(studyGoalsModalOpen, 220);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const titleId = useId();
  const nameInputId = useId();
  const nameErrorId = useId();
  const dateInputId = useId();
  const dateErrorId = useId();
  const bufferInputId = useId();
  const bufferHintId = useId();
  const pinSwitchId = useId();

  const snapshot = dashboard.studyGoals;
  const goals = snapshot?.goals || [];
  const logicalDate =
    snapshot?.logicalDate && parseIsoDateUtcMs(snapshot.logicalDate) !== null
      ? snapshot.logicalDate
      : resolveLocalLogicalDate(dayBoundary);

  const { primaryGoal, overviewGoals, endedGoals } = useMemo(
    () => partitionStudyGoals(goals),
    [goals]
  );

  const [viewMode, setViewMode] = useState<ModalViewMode>(() =>
    studyGoalsModalMode === 'create' ||
    studyGoalsModalMode === 'edit' ||
    goals.length === 0
      ? 'form'
      : 'overview'
  );
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [draftGoalTitle, setDraftGoalTitle] = useState<string>('');
  const [draftDate, setDraftDate] = useState<string>(() => addDaysToIsoDate(logicalDate, 30));
  const [draftDeckIds, setDraftDeckIds] = useState<string[]>([]);
  const [draftBufferDays, setDraftBufferDays] = useState<number>(DEFAULT_STUDY_GOAL_BUFFER_DAYS);
  const [draftPinned, setDraftPinned] = useState<boolean>(true);

  // Deferred validation flags (shown only after blur or Next/Submit attempt)
  const [titleInteracted, setTitleInteracted] = useState<boolean>(false);
  const [dateInteracted, setDateInteracted] = useState<boolean>(false);

  const [saving, setSaving] = useState<boolean>(false);
  const [applyingDeckId, setApplyingDeckId] = useState<string | null>(null);
  const [confirmPresetDeckId, setConfirmPresetDeckId] = useState<string | null>(null);
  const [confirmDeleteGoalId, setConfirmDeleteGoalId] = useState<string | null>(null);

  const savingRef = useRef<boolean>(false);
  const wasOpenRef = useRef<boolean>(false);
  const prevStepRef = useRef<WizardStep>(1);
  const prevViewModeRef = useRef<ModalViewMode>(viewMode);

  savingRef.current = saving;

  const populateFormForCreate = useCallback(
    (defaultDateBase: string) => {
      const hasPinnedActive = goals.some((g) => !g.archived && g.daysLeft >= 0 && g.pinned);
      setEditingGoalId(null);
      setDraftGoalTitle('');
      setDraftDate(addDaysToIsoDate(defaultDateBase, 30));
      setDraftDeckIds([]);
      setDraftBufferDays(DEFAULT_STUDY_GOAL_BUFFER_DAYS);
      setDraftPinned(!hasPinnedActive);
      setTitleInteracted(false);
      setDateInteracted(false);
      setWizardStep(1);
      prevStepRef.current = 1;
      setConfirmDeleteGoalId(null);
      setConfirmPresetDeckId(null);
      setViewMode('form');
    },
    [goals]
  );

  const populateFormForEdit = useCallback(
    (goal: StudyGoalItem, opts?: { reuseAsNewFuture?: boolean; initialStep?: WizardStep }) => {
      const reuse = Boolean(opts?.reuseAsNewFuture);
      const nextDate =
        reuse && goal.daysLeft < 0 ? addDaysToIsoDate(logicalDate, 30) : goal.targetDate;
      const targetStep: WizardStep = opts?.initialStep || 1;
      setEditingGoalId(goal.id);
      setDraftGoalTitle(goal.title);
      setDraftDate(nextDate);
      setDraftDeckIds(dedupeSelectedDeckIds(goal.deckIds || [], decks));
      setDraftBufferDays(goal.bufferDays);
      setDraftPinned(reuse ? true : Boolean(goal.pinned));
      setTitleInteracted(false);
      setDateInteracted(false);
      setWizardStep(targetStep);
      prevStepRef.current = targetStep;
      setConfirmDeleteGoalId(null);
      setConfirmPresetDeckId(null);
      setViewMode('form');
    },
    [decks, logicalDate]
  );

  const closeDialogTopLayer = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog || !dialog.open) {
      appActions.closeStudyGoalsModal();
      return;
    }
    if (supportsTopLayerExit()) {
      dialog.close('');
      return;
    }
    if ('closing' in dialog.dataset) return;
    dialog.dataset.closing = '';
    const animations =
      typeof dialog.getAnimations === 'function'
        ? dialog.getAnimations({ subtree: true }).map((anim) => anim.finished)
        : [];
    Promise.allSettled(animations).then(() => {
      delete dialog.dataset.closing;
      if (dialog.open) {
        dialog.close('');
      }
    });
  }, []);

  // Initialize internal view & sync native <dialog>.showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (studyGoalsModalOpen) {
      if (!wasOpenRef.current) {
        setSaving(false);
        setApplyingDeckId(null);
        setConfirmDeleteGoalId(null);
        setConfirmPresetDeckId(null);
        const editTarget =
          studyGoalsModalMode === 'edit' && studyGoalsInitialGoalId
            ? goals.find((g) => g.id === studyGoalsInitialGoalId) || null
            : null;
        if (studyGoalsModalMode === 'create' || goals.length === 0) {
          populateFormForCreate(logicalDate);
        } else if (editTarget) {
          populateFormForEdit(editTarget);
        } else {
          setViewMode('overview');
          const initial =
            goals.find(
              (g) => g.id === studyGoalsInitialGoalId && overviewGoals.some((o) => o.id === g.id)
            )?.id ||
            primaryGoal?.id ||
            overviewGoals[0]?.id ||
            null;
          setSelectedGoalId(initial);
        }
      }
      wasOpenRef.current = true;
      if (dialog) {
        delete dialog.dataset.closing;
        dialog.returnValue = '';
        if (!dialog.open && typeof dialog.showModal === 'function') {
          try {
            dialog.showModal();
          } catch {
            // Ignore duplicate showModal in dev HMR
          }
        }
      }
      return;
    }

    wasOpenRef.current = false;
    if (dialog && dialog.open) {
      closeDialogTopLayer(dialog);
    }
  }, [
    studyGoalsModalOpen,
    presence.mounted,
    studyGoalsModalMode,
    studyGoalsInitialGoalId,
    goals,
    overviewGoals,
    primaryGoal,
    logicalDate,
    populateFormForCreate,
    populateFormForEdit,
    closeDialogTopLayer,
  ]);

  // Move focus cleanly to the new step's heading or first input on form enter / step transitions
  useEffect(() => {
    if (!studyGoalsModalOpen || viewMode !== 'form') {
      prevStepRef.current = wizardStep;
      prevViewModeRef.current = viewMode;
      return;
    }
    const enteredForm = prevViewModeRef.current !== 'form';
    const stepChanged = prevStepRef.current !== wizardStep;
    prevViewModeRef.current = viewMode;
    prevStepRef.current = wizardStep;
    if (enteredForm || stepChanged) {
      if (wizardStep === 1 && nameInputRef.current) {
        nameInputRef.current.focus({ preventScroll: true });
      } else {
        stepHeadingRef.current?.focus({ preventScroll: true });
      }
    }
  }, [studyGoalsModalOpen, viewMode, wizardStep]);

  // Keep selectedGoalId valid if active goals list changes after save/delete/archive
  useEffect(() => {
    if (!studyGoalsModalOpen || viewMode !== 'overview') return;
    if (overviewGoals.length === 0) {
      if (endedGoals.length === 0 && !savingRef.current) {
        populateFormForCreate(logicalDate);
      } else {
        setSelectedGoalId(null);
      }
      return;
    }
    if (!selectedGoalId || !overviewGoals.some((g) => g.id === selectedGoalId)) {
      setSelectedGoalId(primaryGoal?.id || overviewGoals[0].id);
    }
  }, [
    studyGoalsModalOpen,
    viewMode,
    overviewGoals,
    endedGoals.length,
    selectedGoalId,
    primaryGoal,
    logicalDate,
    populateFormForCreate,
  ]);

  // Native <dialog> cancel / close listeners (respects saving state)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!presence.mounted || !dialog) return;

    const handleNativeCancel = (e: Event) => {
      if (savingRef.current) {
        e.preventDefault();
        return;
      }
      if (!supportsTopLayerExit() && !('closing' in dialog.dataset)) {
        e.preventDefault();
        closeDialogTopLayer(dialog);
      }
    };

    const handleNativeClose = () => {
      dialog.returnValue = '';
      appActions.closeStudyGoalsModal();
    };

    dialog.addEventListener('cancel', handleNativeCancel);
    dialog.addEventListener('close', handleNativeClose);
    return () => {
      dialog.removeEventListener('cancel', handleNativeCancel);
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, [presence.mounted, closeDialogTopLayer]);

  const deckFullNameById = useMemo(
    () => new Map(decks.map((d) => [d.id, d.fullName || d.name])),
    [decks]
  );

  // Instant, exact real-time calculation for the goal being created/edited
  const livePreviewGoal = useMemo(
    () =>
      computeLiveGoalPreview(
        {
          id: editingGoalId || 'draft_preview',
          title: draftGoalTitle,
          targetDate: draftDate,
          deckIds: draftDeckIds,
          bufferDays: draftBufferDays,
          pinned: draftPinned,
        },
        decks,
        logicalDate,
        dashboard.vacation
      ),
    [
      editingGoalId,
      draftGoalTitle,
      draftDate,
      draftDeckIds,
      draftBufferDays,
      draftPinned,
      decks,
      logicalDate,
      dashboard.vacation,
    ]
  );

  if (!presence.mounted) return null;

  const selectedGoal =
    overviewGoals.find((g) => g.id === selectedGoalId) || overviewGoals[0] || null;

  const canCreateMore = goals.length < MAX_STUDY_GOALS;
  const titleValid = draftGoalTitle.trim().length > 0;
  const dateValid = parseIsoDateUtcMs(draftDate) !== null;
  const step1Valid = titleValid && dateValid;

  const showTitleError = titleInteracted && !titleValid;
  const showDateError = dateInteracted && !dateValid;

  const draftDaysLeft = dateValid ? diffIsoDays(draftDate, logicalDate) : null;

  const handleRequestClose = () => {
    if (saving) return;
    closeDialogTopLayer(dialogRef.current);
  };

  const validateStep1AndFocus = (): boolean => {
    setTitleInteracted(true);
    setDateInteracted(true);
    if (!titleValid) {
      nameInputRef.current?.focus();
      return false;
    }
    if (!dateValid) {
      dateInputRef.current?.focus();
      return false;
    }
    return true;
  };

  const handleGoToStep = (targetStep: WizardStep) => {
    if (saving) return;
    if (targetStep > 1 && !validateStep1AndFocus()) {
      setWizardStep(1);
      return;
    }
    setWizardStep(targetStep);
  };

  const handleToggleDeckInForm = (deckId: string) => {
    const isCurrentlySelected = draftDeckIds.includes(deckId);
    let nextIds: string[];
    if (isCurrentlySelected) {
      nextIds = draftDeckIds.filter((id) => id !== deckId);
    } else {
      const targetFull = deckFullNameById.get(deckId) || '';
      const filtered = targetFull
        ? draftDeckIds.filter((existingId) => {
            const existingFull = deckFullNameById.get(existingId) || '';
            return !(existingFull && existingFull.startsWith(`${targetFull}::`));
          })
        : [...draftDeckIds];
      nextIds = [...filtered, deckId];
    }
    setDraftDeckIds(nextIds);
  };

  const commitGoalDraft = async (overrideDeckIds?: string[]) => {
    if (saving) return;
    if (!validateStep1AndFocus()) {
      setWizardStep(1);
      return;
    }

    const cleanTitle = draftGoalTitle.trim().slice(0, MAX_STUDY_GOAL_TITLE_LEN);
    const cleanDeckIds = dedupeSelectedDeckIds(overrideDeckIds ?? draftDeckIds, decks);
    const clampedBuffer = Math.max(
      0,
      Math.min(60, Math.round(Number(draftBufferDays) || 0))
    );

    setSaving(true);
    try {
      const existingDrafts = toStudyGoalDrafts(goals);
      let nextDrafts: StudyGoalDraft[];
      let targetFocusId = editingGoalId || '';

      if (editingGoalId) {
        nextDrafts = existingDrafts.map((g) => {
          if (g.id === editingGoalId) {
            return {
              ...g,
              title: cleanTitle,
              targetDate: draftDate,
              deckIds: cleanDeckIds,
              bufferDays: clampedBuffer,
              pinned: draftPinned,
              archived: false,
            };
          }
          return draftPinned ? { ...g, pinned: false } : g;
        });
      } else {
        targetFocusId = createGoalId(existingDrafts.length);
        const newDraft: StudyGoalDraft = {
          id: targetFocusId,
          title: cleanTitle,
          targetDate: draftDate,
          deckIds: cleanDeckIds,
          bufferDays: clampedBuffer,
          pinned: draftPinned,
          archived: false,
          createdAt: logicalDate,
        };
        const adjusted = draftPinned
          ? existingDrafts.map((g) => ({ ...g, pinned: false }))
          : existingDrafts;
        nextDrafts = [newDraft, ...adjusted].slice(0, MAX_STUDY_GOALS);
      }

      const ok = await appActions.saveStudyGoals(nextDrafts, t('studyGoalsSavedToast'));
      if (ok) {
        setSelectedGoalId(targetFocusId);
        setViewMode('overview');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wizardStep === 1) {
      if (validateStep1AndFocus()) {
        setWizardStep(2);
      }
      return;
    }
    if (wizardStep === 2) {
      setWizardStep(3);
      return;
    }
    await commitGoalDraft();
  };

  const handlePinGoal = async (goalId: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const nextDrafts = toStudyGoalDrafts(goals).map((g) => ({
        ...g,
        pinned: g.id === goalId,
      }));
      await appActions.saveStudyGoals(nextDrafts, t('studyGoalsSavedToast'));
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveGoal = async (goalId: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const nextDrafts = toStudyGoalDrafts(goals).map((g) =>
        g.id === goalId ? { ...g, archived: true, pinned: false } : g
      );
      await appActions.saveStudyGoals(nextDrafts, t('studyGoalsArchivedToast'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGoal = async (goalId: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const nextDrafts = toStudyGoalDrafts(goals).filter((g) => g.id !== goalId);
      const ok = await appActions.saveStudyGoals(nextDrafts, t('studyGoalsDeletedToast'));
      if (ok) {
        setConfirmDeleteGoalId(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleApplyDeckLimit = async (deckId: string, newPerDay: number) => {
    if (applyingDeckId || saving) return;
    setApplyingDeckId(deckId);
    try {
      const ok = await appActions.applyStudyGoalDeckLimit(deckId, newPerDay);
      if (ok) {
        setConfirmPresetDeckId(null);
      }
    } finally {
      setApplyingDeckId(null);
    }
  };

  const formatCountdownBadgeText = (goal: StudyGoalItem): string => {
    if (goal.isToday || goal.daysLeft === 0) return t('studyGoalTodayShort');
    if (goal.isPassed || goal.daysLeft < 0) return t('studyGoalPassedShort');
    return t('studyGoalDaysLeftShort', { n: goal.daysLeft });
  };

  const formatSharedDecksSummary = (names: string[]): string => {
    if (names.length <= 2) return names.join('、');
    return `${names.slice(0, 2).join('、')} (+${names.length - 2})`;
  };

  const renderVerdictBanner = (goal: StudyGoalItem) => {
    const { pacing } = goal;
    let toneClass =
      'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-primary)]';
    let message = '';

    if (pacing.status === 'completed') {
      toneClass =
        'bg-[var(--status-success-soft)] border-[var(--status-success)]/25 text-[var(--status-success-text)]';
      message = t('studyGoalPacingCompletedBanner');
    } else if (pacing.status === 'passed') {
      toneClass =
        'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)]';
      message = t('studyGoalPacingPassedBanner');
    } else if (hasGoalPacingWarning(goal)) {
      toneClass =
        'bg-[var(--status-warning-soft)] border-[var(--status-warning)]/30 text-[var(--status-warning-text)]';
      message = t('studyGoalPacingBehindBanner', {
        cur: pacing.currentNewPerDayTotal,
        shortfall: pacing.projectedShortfall,
        sug: pacing.suggestedNewPerDayTotal,
      });
    } else {
      toneClass =
        'bg-[var(--status-success-soft)] border-[var(--status-success)]/25 text-[var(--status-success-text)]';
      message = t('studyGoalPacingOnTrackBanner', {
        cur: pacing.currentNewPerDayTotal,
      });
    }

    let estLine: string | null = null;
    if (pacing.status !== 'completed' && pacing.unseenNew > 0) {
      if (pacing.estimatedFinishDate) {
        const formattedEst = formatGoalDateShort(
          pacing.estimatedFinishDate,
          resolvedLang,
          logicalDate
        );
        if (
          pacing.estimatedFinishDate < goal.targetDate &&
          pacing.reviewDaysBeforeExam !== null
        ) {
          estLine = t('studyGoalPacingFinishDateLabel', {
            date: formattedEst,
            days: pacing.reviewDaysBeforeExam,
          });
        } else {
          estLine = `${t('studyGoalHoverEstFinish')}: ${formattedEst}`;
        }
      } else {
        estLine = t('studyGoalPacingNoFinishLimit');
      }
    }

    return (
      <div className={`rounded-xl border px-3.5 py-2.5 space-y-1 ${toneClass}`}>
        <div className="text-[12.5px] font-semibold leading-snug">{message}</div>
        {estLine && <div className="text-[11.5px] opacity-85 tabular-nums">{estLine}</div>}
      </div>
    );
  };

  const wizardSteps: Array<{ step: WizardStep; label: string; completed: boolean }> = [
    { step: 1, label: t('studyGoalStep1Label'), completed: step1Valid && wizardStep > 1 },
    {
      step: 2,
      label: t('studyGoalStep2Label'),
      completed: step1Valid && (wizardStep > 2 || Boolean(editingGoalId)),
    },
    { step: 3, label: t('studyGoalStep3Label'), completed: false },
  ];

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'closerequest' } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      aria-labelledby={titleId}
      className="study-goals-dialog"
    >
      <div className="flex flex-col max-h-[min(86dvh,680px)]">
        {/* Top Modal Header */}
        <header className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {viewMode === 'form' && goals.length > 0 && (
              <Tooltip variant="compact" content={t('backBtn')}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setViewMode('overview')}
                  aria-label={t('backBtn')}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-45 shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1"
                >
                  <svg
                    className="w-4 h-4 rtl:scale-x-[-1]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m15 18-6-6 6-6" />
                  </svg>
                </button>
              </Tooltip>
            )}
            <div className="min-w-0">
              <h2 id={titleId} className="text-[15px] font-bold tracking-tight truncate">
                {viewMode === 'form'
                  ? editingGoalId
                    ? t('studyGoalFormEditTitle')
                    : t('studyGoalFormCreateTitle')
                  : t('studyGoalsModalTitle')}
              </h2>
              {viewMode === 'overview' && (
                <p className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                  {t('studyGoalsModalSub')}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {viewMode === 'overview' &&
              (canCreateMore ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => populateFormForCreate(logicalDate)}
                  className="btn-secondary !h-8 !px-3 !rounded-lg !text-[12px] inline-flex items-center gap-1.5"
                >
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  <span>{t('studyGoalNewBtn')}</span>
                </button>
              ) : (
                <Tooltip
                  variant="compact"
                  content={t('studyGoalLimitReached', { max: MAX_STUDY_GOALS })}
                >
                  <span className="inline-flex">
                    <button
                      type="button"
                      disabled
                      className="btn-secondary !h-8 !px-3 !rounded-lg !text-[12px]"
                    >
                      <span>{t('studyGoalNewBtn')}</span>
                    </button>
                  </span>
                </Tooltip>
              ))}

            <Tooltip variant="compact" content={t('close')} shortcut="Esc">
              <button
                type="button"
                disabled={saving}
                onClick={handleRequestClose}
                aria-label={t('close')}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </Tooltip>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto modal-contain-scroll p-5 space-y-4">
          {viewMode === 'form' ? (
            <form
              id="study-goal-form"
              noValidate
              aria-labelledby={titleId}
              onSubmit={handleFormSubmit}
              className="space-y-4"
            >
              {/* Multi-Step Progress Tracker (<nav><ol> + aria-current="step") */}
              <nav aria-label={t('studyGoalWizardProgressAria')}>
                <ol className="study-goals-stepper">
                  {wizardSteps.map((item) => {
                    const isCurrent = wizardStep === item.step;
                    return (
                      <li key={item.step}>
                        <button
                          type="button"
                          aria-current={isCurrent ? 'step' : undefined}
                          data-completed={item.completed ? 'true' : 'false'}
                          onClick={() => handleGoToStep(item.step)}
                          className="study-goals-step-btn"
                        >
                          <span className="study-goals-step-num tabular-nums" aria-hidden="true">
                            {item.completed && !isCurrent ? (
                              <CheckIcon className="w-2.5 h-2.5" strokeWidth={3} />
                            ) : (
                              item.step
                            )}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </nav>

              {/* STEP 1: Goal Name, Target Date & Pin Switch */}
              {wizardStep === 1 && (
                <div className="space-y-4">
                  <h3
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="sr-only focus:outline-none"
                  >
                    {t('studyGoalStep1Label')}
                  </h3>

                  {/* Goal Title */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor={nameInputId}
                      className="block text-[12.5px] font-semibold text-[var(--text-primary)]"
                    >
                      {t('studyGoalFieldTitleLabel')}{' '}
                      <span aria-hidden="true" className="text-[var(--status-danger-text)]">
                        *
                      </span>
                    </label>
                    <input
                      ref={nameInputRef}
                      id={nameInputId}
                      name="goal_title"
                      type="text"
                      maxLength={MAX_STUDY_GOAL_TITLE_LEN}
                      enterKeyHint="next"
                      required
                      aria-invalid={showTitleError ? 'true' : 'false'}
                      aria-describedby={showTitleError ? nameErrorId : undefined}
                      value={draftGoalTitle}
                      onChange={(e) => setDraftGoalTitle(e.target.value)}
                      onBlur={() => setTitleInteracted(true)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (validateStep1AndFocus()) {
                            setWizardStep(2);
                          }
                        }
                      }}
                      placeholder={t('studyGoalFieldTitlePlaceholder')}
                      className={`settings-text-input study-goal-field-input !w-full ${
                        showTitleError ? 'user-invalid-fallback' : ''
                      }`}
                    />
                    {showTitleError && (
                      <p
                        id={nameErrorId}
                        role="alert"
                        className="text-[11.5px] font-medium text-[var(--status-danger-text)] flex items-center gap-1"
                      >
                        <span aria-hidden="true">!</span>
                        <span>{t('studyGoalErrorTitleRequired')}</span>
                      </p>
                    )}
                  </div>

                  {/* Target Date & Live Days-Left Output */}
                  <div className="space-y-2">
                    <label
                      htmlFor={dateInputId}
                      className="block text-[12.5px] font-semibold text-[var(--text-primary)]"
                    >
                      {t('studyGoalFieldDateLabel')}{' '}
                      <span aria-hidden="true" className="text-[var(--status-danger-text)]">
                        *
                      </span>
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={dateInputRef}
                        id={dateInputId}
                        name="target_date"
                        type="date"
                        required
                        aria-invalid={showDateError ? 'true' : 'false'}
                        aria-describedby={showDateError ? dateErrorId : undefined}
                        value={draftDate}
                        onChange={(e) => setDraftDate(e.target.value)}
                        onBlur={() => setDateInteracted(true)}
                        className={`settings-text-input study-goal-field-input !w-[168px] tabular-nums ${
                          showDateError ? 'user-invalid-fallback' : ''
                        }`}
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        {STUDY_GOAL_QUICK_DAY_OFFSETS.map((offset) => {
                          const presetIso = addDaysToIsoDate(logicalDate, offset);
                          const active = draftDate === presetIso;
                          return (
                            <button
                              key={offset}
                              type="button"
                              onClick={() => {
                                setDraftDate(presetIso);
                                setDateInteracted(true);
                              }}
                              className={`h-7 px-2.5 rounded-lg border text-[11.5px] font-medium tabular-nums cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1 ${
                                active
                                  ? 'bg-[var(--brand-soft)] border-[var(--brand-border)] text-[var(--brand-text)] font-semibold'
                                  : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                              }`}
                            >
                              {t('studyGoalQuickOffsetDays', { n: offset })}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {showDateError && (
                      <p
                        id={dateErrorId}
                        role="alert"
                        className="text-[11.5px] font-medium text-[var(--status-danger-text)] flex items-center gap-1"
                      >
                        <span aria-hidden="true">!</span>
                        <span>{t('studyGoalErrorDateRequired')}</span>
                      </p>
                    )}

                    {/* Instant Days-Left Feedback (<output>) */}
                    {draftDaysLeft !== null && (
                      <output
                        htmlFor={dateInputId}
                        aria-live="polite"
                        className="study-goal-live-output text-[12px] font-medium tabular-nums text-[var(--brand-text)]"
                      >
                        {draftDaysLeft > 0
                          ? t('studyGoalLiveDaysAhead', { n: draftDaysLeft })
                          : draftDaysLeft === 0
                          ? t('studyGoalLiveDaysToday')
                          : t('studyGoalLiveDaysPassed')}
                      </output>
                    )}
                  </div>

                  {/* Pin on Dashboard Native Switch */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 px-3.5 py-2.5 flex items-center justify-between gap-3">
                    <label
                      htmlFor={pinSwitchId}
                      className="text-[12.5px] font-medium text-[var(--text-primary)] cursor-pointer select-none min-w-0 flex-1"
                    >
                      {t('studyGoalFieldPinLabel')}
                    </label>
                    <input
                      id={pinSwitchId}
                      name="pinned"
                      type="checkbox"
                      checked={draftPinned}
                      onChange={(e) => setDraftPinned(e.target.checked)}
                      {...({ switch: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                      {...(supportsNativeSwitch
                        ? {}
                        : { role: 'switch', 'aria-checked': draftPinned })}
                      data-switch-fallback={supportsNativeSwitch ? 'false' : 'true'}
                      className="anki-switch shrink-0"
                    />
                  </div>
                </div>
              )}

              {/* STEP 2: Link Decks with Real-Time Exact Unseen Card Counter */}
              {wizardStep === 2 && (
                <div className="space-y-3.5">
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <h3
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="text-[13.5px] font-semibold text-[var(--text-primary)] focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:rounded"
                    >
                      {t('studyGoalFieldDecksLabel')}
                    </h3>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {t('studyGoalFieldDecksHint')}
                    </span>
                  </div>

                  {/* Live Real-Time Deck & Card Count Summary (<output>) */}
                  <output
                    aria-live="polite"
                    className="study-goal-live-output rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-3.5 py-2.5 space-y-1"
                  >
                    {livePreviewGoal && livePreviewGoal.pacing.hasBoundDecks ? (
                      <>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[12px] font-semibold text-[var(--text-primary)] tabular-nums">
                            {t('studyGoalLiveDeckSummary', {
                              decks: livePreviewGoal.pacing.deckCount,
                              unseen: livePreviewGoal.pacing.unseenNew.toLocaleString(),
                              total: livePreviewGoal.pacing.activeTotal.toLocaleString(),
                            })}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-text)] text-[10px] font-semibold shrink-0">
                            {t('studyGoalLiveCalcBadge')}
                          </span>
                        </div>
                        {livePreviewGoal.daysLeft > 0 && livePreviewGoal.pacing.unseenNew > 0 && (
                          <div className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                            {t('studyGoalLiveDailyEstimate', {
                              n: livePreviewGoal.pacing.suggestedNewPerDayTotal,
                            })}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-[12px] text-[var(--text-secondary)]">
                        {t('studyGoalLiveDeckEmptyHint')}
                      </div>
                    )}
                  </output>

                  {/* Multi-Deck Checklist wrapped in semantic <fieldset> + <legend> */}
                  <fieldset className="border-0 p-0 m-0">
                    <legend className="sr-only">{t('studyGoalFieldDecksLabel')}</legend>
                    {decks.length === 0 ? (
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-3.5 py-4 text-[12px] text-[var(--text-muted)]">
                        {t('studyGoalDecksEmpty')}
                      </div>
                    ) : (
                      <div className="max-h-[240px] overflow-y-auto modal-contain-scroll rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/30 divide-y divide-[var(--border-subtle)]/70">
                        {decks.map((deck) => {
                          const directChecked = draftDeckIds.includes(deck.id);
                          const myFull = deck.fullName || deck.name;
                          const coveredByAncestor =
                            !directChecked &&
                            draftDeckIds.some((selectedId) => {
                              const ancFull = deckFullNameById.get(selectedId) || '';
                              return Boolean(ancFull) && myFull.startsWith(`${ancFull}::`);
                            });
                          const checked = directChecked || coveredByAncestor;
                          const { activeCards, unseenNew } = resolveDeckUnseenCount(deck);
                          const curRate = Math.max(0, Math.round(deck.options?.newPerDay ?? 20));
                          return (
                            <label
                              key={deck.id}
                              style={{ paddingInlineStart: `${12 + Math.min(4, deck.depth) * 16}px` }}
                              className={`pe-3 py-2.5 flex items-center justify-between gap-2.5 text-[12.5px] transition-colors ${
                                coveredByAncestor
                                  ? 'opacity-65 cursor-default'
                                  : 'hover:bg-[var(--bg-subtle)] cursor-pointer'
                              }`}
                            >
                              <span className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  name="linked_decks"
                                  value={deck.id}
                                  checked={checked}
                                  disabled={coveredByAncestor}
                                  onChange={() => handleToggleDeckInForm(deck.id)}
                                  className="w-4 h-4 rounded accent-[var(--brand)] shrink-0 cursor-pointer disabled:cursor-default"
                                />
                                <span className="truncate font-medium text-[var(--text-primary)]">
                                  {deck.name}
                                </span>
                              </span>
                              <span className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                                {coveredByAncestor ? (
                                  <span>{t('studyGoalCoveredByParent')}</span>
                                ) : (
                                  <>
                                    <span
                                      className={
                                        unseenNew > 0
                                          ? 'font-semibold text-[var(--text-secondary)]'
                                          : ''
                                      }
                                    >
                                      {t('studyGoalDeckRowUnseen', {
                                        unseen: unseenNew.toLocaleString(),
                                        total: activeCards.toLocaleString(),
                                      })}
                                    </span>
                                    <span aria-hidden="true" className="opacity-45">
                                      ·
                                    </span>
                                    <span>{t('studyGoalDeckCurrentRate', { n: curRate })}</span>
                                  </>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </fieldset>
                </div>
              )}

              {/* STEP 3: Review Buffer & Live Real-Time Pacing Forecast */}
              {wizardStep === 3 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      className="text-[13.5px] font-semibold text-[var(--text-primary)] focus:outline-none focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:rounded"
                    >
                      {t('studyGoalPacingSummaryTitle')}
                    </h3>
                    <span className="px-2 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-text)] text-[10.5px] font-semibold">
                      {t('studyGoalLiveCalcBadge')}
                    </span>
                  </div>

                  {/* Pre-Exam Review Buffer Fieldset */}
                  {livePreviewGoal && livePreviewGoal.pacing.hasBoundDecks && (
                    <fieldset className="border-0 p-0 m-0 space-y-2">
                      <legend className="text-[12.5px] font-semibold text-[var(--text-primary)] p-0">
                        {t('studyGoalFieldBufferLabel')}
                      </legend>
                      <p id={bufferHintId} className="text-[11px] text-[var(--text-muted)]">
                        {t('studyGoalFieldBufferHint')}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="settings-segmented-bar inline-flex items-center">
                          {STUDY_GOAL_BUFFER_PRESETS.map((preset) => {
                            const active = draftBufferDays === preset;
                            return (
                              <button
                                key={preset}
                                type="button"
                                data-selected={active ? 'true' : 'false'}
                                onClick={() => setDraftBufferDays(preset)}
                                className="settings-segmented-option !px-2.5 !py-1 !text-[11.5px] tabular-nums"
                              >
                                {preset} {t('daysUnit')}
                              </button>
                            );
                          })}
                        </div>
                        <label
                          htmlFor={bufferInputId}
                          className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)]"
                        >
                          <span>{t('studyGoalBufferCustomLabel')}</span>
                          <input
                            id={bufferInputId}
                            name="buffer_days"
                            type="number"
                            inputMode="numeric"
                            enterKeyHint="done"
                            min={0}
                            max={60}
                            aria-describedby={bufferHintId}
                            value={draftBufferDays}
                            onChange={(e) => {
                              const raw = parseInt(e.target.value, 10);
                              setDraftBufferDays(
                                Number.isFinite(raw) ? Math.max(0, Math.min(60, raw)) : 0
                              );
                            }}
                            className="settings-text-input !w-[68px] !h-7 !px-2 text-center tabular-nums"
                          />
                        </label>
                      </div>
                    </fieldset>
                  )}

                  {/* Live Real-Time Pacing Forecast (<output>) */}
                  {livePreviewGoal && (
                    <output
                      htmlFor={`${dateInputId} ${bufferInputId}`}
                      aria-live="polite"
                      className="study-goal-live-output rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <div className="text-[14px] font-bold text-[var(--text-primary)] truncate">
                            {draftGoalTitle.trim()}
                          </div>
                          <div className="text-[11.5px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                            {t('studyGoalHoverTargetDate')}:{' '}
                            {formatGoalDateShort(draftDate, resolvedLang, logicalDate)}{' '}
                            <span className="text-[var(--text-muted)]">({draftDate})</span>
                          </div>
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full border border-[var(--brand-border)] bg-[var(--brand-soft)] text-[var(--brand-text)] text-[11px] font-semibold tabular-nums shrink-0">
                          {formatCountdownBadgeText(livePreviewGoal)}
                        </span>
                      </div>

                      {livePreviewGoal.pacing.hasBoundDecks ? (
                        <>
                          <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]/80">
                            <div className="flex items-center justify-between gap-2 text-[11.5px] flex-wrap tabular-nums">
                              <span className="text-[var(--text-secondary)]">
                                {t('studyGoalPacingStudiedProgress', {
                                  done: livePreviewGoal.pacing.studiedCount.toLocaleString(),
                                  total: livePreviewGoal.pacing.activeTotal.toLocaleString(),
                                  pct: livePreviewGoal.pacing.studiedPct,
                                })}
                              </span>
                              <strong className="text-[var(--text-primary)]">
                                {t('studyGoalPacingUnseenCount', {
                                  n: livePreviewGoal.pacing.unseenNew.toLocaleString(),
                                })}
                              </strong>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[var(--dashboard-track)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-[width] duration-200"
                                style={{
                                  width: `${Math.max(
                                    livePreviewGoal.pacing.studiedPct,
                                    livePreviewGoal.pacing.studiedCount > 0 ? 3 : 0
                                  )}%`,
                                  backgroundColor:
                                    livePreviewGoal.pacing.status === 'completed'
                                      ? 'var(--status-success)'
                                      : 'var(--brand)',
                                }}
                              />
                            </div>
                          </div>

                          {livePreviewGoal.daysLeft > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[11px] text-[var(--text-secondary)] tabular-nums">
                                {t('studyGoalPacingWindowBadge', {
                                  n: livePreviewGoal.pacing.newCardWindowDays,
                                })}
                              </span>
                              {livePreviewGoal.pacing.inSprintBuffer ? (
                                <span className="px-2 py-0.5 rounded-md border border-[var(--status-warning)]/30 bg-[var(--status-warning-soft)] text-[11px] font-medium text-[var(--status-warning-text)]">
                                  {t('studyGoalPacingSprintBadge')}
                                </span>
                              ) : (
                                livePreviewGoal.pacing.effectiveBufferDays > 0 && (
                                  <span className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[11px] text-[var(--text-secondary)] tabular-nums">
                                    {t('studyGoalPacingBufferBadge', {
                                      n: livePreviewGoal.pacing.effectiveBufferDays,
                                    })}
                                  </span>
                                )
                              )}
                              {livePreviewGoal.pacing.vacationOverlapDays > 0 && (
                                <span className="px-2 py-0.5 rounded-md border border-[var(--status-info)]/30 bg-[var(--status-info-soft)] text-[11px] font-medium text-[var(--status-info-text)] tabular-nums">
                                  {t('studyGoalPacingVacationDeductedBadge', {
                                    n: livePreviewGoal.pacing.vacationOverlapDays,
                                  })}
                                </span>
                              )}
                            </div>
                          )}

                          {renderVerdictBanner(livePreviewGoal)}

                          {/* Live Per-Deck Breakdown Preview */}
                          <div className="space-y-1.5">
                            {livePreviewGoal.pacing.decks.map((d) => (
                              <div
                                key={d.deckId}
                                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 flex items-center justify-between gap-2 text-[11.5px]"
                              >
                                <div className="min-w-0 flex items-center gap-1.5">
                                  <span className="font-semibold text-[var(--text-primary)] truncate">
                                    {d.fullName}
                                  </span>
                                  {d.isPresetShared && (
                                    <span className="px-1.5 py-0.25 rounded bg-[var(--bg-subtle)] text-[10px] text-[var(--text-muted)] shrink-0">
                                      {t('studyGoalSharedPresetTag')}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 tabular-nums text-[var(--text-secondary)] shrink-0">
                                  <span>
                                    {t('studyGoalPacingUnseenCount', {
                                      n: d.unseenNew.toLocaleString(),
                                    })}
                                  </span>
                                  <span aria-hidden="true" className="opacity-45">
                                    ·
                                  </span>
                                  <span>{t('studyGoalDeckCurrentRate', { n: d.currentNewPerDay })}</span>
                                  {livePreviewGoal.daysLeft > 0 && d.unseenNew > 0 && (
                                    <>
                                      <span aria-hidden="true" className="opacity-45">
                                        →
                                      </span>
                                      <span
                                        className={
                                          d.status === 'behind'
                                            ? 'font-semibold text-[var(--status-warning-text)]'
                                            : 'font-semibold text-[var(--brand-text)]'
                                        }
                                      >
                                        {t('studyGoalDeckSuggestedRate', {
                                          n: d.suggestedNewPerDay,
                                        })}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      ) : (
                        <div className="pt-2 border-t border-[var(--border-subtle)]/80 flex items-center justify-between gap-3 flex-wrap">
                          <span className="text-[12px] text-[var(--text-secondary)]">
                            {t('studyGoalPacingUnboundPrompt')}
                          </span>
                          <button
                            type="button"
                            onClick={() => setWizardStep(2)}
                            className="btn-secondary !h-7 !px-2.5 !rounded-lg !text-[11px] shrink-0"
                          >
                            {t('studyGoalPacingBindDecksBtn')}
                          </button>
                        </div>
                      )}
                    </output>
                  )}
                </div>
              )}

              {/* Step-Aware Form Footer */}
              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div>
                  {wizardStep > 1 ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setWizardStep((prev) => (prev === 3 ? 2 : 1))}
                      className="btn-secondary !h-8 !px-3.5 !rounded-lg !text-[12px]"
                    >
                      {t('studyGoalPrevStepBtn')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        if (goals.length > 0) {
                          setViewMode('overview');
                        } else {
                          handleRequestClose();
                        }
                      }}
                      className="btn-secondary !h-8 !px-3.5 !rounded-lg !text-[12px]"
                    >
                      {t('studyGoalCancelBtn')}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {wizardStep === 2 && draftDeckIds.length === 0 && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void commitGoalDraft([])}
                      className="btn-secondary !h-8 !px-3.5 !rounded-lg !text-[12px]"
                    >
                      {t('studyGoalSkipDecksSaveBtn')}
                    </button>
                  )}

                  {wizardStep < 3 ? (
                    <button
                      type="submit"
                      disabled={saving}
                      className="btn-primary !h-8 !px-4 !rounded-lg !text-[12px]"
                    >
                      {t('studyGoalNextStepBtn')}
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={saving}
                      className="btn-primary !h-8 !px-4 !rounded-lg !text-[12px]"
                    >
                      {t('studyGoalSaveBtn')}
                    </button>
                  )}
                </div>
              </div>
            </form>
          ) : (
            <>
              {/* Multi-Goal Switcher Pills */}
              {overviewGoals.length >= 2 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {overviewGoals.map((goal) => {
                    const active = goal.id === selectedGoal?.id;
                    const isPrimary = goal.id === primaryGoal?.id;
                    return (
                      <button
                        key={goal.id}
                        type="button"
                        onClick={() => {
                          setSelectedGoalId(goal.id);
                          setConfirmDeleteGoalId(null);
                          setConfirmPresetDeckId(null);
                        }}
                        className={`h-7 px-2.5 rounded-full border text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1 ${
                          active
                            ? 'bg-[var(--brand-soft)] border-[var(--brand-border)] text-[var(--brand-text)] font-semibold'
                            : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--brand-border)]'
                        }`}
                      >
                        {isPrimary && (
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-[var(--brand)] shrink-0"
                          />
                        )}
                        <span className="max-w-[140px] truncate">{goal.title}</span>
                        <span className="opacity-70 tabular-nums shrink-0">
                          {formatCountdownBadgeText(goal)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Active / Selected Goal Overview Card */}
              {selectedGoal ? (
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 p-4 space-y-4">
                  {/* Hero Title + Remaining Badge + Goal Actions */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-[16px] font-bold tracking-tight text-[var(--text-primary)] truncate">
                          {selectedGoal.title}
                        </h3>
                        {(() => {
                          const tone = getGoalCapsuleTone(selectedGoal);
                          const badgeClass =
                            tone === 'today'
                              ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] border-[var(--brand-border)]'
                              : tone === 'urgent'
                              ? 'bg-[var(--status-warning-soft)] text-[var(--status-warning-text)] border-[var(--status-warning)]/30'
                              : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-subtle)]';
                          return (
                            <span
                              className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold tabular-nums shrink-0 ${badgeClass}`}
                            >
                              {formatCountdownBadgeText(selectedGoal)}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                        {t('studyGoalHoverTargetDate')}:{' '}
                        {formatGoalDateShort(selectedGoal.targetDate, resolvedLang, logicalDate)}{' '}
                        <span className="text-[var(--text-muted)]">({selectedGoal.targetDate})</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {!selectedGoal.isPassed &&
                        (selectedGoal.pinned ? (
                          <span className="h-7 px-2.5 rounded-lg bg-[var(--brand-soft)] border border-[var(--brand-border)] text-[var(--brand-text)] text-[11px] font-semibold inline-flex items-center gap-1">
                            <CheckIcon className="w-3 h-3 shrink-0" />
                            <span>{t('studyGoalPinnedBadge')}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handlePinGoal(selectedGoal.id)}
                            className="btn-secondary !h-7 !px-2.5 !rounded-lg !text-[11px]"
                          >
                            {t('studyGoalPinBtn')}
                          </button>
                        ))}

                      {selectedGoal.isPassed && !selectedGoal.archived && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleArchiveGoal(selectedGoal.id)}
                          className="btn-secondary !h-7 !px-2.5 !rounded-lg !text-[11px]"
                        >
                          {t('studyGoalArchiveBtn')}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => populateFormForEdit(selectedGoal)}
                        className="btn-secondary !h-7 !px-2.5 !rounded-lg !text-[11px]"
                      >
                        {t('studyGoalEditBtn')}
                      </button>

                      {confirmDeleteGoalId === selectedGoal.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleDeleteGoal(selectedGoal.id)}
                            className="h-7 px-2.5 rounded-lg bg-[var(--status-danger)] text-white text-[11px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-45"
                          >
                            {t('studyGoalDeleteConfirmBtn')}
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setConfirmDeleteGoalId(null)}
                            className="btn-secondary !h-7 !px-2 !rounded-lg !text-[11px]"
                          >
                            {t('studyGoalCancelBtn')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setConfirmDeleteGoalId(selectedGoal.id)}
                          className="h-7 px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--status-danger-text)] hover:bg-[var(--status-danger-soft)] hover:border-[var(--status-danger)]/35 text-[11px] font-medium cursor-pointer transition-colors disabled:opacity-45"
                        >
                          {t('studyGoalDeleteBtn')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Bound Decks Pacing Block OR Unbound Prompt */}
                  {selectedGoal.pacing.hasBoundDecks ? (
                    <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]/80">
                      {/* Progress Header + Bar */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[12px] flex-wrap">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {t('studyGoalPacingSummaryTitle')}
                          </span>
                          <span className="text-[var(--text-secondary)] tabular-nums">
                            {t('studyGoalPacingStudiedProgress', {
                              done: selectedGoal.pacing.studiedCount.toLocaleString(),
                              total: selectedGoal.pacing.activeTotal.toLocaleString(),
                              pct: selectedGoal.pacing.studiedPct,
                            })}{' '}
                            ·{' '}
                            <strong className="text-[var(--text-primary)]">
                              {t('studyGoalPacingUnseenCount', {
                                n: selectedGoal.pacing.unseenNew.toLocaleString(),
                              })}
                            </strong>
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[var(--dashboard-track)] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-[width] duration-300"
                            style={{
                              width: `${Math.max(
                                selectedGoal.pacing.studiedPct,
                                selectedGoal.pacing.studiedCount > 0 ? 3 : 0
                              )}%`,
                              backgroundColor:
                                selectedGoal.pacing.status === 'completed'
                                  ? 'var(--status-success)'
                                  : 'var(--brand)',
                            }}
                          />
                        </div>
                      </div>

                      {/* Pacing Parameters Metadata Chips */}
                      {selectedGoal.daysLeft > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[11px] text-[var(--text-secondary)] tabular-nums">
                            {t('studyGoalPacingWindowBadge', {
                              n: selectedGoal.pacing.newCardWindowDays,
                            })}
                          </span>
                          {selectedGoal.pacing.inSprintBuffer ? (
                            <span className="px-2 py-0.5 rounded-md border border-[var(--status-warning)]/30 bg-[var(--status-warning-soft)] text-[11px] font-medium text-[var(--status-warning-text)]">
                              {t('studyGoalPacingSprintBadge')}
                            </span>
                          ) : (
                            selectedGoal.pacing.effectiveBufferDays > 0 && (
                              <span className="px-2 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[11px] text-[var(--text-secondary)] tabular-nums">
                                {t('studyGoalPacingBufferBadge', {
                                  n: selectedGoal.pacing.effectiveBufferDays,
                                })}
                              </span>
                            )
                          )}
                          {selectedGoal.pacing.vacationOverlapDays > 0 && (
                            <span className="px-2 py-0.5 rounded-md border border-[var(--status-info)]/30 bg-[var(--status-info-soft)] text-[11px] font-medium text-[var(--status-info-text)] tabular-nums">
                              {t('studyGoalPacingVacationDeductedBadge', {
                                n: selectedGoal.pacing.vacationOverlapDays,
                              })}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Verdict Banner */}
                      {renderVerdictBanner(selectedGoal)}

                      {/* Per-Deck Breakdown Rows */}
                      <div className="space-y-2">
                        {selectedGoal.pacing.decks.map((d) => {
                          const canApplySuggested =
                            selectedGoal.daysLeft > 0 &&
                            d.unseenNew > 0 &&
                            d.suggestedNewPerDay !== d.currentNewPerDay;
                          const isConfirmingShared = confirmPresetDeckId === d.deckId;
                          const isApplying = applyingDeckId === d.deckId;
                          return (
                            <div
                              key={d.deckId}
                              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                                    {d.fullName}
                                  </div>
                                  <div className="flex items-center gap-2 flex-wrap text-[11px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                                    <span>
                                      {t('studyGoalPacingUnseenCount', {
                                        n: d.unseenNew.toLocaleString(),
                                      })}
                                    </span>
                                    <span aria-hidden="true" className="opacity-45">
                                      ·
                                    </span>
                                    <span>
                                      {t('studyGoalDeckCurrentRate', { n: d.currentNewPerDay })}
                                    </span>
                                    {selectedGoal.daysLeft > 0 && d.unseenNew > 0 && (
                                      <>
                                        <span aria-hidden="true" className="opacity-45">
                                          ·
                                        </span>
                                        <span
                                          className={
                                            d.status === 'behind'
                                              ? 'font-semibold text-[var(--status-warning-text)]'
                                              : 'font-semibold text-[var(--brand-text)]'
                                          }
                                        >
                                          {t('studyGoalDeckSuggestedRate', {
                                            n: d.suggestedNewPerDay,
                                          })}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {canApplySuggested && !isConfirmingShared && (
                                    <button
                                      type="button"
                                      disabled={isApplying || saving}
                                      onClick={() => {
                                        if (d.isPresetShared) {
                                          setConfirmPresetDeckId(d.deckId);
                                        } else {
                                          void handleApplyDeckLimit(
                                            d.deckId,
                                            d.suggestedNewPerDay
                                          );
                                        }
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-[var(--brand-soft)] border border-[var(--brand-border)] text-[var(--brand-text)] hover:bg-[var(--brand-soft-strong)] text-[11px] font-semibold tabular-nums cursor-pointer transition-colors disabled:opacity-45"
                                    >
                                      {t('studyGoalDeckApplyBtn', {
                                        n: d.suggestedNewPerDay,
                                      })}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isApplying || saving}
                                    onClick={() => appActions.openDeckOptionsFromGoals(d.deckId)}
                                    className="btn-secondary !h-7 !px-2.5 !rounded-lg !text-[11px]"
                                  >
                                    {t('studyGoalDeckGoOptionsBtn')}
                                  </button>
                                </div>
                              </div>

                              {/* Inline Shared Preset Safety Confirmation */}
                              {isConfirmingShared && (
                                <div className="rounded-lg border border-[var(--status-warning)]/30 bg-[var(--status-warning-soft)] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-[11px] text-[var(--status-warning-text)] font-medium leading-snug flex-1 min-w-[200px]">
                                    {t('studyGoalPresetSharedWarn', {
                                      preset: d.presetName,
                                      decks: formatSharedDecksSummary(d.sharedDeckNames),
                                    })}
                                  </p>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={isApplying || saving}
                                      onClick={() =>
                                        void handleApplyDeckLimit(d.deckId, d.suggestedNewPerDay)
                                      }
                                      className="h-6.5 px-2.5 rounded-md bg-[var(--brand)] text-white text-[11px] font-semibold cursor-pointer hover:opacity-90 disabled:opacity-45"
                                    >
                                      {t('studyGoalPresetConfirmApplyBtn')}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isApplying || saving}
                                      onClick={() => setConfirmPresetDeckId(null)}
                                      className="btn-secondary !h-6.5 !px-2 !rounded-md !text-[11px]"
                                    >
                                      {t('studyGoalCancelBtn')}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-card)]/70 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-[12px] text-[var(--text-secondary)]">
                        {t('studyGoalPacingUnboundPrompt')}
                      </p>
                      <button
                        type="button"
                        onClick={() => populateFormForEdit(selectedGoal, { initialStep: 2 })}
                        className="btn-secondary !h-7 !px-3 !rounded-lg !text-[11.5px] shrink-0"
                      >
                        {t('studyGoalPacingBindDecksBtn')}
                      </button>
                    </div>
                  )}
                </section>
              ) : (
                <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 px-5 py-7 text-center space-y-2.5">
                  <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                    {t('studyGoalEmptyTitle')}
                  </div>
                  <p className="text-[12px] text-[var(--text-secondary)] max-w-[340px] mx-auto">
                    {t('studyGoalEmptySub')}
                  </p>
                  {canCreateMore && (
                    <button
                      type="button"
                      onClick={() => populateFormForCreate(logicalDate)}
                      className="btn-primary !h-8 !px-4 !rounded-lg !text-[12px] mt-1"
                    >
                      {t('studyGoalNewBtn')}
                    </button>
                  )}
                </div>
              )}

              {/* Ended / Archived Collapsible History */}
              {endedGoals.length > 0 && (
                <details className="studio-details rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/30">
                  <summary className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] font-medium text-[var(--text-secondary)] cursor-pointer select-none list-none">
                    <span>{t('studyGoalEndedToggle', { n: endedGoals.length })}</span>
                    <svg
                      className="w-3.5 h-3.5 studio-details-chevron text-[var(--text-muted)] shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </summary>
                  <div className="px-3.5 pb-3 pt-1 space-y-2 border-t border-[var(--border-subtle)]/70">
                    {endedGoals.map((goal) => (
                      <div
                        key={goal.id}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[12px] font-semibold text-[var(--text-primary)] truncate">
                            {goal.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {formatGoalDateShort(goal.targetDate, resolvedLang, logicalDate)} ·{' '}
                            {goal.targetDate}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => populateFormForEdit(goal, { reuseAsNewFuture: true })}
                            className="btn-secondary !h-7 !px-2.5 !rounded-lg !text-[11px]"
                          >
                            {t('studyGoalRescheduleBtn')}
                          </button>
                          {confirmDeleteGoalId === goal.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleDeleteGoal(goal.id)}
                                className="h-7 px-2 rounded-lg bg-[var(--status-danger)] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {t('studyGoalDeleteConfirmBtn')}
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setConfirmDeleteGoalId(null)}
                                className="btn-secondary !h-7 !px-2 !rounded-lg !text-[11px]"
                              >
                                {t('studyGoalCancelBtn')}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => setConfirmDeleteGoalId(goal.id)}
                              className="h-7 px-2 rounded-lg border border-[var(--border-subtle)] text-[var(--status-danger-text)] hover:bg-[var(--status-danger-soft)] text-[11px] cursor-pointer"
                            >
                              {t('studyGoalDeleteBtn')}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
};
