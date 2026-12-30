import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { StudyGoalDraft, StudyGoalItem } from '../../bridge/pycmd';
import { usePresence } from '../../hooks/usePresence';
import { isRtlLanguage, translate, type TranslationKey } from '../../i18n/translations';
import { appActions, useAppStore } from '../../stores/useAppStore';
import { runStudyGoalTransition } from '../../utils/viewTransition';
import {
  addDaysToIsoDate,
  buildStudyGoalTimelineSegments,
  computeLiveGoalPreview,
  dedupeSelectedDeckIds,
  DEFAULT_STUDY_GOAL_BUFFER_DAYS,
  diffIsoDays,
  ensureSoleActiveGoalPinned,
  formatGoalDateShort,
  getGoalBehindAdjustableDecks,
  getGoalCapsuleTone,
  hasGoalPacingWarning,
  isStudyGoalPinRequired,
  MAX_STUDY_GOAL_TITLE_LEN,
  MAX_STUDY_GOALS,
  parseIsoDateUtcMs,
  partitionStudyGoals,
  resolveDeckUnseenCount,
  resolveDefaultWizardBufferDays,
  resolveLocalLogicalDate,
  toStudyGoalDrafts,
} from '../../utils/studyGoals';
import { formatPickerDisplayDate } from '../../utils/datePicker';
import { CheckIcon, CloseIcon } from '../common/Icons';
import { StudioDatePicker } from '../common/StudioDatePicker';
import {
  CountdownCreatedIllustration,
  hasIllustrationPack,
} from '../common/ThemeIllustrations';
import { Tooltip } from '../common/Tooltip';

type ModalViewMode = 'overview' | 'form' | 'created';
type WizardStep = 1 | 2 | 3;
type DiscardTarget = 'close' | 'overview' | null;

interface CreatedGoalCelebration {
  id: string;
  title: string;
  targetDate: string;
  daysLeft: number;
  hasBoundDecks: boolean;
  deckCount: number;
  pacingStatus: string;
  suggestedNewPerDayTotal: number;
}

interface FormInitialSnapshot {
  title: string;
  targetDate: string;
  deckIdsKey: string;
  bufferDays: number;
  pinned: boolean;
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const WIZARD_DECK_SEARCH_THRESHOLD = 8;

const WIZARD_QUICK_DATE_CHIPS: ReadonlyArray<{ offset: number; labelKey: TranslationKey }> = [
  { offset: 14, labelKey: 'studyGoalQuick2Weeks' },
  { offset: 30, labelKey: 'studyGoalQuick1Month' },
  { offset: 60, labelKey: 'studyGoalQuick2Months' },
  { offset: 90, labelKey: 'studyGoalQuick3Months' },
];

function serializeDeckIdsKey(ids: string[]): string {
  return [...ids].sort().join(',');
}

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
    accentColor,
    showIllustrations,
    showShortcutHints,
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
  const isRtl = isRtlLanguage(resolvedLang);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const dialogSurfaceRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLButtonElement | null>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const stepViewportRef = useRef<HTMLDivElement | null>(null);
  const keepEditingBtnRef = useRef<HTMLButtonElement | null>(null);
  const createdDoneBtnRef = useRef<HTMLButtonElement | null>(null);

  const titleId = useId();
  const nameInputId = useId();
  const nameErrorId = useId();
  const dateInputId = useId();
  const dateLabelId = useId();
  const dateErrorId = useId();
  const deckSearchId = useId();
  const bufferInputId = useId();
  const pinSwitchId = useId();
  const discardMsgId = useId();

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
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const [stepAnimDir, setStepAnimDir] = useState<'none' | 'forward' | 'backward'>('none');
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [draftGoalTitle, setDraftGoalTitle] = useState<string>('');
  const [draftDate, setDraftDate] = useState<string>(() => addDaysToIsoDate(logicalDate, 30));
  const [draftDeckIds, setDraftDeckIds] = useState<string[]>([]);
  const [deckQuery, setDeckQuery] = useState<string>('');
  const [draftBufferDays, setDraftBufferDays] = useState<number>(DEFAULT_STUDY_GOAL_BUFFER_DAYS);
  const [bufferTouched, setBufferTouched] = useState<boolean>(false);
  const [draftPinned, setDraftPinned] = useState<boolean>(true);
  const [discardConfirmTarget, setDiscardConfirmTarget] = useState<DiscardTarget>(null);
  const [createdGoalCelebration, setCreatedGoalCelebration] =
    useState<CreatedGoalCelebration | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');

  // Deferred validation flags (shown only after blur or Next/Submit attempt)
  const [titleInteracted, setTitleInteracted] = useState<boolean>(false);
  const [dateInteracted, setDateInteracted] = useState<boolean>(false);

  const [saving, setSaving] = useState<boolean>(false);
  const [applyingDeckId, setApplyingDeckId] = useState<string | null>(null);
  const [applyingGoalId, setApplyingGoalId] = useState<string | null>(null);
  const [confirmPresetDeckId, setConfirmPresetDeckId] = useState<string | null>(null);
  const [confirmDeleteGoalId, setConfirmDeleteGoalId] = useState<string | null>(null);

  const savingRef = useRef<boolean>(false);
  const isFormDirtyRef = useRef<boolean>(false);
  const wasOpenRef = useRef<boolean>(false);
  const prevStepRef = useRef<WizardStep>(1);
  const prevViewModeRef = useRef<ModalViewMode>(viewMode);
  const pendingHeightFromRef = useRef<number | null>(null);
  const announceTimerRef = useRef<number | null>(null);
  const initialFormSnapshotRef = useRef<FormInitialSnapshot>({
    title: '',
    targetDate: addDaysToIsoDate(logicalDate, 30),
    deckIdsKey: '',
    bufferDays: DEFAULT_STUDY_GOAL_BUFFER_DAYS,
    pinned: true,
  });

  savingRef.current = saving;

  const clearPoliteAnnounce = useCallback(() => {
    if (announceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(announceTimerRef.current);
      announceTimerRef.current = null;
    }
    setLiveAnnouncement('');
  }, []);

  const schedulePoliteAnnounce = useCallback((message: string, delayMs = 420) => {
    if (typeof window === 'undefined') return;
    if (announceTimerRef.current !== null) {
      window.clearTimeout(announceTimerRef.current);
    }
    setLiveAnnouncement('');
    if (!message.trim()) {
      announceTimerRef.current = null;
      return;
    }
    announceTimerRef.current = window.setTimeout(() => {
      setLiveAnnouncement(message);
      announceTimerRef.current = null;
    }, delayMs);
  }, []);

  useEffect(() => clearPoliteAnnounce, [clearPoliteAnnounce]);

  const populateFormForCreate = useCallback(
    (defaultDateBase: string) => {
      const hasPinnedActive = goals.some((g) => !g.archived && g.daysLeft >= 0 && g.pinned);
      const nextDate = addDaysToIsoDate(defaultDateBase, 30);
      const nextPinned = isStudyGoalPinRequired(goals, null, 30) || !hasPinnedActive;
      initialFormSnapshotRef.current = {
        title: '',
        targetDate: nextDate,
        deckIdsKey: '',
        bufferDays: DEFAULT_STUDY_GOAL_BUFFER_DAYS,
        pinned: nextPinned,
      };
      setEditingGoalId(null);
      setDraftGoalTitle('');
      setDraftDate(nextDate);
      setDraftDeckIds([]);
      setDeckQuery('');
      setDraftBufferDays(DEFAULT_STUDY_GOAL_BUFFER_DAYS);
      setBufferTouched(false);
      setDraftPinned(nextPinned);
      setTitleInteracted(false);
      setDateInteracted(false);
      setDiscardConfirmTarget(null);
      clearPoliteAnnounce();
      setStepDirection(1);
      setStepAnimDir('none');
      setWizardStep(1);
      prevStepRef.current = 1;
      setConfirmDeleteGoalId(null);
      setConfirmPresetDeckId(null);
      setViewMode('form');
    },
    [goals, clearPoliteAnnounce]
  );

  const populateFormForEdit = useCallback(
    (goal: StudyGoalItem, opts?: { reuseAsNewFuture?: boolean; initialStep?: WizardStep }) => {
      const reuse = Boolean(opts?.reuseAsNewFuture);
      const nextDate =
        reuse && goal.daysLeft < 0 ? addDaysToIsoDate(logicalDate, 30) : goal.targetDate;
      const targetStep: WizardStep = opts?.initialStep || 1;
      const nextDeckIds = dedupeSelectedDeckIds(goal.deckIds || [], decks);
      const nextDaysLeft =
        parseIsoDateUtcMs(nextDate) !== null ? diffIsoDays(nextDate, logicalDate) : goal.daysLeft;
      const nextPinned =
        reuse || isStudyGoalPinRequired(goals, goal.id, nextDaysLeft)
          ? true
          : Boolean(goal.pinned);
      initialFormSnapshotRef.current = {
        title: goal.title,
        targetDate: nextDate,
        deckIdsKey: serializeDeckIdsKey(nextDeckIds),
        bufferDays: goal.bufferDays,
        pinned: nextPinned,
      };
      setEditingGoalId(goal.id);
      setDraftGoalTitle(goal.title);
      setDraftDate(nextDate);
      setDraftDeckIds(nextDeckIds);
      setDeckQuery('');
      setDraftBufferDays(goal.bufferDays);
      setBufferTouched(true);
      setDraftPinned(nextPinned);
      setTitleInteracted(false);
      setDateInteracted(false);
      setDiscardConfirmTarget(null);
      clearPoliteAnnounce();
      setStepDirection(1);
      setStepAnimDir('none');
      setWizardStep(targetStep);
      prevStepRef.current = targetStep;
      setConfirmDeleteGoalId(null);
      setConfirmPresetDeckId(null);
      setViewMode('form');
    },
    [decks, goals, logicalDate, clearPoliteAnnounce]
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
        setCreatedGoalCelebration(null);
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

  // Move focus cleanly to the primary action on entering the created ceremony screen
  useEffect(() => {
    if (!studyGoalsModalOpen || viewMode !== 'created') return;
    const raf =
      typeof window !== 'undefined'
        ? window.requestAnimationFrame(() => {
            createdDoneBtnRef.current?.focus({ preventScroll: true });
          })
        : null;
    return () => {
      if (raf !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(raf);
      }
    };
  }, [studyGoalsModalOpen, viewMode]);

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

  // Smoothly animate step viewport height changes when switching steps (respects reduced motion)
  useIsomorphicLayoutEffect(() => {
    const prevHeight = pendingHeightFromRef.current;
    pendingHeightFromRef.current = null;
    if (prevHeight === null || viewMode !== 'form') return;
    const viewport = stepViewportRef.current;
    if (!viewport || typeof viewport.animate !== 'function') return;
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    if (reduced) return;
    const nextHeight = viewport.offsetHeight;
    if (Math.abs(nextHeight - prevHeight) < 2) return;
    viewport.animate(
      [
        { blockSize: `${prevHeight}px`, overflow: 'hidden' },
        { blockSize: `${nextHeight}px`, overflow: 'hidden' },
      ],
      { duration: 400, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    );
  }, [wizardStep, viewMode]);

  // Focus the safe "Keep editing" control when unsaved-changes confirmation appears
  useEffect(() => {
    if (discardConfirmTarget !== null) {
      keepEditingBtnRef.current?.focus({ preventScroll: true });
    }
  }, [discardConfirmTarget]);

  // Native <dialog> cancel / close listeners (respects saving state and dirty-form guard)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!presence.mounted || !dialog) return;

    const handleNativeCancel = (e: Event) => {
      if (dialog.querySelector('[data-studio-datepicker-open="true"]')) {
        e.preventDefault();
        return;
      }
      if (savingRef.current) {
        e.preventDefault();
        return;
      }
      if (isFormDirtyRef.current) {
        e.preventDefault();
        setDiscardConfirmTarget('close');
        return;
      }
      if (!supportsTopLayerExit() && !('closing' in dialog.dataset)) {
        e.preventDefault();
        closeDialogTopLayer(dialog);
      }
    };

    const handleNativeClose = () => {
      dialog.returnValue = '';
      setDiscardConfirmTarget(null);
      clearPoliteAnnounce();
      appActions.closeStudyGoalsModal();
    };

    dialog.addEventListener('cancel', handleNativeCancel);
    dialog.addEventListener('close', handleNativeClose);
    return () => {
      dialog.removeEventListener('cancel', handleNativeCancel);
      dialog.removeEventListener('close', handleNativeClose);
    };
  }, [presence.mounted, closeDialogTopLayer, clearPoliteAnnounce]);

  const deckFullNameById = useMemo(
    () => new Map(decks.map((d) => [d.id, d.fullName || d.name])),
    [decks]
  );

  const dateValid = parseIsoDateUtcMs(draftDate) !== null;
  const draftDaysLeft = dateValid ? diffIsoDays(draftDate, logicalDate) : null;
  const pinRequired = isStudyGoalPinRequired(goals, editingGoalId, draftDaysLeft);
  const effectiveDraftPinned = pinRequired ? true : draftPinned;

  const effectiveSliderMax = useMemo(() => {
    if (draftDaysLeft === null || draftDaysLeft <= 1) return 0;
    const baseMax = draftDaysLeft >= 60 ? 30 : 14;
    const preserved = Math.max(baseMax, Math.min(60, Math.round(Number(draftBufferDays) || 0)));
    return Math.min(preserved, draftDaysLeft - 1);
  }, [draftDaysLeft, draftBufferDays]);

  const effectiveBufferForPreview =
    effectiveSliderMax > 0
      ? Math.max(0, Math.min(effectiveSliderMax, Math.round(Number(draftBufferDays) || 0)))
      : Math.max(0, Math.min(60, Math.round(Number(draftBufferDays) || 0)));

  const isFormDirty = useMemo(() => {
    if (viewMode !== 'form') return false;
    const init = initialFormSnapshotRef.current;
    if (draftGoalTitle.trim() !== init.title.trim()) return true;
    if (draftDate !== init.targetDate) return true;
    if (serializeDeckIdsKey(draftDeckIds) !== init.deckIdsKey) return true;
    if (bufferTouched && effectiveBufferForPreview !== init.bufferDays) return true;
    if (effectiveDraftPinned !== init.pinned) return true;
    return false;
  }, [
    viewMode,
    draftGoalTitle,
    draftDate,
    draftDeckIds,
    bufferTouched,
    effectiveBufferForPreview,
    effectiveDraftPinned,
  ]);

  isFormDirtyRef.current = isFormDirty;

  const showDeckSearch = decks.length >= WIZARD_DECK_SEARCH_THRESHOLD;
  const normalizedDeckQuery = showDeckSearch ? deckQuery.trim().toLowerCase() : '';
  const visibleDecks = useMemo(() => {
    if (!normalizedDeckQuery) return decks;
    return decks.filter((d) => {
      const hay = `${d.fullName || ''} ${d.name || ''}`.toLowerCase();
      return hay.includes(normalizedDeckQuery);
    });
  }, [decks, normalizedDeckQuery]);

  // Instant, exact real-time calculation for the goal being created/edited
  const livePreviewGoal = useMemo(
    () =>
      computeLiveGoalPreview(
        {
          id: editingGoalId || 'draft_preview',
          title: draftGoalTitle,
          targetDate: draftDate,
          deckIds: draftDeckIds,
          bufferDays: effectiveBufferForPreview,
          pinned: effectiveDraftPinned,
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
      effectiveBufferForPreview,
      effectiveDraftPinned,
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
  const step1Valid = titleValid && dateValid;

  const showTitleError = titleInteracted && !titleValid;
  const showDateError = dateInteracted && !dateValid;

  const handleRequestClose = () => {
    if (saving) return;
    if (isFormDirty) {
      setDiscardConfirmTarget('close');
      return;
    }
    closeDialogTopLayer(dialogRef.current);
  };

  const handleRequestBackToOverview = () => {
    if (saving) return;
    if (isFormDirty) {
      setDiscardConfirmTarget('overview');
      return;
    }
    setDiscardConfirmTarget(null);
    setViewMode('overview');
  };

  const handleConfirmDiscard = () => {
    if (saving) return;
    const target = discardConfirmTarget;
    setDiscardConfirmTarget(null);
    clearPoliteAnnounce();
    if (target === 'overview' && goals.length > 0) {
      setViewMode('overview');
      return;
    }
    closeDialogTopLayer(dialogRef.current);
  };

  const handleDraftDateChange = (nextDate: string, markInteracted = false) => {
    setDraftDate(nextDate);
    setDiscardConfirmTarget(null);
    if (markInteracted) {
      setDateInteracted(true);
    }
    if (parseIsoDateUtcMs(nextDate) !== null) {
      clearPoliteAnnounce();
      if (!editingGoalId && !bufferTouched) {
        const nextDays = diffIsoDays(nextDate, logicalDate);
        if (nextDays > 0) {
          setDraftBufferDays(resolveDefaultWizardBufferDays(nextDays));
        }
      }
    }
  };

  const transitionToStep = (targetStep: WizardStep) => {
    if (targetStep === wizardStep) return;
    const logicalDir: 'forward' | 'backward' = targetStep >= wizardStep ? 'forward' : 'backward';
    const visualDir: 'forward' | 'backward' = isRtl
      ? logicalDir === 'forward'
        ? 'backward'
        : 'forward'
      : logicalDir;
    const prevHeight = stepViewportRef.current?.offsetHeight ?? null;
    runStudyGoalTransition(stepViewportRef.current, visualDir, (usedVT) => {
      pendingHeightFromRef.current = usedVT ? null : prevHeight;
      setDiscardConfirmTarget(null);
      setStepDirection(logicalDir === 'forward' ? 1 : -1);
      setStepAnimDir(usedVT ? 'none' : logicalDir);
      setWizardStep(targetStep);
    });
  };

  const validateStep1AndFocus = (): boolean => {
    setTitleInteracted(true);
    setDateInteracted(true);
    clearPoliteAnnounce();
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
    if (saving || targetStep === wizardStep) return;
    if (targetStep > 1 && !validateStep1AndFocus()) {
      transitionToStep(1);
      return;
    }
    transitionToStep(targetStep);
  };

  const announceDeckSelectionSummary = (nextIds: string[]) => {
    const nextPreview = computeLiveGoalPreview(
      {
        id: editingGoalId || 'draft_preview',
        title: draftGoalTitle,
        targetDate: draftDate,
        deckIds: nextIds,
        bufferDays: effectiveBufferForPreview,
        pinned: effectiveDraftPinned,
      },
      decks,
      logicalDate,
      dashboard.vacation
    );
    if (nextPreview && nextPreview.pacing.hasBoundDecks) {
      schedulePoliteAnnounce(
        t('studyGoalCtxDecksSummary', {
          decks: nextPreview.pacing.deckCount,
          unseen: nextPreview.pacing.unseenNew.toLocaleString(),
        }),
        320
      );
    } else {
      schedulePoliteAnnounce(t('studyGoalCtxNoDecks'), 320);
    }
  };

  const handleToggleDeckInForm = (deckId: string) => {
    setDiscardConfirmTarget(null);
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
    announceDeckSelectionSummary(nextIds);
  };

  const handleClearDecksInForm = () => {
    setDiscardConfirmTarget(null);
    setDraftDeckIds([]);
    announceDeckSelectionSummary([]);
  };

  const commitGoalDraft = async (overrideDeckIds?: string[]) => {
    if (saving) return;
    if (!validateStep1AndFocus()) {
      transitionToStep(1);
      return;
    }

    const cleanTitle = draftGoalTitle.trim().slice(0, MAX_STUDY_GOAL_TITLE_LEN);
    const cleanDeckIds = dedupeSelectedDeckIds(overrideDeckIds ?? draftDeckIds, decks);
    const clampedBuffer = Math.max(
      0,
      Math.min(60, Math.round(Number(effectiveBufferForPreview) || 0))
    );

    setSaving(true);
    try {
      const existingDrafts = toStudyGoalDrafts(goals);
      const finalPinned = pinRequired ? true : draftPinned;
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
              pinned: finalPinned,
              archived: false,
            };
          }
          return finalPinned ? { ...g, pinned: false } : g;
        });
      } else {
        targetFocusId = createGoalId(existingDrafts.length);
        const newDraft: StudyGoalDraft = {
          id: targetFocusId,
          title: cleanTitle,
          targetDate: draftDate,
          deckIds: cleanDeckIds,
          bufferDays: clampedBuffer,
          pinned: finalPinned,
          archived: false,
          createdAt: logicalDate,
        };
        const adjusted = finalPinned
          ? existingDrafts.map((g) => ({ ...g, pinned: false }))
          : existingDrafts;
        nextDrafts = [newDraft, ...adjusted].slice(0, MAX_STUDY_GOALS);
      }

      const normalizedDrafts = ensureSoleActiveGoalPinned(nextDrafts, logicalDate);
      const isCreating = !editingGoalId;
      const ok = await appActions.saveStudyGoals(
        normalizedDrafts,
        isCreating ? undefined : t('studyGoalsSavedToast')
      );
      if (ok) {
        setDiscardConfirmTarget(null);
        clearPoliteAnnounce();
        setSelectedGoalId(targetFocusId);
        if (isCreating) {
          const createdPreview = computeLiveGoalPreview(
            {
              title: cleanTitle,
              targetDate: draftDate,
              deckIds: cleanDeckIds,
              bufferDays: clampedBuffer,
              pinned: finalPinned,
            },
            decks,
            logicalDate,
            dashboard.vacation
          );
          const nextCelebration: CreatedGoalCelebration = {
            id: targetFocusId,
            title: cleanTitle,
            targetDate: draftDate,
            daysLeft: createdPreview?.daysLeft ?? diffIsoDays(draftDate, logicalDate),
            hasBoundDecks: Boolean(createdPreview?.pacing.hasBoundDecks),
            deckCount: createdPreview?.pacing.deckCount ?? 0,
            pacingStatus: createdPreview?.pacing.status ?? 'unbound',
            suggestedNewPerDayTotal: createdPreview?.pacing.suggestedNewPerDayTotal ?? 0,
          };
          runStudyGoalTransition(dialogSurfaceRef.current, 'created', () => {
            setCreatedGoalCelebration(nextCelebration);
            setViewMode('created');
          });
        } else {
          setCreatedGoalCelebration(null);
          setViewMode('overview');
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (wizardStep === 1) {
      if (validateStep1AndFocus()) {
        transitionToStep(2);
      }
      return;
    }
    if (wizardStep === 2) {
      transitionToStep(3);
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
      const nextDrafts = ensureSoleActiveGoalPinned(
        toStudyGoalDrafts(goals).map((g) =>
          g.id === goalId ? { ...g, archived: true, pinned: false } : g
        ),
        logicalDate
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
      const nextDrafts = ensureSoleActiveGoalPinned(
        toStudyGoalDrafts(goals).filter((g) => g.id !== goalId),
        logicalDate
      );
      const ok = await appActions.saveStudyGoals(nextDrafts, t('studyGoalsDeletedToast'));
      if (ok) {
        setConfirmDeleteGoalId(null);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleApplyDeckLimit = async (deckId: string, newPerDay: number) => {
    if (applyingDeckId || applyingGoalId || saving) return;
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

  const handleApplyGoalSuggestedLimits = async (goal: StudyGoalItem) => {
    const behindDecks = getGoalBehindAdjustableDecks(goal);
    if (behindDecks.length === 0 || applyingGoalId || applyingDeckId || saving) return;
    setApplyingGoalId(goal.id);
    try {
      const ok = await appActions.applyStudyGoalSuggestedLimits(
        behindDecks.map((d) => ({ deckId: d.deckId, newPerDay: d.suggestedNewPerDay }))
      );
      if (ok) {
        setConfirmPresetDeckId(null);
      }
    } finally {
      setApplyingGoalId(null);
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

    const behindDecks = getGoalBehindAdjustableDecks(goal);
    const isApplyingGoal = applyingGoalId === goal.id;

    return (
      <div
        className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 ${toneClass}`}
      >
        <div className="space-y-1 min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold leading-snug">{message}</div>
          {estLine && <div className="text-[11.5px] opacity-85 tabular-nums">{estLine}</div>}
        </div>
        {behindDecks.length > 0 && (
          <button
            type="button"
            disabled={isApplyingGoal || Boolean(applyingDeckId) || saving}
            onClick={() => void handleApplyGoalSuggestedLimits(goal)}
            className="h-7.5 px-3 rounded-lg bg-[var(--brand)] text-white hover:opacity-90 text-[11.5px] font-semibold shrink-0 cursor-pointer transition-opacity disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2"
          >
            {t('studyGoalApplyAllSuggestedBtn')}
          </button>
        )}
      </div>
    );
  };

  const wizardSteps: Array<{ step: WizardStep; label: string; completed: boolean }> = [
    { step: 1, label: t('studyGoalStep1Short'), completed: step1Valid && wizardStep > 1 },
    { step: 2, label: t('studyGoalStep2Short'), completed: step1Valid && wizardStep > 2 },
    { step: 3, label: t('studyGoalStep3Short'), completed: false },
  ];

  const draftCountdownShort =
    draftDaysLeft === null
      ? ''
      : draftDaysLeft === 0
      ? t('studyGoalTodayShort')
      : draftDaysLeft < 0
      ? t('studyGoalPassedShort')
      : t('studyGoalDaysLeftShort', { n: draftDaysLeft });

  const renderWizardContextPills = (includeDecks: boolean) => {
    const boundDeckCount = livePreviewGoal?.pacing.deckCount || 0;
    const boundUnseenCount = livePreviewGoal?.pacing.unseenNew || 0;
    return (
      <div className="study-goal-ctx-row mb-4">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleGoToStep(1)}
          className="study-goal-ctx-pill"
        >
          <strong className="font-semibold text-[var(--text-primary)] truncate max-w-[150px]">
            {draftGoalTitle.trim()}
          </strong>
          <span aria-hidden="true" className="opacity-45">
            ·
          </span>
          <span className="tabular-nums shrink-0">
            {formatGoalDateShort(draftDate, resolvedLang, logicalDate)}
          </span>
          {draftCountdownShort && (
            <>
              <span aria-hidden="true" className="opacity-45">
                ·
              </span>
              <span className="tabular-nums shrink-0">{draftCountdownShort}</span>
            </>
          )}
          <span className="sr-only"> ({t('studyGoalCtxEditGoalAria')})</span>
          <svg
            className="study-goal-ctx-edit-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 20h4L19 9l-4-4L4 16v4z" />
          </svg>
        </button>

        {includeDecks && (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleGoToStep(2)}
            className="study-goal-ctx-pill"
          >
            <span className="tabular-nums">
              {boundDeckCount > 0
                ? t('studyGoalCtxDecksSummary', {
                    decks: boundDeckCount,
                    unseen: boundUnseenCount.toLocaleString(),
                  })
                : t('studyGoalCtxNoDecks')}
            </span>
            <span className="sr-only"> ({t('studyGoalCtxEditDecksAria')})</span>
            <svg
              className="study-goal-ctx-edit-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 20h4L19 9l-4-4L4 16v4z" />
            </svg>
          </button>
        )}
      </div>
    );
  };

  const stepMotionClass =
    stepAnimDir === 'none'
      ? 'study-goal-step-content'
      : stepDirection >= 0
      ? 'study-goal-step-content study-goal-step-enter-fwd'
      : 'study-goal-step-content study-goal-step-enter-back';

  const step3TimelineSegments =
    livePreviewGoal &&
    livePreviewGoal.pacing.hasBoundDecks &&
    livePreviewGoal.daysLeft > 0 &&
    livePreviewGoal.pacing.unseenNew > 0
      ? buildStudyGoalTimelineSegments(
          livePreviewGoal.daysLeft,
          livePreviewGoal.pacing.effectiveBufferDays
        )
      : [];

  const dialogClosedBy = isFormDirty ? 'none' : 'closerequest';

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: dialogClosedBy } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      aria-labelledby={titleId}
      className="study-goals-dialog"
    >
      <div
        ref={dialogSurfaceRef}
        className="study-goals-dialog-surface flex flex-col max-h-[min(86dvh,680px)] overflow-hidden rounded-[inherit]"
      >
        {/* Single centralized polite live region inside the active dialog */}
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        {/* Top Modal Header */}
        {viewMode === 'created' ? (
          <header className="px-5 pt-4 pb-0 flex items-center justify-end shrink-0">
            <Tooltip variant="compact" content={t('close')} shortcut="Esc">
              <button
                type="button"
                onClick={handleRequestClose}
                aria-label={t('close')}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </Tooltip>
          </header>
        ) : viewMode === 'form' ? (
          <header className="px-6 pt-5 pb-2 flex items-start gap-3.5 shrink-0">
            <h2 id={titleId} className="sr-only">
              {editingGoalId ? t('studyGoalFormEditTitle') : t('studyGoalFormCreateTitle')}
            </h2>

            {goals.length > 0 && (
              <Tooltip variant="compact" content={t('backBtn')}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRequestBackToOverview}
                  aria-label={t('backBtn')}
                  className="-ms-1.5 -mt-1 w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-45 shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1"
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

            {/* Slim 3-Segment Interactive Progress Indicator (clickable for reachable steps) */}
            <nav aria-label={t('studyGoalWizardProgressAria')} className="flex-1 min-w-0 pt-1">
              <ol className="study-goals-stepper">
                {wizardSteps.map((item) => {
                  const isCurrent = wizardStep === item.step;
                  const showCompletedCheck = item.completed && !isCurrent;
                  const isStepDisabled = saving || (item.step > 1 && !step1Valid);
                  return (
                    <li
                      key={item.step}
                      aria-current={isCurrent ? 'step' : undefined}
                      data-completed={item.completed ? 'true' : 'false'}
                      className="study-goals-step-item"
                    >
                      <button
                        type="button"
                        disabled={isStepDisabled}
                        onClick={() => handleGoToStep(item.step)}
                        className="study-goals-step-btn"
                      >
                        <span className="study-goals-step-bar" aria-hidden="true">
                          <i />
                        </span>
                        <span className="study-goals-step-label">
                          {showCompletedCheck && (
                            <CheckIcon
                              className="w-2.5 h-2.5 shrink-0 text-[var(--brand-text)]"
                              strokeWidth={3}
                            />
                          )}
                          <span className="truncate">{item.label}</span>
                          {showCompletedCheck && (
                            <span className="sr-only"> ({t('studyGoalStepCompletedSr')})</span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            <Tooltip variant="compact" content={t('close')} shortcut="Esc">
              <button
                type="button"
                disabled={saving}
                onClick={handleRequestClose}
                aria-label={t('close')}
                className="-me-1.5 -mt-1.5 w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-45 shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </Tooltip>
          </header>
        ) : (
          <header className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h2 id={titleId} className="text-[15px] font-bold tracking-tight truncate">
                {t('studyGoalsModalTitle')}
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                {t('studyGoalsModalSub')}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {canCreateMore ? (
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
              )}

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
        )}

        {/* Body */}
        {viewMode === 'created' && createdGoalCelebration ? (
          <div className="study-goal-created-stage px-7 pt-1 pb-7">
            {hasIllustrationPack(accentColor, showIllustrations) ? (
              <CountdownCreatedIllustration accentColor={accentColor} />
            ) : (
              <div
                aria-hidden="true"
                className="w-14 h-14 rounded-2xl bg-[var(--brand-soft)] border border-[var(--brand-border)] text-[var(--brand-text)] flex items-center justify-center mb-1"
              >
                <CheckIcon className="w-6 h-6" strokeWidth={2.5} />
              </div>
            )}

            <span className="study-goal-created-badge mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--brand-soft)] border border-[var(--brand-border)] text-[var(--brand-text)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand)]" aria-hidden="true" />
              <span>{t('studyGoalCreatedBadge')}</span>
            </span>

            <h2
              id={titleId}
              className="study-goal-created-title mt-2.5 text-[18px] font-bold tracking-tight text-[var(--text-primary)] settings-heading max-w-[380px]"
            >
              {t('studyGoalCreatedTitle', { title: createdGoalCelebration.title })}
            </h2>

            <div className="study-goal-created-card mt-4 w-full max-w-[340px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="text-start min-w-0">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">
                  {t('studyGoalHoverTargetDate')}
                </div>
                <div className="text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums mt-0.5 truncate">
                  {formatPickerDisplayDate(createdGoalCelebration.targetDate, resolvedLang) ||
                    createdGoalCelebration.targetDate}
                </div>
              </div>
              <div className="text-end shrink-0">
                {createdGoalCelebration.daysLeft > 0 ? (
                  <span className="inline-flex items-baseline gap-1 tabular-nums">
                    <span className="text-[28px] font-bold leading-none tracking-tight text-[var(--brand-text)]">
                      {createdGoalCelebration.daysLeft}
                    </span>
                    <span className="text-[12.5px] font-medium text-[var(--text-secondary)]">
                      {t('daysUnit')}
                    </span>
                  </span>
                ) : createdGoalCelebration.daysLeft === 0 ? (
                  <span className="text-[16px] font-bold text-[var(--brand-text)]">
                    {t('studyGoalTodayShort')}
                  </span>
                ) : (
                  <span className="text-[14px] font-semibold text-[var(--text-muted)]">
                    {t('studyGoalPassedShort')}
                  </span>
                )}
              </div>
            </div>

            <div className="study-goal-created-actions mt-5 w-full max-w-[340px]">
              <button
                ref={createdDoneBtnRef}
                type="button"
                onClick={handleRequestClose}
                className="btn-primary w-full !h-10 !rounded-xl !text-[13px] justify-center"
              >
                {t('studyGoalCreatedDoneBtn')}
              </button>
            </div>
          </div>
        ) : viewMode === 'form' ? (
          <form
            id="study-goal-form"
            noValidate
            aria-labelledby={titleId}
            onSubmit={handleFormSubmit}
            onKeyDown={(e) => {
              if (
                (e.metaKey || e.ctrlKey) &&
                e.key === 'Enter' &&
                !e.nativeEvent.isComposing &&
                !saving &&
                !dialogRef.current?.querySelector('[data-studio-datepicker-open="true"]')
              ) {
                e.preventDefault();
                if (wizardStep === 1) {
                  if (validateStep1AndFocus()) {
                    transitionToStep(2);
                  }
                } else if (wizardStep === 2) {
                  transitionToStep(3);
                } else {
                  void commitGoalDraft();
                }
              }
            }}
            className="flex flex-col flex-1 min-h-0"
          >
            <div
              ref={stepViewportRef}
              className="study-goal-step-viewport flex-1 overflow-y-auto modal-contain-scroll px-6 pt-3 pb-3"
            >
              {/* STEP 1: Conversational Goal Name + Soft Date Card */}
              {wizardStep === 1 && (
                <div key="wizard-step-1" className={stepMotionClass}>
                  <h3 ref={stepHeadingRef} tabIndex={-1} className="study-goal-step-q">
                    {t('studyGoalStep1Question')}
                  </h3>

                  <label htmlFor={nameInputId} className="sr-only">
                    {t('studyGoalFieldTitleLabel')}
                  </label>
                  <input
                    ref={nameInputRef}
                    id={nameInputId}
                    data-guide-anchor="goals.formInput"
                    name="goal_title"
                    type="text"
                    maxLength={MAX_STUDY_GOAL_TITLE_LEN}
                    autoComplete="off"
                    enterKeyHint="next"
                    required
                    aria-invalid={showTitleError ? 'true' : 'false'}
                    aria-describedby={showTitleError ? nameErrorId : undefined}
                    value={draftGoalTitle}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftGoalTitle(val);
                      setDiscardConfirmTarget(null);
                      if (val.trim().length > 0) {
                        clearPoliteAnnounce();
                      }
                    }}
                    onBlur={() => {
                      setTitleInteracted(true);
                      if (draftGoalTitle.trim().length === 0) {
                        schedulePoliteAnnounce(t('studyGoalErrorTitleRequired'), 450);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        // Always block implicit form submission before IME guard
                        e.preventDefault();
                        if (e.nativeEvent.isComposing || e.keyCode === 229) {
                          return;
                        }
                        if (validateStep1AndFocus()) {
                          transitionToStep(2);
                        }
                      }
                    }}
                    placeholder={t('studyGoalFieldTitlePlaceholder')}
                    className={`study-goal-big-input study-goal-field-input selectable-text mt-2 ${
                      showTitleError ? 'user-invalid-fallback' : ''
                    }`}
                  />
                  <div className="min-h-[20px] mt-1.5">
                    {showTitleError && (
                      <p
                        id={nameErrorId}
                        className="text-[12px] font-medium text-[var(--status-danger-text)] flex items-center gap-1"
                      >
                        <span aria-hidden="true">!</span>
                        <span>{t('studyGoalErrorTitleRequired')}</span>
                      </p>
                    )}
                  </div>

                  {/* Soft Date Card with Hero Countdown Output */}
                  <div className="study-goal-date-card mt-5">
                    <div className="flex items-end justify-between gap-4 flex-wrap">
                      <div>
                        <label
                          id={dateLabelId}
                          htmlFor={dateInputId}
                          className="block text-[12.5px] font-medium text-[var(--text-secondary)] mb-2"
                        >
                          {t('studyGoalStep1DateQuestion')}
                        </label>
                        <StudioDatePicker
                          triggerRef={dateInputRef}
                          id={dateInputId}
                          name="target_date"
                          min={editingGoalId ? undefined : logicalDate}
                          todayIso={logicalDate}
                          value={draftDate}
                          ariaLabelledBy={dateLabelId}
                          ariaDescribedBy={showDateError ? dateErrorId : undefined}
                          ariaInvalid={showDateError}
                          onChange={(nextIso) => handleDraftDateChange(nextIso, true)}
                          onBlur={() => {
                            setDateInteracted(true);
                            if (parseIsoDateUtcMs(draftDate) === null) {
                              schedulePoliteAnnounce(t('studyGoalErrorDateRequired'), 450);
                            }
                          }}
                          className={`study-goal-date-input study-goal-field-input min-w-[186px] ${
                            showDateError ? 'user-invalid-fallback' : ''
                          }`}
                        />
                      </div>

                      <output
                        htmlFor={dateInputId}
                        aria-live="polite"
                        className="study-goal-live-output text-end ms-auto"
                      >
                        {draftDaysLeft !== null && draftDaysLeft > 0 ? (
                          <>
                            <span className="block text-[12px] text-[var(--text-secondary)] mb-1">
                              {t('studyGoalStep1CountPrefix')}
                            </span>
                            <span className="inline-flex items-baseline gap-1">
                              <span className="study-goal-count-num tabular-nums">
                                {draftDaysLeft}
                              </span>
                              <span className="text-[13px] font-medium text-[var(--text-secondary)]">
                                {t('daysUnit')}
                              </span>
                            </span>
                          </>
                        ) : draftDaysLeft === 0 ? (
                          <span className="text-[18px] font-bold tracking-tight text-[var(--brand-text)]">
                            {t('studyGoalLiveDaysToday')}
                          </span>
                        ) : draftDaysLeft !== null ? (
                          <span className="text-[14px] font-semibold text-[var(--text-muted)]">
                            {t('studyGoalLiveDaysPassed')}
                          </span>
                        ) : (
                          <span className="study-goal-count-num text-[var(--text-muted)]">–</span>
                        )}
                      </output>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 mt-4">
                      {WIZARD_QUICK_DATE_CHIPS.map(({ offset, labelKey }) => {
                        const presetIso = addDaysToIsoDate(logicalDate, offset);
                        const active = draftDate === presetIso;
                        return (
                          <button
                            key={offset}
                            type="button"
                            aria-pressed={active ? 'true' : 'false'}
                            onClick={() => handleDraftDateChange(presetIso, true)}
                            className="study-goal-quick-chip"
                          >
                            {t(labelKey)}
                          </button>
                        );
                      })}
                    </div>

                    {showDateError && (
                      <p
                        id={dateErrorId}
                        className="text-[12px] font-medium text-[var(--status-danger-text)] flex items-center gap-1 mt-2.5"
                      >
                        <span aria-hidden="true">!</span>
                        <span>{t('studyGoalErrorDateRequired')}</span>
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2: Calm Deck Selection with Optional <search> Filter & Indeterminate Parents */}
              {wizardStep === 2 && (
                <div key="wizard-step-2" className={stepMotionClass}>
                  {renderWizardContextPills(false)}

                  <h3 ref={stepHeadingRef} tabIndex={-1} className="study-goal-step-q">
                    {t('studyGoalStep2Question')}
                  </h3>
                  <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed mt-1">
                    {t('studyGoalStep2Sub')}
                  </p>

                  {showDeckSearch && (
                    <search className="study-goal-deck-search mt-3.5">
                      <label htmlFor={deckSearchId} className="sr-only">
                        {t('studyGoalDeckSearchPlaceholder')}
                      </label>
                      <svg
                        className="study-goal-deck-search-icon"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="11" cy="11" r="7" />
                        <path d="m20 20-3.5-3.5" />
                      </svg>
                      <input
                        id={deckSearchId}
                        type="search"
                        value={deckQuery}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        onChange={(e) => setDeckQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                          } else if (e.key === 'Escape' && deckQuery.trim().length > 0) {
                            e.preventDefault();
                            e.stopPropagation();
                            setDeckQuery('');
                          }
                        }}
                        placeholder={t('studyGoalDeckSearchPlaceholder')}
                        className="study-goal-deck-search-input selectable-text"
                      />
                      {deckQuery.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setDeckQuery('')}
                          aria-label={t('studyGoalClearDecksBtn')}
                          className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand-text)]"
                        >
                          <CloseIcon className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </search>
                  )}

                  <fieldset className="border-0 p-0 m-0 mt-3.5">
                    <legend className="sr-only">{t('studyGoalFieldDecksLabel')}</legend>
                    {decks.length === 0 ? (
                      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 px-4 py-5 text-[12.5px] text-[var(--text-muted)]">
                        {t('studyGoalDecksEmpty')}
                      </div>
                    ) : visibleDecks.length === 0 ? (
                      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 px-4 py-5 text-[12.5px] text-[var(--text-muted)] text-center">
                        {t('studyGoalDeckSearchEmpty')}
                      </div>
                    ) : (
                      <div className="study-goal-deck-list max-h-[264px] overflow-y-auto modal-contain-scroll -mx-2 px-2 space-y-1">
                        {visibleDecks.map((deck) => {
                          const directChecked = draftDeckIds.includes(deck.id);
                          const myFull = deck.fullName || deck.name;
                          const coveredByAncestor =
                            !directChecked &&
                            draftDeckIds.some((selectedId) => {
                              const ancFull = deckFullNameById.get(selectedId) || '';
                              return Boolean(ancFull) && myFull.startsWith(`${ancFull}::`);
                            });
                          const checked = directChecked || coveredByAncestor;
                          const isIndeterminate =
                            !checked &&
                            draftDeckIds.some((selectedId) => {
                              const selFull = deckFullNameById.get(selectedId) || '';
                              return Boolean(selFull) && selFull.startsWith(`${myFull}::`);
                            });
                          const { activeCards, unseenNew } = resolveDeckUnseenCount(deck);
                          const displayName = normalizedDeckQuery ? myFull : deck.name;
                          const indentPx = normalizedDeckQuery
                            ? 12
                            : 12 + Math.min(4, deck.depth) * 16;
                          return (
                            <label
                              key={deck.id}
                              data-selected={checked ? 'true' : 'false'}
                              data-covered={coveredByAncestor ? 'true' : 'false'}
                              style={{ paddingInlineStart: `${indentPx}px` }}
                              className="study-goal-deck-row"
                            >
                              <input
                                ref={(el) => {
                                  if (el) {
                                    el.indeterminate = isIndeterminate;
                                  }
                                }}
                                type="checkbox"
                                name="linked_decks"
                                value={deck.id}
                                checked={checked}
                                disabled={coveredByAncestor}
                                onChange={() => handleToggleDeckInForm(deck.id)}
                                className="study-goal-deck-checkbox"
                              />
                              <span className="flex-1 min-w-0">
                                <span className="block text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                                  {displayName}
                                </span>
                                <span className="block text-[12px] text-[var(--text-secondary)] tabular-nums mt-0.5">
                                  {coveredByAncestor
                                    ? t('studyGoalCoveredByParent')
                                    : t('studyGoalDeckRowMeta', {
                                        total: activeCards.toLocaleString(),
                                        unseen: unseenNew.toLocaleString(),
                                      })}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </fieldset>

                  {/* Quiet 1-line live selection summary + Clear action */}
                  <div className="mt-2.5 px-1 flex items-center justify-between gap-2">
                    <output className="study-goal-live-output text-[12px] text-[var(--text-muted)] tabular-nums">
                      {livePreviewGoal && livePreviewGoal.pacing.hasBoundDecks
                        ? t('studyGoalCtxDecksSummary', {
                            decks: livePreviewGoal.pacing.deckCount,
                            unseen: livePreviewGoal.pacing.unseenNew.toLocaleString(),
                          })
                        : t('studyGoalFieldDecksHint')}
                    </output>
                    {draftDeckIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearDecksInForm}
                        className="text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:rounded"
                      >
                        {t('studyGoalClearDecksBtn')}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 3: Conclusion First + Visual Timeline + Single Buffer Slider + Pin Switch */}
              {wizardStep === 3 && (
                <div key="wizard-step-3" className={stepMotionClass}>
                  {renderWizardContextPills(true)}

                  {livePreviewGoal && livePreviewGoal.pacing.hasBoundDecks ? (
                    <div className="space-y-5">
                      {/* Keep heading outside <output> to avoid focus + live-region collision */}
                      <h3 ref={stepHeadingRef} tabIndex={-1} className="study-goal-step-q">
                        {livePreviewGoal.pacing.status === 'completed'
                          ? t('studyGoalStep3HeadingCompleted')
                          : livePreviewGoal.pacing.status === 'passed' ||
                            livePreviewGoal.daysLeft <= 0
                          ? t('studyGoalStep3HeadingPassed')
                          : hasGoalPacingWarning(livePreviewGoal)
                          ? t('studyGoalStep3HeadingBehind')
                          : t('studyGoalStep3HeadingOnTrack')}
                      </h3>

                      <output
                        htmlFor={
                          effectiveSliderMax > 0 ? `${dateInputId} ${bufferInputId}` : dateInputId
                        }
                        className="study-goal-live-output space-y-5"
                      >
                        {/* Hero Conclusion */}
                        <div>
                          {livePreviewGoal.daysLeft > 0 && livePreviewGoal.pacing.unseenNew > 0 ? (
                            <>
                              <div className="flex items-end gap-3.5">
                                <span className="study-goal-pace-num tabular-nums">
                                  {livePreviewGoal.pacing.suggestedNewPerDayTotal}
                                </span>
                                <div className="pb-1 min-w-0">
                                  <div className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                                    {t('studyGoalStep3UnitPerDay')}
                                  </div>
                                  <div className="flex items-center gap-2 flex-wrap mt-1 text-[12px] text-[var(--text-secondary)] tabular-nums">
                                    <span>
                                      {t('studyGoalDeckCurrentRate', {
                                        n: livePreviewGoal.pacing.currentNewPerDayTotal,
                                      })}
                                    </span>
                                    {livePreviewGoal.pacing.currentNewPerDayTotal === 0 ? (
                                      <span className="study-goal-pace-badge is-warn">
                                        {t('studyGoalStep3BadgeZeroCap')}
                                      </span>
                                    ) : hasGoalPacingWarning(livePreviewGoal) ? (
                                      <span className="study-goal-pace-badge is-warn">
                                        {t('studyGoalStep3BadgeNeedMore', {
                                          n: Math.max(
                                            1,
                                            livePreviewGoal.pacing.suggestedNewPerDayTotal -
                                              livePreviewGoal.pacing.currentNewPerDayTotal
                                          ),
                                        })}
                                      </span>
                                    ) : (
                                      <span className="study-goal-pace-badge is-good">
                                        {t('studyGoalStep3BadgeOnTrack')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {hasGoalPacingWarning(livePreviewGoal) &&
                                livePreviewGoal.pacing.projectedShortfall > 0 && (
                                  <p className="text-[12.5px] text-[var(--status-warning-text)] mt-2.5 leading-relaxed tabular-nums">
                                    {t('studyGoalStep3BehindTip', {
                                      cur: livePreviewGoal.pacing.currentNewPerDayTotal,
                                      shortfall:
                                        livePreviewGoal.pacing.projectedShortfall.toLocaleString(),
                                    })}
                                  </p>
                                )}

                              {livePreviewGoal.pacing.vacationOverlapDays > 0 && (
                                <p className="text-[12px] text-[var(--status-info-text)] mt-1.5 tabular-nums">
                                  {t('studyGoalPacingVacationDeductedBadge', {
                                    n: livePreviewGoal.pacing.vacationOverlapDays,
                                  })}
                                </p>
                              )}
                            </>
                          ) : livePreviewGoal.pacing.unseenNew === 0 ? (
                            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed tabular-nums">
                              {t('studyGoalPacingStudiedProgress', {
                                done: livePreviewGoal.pacing.studiedCount.toLocaleString(),
                                total: livePreviewGoal.pacing.activeTotal.toLocaleString(),
                                pct: livePreviewGoal.pacing.studiedPct,
                              })}{' '}
                              · {t('studyGoalPacingCompletedBanner')}
                            </p>
                          ) : (
                            <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                              {livePreviewGoal.daysLeft === 0
                                ? t('studyGoalLiveDaysToday')
                                : t('studyGoalPacingPassedBanner')}
                            </p>
                          )}
                        </div>

                        {/* Visual Study vs Review Timeline */}
                        {step3TimelineSegments.length > 0 && (
                          <div>
                            <div
                              className="study-goal-timeline"
                              data-dense={step3TimelineSegments.length > 35 ? 'true' : 'false'}
                              aria-hidden="true"
                            >
                              {step3TimelineSegments.map((kind, idx) => (
                                <span
                                  key={idx}
                                  className={`study-goal-timeline-bar is-${kind}`}
                                />
                              ))}
                            </div>
                            <div className="flex items-center justify-between text-[11.5px] text-[var(--text-muted)] tabular-nums mt-1.5">
                              <span>{t('studyGoalTodayShort')}</span>
                              <span>
                                {formatGoalDateShort(draftDate, resolvedLang, logicalDate)}
                              </span>
                            </div>
                            <div className="flex items-center gap-4 flex-wrap text-[12px] text-[var(--text-secondary)] tabular-nums mt-2">
                              <span className="inline-flex items-center gap-1.5">
                                <i
                                  aria-hidden="true"
                                  className="inline-block w-2.5 h-2.5 rounded-[3px] bg-[var(--brand)]"
                                />
                                <span>
                                  {t('studyGoalStep3TimelineLearn', {
                                    n: livePreviewGoal.pacing.newCardWindowDays,
                                  })}
                                </span>
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <i
                                  aria-hidden="true"
                                  className="study-goal-timeline-legend-review inline-block w-2.5 h-2.5 rounded-[3px]"
                                />
                                <span>
                                  {livePreviewGoal.pacing.inSprintBuffer
                                    ? t('studyGoalPacingSprintBadge')
                                    : t('studyGoalStep3TimelineReview', {
                                        n: livePreviewGoal.pacing.effectiveBufferDays,
                                      })}
                                </span>
                              </span>
                            </div>
                          </div>
                        )}
                      </output>

                      {/* Single Native Buffer Range Slider (combined aria-valuetext prevents live-region spam) */}
                      {effectiveSliderMax > 0 && livePreviewGoal.pacing.unseenNew > 0 && (
                        <div className="pt-4 border-t border-[var(--border-subtle)]">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={bufferInputId}
                              className="text-[13px] font-medium text-[var(--text-primary)]"
                            >
                              {t('studyGoalStep3BufferSliderLabel')}
                            </label>
                            <output
                              htmlFor={bufferInputId}
                              className="text-[13px] font-semibold tabular-nums text-[var(--brand-text)]"
                            >
                              {effectiveBufferForPreview} {t('daysUnit')}
                            </output>
                          </div>
                          <input
                            id={bufferInputId}
                            name="buffer_days"
                            type="range"
                            min={0}
                            max={effectiveSliderMax}
                            step={1}
                            value={effectiveBufferForPreview}
                            aria-valuetext={t('studyGoalSliderValueText', {
                              days: effectiveBufferForPreview,
                              daily: livePreviewGoal.pacing.suggestedNewPerDayTotal,
                            })}
                            onChange={(e) => {
                              const nextVal = parseInt(e.target.value, 10);
                              setBufferTouched(true);
                              setDiscardConfirmTarget(null);
                              setDraftBufferDays(
                                Number.isFinite(nextVal)
                                  ? Math.max(0, Math.min(effectiveSliderMax, nextVal))
                                  : 0
                              );
                            }}
                            style={
                              {
                                '--attr-min': 0,
                                '--attr-max': effectiveSliderMax,
                                '--control-value': effectiveBufferForPreview,
                              } as React.CSSProperties
                            }
                            className="study-goal-range-slider mt-1.5"
                          />
                        </div>
                      )}

                      {/* Collapsible Per-Deck Breakdown (hidden by default to keep Step 3 calm) */}
                      {livePreviewGoal.pacing.decks.length > 0 && (
                        <details className="study-goal-breakdown-details">
                          <summary className="study-goal-breakdown-summary">
                            <span>
                              {t('studyGoalStep3BreakdownToggle', {
                                n: livePreviewGoal.pacing.decks.length,
                              })}
                            </span>
                          </summary>
                          <div className="study-goal-breakdown-list">
                            {livePreviewGoal.pacing.decks.map((d) => (
                              <div
                                key={d.deckId}
                                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 flex items-center justify-between gap-2 text-[11.5px]"
                              >
                                <div className="min-w-0 flex items-center gap-1.5">
                                  <span className="font-medium text-[var(--text-primary)] truncate">
                                    {d.fullName}
                                  </span>
                                  {d.isPresetShared && (
                                    <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10px] text-[var(--text-muted)] shrink-0">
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
                                  <span>
                                    {t('studyGoalDeckCurrentRate', { n: d.currentNewPerDay })}
                                  </span>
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
                        </details>
                      )}
                    </div>
                  ) : (
                    <div>
                      <h3 ref={stepHeadingRef} tabIndex={-1} className="study-goal-step-q">
                        {t('studyGoalStep3ReadyTitle')}
                      </h3>
                      <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed mt-1.5">
                        {t('studyGoalStep3UnboundSub')}
                      </p>
                    </div>
                  )}

                  {/* Dashboard Pin Toggle */}
                  <label
                    htmlFor={pinSwitchId}
                    data-locked={pinRequired ? 'true' : undefined}
                    className="study-goal-pin-card mt-5"
                  >
                    <span className="min-w-0 flex-1 text-[13px] font-medium text-[var(--text-primary)]">
                      {t('studyGoalStep3PinTitle')}
                    </span>
                    <input
                      id={pinSwitchId}
                      name="pinned"
                      type="checkbox"
                      checked={effectiveDraftPinned}
                      disabled={pinRequired}
                      onChange={(e) => {
                        if (pinRequired) return;
                        setDraftPinned(e.target.checked);
                        setDiscardConfirmTarget(null);
                      }}
                      {...({ switch: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                      {...(supportsNativeSwitch
                        ? {}
                        : { role: 'switch', 'aria-checked': effectiveDraftPinned })}
                      data-switch-fallback={supportsNativeSwitch ? 'false' : 'true'}
                      className="anki-switch shrink-0"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Pinned Step-Aware Footer with Reserved Non-Shifting Discard Guard */}
            <footer className="px-6 pt-1.5 pb-5 shrink-0">
              <p
                id={discardMsgId}
                aria-hidden={discardConfirmTarget === null ? 'true' : undefined}
                className={`text-[12px] font-medium text-[var(--status-warning-text)] mb-2 min-h-[18px] transition-opacity ${
                  discardConfirmTarget !== null ? 'visible opacity-100' : 'invisible opacity-0'
                }`}
              >
                {t('studyGoalUnsavedPrompt')}
              </p>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  {wizardStep > 1 ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => transitionToStep(wizardStep === 3 ? 2 : 1)}
                      className="btn-ghost !h-9 !px-3 -ms-2 !text-[12.5px] inline-flex items-center gap-1"
                    >
                      <svg
                        className="w-3.5 h-3.5 rtl:scale-x-[-1]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m15 18-6-6 6-6" />
                      </svg>
                      <span>{t('studyGoalPrevStepBtn')}</span>
                    </button>
                  ) : showShortcutHints ? (
                    <span className="text-[11.5px] text-[var(--text-muted)] inline-flex items-center gap-1.5">
                      <kbd className="study-goal-kbd">Enter</kbd>
                      <span>{t('studyGoalHintContinue')}</span>
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {discardConfirmTarget !== null && (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleConfirmDiscard}
                        className="btn-danger-tinted !h-9 !px-3 !rounded-xl !text-[12px]"
                      >
                        {t('studyGoalDiscardChangesBtn')}
                      </button>
                      <button
                        ref={keepEditingBtnRef}
                        type="button"
                        disabled={saving}
                        aria-describedby={discardMsgId}
                        onClick={() => setDiscardConfirmTarget(null)}
                        className="btn-secondary !h-9 !px-3 !rounded-xl !text-[12px]"
                      >
                        {t('studyGoalKeepEditingBtn')}
                      </button>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={saving}
                    className="btn-primary !h-9 !px-4 !rounded-xl !text-[12.5px] inline-flex items-center gap-1.5 shrink-0"
                  >
                    <span>
                      {wizardStep === 1
                        ? t('studyGoalNextToDecks')
                        : wizardStep === 2
                        ? draftDeckIds.length === 0
                          ? t('studyGoalSkipToCountdown')
                          : t('studyGoalNextToPace')
                        : editingGoalId
                        ? t('studyGoalSaveBtn')
                        : t('studyGoalStartCountdownBtn')}
                    </span>
                    {wizardStep < 3 && (
                      <svg
                        className="w-3.5 h-3.5 rtl:scale-x-[-1]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
            </footer>
          </form>
        ) : (
          <div className="flex-1 overflow-y-auto modal-contain-scroll p-5 space-y-4">
              {/* Multi-Goal Comparison Overview List */}
              {overviewGoals.length >= 2 && (() => {
                const warningCount = overviewGoals.filter((g) => hasGoalPacingWarning(g)).length;
                return (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap px-0.5">
                      <h3 className="text-[12px] font-semibold text-[var(--text-secondary)]">
                        {t('studyGoalMultiOverviewTitle', { n: overviewGoals.length })}
                      </h3>
                      {warningCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full border border-[var(--status-warning)]/30 bg-[var(--status-warning-soft)] text-[var(--status-warning-text)] text-[10.5px] font-semibold tabular-nums">
                          {t('studyGoalMultiWarningCount', { n: warningCount })}
                        </span>
                      )}
                    </div>
                    <div role="list" className="space-y-2">
                      {overviewGoals.map((goal) => {
                        const active = goal.id === selectedGoal?.id;
                        const isPrimary = goal.id === primaryGoal?.id;
                        const behindDecks = getGoalBehindAdjustableDecks(goal);
                        const goalWarn = hasGoalPacingWarning(goal);
                        const isApplyingGoal = applyingGoalId === goal.id;
                        return (
                          <div
                            key={goal.id}
                            role="listitem"
                            className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                              active
                                ? 'border-[var(--brand-border)] bg-[var(--brand-soft)]/45'
                                : 'bg-[var(--bg-card)] border-[var(--border-subtle)] hover:border-[var(--brand-border)]'
                            }`}
                          >
                            <button
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setSelectedGoalId(goal.id);
                                setConfirmDeleteGoalId(null);
                                setConfirmPresetDeckId(null);
                              }}
                              className="min-w-0 flex-1 text-start space-y-1.5 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                {isPrimary && (
                                  <span
                                    aria-hidden="true"
                                    className="w-1.5 h-1.5 rounded-full bg-[var(--brand)] shrink-0"
                                  />
                                )}
                                <span className="text-[12.5px] font-semibold text-[var(--text-primary)] truncate">
                                  {goal.title}
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[10.5px] font-medium text-[var(--text-secondary)] tabular-nums shrink-0">
                                  {formatCountdownBadgeText(goal)}
                                </span>
                              </div>
                              {goal.pacing.hasBoundDecks ? (
                                <div className="flex items-center gap-2 flex-wrap text-[11px] text-[var(--text-secondary)] tabular-nums">
                                  <span
                                    aria-hidden="true"
                                    className="w-16 h-1.5 rounded-full bg-[var(--dashboard-track)] overflow-hidden shrink-0"
                                  >
                                    <span
                                      className="block h-full rounded-full"
                                      style={{
                                        width: `${Math.max(
                                          goal.pacing.studiedPct,
                                          goal.pacing.studiedCount > 0 ? 4 : 0
                                        )}%`,
                                        backgroundColor:
                                          goal.pacing.status === 'completed'
                                            ? 'var(--status-success)'
                                            : 'var(--brand)',
                                      }}
                                    />
                                  </span>
                                  <span>{goal.pacing.studiedPct}%</span>
                                  <span aria-hidden="true" className="opacity-45">
                                    ·
                                  </span>
                                  <span>
                                    {t('studyGoalPacingUnseenCount', {
                                      n: goal.pacing.unseenNew.toLocaleString(),
                                    })}
                                  </span>
                                  {goal.daysLeft > 0 && goal.pacing.unseenNew > 0 && (
                                    <>
                                      <span aria-hidden="true" className="opacity-45">
                                        ·
                                      </span>
                                      <span>
                                        {t('studyGoalDeckCurrentRate', {
                                          n: goal.pacing.currentNewPerDayTotal,
                                        })}
                                      </span>
                                      {goalWarn && (
                                        <span className="font-semibold text-[var(--status-warning-text)]">
                                          →{' '}
                                          {t('studyGoalDeckSuggestedRate', {
                                            n: goal.pacing.suggestedNewPerDayTotal,
                                          })}
                                        </span>
                                      )}
                                    </>
                                  )}
                                </div>
                              ) : (
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  {t('studyGoalRowStatusUnbound')}
                                </div>
                              )}
                            </button>

                            <div className="shrink-0 flex items-center">
                              {behindDecks.length > 0 ? (
                                <button
                                  type="button"
                                  disabled={isApplyingGoal || Boolean(applyingDeckId) || saving}
                                  onClick={() => {
                                    setSelectedGoalId(goal.id);
                                    void handleApplyGoalSuggestedLimits(goal);
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-[var(--brand-soft)] border border-[var(--brand-border)] text-[var(--brand-text)] hover:bg-[var(--brand-soft-strong)] text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-45 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-1"
                                >
                                  {t('studyGoalQuickAdoptBtn')}
                                </button>
                              ) : goal.pacing.status === 'completed' ? (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--status-success-soft)] text-[var(--status-success-text)] text-[10.5px] font-semibold whitespace-nowrap">
                                  {t('studyGoalRowStatusCompleted')}
                                </span>
                              ) : goal.pacing.status === 'on_track' ? (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--status-success-soft)] text-[var(--status-success-text)] text-[10.5px] font-semibold whitespace-nowrap">
                                  {t('studyGoalRowStatusOnTrack')}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })()}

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
                        (selectedGoal.pinned ||
                        isStudyGoalPinRequired(goals, selectedGoal.id, selectedGoal.daysLeft) ? (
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
                                  {canApplySuggested && (
                                    <button
                                      type="button"
                                      disabled={isApplying || saving}
                                      onClick={() => {
                                        void handleApplyDeckLimit(
                                          d.deckId,
                                          d.suggestedNewPerDay
                                        );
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
            </div>
          )}
      </div>
    </dialog>
  );
};
