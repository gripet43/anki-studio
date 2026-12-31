import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ANKI_FLAG_PALETTE,
  CardFlagColor,
  REVIEW_CONTENT_SCALES,
  ReviewContentScale,
  ReviewDockPosition,
  ReviewFontFamily,
  ReviewLineHeight,
  ReviewStageWidth,
  ReviewTextAlign,
  triggerNativeHaptic,
  callAnki,
  isAnkiNativeEnv,
} from '../../bridge/pycmd';
import {
  buildReviewTypographyOverrideCss,
  resolveReviewFontFamilyCss,
  resolveReviewLineHeightValue,
} from '../../utils/cardTypography';
import { detectTrackACardIssue } from '../../utils/compatHint';
import {
  CARD_PAPER_STYLES,
  formatStackTransform,
  getCardPaperPalette,
  getCardPaperStackSlots,
  getExpandedStackPoses,
  isNoteStockPaper,
  type CardPaperStyle,
} from '../../utils/cardPaperStyle';
import { formatShortcut, translate } from '../../i18n/translations';
import { usePresence } from '../../hooks/usePresence';
import {
  appActions,
  getActiveSnoozedEntriesForSession,
  getAppState,
  setAppState,
  showToast,
  useAppStore,
} from '../../stores/useAppStore';
import { renderMathAndRichHtml } from '../../utils/mathRenderer';
import {
  cardDebugSnapshotFromReviewCard,
  collectAndCopyCardDebugInfo,
} from '../../utils/cardDebugInfo';
import { getClosestFromTarget, isTypingTarget } from '../../utils/domTarget';
import { buildShuffledMcqOptions, evaluateMcqSelection } from '../../utils/mcq';
import {
  playMcqCorrectChime,
  playMcqWrongTone,
  playReviewMilestoneChime,
  preloadReviewFeedbackSounds,
} from '../../utils/reviewFeedbackAudio';
import {
  evaluateReviewMilestoneProgress,
  REVIEW_MILESTONE_SOUND_DELAY_MS,
  REVIEW_MILESTONE_WHISPER_MS,
  type ReviewMilestonePercent,
} from '../../utils/reviewMilestones';
import { shouldTriggerSupportPromptModal } from '../../utils/supportPrompt';
import { McqReviewCard } from './McqReviewCard';
import { ReviewerProgressBar } from './ReviewerProgressBar';
import {
  resolveManualPlayAudioFiles,
  resolveVisibleAudioFiles,
} from '../../utils/reviewAudio';
import {
  cancelActiveSwipeDrag,
  computeSwipeFlyDurationMs,
  createSwipeGestureState,
  hasScrollableHorizontalAncestor,
  type NativeWheelPhase,
  resetSwipeForCardChange,
  type ReviewSwipeAction,
  SPRING_BACK_DURATION_MS,
  stepNativeWheelPhase,
  stepSwipeRelease,
  stepSwipeWheel,
  type SwipeReleaseDecision,
  type SwipeVisualPose,
  UNFLIPPED_WOBBLE_WATCHDOG_MS,
  WHEEL_NATIVE_WATCHDOG_MS,
  noteBlockedWheelInertia,
  WHEEL_SILENCE_RELEASE_MS,
} from '../../utils/reviewSwipeGesture';
import { getAccentScale, resolveThemeMode } from '../../utils/themeTokens';
import { CopyDebugInfoButton } from '../common/CopyDebugInfoButton';
import { StudioSelect } from '../common/StudioSelect';
import {
  CelebrationIllustration,
  hasIllustrationPack,
  ReviewerCornerDecor,
} from '../common/ThemeIllustrations';
import { Tooltip } from '../common/Tooltip';
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, CloseIcon } from '../common/Icons';
import {
  handleWindowDoubleClick,
  isNonDragTarget,
  startWindowDrag,
} from '../../utils/windowDrag';
import { LightboxTarget, ReviewerImageLightbox } from './ReviewerImageLightbox';
import {
  loadScratchpadPrefs,
  ReviewerScratchpadOverlay,
  saveScratchpadPrefs,
  ScratchpadColorId,
  ScratchpadIcon,
  ScratchpadSizeId,
  ScratchpadStroke,
  ScratchpadTool,
  ScratchpadToolbar,
} from './ReviewerScratchpad';
import {
  prefetchSandboxFonts,
  prefetchSandboxKatexFontCss,
  SandboxCardFrame,
} from './SandboxCardFrame';

export const ReviewerWidthGlyph: React.FC<{ mode: ReviewStageWidth; active: boolean }> = ({
  mode,
  active,
}) => {
  const innerRect =
    mode === 'standard'
      ? { x: 6, width: 6 }
      : mode === 'wide'
      ? { x: 4, width: 10 }
      : mode === 'full'
      ? { x: 2.5, width: 13 }
      : { x: 5, width: 8 };

  return (
    <svg
      className={`w-[18px] h-[14px] shrink-0 ${
        active ? 'text-[var(--brand-text)]' : 'text-[var(--text-secondary)]'
      }`}
      viewBox="0 0 18 14"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1.5"
        width="16"
        height="11"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeOpacity={active ? 0.6 : 0.45}
      />
      <rect
        x={innerRect.x}
        y="3.75"
        width={innerRect.width}
        height="6.5"
        rx="1"
        fill="currentColor"
        fillOpacity={active ? 0.28 : 0.12}
        stroke="currentColor"
        strokeWidth={active ? 1.25 : 1.1}
        strokeOpacity={active ? 0.95 : 0.78}
      />
      {mode === 'auto' && (
        <>
          <path
            d="M3.8 5.5 2.5 7l1.3 1.5"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={active ? 0.95 : 0.78}
          />
          <path
            d="M14.2 5.5 15.5 7l-1.3 1.5"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={active ? 0.95 : 0.78}
          />
        </>
      )}
    </svg>
  );
};

export const ReviewerDockPositionGlyph: React.FC<{
  mode: ReviewDockPosition;
  active: boolean;
}> = ({ mode, active }) => {
  const isSide = mode === 'side';
  return (
    <svg
      className={`w-[18px] h-[14px] shrink-0 ${isSide ? 'rtl:-scale-x-100' : ''} ${
        active ? 'text-[var(--brand-text)]' : 'text-[var(--text-secondary)]'
      }`}
      viewBox="0 0 18 14"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1.5"
        width="16"
        height="11"
        rx="2"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeOpacity={active ? 0.6 : 0.45}
      />
      {isSide ? (
        <>
          <rect
            x="2.75"
            y="3.25"
            width="8.5"
            height="7.5"
            rx="0.9"
            fill="currentColor"
            fillOpacity={active ? 0.14 : 0.08}
            stroke="currentColor"
            strokeWidth="1"
            strokeOpacity={active ? 0.45 : 0.35}
          />
          <rect
            x="12.5"
            y="3.25"
            width="2.75"
            height="7.5"
            rx="0.7"
            fill="currentColor"
            fillOpacity={active ? 0.42 : 0.24}
            stroke="currentColor"
            strokeWidth={active ? 1.25 : 1.1}
            strokeOpacity={active ? 0.95 : 0.8}
          />
        </>
      ) : (
        <>
          <rect
            x="2.75"
            y="3.25"
            width="12.5"
            height="4.75"
            rx="0.9"
            fill="currentColor"
            fillOpacity={active ? 0.14 : 0.08}
            stroke="currentColor"
            strokeWidth="1"
            strokeOpacity={active ? 0.45 : 0.35}
          />
          <rect
            x="2.75"
            y="9.1"
            width="12.5"
            height="1.75"
            rx="0.7"
            fill="currentColor"
            fillOpacity={active ? 0.42 : 0.24}
            stroke="currentColor"
            strokeWidth={active ? 1.25 : 1.1}
            strokeOpacity={active ? 0.95 : 0.8}
          />
        </>
      )}
    </svg>
  );
};

export const ReviewerView: React.FC = () => {
  const {
    reviewQueue,
    currentCardIndex,
    isSessionComplete,
    reviewLoading,
    reviewLoadError,
    isPreviewSession,
    isCardFlipped,
    sessionTotalTimeMs,
    revealedHintsCount,
    optionKeyHeld,
    answerButtonMode,
    sessionStudiedCount,
    sessionUniqueCardIds,
    sessionNativeRemainingCount,
    sessionCorrectCount,
    reviewSessionEpoch,
    inlineEditing,
    editingField,
    inspectorOpen,
    scratchpadOpen,
    slashMenuOpen,
    playingAudioFile,
    decks,
    theme,
    systemDark,
    accentColor,
    resolvedLang,
    envInfo,
    showShortcutHints,
    showIllustrations,
    activeDeckId,
    reviewScopeDeckId,
    compatMode,
    sandboxNoteTypeIds,
    autoPlayFrontAudio,
    autoPlayBackAudio,
    cardAudioVolume,
    reviewStageWidth,
    reviewContentScale,
    reviewFontFamily,
    reviewLineHeight,
    reviewTextAlign,
    cardPaperStyle,
    deckCardIndex,
    reviewDockPosition,
    reviewSwipeGestures,
    reviewSwipeLeftAction,
    reviewSwipeRightAction,
    mcqShuffleOptions,
    reviewFeedbackSound,
    reviewFeedbackSoundVolume,
    showReviewMilestones,
    supportPrompt,
    whatsNewModalOpen,
    whatsNewShownThisSession,
    onboardingModalOpen,
    onboardingShownThisSession,
    zenMode,
    dashboard,
    undoStack,
    dayBoundary,
    pendingDayRollover,
    reviewSessionDayKey,
    snoozedCards,
    scopedSessionCardIds,
  } = useAppStore();

  const resolvedTheme = resolveThemeMode(theme, systemDark);
  const isDark = resolvedTheme === 'dark';
  const brandHex = getAccentScale(accentColor, resolvedTheme).brand;
  const t = (key: any, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);
  const platform = envInfo.platform;
  const isMac = platform === 'mac' || envInfo.platform === 'mac';
  const isSideDock = reviewDockPosition === 'side';

  const currentCard = reviewQueue[currentCardIndex] || reviewQueue[0];
  const cardInstanceKey = currentCard
    ? `${currentCard.id}:${sessionStudiedCount}:${currentCardIndex}`
    : '';
  const cardInstanceKeyRef = useRef<string>(cardInstanceKey);
  cardInstanceKeyRef.current = cardInstanceKey;
  const [cardEnterSettledKey, setCardEnterSettledKey] = useState<string>('');
  const cardEnterSettledRef = useRef<string>('');
  const settleCardEnterAnimation = useCallback(() => {
    const activeKey = cardInstanceKeyRef.current;
    if (!activeKey || cardEnterSettledRef.current === activeKey) return;
    cardEnterSettledRef.current = activeKey;
    setCardEnterSettledKey(activeKey);
  }, []);
  const cardEnterTrackerRef = useRef<{ key: string; alt: boolean }>({
    key: cardInstanceKey,
    alt: false,
  });
  if (cardEnterTrackerRef.current.key !== cardInstanceKey) {
    cardEnterTrackerRef.current = {
      key: cardInstanceKey,
      alt: !cardEnterTrackerRef.current.alt,
    };
  }
  const cardEnterClass =
    cardEnterSettledKey === cardInstanceKey
      ? ''
      : cardEnterTrackerRef.current.alt
      ? 'ui-card-enter-alt'
      : 'ui-card-enter';

  const isExplicitlySandboxedMcq = Boolean(
    currentCard?.notetypeId && sandboxNoteTypeIds.includes(String(currentCard.notetypeId))
  );
  const isMcqCard = Boolean(currentCard?.mcq && !isExplicitlySandboxedMcq);
  const [mcqSelectedIndices, setMcqSelectedIndices] = useState<number[]>([]);
  const [mcqSubmitted, setMcqSubmitted] = useState<boolean>(false);
  const [mcqOutcome, setMcqOutcome] = useState<{
    isCorrect: boolean;
    recommendedEase: 1 | 3;
  } | null>(null);
  const mcqRevealGuardUntilRef = useRef<number>(0);

  useEffect(() => {
    setMcqSelectedIndices([]);
    setMcqSubmitted(false);
    setMcqOutcome(null);
    mcqRevealGuardUntilRef.current = 0;
  }, [cardInstanceKey]);

  useEffect(() => {
    if (!isCardFlipped && mcqSubmitted) {
      setMcqSelectedIndices([]);
      setMcqSubmitted(false);
      setMcqOutcome(null);
      mcqRevealGuardUntilRef.current = 0;
    }
  }, [isCardFlipped, mcqSubmitted]);

  const mcqDisplayedOptions = useMemo(() => {
    if (!isMcqCard || !currentCard?.mcq) return [];
    return buildShuffledMcqOptions(
      currentCard.mcq.options,
      cardInstanceKey || String(currentCard.id),
      mcqShuffleOptions
    );
  }, [isMcqCard, currentCard, cardInstanceKey, mcqShuffleOptions]);

  const finalizeMcqSubmission = useCallback(
    (selected: number[]) => {
      if (!isMcqCard || !currentCard?.mcq || mcqSubmitted) return;
      const outcome = evaluateMcqSelection(
        currentCard.mcq.mode,
        selected,
        currentCard.mcq.correctIndices
      );
      setMcqSelectedIndices(selected);
      setMcqSubmitted(true);
      setMcqOutcome({
        isCorrect: outcome.isCorrect,
        recommendedEase: outcome.recommendedEase,
      });
      mcqRevealGuardUntilRef.current = Date.now() + 350;
      appActions.flipCard();
      appActions.trackFeature('mcq_review');
      if (reviewFeedbackSound && !zenMode) {
        if (outcome.isCorrect) playMcqCorrectChime();
        else playMcqWrongTone();
      }
    },
    [isMcqCard, currentCard, mcqSubmitted, reviewFeedbackSound, zenMode]
  );

  const handleMcqSelectOption = useCallback(
    (origIndex: number) => {
      if (!isMcqCard || !currentCard?.mcq || mcqSubmitted) return;
      if (currentCard.mcq.mode === 'single') {
        finalizeMcqSubmission([origIndex]);
      } else {
        setMcqSelectedIndices((prev) =>
          prev.includes(origIndex)
            ? prev.filter((idx) => idx !== origIndex)
            : [...prev, origIndex]
        );
      }
    },
    [isMcqCard, currentCard, mcqSubmitted, finalizeMcqSubmission]
  );

  const handleMcqConfirmMultiple = useCallback(() => {
    if (!isMcqCard || !currentCard?.mcq || mcqSubmitted || mcqSelectedIndices.length === 0) {
      return;
    }
    finalizeMcqSubmission(mcqSelectedIndices);
  }, [isMcqCard, currentCard, mcqSubmitted, mcqSelectedIndices, finalizeMcqSubmission]);

  const isNoteTypeSandboxed = Boolean(
    currentCard?.notetypeId && sandboxNoteTypeIds.includes(String(currentCard.notetypeId))
  );

  const [runtimeBrokenMediaCardId, setRuntimeBrokenMediaCardId] = useState<string | null>(null);
  const [dismissedCompatKeys, setDismissedCompatKeys] = useState<string[]>([]);

  useEffect(() => {
    setRuntimeBrokenMediaCardId(null);
  }, [currentCard?.id]);

  useEffect(() => {
    if (isMcqCard) return;
    if (!currentCard || (!compatMode && !currentCard.needsSandbox && !isNoteTypeSandboxed)) return;
    if (currentCard.sandboxFrontHtml || currentCard.sandboxBackHtml) {
      prefetchSandboxKatexFontCss();
    }
    const nextCard = reviewQueue[currentCardIndex + 1];
    if (nextCard?.sandboxFonts?.length) {
      prefetchSandboxFonts(nextCard.sandboxFonts);
    }
  }, [currentCard, currentCardIndex, reviewQueue, compatMode, isNoteTypeSandboxed]);

  const canUndo = undoStack.length > 0;

  const [fieldsDraft, setFieldsDraft] = useState<Record<string, string>>(currentCard?.fields || {});
  const [originalFieldsDraft, setOriginalFieldsDraft] = useState<Record<string, string>>(
    currentCard?.fields || {}
  );
  const [activeFieldKey, setActiveFieldKey] = useState<string>(
    () => editingField || t('cardBackLabel')
  );
  const [newTagInput, setNewTagInput] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [selectedSlashIdx, setSelectedSlashIdx] = useState(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingForget, setConfirmingForget] = useState(false);
  const [flagPopoverOpen, setFlagPopoverOpen] = useState(false);
  const [displayPopoverOpen, setDisplayPopoverOpen] = useState(false);
  const [audioPopoverOpen, setAudioPopoverOpen] = useState(false);
  const [lightboxTarget, setLightboxTarget] = useState<LightboxTarget | null>(null);
  const [pendingSwipe, setPendingSwipe] = useState<{
    dir: 'left' | 'right';
    cardKey: string;
  } | null>(null);
  const swipingDir: 'left' | 'right' | null =
    pendingSwipe && pendingSwipe.cardKey === cardInstanceKey ? pendingSwipe.dir : null;
  const [swipeFromGesture, setSwipeFromGesture] = useState(false);
  const [gestureFlyPose, setGestureFlyPose] = useState<SwipeVisualPose | null>(null);
  const [gestureFlyDurMs, setGestureFlyDurMs] = useState<number>(175);
  const swipeMachineRef = useRef(createSwipeGestureState());
  const swipeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swipeAttemptSeqRef = useRef<number>(0);
  const answerInFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const springCleanupRef = useRef<(() => void) | null>(null);
  const cancelPendingSpringCleanup = useCallback(() => {
    if (springCleanupRef.current) {
      const cleanup = springCleanupRef.current;
      springCleanupRef.current = null;
      cleanup();
    }
  }, []);
  const wheelSilenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nativeWatchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const pendingPoseRef = useRef<SwipeVisualPose | null>(null);
  const reducedMotionRef = useRef<boolean>(false);
  const lastPinchTsRef = useRef<number>(0);
  const prevLightboxOpenRef = useRef<boolean>(false);
  const prevScratchpadOpenRef = useRef<boolean>(false);
  const stageScrollRef = useRef<HTMLDivElement>(null);
  const cardShellRef = useRef<HTMLDivElement>(null);
  const cardGlowGoodRef = useRef<HTMLDivElement>(null);
  const cardGlowAgainRef = useRef<HTMLDivElement>(null);
  const stampGoodRef = useRef<HTMLDivElement>(null);
  const stampAgainRef = useRef<HTMLDivElement>(null);
  const cardHeaderMetaRef = useRef<HTMLDivElement>(null);
  const pullPillRef = useRef<HTMLDivElement>(null);
  const dockFooterRef = useRef<HTMLElement>(null);
  const lastCardChangeReasonRef = useRef<'gesture' | 'already_reset' | 'other'>('other');
  const supportModalTriggeredRef = useRef(false);
  const inspectorPresence = usePresence(inspectorOpen, 180);
  const lastLightboxTargetRef = useRef<LightboxTarget | null>(null);
  if (lightboxTarget) {
    lastLightboxTargetRef.current = lightboxTarget;
  }
  const lightboxPresence = usePresence(Boolean(lightboxTarget), 140);

  // Full-stage translucent scratchpad state (persists pen prefs across sessions; auto-clears & exits on next card)
  const initialScratchpadPrefsRef = useRef<ReturnType<typeof loadScratchpadPrefs> | null>(null);
  if (initialScratchpadPrefsRef.current === null) {
    initialScratchpadPrefsRef.current = loadScratchpadPrefs();
  }
  const setScratchpadOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setAppState((prev) => ({
        scratchpadOpen: typeof next === 'function' ? next(prev.scratchpadOpen) : next,
      }));
    },
    []
  );
  const [scratchpadTool, setScratchpadTool] = useState<ScratchpadTool>(
    initialScratchpadPrefsRef.current.tool
  );
  const [scratchpadColor, setScratchpadColor] = useState<ScratchpadColorId>(
    initialScratchpadPrefsRef.current.colorId
  );
  const [scratchpadSize, setScratchpadSize] = useState<ScratchpadSizeId>(
    initialScratchpadPrefsRef.current.sizeId
  );
  const lastDrawToolRef = useRef<'pen' | 'highlighter'>(initialScratchpadPrefsRef.current.tool);

  useEffect(() => {
    if (scratchpadTool === 'pen' || scratchpadTool === 'highlighter') {
      lastDrawToolRef.current = scratchpadTool;
    }
    saveScratchpadPrefs({
      tool: lastDrawToolRef.current,
      colorId: scratchpadColor,
      sizeId: scratchpadSize,
    });
  }, [scratchpadTool, scratchpadColor, scratchpadSize]);
  const [scratchpadHistory, setScratchpadHistory] = useState<{
    past: ScratchpadStroke[][];
    present: ScratchpadStroke[];
    future: ScratchpadStroke[][];
  }>({ past: [], present: [], future: [] });

  const handleScratchpadCommitStroke = useCallback((stroke: ScratchpadStroke) => {
    setScratchpadHistory((prev) => ({
      past: [...prev.past.slice(-39), prev.present],
      present: [...prev.present, stroke],
      future: [],
    }));
  }, []);

  const handleScratchpadEraseStrokeIds = useCallback((ids: number[]) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    setScratchpadHistory((prev) => {
      const nextPresent = prev.present.filter((s) => !idSet.has(s.id));
      if (nextPresent.length === prev.present.length) return prev;
      return {
        past: [...prev.past.slice(-39), prev.present],
        present: nextPresent,
        future: [],
      };
    });
  }, []);

  const handleScratchpadUndo = useCallback(() => {
    setScratchpadHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future.slice(0, 39)],
      };
    });
  }, []);

  const handleScratchpadRedo = useCallback(() => {
    setScratchpadHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = prev.future[0];
      return {
        past: [...prev.past.slice(-39), prev.present],
        present: next,
        future: prev.future.slice(1),
      };
    });
  }, []);

  const handleScratchpadClear = useCallback(() => {
    setScratchpadHistory((prev) => {
      if (prev.present.length === 0) return prev;
      return {
        past: [...prev.past.slice(-39), prev.present],
        present: [],
        future: [],
      };
    });
  }, []);

  const toggleScratchpad = useCallback(() => {
    setAppState((prev) => {
      const next = !prev.scratchpadOpen;
      return {
        scratchpadOpen: next,
        ...(next ? { inspectorOpen: false } : {}),
      };
    });
  }, []);

  // Auto-exit scratchpad and clear strokes whenever advancing to a new card instance
  useEffect(() => {
    setScratchpadOpen(false);
    setScratchpadHistory({ past: [], present: [], future: [] });
  }, [cardInstanceKey, setScratchpadOpen]);

  useEffect(() => {
    if (!prevScratchpadOpenRef.current && scratchpadOpen) {
      appActions.trackFeature('scratchpad');
    }
    prevScratchpadOpenRef.current = scratchpadOpen;
  }, [scratchpadOpen]);

  useEffect(() => {
    return () => {
      setAppState({ scratchpadOpen: false });
      appActions.dismissGuideTour();
    };
  }, []);

  // Trigger deferred Quick Guide reviewer hint once the first card is ready
  useEffect(() => {
    if (!currentCard || isSessionComplete || inlineEditing) return;
    const live = getAppState();
    if (live.pendingReviewerHints.length === 0 || live.activeGuideTour) return;
    const timer = window.setTimeout(() => {
      appActions.consumePendingReviewerHint();
    }, 360);
    return () => window.clearTimeout(timer);
  }, [currentCard?.id, isSessionComplete, inlineEditing]);

  const audioPopoverId = useId();
  const autoFrontSwitchId = useId();
  const autoBackSwitchId = useId();
  const feedbackSoundSwitchId = useId();
  const flagPopoverId = useId();
  const displayPopoverId = useId();
  const compatSwitchId = useId();
  const supportsNativeSwitch =
    typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype;
  const [toolbarActiveIdx, setToolbarActiveIdx] = useState(0);

  const activeInputRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const audioAnchorRef = useRef<HTMLButtonElement>(null);
  const flagAnchorRef = useRef<HTMLButtonElement>(null);
  const displayAnchorRef = useRef<HTMLButtonElement>(null);
  const audioPopoverRef = useRef<HTMLDivElement>(null);
  const flagPopoverRef = useRef<HTMLDivElement>(null);
  const displayPopoverRef = useRef<HTMLDivElement>(null);

  const closePopoverEl = useCallback((el: HTMLDivElement | null) => {
    if (!el || typeof el.hidePopover !== 'function') return;
    try {
      if (el.matches?.(':popover-open')) {
        el.hidePopover();
      }
    } catch {
      // Ignore environments without Popover API
    }
  }, []);

  const syncPopoverFallbackPosition = useCallback(
    (popoverEl: HTMLDivElement | null, anchorEl: HTMLButtonElement | null) => {
      if (!popoverEl || !anchorEl || typeof window === 'undefined') return;
      const supportsAnchor =
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('position-area', 'block-end') &&
        CSS.supports('anchor-name', '--rev-anchor');
      if (supportsAnchor) {
        popoverEl.style.removeProperty('top');
        popoverEl.style.removeProperty('left');
        return;
      }
      const rect = anchorEl.getBoundingClientRect();
      const popRect = popoverEl.getBoundingClientRect();
      const popWidth = popRect.width || 300;
      const popHeight = popRect.height || 260;
      const margin = 8;
      const isRtlDir =
        typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
      let left = isRtlDir ? rect.left : rect.right - popWidth;
      left = Math.max(margin, Math.min(left, window.innerWidth - popWidth - margin));
      let top = rect.bottom + 8;
      if (top + popHeight > window.innerHeight - margin) {
        top = Math.max(margin, rect.top - popHeight - 8);
      }
      popoverEl.style.left = `${left}px`;
      popoverEl.style.top = `${top}px`;
    },
    []
  );

  useEffect(() => {
    if (!audioPopoverOpen && !flagPopoverOpen && !displayPopoverOpen) return;
    if (typeof window === 'undefined') return;
    const onResize = () => {
      if (audioPopoverOpen) syncPopoverFallbackPosition(audioPopoverRef.current, audioAnchorRef.current);
      if (flagPopoverOpen) syncPopoverFallbackPosition(flagPopoverRef.current, flagAnchorRef.current);
      if (displayPopoverOpen) syncPopoverFallbackPosition(displayPopoverRef.current, displayAnchorRef.current);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [audioPopoverOpen, flagPopoverOpen, displayPopoverOpen, syncPopoverFallbackPosition]);

  useEffect(() => {
    closePopoverEl(audioPopoverRef.current);
    closePopoverEl(flagPopoverRef.current);
    closePopoverEl(displayPopoverRef.current);
    setAudioPopoverOpen(false);
    setFlagPopoverOpen(false);
    setDisplayPopoverOpen(false);
  }, [isSideDock, closePopoverEl]);

  const hasDraftChanges = useMemo(() => {
    const allKeys = Array.from(
      new Set([...Object.keys(fieldsDraft), ...Object.keys(originalFieldsDraft)])
    );
    for (const k of allKeys) {
      if ((fieldsDraft[k] || '') !== (originalFieldsDraft[k] || '')) return true;
    }
    return false;
  }, [fieldsDraft, originalFieldsDraft]);

  useEffect(() => {
    setConfirmingDelete(false);
    setConfirmingForget(false);
    closePopoverEl(audioPopoverRef.current);
    closePopoverEl(flagPopoverRef.current);
    closePopoverEl(displayPopoverRef.current);
    setFlagPopoverOpen(false);
    setDisplayPopoverOpen(false);
    setAudioPopoverOpen(false);
    setLightboxTarget(null);
    if (swipeTimerRef.current) {
      clearTimeout(swipeTimerRef.current);
      swipeTimerRef.current = null;
    }
    cancelPendingSpringCleanup();
    if (wheelSilenceTimerRef.current) {
      clearTimeout(wheelSilenceTimerRef.current);
      wheelSilenceTimerRef.current = null;
    }
    if (nativeWatchdogTimerRef.current) {
      clearTimeout(nativeWatchdogTimerRef.current);
      nativeWatchdogTimerRef.current = null;
    }
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    pendingPoseRef.current = null;
    swipeAttemptSeqRef.current += 1;
    answerInFlightRef.current = false;
    setPendingSwipe(null);
    setSwipeFromGesture(false);
    setGestureFlyPose(null);
    setGestureFlyDurMs(175);
    if (lastCardChangeReasonRef.current !== 'already_reset') {
      resetSwipeForCardChange(swipeMachineRef.current, performance.now(), {
        preserveCooldown: lastCardChangeReasonRef.current === 'gesture',
      });
    }
    lastCardChangeReasonRef.current = 'other';
    if (dockFooterRef.current) {
      dockFooterRef.current.dataset.gestureActiveAction = 'none';
    }
    if (pullPillRef.current) {
      pullPillRef.current.style.opacity = '0';
      pullPillRef.current.style.visibility = 'hidden';
      pullPillRef.current.dataset.visible = 'false';
      pullPillRef.current.dataset.ready = 'false';
    }
    if (stageScrollRef.current) {
      stageScrollRef.current.scrollTop = 0;
    }
    if (currentCard) {
      const fMap: Record<string, string> =
        currentCard.fields && Object.keys(currentCard.fields).length > 0
          ? { ...currentCard.fields }
          : {
              [t('cardFrontLabel')]: currentCard.front,
              [t('cardBackLabel')]: currentCard.meaning,
              ...(currentCard.example ? { [t('exampleLabel')]: currentCard.example } : {}),
            };
      setFieldsDraft(fMap);
      setOriginalFieldsDraft(fMap);
      const keys = currentCard.fieldOrder || Object.keys(fMap);
      const meaningAliases = [
        '释义',
        '解释',
        '背面',
        'Back',
        'Meaning',
        'VocabDefSC',
        'Tiếng Việt',
        'English',
        'Explain1',
        'Back Extra',
      ];
      const preferredMeaningKey = keys.find(
        (k) => meaningAliases.includes(k) && (fMap[k] || '').trim()
      );
      if (editingField && editingField in fMap) {
        setActiveFieldKey(editingField);
      } else if (preferredMeaningKey) {
        setActiveFieldKey(preferredMeaningKey);
      } else if (keys.length > 1) {
        setActiveFieldKey(keys[1]);
      } else if (keys.length > 0) {
        setActiveFieldKey(keys[0]);
      }
    }
  }, [currentCard, cardInstanceKey, isSessionComplete, editingField]);

  useEffect(() => {
    if (inlineEditing) {
      if (swipeTimerRef.current) {
        clearTimeout(swipeTimerRef.current);
        swipeTimerRef.current = null;
      }
      swipeAttemptSeqRef.current += 1;
      answerInFlightRef.current = false;
      setPendingSwipe(null);
      if (activeInputRef.current) {
        activeInputRef.current.focus();
      }
    }
  }, [inlineEditing, activeFieldKey]);

  const clearDragOverlaysDom = useCallback((keepStampsAndGlow: boolean) => {
    if (dockFooterRef.current) {
      dockFooterRef.current.dataset.gestureActiveAction = 'none';
    }
    const pill = pullPillRef.current;
    if (pill) {
      pill.style.opacity = '0';
      pill.style.visibility = 'hidden';
      pill.dataset.visible = 'false';
      pill.dataset.ready = 'false';
    }
    if (!keepStampsAndGlow) {
      if (cardGlowGoodRef.current) cardGlowGoodRef.current.style.opacity = '0';
      if (cardGlowAgainRef.current) cardGlowAgainRef.current.style.opacity = '0';
      const sg = stampGoodRef.current;
      if (sg) {
        sg.style.opacity = '0';
        sg.style.visibility = 'hidden';
        sg.dataset.visible = 'false';
      }
      const sa = stampAgainRef.current;
      if (sa) {
        sa.style.opacity = '0';
        sa.style.visibility = 'hidden';
        sa.dataset.visible = 'false';
      }
      if (cardHeaderMetaRef.current) {
        cardHeaderMetaRef.current.style.opacity = '';
      }
    }
  }, []);

  const resetDragDomImmediate = useCallback(() => {
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    pendingPoseRef.current = null;
    cancelPendingSpringCleanup();
    const shell = cardShellRef.current;
    if (shell) {
      shell.classList.remove('reviewer-card-dragging', 'reviewer-card-spring-back');
      shell.style.transform = '';
      shell.dataset.swipeAxis = 'idle';
      shell.dataset.swipeDir = 'none';
      shell.dataset.swipeThreshold = 'false';
    }
    clearDragOverlaysDom(false);
  }, [cancelPendingSpringCleanup, clearDragOverlaysDom]);

  const applyPoseToDom = useCallback(
    (pose: SwipeVisualPose, flipped: boolean) => {
      const shell = cardShellRef.current;
      if (!shell) return;
      if (!pose.isDragging) {
        resetDragDomImmediate();
        return;
      }

      settleCardEnterAnimation();
      shell.classList.remove('ui-card-enter', 'ui-card-enter-alt', 'reviewer-card-spring-back');
      shell.classList.add('reviewer-card-dragging');
      shell.dataset.swipeAxis = pose.axis;
      shell.dataset.swipeDir = pose.direction || 'none';
      shell.dataset.swipeThreshold = pose.overThreshold ? 'true' : 'false';

      if (!reducedMotionRef.current) {
        shell.style.transform = `translate3d(${pose.visualX.toFixed(1)}px, ${pose.visualY.toFixed(1)}px, 0) rotate(${pose.rotationDeg.toFixed(2)}deg)`;
      }

      if (flipped && pose.axis === 'horizontal') {
        const isRight = pose.direction === 'right';
        const isLeft = pose.direction === 'left';
        const stampAlpha = pose.progress > 0.08 ? Math.min(1, pose.progress * 1.15) : 0;
        const stampScale = pose.overThreshold
          ? 1.05
          : Number((0.86 + pose.progress * 0.14).toFixed(3));
        const reduceMotion = reducedMotionRef.current;

        if (cardGlowGoodRef.current) {
          cardGlowGoodRef.current.style.opacity = isRight ? pose.progress.toFixed(3) : '0';
        }
        if (cardGlowAgainRef.current) {
          cardGlowAgainRef.current.style.opacity = isLeft ? pose.progress.toFixed(3) : '0';
        }

        const sg = stampGoodRef.current;
        if (sg) {
          const showGood = isRight && stampAlpha > 0;
          sg.style.opacity = showGood ? stampAlpha.toFixed(3) : '0';
          sg.style.visibility = showGood ? 'visible' : 'hidden';
          sg.dataset.visible = showGood ? 'true' : 'false';
          if (showGood) {
            sg.style.transform = reduceMotion ? 'rotate(-10deg)' : `rotate(-10deg) scale(${stampScale})`;
          }
        }

        const sa = stampAgainRef.current;
        if (sa) {
          const showAgain = isLeft && stampAlpha > 0;
          sa.style.opacity = showAgain ? stampAlpha.toFixed(3) : '0';
          sa.style.visibility = showAgain ? 'visible' : 'hidden';
          sa.dataset.visible = showAgain ? 'true' : 'false';
          if (showAgain) {
            sa.style.transform = reduceMotion ? 'rotate(10deg)' : `rotate(10deg) scale(${stampScale})`;
          }
        }

        if (cardHeaderMetaRef.current) {
          cardHeaderMetaRef.current.style.opacity =
            pose.progress > 0.05 ? Math.max(0.06, 1 - pose.progress * 1.45).toFixed(3) : '';
        }

        if (dockFooterRef.current) {
          dockFooterRef.current.dataset.gestureActiveAction =
            pose.overThreshold && isLeft
              ? gestureGuardRef.current.reviewSwipeLeftAction
              : pose.overThreshold && isRight
              ? gestureGuardRef.current.reviewSwipeRightAction
              : 'none';
        }

        const pill = pullPillRef.current;
        if (pill && pill.dataset.visible === 'true') {
          pill.style.opacity = '0';
          pill.style.visibility = 'hidden';
          pill.dataset.visible = 'false';
          pill.dataset.ready = 'false';
        }
      } else if (!flipped && pose.axis === 'pull_flip') {
        if (cardGlowGoodRef.current) cardGlowGoodRef.current.style.opacity = '0';
        if (cardGlowAgainRef.current) cardGlowAgainRef.current.style.opacity = '0';
        if (dockFooterRef.current) dockFooterRef.current.dataset.gestureActiveAction = 'none';
        const pill = pullPillRef.current;
        if (pill) {
          const showPill = pose.progress > 0.08;
          pill.style.opacity = showPill ? Math.min(1, pose.progress * 1.15).toFixed(3) : '0';
          pill.style.visibility = showPill ? 'visible' : 'hidden';
          pill.dataset.visible = showPill ? 'true' : 'false';
          pill.dataset.ready = pose.pullFlipReady ? 'true' : 'false';
          if (showPill) {
            pill.style.transform = reducedMotionRef.current
              ? 'translate3d(-50%, 0px, 0)'
              : `translate3d(-50%, ${Math.round(
                  pose.visualY * 0.42
                )}px, 0) scale(${pose.pullFlipReady ? 1.04 : 0.96})`;
          }
        }
      } else {
        // Unflipped horizontal rubber-band wobble: pure transform, zero overlays.
        clearDragOverlaysDom(false);
      }
    },
    [clearDragOverlaysDom, resetDragDomImmediate, settleCardEnterAnimation]
  );

  const startSpringBackDom = useCallback(() => {
    if (dragRafRef.current !== null) {
      cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
    pendingPoseRef.current = null;
    settleCardEnterAnimation();
    cancelPendingSpringCleanup();
    const shell = cardShellRef.current;
    if (shell) {
      shell.classList.remove('reviewer-card-dragging', 'ui-card-enter', 'ui-card-enter-alt');
      shell.classList.add('reviewer-card-spring-back');
      shell.dataset.swipeAxis = 'idle';
      shell.dataset.swipeDir = 'none';
      shell.dataset.swipeThreshold = 'false';
      if (!reducedMotionRef.current) {
        shell.style.transform = 'translate3d(0px, 0px, 0) rotate(0deg)';
      } else {
        shell.style.transform = '';
      }
    }
    if (cardGlowGoodRef.current) cardGlowGoodRef.current.style.opacity = '0';
    if (cardGlowAgainRef.current) cardGlowAgainRef.current.style.opacity = '0';
    if (stampGoodRef.current) stampGoodRef.current.style.opacity = '0';
    if (stampAgainRef.current) stampAgainRef.current.style.opacity = '0';
    if (cardHeaderMetaRef.current) cardHeaderMetaRef.current.style.opacity = '';
    if (dockFooterRef.current) dockFooterRef.current.dataset.gestureActiveAction = 'none';
    const pill = pullPillRef.current;
    if (pill) {
      pill.style.opacity = '0';
      pill.style.visibility = 'hidden';
      pill.dataset.visible = 'false';
      pill.dataset.ready = 'false';
    }
    const finishSpringBack = () => {
      const s = cardShellRef.current;
      if (s) {
        s.classList.remove('reviewer-card-spring-back', 'ui-card-enter', 'ui-card-enter-alt');
        s.style.transform = '';
      }
      if (stampGoodRef.current) {
        stampGoodRef.current.style.visibility = 'hidden';
        stampGoodRef.current.dataset.visible = 'false';
      }
      if (stampAgainRef.current) {
        stampAgainRef.current.style.visibility = 'hidden';
        stampAgainRef.current.dataset.visible = 'false';
      }
    };
    if (!shell || reducedMotionRef.current) {
      finishSpringBack();
      return;
    }
    let settled = false;
    const onTransitionEnd = (ev: TransitionEvent) => {
      if (ev.target !== shell || ev.propertyName !== 'transform') return;
      complete();
    };
    const detach = () => {
      shell.removeEventListener('transitionend', onTransitionEnd);
      clearTimeout(fallbackTimer);
    };
    const complete = () => {
      if (settled) return;
      settled = true;
      detach();
      if (springCleanupRef.current === detach) {
        springCleanupRef.current = null;
      }
      finishSpringBack();
    };
    const fallbackTimer = setTimeout(complete, SPRING_BACK_DURATION_MS + 60);
    shell.addEventListener('transitionend', onTransitionEnd);
    springCleanupRef.current = detach;
  }, [cancelPendingSpringCleanup, settleCardEnterAnimation]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChange = (ev: MediaQueryListEvent) => {
      reducedMotionRef.current = ev.matches;
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  useLayoutEffect(() => {
    if (!swipingDir) return;
    const shell = cardShellRef.current;
    if (shell) {
      shell.classList.remove('reviewer-card-dragging', 'reviewer-card-spring-back');
      shell.style.transform = '';
      shell.dataset.swipeAxis = 'idle';
      shell.dataset.swipeDir = 'none';
      shell.dataset.swipeThreshold = 'false';
    }
  }, [swipingDir]);

  useLayoutEffect(() => {
    resetDragDomImmediate();
  }, [cardInstanceKey, resetDragDomImmediate]);

  const gestureGuardRef = useRef({
    isSessionComplete,
    currentCardId: currentCard?.id || '',
    isCardFlipped,
    inlineEditing,
    lightboxOpen: Boolean(lightboxTarget),
    popoverOpen: flagPopoverOpen || displayPopoverOpen || audioPopoverOpen,
    swipingDir,
    reviewSwipeGestures,
    reviewSwipeLeftAction,
    reviewSwipeRightAction,
  });
  gestureGuardRef.current = {
    isSessionComplete,
    currentCardId: currentCard?.id || '',
    isCardFlipped,
    inlineEditing,
    lightboxOpen: Boolean(lightboxTarget),
    popoverOpen: flagPopoverOpen || displayPopoverOpen || audioPopoverOpen,
    swipingDir,
    reviewSwipeGestures,
    reviewSwipeLeftAction,
    reviewSwipeRightAction,
  };

  const triggerRateWithSwipe = useCallback(
    (ease: 1 | 2 | 3 | 4, gesturePose?: SwipeVisualPose | null, velocityX?: number) => {
      if (
        swipingDir ||
        gestureGuardRef.current.swipingDir ||
        answerInFlightRef.current ||
        !cardInstanceKey
      ) {
        return;
      }
      const fromGesture = Boolean(gesturePose);
      const attemptId = ++swipeAttemptSeqRef.current;
      const targetCardKey = cardInstanceKey;
      if (fromGesture) {
        appActions.trackFeature('swipe_gesture');
      }

      // 松手/点击当下立即播放对错提示音，避免等待飞出动效（115–260ms）与 Anki IPC 落库造成声画延迟；
      // 疑似最后一张且答对时留给 answerCurrentCard 统一播通关庆祝音，防止双音重叠。
      const liveState = getAppState();
      const activeCard = liveState.reviewQueue[liveState.currentCardIndex] || liveState.reviewQueue[0];
      const isLikelyLastCard =
        ease > 1 && liveState.currentCardIndex + 1 >= liveState.reviewQueue.length;
      let playedFeedbackNow = false;
      if (
        liveState.reviewFeedbackSound &&
        !liveState.zenMode &&
        !activeCard?.mcq &&
        !isLikelyLastCard
      ) {
        if (liveState.playingAudioFile) {
          appActions.stopAudio();
        }
        if (ease > 1) {
          playMcqCorrectChime();
        } else {
          playMcqWrongTone();
        }
        playedFeedbackNow = true;
      }

      if (reducedMotionRef.current) {
        resetDragDomImmediate();
        if (fromGesture) {
          lastCardChangeReasonRef.current = 'gesture';
        }
        answerInFlightRef.current = true;
        void (async () => {
          try {
            await appActions.answerCurrentCard(ease, { skipFeedbackSound: playedFeedbackNow });
          } finally {
            if (mountedRef.current && swipeAttemptSeqRef.current === attemptId) {
              answerInFlightRef.current = false;
            }
          }
        })();
        return;
      }
      cancelPendingSpringCleanup();
      if (!fromGesture) {
        resetDragDomImmediate();
      } else if (dockFooterRef.current) {
        dockFooterRef.current.dataset.gestureActiveAction = 'none';
      }
      lastCardChangeReasonRef.current = fromGesture ? 'gesture' : 'other';
      setSwipeFromGesture(fromGesture);
      setGestureFlyPose(fromGesture && gesturePose ? gesturePose : null);
      const dir: 'left' | 'right' =
        gesturePose?.direction === 'left' || gesturePose?.direction === 'right'
          ? gesturePose.direction
          : ease <= 2
          ? 'left'
          : 'right';
      const flyDurationMs = fromGesture ? computeSwipeFlyDurationMs(velocityX ?? 0) : 260;
      setGestureFlyDurMs(flyDurationMs);
      gestureGuardRef.current.swipingDir = dir;
      setPendingSwipe({ dir, cardKey: targetCardKey });
      swipeTimerRef.current = setTimeout(() => {
        swipeTimerRef.current = null;
        if (dragRafRef.current !== null) {
          cancelAnimationFrame(dragRafRef.current);
          dragRafRef.current = null;
        }
        pendingPoseRef.current = null;
        if (wheelSilenceTimerRef.current) {
          clearTimeout(wheelSilenceTimerRef.current);
          wheelSilenceTimerRef.current = null;
        }
        if (nativeWatchdogTimerRef.current) {
          clearTimeout(nativeWatchdogTimerRef.current);
          nativeWatchdogTimerRef.current = null;
        }
        resetSwipeForCardChange(swipeMachineRef.current, performance.now(), {
          preserveCooldown: fromGesture,
        });
        lastCardChangeReasonRef.current = 'already_reset';
        // Keep the finished card parked off-screen (animation-fill-mode: both) while async native
        // IPC (`answer_card` + `continueReviewSession`) is in flight so it never rebounds onto the
        // stage for a frame before the next card or Session Complete screen mounts.
        answerInFlightRef.current = true;
        void (async () => {
          try {
            await appActions.answerCurrentCard(ease, { skipFeedbackSound: playedFeedbackNow });
          } finally {
            if (mountedRef.current && swipeAttemptSeqRef.current === attemptId) {
              answerInFlightRef.current = false;
              gestureGuardRef.current.swipingDir = null;
              setPendingSwipe((prev) => (prev?.cardKey === targetCardKey ? null : prev));
              setSwipeFromGesture(false);
              setGestureFlyPose(null);
              setGestureFlyDurMs(175);
              resetDragDomImmediate();
            }
          }
        })();
      }, flyDurationMs);
    },
    [swipingDir, cardInstanceKey, resetDragDomImmediate]
  );

  const applySwipeReleaseDecision = useCallback(
    (decision: SwipeReleaseDecision) => {
      if (wheelSilenceTimerRef.current) {
        clearTimeout(wheelSilenceTimerRef.current);
        wheelSilenceTimerRef.current = null;
      }
      if (nativeWatchdogTimerRef.current) {
        clearTimeout(nativeWatchdogTimerRef.current);
        nativeWatchdogTimerRef.current = null;
      }
      if (decision.kind === 'rate') {
        if (dragRafRef.current !== null) {
          cancelAnimationFrame(dragRafRef.current);
          dragRafRef.current = null;
        }
        pendingPoseRef.current = null;
        // Flush final pose stamps/glows cleanly so they stay visible during fly-off.
        applyPoseToDom(decision.pose, true);
        if (decision.hapticPattern) {
          triggerNativeHaptic(decision.hapticPattern);
        }
        triggerRateWithSwipe(decision.ease, decision.pose, decision.velocityX);
        return;
      }
      if (decision.kind === 'flip') {
        if (decision.hapticPattern) {
          triggerNativeHaptic(decision.hapticPattern);
        }
        resetDragDomImmediate();
        appActions.trackFeature('swipe_gesture');
        appActions.flipCard();
        return;
      }
      if (decision.kind === 'spring') {
        startSpringBackDom();
      }
    },
    [applyPoseToDom, resetDragDomImmediate, startSpringBackDom, triggerRateWithSwipe]
  );

  const applySwipeReleaseRef = useRef(applySwipeReleaseDecision);
  applySwipeReleaseRef.current = applySwipeReleaseDecision;
  const applyPoseToDomRef = useRef(applyPoseToDom);
  applyPoseToDomRef.current = applyPoseToDom;
  const startSpringBackRef = useRef(startSpringBackDom);
  startSpringBackRef.current = startSpringBackDom;

  useEffect(() => {
    if (wheelSilenceTimerRef.current) {
      clearTimeout(wheelSilenceTimerRef.current);
      wheelSilenceTimerRef.current = null;
    }
    if (nativeWatchdogTimerRef.current) {
      clearTimeout(nativeWatchdogTimerRef.current);
      nativeWatchdogTimerRef.current = null;
    }
    cancelActiveSwipeDrag(swipeMachineRef.current);
    resetDragDomImmediate();
  }, [isCardFlipped, resetDragDomImmediate]);

  useEffect(() => {
    if (reviewSwipeGestures) return;
    if (wheelSilenceTimerRef.current) {
      clearTimeout(wheelSilenceTimerRef.current);
      wheelSilenceTimerRef.current = null;
    }
    if (nativeWatchdogTimerRef.current) {
      clearTimeout(nativeWatchdogTimerRef.current);
      nativeWatchdogTimerRef.current = null;
    }
    const machine = swipeMachineRef.current;
    cancelActiveSwipeDrag(machine);
    machine.nativePhaseInFlight = false;
    machine.momentumLocked = false;
    resetDragDomImmediate();
  }, [reviewSwipeGestures, resetDragDomImmediate]);

  useEffect(() => {
    const isOpen = Boolean(lightboxTarget);
    if (!prevLightboxOpenRef.current && isOpen) {
      appActions.trackFeature('image_lightbox');
    } else if (prevLightboxOpenRef.current && !isOpen) {
      // Closing image lightbox: latch brief cooldown so residual zoom/pan inertia never leaks to card.
      resetSwipeForCardChange(swipeMachineRef.current, performance.now(), {
        preserveCooldown: true,
      });
      resetDragDomImmediate();
    }
    prevLightboxOpenRef.current = isOpen;
  }, [lightboxTarget, resetDragDomImmediate]);

  useEffect(() => {
    const isBlocked = (eventTarget?: EventTarget | null): boolean => {
      const g = gestureGuardRef.current;
      if (
        !g.reviewSwipeGestures ||
        g.isSessionComplete ||
        !g.currentCardId ||
        g.inlineEditing ||
        g.lightboxOpen ||
        g.popoverOpen ||
        g.swipingDir !== null
      ) {
        return true;
      }
      // Suspend trackpad swipe/flip whenever the viewport is pinch-zoomed so two-finger panning works naturally.
      if (
        typeof window !== 'undefined' &&
        window.visualViewport &&
        window.visualViewport.scale > 1.01
      ) {
        return true;
      }
      if (performance.now() - lastPinchTsRef.current < 280) {
        return true;
      }
      const appState = getAppState();
      if (
        !appState.inReviewMode ||
        appState.zenMode ||
        Boolean(appState.editingCardData) ||
        appState.cmdKOpen ||
        appState.quickAddOpen ||
        appState.settingsOpen ||
        appState.vacationModalOpen ||
        appState.icuModalOpen ||
        appState.rescueModalOpen ||
        appState.receiptModalOpen ||
        appState.customStudyModalOpen ||
        appState.slashMenuOpen
      ) {
        return true;
      }
      if (eventTarget && isTypingTarget(eventTarget)) return true;
      if (
        eventTarget &&
        getClosestFromTarget(
          eventTarget,
          '[role="dialog"], [role="alertdialog"], [popover], .studio-popover'
        )
      ) {
        return true;
      }
      return false;
    };

    const scheduleSilenceRelease = () => {
      if (wheelSilenceTimerRef.current) {
        clearTimeout(wheelSilenceTimerRef.current);
        wheelSilenceTimerRef.current = null;
      }
      if (nativeWatchdogTimerRef.current) {
        clearTimeout(nativeWatchdogTimerRef.current);
        nativeWatchdogTimerRef.current = null;
      }
      const machine = swipeMachineRef.current;
      if (machine.nativePhaseInFlight) {
        // Watchdog recovery if Qt6 ScrollEnd is dropped. Unflipped horizontal wobble
        // cannot commit, so snap it back crisply in 180ms; flipped/pull-flip allow 1400ms hold.
        const watchdogMs =
          !gestureGuardRef.current.isCardFlipped && machine.axis === 'horizontal'
            ? UNFLIPPED_WOBBLE_WATCHDOG_MS
            : WHEEL_NATIVE_WATCHDOG_MS;
        nativeWatchdogTimerRef.current = setTimeout(() => {
          nativeWatchdogTimerRef.current = null;
          const m = swipeMachineRef.current;
          if (!m.nativePhaseInFlight) return;
          m.nativePhaseInFlight = false;
          const g = gestureGuardRef.current;
          const decision = stepSwipeRelease(
            m,
            g.isCardFlipped,
            performance.now(),
            false,
            {
              left: g.reviewSwipeLeftAction,
              right: g.reviewSwipeRightAction,
            }
          );
          applySwipeReleaseRef.current(decision);
        }, watchdogMs);
        return;
      }
      wheelSilenceTimerRef.current = setTimeout(() => {
        wheelSilenceTimerRef.current = null;
        const g = gestureGuardRef.current;
        const decision = stepSwipeRelease(
          swipeMachineRef.current,
          g.isCardFlipped,
          performance.now(),
          !swipeMachineRef.current.nativeWheelActive,
          {
            left: g.reviewSwipeLeftAction,
            right: g.reviewSwipeRightAction,
          }
        );
        applySwipeReleaseRef.current(decision);
      }, WHEEL_SILENCE_RELEASE_MS);
    };

    const flushDragFrame = () => {
      dragRafRef.current = null;
      const pose = pendingPoseRef.current;
      pendingPoseRef.current = null;
      if (!pose) return;
      applyPoseToDomRef.current(pose, gestureGuardRef.current.isCardFlipped);
    };

    const processWheelDelta = (
      params: {
        deltaX: number;
        deltaY: number;
        deltaMode: number;
        hasHorizontalScrollableAncestor: boolean;
        hasVerticalScrollableAncestor?: boolean;
      },
      preventDefault?: () => void
    ) => {
      const g = gestureGuardRef.current;
      const machine = swipeMachineRef.current;
      const stageEl = stageScrollRef.current;
      // Only read scrollTop before axis locks to avoid synchronous layout thrashing during drag.
      const stageAtTop = stageEl ? stageEl.scrollTop <= 1 : true;
      const atScrollTop =
        machine.axis === 'idle'
          ? stageAtTop && !params.hasVerticalScrollableAncestor
          : true;
      const res = stepSwipeWheel(machine, {
        deltaX: params.deltaX,
        deltaY: params.deltaY,
        deltaMode: params.deltaMode,
        timestampMs: performance.now(),
        isCardFlipped: g.isCardFlipped,
        atScrollTop,
        hasHorizontalScrollableAncestor: params.hasHorizontalScrollableAncestor,
      });
      if (!res.handled) return;
      preventDefault?.();
      cancelPendingSpringCleanup();
      pendingPoseRef.current = res.pose;
      if (dragRafRef.current === null) {
        dragRafRef.current = requestAnimationFrame(flushDragFrame);
      }
      if (res.hapticPattern) {
        triggerNativeHaptic(res.hapticPattern);
      }
      scheduleSilenceRelease();
    };

    const notePinchActivity = () => {
      lastPinchTsRef.current = performance.now();
      const machine = swipeMachineRef.current;
      if (cancelActiveSwipeDrag(machine)) {
        applySwipeReleaseRef.current({
          kind: 'spring',
          pose: {
            visualX: 0,
            visualY: 0,
            rotationDeg: 0,
            progress: 0,
            direction: null,
            overThreshold: false,
            pullFlipReady: false,
            axis: 'idle',
            isDragging: false,
          },
        });
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        notePinchActivity();
        return;
      }
      const machine = swipeMachineRef.current;
      if (gestureGuardRef.current.swipingDir !== null && e.deltaMode === 0) {
        noteBlockedWheelInertia(machine, performance.now());
        return;
      }
      const alreadyLocked = machine.axis !== 'idle';
      const targetEl =
        e.target instanceof Element
          ? e.target
          : e.target instanceof Node
          ? e.target.parentElement
          : null;
      if (isBlocked(alreadyLocked ? undefined : targetEl)) return;
      const stageEl = stageScrollRef.current;
      if (!stageEl) return;
      if (!alreadyLocked && (!targetEl || !stageEl.contains(targetEl))) {
        return;
      }
      // Measure horizontal scrollable ancestors only before gesture locks onto an axis.
      const hasHScroll = alreadyLocked
        ? false
        : hasScrollableHorizontalAncestor(targetEl, stageEl, e.deltaX);
      processWheelDelta(
        {
          deltaX: e.deltaX,
          deltaY: e.deltaY,
          deltaMode: e.deltaMode,
          hasHorizontalScrollableAncestor: hasHScroll,
        },
        () => e.preventDefault()
      );
    };

    const onSandboxPinch = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail as { cardId?: string } | undefined;
      if (!detail || detail.cardId !== gestureGuardRef.current.currentCardId) return;
      notePinchActivity();
    };

    const onSandboxWheel = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail as
        | {
            cardId?: string;
            deltaX?: number;
            deltaY?: number;
            deltaMode?: number;
            hasInnerHScroll?: boolean;
            hasInnerVScroll?: boolean;
          }
        | undefined;
      if (!detail || detail.cardId !== gestureGuardRef.current.currentCardId) return;
      if (gestureGuardRef.current.swipingDir !== null && Number(detail.deltaMode || 0) === 0) {
        noteBlockedWheelInertia(swipeMachineRef.current, performance.now());
        return;
      }
      if (isBlocked()) return;
      processWheelDelta({
        deltaX: Number(detail.deltaX || 0),
        deltaY: Number(detail.deltaY || 0),
        deltaMode: Number(detail.deltaMode || 0),
        hasHorizontalScrollableAncestor: Boolean(detail.hasInnerHScroll),
        hasVerticalScrollableAncestor: Boolean(detail.hasInnerVScroll),
      });
    };

    const onNativeWheelPhase = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail as
        | { phase?: NativeWheelPhase; inverted?: boolean }
        | undefined;
      if (!detail || !detail.phase) return;
      if (
        detail.phase === 'momentum' ||
        detail.phase === 'end' ||
        detail.phase === 'mouse' ||
        detail.phase === 'touchpad'
      ) {
        if (nativeWatchdogTimerRef.current) {
          clearTimeout(nativeWatchdogTimerRef.current);
          nativeWatchdogTimerRef.current = null;
        }
      }
      const g = gestureGuardRef.current;
      // While the outgoing card is mid-fly-off, ignore begin/momentum/end so stray trailing
      // touches or finger-lift End phases never clear momentum lock before the next card mounts.
      if (g.swipingDir !== null && detail.phase !== 'mouse') {
        return;
      }
      if (
        isBlocked() &&
        detail.phase !== 'begin' &&
        detail.phase !== 'end' &&
        detail.phase !== 'mouse' &&
        detail.phase !== 'touchpad'
      ) {
        return;
      }
      const decision = stepNativeWheelPhase(
        swipeMachineRef.current,
        detail.phase,
        Boolean(detail.inverted),
        g.isCardFlipped,
        performance.now(),
        {
          left: g.reviewSwipeLeftAction,
          right: g.reviewSwipeRightAction,
        }
      );
      applySwipeReleaseRef.current(decision);
    };

    const abortInFlightGesture = () => {
      if (wheelSilenceTimerRef.current) {
        clearTimeout(wheelSilenceTimerRef.current);
        wheelSilenceTimerRef.current = null;
      }
      if (nativeWatchdogTimerRef.current) {
        clearTimeout(nativeWatchdogTimerRef.current);
        nativeWatchdogTimerRef.current = null;
      }
      if (gestureGuardRef.current.swipingDir) return;
      const machine = swipeMachineRef.current;
      machine.nativePhaseInFlight = false;
      machine.momentumLocked = false;
      if (cancelActiveSwipeDrag(machine)) {
        startSpringBackRef.current();
      }
    };

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        abortInFlightGesture();
      }
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('blur', abortInFlightGesture);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('anki:sandbox-wheel', onSandboxWheel as EventListener);
    window.addEventListener('anki:sandbox-pinch', onSandboxPinch as EventListener);
    window.addEventListener('anki:wheel-phase', onNativeWheelPhase as EventListener);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('blur', abortInFlightGesture);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('anki:sandbox-wheel', onSandboxWheel as EventListener);
      window.removeEventListener('anki:sandbox-pinch', onSandboxPinch as EventListener);
      window.removeEventListener('anki:wheel-phase', onNativeWheelPhase as EventListener);
      if (wheelSilenceTimerRef.current) {
        clearTimeout(wheelSilenceTimerRef.current);
        wheelSilenceTimerRef.current = null;
      }
      if (nativeWatchdogTimerRef.current) {
        clearTimeout(nativeWatchdogTimerRef.current);
        nativeWatchdogTimerRef.current = null;
      }
      cancelPendingSpringCleanup();
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
    };
  }, []);

  const commitInlineChanges = (nextFields?: Record<string, string>) => {
    if (!currentCard) return;
    const finalFields = nextFields || fieldsDraft;
    const keys = currentCard.fieldOrder || Object.keys(finalFields);
    const frontAliases = [
      '正面',
      'Front',
      'Text',
      'Word',
      'Expression',
      '单词',
      'VocabKanji',
      'Mặt trước',
      '中文',
    ];
    const meaningAliases = [
      '释义',
      '解释',
      '背面',
      'Back',
      'Meaning',
      'VocabDefSC',
      'Tiếng Việt',
      'English',
      'Explain1',
      'Back Extra',
    ];
    const frontKey =
      keys.find((k) => frontAliases.includes(k) && (finalFields[k] || '').trim()) ||
      keys.find((k) => frontAliases.includes(k)) ||
      keys[0] ||
      t('cardFrontLabel');
    const meaningKey =
      keys.find(
        (k) => k !== frontKey && meaningAliases.includes(k) && (finalFields[k] || '').trim()
      ) ||
      keys.find((k) => k !== frontKey && meaningAliases.includes(k)) ||
      keys.find((k) => k !== frontKey) ||
      frontKey;
    const exampleKey = keys.find(
      (k) => k === '例句' || k === 'Example' || k === 'Example1' || k === 'SentKanji1'
    );
    const etymKey = keys.find((k) => k === '词源' || k === '字源' || k === 'Etymology');
    const readingKey = keys.find(
      (k) =>
        k === '读音' ||
        k === '音标' ||
        k === 'Reading' ||
        k === 'Pinyin' ||
        k === 'Phiên âm' ||
        k === 'VocabFurigana'
    );

    appActions.saveInlineCardUpdate({
      fields: finalFields,
      front: finalFields[frontKey] ?? currentCard.front,
      meaning: finalFields[meaningKey] ?? currentCard.meaning,
      example: exampleKey ? finalFields[exampleKey] : currentCard.example,
      etymology: etymKey ? finalFields[etymKey] : currentCard.etymology,
      reading: readingKey ? finalFields[readingKey] : currentCard.reading,
      frontHtml: finalFields[frontKey] ?? currentCard.frontHtml,
      frontAnswerHtml: finalFields[frontKey] ?? currentCard.frontAnswerHtml,
      backHtml: finalFields[meaningKey] ?? currentCard.backHtml,
    });
  };

  const manualAudioFiles = resolveManualPlayAudioFiles(currentCard, isCardFlipped);
  const visibleAudioFiles = resolveVisibleAudioFiles(currentCard, isCardFlipped);

  const supportsNativeFocusGroup =
    typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;

  const syncToolbarTabStops = useCallback(() => {
    if (supportsNativeFocusGroup) return;
    const container = toolbarRef.current;
    if (!container) return;
    const items = Array.from(
      container.querySelectorAll<HTMLElement>('[data-toolbar-item]:not(:disabled)')
    );
    if (items.length === 0) return;
    const clampedIdx = Math.min(toolbarActiveIdx, items.length - 1);
    items.forEach((el, idx) => {
      el.tabIndex = idx === clampedIdx ? 0 : -1;
    });
  }, [supportsNativeFocusGroup, toolbarActiveIdx]);

  useEffect(() => {
    syncToolbarTabStops();
  }, [syncToolbarTabStops, inlineEditing, isSessionComplete, manualAudioFiles.length, currentCard?.id, isSideDock]);

  const handleToolbarKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (supportsNativeFocusGroup) return;
    const container = toolbarRef.current;
    if (!container) return;
    const items = Array.from(
      container.querySelectorAll<HTMLElement>('[data-toolbar-item]:not(:disabled)')
    );
    if (items.length === 0) return;
    const activeEl = document.activeElement as HTMLElement | null;
    const currentIndex = Math.max(0, items.indexOf(activeEl as HTMLElement));
    const isRtlDir =
      typeof document !== 'undefined' && document.documentElement.dir === 'rtl';

    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIndex = isRtlDir
        ? (currentIndex - 1 + items.length) % items.length
        : (currentIndex + 1) % items.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex = isRtlDir
        ? (currentIndex + 1) % items.length
        : (currentIndex - 1 + items.length) % items.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = items.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      setToolbarActiveIdx(nextIndex);
      items.forEach((el, idx) => {
        el.tabIndex = idx === nextIndex ? 0 : -1;
      });
      items[nextIndex]?.focus();
    }
  };

  const handleToolbarFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    if (supportsNativeFocusGroup) return;
    const container = toolbarRef.current;
    const target = e.target as HTMLElement | null;
    if (!container || !target || !target.hasAttribute('data-toolbar-item')) return;
    const items = Array.from(
      container.querySelectorAll<HTMLElement>('[data-toolbar-item]:not(:disabled)')
    );
    const idx = items.indexOf(target);
    if (idx >= 0 && idx !== toolbarActiveIdx) {
      setToolbarActiveIdx(idx);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        setAppState({ optionKeyHeld: true });
      }

      const {
        settingsOpen,
        cmdKOpen,
        quickAddOpen,
        editingCardData,
        customStudyModalOpen,
        vacationModalOpen,
        icuModalOpen,
        supportPromptModalOpen,
        whatsNewModalOpen,
        onboardingModalOpen,
        studyGoalsModalOpen,
      } = getAppState();
      if (
        settingsOpen ||
        cmdKOpen ||
        quickAddOpen ||
        editingCardData ||
        customStudyModalOpen ||
        vacationModalOpen ||
        icuModalOpen ||
        supportPromptModalOpen ||
        whatsNewModalOpen ||
        onboardingModalOpen ||
        studyGoalsModalOpen
      ) {
        return;
      }

      if (reviewLoading || reviewLoadError || isSessionComplete || !currentCard) {
        if (e.key === 'Escape') {
          e.preventDefault();
          appActions.exitReview();
        } else if (
          !reviewLoading &&
          !reviewLoadError &&
          (e.metaKey || e.ctrlKey) &&
          e.key.toLowerCase() === 'z'
        ) {
          e.preventDefault();
          appActions.undoLastReview();
        }
        return;
      }

      if (inlineEditing) {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          commitInlineChanges();
          appActions.exitInlineEdit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (slashMenuOpen) {
            setAppState({ slashMenuOpen: false });
          } else {
            setFieldsDraft({ ...originalFieldsDraft });
            appActions.exitInlineEdit();
          }
        } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
          e.preventDefault();
          setFieldsDraft((prev) => ({
            ...prev,
            [activeFieldKey]: `${prev[activeFieldKey] || ''} {{c1::...}}`,
          }));
          showToast(t('clozeBadge'));
        }
        return;
      }

      // CardEditorModal uses a contentEditable DIV, which is not in the tag
      // whitelist: typing a space or digit used to flip/grade the card instead.
      // event.target can be document on some Windows/WebView setups (no closest),
      // so the check lives in a defensive, unit-tested helper.
      if (isTypingTarget(e.target)) {
        return;
      }

      // 7-Color Flag Shortcuts: Cmd+1..7 (or Ctrl+1..7) toggles flag 1..7, Cmd+0 clears flag
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && /^[0-7]$/.test(e.key)) {
        e.preventDefault();
        const flagVal = parseInt(e.key, 10) as CardFlagColor;
        appActions.setCurrentReviewCardFlag(flagVal, true);
        return;
      }

      // Scoped Card Content Scale Shortcuts: Cmd/Ctrl + =/+ (zoom in), -/_ (zoom out), Shift+0 (reset 100%)
      if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        const curIdx = REVIEW_CONTENT_SCALES.indexOf(reviewContentScale);
        const defaultIdx = REVIEW_CONTENT_SCALES.indexOf(100);
        const nextScale =
          REVIEW_CONTENT_SCALES[Math.min(REVIEW_CONTENT_SCALES.length - 1, Math.max(0, (curIdx >= 0 ? curIdx : defaultIdx) + 1))];
        if (nextScale !== reviewContentScale) {
          appActions.updatePreferences({ reviewContentScale: nextScale });
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        const curIdx = REVIEW_CONTENT_SCALES.indexOf(reviewContentScale);
        const defaultIdx = REVIEW_CONTENT_SCALES.indexOf(100);
        const nextScale =
          REVIEW_CONTENT_SCALES[Math.min(REVIEW_CONTENT_SCALES.length - 1, Math.max(0, (curIdx >= 0 ? curIdx : defaultIdx) - 1))];
        if (nextScale !== reviewContentScale) {
          appActions.updatePreferences({ reviewContentScale: nextScale });
        }
        return;
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        (e.key === '0' || e.key === ')' || e.code === 'Digit0')
      ) {
        e.preventDefault();
        if (
          reviewContentScale !== 100 ||
          reviewStageWidth !== 'auto' ||
          reviewFontFamily !== 'default' ||
          reviewLineHeight !== 'normal' ||
          reviewTextAlign !== 'auto'
        ) {
          appActions.updatePreferences({
            reviewContentScale: 100,
            reviewStageWidth: 'auto',
            reviewFontFamily: 'default',
            reviewLineHeight: 'normal',
            reviewTextAlign: 'auto',
          });
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd') {
        if (lightboxTarget) return;
        e.preventDefault();
        closePopoverEl(audioPopoverRef.current);
        closePopoverEl(displayPopoverRef.current);
        closePopoverEl(flagPopoverRef.current);
        setAudioPopoverOpen(false);
        setDisplayPopoverOpen(false);
        setFlagPopoverOpen(false);
        toggleScratchpad();
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        const audioNativeOpen = Boolean(audioPopoverRef.current?.matches?.(':popover-open'));
        const displayNativeOpen = Boolean(displayPopoverRef.current?.matches?.(':popover-open'));
        const flagNativeOpen = Boolean(flagPopoverRef.current?.matches?.(':popover-open'));
        if (lightboxTarget) {
          setLightboxTarget(null);
        } else if (scratchpadOpen) {
          setScratchpadOpen(false);
        } else if (audioPopoverOpen || audioNativeOpen) {
          closePopoverEl(audioPopoverRef.current);
          setAudioPopoverOpen(false);
        } else if (displayPopoverOpen || displayNativeOpen) {
          closePopoverEl(displayPopoverRef.current);
          setDisplayPopoverOpen(false);
        } else if (flagPopoverOpen || flagNativeOpen) {
          closePopoverEl(flagPopoverRef.current);
          setFlagPopoverOpen(false);
        } else if (confirmingForget || confirmingDelete) {
          setConfirmingForget(false);
          setConfirmingDelete(false);
        } else {
          appActions.exitReview();
        }
        return;
      }

      if (
        audioPopoverOpen ||
        displayPopoverOpen ||
        flagPopoverOpen ||
        getClosestFromTarget(e.target, '.reviewer-popover')
      ) {
        return;
      }

      if (
        isMcqCard &&
        !isCardFlipped &&
        !mcqSubmitted &&
        !scratchpadOpen &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (/^[1-6]$/.test(e.key)) {
          const optIdx = parseInt(e.key, 10) - 1;
          const targetOpt = mcqDisplayedOptions[optIdx];
          if (targetOpt) {
            e.preventDefault();
            handleMcqSelectOption(targetOpt.index);
            return;
          }
        } else if (/^[a-d]$/i.test(e.key)) {
          const optIdx = e.key.toLowerCase().charCodeAt(0) - 97;
          const targetOpt = mcqDisplayedOptions[optIdx];
          if (targetOpt) {
            e.preventDefault();
            handleMcqSelectOption(targetOpt.index);
            return;
          }
        }
      }

      if (e.key === ' ') {
        e.preventDefault();
        // 原生 Anki：空格在正面显示答案，在背面等于「良好」。
        if (isCardFlipped) {
          if (isMcqCard && Date.now() < mcqRevealGuardUntilRef.current) return;
          triggerRateWithSwipe(3);
        } else if (isMcqCard) {
          if (currentCard.mcq?.mode === 'multiple' && mcqSelectedIndices.length > 0) {
            handleMcqConfirmMultiple();
          } else {
            finalizeMcqSubmission([]);
          }
        } else {
          appActions.flipCard();
        }
        return;
      }

      if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        appActions.playAudio(manualAudioFiles);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        if (scratchpadOpen) {
          e.preventDefault();
          handleScratchpadRedo();
          return;
        }
      }

      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (scratchpadOpen) {
          handleScratchpadUndo();
        } else {
          appActions.undoLastReview();
        }
        return;
      }

      if (e.key === 'Backspace' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (scratchpadOpen) return;
        appActions.undoLastReview();
        return;
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'i' &&
        !e.altKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        setScratchpadOpen(false);
        setAppState((prev) => ({ inspectorOpen: !prev.inspectorOpen }));
        return;
      }

      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !scratchpadOpen &&
        !lightboxTarget
      ) {
        const lower = e.key.toLowerCase();
        if (!e.shiftKey && lower === 'i') {
          e.preventDefault();
          setScratchpadOpen(false);
          setAppState((prev) => ({ inspectorOpen: !prev.inspectorOpen }));
          return;
        }
        if (!e.shiftKey && lower === 'o') {
          e.preventDefault();
          if (currentCard) {
            void appActions.openNativeDialog('deck_options', { deckId: currentCard.deckId });
          }
          return;
        }
        if (!e.shiftKey && e.key === '-') {
          e.preventDefault();
          if (currentCard) {
            void appActions.buryCurrentReviewCard('card');
          }
          return;
        }
        if (!e.shiftKey && e.key === '=') {
          e.preventDefault();
          if (currentCard) {
            void appActions.buryCurrentReviewCard('note');
          }
          return;
        }
        if (e.key === '@') {
          e.preventDefault();
          if (currentCard) {
            void appActions.toggleSuspendCurrentReviewCard('card');
          }
          return;
        }
        if (e.key === '!') {
          e.preventDefault();
          if (currentCard) {
            void appActions.toggleSuspendCurrentReviewCard('note');
          }
          return;
        }
      }

      if (e.key.toLowerCase() === 'e' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        if (currentCard) {
          appActions.openCardEditor(currentCard);
        }
        return;
      }

      if (
        e.key.toLowerCase() === 's' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !zenMode &&
        !lightboxTarget
      ) {
        e.preventDefault();
        if (currentCard) {
          appActions.snoozeCurrentReviewCard();
        }
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        if (!isCardFlipped) {
          appActions.flipCard();
        } else {
          appActions.revealNextHint();
        }
        return;
      }

      if (!isCardFlipped) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (isMcqCard) {
            if (currentCard.mcq?.mode === 'multiple' && mcqSelectedIndices.length > 0) {
              handleMcqConfirmMultiple();
            } else {
              finalizeMcqSubmission([]);
            }
          } else {
            appActions.flipCard();
          }
        }
        return;
      }

      if (
        isMcqCard &&
        Date.now() < mcqRevealGuardUntilRef.current &&
        (e.key === 'Enter' || e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4')
      ) {
        e.preventDefault();
        return;
      }

      if (answerButtonMode === 'four' || optionKeyHeld || e.altKey) {
        if (e.key === '1') {
          e.preventDefault();
          triggerRateWithSwipe(1);
        } else if (e.key === '2') {
          e.preventDefault();
          triggerRateWithSwipe(2);
        } else if (e.key === '3' || e.key === 'Enter') {
          e.preventDefault();
          triggerRateWithSwipe(3);
        } else if (e.key === '4') {
          e.preventDefault();
          triggerRateWithSwipe(4);
        }
      } else {
        if (e.key === '1') {
          e.preventDefault();
          triggerRateWithSwipe(1);
        } else if (e.key === '2' || e.key === '3' || e.key === 'Enter') {
          e.preventDefault();
          triggerRateWithSwipe(3);
        } else if (e.key === '4') {
          e.preventDefault();
          triggerRateWithSwipe(4);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        setAppState({ optionKeyHeld: false });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    inlineEditing,
    slashMenuOpen,
    fieldsDraft,
    activeFieldKey,
    optionKeyHeld,
    answerButtonMode,
    isCardFlipped,
    isSessionComplete,
    reviewLoading,
    reviewLoadError,
    currentCard,
    resolvedLang,
    lightboxTarget,
    audioPopoverOpen,
    displayPopoverOpen,
    flagPopoverOpen,
    confirmingForget,
    confirmingDelete,
    closePopoverEl,
    manualAudioFiles,
    reviewContentScale,
    reviewStageWidth,
    reviewFontFamily,
    reviewLineHeight,
    reviewTextAlign,
    triggerRateWithSwipe,
    zenMode,
    scratchpadOpen,
    toggleScratchpad,
    handleScratchpadUndo,
    handleScratchpadRedo,
    isMcqCard,
    mcqSubmitted,
    mcqDisplayedOptions,
    mcqSelectedIndices,
    handleMcqSelectOption,
    handleMcqConfirmMultiple,
    finalizeMcqSubmission,
  ]);

  useEffect(() => {
    if (!inspectorOpen) {
      setConfirmingDelete(false);
      setConfirmingForget(false);
    }
  }, [inspectorOpen]);

  // 会话按原生调度器剩余数或批次队列计算进度，避免续批或原生直驱时进度跳回 1/N。
  const batchStartStudied = Math.max(0, sessionStudiedCount - currentCardIndex);
  const totalSessionCards =
    sessionNativeRemainingCount !== null
      ? Math.max(1, sessionStudiedCount + sessionNativeRemainingCount)
      : Math.max(1, batchStartStudied + reviewQueue.length);
  const currentNumber = Math.min(totalSessionCards, sessionStudiedCount + 1);
  const completedBarValue = isSessionComplete
    ? totalSessionCards
    : Math.min(totalSessionCards, sessionStudiedCount);
  const progressPct = isSessionComplete
    ? 100
    : Math.round((completedBarValue / totalSessionCards) * 100);

  // 复习进度条微里程碑：严格基于真实完成数、单调会话去重，且禅模式/预览/关闭开关时静默
  const celebratedMilestonesRef = useRef<Set<ReviewMilestonePercent>>(new Set());
  const milestoneSessionEpochRef = useRef<number>(reviewSessionEpoch);
  const milestoneWhisperTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const milestonePopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const milestoneSoundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cocoMilestoneSeqRef = useRef<number>(0);

  const [justReachedMilestone, setJustReachedMilestone] = useState<ReviewMilestonePercent | null>(null);
  const [whisperMilestone, setWhisperMilestone] = useState<ReviewMilestonePercent | null>(null);
  const [cocoMilestoneSignal, setCocoMilestoneSignal] = useState<{
    seq: number;
    percent: ReviewMilestonePercent;
  } | null>(null);

  const clearMilestoneTimers = useCallback(() => {
    if (milestoneWhisperTimerRef.current) {
      clearTimeout(milestoneWhisperTimerRef.current);
      milestoneWhisperTimerRef.current = null;
    }
    if (milestonePopTimerRef.current) {
      clearTimeout(milestonePopTimerRef.current);
      milestonePopTimerRef.current = null;
    }
    if (milestoneSoundTimerRef.current) {
      clearTimeout(milestoneSoundTimerRef.current);
      milestoneSoundTimerRef.current = null;
    }
  }, []);

  if (milestoneSessionEpochRef.current !== reviewSessionEpoch) {
    milestoneSessionEpochRef.current = reviewSessionEpoch;
    celebratedMilestonesRef.current = new Set();
  }

  useEffect(() => {
    clearMilestoneTimers();
    celebratedMilestonesRef.current = new Set();
    setJustReachedMilestone(null);
    setWhisperMilestone(null);
    setCocoMilestoneSignal(null);
  }, [reviewSessionEpoch, clearMilestoneTimers]);

  useEffect(() => clearMilestoneTimers, [clearMilestoneTimers]);

  const milestonesEnabled = Boolean(
    showReviewMilestones && !zenMode && !isPreviewSession && !inlineEditing
  );

  const milestoneSnapshot = useMemo(
    () =>
      evaluateReviewMilestoneProgress({
        completedCount: sessionStudiedCount,
        totalSessionCards,
        isSessionComplete,
        celebrated: celebratedMilestonesRef.current,
      }),
    [sessionStudiedCount, totalSessionCards, isSessionComplete, reviewSessionEpoch]
  );

  useEffect(() => {
    if (!milestonesEnabled || isSessionComplete || scratchpadOpen) {
      if (whisperMilestone !== null) {
        setWhisperMilestone(null);
      }
      if (justReachedMilestone !== null) {
        setJustReachedMilestone(null);
      }
      return;
    }

    const newly = milestoneSnapshot.newlyTriggered;
    if (newly === null) return;

    celebratedMilestonesRef.current.add(newly);
    clearMilestoneTimers();
    setJustReachedMilestone(newly);
    setWhisperMilestone(newly);

    cocoMilestoneSeqRef.current += 1;
    setCocoMilestoneSignal({
      seq: cocoMilestoneSeqRef.current,
      percent: newly,
    });

    milestonePopTimerRef.current = setTimeout(() => {
      milestonePopTimerRef.current = null;
      setJustReachedMilestone(null);
    }, 750);

    milestoneWhisperTimerRef.current = setTimeout(() => {
      milestoneWhisperTimerRef.current = null;
      setWhisperMilestone(null);
    }, REVIEW_MILESTONE_WHISPER_MS);

    if (reviewFeedbackSound && !zenMode) {
      milestoneSoundTimerRef.current = setTimeout(() => {
        milestoneSoundTimerRef.current = null;
        if (mountedRef.current && getAppState().reviewFeedbackSound && !getAppState().zenMode) {
          playReviewMilestoneChime(newly);
        }
      }, REVIEW_MILESTONE_SOUND_DELAY_MS);
    }
  }, [
    milestonesEnabled,
    isSessionComplete,
    scratchpadOpen,
    milestoneSnapshot.newlyTriggered,
    reviewFeedbackSound,
    zenMode,
    clearMilestoneTimers,
  ]);

  const uniqueStudiedCardsCount =
    sessionUniqueCardIds.length > 0 ? sessionUniqueCardIds.length : sessionStudiedCount;
  const hasRepeatAnswers = sessionStudiedCount > uniqueStudiedCardsCount;
  const studiedBadgeTooltip = hasRepeatAnswers
    ? `${t('sessionUniqueCardsLabel')}: ${uniqueStudiedCardsCount} · ${t('sessionTotalAnswersSub', { n: sessionStudiedCount })}`
    : `${t('sessionStudiedLabel')}: ${uniqueStudiedCardsCount}`;

  const scopeDeck =
    reviewScopeDeckId && reviewScopeDeckId !== 'all'
      ? decks.find((d) => d.id === reviewScopeDeckId)
      : null;
  const scopeDiffersFromCard = Boolean(
    currentCard &&
      (reviewScopeDeckId === 'all' ||
        (scopeDeck && scopeDeck.id !== currentCard.deckId))
  );
  const sessionScopeLabel =
    reviewScopeDeckId === 'all'
      ? t('allDecksOption')
      : scopeDeck?.name || '';
  const progressLineText =
    scopeDiffersFromCard && sessionScopeLabel
      ? t('reviewScopeProgressLabel', {
          scope: sessionScopeLabel,
          current: currentNumber,
          total: totalSessionCards,
        })
      : `${currentNumber} / ${totalSessionCards}`;

  const accuracyPct =
    sessionStudiedCount > 0 ? Math.round((sessionCorrectCount / sessionStudiedCount) * 100) : 0;
  const avgSecDisplay =
    sessionStudiedCount > 0 ? (sessionTotalTimeMs / sessionStudiedCount / 1000).toFixed(1) : '0.0';

  // Item #6: Strict Light / Dark Surface Tokens
  const screenBg = isDark
    ? 'bg-[#131418] text-[#F2F3F7]'
    : 'bg-[var(--bg-canvas)] text-[#1D1D1F]';

  const headerBtnSurface = isDark
    ? 'bg-[#17181E] border-white/[0.08] text-[var(--text-secondary)] hover:text-white'
    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[#1D1D1F] shadow-2xs';

  const cardContainerSurface = isDark
    ? 'bg-[#16171D] border-white/[0.08] shadow-[0_24px_60px_rgba(0,0,0,0.65)] text-white'
    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] shadow-[0_20px_50px_rgba(0,0,0,0.07)] text-[#1D1D1F]';

  const stackSlots = useMemo(
    () => getCardPaperStackSlots(accentColor, isDark, cardPaperStyle, deckCardIndex),
    [accentColor, isDark, cardPaperStyle, deckCardIndex]
  );

  const inspectorSurface = isDark
    ? 'bg-[#121318] border-white/[0.07] text-[var(--text-primary)]'
    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] shadow-[-12px_0_36px_rgba(0,0,0,0.06)]';

  const inspectorActionIdle = isDark
    ? 'bg-white/[0.03] border-white/[0.09] text-[var(--text-primary)] hover:bg-white/[0.08] hover:border-white/[0.16] cursor-pointer'
    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] shadow-[0_1px_1.5px_rgba(20,24,32,0.03)] hover:bg-[var(--bg-subtle)] hover:border-[var(--brand-border)]/70 cursor-pointer';

  const inspectorActionDisabled = isDark
    ? 'bg-transparent border-white/[0.05] text-[var(--text-muted)] opacity-45 cursor-not-allowed'
    : 'bg-transparent border-[var(--border-subtle)]/55 text-[var(--text-muted)] opacity-45 cursor-not-allowed';

  const inspectorDangerIdle = isDark
    ? 'bg-white/[0.03] border-white/[0.09] text-[var(--status-danger-text)] hover:bg-[var(--status-danger-soft)] hover:border-[var(--status-danger)]/40 cursor-pointer'
    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--status-danger-text)] shadow-[0_1px_1.5px_rgba(20,24,32,0.03)] hover:bg-[var(--status-danger-soft)] hover:border-[var(--status-danger)]/35 cursor-pointer';

  // 组件卸载（返回首页 / 切页签 / 完成复习）时兜底停掉原生音频：
  // 音频由 Anki 的 AVPlayer 播放，不随 React 组件销毁而停止。
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      swipeAttemptSeqRef.current += 1;
      answerInFlightRef.current = false;
      if (swipeTimerRef.current) clearTimeout(swipeTimerRef.current);
      appActions.stopAudio();
    };
  }, []);

  const sessionCrossedDay = Boolean(
    !isPreviewSession &&
      (pendingDayRollover ||
        (dayBoundary?.available &&
          reviewSessionDayKey !== null &&
          dayBoundary.schedToday !== reviewSessionDayKey))
  );
  const effectiveTargetDeck =
    reviewScopeDeckId && reviewScopeDeckId !== 'all'
      ? decks.find((d) => d.id === reviewScopeDeckId)
      : null;
  const newDayPendingCount = effectiveTargetDeck
    ? effectiveTargetDeck.dueNew + effectiveTargetDeck.dueReview
    : dashboard?.todayStats?.totalPending ?? 0;
  const isNewDayReady = sessionCrossedDay && newDayPendingCount > 0;
  const streakDaysForPrompt = dashboard.streak?.current ?? 0;

  // Option B: After lingering on Session Complete for 800ms, smoothly open the celebratory
  // support modal when the scientific cadence & peak-end quality gates pass.
  useEffect(() => {
    if (!isSessionComplete) {
      supportModalTriggeredRef.current = false;
      return;
    }
    if (
      supportModalTriggeredRef.current ||
      whatsNewModalOpen ||
      whatsNewShownThisSession ||
      onboardingModalOpen ||
      onboardingShownThisSession
    ) {
      return;
    }
    const eligible = shouldTriggerSupportPromptModal({
      state: supportPrompt,
      streakDays: streakDaysForPrompt,
      sessionStudiedCount,
      sessionAccuracyPct: accuracyPct,
      isPreviewSession,
      isNewDayReady,
      zenMode,
      studioVersion: envInfo.studioVersion || '',
    });
    if (!eligible) {
      return;
    }
    const timer = window.setTimeout(() => {
      const {
        settingsOpen,
        cmdKOpen,
        quickAddOpen,
        studyGoalsModalOpen,
        whatsNewModalOpen: liveWhatsNewOpen,
        whatsNewShownThisSession: liveWhatsNewShown,
        onboardingModalOpen: liveOnboardingOpen,
        onboardingShownThisSession: liveOnboardingShown,
        zenMode: liveZen,
      } = getAppState();
      if (
        settingsOpen ||
        cmdKOpen ||
        quickAddOpen ||
        studyGoalsModalOpen ||
        liveWhatsNewOpen ||
        liveWhatsNewShown ||
        liveOnboardingOpen ||
        liveOnboardingShown ||
        liveZen
      ) {
        return;
      }
      supportModalTriggeredRef.current = true;
      appActions.openSupportPromptModal(false, 'review');
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    isSessionComplete,
    supportPrompt,
    whatsNewModalOpen,
    whatsNewShownThisSession,
    onboardingModalOpen,
    onboardingShownThisSession,
    streakDaysForPrompt,
    sessionStudiedCount,
    accuracyPct,
    isPreviewSession,
    isNewDayReady,
    zenMode,
    envInfo.studioVersion,
  ]);

  const [snoozeClockMs, setSnoozeClockMs] = useState<number>(() => Date.now());
  const activeSnoozedEntries = useMemo(
    () => getActiveSnoozedEntriesForSession(getAppState(), snoozeClockMs),
    [snoozedCards, scopedSessionCardIds, reviewScopeDeckId, activeDeckId, isPreviewSession, decks, snoozeClockMs]
  );

  useEffect(() => {
    if (!(isSessionComplete || !currentCard)) return;
    if (activeSnoozedEntries.length === 0) return;
    setSnoozeClockMs(Date.now());
    const timer = setInterval(() => {
      const now = Date.now();
      setSnoozeClockMs(now);
      appActions.wakeDueSnoozedCards(now);
    }, 15000);
    return () => clearInterval(timer);
  }, [isSessionComplete, currentCard, activeSnoozedEntries.length]);

  // ============== REVIEW QUEUE LOADING / ERROR STATES (Never fake Session Complete) ==============
  if (reviewLoading) {
    return (
      <div className={`fixed inset-0 z-30 flex flex-col justify-between select-none overflow-hidden ${screenBg}`}>
        <header
          onMouseDown={startWindowDrag}
          onDoubleClick={handleWindowDoubleClick}
          className={`reviewer-header relative z-20 ${
            isMac ? 'ps-[82px] pe-7' : 'px-7'
          } flex items-center justify-between gap-4 border-b select-none cursor-default ${
            isDark ? 'border-white/[0.05]' : 'border-[var(--border-subtle)]'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => appActions.exitReview()}
              aria-label={t('backBtn')}
              className={`reviewer-toolbar-btn w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer ${headerBtnSurface}`}
            >
              <ChevronLeftIcon className="w-4 h-4 rtl:rotate-180" strokeWidth={2.1} />
            </button>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold truncate">
                {effectiveTargetDeck?.name || t('navStudy')}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                {t('reviewLoadingCards')}
              </div>
            </div>
          </div>
        </header>

        <main className="reviewer-complete-main">
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col items-center gap-3.5 text-center px-6"
          >
            <div
              aria-hidden="true"
              className="w-8 h-8 rounded-full border-2 border-[var(--border-subtle)] border-t-[var(--brand)] motion-safe:animate-spin"
            />
            <p className="text-[13.5px] font-medium text-[var(--text-secondary)]">
              {t('reviewLoadingCards')}
            </p>
          </div>
        </main>
        <div className="h-11 shrink-0" />
      </div>
    );
  }

  if (reviewLoadError) {
    return (
      <div className={`fixed inset-0 z-30 flex flex-col justify-between select-none overflow-hidden ${screenBg}`}>
        <header
          onMouseDown={startWindowDrag}
          onDoubleClick={handleWindowDoubleClick}
          className={`reviewer-header relative z-20 ${
            isMac ? 'ps-[82px] pe-7' : 'px-7'
          } flex items-center justify-between gap-4 border-b select-none cursor-default ${
            isDark ? 'border-white/[0.05]' : 'border-[var(--border-subtle)]'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => appActions.exitReview()}
              aria-label={t('backBtn')}
              className={`reviewer-toolbar-btn w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer ${headerBtnSurface}`}
            >
              <ChevronLeftIcon className="w-4 h-4 rtl:rotate-180" strokeWidth={2.1} />
            </button>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold truncate">
                {effectiveTargetDeck?.name || t('navStudy')}
              </div>
              <div className="text-[11px] text-[var(--status-danger-text)] mt-0.5 truncate">
                {t('reviewLoadFailedTitle')}
              </div>
            </div>
          </div>
        </header>

        <main className="reviewer-complete-main">
          <article
            role="alert"
            className={`reviewer-card-shell reviewer-complete-card ui-card-enter rounded-[24px] border ${cardContainerSurface}`}
          >
            <div
              aria-hidden="true"
              className="w-14 h-14 rounded-2xl bg-[var(--status-danger-soft)] border border-[var(--status-danger)]/30 text-[var(--status-danger-text)] flex items-center justify-center"
            >
              <svg
                className="w-6 h-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <header className="reviewer-complete-header">
              <h2 className="reviewer-complete-title">{t('reviewLoadFailedTitle')}</h2>
              <p className="reviewer-complete-sub selectable-text break-words">
                {reviewLoadError}
              </p>
            </header>
            <footer className="reviewer-complete-actions">
              <button
                type="button"
                onClick={() =>
                  appActions.startReview(
                    reviewScopeDeckId || activeDeckId || undefined,
                    false,
                    isPreviewSession
                  )
                }
                style={{ backgroundColor: brandHex }}
                className="reviewer-complete-btn reviewer-complete-btn--primary"
              >
                {t('retryBtn')}
              </button>
              <button
                type="button"
                onClick={() => appActions.exitReview()}
                className="reviewer-complete-btn reviewer-complete-btn--secondary"
              >
                {t('backToDashboard')}
              </button>
            </footer>
          </article>
        </main>
        <div className="h-11 shrink-0" />
      </div>
    );
  }

  // ============== SESSION COMPLETE CELEBRATION SCREEN (Light & Dark Adapted) ==============
  if (isSessionComplete || !currentCard) {
    const snoozedCount = activeSnoozedEntries.length;
    const nextSnoozeMins =
      snoozedCount > 0
        ? Math.max(1, Math.ceil((activeSnoozedEntries[0].dueAtMs - snoozeClockMs) / 60000))
        : 0;
    return (
      <div className={`fixed inset-0 z-30 flex flex-col justify-between select-none overflow-hidden ${screenBg}`}>
        <header
          onMouseDown={startWindowDrag}
          onDoubleClick={handleWindowDoubleClick}
          className={`reviewer-header relative z-20 ${
            isMac ? 'ps-[82px] pe-7' : 'px-7'
          } flex items-center justify-between gap-4 border-b select-none cursor-default ${
            isDark ? 'border-white/[0.05]' : 'border-[var(--border-subtle)]'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => appActions.exitReview()}
              aria-label={t('backBtn')}
              className={`reviewer-toolbar-btn w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer ${headerBtnSurface}`}
            >
              <ChevronLeftIcon className="w-4 h-4 rtl:rotate-180" strokeWidth={2.1} />
            </button>
            <div className="min-w-0">
              <div className="text-[14px] font-semibold truncate">
                {isNewDayReady ? t('newDayReadyBadge') : t('reviewCompletedTitle')}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 truncate">
                {isNewDayReady ? t('newDayReadySub', { n: newDayPendingCount }) : t('reviewCompletedSub')}
              </div>
            </div>
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={() => appActions.undoLastReview()}
            className={`reviewer-toolbar-btn h-8 px-3 rounded-lg border text-[12px] cursor-pointer shrink-0 ${headerBtnSurface}`}
          >
            {t('undoLastBtn', { key: formatShortcut('Cmd Z', platform) })}
          </button>

          <ReviewerProgressBar
            value={totalSessionCards}
            max={totalSessionCards}
            progressPct={100}
            completedCount={totalSessionCards}
            totalSessionCards={totalSessionCards}
            color={isNewDayReady ? brandHex : 'var(--status-success)'}
            milestones={milestoneSnapshot.milestones}
            showMilestones={Boolean(showReviewMilestones && !zenMode && !isPreviewSession)}
            isCompleteBar
            t={t}
          />
        </header>

        <main className="reviewer-complete-main">
          <article className={`reviewer-card-shell reviewer-complete-card ui-card-enter rounded-[24px] border ${cardContainerSurface}`}>
            {hasIllustrationPack(accentColor, showIllustrations) ? (
              <CelebrationIllustration accentColor={accentColor} isDark={isDark} animated />
            ) : (
              <div
                aria-hidden="true"
                className="w-16 h-16 rounded-2xl bg-[var(--status-success-soft)] border border-[var(--status-success)]/30 text-[var(--status-success)] flex items-center justify-center"
              >
                <CheckIcon className="w-7 h-7" strokeWidth={2.5} />
              </div>
            )}

            <header className="reviewer-complete-header">
              {isNewDayReady && (
                <div className="mb-1 flex justify-center">
                  <span
                    style={{ color: 'var(--brand-text)', borderColor: 'var(--brand-border)', backgroundColor: 'var(--brand-soft)' }}
                    className="reviewer-badge-trim inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold border"
                  >
                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: brandHex }} />
                    {t('newDayReadyBadge')}
                  </span>
                </div>
              )}
              <h2 className="reviewer-complete-title">
                {isNewDayReady
                  ? t('newDayReadyTitle')
                  : reviewScopeDeckId === 'all'
                  ? t('congratsTitle')
                  : t('congratsDeckTitle')}
              </h2>
              <p className="reviewer-complete-sub">
                {isNewDayReady
                  ? t('newDayReadySub', { n: newDayPendingCount })
                  : reviewScopeDeckId === 'all'
                  ? t('congratsSub')
                  : t('congratsDeckSub')}
              </p>
            </header>

            <div className="reviewer-complete-stats">
              <div className="reviewer-complete-stat">
                <div className="reviewer-complete-stat-value">
                  <span>{uniqueStudiedCardsCount}</span>
                  <span className="reviewer-complete-stat-unit">{t('cardsUnit')}</span>
                </div>
                <div className="reviewer-complete-stat-label">
                  {hasRepeatAnswers
                    ? t('sessionTotalAnswersSub', { n: sessionStudiedCount })
                    : t('sessionUniqueCardsLabel')}
                </div>
              </div>
              <div className="reviewer-complete-stat">
                <div className="reviewer-complete-stat-value reviewer-complete-stat-value--success">
                  <span>{accuracyPct}</span>
                  <span className="reviewer-complete-stat-unit">%</span>
                </div>
                <div className="reviewer-complete-stat-label">{t('sessionAccuracyLabel')}</div>
              </div>
              <div className="reviewer-complete-stat">
                <div className="reviewer-complete-stat-value">
                  <span>{avgSecDisplay}</span>
                  <span className="reviewer-complete-stat-unit">{t('secondsUnitShort')}</span>
                </div>
                <div className="reviewer-complete-stat-label">{t('sessionAvgTimeLabel')}</div>
              </div>
            </div>

            {snoozedCount > 0 && !isNewDayReady && (
              <div
                role="status"
                className={`w-full rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px] ${
                  isDark
                    ? 'bg-white/[0.03] border-white/[0.09] text-[#D8DAE5]'
                    : 'bg-[#F8F8FA] border-[#E6E6EC] text-[#3A3A40]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <svg
                    className="w-4 h-4 shrink-0 text-[var(--brand-text)]"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  <span className="tabular-nums leading-snug text-start">
                    {t('snoozedCompleteBanner', { n: snoozedCount, mins: nextSnoozeMins })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => appActions.resumeSnoozedCardsNow()}
                  className="shrink-0 h-7 px-2.5 rounded-lg bg-[var(--brand-soft)] text-[var(--brand-text)] border border-[var(--brand-border)] text-[11.5px] font-semibold cursor-pointer hover:opacity-90 transition-opacity tabular-nums"
                >
                  {t('resumeSnoozedNowBtn', { n: snoozedCount })}
                </button>
              </div>
            )}

            <footer className="reviewer-complete-actions">
              {isNewDayReady ? (
                <>
                  <button
                    type="button"
                    onClick={() => appActions.startReview(reviewScopeDeckId || activeDeckId || 'all')}
                    style={{ backgroundColor: brandHex }}
                    className="reviewer-complete-btn reviewer-complete-btn--primary"
                  >
                    {t('startTodayStudyBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => appActions.exitReview()}
                    className="reviewer-complete-btn reviewer-complete-btn--secondary"
                  >
                    {t('backToDashboard')}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => appActions.exitReview()}
                    style={{ backgroundColor: brandHex }}
                    className="reviewer-complete-btn reviewer-complete-btn--primary"
                  >
                    {t('backToDashboard')}
                  </button>
                  <button
                    type="button"
                    onClick={() => appActions.startReview(activeDeckId || undefined, false, true)}
                    className="reviewer-complete-btn reviewer-complete-btn--secondary"
                  >
                    {t('enterPreviewMode')}
                  </button>
                </>
              )}
            </footer>
          </article>
        </main>

        <footer
          className={`reviewer-bottom-dock min-h-11 py-2 px-7 border-t flex items-center justify-between gap-4 text-[11px] text-[var(--text-secondary)] ${
            isDark ? 'border-white/[0.06]' : 'border-[var(--border-subtle)]'
          }`}
        >
          <span>{isNewDayReady ? t('newDayReadySub', { n: newDayPendingCount }) : t('reviewCompletedSub')}</span>
          {showShortcutHints && (
            <span>
              {`Esc · ${formatShortcut('Cmd Z', platform)}`}
            </span>
          )}
        </footer>
      </div>
    );
  }

  const appendToActiveField = (snippet: string) => {
    setFieldsDraft((prev) => {
      const curr = (prev[activeFieldKey] || '').replace(/\/$/, '');
      return {
        ...prev,
        [activeFieldKey]: `${curr}${curr ? ' ' : ''}${snippet}`,
      };
    });
    setAppState({ slashMenuOpen: false });
  };

  const slashItems = [
    {
      id: 'bold',
      icon: 'B',
      label: 'Bold',
      action: () => appendToActiveField('<b>...</b>'),
    },
    {
      id: 'code',
      icon: '<>',
      label: 'Code',
      action: () => appendToActiveField('<code>code</code>'),
    },
    {
      id: 'latex',
      icon: '∑',
      label: 'LaTeX',
      action: () => appendToActiveField('\\( E = mc^2 \\)'),
    },
    {
      id: 'cloze',
      icon: '[]',
      label: t('clozeBadge'),
      action: () => appendToActiveField('{{c1::...}}'),
    },
  ];

  const orderedFieldKeys =
    currentCard.fieldOrder && currentCard.fieldOrder.length > 0
      ? currentCard.fieldOrder
      : Object.keys(fieldsDraft);

  const activeFlagNum = ((currentCard.flags || 0) & 7) as CardFlagColor;
  const activeFlagSpec = activeFlagNum !== 0 ? ANKI_FLAG_PALETTE[activeFlagNum] : null;

  const isSandboxCard =
    !isMcqCard &&
    Boolean(
      (compatMode || currentCard.needsSandbox || isNoteTypeSandboxed) &&
        (currentCard.sandboxFrontHtml || currentCard.sandboxBackHtml)
    );
  const compatDismissKey = currentCard.notetypeId
    ? `nt:${currentCard.notetypeId}`
    : `c:${currentCard.id}`;
  const detectedCompatIssue =
    !isSandboxCard && !isMcqCard && !inlineEditing
      ? detectTrackACardIssue(currentCard, {
          isFlipped: isCardFlipped,
          runtimeBrokenMedia: runtimeBrokenMediaCardId === currentCard.id,
        })
      : null;
  const showCompatAutoPrompt = Boolean(
    detectedCompatIssue && !dismissedCompatKeys.includes(compatDismissKey)
  );
  const usePaperSurface = !isSandboxCard && !inlineEditing;
  const showPaperStack = usePaperSurface && cardPaperStyle !== 'clean';
  const stackParity: 1 | -1 = deckCardIndex % 2 === 0 ? 1 : -1;
  const stackPoses = getExpandedStackPoses(stackParity);
  const remainingStackCount = Math.max(1, totalSessionCards - currentNumber + 1);
  const combinedCardMarkup = [
    currentCard.frontHtml,
    currentCard.frontAnswerHtml,
    currentCard.backHtml,
    currentCard.front,
    currentCard.meaning,
  ]
    .filter(Boolean)
    .join(' ');
  const combinedCardTextLen = combinedCardMarkup.replace(/<[^>]*>/g, '').trim().length;
  const isComplexCard =
    isSandboxCard ||
    /<(img|table|svg|pre|canvas|video)\b|anki-io-wrap/i.test(combinedCardMarkup) ||
    combinedCardTextLen > 200;

  const isStageWidened =
    reviewStageWidth === 'full' ||
    reviewStageWidth === 'wide' ||
    (reviewStageWidth === 'auto' && isComplexCard);

  const stageMaxWidthClass =
    reviewStageWidth === 'full'
      ? 'max-w-[1120px]'
      : isStageWidened
      ? 'max-w-[840px]'
      : 'max-w-[580px]';

  const scaleFactor = reviewContentScale / 100;
  const resolvedCardFontFamily = resolveReviewFontFamilyCss(reviewFontFamily);
  const resolvedCardLineHeight =
    reviewLineHeight !== 'normal' ? resolveReviewLineHeightValue(reviewLineHeight) : undefined;
  const trackATypographyCss = buildReviewTypographyOverrideCss({
    scopeSelector: '.reviewer-typography-scope',
    fontFamily: resolvedCardFontFamily,
    lineHeight: resolvedCardLineHeight,
    textAlign: reviewTextAlign,
  });
  const sandboxTypographyCss = buildReviewTypographyOverrideCss({
    scopeSelector: '#qa',
    fontFamily: resolvedCardFontFamily,
    lineHeight: resolvedCardLineHeight,
    textAlign: reviewTextAlign,
  });
  const mcqTypographyStyle: React.CSSProperties | undefined =
    !resolvedCardFontFamily && !resolvedCardLineHeight && reviewTextAlign === 'auto'
      ? undefined
      : {
          ...(resolvedCardFontFamily ? { fontFamily: resolvedCardFontFamily } : {}),
          ...(resolvedCardLineHeight ? { lineHeight: resolvedCardLineHeight } : {}),
          ...(reviewTextAlign !== 'auto' ? { textAlign: reviewTextAlign } : {}),
        };
  const scaleIdx = REVIEW_CONTENT_SCALES.indexOf(reviewContentScale);
  const resolvedScaleIdx = scaleIdx >= 0 ? scaleIdx : REVIEW_CONTENT_SCALES.indexOf(100);
  const stepReviewScale = (delta: 1 | -1) => {
    const nextIdx = Math.min(REVIEW_CONTENT_SCALES.length - 1, Math.max(0, resolvedScaleIdx + delta));
    const nextScale = REVIEW_CONTENT_SCALES[nextIdx];
    if (nextScale !== reviewContentScale) {
      appActions.updatePreferences({ reviewContentScale: nextScale });
    }
  };

  const inlineImgMaxHeightPx = Math.round((isStageWidened ? 500 : 380) * scaleFactor);
  const inlineIoMaxHeightPx = Math.round((isStageWidened ? 560 : 420) * scaleFactor);

  const handleCardMediaClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (inlineEditing) return;
    const anchorEl = getClosestFromTarget(e.target, 'a[href]') as HTMLAnchorElement | null;
    if (anchorEl) {
      const rawHref = (anchorEl.getAttribute('href') || '').trim();
      if (rawHref && !rawHref.startsWith('#')) {
        if (/^(?:javascript|vbscript|data|file|anki|about|blob|chrome|edge|ms-msdt|shell|cmd|powershell|search-ms):/i.test(rawHref)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (/^[a-z][a-z0-9+.-]{1,31}:/i.test(rawHref)) {
          e.preventDefault();
          e.stopPropagation();
          if (isAnkiNativeEnv()) {
            void callAnki('open_external_url', { url: rawHref }).catch(() => {});
          } else if (/^https?:/i.test(rawHref) && typeof window !== 'undefined') {
            window.open(rawHref, '_blank', 'noopener,noreferrer');
          }
          return;
        }
      }
    }
    const ioWrap = getClosestFromTarget(e.target, '.anki-io-wrap') as HTMLElement | null;
    if (ioWrap && !getClosestFromTarget(e.target, 'a, button')) {
      e.preventDefault();
      e.stopPropagation();
      setLightboxTarget({ mode: 'io-html', html: ioWrap.outerHTML });
      return;
    }
    const target = e.target as HTMLElement | null;
    if (
      target &&
      target.tagName === 'IMG' &&
      !getClosestFromTarget(e.target, 'a, button, [onclick]')
    ) {
      const img = target as HTMLImageElement;
      const src = img.currentSrc || img.src;
      if (src) {
        e.preventDefault();
        e.stopPropagation();
        setLightboxTarget({ mode: 'img', src, alt: img.alt || undefined });
      }
    }
  };

  const fourRatingSpecs = [
    {
      grade: 1 as const,
      labelKey: 'rateAgain' as const,
      prediction: currentCard.predictions.again,
      extraClass: 'reviewer-cta-again',
      toneClass:
        'bg-[var(--status-danger-soft)] border-[var(--status-danger)]/35 hover:border-[var(--status-danger)] text-[var(--status-danger-text)]',
      shortcut: '1',
    },
    {
      grade: 2 as const,
      labelKey: 'rateHard' as const,
      prediction: currentCard.predictions.hard,
      extraClass: 'reviewer-cta-hard',
      toneClass:
        'bg-[var(--status-warning-soft)] border-[var(--status-warning)]/35 hover:border-[var(--status-warning)] text-[var(--status-warning-text)]',
      shortcut: '2',
    },
    {
      grade: 3 as const,
      labelKey: 'rateGood' as const,
      prediction: currentCard.predictions.good,
      extraClass: 'reviewer-cta-good',
      toneClass:
        'bg-[var(--status-success-soft)] border-[var(--status-success)]/35 hover:border-[var(--status-success)] text-[var(--status-success-text)]',
      shortcut: '3',
    },
    {
      grade: 4 as const,
      labelKey: 'rateEasy' as const,
      prediction: currentCard.predictions.easy,
      extraClass: 'reviewer-cta-easy',
      toneClass:
        'bg-[var(--status-info-soft)] border-[var(--status-info)]/35 hover:border-[var(--status-info)] text-[var(--status-info-text)]',
      shortcut: '4',
    },
  ];

  const resolveSwipeVisual = (action: ReviewSwipeAction) => {
    switch (action) {
      case 'again':
        return {
          tone: 'again' as const,
          label: t('rateAgain'),
          prediction: currentCard.predictions?.again || '',
        };
      case 'hard':
        return {
          tone: 'hard' as const,
          label: t('rateHard'),
          prediction: currentCard.predictions?.hard || '',
        };
      case 'easy':
        return {
          tone: 'easy' as const,
          label: t('rateEasy'),
          prediction: currentCard.predictions?.easy || '',
        };
      case 'good':
      default:
        return {
          tone: 'good' as const,
          label: t('rateGood'),
          prediction: currentCard.predictions?.good || '',
        };
    }
  };
  const leftSwipeVisual = resolveSwipeVisual(reviewSwipeLeftAction);
  const rightSwipeVisual = resolveSwipeVisual(reviewSwipeRightAction);

  const renderBackButton = (compact = false) => (
    <Tooltip variant="compact" content={t('backBtn')} side="bottom">
      <button
        type="button"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={() => {
          if (inlineEditing) {
            setFieldsDraft({ ...originalFieldsDraft });
            appActions.exitInlineEdit();
          } else {
            appActions.exitReview();
          }
        }}
        aria-label={t('backBtn')}
        className={`reviewer-toolbar-btn ${
          compact ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl'
        } border flex items-center justify-center cursor-pointer transition-colors shrink-0 ${headerBtnSurface}`}
      >
        <ChevronLeftIcon className="w-4 h-4 rtl:rotate-180" strokeWidth={2.1} />
      </button>
    </Tooltip>
  );

  const renderSessionBadges = () => (
    <>
      {currentCard.isCloze && (
        <span className="reviewer-badge-trim px-2 py-0.5 rounded bg-[var(--brand-soft)] text-[var(--brand-text)] text-[10px] font-medium shrink-0">
          {(currentCard.clozeSiblingCount || 1) > 1
            ? t('clozeStepBadge', {
                index: currentCard.clozeCardIndex || 1,
                total: currentCard.clozeSiblingCount || 1,
              })
            : t('clozeBadge')}
        </span>
      )}
      {isPreviewSession && (
        <span className="reviewer-badge-trim px-2 py-0.5 rounded bg-[var(--status-warning-soft)] text-[var(--status-warning-text)] text-[10px] font-medium shrink-0">
          {t('previewModeBadge')}
        </span>
      )}
    </>
  );

  const renderRatingControls = (vertical: boolean) => {
    if (!isCardFlipped) {
      if (isMcqCard) {
        const isMultiReady =
          currentCard.mcq?.mode === 'multiple' && mcqSelectedIndices.length > 0;
        return (
          <button
            type="button"
            onClick={() =>
              isMultiReady ? handleMcqConfirmMultiple() : finalizeMcqSubmission([])
            }
            style={isMultiReady ? { backgroundColor: brandHex } : undefined}
            className={`reviewer-cta-btn ${
              isMultiReady
                ? 'reviewer-cta-btn--solid text-white shadow-md'
                : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            } ${
              vertical ? 'reviewer-side-cta-flip px-4' : 'h-[48px] px-5'
            } w-full rounded-xl font-semibold text-[14px] flex items-center ${
              showShortcutHints ? 'justify-between' : 'justify-center'
            } cursor-pointer transition-[transform,opacity,filter,color,background-color] duration-[var(--dur-fast)]`}
          >
            {showShortcutHints ? (
              <>
                <span>{isMultiReady ? t('mcqConfirmBtn') : t('mcqRevealAnswerBtn')}</span>
                <kbd
                  className={`reviewer-badge-trim px-2 py-0.5 rounded-md text-[11px] font-mono shrink-0 ${
                    isMultiReady ? 'bg-white/20' : 'bg-black/5 dark:bg-white/[0.08]'
                  }`}
                >
                  {vertical ? 'Space' : 'Space / Enter'}
                </kbd>
              </>
            ) : (
              <span>{isMultiReady ? t('mcqConfirmBtn') : t('mcqRevealAnswerBtn')}</span>
            )}
          </button>
        );
      }
      /* Unflipped: Full width so clicking lands cleanly in the primary action zone */
      const useLightNoteCta = showPaperStack && !isDark && isNoteStockPaper(cardPaperStyle);
      return (
        <button
          type="button"
          onClick={() => appActions.flipCard()}
          style={
            useLightNoteCta
              ? {
                  backgroundColor: 'color-mix(in srgb, var(--brand) 76%, #1E1915)',
                  color: '#FAF6F0',
                  boxShadow:
                    '0 6px 18px rgba(36, 28, 22, 0.22), inset 0 1px 0 rgba(255, 250, 240, 0.16)',
                }
              : { backgroundColor: brandHex }
          }
          className={`reviewer-cta-btn reviewer-cta-btn--solid ${
            vertical ? 'reviewer-side-cta-flip px-4' : 'h-[48px] px-5'
          } w-full rounded-xl text-white font-semibold text-[14px] shadow-md flex items-center ${
            showShortcutHints ? 'justify-between' : 'justify-center'
          } cursor-pointer transition-[transform,opacity,filter] duration-[var(--dur-fast)]`}
        >
          {showShortcutHints ? (
            <>
              <span>{t('showAnswerBtn')}</span>
              <kbd className="reviewer-badge-trim px-2 py-0.5 rounded-md bg-white/20 text-[11px] font-mono shrink-0">
                {vertical ? 'Space' : 'Space / Enter'}
              </kbd>
            </>
          ) : (
            <span>{t('showAnswerBtn')}</span>
          )}
        </button>
      );
    }

    const recommendedEase = isMcqCard ? mcqOutcome?.recommendedEase ?? null : null;

    if (optionKeyHeld || answerButtonMode === 'four') {
      /* 4-Level FSRS Mode: horizontal 4-col bar or vertical two-line spacious stack */
      return (
        <div
          className={
            vertical
              ? 'flex flex-col gap-2.5 w-full'
              : 'reviewer-cta-shell grid grid-cols-4 gap-2.5 w-full h-[48px]'
          }
        >
          {fourRatingSpecs.map((item) => (
            <button
              key={item.grade}
              type="button"
              onClick={() => triggerRateWithSwipe(item.grade)}
              className={`reviewer-cta-btn ${item.extraClass} ${
                recommendedEase === item.grade ? 'reviewer-cta-recommended' : ''
              } ${
                vertical ? 'reviewer-side-cta-btn w-full px-4' : 'h-[48px] px-3'
              } rounded-xl border flex items-center ${
                showShortcutHints ? 'justify-between' : 'justify-center text-center'
              } cursor-pointer transition-[transform,border-color,background-color] duration-[var(--dur-fast)] ${item.toneClass}`}
            >
              <div className={showShortcutHints ? 'text-start min-w-0' : 'text-center min-w-0'}>
                <div
                  className={`${
                    vertical ? 'text-[13.5px]' : 'text-[13px]'
                  } font-semibold leading-tight`}
                >
                  {t(item.labelKey)}
                </div>
                <div
                  className={`${
                    vertical ? 'text-[11px] mt-1' : 'text-[10.5px] mt-0.5'
                  } leading-tight opacity-80 tabular-nums`}
                >
                  {item.prediction}
                </div>
              </div>
              {showShortcutHints && (
                <kbd className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-black/30 text-[10.5px] font-mono shrink-0">
                  {item.shortcut}
                </kbd>
              )}
            </button>
          ))}
        </div>
      );
    }

    const againRecCls = recommendedEase === 1 ? 'reviewer-cta-recommended' : '';
    const goodRecCls = recommendedEase === 3 ? 'reviewer-cta-recommended' : '';

    /* Binary Mode: horizontal asymmetric 520px bar or vertical two-line spacious stack */
    return (
      <div
        className={
          vertical
            ? 'flex flex-col gap-2.5 w-full'
            : 'reviewer-cta-shell w-full h-[48px] flex items-center gap-3'
        }
      >
        <button
          type="button"
          onClick={() => triggerRateWithSwipe(1)}
          className={`reviewer-cta-btn reviewer-cta-again reviewer-cta-binary-again h-[48px] px-4 rounded-xl border flex items-center ${
            showShortcutHints ? 'justify-between' : 'justify-center text-center'
          } cursor-pointer transition-[transform,border-color,background-color] duration-[var(--dur-fast)] bg-[var(--status-danger-soft)] border-[var(--status-danger)]/35 hover:border-[var(--status-danger)] text-[var(--status-danger-text)] ${againRecCls}`}
        >
          <div className={showShortcutHints ? 'text-start min-w-0' : 'text-center min-w-0'}>
            <div className="text-[13.5px] font-semibold leading-tight">{t('rateAgain')}</div>
            <div
              className={`${
                vertical ? 'text-[11px] mt-1' : 'text-[10.5px] mt-0.5'
              } leading-tight opacity-80 tabular-nums`}
            >
              {currentCard.predictions.again}
            </div>
          </div>
          {showShortcutHints && (
            <kbd className="w-5 h-5 rounded-md bg-black/10 dark:bg-white/[0.06] flex items-center justify-center text-[10.5px] font-mono shrink-0">
              1
            </kbd>
          )}
        </button>

        <button
          type="button"
          onClick={() => triggerRateWithSwipe(3)}
          className={`reviewer-cta-btn reviewer-cta-good reviewer-cta-binary-good h-[48px] ${
            vertical ? 'px-4' : 'px-5'
          } rounded-xl border flex items-center ${
            showShortcutHints ? 'justify-between' : 'justify-center text-center'
          } cursor-pointer transition-[transform,border-color,background-color] duration-[var(--dur-fast)] bg-[var(--status-success-soft)] border-[var(--status-success)]/35 hover:border-[var(--status-success)] text-[var(--status-success)] ${goodRecCls}`}
        >
          <div className={showShortcutHints ? 'text-start min-w-0' : 'text-center min-w-0'}>
            <div className={`${vertical ? 'text-[14.5px]' : 'text-[14px]'} font-bold leading-tight`}>{t('rateGood')}</div>
            <div
              className={`${
                vertical ? 'text-[11px] mt-1' : 'text-[10.5px] mt-0.5'
              } leading-tight opacity-85 tabular-nums`}
            >
              {currentCard.predictions.good}
            </div>
          </div>
          {showShortcutHints && (
            <kbd className="px-2 h-5 rounded-md bg-black/10 dark:bg-white/[0.08] flex items-center justify-center text-[10.5px] font-mono shrink-0">
              2 / Enter
            </kbd>
          )}
        </button>
      </div>
    );
  };

  /* Native Popover Top-Layer Overlays (shared across bottom & side dock layouts) */
  const popoversNode = (
    <>
              <div
                id={audioPopoverId}
                ref={audioPopoverRef}
                popover="auto"
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onToggle={(e) => {
                  const el = e.currentTarget;
                  const open =
                    (e.nativeEvent as unknown as { newState?: string }).newState === 'open' ||
                    Boolean(el.matches?.(':popover-open'));
                  setAudioPopoverOpen(open);
                  if (open) {
                    requestAnimationFrame(() => syncPopoverFallbackPosition(el, audioAnchorRef.current));
                  }
                }}
                style={{ ['positionAnchor' as string]: '--reviewer-audio-anchor' }}
                className={`reviewer-popover z-50 w-[300px] rounded-2xl border p-3.5 ${
                  isDark
                    ? 'bg-[#181922] border-[#2E303E] text-[#F2F3F7] shadow-2xl'
                    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] shadow-[0_18px_42px_-10px_rgba(20,24,32,0.16),0_4px_12px_-2px_rgba(20,24,32,0.06)]'
                }`}
              >
                <div className="flex flex-col gap-3">
                  {/* Unified Popover Header matching Display Popover */}
                  <div
                    className={`flex items-center justify-between gap-2 h-9 pb-3 border-b ${
                      isDark ? 'border-white/[0.08]' : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    <span className="text-[12px] font-semibold tracking-tight text-[var(--text-primary)]">
                      {t('reviewAudioQuickTitle')}
                    </span>
                  </div>

                  {isSideDock && manualAudioFiles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => appActions.playAudio(manualAudioFiles)}
                      className={`reviewer-popover-item w-full h-9 px-3 rounded-xl border text-[12px] font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        playingAudioFile
                          ? 'bg-[var(--brand-soft)] border-[var(--brand-border)] text-[var(--brand-text)]'
                          : isDark
                          ? 'bg-white/[0.04] border-white/[0.08] text-[var(--text-primary)] hover:bg-white/[0.08]'
                          : 'bg-[var(--bg-subtle)]/70 border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <svg
                          className="w-3.5 h-3.5 opacity-85 shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        </svg>
                        <span className="truncate">{t('readAloud')}</span>
                      </span>
                      {showShortcutHints && <kbd className="text-[10px] opacity-70 font-mono shrink-0">R</kbd>}
                    </button>
                  )}

                  {/* Section 1: Card Audio (matching Display Popover flat section typography) */}
                  <div className="flex flex-col gap-2.5">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                      {t('reviewAudioCardSectionTitle')}
                    </span>

                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor={autoFrontSwitchId}
                        className="min-w-0 flex-1 cursor-pointer select-none"
                      >
                        <span className="block text-[12px] font-medium text-[var(--text-primary)] leading-snug">
                          {t('autoPlayFrontAudioTitle')}
                        </span>
                      </label>
                      <input
                        id={autoFrontSwitchId}
                        type="checkbox"
                        checked={autoPlayFrontAudio}
                        onChange={() => {
                          const next = !autoPlayFrontAudio;
                          appActions.updatePreferences({ autoPlayFrontAudio: next });
                          if (!next && !isCardFlipped) {
                            appActions.stopAudio();
                          }
                        }}
                        {...({ switch: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                        {...(supportsNativeSwitch
                          ? {}
                          : { role: 'switch', 'aria-checked': autoPlayFrontAudio })}
                        data-switch-fallback={supportsNativeSwitch ? 'false' : 'true'}
                        className="anki-switch anki-switch-sm shrink-0"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-3">
                        <label
                          htmlFor={autoBackSwitchId}
                          className="min-w-0 flex-1 cursor-pointer select-none"
                        >
                          <span className="block text-[12px] font-medium text-[var(--text-primary)] leading-snug">
                            {t('autoPlayBackAudioTitle')}
                          </span>
                        </label>
                        <input
                          id={autoBackSwitchId}
                          type="checkbox"
                          checked={autoPlayBackAudio}
                          onChange={() => {
                            const next = !autoPlayBackAudio;
                            appActions.updatePreferences({ autoPlayBackAudio: next });
                            if (!next && isCardFlipped) {
                              appActions.stopAudio();
                            }
                          }}
                          {...({ switch: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                          {...(supportsNativeSwitch
                            ? {}
                            : { role: 'switch', 'aria-checked': autoPlayBackAudio })}
                          data-switch-fallback={supportsNativeSwitch ? 'false' : 'true'}
                          className="anki-switch anki-switch-sm shrink-0"
                        />
                      </div>
                      <p className="m-0 text-[11px] leading-snug text-[var(--text-secondary)]">
                        {t('autoPlayBackFallbackNote')}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <svg
                        className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        {cardAudioVolume > 0 ? (
                          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        ) : (
                          <line x1="22" y1="9" x2="16" y2="15" />
                        )}
                      </svg>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={cardAudioVolume}
                        aria-label={`${t('reviewAudioCardSectionTitle')} ${t('reviewAudioVolumeLabel')}`}
                        aria-valuetext={`${cardAudioVolume}%`}
                        data-card-audio-volume-slider="true"
                        style={{ '--vol-pct': `${cardAudioVolume}%` } as React.CSSProperties}
                        onChange={(e) => appActions.setCardAudioVolume(Number(e.target.value))}
                        className="reviewer-volume-slider"
                      />
                      <span className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)] w-8 text-end shrink-0">
                        {cardAudioVolume}%
                      </span>
                    </div>
                  </div>

                  {/* Section 2: Study Feedback Sound (matching Display Popover bottom toggle divider) */}
                  <div
                    className={`pt-3 border-t flex flex-col gap-2 ${
                      isDark ? 'border-white/[0.08]' : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-3">
                        <label
                          htmlFor={feedbackSoundSwitchId}
                          className="min-w-0 flex-1 cursor-pointer select-none"
                        >
                          <span className="block text-[12px] font-medium text-[var(--text-primary)] leading-snug">
                            {t('settingsReviewFeedbackSoundTitle')}
                          </span>
                        </label>
                        <input
                          id={feedbackSoundSwitchId}
                          type="checkbox"
                          checked={reviewFeedbackSound}
                          onChange={() => {
                            const next = !reviewFeedbackSound;
                            appActions.updatePreferences({ reviewFeedbackSound: next });
                            if (next && !zenMode) {
                              preloadReviewFeedbackSounds();
                              playMcqCorrectChime();
                            }
                          }}
                          {...({ switch: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                          {...(supportsNativeSwitch
                            ? {}
                            : { role: 'switch', 'aria-checked': reviewFeedbackSound })}
                          data-switch-fallback={supportsNativeSwitch ? 'false' : 'true'}
                          className="anki-switch anki-switch-sm shrink-0"
                        />
                      </div>
                      <p className="m-0 text-[11px] leading-snug text-[var(--text-secondary)]">
                        {t('reviewFeedbackSoundQuickSub')}
                      </p>
                    </div>

                    <div
                      className={`flex items-center gap-2 pt-0.5 transition-opacity duration-150 ${
                        reviewFeedbackSound ? '' : 'opacity-45'
                      }`}
                    >
                      <svg
                        className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        {reviewFeedbackSound && reviewFeedbackSoundVolume > 0 ? (
                          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        ) : (
                          <line x1="22" y1="9" x2="16" y2="15" />
                        )}
                      </svg>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={reviewFeedbackSoundVolume}
                        disabled={!reviewFeedbackSound}
                        aria-label={`${t('settingsReviewFeedbackSoundTitle')} ${t('reviewAudioVolumeLabel')}`}
                        aria-valuetext={`${reviewFeedbackSoundVolume}%`}
                        data-feedback-sound-volume-slider="true"
                        style={{ '--vol-pct': `${reviewFeedbackSoundVolume}%` } as React.CSSProperties}
                        onChange={(e) => appActions.setReviewFeedbackSoundVolume(Number(e.target.value))}
                        onPointerUp={() => {
                          if (reviewFeedbackSound && !zenMode && reviewFeedbackSoundVolume > 0) {
                            playMcqCorrectChime();
                          }
                        }}
                        onKeyUp={(e) => {
                          if (
                            (e.key === 'ArrowLeft' ||
                              e.key === 'ArrowRight' ||
                              e.key === 'ArrowUp' ||
                              e.key === 'ArrowDown') &&
                            reviewFeedbackSound &&
                            !zenMode &&
                            reviewFeedbackSoundVolume > 0
                          ) {
                            playMcqCorrectChime();
                          }
                        }}
                        className="reviewer-volume-slider"
                      />
                      <span className="text-[11px] font-medium tabular-nums text-[var(--text-secondary)] w-8 text-end shrink-0">
                        {reviewFeedbackSoundVolume}%
                      </span>
                    </div>
                  </div>

                  {/* Subtle Footer Action */}
                  <div
                    className={`pt-2.5 border-t ${
                      isDark ? 'border-white/[0.08]' : 'border-[var(--border-subtle)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        closePopoverEl(audioPopoverRef.current);
                        setAudioPopoverOpen(false);
                        setAppState({ settingsInitialTab: 'answer', settingsOpen: true });
                      }}
                      className="reviewer-popover-item w-full h-8 px-2 -mx-2 rounded-lg text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <span className="truncate">{t('openAnswerSettingsLink')}</span>
                      <svg
                        className="w-3.5 h-3.5 shrink-0 opacity-75 rtl:rotate-180"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>

              <div
                id={flagPopoverId}
                ref={flagPopoverRef}
                popover="auto"
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onToggle={(e) => {
                  const el = e.currentTarget;
                  const open =
                    (e.nativeEvent as unknown as { newState?: string }).newState === 'open' ||
                    Boolean(el.matches?.(':popover-open'));
                  setFlagPopoverOpen(open);
                  if (open) {
                    requestAnimationFrame(() => syncPopoverFallbackPosition(el, flagAnchorRef.current));
                  }
                }}
                style={{ ['positionAnchor' as string]: '--reviewer-flag-anchor' }}
                className={`reviewer-popover z-50 w-[210px] rounded-2xl border shadow-2xl p-2 space-y-0.5 ${
                  isDark
                    ? 'bg-[#181922] border-[#2E303E] text-white'
                    : 'bg-white border-[var(--border-subtle)] text-[#1D1D1F]'
                }`}
              >
                <div className="px-2.5 py-1 text-[10px] text-[var(--text-secondary)] flex items-center justify-between">
                  <span>{t('flagFilterLabel')}</span>
                  {showShortcutHints && (
                    <span className="font-mono">{formatShortcut('Cmd 1-7', platform)}</span>
                  )}
                </div>
                {([1, 2, 3, 4, 5, 6, 7] as Array<Exclude<CardFlagColor, 0>>).map((fNum) => {
                  const spec = ANKI_FLAG_PALETTE[fNum];
                  const isSel = activeFlagNum === fNum;
                  return (
                    <button
                      key={fNum}
                      type="button"
                      onClick={() => {
                        appActions.setCurrentReviewCardFlag(fNum, true);
                        closePopoverEl(flagPopoverRef.current);
                        setFlagPopoverOpen(false);
                      }}
                      className={`reviewer-popover-item w-full px-2.5 py-1.5 rounded-xl text-[12px] flex items-center justify-between cursor-pointer transition-colors ${
                        isSel
                          ? 'bg-black/5 dark:bg-white/10 font-semibold'
                          : 'hover:bg-black/5 dark:hover:bg-white/5'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: spec.hex }}
                        />
                        <span>{t(`flagLabel_${fNum}` as any)}</span>
                      </div>
                      <span className="text-[10px] font-mono text-[var(--text-secondary)] inline-flex items-center">
                        {isSel ? <CheckIcon className="w-3 h-3 text-[var(--brand-text)]" strokeWidth={2.6} /> : fNum}
                      </span>
                    </button>
                  );
                })}
                {activeFlagNum > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      appActions.setCurrentReviewCardFlag(0, false);
                      closePopoverEl(flagPopoverRef.current);
                      setFlagPopoverOpen(false);
                    }}
                    className="reviewer-popover-item w-full px-2.5 py-1.5 rounded-xl text-[11px] text-[var(--text-secondary)] hover:text-[var(--status-danger-text)] flex items-center justify-between cursor-pointer border-t border-black/5 dark:border-white/5 mt-1 pt-1.5"
                  >
                    <span>{t('flagNone')}</span>
                    <span className="font-mono text-[10px]">0</span>
                  </button>
                )}
              </div>

              <div
                id={displayPopoverId}
                ref={displayPopoverRef}
                popover="auto"
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onToggle={(e) => {
                  const el = e.currentTarget;
                  const open =
                    (e.nativeEvent as unknown as { newState?: string }).newState === 'open' ||
                    Boolean(el.matches?.(':popover-open'));
                  setDisplayPopoverOpen(open);
                  if (open) {
                    requestAnimationFrame(() => syncPopoverFallbackPosition(el, displayAnchorRef.current));
                  }
                }}
                style={{ ['positionAnchor' as string]: '--reviewer-display-anchor' }}
                className={`reviewer-popover z-50 w-[300px] rounded-2xl border p-3.5 ${
                  isDark
                    ? 'bg-[#181922] border-[#2E303E] text-[#F2F3F7] shadow-2xl'
                    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] shadow-[0_18px_42px_-10px_rgba(20,24,32,0.16),0_4px_12px_-2px_rgba(20,24,32,0.06)]'
                }`}
              >
                <div className="flex flex-col gap-3">
                {(() => {
                  const isCustomDisplay =
                    reviewContentScale !== 100 ||
                    reviewStageWidth !== 'auto' ||
                    reviewFontFamily !== 'default' ||
                    reviewLineHeight !== 'normal' ||
                    reviewTextAlign !== 'auto';
                  const isCompatEnabled = compatMode;
                  const fontFamilyOptions: Array<{
                    value: ReviewFontFamily;
                    labelKey: any;
                  }> = [
                    { value: 'default', labelKey: 'reviewFontDefault' },
                    { value: 'sans', labelKey: 'reviewFontSans' },
                    { value: 'serif', labelKey: 'reviewFontSerif' },
                    { value: 'mono', labelKey: 'reviewFontMono' },
                  ];
                  const lineHeightOptions: Array<{
                    value: ReviewLineHeight;
                    labelKey: any;
                  }> = [
                    { value: 'compact', labelKey: 'reviewLineHeightCompact' },
                    { value: 'normal', labelKey: 'reviewLineHeightNormal' },
                    { value: 'relaxed', labelKey: 'reviewLineHeightRelaxed' },
                  ];
                  const textAlignOptions: Array<{
                    value: ReviewTextAlign;
                    labelKey: any;
                  }> = [
                    { value: 'auto', labelKey: 'reviewTextAlignAuto' },
                    { value: 'left', labelKey: 'reviewTextAlignLeft' },
                    { value: 'center', labelKey: 'reviewTextAlignCenter' },
                  ];
                  const stageWidthOptions: Array<{
                    value: ReviewStageWidth;
                    labelKey: any;
                  }> = [
                    { value: 'auto', labelKey: 'reviewWidthAuto' },
                    { value: 'standard', labelKey: 'reviewWidthStandard' },
                    { value: 'wide', labelKey: 'reviewWidthWide' },
                    { value: 'full', labelKey: 'reviewWidthFull' },
                  ];
                  const dockPositionOptions: Array<{
                    value: ReviewDockPosition;
                    labelKey: any;
                  }> = [
                    { value: 'bottom', labelKey: 'reviewDockPositionBottom' },
                    { value: 'side', labelKey: 'reviewDockPositionSide' },
                  ];

                  return (
                    <>
                      {/* Compact Header + Contextual Reset (Fixed h-9 box prevents shift) */}
                      <div
                        className={`flex items-center justify-between gap-2 h-9 pb-3 border-b ${
                          isDark ? 'border-white/[0.08]' : 'border-[var(--border-subtle)]'
                        }`}
                      >
                        <span className="text-[12px] font-semibold tracking-tight text-[var(--text-primary)]">
                          {t('reviewDisplayBtn')}
                        </span>
                        {isCustomDisplay && (
                          <Tooltip
                            variant="compact"
                            content={t('reviewResetDefaultBtn')}
                            shortcut="Cmd Shift 0"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                appActions.updatePreferences({
                                  reviewContentScale: 100,
                                  reviewStageWidth: 'auto',
                                  reviewFontFamily: 'default',
                                  reviewLineHeight: 'normal',
                                  reviewTextAlign: 'auto',
                                })
                              }
                              aria-label={t('reviewResetDefaultBtn')}
                              className="reviewer-popover-item inline-flex items-center gap-1 h-6 px-2 rounded-lg text-[11px] font-medium text-[var(--brand-text)] bg-[var(--brand-soft)] hover:brightness-95 dark:hover:brightness-110 cursor-pointer transition-colors"
                            >
                              <svg
                                className="w-3 h-3 shrink-0"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                              </svg>
                              <span>{t('reviewResetDefaultBtn')}</span>
                            </button>
                          </Tooltip>
                        )}
                      </div>

                      {/* Content Scale Unified Segmented Stepper */}
                      <div className="flex flex-col gap-1.5">
                        <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                          {t('reviewScaleTitle')}
                        </div>
                        <div
                          role="group"
                          aria-label={t('reviewScaleTitle')}
                          className="reviewer-scale-stepper grid grid-cols-3 h-9 rounded-xl border overflow-hidden"
                        >
                          <Tooltip
                            variant="compact"
                            content={t('decreaseFontSizeBtn')}
                            shortcut="Cmd -"
                            triggerClassName="flex w-full h-full"
                          >
                            <button
                              type="button"
                              onClick={() => stepReviewScale(-1)}
                              disabled={resolvedScaleIdx <= 0}
                              aria-label={t('decreaseFontSizeBtn')}
                              className="reviewer-popover-item reviewer-scale-segment w-full h-full text-[13px] font-semibold flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <span aria-hidden="true">A−</span>
                            </button>
                          </Tooltip>
                          <Tooltip
                            variant="compact"
                            content={t('reviewResetDefaultBtn')}
                            shortcut="Cmd Shift 0"
                            disabled={reviewContentScale === 100}
                            triggerClassName="flex w-full h-full"
                          >
                            <button
                              type="button"
                              disabled={reviewContentScale === 100}
                              data-customized={reviewContentScale !== 100 ? 'true' : 'false'}
                              onClick={() => appActions.updatePreferences({ reviewContentScale: 100 })}
                              aria-label={
                                reviewContentScale === 100
                                  ? `${t('reviewScaleTitle')}: ${reviewContentScale}%`
                                  : `${t('reviewResetDefaultBtn')} (${reviewContentScale}%)`
                              }
                              className={`reviewer-popover-item reviewer-scale-segment w-full h-full font-mono tabular-nums text-[12.5px] font-semibold flex items-center justify-center ${
                                reviewContentScale === 100
                                  ? 'cursor-default'
                                  : 'cursor-pointer'
                              }`}
                            >
                              {reviewContentScale}%
                            </button>
                          </Tooltip>
                          <Tooltip
                            variant="compact"
                            content={t('increaseFontSizeBtn')}
                            shortcut="Cmd +"
                            triggerClassName="flex w-full h-full"
                          >
                            <button
                              type="button"
                              onClick={() => stepReviewScale(1)}
                              disabled={resolvedScaleIdx >= REVIEW_CONTENT_SCALES.length - 1}
                              aria-label={t('increaseFontSizeBtn')}
                              className="reviewer-popover-item reviewer-scale-segment w-full h-full text-[13px] font-semibold flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                            >
                              <span aria-hidden="true">A+</span>
                            </button>
                          </Tooltip>
                        </div>
                      </div>

                      {/* Card Font Family */}
                      <fieldset className="reviewer-width-fieldset">
                        <legend className="text-[11px] font-medium text-[var(--text-secondary)] p-0 mb-1.5">
                          {t('reviewFontFamilyTitle')}
                        </legend>
                        <div className="grid grid-cols-4 gap-1 rounded-xl p-0.5 bg-[var(--bg-subtle)]">
                          {fontFamilyOptions.map((opt) => {
                            const active = reviewFontFamily === opt.value;
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  appActions.updatePreferences({ reviewFontFamily: opt.value })
                                }
                                style={{ fontFamily: resolveReviewFontFamilyCss(opt.value) }}
                                className={`reviewer-popover-item rounded-lg py-1.5 px-1 text-[11px] font-medium truncate cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[var(--bg-card)] text-[var(--brand-text)] shadow-xs'
                                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {t(opt.labelKey)}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>

                      {/* Line Height & Text Alignment Side-by-Side */}
                      <div className="grid grid-cols-2 gap-2">
                        <fieldset className="reviewer-width-fieldset min-w-0">
                          <legend className="text-[11px] font-medium text-[var(--text-secondary)] p-0 mb-1.5">
                            {t('reviewLineHeightTitle')}
                          </legend>
                          <div className="grid grid-cols-3 gap-0.5 rounded-xl p-0.5 bg-[var(--bg-subtle)]">
                            {lineHeightOptions.map((opt) => {
                              const active = reviewLineHeight === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    appActions.updatePreferences({ reviewLineHeight: opt.value })
                                  }
                                  className={`reviewer-popover-item rounded-lg py-1.5 px-0.5 text-[10.5px] font-medium truncate cursor-pointer transition-colors ${
                                    active
                                      ? 'bg-[var(--bg-card)] text-[var(--brand-text)] shadow-xs'
                                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {t(opt.labelKey)}
                                </button>
                              );
                            })}
                          </div>
                        </fieldset>

                        <fieldset className="reviewer-width-fieldset min-w-0">
                          <legend className="text-[11px] font-medium text-[var(--text-secondary)] p-0 mb-1.5">
                            {t('reviewTextAlignTitle')}
                          </legend>
                          <div className="grid grid-cols-3 gap-0.5 rounded-xl p-0.5 bg-[var(--bg-subtle)]">
                            {textAlignOptions.map((opt) => {
                              const active = reviewTextAlign === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() =>
                                    appActions.updatePreferences({ reviewTextAlign: opt.value })
                                  }
                                  className={`reviewer-popover-item rounded-lg py-1.5 px-0.5 text-[10.5px] font-medium truncate cursor-pointer transition-colors ${
                                    active
                                      ? 'bg-[var(--bg-card)] text-[var(--brand-text)] shadow-xs'
                                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                  }`}
                                >
                                  {t(opt.labelKey)}
                                </button>
                              );
                            })}
                          </div>
                        </fieldset>
                      </div>

                      {/* Card Paper Surface Swatch Bar */}
                      <fieldset className="reviewer-width-fieldset">
                        <legend className="text-[11px] font-medium text-[var(--text-secondary)] p-0 mb-1.5">
                          {t('reviewCardPaperTitle')}
                        </legend>
                        <div className="grid grid-cols-4 gap-1 rounded-xl p-0.5 bg-[var(--bg-subtle)]">
                          {CARD_PAPER_STYLES.map((styleId: CardPaperStyle) => {
                            const active = cardPaperStyle === styleId;
                            const pal = getCardPaperPalette(accentColor, isDark, styleId);
                            const isTextured = styleId === 'note' || styleId === 'cotton';
                            const labelKey =
                              styleId === 'note'
                                ? 'cardPaperNoteShort'
                                : styleId === 'cotton'
                                ? 'cardPaperCottonShort'
                                : styleId === 'grid'
                                ? 'cardPaperGridShort'
                                : 'cardPaperCleanShort';
                            return (
                              <button
                                key={styleId}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  appActions.updatePreferences({ cardPaperStyle: styleId })
                                }
                                className={`reviewer-popover-item flex items-center justify-center gap-1 rounded-lg py-1.5 px-1 text-[10.5px] font-medium truncate cursor-pointer transition-colors ${
                                  active
                                    ? 'bg-[var(--bg-card)] text-[var(--brand-text)] shadow-xs'
                                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`h-3.5 w-3.5 shrink-0 rounded-[4px] border ${
                                    isTextured ? pal.surfaceClass : ''
                                  }`}
                                  style={
                                    styleId === 'grid'
                                      ? {
                                          backgroundColor: pal.topBg,
                                          borderColor: pal.topBorder,
                                          backgroundImage: isDark
                                            ? 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.34) 0.7px, transparent 0)'
                                            : 'radial-gradient(circle at 1px 1px, rgba(124,110,90,0.40) 0.7px, transparent 0)',
                                          backgroundSize: '5px 5px',
                                          backgroundPosition: '2px 2px',
                                        }
                                      : {
                                          backgroundColor: pal.topBg,
                                          borderColor: pal.topBorder,
                                          ...(isTextured ? { backgroundSize: '84px 84px' } : {}),
                                        }
                                  }
                                />
                                <span className="truncate">{t(labelKey)}</span>
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>

                      {/* Card Stage Width Semantic Radio Tiles */}
                      <fieldset className="reviewer-width-fieldset">
                        <legend className="text-[11px] font-medium text-[var(--text-secondary)] p-0 mb-1.5">
                          {t('reviewWidthTitle')}
                        </legend>
                        <div className="grid grid-cols-2 gap-1.5">
                          {stageWidthOptions.map((opt) => {
                            const active = reviewStageWidth === opt.value;
                            return (
                              <label
                                key={opt.value}
                                data-selected={active ? 'true' : 'false'}
                                className="reviewer-width-card px-2.5 py-2 rounded-xl border text-start cursor-pointer flex items-center gap-2 select-none"
                              >
                                <input
                                  type="radio"
                                  name="reviewer-stage-width"
                                  value={opt.value}
                                  checked={active}
                                  onChange={() =>
                                    appActions.updatePreferences({ reviewStageWidth: opt.value })
                                  }
                                  className="sr-only"
                                />
                                <ReviewerWidthGlyph mode={opt.value} active={active} />
                                <span className="text-[11.5px] leading-tight truncate min-w-0 flex-1">
                                  {t(opt.labelKey)}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      {/* Control Bar Position Semantic Radio Tiles */}
                      <fieldset className="reviewer-width-fieldset">
                        <legend className="text-[11px] font-medium text-[var(--text-secondary)] p-0 mb-1.5">
                          {t('reviewDockPositionTitle')}
                        </legend>
                        <div className="grid grid-cols-2 gap-1.5">
                          {dockPositionOptions.map((opt) => {
                            const active = reviewDockPosition === opt.value;
                            return (
                              <label
                                key={opt.value}
                                data-selected={active ? 'true' : 'false'}
                                className="reviewer-width-card px-2.5 py-2 rounded-xl border text-start cursor-pointer flex items-center gap-2 select-none"
                              >
                                <input
                                  type="radio"
                                  name="reviewer-dock-position"
                                  value={opt.value}
                                  checked={active}
                                  onChange={() => {
                                    closePopoverEl(displayPopoverRef.current);
                                    setDisplayPopoverOpen(false);
                                    appActions.updatePreferences({ reviewDockPosition: opt.value });
                                  }}
                                  className="sr-only"
                                />
                                <ReviewerDockPositionGlyph mode={opt.value} active={active} />
                                <span className="text-[11.5px] leading-tight truncate min-w-0 flex-1">
                                  {t(opt.labelKey)}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      {/* Global Compat Mode (Sandboxed Native Rendering) — Native/Accessible Switch */}
                      {(currentCard.sandboxFrontHtml ||
                        currentCard.sandboxBackHtml ||
                        currentCard.notetypeId) && (
                        <div
                          className={`pt-3 border-t flex items-center justify-between gap-3 ${
                            isDark ? 'border-white/[0.08]' : 'border-[var(--border-subtle)]'
                          }`}
                        >
                          <label
                            htmlFor={compatSwitchId}
                            className="min-w-0 flex-1 cursor-pointer select-none space-y-0.5"
                          >
                            <span className="block text-[12px] font-medium text-[var(--text-primary)] leading-snug truncate">
                              {t('compatMode')}
                            </span>
                            <span className="block text-[10.5px] text-[var(--text-muted)] leading-snug">
                              {t('compatModeSub')}
                            </span>
                          </label>
                          <input
                            id={compatSwitchId}
                            type="checkbox"
                            checked={isCompatEnabled}
                            onChange={() => appActions.toggleCompatMode()}
                            {...({ switch: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                            {...(supportsNativeSwitch
                              ? {}
                              : { role: 'switch', 'aria-checked': isCompatEnabled })}
                            data-switch-fallback={supportsNativeSwitch ? 'false' : 'true'}
                            className="anki-switch anki-switch-sm shrink-0"
                          />
                        </div>
                      )}
                      {!isCompatEnabled && isNoteTypeSandboxed && currentCard.notetypeId && (
                        <div
                          className={`pt-2.5 border-t flex items-center justify-between gap-3 ${
                            isDark ? 'border-white/[0.06]' : 'border-[var(--border-subtle)]/70'
                          }`}
                        >
                          <span className="min-w-0 flex-1 text-[11.5px] font-medium text-[var(--text-secondary)] truncate">
                            {t('compatModeThisTemplate')}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void appActions.toggleNoteTypeSandbox(
                                String(currentCard.notetypeId),
                                false
                              )
                            }
                            className="btn-ghost !h-7 !px-2.5 !text-[11px] text-[var(--brand-text)] shrink-0"
                          >
                            {t('cancel')}
                          </button>
                        </div>
                      )}
                    </>
                  );
                })()}
                </div>
              </div>
    </>
  );

  const renderProgressBar = (compact = false) => (
    <ReviewerProgressBar
      value={completedBarValue}
      max={totalSessionCards}
      progressPct={progressPct}
      completedCount={sessionStudiedCount}
      totalSessionCards={totalSessionCards}
      color={brandHex}
      milestones={milestoneSnapshot.milestones}
      showMilestones={milestonesEnabled}
      showCocoRunner={hasIllustrationPack(accentColor, showIllustrations)}
      compact={compact}
      justReachedPercent={justReachedMilestone}
      whisperPercent={
        sessionCrossedDay || scratchpadOpen || isSessionComplete ? null : whisperMilestone
      }
      t={t}
    />
  );

  const bottomHeaderNode = (
      <header
        onMouseDown={startWindowDrag}
        onDoubleClick={handleWindowDoubleClick}
        className={`reviewer-header relative z-20 ${
          isMac ? 'ps-[82px] pe-7' : 'px-7'
        } flex items-center justify-between gap-4 border-b select-none cursor-default ${
          isDark ? 'border-white/[0.05]' : 'border-[var(--border-subtle)]'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          {renderBackButton(false)}
          <div className="min-w-0">
            <div className="text-[14px] font-semibold tracking-tight flex items-center gap-2 flex-wrap">
              <span className="truncate">{inlineEditing ? t('editCardTitle') : currentCard.deckName}</span>
              {!inlineEditing && scratchpadOpen ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--brand-soft)] text-[var(--brand-text)] shrink-0">
                  {t('scratchpadBadge')}
                </span>
              ) : (
                renderSessionBadges()
              )}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 tabular-nums truncate">
              {inlineEditing
                ? `${currentCard.deckName} · ${currentCard.noteTypeName || 'Basic'}`
                : progressLineText}
            </div>
          </div>
        </div>

        {/* Top-Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {inlineEditing ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => {
                  setFieldsDraft({ ...originalFieldsDraft });
                  appActions.exitInlineEdit();
                }}
                className={`reviewer-toolbar-btn h-8 px-3.5 rounded-xl border text-[12px] font-medium transition-colors cursor-pointer ${
                  isDark
                    ? 'border-[#3A3A46] text-[var(--text-secondary)] hover:text-white hover:bg-white/5'
                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-black hover:bg-black/5'
                }`}
              >
                {t('cancel')}
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => {
                  commitInlineChanges();
                  appActions.exitInlineEdit();
                }}
                style={{ backgroundColor: brandHex }}
                className={`reviewer-toolbar-btn reviewer-cta-btn--solid h-8 px-4 rounded-xl text-[12px] font-semibold text-white shadow-xs transition-[background-color,border-color,color,box-shadow,transform,opacity] cursor-pointer ${
                  hasDraftChanges
                    ? 'hover:opacity-95 motion-safe:active:scale-[0.975]'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                {t('saveChangesBtn')}
              </button>
            </div>
          ) : scratchpadOpen ? (
            <ScratchpadToolbar
              tool={scratchpadTool}
              colorId={scratchpadColor}
              sizeId={scratchpadSize}
              canUndo={scratchpadHistory.past.length > 0}
              canRedo={scratchpadHistory.future.length > 0}
              hasStrokes={scratchpadHistory.present.length > 0}
              isDark={isDark}
              brandHex={brandHex}
              onSelectTool={setScratchpadTool}
              onSelectColor={setScratchpadColor}
              onSelectSize={setScratchpadSize}
              onUndo={handleScratchpadUndo}
              onRedo={handleScratchpadRedo}
              onClear={handleScratchpadClear}
              onClose={() => setScratchpadOpen(false)}
              t={t}
            />
          ) : (
            <>
              <div
                ref={toolbarRef}
                role="toolbar"
                aria-label={t('moreCardActions')}
                onKeyDown={handleToolbarKeyDown}
                onFocus={handleToolbarFocus}
                className="reviewer-toolbar"
                {...({ focusgroup: 'toolbar wrap' } as Record<string, unknown>)}
              >
                {/* Group 1: Card Audio & Flag Actions */}
                <div role="group" aria-label={t('reviewAudioQuickBtn')} className="reviewer-toolbar-group">
                  {manualAudioFiles.length > 0 ? (
                    <div
                      className={`reviewer-toolbar-split h-8 rounded-lg border inline-flex items-stretch overflow-hidden transition-colors ${
                        playingAudioFile || audioPopoverOpen
                          ? isDark
                            ? 'bg-[#17181E] border-[var(--brand-border)]'
                            : 'bg-white border-[var(--brand-border)] shadow-2xs'
                          : isDark
                          ? 'bg-[#17181E] border-white/[0.08]'
                          : 'bg-[var(--bg-card)] border-[var(--border-subtle)] shadow-2xs'
                      }`}
                    >
                      <Tooltip variant="compact" content={t('readAloud')} shortcut="R" side="bottom">
                        <button
                          type="button"
                          data-toolbar-item="true"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={() => appActions.playAudio(manualAudioFiles)}
                          className={`reviewer-toolbar-btn h-full px-2.5 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                            playingAudioFile
                              ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                              : isDark
                              ? 'text-[var(--text-secondary)] hover:text-white hover:bg-white/[0.05]'
                              : 'text-[var(--text-secondary)] hover:text-[#1D1D1F] hover:bg-black/[0.03]'
                          }`}
                        >
                          <svg
                            className="w-3.5 h-3.5 opacity-85 shrink-0"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                          </svg>
                          <span>{t('readAloud')}</span>
                          {showShortcutHints && <kbd className="text-[10px] opacity-70 font-mono">R</kbd>}
                        </button>
                      </Tooltip>

                      <span
                        aria-hidden="true"
                        className={`w-px self-stretch shrink-0 transition-colors ${
                          playingAudioFile || audioPopoverOpen
                            ? 'bg-[var(--brand-border)]'
                            : isDark
                            ? 'bg-white/[0.08]'
                            : 'bg-[var(--border-subtle)]'
                        }`}
                      />

                      <Tooltip
                        variant="compact"
                        content={t('reviewAudioQuickBtn')}
                        side="bottom"
                        disabled={audioPopoverOpen}
                      >
                        <button
                          ref={audioAnchorRef}
                          type="button"
                          data-toolbar-item="true"
                          onMouseDown={(e) => e.stopPropagation()}
                          popoverTarget={audioPopoverId}
                          aria-label={t('reviewAudioQuickBtn')}
                          aria-expanded={audioPopoverOpen}
                          style={{ ['anchorName' as string]: '--reviewer-audio-anchor' }}
                          className={`reviewer-toolbar-btn h-full px-2 flex items-center justify-center cursor-pointer transition-colors ${
                            audioPopoverOpen
                              ? 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                              : isDark
                              ? 'text-[var(--text-secondary)] hover:text-white hover:bg-white/[0.05]'
                              : 'text-[var(--text-secondary)] hover:text-[#1D1D1F] hover:bg-black/[0.03]'
                          }`}
                        >
                          <svg
                            className={`w-3.5 h-3.5 shrink-0 transition-opacity ${
                              autoPlayFrontAudio || autoPlayBackAudio || reviewFeedbackSound || audioPopoverOpen
                                ? 'opacity-90'
                                : 'opacity-55'
                            }`}
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <circle cx="12" cy="12" r="3" />
                            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
                          </svg>
                        </button>
                      </Tooltip>
                    </div>
                  ) : (
                    <Tooltip
                      variant="compact"
                      content={t('reviewAudioQuickBtn')}
                      side="bottom"
                      disabled={audioPopoverOpen}
                    >
                      <button
                        ref={audioAnchorRef}
                        type="button"
                        data-toolbar-item="true"
                        onMouseDown={(e) => e.stopPropagation()}
                        popoverTarget={audioPopoverId}
                        aria-label={t('reviewAudioQuickBtn')}
                        aria-expanded={audioPopoverOpen}
                        style={{ ['anchorName' as string]: '--reviewer-audio-anchor' }}
                        className={`reviewer-toolbar-btn h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                          audioPopoverOpen
                            ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)]'
                            : headerBtnSurface
                        }`}
                      >
                        <svg
                          className="w-3.5 h-3.5 shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                          {autoPlayFrontAudio || autoPlayBackAudio || reviewFeedbackSound ? (
                            <>
                              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                            </>
                          ) : (
                            <path
                              d="M15.54 8.46a5 5 0 0 1 0 7.07"
                              className="opacity-40"
                              strokeDasharray="2 2"
                            />
                          )}
                        </svg>
                      </button>
                    </Tooltip>
                  )}

                  {/* 7-Color Flag Quick Picker Trigger */}
                  <Tooltip
                    variant="compact"
                    content={t('flagFilterLabel')}
                    shortcut="Cmd 1-7"
                    side="bottom"
                    disabled={flagPopoverOpen}
                  >
                    <button
                      ref={flagAnchorRef}
                      type="button"
                      data-toolbar-item="true"
                      onMouseDown={(e) => e.stopPropagation()}
                      popoverTarget={flagPopoverId}
                      aria-label={
                        activeFlagSpec
                          ? `${t('flagFilterLabel')}: ${t(`flagLabel_${activeFlagNum}` as any)}`
                          : t('flagFilterLabel')
                      }
                      aria-expanded={flagPopoverOpen}
                      style={{
                        ...(activeFlagSpec
                          ? {
                              backgroundColor: activeFlagSpec.bgSoft,
                              borderColor: activeFlagSpec.borderHex,
                              color: activeFlagSpec.hex,
                            }
                          : undefined),
                        ['anchorName' as string]: '--reviewer-flag-anchor',
                      }}
                      className={`reviewer-toolbar-btn h-8 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                        activeFlagSpec ? '' : headerBtnSurface
                      }`}
                    >
                      <svg
                        className="w-3.5 h-3.5 shrink-0"
                        viewBox="0 0 24 24"
                        fill={activeFlagSpec ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                        <line x1="4" y1="22" x2="4" y2="15" />
                      </svg>
                      {activeFlagSpec && (
                        <span>{t(`flagShort_${activeFlagNum}` as any)}</span>
                      )}
                    </button>
                  </Tooltip>
                </div>

                <span
                  role="separator"
                  aria-orientation="vertical"
                  className={`h-4 w-0 border-s mx-0.5 shrink-0 ${
                    isDark ? 'border-white/[0.12]' : 'border-[var(--border-subtle)]'
                  }`}
                />

                {/* Group 2: Display (Aa + Compat Switch), Edit, Card Info */}
                <div role="group" aria-label={t('reviewDisplayBtn')} className="reviewer-toolbar-group">
                  <Tooltip
                    variant="compact"
                    content={t('reviewDisplayBtn')}
                    side="bottom"
                    disabled={displayPopoverOpen}
                  >
                    <button
                      ref={displayAnchorRef}
                      type="button"
                      data-toolbar-item="true"
                      onMouseDown={(e) => e.stopPropagation()}
                      popoverTarget={displayPopoverId}
                      aria-label={t('reviewDisplayBtn')}
                      aria-expanded={displayPopoverOpen}
                      style={{ ['anchorName' as string]: '--reviewer-display-anchor' }}
                      className={`reviewer-toolbar-btn h-8 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                        displayPopoverOpen ||
                        reviewContentScale !== 100 ||
                        reviewStageWidth !== 'auto' ||
                        reviewFontFamily !== 'default' ||
                        reviewLineHeight !== 'normal' ||
                        reviewTextAlign !== 'auto' ||
                        compatMode
                          ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)]'
                          : headerBtnSurface
                      }`}
                    >
                      <span className="font-bold tracking-tight text-[12px]">Aa</span>
                      {reviewContentScale !== 100 && (
                        <span className="font-mono text-[10px] opacity-90">{reviewContentScale}%</span>
                      )}
                    </button>
                  </Tooltip>

                  <Tooltip variant="compact" content={t('scratchpadTitle')} shortcut="Cmd D" side="bottom">
                    <button
                      type="button"
                      data-toolbar-item="true"
                      data-guide-anchor="reviewer.scratchpadBtn"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={toggleScratchpad}
                      aria-label={t('scratchpadTitle')}
                      aria-pressed={scratchpadOpen}
                      className={`reviewer-toolbar-btn w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors relative ${headerBtnSurface}`}
                    >
                      <ScratchpadIcon />
                      {scratchpadHistory.present.length > 0 && (
                        <span
                          className="absolute top-1 end-1 w-1.5 h-1.5 rounded-full bg-[var(--brand)]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </Tooltip>

                  <Tooltip variant="compact" content={t('editCardTitle')} shortcut="E" side="bottom">
                    <button
                      type="button"
                      data-toolbar-item="true"
                      data-guide-anchor="reviewer.editBtn"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        if (currentCard) appActions.openCardEditor(currentCard);
                      }}
                      aria-label={t('editCardTitle')}
                      className={`reviewer-toolbar-btn w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${headerBtnSurface}`}
                    >
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                    </button>
                  </Tooltip>

                  <Tooltip variant="compact" content={t('cardInfoTitle')} shortcut="Cmd I" side="bottom">
                    <button
                      type="button"
                      data-toolbar-item="true"
                      data-guide-anchor="reviewer.moreMenuBtn"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() => setAppState((prev) => ({ inspectorOpen: !prev.inspectorOpen }))}
                      aria-label={t('cardInfoTitle')}
                      aria-expanded={inspectorOpen}
                      className={`reviewer-toolbar-btn w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                        inspectorOpen
                          ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)]'
                          : headerBtnSurface
                      }`}
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.6" />
                        <circle cx="12" cy="12" r="1.6" />
                        <circle cx="19" cy="12" r="1.6" />
                      </svg>
                    </button>
                  </Tooltip>
                </div>
              </div>

              {popoversNode}
            </>
          )}
        </div>

        {renderProgressBar(false)}
      </header>
  );

  const isSideStageTopDragTarget = (e: React.MouseEvent<HTMLDivElement>): boolean => {
    if (!isSideDock) return false;
    if (isNonDragTarget(e.target) || getClosestFromTarget(e.target, '.reviewer-card-shell')) {
      return false;
    }
    const stageEl = e.currentTarget;
    const rect = stageEl.getBoundingClientRect();
    if (e.clientY - rect.top > 44) return false;
    const scrollbarWidth = Math.max(0, rect.width - stageEl.clientWidth);
    if (scrollbarWidth > 0) {
      const isRtlDir =
        typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
      const hitScrollbar = isRtlDir
        ? e.clientX < rect.left + scrollbarWidth
        : e.clientX >= rect.left + stageEl.clientWidth;
      if (hitScrollbar) return false;
    }
    return true;
  };

  const cardStageMainNode = (
        <main className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
          {sessionCrossedDay && (
            <div
              role="status"
              className={`relative z-20 mx-auto mt-2.5 px-3.5 py-1.5 rounded-full border flex items-center gap-3 text-[12px] shadow-sm ${
                isDark
                  ? 'bg-[#1D1F28] border-white/10 text-[#EAEAF0]'
                  : 'bg-white border-[var(--border-subtle)] text-[#2C2C2E]'
              }`}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: brandHex }}
              />
              <span className="leading-snug">{t('reviewerDayRolloverBanner')}</span>
              <button
                type="button"
                onClick={() => appActions.syncPendingDayRolloverQueue()}
                style={{ color: 'var(--brand-text)' }}
                className="font-semibold hover:underline cursor-pointer shrink-0"
              >
                {t('reviewerDayRolloverSyncNow')}
              </button>
            </div>
          )}
          <ReviewerCornerDecor
            accentColor={accentColor}
            isDark={isDark}
            inspectorOpen={inspectorOpen}
            scratchpadOpen={scratchpadOpen}
            milestoneSignal={milestonesEnabled ? cocoMilestoneSignal : null}
            activityKey={`${cardInstanceKey}:${isCardFlipped ? 1 : 0}`}
          />
          <div
            ref={pullPillRef}
            role="status"
            aria-hidden="true"
            data-visible="false"
            data-ready="false"
            className="reviewer-pull-flip-pill"
          >
            <ChevronDownIcon className="w-3.5 h-3.5 reviewer-pull-flip-icon" />
            <span>{t('showAnswerBtn')}</span>
          </div>
      {/* Scrollable Center Pane for Flashcard */}
          {showPaperStack && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0"
              style={{
                color: stackSlots.current.ambientGlow,
                background:
                  'radial-gradient(ellipse 72% 58% at 50% 48%, currentColor 0%, transparent 72%)',
              }}
            />
          )}
          <div
            ref={stageScrollRef}
            data-shifted={isSideDock ? 'false' : inspectorOpen ? 'true' : 'false'}
            data-mac={isSideDock ? (isMac ? 'true' : 'false') : undefined}
            data-stage-width={isSideDock ? reviewStageWidth : undefined}
            onMouseDown={
              isSideDock
                ? (e) => {
                    if (isSideStageTopDragTarget(e)) startWindowDrag(e);
                  }
                : undefined
            }
            onDoubleClick={
              isSideDock
                ? (e) => {
                    if (isSideStageTopDragTarget(e)) handleWindowDoubleClick(e);
                  }
                : undefined
            }
            className={`reviewer-stage-shift reviewer-gesture-stage relative z-10 flex-1 overflow-y-auto overflow-x-hidden px-6 ${
              isSideDock
                ? 'reviewer-side-stage'
                : isSandboxCard || isStageWidened
                ? 'py-3'
                : 'py-4'
            } flex flex-col items-center ${
              !isSideDock && inspectorOpen ? 'ltr:-translate-x-28 rtl:translate-x-28' : ''
            }`}
          >
            <div
              style={
                {
                  '--reviewer-img-max-h': `${inlineImgMaxHeightPx}px`,
                  '--reviewer-io-max-h': `${inlineIoMaxHeightPx}px`,
                } as React.CSSProperties
              }
              className={`my-auto flex flex-col items-center w-full relative transition-[max-width] duration-200 ${stageMaxWidthClass}`}
            >
              {/* Floating Flashcard — Strict Light/Dark Adaptation + Stationery Paper Stack + Trackpad Swipe */}
              {showPaperStack && remainingStackCount > 2 && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 rounded-[22px] border ${stackSlots.surfaceClass}`}
                  style={{
                    backgroundColor: stackSlots.afterNext.bg,
                    borderColor: stackSlots.afterNext.border,
                    boxShadow: stackSlots.underShadow,
                    transform: formatStackTransform(stackPoses.layer2),
                    transformOrigin: '50% 50%',
                    zIndex: 1,
                  }}
                />
              )}
              {showPaperStack && remainingStackCount > 1 && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-0 rounded-[22px] border ${stackSlots.surfaceClass}`}
                  style={{
                    backgroundColor: stackSlots.next.bg,
                    borderColor: stackSlots.next.border,
                    boxShadow: stackSlots.underShadow,
                    transform: formatStackTransform(stackPoses.layer1),
                    transformOrigin: '50% 50%',
                    zIndex: 2,
                  }}
                />
              )}
              <div
                ref={cardShellRef}
                data-reviewer-swipe={swipingDir || 'none'}
                data-swipe-from-gesture={swipeFromGesture ? 'true' : 'false'}
                data-swipe-axis="idle"
                data-swipe-dir="none"
                data-swipe-threshold="false"
                onAnimationEnd={(e) => {
                  if (
                    e.target === e.currentTarget &&
                    (e.animationName === 'reviewer-card-stack-rise' ||
                      e.animationName === 'reviewer-card-stack-rise-alt')
                  ) {
                    settleCardEnterAnimation();
                  }
                }}
                onClick={handleCardMediaClick}
                onDoubleClick={(e) => {
                  if (inlineEditing || isTypingTarget(e.target)) {
                    return;
                  }
                  const target = e.target as HTMLElement | null;
                  if (
                    (target && target.tagName === 'IMG') ||
                    getClosestFromTarget(e.target, '.anki-io-wrap')
                  ) {
                    return;
                  }
                  if (currentCard) appActions.openCardEditor(currentCard);
                }}
                style={
                  {
                    ...(showPaperStack ? stackSlots.current.cssVars : undefined),
                    ...(showPaperStack
                      ? {
                          backgroundColor: stackSlots.current.bg,
                          borderColor: stackSlots.current.border,
                          boxShadow: stackSlots.topShadow,
                        }
                      : undefined),
                    ...(swipingDir && swipeFromGesture && gestureFlyPose
                      ? {
                          ['--swipe-from-x' as string]: `${gestureFlyPose.visualX.toFixed(1)}px`,
                          ['--swipe-from-y' as string]: `${gestureFlyPose.visualY.toFixed(1)}px`,
                          ['--swipe-from-rot' as string]: `${gestureFlyPose.rotationDeg.toFixed(2)}deg`,
                          ['--swipe-fly-dur' as string]: `${gestureFlyDurMs}ms`,
                        }
                      : undefined),
                  } as React.CSSProperties
                }
                className={`reviewer-card-shell w-full rounded-[22px] border z-10 ${
                  isSandboxCard
                    ? 'px-5 py-4 sm:px-6 sm:py-4'
                    : isStageWidened
                    ? 'px-6 py-5 sm:px-7 sm:py-5'
                    : 'px-6 py-5 sm:px-7 sm:py-6'
                } relative transition-[background-color,border-color,box-shadow] duration-[var(--dur-base)] shadow-sm ${
                  swipingDir === 'left'
                    ? 'reviewer-card-swipe-left'
                    : swipingDir === 'right'
                    ? 'reviewer-card-swipe-right'
                    : cardEnterClass
                } ${
                  showPaperStack
                    ? `${stackSlots.surfaceClass} text-[var(--text-primary)]`
                    : cardContainerSurface
                }`}
              >
                <div
                  ref={cardGlowGoodRef}
                  aria-hidden="true"
                  className={`reviewer-swipe-glow reviewer-swipe-glow--${rightSwipeVisual.tone}`}
                />
                <div
                  ref={cardGlowAgainRef}
                  aria-hidden="true"
                  className={`reviewer-swipe-glow reviewer-swipe-glow--${leftSwipeVisual.tone}`}
                />
                <div
                  ref={stampGoodRef}
                  aria-hidden="true"
                  data-stamp-side="left"
                  data-visible="false"
                  className={`reviewer-swipe-stamp reviewer-swipe-stamp--${rightSwipeVisual.tone}`}
                >
                  <span>{rightSwipeVisual.label}</span>
                  {rightSwipeVisual.prediction ? (
                    <span className="reviewer-swipe-stamp-ivl">{rightSwipeVisual.prediction}</span>
                  ) : null}
                </div>
                <div
                  ref={stampAgainRef}
                  aria-hidden="true"
                  data-stamp-side="right"
                  data-visible="false"
                  className={`reviewer-swipe-stamp reviewer-swipe-stamp--${leftSwipeVisual.tone}`}
                >
                  <span>{leftSwipeVisual.label}</span>
                  {leftSwipeVisual.prediction ? (
                    <span className="reviewer-swipe-stamp-ivl">{leftSwipeVisual.prediction}</span>
                  ) : null}
                </div>
            {inlineEditing ? (
              <div className="space-y-4">
                {orderedFieldKeys.map((fieldKey, idx) => {
                  const isFocused = fieldKey === activeFieldKey;
                  const val = fieldsDraft[fieldKey] ?? '';
                  const isPrimaryFront = idx === 0 && !isFocused;

                  if (isFocused) {
                    return (
                      <div
                        key={fieldKey}
                        className="rounded-xl border-2 border-[var(--brand)] bg-[var(--brand-surface)] p-4 space-y-2 relative"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-[var(--brand-text)]">
                            {t('editingFieldTag', { field: fieldKey })}
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => appendToActiveField('{{c1::...}}')}
                              className="text-[11px] text-[var(--brand-text)] hover:underline cursor-pointer"
                            >
                              {t('clozeShortcutBtn', {
                                key: formatShortcut('Cmd+Shift+C', platform),
                              })}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setAppState((prev) => ({ slashMenuOpen: !prev.slashMenuOpen }))
                              }
                              className="text-[11px] text-[var(--brand-text)] hover:underline cursor-pointer"
                            >
                              {t('slashInsertBtn')}
                            </button>
                          </div>
                        </div>
                        <input
                          ref={activeInputRef}
                          type="text"
                          value={val}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setFieldsDraft((prev) => ({ ...prev, [fieldKey]: nextVal }));
                            if (nextVal.endsWith('/')) {
                              setAppState({ slashMenuOpen: true });
                            }
                          }}
                          className="w-full bg-transparent text-[16px] font-medium focus:outline-none"
                        />
                      </div>
                    );
                  }

                  return (
                    <div
                      key={fieldKey}
                      role="button"
                      tabIndex={0}
                      aria-label={`${fieldKey}: ${t('clickToEdit')}`}
                      onClick={() => setActiveFieldKey(fieldKey)}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setActiveFieldKey(fieldKey);
                        }
                      }}
                      className="cursor-text group rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                    >
                      <div className="text-[11px] text-[var(--text-secondary)] mb-1 flex items-center justify-between">
                        <span>{fieldKey}</span>
                        <span className="text-[10px] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-[var(--dur-fast)] text-[var(--brand-text)]">
                          {t('clickToEdit')}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={val}
                        onFocus={() => setActiveFieldKey(fieldKey)}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setFieldsDraft((prev) => ({ ...prev, [fieldKey]: nextVal }));
                        }}
                        className={
                          isPrimaryFront
                            ? 'w-full bg-transparent text-[26px] font-bold tracking-tight focus:outline-none'
                            : 'w-full bg-transparent text-[13px] opacity-85 focus:outline-none border-b border-transparent hover:border-[#8E8E93]/30 pb-1'
                        }
                      />
                    </div>
                  );
                })}

                <div
                  className={`pt-3 border-t flex items-center justify-between text-[11px] text-[var(--text-secondary)] ${
                    isDark ? 'border-white/[0.06]' : 'border-[#ECECF2]'
                  }`}
                >
                  <span className={hasDraftChanges ? 'text-[var(--status-warning-text)] font-medium' : ''}>
                    {hasDraftChanges ? `● ${t('unsavedChangesBadge')}` : t('autoSaved')}
                  </span>
                  <span>
                    {formatShortcut('Cmd Enter', platform)} {t('saveChangesBtn')} · Esc {t('cancel')}
                  </span>
                </div>

                {slashMenuOpen && (
                  <div
                    className={`absolute start-20 -bottom-44 w-[240px] rounded-2xl border shadow-2xl p-2 z-40 ${
                      isDark
                        ? 'bg-[#1C1D24] border-white/[0.1] text-white'
                        : 'bg-white border-[#E5E5EA] text-[#1D1D1F]'
                    }`}
                  >
                    <div className="space-y-0.5 mt-0.5">
                      {slashItems.map((item, idx) => (
                        <button
                          key={item.id}
                          type="button"
                          onMouseEnter={() => setSelectedSlashIdx(idx)}
                          onClick={item.action}
                          className={`w-full px-3 py-2 rounded-xl text-[12px] flex items-center gap-3 cursor-pointer transition-colors ${
                            idx === selectedSlashIdx
                              ? 'bg-[var(--brand-soft)] text-[var(--brand-text)] font-medium'
                              : 'hover:bg-black/5 dark:hover:bg-white/5'
                          }`}
                        >
                          <span className="w-5 text-center font-mono text-[11px] text-[var(--brand-text)]">
                            {item.icon}
                          </span>
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div>
                {/* Top Card Meta */}
                <div
                  ref={cardHeaderMetaRef}
                  className={`flex items-center justify-between gap-2 ${
                    isSandboxCard ? 'mb-2.5' : isStageWidened ? 'mb-3.5' : 'mb-4'
                  }`}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`reviewer-badge-trim px-2.5 py-0.5 rounded-md text-[11px] font-medium ${
                        isCardFlipped
                          ? 'bg-[var(--status-success-soft)] text-[var(--status-success-text)]'
                          : 'bg-[var(--brand-soft)] text-[var(--brand-text)]'
                      }`}
                    >
                      {isCardFlipped ? t('answerSideBadge') : t('questionSideBadge')}
                    </span>

                    {activeFlagSpec && (
                      <Tooltip variant="compact" content={t('clearFlagBtn')} shortcut="Cmd+0">
                        <button
                          type="button"
                          onClick={() => appActions.setCurrentReviewCardFlag(0, false)}
                          aria-label={t('clearFlagBtn')}
                          style={{
                            backgroundColor: activeFlagSpec.bgSoft,
                            borderColor: activeFlagSpec.borderHex,
                            color: activeFlagSpec.hex,
                          }}
                          className="reviewer-badge-trim px-2 py-0.5 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: activeFlagSpec.hex }}
                          />
                          <span>{t(`flagShort_${activeFlagNum}` as any)}</span>
                        </button>
                      </Tooltip>
                    )}

                    {visibleAudioFiles.map((audioFile) => (
                        <button
                          key={audioFile}
                          onClick={(e) => {
                            e.stopPropagation();
                            appActions.playAudio(audioFile);
                          }}
                          className={`reviewer-badge-trim px-2.5 py-0.5 rounded-md text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                            playingAudioFile === audioFile
                              ? 'bg-[var(--brand)] text-white'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <svg className="w-3 h-3 opacity-80 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                          </svg>
                          <span>{t('pronounceBtn')}</span>
                        </button>
                      ))}
                  </div>

                  {currentCard.cardType === 'new' && (
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="reviewer-badge-trim px-2 py-0.5 rounded-md bg-[var(--status-warning-soft)] text-[var(--status-warning-text)] text-[11px] font-medium shrink-0 inline-flex items-center gap-1">
                        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)]" />
                        <span>{t('statusNew')}</span>
                      </span>
                    </div>
                  )}
                </div>

                {showCompatAutoPrompt && detectedCompatIssue && (
                  <div
                    role="status"
                    className="mb-4 rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[12px] bg-[var(--status-warning-soft)] border-[var(--status-warning)]/30 text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <svg
                        className="w-3.5 h-3.5 text-[var(--status-warning-text)] shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                        <path d="M12 9v4" />
                        <path d="M12 17h.01" />
                      </svg>
                      <span className="truncate">
                        {t(
                          detectedCompatIssue === 'interactive'
                            ? 'compatPromptReasonInteractive'
                            : detectedCompatIssue === 'broken_media' ||
                              detectedCompatIssue === 'empty_render' ||
                              detectedCompatIssue === 'raw_template'
                            ? 'compatPromptReasonBroken'
                            : 'compatPromptReasonScript'
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          appActions.trackFeature('compat_auto_prompt');
                          if (currentCard.notetypeId) {
                            void appActions.toggleNoteTypeSandbox(
                              String(currentCard.notetypeId),
                              true
                            );
                          } else {
                            appActions.toggleCompatMode(true);
                          }
                        }}
                        className="h-7 px-2.5 rounded-lg bg-[var(--brand)] text-white text-[11px] font-semibold cursor-pointer hover:opacity-95 transition-opacity whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                      >
                        {t('compatPromptEnableTemplateBtn')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          appActions.trackFeature('compat_auto_prompt');
                          appActions.toggleCompatMode(true);
                        }}
                        className="h-7 px-2 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                      >
                        {t('compatPromptEnableGlobalBtn')}
                      </button>
                      <Tooltip variant="compact" content={t('close')}>
                        <button
                          type="button"
                          aria-label={t('close')}
                          onClick={() =>
                            setDismissedCompatKeys((prev) =>
                              prev.includes(compatDismissKey) ? prev : [...prev, compatDismissKey]
                            )
                          }
                          className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1"
                        >
                          <CloseIcon className="w-3 h-3" />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                )}

                {isMcqCard && currentCard.mcq ? (
                  <div className="my-1">
                    <McqReviewCard
                      mcq={currentCard.mcq}
                      cardKey={cardInstanceKey || String(currentCard.id)}
                      language={resolvedLang}
                      shuffleOptions={mcqShuffleOptions}
                      showShortcutHints={showShortcutHints}
                      selectedIndices={mcqSelectedIndices}
                      submitted={mcqSubmitted || isCardFlipped}
                      onSelectOption={handleMcqSelectOption}
                      onConfirmMultiple={handleMcqConfirmMultiple}
                      scaleFactor={scaleFactor}
                      typographyStyle={mcqTypographyStyle}
                      onImageZoom={(target) =>
                        setLightboxTarget({ mode: 'img', src: target.src, alt: target.alt || undefined })
                      }
                    />
                  </div>
                ) : isSandboxCard ? (
                  <div className="my-1">
                    <SandboxCardFrame
                      cardId={currentCard.id}
                      cardOrd={currentCard.cardOrd}
                      frontHtml={currentCard.sandboxFrontHtml || currentCard.frontHtml}
                      backHtml={currentCard.sandboxBackHtml || currentCard.backHtml}
                      cssText={currentCard.sandboxCss || ''}
                      headHtml={currentCard.sandboxHeadHtml || ''}
                      sandboxFonts={currentCard.sandboxFonts}
                      mediaHttpBaseUrl={currentCard.sandboxMediaBaseUrl || envInfo.mediaHttpBaseUrl}
                      preloadScripts={currentCard.sandboxPreloadScripts}
                      isFlipped={isCardFlipped}
                      isDark={isDark}
                      platform={envInfo.platform}
                      audioFiles={currentCard.audioFiles}
                      frontAudioFiles={currentCard.frontAudioFiles}
                      backAudioFiles={currentCard.backAudioFiles}
                      sandboxQuestionAudioFiles={currentCard.sandboxQuestionAudioFiles}
                      sandboxAnswerAudioFiles={currentCard.sandboxAnswerAudioFiles}
                      contentScale={scaleFactor}
                      typographyCss={sandboxTypographyCss}
                      onImageZoom={(target) => setLightboxTarget({ mode: 'img', src: target.src, alt: target.alt })}
                    />
                  </div>
                ) : (
                  <div
                    className="reviewer-typography-scope"
                    onErrorCapture={(e) => {
                      const target = e.target as HTMLElement | null;
                      if (target && target.tagName === 'IMG') {
                        setRuntimeBrokenMediaCardId(currentCard.id);
                      }
                    }}
                  >
                    {trackATypographyCss ? <style>{trackATypographyCss}</style> : null}
                    {/* Headword & Reading (hidden on flip when replaceFrontOnFlip is true so afmt replaces the whole card cleanly) */}
                    {!(isCardFlipped && currentCard.replaceFrontOnFlip) && (() => {
                      const frontHtmlContent = isCardFlipped
                        ? currentCard.frontAnswerHtml || currentCard.frontHtml || currentCard.front
                        : currentCard.frontHtml || currentCard.front;
                      const isNativeStyledFront = Boolean(
                        frontHtmlContent && frontHtmlContent.includes('anki-native-card')
                      );
                      const frontCleanText = (frontHtmlContent || '').replace(/<[^>]*>/g, '').trim();
                      const frontTextLen = frontCleanText.length;
                      const frontBaseFontPx =
                        isNativeStyledFront || frontTextLen > 80 ? 17 : frontTextLen > 35 ? 22 : 30;
                      const frontTypographyClass = isNativeStyledFront
                        ? 'w-full select-text break-words text-[17px] leading-relaxed'
                        : frontTextLen > 80
                        ? 'font-semibold leading-relaxed tracking-normal whitespace-pre-wrap'
                        : frontTextLen > 35
                        ? 'font-bold leading-snug tracking-tight whitespace-pre-wrap'
                        : 'font-bold leading-tight tracking-tight whitespace-pre-wrap';

                      return (
                        <div className="mb-6 select-text cursor-text">
                          <div
                            style={
                              isNativeStyledFront
                                ? scaleFactor !== 1
                                  ? { zoom: scaleFactor }
                                  : undefined
                                : { fontSize: `${Math.round(frontBaseFontPx * scaleFactor * 10) / 10}px` }
                            }
                            className={`${frontTypographyClass} break-words ${
                              isNativeStyledFront
                                ? '[&_img]:max-h-[var(--reviewer-img-max-h)] [&_img:not([width])]:w-auto [&_img]:max-w-full [&_img]:cursor-zoom-in [&_a_img]:cursor-pointer [&_button_img]:cursor-pointer [&_.anki-io-wrap]:cursor-zoom-in [&_.anki-io-wrap_img]:!my-0 [&_.anki-io-wrap_img]:!max-h-[var(--reviewer-io-max-h)]'
                                : '[&_img]:max-h-[var(--reviewer-img-max-h)] [&_img:not([width])]:w-auto [&_img]:max-w-full [&_img:not([width]):not([height])]:rounded-xl [&_img:not([width]):not([height])]:my-2 [&_img]:cursor-zoom-in [&_a_img]:cursor-pointer [&_button_img]:cursor-pointer [&_.anki-io-wrap]:cursor-zoom-in [&_.anki-io-wrap_img]:!my-0 [&_.anki-io-wrap_img]:!max-h-[var(--reviewer-io-max-h)]'
                            }`}
                            dangerouslySetInnerHTML={{
                              __html: renderMathAndRichHtml(frontHtmlContent, !isCardFlipped),
                            }}
                          />
                          {currentCard.reading && !isNativeStyledFront && (
                            <p
                              style={{ fontSize: `${Math.round(13 * scaleFactor * 10) / 10}px` }}
                              className="text-[var(--text-secondary)] mt-1.5"
                            >
                              {currentCard.reading}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {isCardFlipped ? (() => {
                      const backHtmlContent = currentCard.backHtml || currentCard.meaning || '';
                      const hasBackBody = backHtmlContent.trim().length > 0;
                      const hasExtraHints = Boolean(
                        currentCard.etymology || currentCard.example || currentCard.extraHint
                      );
                      if (!hasBackBody && !hasExtraHints) {
                        return null;
                      }
                      const isNativeStyledBack = Boolean(
                        (currentCard.backHtml || '').includes('anki-native-card')
                      );
                      return (
                      <div className="ui-answer-reveal">
                        {!currentCard.replaceFrontOnFlip && (
                          <div className="h-[1px] my-5 ui-divider-reveal bg-[var(--border-subtle)]" />
                        )}

                        {/* Meaning */}
                        {hasBackBody && (
                            <div
                              style={
                                isNativeStyledBack
                                  ? scaleFactor !== 1
                                    ? { zoom: scaleFactor }
                                    : undefined
                                  : { fontSize: `${Math.round(17 * scaleFactor * 10) / 10}px` }
                              }
                              className={`select-text cursor-text break-words ${
                                isNativeStyledBack
                                  ? 'w-full text-[16px] leading-relaxed [&_img]:max-h-[var(--reviewer-img-max-h)] [&_img:not([width])]:w-auto [&_img]:max-w-full [&_img]:cursor-zoom-in [&_a_img]:cursor-pointer [&_button_img]:cursor-pointer'
                                  : 'font-medium leading-relaxed whitespace-pre-wrap [&_img]:max-h-[var(--reviewer-img-max-h)] [&_img:not([width])]:w-auto [&_img]:max-w-full [&_img:not([width]):not([height])]:rounded-xl [&_img:not([width]):not([height])]:my-3 [&_img]:cursor-zoom-in [&_a_img]:cursor-pointer [&_button_img]:cursor-pointer [&_.anki-io-wrap]:cursor-zoom-in [&_.anki-io-wrap_img]:!my-0 [&_.anki-io-wrap_img]:!max-h-[var(--reviewer-io-max-h)]'
                              } text-[var(--text-primary)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:bg-[var(--bg-subtle)]`}
                              dangerouslySetInnerHTML={{
                                __html: renderMathAndRichHtml(backHtmlContent),
                              }}
                            />
                        )}

                        {/* Progressive Hints */}
                        {hasExtraHints && (
                        <div className={hasBackBody ? 'mt-5 space-y-2.5' : 'space-y-2.5'}>
                          {currentCard.etymology && (
                            <div
                              style={{ fontSize: `${Math.round(13 * scaleFactor * 10) / 10}px` }}
                              className="flex items-center gap-2.5"
                            >
                              <span className="px-2 py-0.5 rounded bg-[var(--brand-soft)] text-[var(--brand-text)] text-[11px] font-medium shrink-0">
                                {t('etymologyBadge')}
                              </span>
                              <span
                                className={isDark ? 'text-[#C8C8D2]' : 'text-[#4A4A52]'}
                                dangerouslySetInnerHTML={{
                                  __html: renderMathAndRichHtml(currentCard.etymology),
                                }}
                              />
                            </div>
                          )}

                          {revealedHintsCount >= 2 && currentCard.example && (
                            <div
                              style={{ fontSize: `${Math.round(13 * scaleFactor * 10) / 10}px` }}
                              className="flex items-center gap-2.5"
                            >
                              <span className="px-2 py-0.5 rounded bg-[var(--brand-soft)] text-[var(--brand-text)] text-[11px] font-medium shrink-0">
                                {t('exampleBadge')}
                              </span>
                              <span
                                className={isDark ? 'text-[#C8C8D2]' : 'text-[#4A4A52]'}
                                dangerouslySetInnerHTML={{
                                  __html: renderMathAndRichHtml(currentCard.example),
                                }}
                              />
                            </div>
                          )}

                          {revealedHintsCount >= 3 && currentCard.extraHint ? (
                            <div
                              style={{ fontSize: `${Math.round(13 * scaleFactor * 10) / 10}px` }}
                              className="flex items-center gap-2.5"
                            >
                              <span className="px-2 py-0.5 rounded bg-[var(--status-success-soft)] text-[var(--status-success)] text-[11px] font-medium shrink-0">
                                {t('collocationBadge')}
                              </span>
                              <span
                                className={isDark ? 'text-[#C8C8D2]' : 'text-[#4A4A52]'}
                                dangerouslySetInnerHTML={{
                                  __html: renderMathAndRichHtml(currentCard.extraHint),
                                }}
                              />
                            </div>
                          ) : currentCard.extraHint ? (
                            <button
                              type="button"
                              onClick={() => appActions.revealNextHint()}
                              className="text-[12px] text-[var(--text-secondary)] hover:text-[var(--brand-text)] transition-colors cursor-pointer pt-1 block"
                            >
                              {t('tabRevealHint')}
                            </button>
                          ) : null}
                        </div>
                        )}
                      </div>
                      );
                    })() : (
                      <div
                        className={`py-3 flex flex-col items-center justify-center border-t border-dashed mt-3.5 ${
                          isDark ? 'border-white/[0.06]' : 'border-black/[0.07]'
                        }`}
                      >
                        <p className="text-[12.5px] text-[var(--text-secondary)]">{t('recallPrompt')}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom Card Tags & Review Count — Smart Collapsed */}
                {(currentCard.tags.length > 0 || currentCard.reps > 0) && (
                  <div className="mt-2.5 pt-3 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                    <div className="flex items-center gap-1.5 overflow-hidden">
                      {currentCard.tags.slice(0, 2).map((tag) => (
                        <Tooltip key={tag} variant="compact" content={`#${tag}`} onlyWhenTruncated>
                          <span
                            className={`reviewer-badge-trim inline-block align-middle px-2 py-0.5 rounded-md text-[10px] truncate max-w-[120px] ${
                              isDark
                                ? 'bg-white/[0.07] text-[#C8C8D2]'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]/80'
                            }`}
                          >
                            #{tag}
                          </span>
                        </Tooltip>
                      ))}
                      {currentCard.tags.length > 2 && (
                        <Tooltip
                          variant="compact"
                          content={currentCard.tags.slice(2).map((tItem) => `#${tItem}`).join(', ')}
                        >
                          <span
                            className={`reviewer-badge-trim px-1.5 py-0.5 rounded-md text-[10px] cursor-default ${
                              isDark
                                ? 'bg-white/[0.06] text-[var(--text-secondary)]'
                                : 'bg-[var(--bg-subtle)] text-[var(--text-primary)]/80'
                            }`}
                          >
                            +{currentCard.tags.length - 2}
                          </span>
                        </Tooltip>
                      )}
                    </div>
                    {currentCard.reps > 0 && (
                      <span className="text-[11px] text-[var(--text-secondary)] shrink-0 ms-auto font-mono tabular-nums">
                        {t('reviewedCountText', {
                          reps: currentCard.reps,
                          last: currentCard.lastReviewText,
                        })}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
        </div>
        </main>
  );

  /* Unified Single-Row Decision Dock — Theme-Harmonized */
  const bottomFooterNode = !inlineEditing && (
        <footer
          ref={dockFooterRef}
          data-gesture-active-action="none"
          data-shifted={inspectorOpen ? 'true' : 'false'}
          className={`reviewer-bottom-dock reviewer-stage-shift shrink-0 px-6 py-2.5 flex items-center justify-center border-t z-10 ${
            isDark ? 'border-white/[0.06]' : 'border-[var(--border-subtle)]'
          } ${inspectorOpen ? 'ltr:-translate-x-28 rtl:translate-x-28' : ''}`}
        >
          <div className="reviewer-dock-grid w-full max-w-[960px] mx-auto grid items-center gap-4">
            {/* Start Wing: Session Studied */}
            <div className="reviewer-dock-wing reviewer-dock-wing--start flex items-center justify-start min-w-0">
              <Tooltip
                variant="compact"
                content={studiedBadgeTooltip}
                side="top"
              >
                <div
                  aria-label={studiedBadgeTooltip}
                  className="reviewer-dock-stat inline-flex items-center gap-1.5 min-w-0 text-[11.5px] text-[var(--text-secondary)] tabular-nums"
                >
                  <span className="reviewer-dock-stat-label truncate">
                    {t('sessionStudiedLabel')}
                  </span>
                  <span className="reviewer-dock-stat-value font-medium text-[var(--text-primary)]/85 shrink-0">
                    {uniqueStudiedCardsCount}
                  </span>
                </div>
              </Tooltip>
            </div>

            {/* Center: Primary Flip / Rating Controls (48px tall) */}
            <div className="reviewer-cta-shell w-full h-[48px]">
              {renderRatingControls(false)}
            </div>

            {/* End Wing: Session Accuracy (softly fades when right inspector drawer opens) */}
            <div
              data-hidden-by-inspector={inspectorOpen ? 'true' : 'false'}
              aria-hidden={inspectorOpen || undefined}
              className="reviewer-dock-wing reviewer-dock-wing--end flex items-center justify-end min-w-0"
            >
              <Tooltip
                variant="compact"
                content={`${t('sessionAccuracyLabel')}: ${accuracyPct}%`}
                side="top"
              >
                <div
                  aria-label={`${t('sessionAccuracyLabel')}: ${accuracyPct}%`}
                  className="reviewer-dock-stat inline-flex items-center gap-1.5 min-w-0 text-[11.5px] text-[var(--text-secondary)] tabular-nums"
                >
                  <span className="reviewer-dock-stat-label truncate">
                    {t('sessionAccuracyLabel')}
                  </span>
                  <span className="reviewer-dock-stat-value font-medium text-[var(--text-primary)]/85 shrink-0">
                    {accuracyPct}%
                  </span>
                </div>
              </Tooltip>
            </div>
          </div>
        </footer>
  );

  /* Right-Side Full-Height Control Rail (for tall / medical / heavy-reading cards) */
  const sideControlRailNode = (
    <aside
      ref={dockFooterRef}
      data-gesture-active-action="none"
      aria-label={t('moreCardActions')}
      className={`reviewer-side-rail shrink-0 h-full relative flex flex-col border-s z-20 ${
        isDark ? 'border-white/[0.07]' : 'border-[var(--border-subtle)]'
      }`}
    >
      {/* Top Rail Header: Window Drag + Back + Deck Meta + 5-Icon Toolbar + Progress */}
      <div
        onMouseDown={startWindowDrag}
        onDoubleClick={handleWindowDoubleClick}
        className={`relative z-[15] px-3.5 pt-3.5 pb-3.5 flex flex-col gap-2.5 border-b select-none cursor-default ${
          isDark ? 'border-white/[0.06]' : 'border-[var(--border-subtle)]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {renderBackButton(true)}
          <Tooltip
            variant="compact"
            content={inlineEditing ? t('editCardTitle') : currentCard.deckName}
            onlyWhenTruncated
            side="bottom"
            triggerClassName="min-w-0 flex-1"
          >
            <div className="text-[13px] font-semibold tracking-tight truncate min-w-0">
              {inlineEditing ? t('editCardTitle') : currentCard.deckName}
            </div>
          </Tooltip>
        </div>

        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <span className="text-[11px] text-[var(--text-secondary)] tabular-nums truncate">
            {inlineEditing
              ? `${currentCard.deckName} · ${currentCard.noteTypeName || 'Basic'}`
              : progressLineText}
          </span>
          {(currentCard.isCloze || isPreviewSession) && (
            <div className="flex items-center gap-1 shrink-0">{renderSessionBadges()}</div>
          )}
        </div>

        {!inlineEditing && (
          <>
            <div
              ref={toolbarRef}
              role="toolbar"
              aria-label={t('moreCardActions')}
              onKeyDown={handleToolbarKeyDown}
              onFocus={handleToolbarFocus}
              className="reviewer-toolbar reviewer-side-toolbar"
              {...({ focusgroup: 'toolbar wrap' } as Record<string, unknown>)}
            >
              <Tooltip
                variant="compact"
                content={t('reviewAudioQuickBtn')}
                shortcut={manualAudioFiles.length > 0 ? 'R' : undefined}
                side="bottom"
                disabled={audioPopoverOpen}
              >
                <button
                  ref={audioAnchorRef}
                  type="button"
                  data-toolbar-item="true"
                  onMouseDown={(e) => e.stopPropagation()}
                  popoverTarget={audioPopoverId}
                  aria-label={t('reviewAudioQuickBtn')}
                  aria-expanded={audioPopoverOpen}
                  style={{ ['anchorName' as string]: '--reviewer-audio-anchor' }}
                  className={`reviewer-toolbar-btn h-8 w-full rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                    playingAudioFile || audioPopoverOpen
                      ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)]'
                      : headerBtnSurface
                  }`}
                >
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    {autoPlayFrontAudio || autoPlayBackAudio || reviewFeedbackSound || manualAudioFiles.length > 0 ? (
                      <>
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                      </>
                    ) : (
                      <path
                        d="M15.54 8.46a5 5 0 0 1 0 7.07"
                        className="opacity-40"
                        strokeDasharray="2 2"
                      />
                    )}
                  </svg>
                </button>
              </Tooltip>

              <Tooltip
                variant="compact"
                content={
                  activeFlagSpec
                    ? `${t('flagFilterLabel')}: ${t(`flagLabel_${activeFlagNum}` as any)}`
                    : t('flagFilterLabel')
                }
                shortcut="Cmd 1-7"
                side="bottom"
                disabled={flagPopoverOpen}
              >
                <button
                  ref={flagAnchorRef}
                  type="button"
                  data-toolbar-item="true"
                  onMouseDown={(e) => e.stopPropagation()}
                  popoverTarget={flagPopoverId}
                  aria-label={
                    activeFlagSpec
                      ? `${t('flagFilterLabel')}: ${t(`flagLabel_${activeFlagNum}` as any)}`
                      : t('flagFilterLabel')
                  }
                  aria-expanded={flagPopoverOpen}
                  style={{
                    ...(activeFlagSpec
                      ? {
                          backgroundColor: activeFlagSpec.bgSoft,
                          borderColor: activeFlagSpec.borderHex,
                          color: activeFlagSpec.hex,
                        }
                      : undefined),
                    ['anchorName' as string]: '--reviewer-flag-anchor',
                  }}
                  className={`reviewer-toolbar-btn h-8 w-full rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                    activeFlagSpec ? '' : headerBtnSurface
                  }`}
                >
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    viewBox="0 0 24 24"
                    fill={activeFlagSpec ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                    <line x1="4" y1="22" x2="4" y2="15" />
                  </svg>
                </button>
              </Tooltip>

              <Tooltip
                variant="compact"
                content={t('reviewDisplayBtn')}
                side="bottom"
                disabled={displayPopoverOpen}
              >
                <button
                  ref={displayAnchorRef}
                  type="button"
                  data-toolbar-item="true"
                  onMouseDown={(e) => e.stopPropagation()}
                  popoverTarget={displayPopoverId}
                  aria-label={t('reviewDisplayBtn')}
                  aria-expanded={displayPopoverOpen}
                  style={{ ['anchorName' as string]: '--reviewer-display-anchor' }}
                  className={`reviewer-toolbar-btn h-8 w-full rounded-lg border text-[11px] font-medium flex items-center justify-center cursor-pointer transition-colors ${
                    displayPopoverOpen ||
                    reviewContentScale !== 100 ||
                    reviewStageWidth !== 'auto' ||
                    compatMode
                      ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)]'
                      : headerBtnSurface
                  }`}
                >
                  <span className="font-bold tracking-tight text-[12px]">Aa</span>
                </button>
              </Tooltip>

              <Tooltip variant="compact" content={t('scratchpadTitle')} shortcut="Cmd D" side="bottom">
                <button
                  type="button"
                  data-toolbar-item="true"
                  data-guide-anchor="reviewer.scratchpadBtn"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={toggleScratchpad}
                  aria-label={t('scratchpadTitle')}
                  aria-pressed={scratchpadOpen}
                  className={`reviewer-toolbar-btn h-8 w-full rounded-lg border flex items-center justify-center cursor-pointer transition-colors relative ${
                    scratchpadOpen
                      ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)]'
                      : headerBtnSurface
                  }`}
                >
                  <ScratchpadIcon />
                  {!scratchpadOpen && scratchpadHistory.present.length > 0 && (
                    <span
                      className="absolute top-1 end-1 w-1.5 h-1.5 rounded-full bg-[var(--brand)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </Tooltip>

              <Tooltip variant="compact" content={t('editCardTitle')} shortcut="E" side="bottom">
                <button
                  type="button"
                  data-toolbar-item="true"
                  data-guide-anchor="reviewer.editBtn"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    if (currentCard) appActions.openCardEditor(currentCard);
                  }}
                  aria-label={t('editCardTitle')}
                  className={`reviewer-toolbar-btn h-8 w-full rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${headerBtnSurface}`}
                >
                  <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                </button>
              </Tooltip>

              <Tooltip variant="compact" content={t('cardInfoTitle')} shortcut="Cmd I" side="bottom">
                <button
                  type="button"
                  data-toolbar-item="true"
                  data-guide-anchor="reviewer.moreMenuBtn"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => setAppState((prev) => ({ inspectorOpen: !prev.inspectorOpen }))}
                  aria-label={t('cardInfoTitle')}
                  aria-expanded={inspectorOpen}
                  className={`reviewer-toolbar-btn h-8 w-full rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                    inspectorOpen
                      ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)]'
                      : headerBtnSurface
                  }`}
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <circle cx="5" cy="12" r="1.6" />
                    <circle cx="12" cy="12" r="1.6" />
                    <circle cx="19" cy="12" r="1.6" />
                  </svg>
                </button>
              </Tooltip>
            </div>

            {popoversNode}
          </>
        )}

        {renderProgressBar(true)}
      </div>

      {/* Middle Action Zone: Two-Line Spacious Rating Buttons or Inline Edit Save/Cancel */}
      <div className="flex-1 min-h-0 px-3.5 py-4 flex flex-col justify-center overflow-y-auto">
        {inlineEditing ? (
          <div className="flex flex-col gap-2.5 w-full">
            <div
              className={`text-[11.5px] text-center mb-1 ${
                hasDraftChanges
                  ? 'text-[var(--status-warning-text)] font-medium'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {hasDraftChanges ? `● ${t('unsavedChangesBadge')}` : t('autoSaved')}
            </div>
            <button
              type="button"
              onClick={() => {
                commitInlineChanges();
                appActions.exitInlineEdit();
              }}
              style={{ backgroundColor: brandHex }}
              className={`reviewer-cta-btn reviewer-cta-btn--solid w-full h-[44px] px-4 rounded-xl text-[13px] font-semibold text-white shadow-xs transition-[background-color,border-color,color,box-shadow,transform,opacity] cursor-pointer ${
                hasDraftChanges
                  ? 'hover:opacity-95 motion-safe:active:scale-[0.975]'
                  : 'opacity-75 hover:opacity-100'
              }`}
            >
              {t('saveChangesBtn')}
            </button>
            <button
              type="button"
              onClick={() => {
                setFieldsDraft({ ...originalFieldsDraft });
                appActions.exitInlineEdit();
              }}
              className={`reviewer-toolbar-btn w-full h-[40px] px-4 rounded-xl border text-[12.5px] font-medium transition-colors cursor-pointer ${
                isDark
                  ? 'border-[#3A3A46] text-[var(--text-secondary)] hover:text-white hover:bg-white/5'
                  : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-black hover:bg-black/5'
              }`}
            >
              {t('cancel')}
            </button>
          </div>
        ) : (
          renderRatingControls(true)
        )}
      </div>

      {/* Bottom Session Stats Footer */}
      {!inlineEditing && (
        <div
          className={`shrink-0 px-3.5 py-3 border-t grid grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)] items-center gap-2.5 ${
            isDark ? 'border-white/[0.06]' : 'border-[var(--border-subtle)]'
          }`}
        >
          <Tooltip
            variant="compact"
            content={studiedBadgeTooltip}
            side="top"
          >
            <div
              aria-label={studiedBadgeTooltip}
              className="flex flex-col items-start min-w-0 tabular-nums"
            >
              <span className="text-[10.5px] text-[var(--text-secondary)] truncate max-w-full">
                {t('sessionStudiedLabel')}
              </span>
              <span className="text-[13px] font-semibold text-[var(--text-primary)]/90 leading-tight mt-0.5">
                {uniqueStudiedCardsCount}
              </span>
            </div>
          </Tooltip>

          <span
            aria-hidden="true"
            className={`h-6 w-px ${isDark ? 'bg-white/[0.08]' : 'bg-[var(--border-subtle)]'}`}
          />

          <Tooltip
            variant="compact"
            content={`${t('sessionAccuracyLabel')}: ${accuracyPct}%`}
            side="top"
          >
            <div
              aria-label={`${t('sessionAccuracyLabel')}: ${accuracyPct}%`}
              className="flex flex-col items-end min-w-0 tabular-nums"
            >
              <span className="text-[10.5px] text-[var(--text-secondary)] truncate max-w-full">
                {t('sessionAccuracyLabel')}
              </span>
              <span className="text-[13px] font-semibold text-[var(--text-primary)]/90 leading-tight mt-0.5">
                {accuracyPct}%
              </span>
            </div>
          </Tooltip>
        </div>
      )}
    </aside>
  );

        {/* RIGHT INSPECTOR DRAWER (Light & Dark Adapted) */}
  const inspectorDrawerNode = (
    <>
      {inspectorPresence.mounted && (
          <aside
            data-state={inspectorPresence.state}
            className={`reviewer-inspector absolute end-0 top-0 bottom-0 w-[300px] border-s p-6 flex flex-col justify-between z-40 ${inspectorSurface}`}
          >
            <div className="space-y-5 overflow-y-auto pe-0.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[14px] font-semibold">{t('cardInfoTitle')}</h3>
                <Tooltip variant="compact" content={t('close')} shortcut="Esc" side="bottom">
                  <button
                    type="button"
                    aria-label={t('close')}
                    onClick={() => setAppState({ inspectorOpen: false })}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--brand-text)] hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                  >
                    <CloseIcon className="w-3.5 h-3.5" />
                  </button>
                </Tooltip>
              </div>

              {/* 7-Color Flag Picker inside Inspector */}
              <div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-2">
                  <span>{t('flagFilterLabel')}</span>
                  {(activeFlagSpec || showShortcutHints) && (
                    <span className="font-mono text-[10px]">
                      {activeFlagSpec
                        ? t(`flagLabel_${activeFlagNum}` as any)
                        : formatShortcut('Cmd 1-7', platform)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-1">
                  {([1, 2, 3, 4, 5, 6, 7] as Array<Exclude<CardFlagColor, 0>>).map((fNum) => {
                    const spec = ANKI_FLAG_PALETTE[fNum];
                    const isSel = activeFlagNum === fNum;
                    return (
                      <Tooltip
                        key={fNum}
                        variant="compact"
                        content={t(`flagLabel_${fNum}` as any)}
                        shortcut={`Cmd+${fNum}`}
                      >
                        <button
                          type="button"
                          onClick={() => appActions.setCurrentReviewCardFlag(fNum, true)}
                          aria-label={t(`flagLabel_${fNum}` as any)}
                          className={`w-7 h-7 rounded-xl border flex items-center justify-center cursor-pointer transition-[background-color,border-color,color,transform,opacity] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${
                            isSel
                              ? 'scale-110 ring-2 ring-offset-1 dark:ring-offset-[#121318]'
                              : 'opacity-75 hover:opacity-100'
                          }`}
                          style={{
                            backgroundColor: spec.bgSoft,
                            borderColor: isSel ? spec.hex : spec.borderHex,
                          }}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: spec.hex }}
                          />
                        </button>
                      </Tooltip>
                    );
                  })}
                  <Tooltip variant="compact" content={t('clearFlagBtn')} shortcut="Cmd+0">
                    <button
                      type="button"
                      onClick={() => appActions.setCurrentReviewCardFlag(0, false)}
                      aria-label={t('clearFlagBtn')}
                      className={`w-7 h-7 rounded-xl border text-[11px] flex items-center justify-center cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${
                        activeFlagNum === 0
                          ? 'opacity-40'
                          : 'text-[var(--text-secondary)] hover:text-[var(--status-danger-text)] border-black/10 dark:border-white/10'
                      }`}
                    >
                      <CloseIcon className="w-3 h-3" strokeWidth={2.2} />
                    </button>
                  </Tooltip>
                </div>
              </div>

              {/* Deck Selector */}
              <div>
                <label
                  id="reviewer-inspector-deck-label"
                  htmlFor="reviewer-inspector-deck-select"
                  className="block text-[11px] text-[var(--text-secondary)] mb-2"
                >
                  {t('deckLabel')}
                </label>
                <StudioSelect
                  id="reviewer-inspector-deck-select"
                  ariaLabelledBy="reviewer-inspector-deck-label"
                  size="md"
                  value={currentCard.deckId}
                  options={decks.map((d) => ({
                    value: d.id,
                    label: d.fullName || d.name,
                  }))}
                  onChange={(nextDeckId) => {
                    const found = decks.find((d) => d.id === nextDeckId);
                    appActions.saveInlineCardUpdate({
                      deckId: nextDeckId,
                      deckName: found ? found.name : currentCard.deckName,
                    });
                  }}
                  searchable="auto"
                  className="w-full"
                />
              </div>

              {/* Tags Manager */}
              <div>
                <div className="text-[11px] text-[var(--text-secondary)] mb-2">{t('tagsLabel')}</div>
                <div className="flex flex-wrap gap-1.5">
                  {currentCard.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        appActions.saveInlineCardUpdate({
                          tags: currentCard.tags.filter((tItem) => tItem !== tag),
                        })
                      }
                      aria-label={`${t('delete') || '×'} ${tag}`}
                      className={`px-2.5 py-1 rounded-lg text-[11px] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger-text)] cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1 ${
                        isDark ? 'bg-[#1C1D26] text-[#C8C8D2]' : 'bg-[#F2F2F7] text-[#3A3A3C]'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}

                  {addingTag ? (
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newTagInput.trim()) {
                          appActions.saveInlineCardUpdate({
                            tags: [...currentCard.tags, newTagInput.trim()],
                          });
                          setNewTagInput('');
                          setAddingTag(false);
                        } else if (e.key === 'Escape') {
                          setAddingTag(false);
                        }
                      }}
                      placeholder="..."
                      autoFocus
                      className="w-20 px-2 py-0.5 rounded-lg border border-[var(--brand)] text-[11px] bg-transparent focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingTag(true)}
                      className="px-2.5 py-1 rounded-lg bg-[var(--brand-soft)] text-[var(--brand-text)] text-[11px] font-medium hover:bg-[var(--brand-soft-strong)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1"
                    >
                      {t('addTagBtn')}
                    </button>
                  )}
                </div>
              </div>

              {/* Review History Log */}
              <div>
                <div className="text-[11px] text-[var(--text-secondary)] mb-2.5">{t('reviewHistoryLabel')}</div>
                <div className="space-y-2.5">
                  {currentCard.history.map((h) => (
                    <div key={h.id} className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--text-secondary)]">{h.date}</span>
                      <span className={h.remembered ? 'text-[var(--status-success-text)]' : 'text-[var(--status-danger-text)]'}>
                        {h.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div
              className={`pt-3.5 border-t ${
                isDark ? 'border-white/[0.07]' : 'border-[var(--border-subtle)]'
              }`}
            >
              <div className="grid grid-cols-2 gap-1.5">
                {/* 0. Skip Card (30m) — full-width primary secondary action inside ··· menu */}
                <Tooltip
                  variant="compact"
                  content={t('skipCard30mTooltip')}
                  shortcut="S"
                  triggerClassName="w-full col-span-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingForget(false);
                      setConfirmingDelete(false);
                      setAppState({ inspectorOpen: false });
                      appActions.snoozeCurrentReviewCard();
                    }}
                    aria-label={t('skipCard30mBtn')}
                    className={`w-full h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 min-w-0 transition-[background-color,border-color,color,opacity] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${inspectorActionIdle}`}
                  >
                    <svg
                      className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)] rtl:scale-x-[-1]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polygon points="5 4 15 12 5 20 5 4" />
                      <line x1="19" y1="5" x2="19" y2="19" />
                    </svg>
                    <span className="truncate">{t('skipCard30mBtn')}</span>
                    {showShortcutHints && (
                      <span className="font-mono text-[9.5px] opacity-60 shrink-0">S</span>
                    )}
                  </button>
                </Tooltip>

                {/* 1. Undo */}
                <Tooltip
                  variant="compact"
                  content={t('undoBtnShort')}
                  shortcut="Cmd Z"
                  triggerClassName="w-full"
                >
                  <button
                    type="button"
                    disabled={!canUndo}
                    onClick={() => {
                      setConfirmingForget(false);
                      setConfirmingDelete(false);
                      appActions.undoLastReview();
                    }}
                    aria-label={t('undoBtnShort')}
                    className={`w-full h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 min-w-0 transition-[background-color,border-color,color,opacity] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${
                      canUndo ? inspectorActionIdle : inspectorActionDisabled
                    }`}
                  >
                    <svg
                      className={`w-3.5 h-3.5 shrink-0 ${
                        canUndo ? 'text-[var(--text-secondary)]' : 'opacity-80'
                      }`}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M9 14 4 9l5-5" />
                      <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />
                    </svg>
                    <span className="truncate">{t('undoBtnShort')}</span>
                    {showShortcutHints && (
                      <span className="font-mono text-[9.5px] opacity-60 shrink-0">
                        {formatShortcut('Cmd Z', platform)}
                      </span>
                    )}
                  </button>
                </Tooltip>

                {/* 2. Reset Progress (Forget Card) */}
                {confirmingForget ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingForget(false);
                      appActions.forgetCurrentReviewCard();
                    }}
                    aria-label={t('forgetCardBtn')}
                    className="w-full h-8 px-2.5 rounded-lg border border-[var(--status-warning)] bg-[var(--status-warning)] text-white text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer transition-[background-color,border-color,opacity] hover:opacity-92 focus-visible:outline-2 focus-visible:outline-[var(--status-warning)] focus-visible:outline-offset-2"
                  >
                    <span className="truncate">{t('confirm')}</span>
                  </button>
                ) : (
                  <Tooltip
                    variant="compact"
                    content={t('forgetCardTooltip')}
                    triggerClassName="w-full"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingDelete(false);
                        setConfirmingForget(true);
                      }}
                      aria-label={t('forgetCardBtn')}
                      className={`w-full h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 min-w-0 transition-[background-color,border-color,color,opacity] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${inspectorActionIdle}`}
                    >
                      <svg
                        className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                        <path d="M3 3v5h5" />
                      </svg>
                      <span className="truncate">{t('forgetCardBtn')}</span>
                    </button>
                  </Tooltip>
                )}

                {/* 3. Bury Card */}
                <Tooltip
                  variant="compact"
                  content={t('buryCardBtn')}
                  triggerClassName="w-full"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingForget(false);
                      setConfirmingDelete(false);
                      appActions.buryCurrentReviewCard();
                    }}
                    className={`w-full h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 min-w-0 transition-[background-color,border-color,color,opacity] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${inspectorActionIdle}`}
                  >
                    <svg
                      className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                    </svg>
                    <span className="truncate">{t('batchBury')}</span>
                  </button>
                </Tooltip>

                {/* 4. Suspend / Unsuspend Card */}
                <Tooltip
                  variant="compact"
                  content={currentCard.suspended ? t('unsuspendCardBtn') : t('suspendCardBtn')}
                  triggerClassName="w-full"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingForget(false);
                      setConfirmingDelete(false);
                      appActions.toggleSuspendCurrentReviewCard();
                    }}
                    className={`w-full h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer transition-[background-color,border-color,color,opacity] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${
                      currentCard.suspended
                        ? 'bg-[var(--brand-soft)] border-[var(--brand-border)] text-[var(--brand-text)]'
                        : inspectorActionIdle
                    }`}
                  >
                    <svg
                      className={`w-3.5 h-3.5 shrink-0 ${
                        currentCard.suspended ? '' : 'text-[var(--text-secondary)]'
                      }`}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      {currentCard.suspended ? (
                        <polygon points="6 4 20 12 6 20 6 4" />
                      ) : (
                        <>
                          <rect x="6" y="4" width="4" height="16" rx="1" />
                          <rect x="14" y="4" width="4" height="16" rx="1" />
                        </>
                      )}
                    </svg>
                    <span className="truncate">
                      {currentCard.suspended ? t('unsuspendCardBtn') : t('suspendCardBtn')}
                    </span>
                  </button>
                </Tooltip>

                {/* 5. Copy Debug Info */}
                <CopyDebugInfoButton
                  key={currentCard.id}
                  label={t('copyDebugInfoShort')}
                  copiedLabel={t('copiedBadge')}
                  tooltipText={t('copyDebugInfoTooltip')}
                  ariaLabel={t('copyDebugInfoBtn')}
                  copiedToast={t('debugInfoCopiedToast')}
                  failedToast={t('copyFailedToast')}
                  triggerClassName="w-full"
                  className="w-full h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 min-w-0 transition-[background-color,border-color,color,opacity] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
                  idleClassName={inspectorActionIdle}
                  onCopyDebugInfo={() =>
                    collectAndCopyCardDebugInfo({
                      client: {
                        sourceView: 'reviewer',
                        envInfo,
                        theme,
                        accentColor,
                        resolvedLang,
                        compatMode,
                        sandboxNoteTypeIds,
                        autoPlayFrontAudio,
                        autoPlayBackAudio,
                        reviewStageWidth,
                        reviewContentScale,
                        reviewDockPosition,
                        isPreviewSession,
                        isCardFlipped,
                        isSandboxCard,
                      },
                      card: cardDebugSnapshotFromReviewCard(currentCard),
                    })
                  }
                />

                {/* 6. Delete Card */}
                {confirmingDelete ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingDelete(false);
                      appActions.deleteCurrentReviewCard();
                    }}
                    className="w-full h-8 px-2.5 rounded-lg border border-[var(--status-danger)] bg-[var(--status-danger)] text-white text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 min-w-0 cursor-pointer transition-[background-color,border-color,opacity] hover:opacity-92 focus-visible:outline-2 focus-visible:outline-[var(--status-danger)] focus-visible:outline-offset-2"
                    aria-label={t('deleteCardBtn')}
                  >
                    <span className="truncate">{t('confirm')}</span>
                  </button>
                ) : (
                  <Tooltip
                    variant="compact"
                    content={t('deleteCardBtn')}
                    triggerClassName="w-full"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingForget(false);
                        setConfirmingDelete(true);
                      }}
                      aria-label={t('deleteCardBtn')}
                      className={`w-full h-8 px-2.5 rounded-lg border text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 min-w-0 transition-[background-color,border-color,color,opacity] focus-visible:outline-2 focus-visible:outline-[var(--status-danger)] focus-visible:outline-offset-2 ${inspectorDangerIdle}`}
                    >
                      <svg
                        className="w-3.5 h-3.5 shrink-0 opacity-85"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M3 6h18" />
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                      </svg>
                      <span className="truncate">{t('deleteCardBtn')}</span>
                    </button>
                  </Tooltip>
                )}
              </div>
            </div>
          </aside>
      )}
    </>
  );

  return (
    <div
      data-dock-position={reviewDockPosition}
      className={`fixed inset-0 z-30 flex ${
        isSideDock ? 'flex-row' : 'flex-col'
      } select-none overflow-hidden transition-colors ${screenBg}`}
    >
      {!isSideDock && bottomHeaderNode}

      <div className="flex-1 min-h-0 min-w-0 relative flex flex-col overflow-hidden">
        {cardStageMainNode}
        {!isSideDock && bottomFooterNode}
        {!isSideDock && inspectorDrawerNode}
        <ReviewerScratchpadOverlay
          open={scratchpadOpen && !inlineEditing}
          strokes={scratchpadHistory.present}
          tool={scratchpadTool}
          colorId={scratchpadColor}
          sizeId={scratchpadSize}
          isDark={isDark}
          brandHex={brandHex}
          showInlineToolbar={isSideDock}
          canUndo={scratchpadHistory.past.length > 0}
          canRedo={scratchpadHistory.future.length > 0}
          scrollContainerRef={stageScrollRef}
          onCommitStroke={handleScratchpadCommitStroke}
          onEraseStrokeIds={handleScratchpadEraseStrokeIds}
          onSelectTool={setScratchpadTool}
          onSelectColor={setScratchpadColor}
          onSelectSize={setScratchpadSize}
          onUndo={handleScratchpadUndo}
          onRedo={handleScratchpadRedo}
          onClear={handleScratchpadClear}
          onClose={() => setScratchpadOpen(false)}
          t={t}
        />
      </div>

      {isSideDock && sideControlRailNode}
      {isSideDock && inspectorDrawerNode}

      {lightboxPresence.mounted && (lightboxTarget ?? lastLightboxTargetRef.current) && (
        <ReviewerImageLightbox
          target={(lightboxTarget ?? lastLightboxTargetRef.current)!}
          presenceState={lightboxPresence.state}
          onClose={() => setLightboxTarget(null)}
        />
      )}
    </div>
  );
};
