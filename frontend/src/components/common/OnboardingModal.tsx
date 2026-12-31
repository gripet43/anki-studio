import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { usePresence } from '../../hooks/usePresence';
import {
  isRtlLanguage,
  translate,
  type TranslationKey,
} from '../../i18n/translations';
import { appActions, type ThemeMode, useAppStore } from '../../stores/useAppStore';
import {
  CARD_PAPER_STYLES,
  formatStackTransform,
  getCardPaperPalette,
  getCardPaperStackSlots,
  getExpandedStackPoses,
  type CardPaperStyle,
} from '../../utils/cardPaperStyle';
import { deriveDeckScale } from '../../utils/deckPalette';
import { getClosestFromTarget, isTypingTarget } from '../../utils/domTarget';
import {
  ONBOARDING_SLIDES,
  resolveOnboardingFinishMode,
  type OnboardingSlide,
} from '../../utils/onboarding';
import { ACCENT_COLOR_LIST, getAccentScale, resolveThemeMode } from '../../utils/themeTokens';
import { runThemeViewTransition } from '../../utils/viewTransition';
import { handleWindowDoubleClick, startWindowDrag } from '../../utils/windowDrag';
import { AnkiStudioLogo } from './AnkiStudioLogo';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PlayTriangleIcon } from './Icons';
import { Tooltip } from './Tooltip';

const BeginArrowIcon: React.FC = () => (
  <svg
    className="w-4 h-4 shrink-0 rtl:scale-x-[-1]"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3.25 8h9.5" />
    <path d="M8.75 4.25 12.5 8l-3.75 3.75" />
  </svg>
);

const ThemeModeMiniGlyph: React.FC<{ mode: ThemeMode }> = ({ mode }) => {
  const cls = 'w-3.5 h-3.5 shrink-0';
  if (mode === 'light') {
    return (
      <svg
        className={cls}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="8" cy="8" r="2.75" />
        <path d="M8 1.5v1.25M8 13.25v1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M1.5 8h1.25M13.25 8h1.25M3.4 12.6l.9-.9M11.7 4.3l.9-.9" />
      </svg>
    );
  }
  if (mode === 'dark') {
    return (
      <svg
        className={cls}
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M13.25 9.8A5.75 5.75 0 0 1 6.2 2.75a5.75 5.75 0 1 0 7.05 7.05Z" />
      </svg>
    );
  }
  return (
    <svg className={cls} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 2a6 6 0 0 1 0 12V2Z" fill="currentColor" />
    </svg>
  );
};

export const OnboardingModal: React.FC<{ initialStepIndex?: number }> = ({
  initialStepIndex = 0,
}) => {
  const {
    onboardingModalOpen,
    onboardingManualOpen,
    resolvedLang,
    accentColor,
    theme,
    systemDark,
    cardPaperStyle,
    answerButtonMode,
    showIllustrations,
    envInfo,
    decks,
    dashboard,
  } = useAppStore();

  const totalSteps = ONBOARDING_SLIDES.length;
  const clampedInitial = Math.max(0, Math.min(totalSteps - 1, initialStepIndex));
  const [activeIndex, setActiveIndex] = useState(clampedInitial);
  const [stepDir, setStepDir] = useState<'none' | 'forward' | 'backward'>('none');
  const [demoCardIndex, setDemoCardIndex] = useState(0);
  const [demoFlipped, setDemoFlipped] = useState(true);
  const [demoSwipeDir, setDemoSwipeDir] = useState<'none' | 'left' | 'right'>('none');
  const [demoEnterAlt, setDemoEnterAlt] = useState(false);
  const titleId = useId();
  const accentLabelId = useId();
  const paperLabelId = useId();
  const containerRef = useRef<HTMLElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const accentBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const paperBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const demoTimerRef = useRef<number | null>(null);
  const wasOpenRef = useRef(false);
  const prevIndexRef = useRef(clampedInitial);
  const activeIndexRef = useRef(clampedInitial);

  const t = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);

  const clampedIndex = Math.max(0, Math.min(totalSteps - 1, activeIndex));
  activeIndexRef.current = clampedIndex;
  const slide: OnboardingSlide = ONBOARDING_SLIDES[clampedIndex];
  const isWelcome = slide.id === 'welcome';
  const isLast = clampedIndex === totalSteps - 1;
  const isRtl = isRtlLanguage(resolvedLang);
  const resolvedTheme = resolveThemeMode(theme, systemDark);
  const isDark = resolvedTheme === 'dark';

  const totalCollectionCards = decks.reduce((sum, d) => sum + Math.max(0, d.totalCards || 0), 0);
  const todayPendingCount = Math.max(0, dashboard.todayStats?.totalPending || 0);
  const streakDays = Math.max(0, dashboard.streak?.current || 0);

  const previewDecks = useMemo(() => {
    const topDecks = decks.filter((d) => !d.isChild).slice(0, 4);
    if (topDecks.length > 0) {
      return topDecks.map((d) => ({
        id: d.id,
        name: d.name,
        due: Math.max(0, (d.dueReview || 0) + (d.dueNew || 0)),
        mastery: Math.max(8, Math.min(100, Math.round(d.mastery || 0))),
      }));
    }
    return [
      { id: 'sample-1', name: 'Core Vocabulary', due: 14, mastery: 84 },
      { id: 'sample-2', name: 'Reading Notes', due: 8, mastery: 62 },
      { id: 'sample-3', name: 'Daily Review', due: 6, mastery: 45 },
      { id: 'sample-4', name: 'Medical Terms', due: 12, mastery: 71 },
    ];
  }, [decks]);

  const demoCards = useMemo(() => {
    const isZh = resolvedLang.startsWith('zh');
    if (isZh) {
      return [
        {
          id: 'serendipity',
          front: 'Serendipity',
          sub: '/ˌser.ənˈdɪp.ə.ti/',
          meaning: 'n. 不期而遇的美好发现；意外之喜',
          example: '“偶然发现这家安静的书店，真是一场意外之喜。”',
        },
        {
          id: 'spaced-repetition',
          front: '间隔重复',
          sub: 'FSRS',
          meaning: '在即将遗忘的临界点再次回顾，用最少次数换最长记忆。',
          example: '“系统会根据你的每次作答动态调整下次复习时间。”',
        },
        {
          id: 'active-recall',
          front: '比起反复重读，[ ··· ] 更能强化记忆。',
          sub: 'Cloze',
          meaning: '主动回忆（Active Recall）',
          example: '“先在脑中检索再看答案，每一次提取都在加深神经连接。”',
        },
      ];
    }
    return [
      {
        id: 'serendipity',
        front: 'Serendipity',
        sub: '/ˌser.ənˈdɪp.ə.ti/',
        meaning: 'n. Finding valuable or pleasant things unexpectedly',
        example: '“Finding that quiet bookshop was pure serendipity.”',
      },
      {
        id: 'spaced-repetition',
        front: 'Spaced Repetition',
        sub: 'FSRS',
        meaning: 'Review right before you forget to lock memories in with fewer reps.',
        example: '“Each rating adapts the next interval to your real memory curve.”',
      },
      {
        id: 'active-recall',
        front: 'Memory grows stronger through [ ··· ], not rereading.',
        sub: 'Cloze',
        meaning: 'Active Recall',
        example: '“Retrieving an answer before flipping cements the pathway.”',
      },
    ];
  }, [resolvedLang]);

  const previewPendingDisplay = totalCollectionCards > 0 ? todayPendingCount : 28;
  const previewStreakDisplay = streakDays > 0 ? streakDays : 7;

  const bootImmediateRef = useRef(onboardingModalOpen && !onboardingManualOpen);
  if (!onboardingModalOpen) {
    bootImmediateRef.current = false;
  }
  const presence = usePresence(onboardingModalOpen, 180);
  const effectivePresenceState =
    bootImmediateRef.current && presence.state === 'entering' ? 'entered' : presence.state;

  const dismissOnboarding = useCallback(() => {
    appActions.completeOnboardingModal('skip');
  }, []);

  const handleStartStudy = useCallback(() => {
    appActions.completeOnboardingModal('start_study');
    void appActions.startReview('all');
  }, []);

  const handleExplore = useCallback(() => {
    appActions.completeOnboardingModal('explore');
  }, []);

  const handleImportApkg = useCallback(() => {
    appActions.completeOnboardingModal('import_apkg');
    void appActions.triggerNativeImport();
  }, []);

  const handleCreateFirstCard = useCallback(() => {
    appActions.completeOnboardingModal('create_card');
    appActions.openQuickAdd();
  }, []);

  const handleEnterWorkspace = useCallback(() => {
    appActions.completeOnboardingModal('enter');
  }, []);

  const navigateToStep = useCallback(
    (rawTarget: number) => {
      const current = activeIndexRef.current;
      const target = Math.max(0, Math.min(totalSteps - 1, rawTarget));
      if (target === current) return;
      const logicalDir = target > current ? 'forward' : 'backward';
      const visualDir = isRtl
        ? logicalDir === 'forward'
          ? 'backward'
          : 'forward'
        : logicalDir;
      if (demoTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(demoTimerRef.current);
        demoTimerRef.current = null;
      }
      if (ONBOARDING_SLIDES[target]?.id === 'rhythm') {
        setDemoCardIndex(0);
        setDemoFlipped(true);
        setDemoSwipeDir('none');
      }
      activeIndexRef.current = target;
      setStepDir(visualDir);
      setActiveIndex(target);
    },
    [isRtl, totalSteps]
  );

  const handleDemoRate = useCallback((grade: 1 | 2 | 3 | 4) => {
    if (demoSwipeDir !== 'none') return;
    appActions.trackFeature('onboarding_try_card');
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || typeof window === 'undefined') {
      setDemoCardIndex((idx) => idx + 1);
      setDemoFlipped(false);
      setDemoEnterAlt((v) => !v);
      return;
    }
    setDemoSwipeDir(grade === 1 ? 'left' : 'right');
    if (demoTimerRef.current !== null) {
      window.clearTimeout(demoTimerRef.current);
    }
    demoTimerRef.current = window.setTimeout(() => {
      demoTimerRef.current = null;
      setDemoSwipeDir('none');
      setDemoCardIndex((idx) => idx + 1);
      setDemoFlipped(false);
      setDemoEnterAlt((v) => !v);
    }, 230);
  }, [demoSwipeDir]);

  useEffect(() => {
    return () => {
      if (demoTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(demoTimerRef.current);
        demoTimerRef.current = null;
      }
    };
  }, []);

  // Reset to Welcome step and manage focus save/restore when opening/closing
  useEffect(() => {
    if (onboardingModalOpen) {
      if (!wasOpenRef.current) {
        activeIndexRef.current = 0;
        prevIndexRef.current = 0;
        setStepDir('none');
        setActiveIndex(0);
        setDemoCardIndex(0);
        setDemoFlipped(true);
        setDemoSwipeDir('none');
        if (typeof document !== 'undefined') {
          previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
          const canMoveFocus =
            typeof document.hasFocus !== 'function' || document.hasFocus();
          if (canMoveFocus) {
            requestAnimationFrame(() => {
              headingRef.current?.focus({ preventScroll: true });
            });
          }
        }
      }
      wasOpenRef.current = true;
    } else {
      if (wasOpenRef.current) {
        const prevEl = previouslyFocusedRef.current;
        previouslyFocusedRef.current = null;
        if (prevEl && prevEl.isConnected && typeof prevEl.focus === 'function') {
          prevEl.focus({ preventScroll: true });
        }
      }
      wasOpenRef.current = false;
    }
  }, [onboardingModalOpen]);

  // Move focus to the heading when switching steps
  useEffect(() => {
    if (!onboardingModalOpen) {
      prevIndexRef.current = clampedIndex;
      return;
    }
    if (prevIndexRef.current !== clampedIndex) {
      prevIndexRef.current = clampedIndex;
      const canMoveFocus =
        typeof document === 'undefined' ||
        typeof document.hasFocus !== 'function' ||
        document.hasFocus();
      if (canMoveFocus) {
        headingRef.current?.focus({ preventScroll: true });
      }
    }
  }, [onboardingModalOpen, clampedIndex]);

  // Keyboard support: Escape skips immediately; Tab trapped inside onboarding; ArrowLeft / ArrowRight switch steps
  useEffect(() => {
    if (!onboardingModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Tab') {
        const container = containerRef.current;
        if (!container) return;
        const focusables = Array.from(
          container.querySelectorAll<HTMLElement>(
            'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) {
          e.preventDefault();
          headingRef.current?.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey) {
          if (!active || active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (!active || active === last || !container.contains(active)) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
        return;
      }
      if (e.key === 'Escape') {
        if (isTypingTarget(e.target)) return;
        e.preventDefault();
        dismissOnboarding();
        return;
      }
      if (e.key === 'Enter' && activeIndexRef.current === 0 && e.target === headingRef.current) {
        e.preventDefault();
        navigateToStep(1);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (getClosestFromTarget(e.target, 'fieldset, [role="radiogroup"]')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const cur = activeIndexRef.current;
        navigateToStep(isRtl ? cur - 1 : cur + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = activeIndexRef.current;
        navigateToStep(isRtl ? cur + 1 : cur - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onboardingModalOpen, isRtl, dismissOnboarding, navigateToStep]);

  if (!presence.mounted) return null;

  const themeModes: ReadonlyArray<{ id: ThemeMode; label: string }> = [
    { id: 'auto', label: t('themeAuto') },
    { id: 'light', label: t('themeLight') },
    { id: 'dark', label: t('themeDark') },
  ];

  const activeAccentName = t(`accentName_${accentColor}` as TranslationKey);
  const baseAccentScale = getAccentScale(accentColor, resolvedTheme);
  const demoParity: 1 | -1 = demoCardIndex % 2 === 0 ? 1 : -1;
  const stackPoses = getExpandedStackPoses(demoParity);
  const activeDemoCard = demoCards[demoCardIndex % demoCards.length];
  const paperLabelKeyMap: Record<CardPaperStyle, TranslationKey> = {
    clean: 'cardPaperCleanLabel',
    note: 'cardPaperNoteLabel',
    cotton: 'cardPaperCottonLabel',
    grid: 'cardPaperGridLabel',
  };
  const paperDescKeyMap: Record<CardPaperStyle, TranslationKey> = {
    clean: 'cardPaperCleanDesc',
    note: 'cardPaperNoteDesc',
    cotton: 'cardPaperCottonDesc',
    grid: 'cardPaperGridDesc',
  };
  const paperSlots = getCardPaperStackSlots(accentColor, isDark, cardPaperStyle, demoCardIndex);
  const showPaperStack = cardPaperStyle !== 'clean';
  const useLightNoteCta =
    showPaperStack && !isDark && (cardPaperStyle === 'note' || cardPaperStyle === 'cotton');
  const isSplitStep = slide.id === 'atmosphere' || slide.id === 'rhythm';
  const isMac = envInfo.platform === 'mac';
  const finishMode = resolveOnboardingFinishMode(totalCollectionCards, todayPendingCount);
  const zenShortcut = isMac ? '⌘⇧Z' : 'Ctrl+Shift+Z';

  return (
    <section
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-state={effectivePresenceState}
      data-step={slide.id}
      className="onboarding-welcome select-none"
    >
      <div className="onboarding-welcome-shell">
        {/* Minimal Top Bar: Centered Dots + Right Skip (respects macOS traffic lights) */}
        <header
          onMouseDown={startWindowDrag}
          onDoubleClick={handleWindowDoubleClick}
          className="onboarding-welcome-topbar"
        >
          <span aria-hidden="true" />

          <nav
            aria-label={t('onboardingPaginationLabel')}
            onMouseDown={(e) => e.stopPropagation()}
            className="onboarding-welcome-dots"
          >
            {ONBOARDING_SLIDES.map((item, idx) => {
              const isActive = idx === clampedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToStep(idx)}
                  aria-label={t('onboardingStepAria', {
                    current: idx + 1,
                    total: totalSteps,
                  })}
                  aria-current={isActive ? 'step' : undefined}
                  className="onboarding-dot-btn"
                >
                  <span
                    aria-hidden="true"
                    className={`onboarding-dot-pill ${isActive ? 'is-active' : ''}`}
                  />
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            data-onboarding-skip="true"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={dismissOnboarding}
            className="onboarding-welcome-skip-btn"
          >
            {t('onboardingSkipBtn')}
          </button>
        </header>

        {/* Main Center Stage */}
        <div className={`onboarding-welcome-main ${isSplitStep ? 'is-split' : ''}`}>
          <div
            key={slide.id}
            data-step-dir={stepDir}
            className={`onboarding-welcome-stage ${isWelcome ? 'is-welcome' : ''}`}
          >
            {isWelcome ? (
              /* Step 1: Serene Minimalist Welcome Arrival */
              <div className="onboarding-hero-welcome">
                <div className="onboarding-hero-emblem" aria-hidden="true">
                  <AnkiStudioLogo size={32} />
                </div>

                <div className="onboarding-welcome-copy onboarding-welcome-copy--hero">
                  <h1
                    ref={headingRef}
                    id={titleId}
                    tabIndex={-1}
                    className="onboarding-welcome-title onboarding-welcome-title--hero"
                  >
                    {t(slide.titleKey)}
                  </h1>
                  <p className="onboarding-welcome-desc onboarding-welcome-desc--hero">
                    {t(slide.descKey)}
                  </p>
                </div>

                <div className="onboarding-welcome-hero-cta">
                  <button
                    type="button"
                    data-onboarding-begin="true"
                    onClick={() => navigateToStep(1)}
                    className="onboarding-welcome-btn onboarding-welcome-btn--ink onboarding-welcome-btn--lg"
                  >
                    <span>{t('onboardingBeginBtn')}</span>
                    <BeginArrowIcon />
                  </button>
                </div>
              </div>
            ) : slide.id === 'toolbox' ? (
              /* Step 4: Unified 2×2 High-Signal Bento Finale */
              <>
                <div className="onboarding-welcome-copy">
                  <h1
                    ref={headingRef}
                    id={titleId}
                    tabIndex={-1}
                    className="onboarding-welcome-title"
                  >
                    {t(slide.titleKey)}
                  </h1>
                  <p className="onboarding-welcome-desc">{t(slide.descKey)}</p>
                </div>

                <div className="onboarding-bento-grid">
                  <article className="onboarding-bento-card">
                    <span className="onboarding-bento-icon" aria-hidden="true">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M17.2 5.4A9 9 0 1 0 19.6 15" />
                      </svg>
                    </span>
                    <div className="onboarding-bento-body">
                      <div className="onboarding-bento-head">
                        <h2 className="onboarding-bento-title">{t('zenModeBtn')}</h2>
                        <kbd className="onboarding-bento-kbd">{zenShortcut}</kbd>
                      </div>
                      <p className="onboarding-bento-desc">{t('onboardingStep3Desc')}</p>
                    </div>
                  </article>

                  <article className="onboarding-bento-card">
                    <span className="onboarding-bento-icon" aria-hidden="true">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7v5l3 2" />
                      </svg>
                    </span>
                    <div className="onboarding-bento-body">
                      <div className="onboarding-bento-head">
                        <h2 className="onboarding-bento-title">{t('onboardingTool1Title')}</h2>
                      </div>
                      <p className="onboarding-bento-desc">{t('onboardingTool1Desc')}</p>
                    </div>
                  </article>

                  <article className="onboarding-bento-card">
                    <span className="onboarding-bento-icon" aria-hidden="true">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <rect x="3" y="3" width="7" height="7" rx="1.5" />
                        <rect x="14" y="3" width="7" height="7" rx="1.5" />
                        <rect x="14" y="14" width="7" height="7" rx="1.5" />
                        <rect x="3" y="14" width="7" height="7" rx="1.5" />
                      </svg>
                    </span>
                    <div className="onboarding-bento-body">
                      <div className="onboarding-bento-head">
                        <h2 className="onboarding-bento-title">{t('onboardingTool2Title')}</h2>
                        <kbd className="onboarding-bento-kbd">B</kbd>
                      </div>
                      <p className="onboarding-bento-desc">{t('onboardingTool2Desc')}</p>
                    </div>
                  </article>

                  <article className="onboarding-bento-card">
                    <span className="onboarding-bento-icon" aria-hidden="true">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m12 2 9 5-9 5-9-5 9-5Z" />
                        <path d="m3 12 9 5 9-5" />
                        <path d="m3 17 9 5 9-5" />
                      </svg>
                    </span>
                    <div className="onboarding-bento-body">
                      <div className="onboarding-bento-head">
                        <h2 className="onboarding-bento-title">{t('onboardingTool4Title')}</h2>
                      </div>
                      <p className="onboarding-bento-desc">{t('onboardingTool4Desc')}</p>
                    </div>
                  </article>
                </div>
              </>
            ) : (
              /* Steps 2 & 3: Option A Split-Screen Inspector + 1:1 True-Scale Stage */
              <div className="onboarding-split">
                <div className="onboarding-split-controls">
                  <div className="onboarding-welcome-copy onboarding-welcome-copy--split">
                    <h1
                      ref={headingRef}
                      id={titleId}
                      tabIndex={-1}
                      className="onboarding-welcome-title"
                    >
                      {t(slide.titleKey)}
                    </h1>
                    <p className="onboarding-welcome-desc">{t(slide.descKey)}</p>
                  </div>

                  {slide.id === 'atmosphere' ? (
                    <div className="onboarding-split-groups">
                      <fieldset className="onboarding-control-group is-full">
                        <legend className="onboarding-control-label">
                          {t('settingsThemeModeTitle')}
                        </legend>
                        <div className="onboarding-segmented-track is-grid-3">
                          {themeModes.map((opt) => {
                            const active = theme === opt.id;
                            return (
                              <label
                                key={opt.id}
                                data-selected={active ? 'true' : 'false'}
                                className="onboarding-seg-pill"
                              >
                                <input
                                  type="radio"
                                  name="onboarding-theme-mode"
                                  value={opt.id}
                                  checked={active}
                                  onChange={() => {
                                    runThemeViewTransition(() => {
                                      appActions.setTheme(opt.id);
                                    });
                                  }}
                                  className="sr-only"
                                />
                                <ThemeModeMiniGlyph mode={opt.id} />
                                <span className="truncate">{opt.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      <div className="onboarding-control-group is-full">
                        <div className="onboarding-control-label-row">
                          <span id={accentLabelId} className="onboarding-control-label">
                            {t('settingsThemeColorTitle')}
                          </span>
                          <span className="onboarding-control-value">{activeAccentName}</span>
                        </div>
                        <div
                          role="radiogroup"
                          aria-labelledby={accentLabelId}
                          className="onboarding-accent-grid"
                        >
                          {ACCENT_COLOR_LIST.map((a, swatchIdx) => {
                            const active = accentColor === a.id;
                            const modeScale = isDark ? a.dark : a.light;
                            const accentName = t(`accentName_${a.id}` as TranslationKey);
                            return (
                              <button
                                key={a.id}
                                ref={(el) => {
                                  accentBtnRefs.current[swatchIdx] = el;
                                }}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                tabIndex={active ? 0 : -1}
                                data-selected={active ? 'true' : 'false'}
                                onClick={() => {
                                  runThemeViewTransition(() => {
                                    appActions.setAccentColor(a.id);
                                  });
                                }}
                                onKeyDown={(e) => {
                                  let delta = 0;
                                  if (e.key === 'ArrowRight') delta = isRtl ? -1 : 1;
                                  else if (e.key === 'ArrowLeft') delta = isRtl ? 1 : -1;
                                  else if (e.key === 'ArrowDown') delta = 2;
                                  else if (e.key === 'ArrowUp') delta = -2;
                                  else return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const total = ACCENT_COLOR_LIST.length;
                                  const nextIdx = (swatchIdx + delta + total) % total;
                                  const next = ACCENT_COLOR_LIST[nextIdx];
                                  runThemeViewTransition(() => {
                                    appActions.setAccentColor(next.id);
                                  });
                                  accentBtnRefs.current[nextIdx]?.focus();
                                }}
                                className="onboarding-accent-chip"
                              >
                                <span
                                  aria-hidden="true"
                                  style={{ '--swatch-color': modeScale.brand } as React.CSSProperties}
                                  className="onboarding-accent-swatch is-sm"
                                />
                                <span className="onboarding-accent-name">{accentName}</span>
                                {active && (
                                  <CheckIcon
                                    className="w-3.5 h-3.5 text-[var(--brand-text)] ms-auto shrink-0"
                                    strokeWidth={2.6}
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="onboarding-split-groups">
                      <div className="onboarding-control-group is-full">
                        <span id={paperLabelId} className="onboarding-control-label">
                          {t('reviewCardPaperTitle')}
                        </span>
                        <div
                          role="radiogroup"
                          aria-labelledby={paperLabelId}
                          className="onboarding-paper-grid"
                        >
                          {CARD_PAPER_STYLES.map((styleId: CardPaperStyle, idx) => {
                            const active = cardPaperStyle === styleId;
                            const pal = getCardPaperPalette(accentColor, isDark, styleId);
                            const isTextured = styleId === 'note' || styleId === 'cotton';
                            const thumbStyle: React.CSSProperties =
                              styleId === 'grid'
                                ? {
                                    backgroundColor: pal.topBg,
                                    borderColor: pal.topBorder,
                                    backgroundImage: isDark
                                      ? 'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.28) 0.8px, transparent 0)'
                                      : 'radial-gradient(circle at 1px 1px, rgba(124,110,90,0.36) 0.8px, transparent 0)',
                                    backgroundSize: '7px 7px',
                                    backgroundPosition: '3px 3px',
                                  }
                                : {
                                    backgroundColor: pal.topBg,
                                    borderColor: pal.topBorder,
                                    ...(isTextured ? { backgroundSize: '104px 104px' } : {}),
                                  };
                            return (
                              <button
                                key={styleId}
                                ref={(el) => {
                                  paperBtnRefs.current[idx] = el;
                                }}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                tabIndex={active ? 0 : -1}
                                data-paper-style={styleId}
                                data-selected={active ? 'true' : 'false'}
                                onClick={() => {
                                  void appActions.updatePreferences({ cardPaperStyle: styleId });
                                }}
                                onKeyDown={(e) => {
                                  let delta = 0;
                                  if (e.key === 'ArrowRight') delta = isRtl ? -1 : 1;
                                  else if (e.key === 'ArrowLeft') delta = isRtl ? 1 : -1;
                                  else if (e.key === 'ArrowDown') delta = 2;
                                  else if (e.key === 'ArrowUp') delta = -2;
                                  else return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const nextIdx =
                                    (idx + delta + CARD_PAPER_STYLES.length) %
                                    CARD_PAPER_STYLES.length;
                                  const nextStyle = CARD_PAPER_STYLES[nextIdx];
                                  void appActions.updatePreferences({ cardPaperStyle: nextStyle });
                                  paperBtnRefs.current[nextIdx]?.focus();
                                }}
                                className="onboarding-paper-card"
                              >
                                <span className="onboarding-paper-thumb" aria-hidden="true">
                                  {styleId !== 'clean' && (
                                    <>
                                      <span
                                        className="onboarding-paper-thumb-layer is-back"
                                        style={{
                                          backgroundColor: pal.underWarmBg,
                                          borderColor: pal.underWarmBorder,
                                        }}
                                      />
                                      <span
                                        className="onboarding-paper-thumb-layer is-mid"
                                        style={{
                                          backgroundColor: pal.underCoolBg,
                                          borderColor: pal.underCoolBorder,
                                        }}
                                      />
                                    </>
                                  )}
                                  <span
                                    className={`onboarding-paper-thumb-top ${
                                      isTextured ? pal.surfaceClass : ''
                                    }`}
                                    style={thumbStyle}
                                  />
                                </span>
                                <span className="onboarding-paper-card-copy">
                                  <span className="onboarding-paper-card-title">
                                    {t(paperLabelKeyMap[styleId])}
                                  </span>
                                  <span className="onboarding-paper-card-desc">
                                    {t(paperDescKeyMap[styleId])}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <fieldset className="onboarding-control-group is-full">
                        <legend className="onboarding-control-label">
                          {t('settingsAnswerButtonsTitle')}
                        </legend>
                        <div className="onboarding-answer-grid">
                          <label
                            data-selected={answerButtonMode === 'binary' ? 'true' : 'false'}
                            className="onboarding-answer-option"
                          >
                            <input
                              type="radio"
                              name="onboarding-answer-mode"
                              value="binary"
                              checked={answerButtonMode === 'binary'}
                              onChange={() => {
                                void appActions.updatePreferences({ answerButtonMode: 'binary' });
                                setDemoFlipped(true);
                              }}
                              className="sr-only"
                            />
                            <span className="onboarding-answer-option-title">
                              {t('answerButtonsBinary')}
                            </span>
                            <span className="onboarding-answer-option-hint">
                              {`${t('rateAgain')} · ${t('rateGood')}`}
                            </span>
                          </label>

                          <label
                            data-selected={answerButtonMode === 'four' ? 'true' : 'false'}
                            className="onboarding-answer-option"
                          >
                            <input
                              type="radio"
                              name="onboarding-answer-mode"
                              value="four"
                              checked={answerButtonMode === 'four'}
                              onChange={() => {
                                void appActions.updatePreferences({ answerButtonMode: 'four' });
                                setDemoFlipped(true);
                              }}
                              className="sr-only"
                            />
                            <span className="onboarding-answer-option-title">
                              {t('answerButtonsFour')}
                            </span>
                            <span className="onboarding-answer-option-hint">
                              {`${t('rateAgain')} · ${t('rateHard')} · ${t('rateGood')} · ${t('rateEasy')}`}
                            </span>
                          </label>
                        </div>
                      </fieldset>
                    </div>
                  )}
                </div>

                {/* Embedded Left Navigation Footer */}
                <footer className="onboarding-split-footer">
                  <button
                    type="button"
                    onClick={() => navigateToStep(activeIndexRef.current - 1)}
                    className="onboarding-welcome-btn onboarding-welcome-btn--ghost"
                  >
                    <ChevronLeftIcon
                      className="w-3.5 h-3.5 shrink-0 rtl:scale-x-[-1]"
                      strokeWidth={2.1}
                    />
                    <span>{t('onboardingPrevBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigateToStep(activeIndexRef.current + 1)}
                    className="onboarding-welcome-btn onboarding-welcome-btn--primary"
                  >
                    <span>{t('onboardingNextBtn')}</span>
                    <ChevronRightIcon
                      className="w-3.5 h-3.5 shrink-0 rtl:scale-x-[-1]"
                      strokeWidth={2.2}
                    />
                  </button>
                </footer>

                {/* Right 1:1 True-Scale Preview Stage (Zero Fake Window Chrome) */}
                <div className="onboarding-split-stage">
                  {slide.id === 'atmosphere' ? (
                    <div
                      className="onboarding-preview-frame onboarding-preview-frame--bleed"
                      aria-hidden="true"
                    >
                      <div className="onboarding-preview-dashboard onboarding-preview-dashboard--real">
                        <div className="onboarding-pv-sidebar onboarding-pv-sidebar--real">
                          <div className="onboarding-pv-sidebar-brand is-real">
                            <AnkiStudioLogo size={17} />
                            <span>Anki Studio</span>
                          </div>
                          <div className="onboarding-pv-nav">
                            <span className="onboarding-pv-nav-item is-real is-active">
                              {t('navDashboard')}
                            </span>
                            <span className="onboarding-pv-nav-item is-real">
                              {t('navLibrary')}
                            </span>
                            <span className="onboarding-pv-nav-item is-real">
                              {t('navStats')}
                            </span>
                          </div>
                          <div className="onboarding-pv-deck-list">
                            {previewDecks.map((d, idx) => {
                              const deckScale = deriveDeckScale(baseAccentScale, idx);
                              return (
                                <div key={d.id} className="onboarding-pv-deck-row is-real">
                                  <span
                                    className="onboarding-pv-deck-dot is-real"
                                    style={{ backgroundColor: deckScale.brand }}
                                  />
                                  <span className="onboarding-pv-deck-name">{d.name}</span>
                                  <span className="onboarding-pv-deck-due tabular-nums">
                                    {d.due}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <div className="onboarding-pv-main onboarding-pv-main--real">
                          <div className="onboarding-pv-greeting is-real">
                            <div className="onboarding-pv-greeting-copy">
                              <span className="onboarding-pv-greeting-title is-real">
                                {t('navDashboard')}
                              </span>
                              <span className="onboarding-pv-greeting-streak is-real">
                                {t('streakDays', { n: previewStreakDisplay })}
                              </span>
                            </div>
                            {showIllustrations !== false && (
                              <div className="onboarding-pv-coco" aria-hidden="true" />
                            )}
                          </div>

                          <div className="onboarding-pv-hero is-real">
                            <div className="onboarding-pv-hero-left">
                              <svg
                                className="onboarding-pv-ring is-real"
                                viewBox="0 0 36 36"
                                aria-hidden="true"
                              >
                                <circle
                                  cx="18"
                                  cy="18"
                                  r="14"
                                  fill="none"
                                  stroke="var(--dashboard-track)"
                                  strokeWidth="3.5"
                                />
                                <circle
                                  cx="18"
                                  cy="18"
                                  r="14"
                                  fill="none"
                                  stroke="var(--brand)"
                                  strokeWidth="3.5"
                                  strokeLinecap="round"
                                  strokeDasharray="88"
                                  strokeDashoffset="32"
                                  transform="rotate(-90 18 18)"
                                />
                              </svg>
                              <div className="onboarding-pv-hero-metric">
                                <span className="onboarding-pv-hero-num is-real tabular-nums">
                                  {t('remainingCards', { n: previewPendingDisplay })}
                                </span>
                                <span className="onboarding-pv-hero-sub is-real">
                                  {t('todayProgressTitle')}
                                </span>
                              </div>
                            </div>
                            <span className="onboarding-pv-hero-cta is-real">
                              {t('startTodayStudy')}
                            </span>
                          </div>

                          <div className="onboarding-pv-cards is-grid-2">
                            {previewDecks.map((d, idx) => {
                              const deckScale = deriveDeckScale(baseAccentScale, idx);
                              return (
                                <div key={d.id} className="onboarding-pv-card is-real">
                                  <div className="onboarding-pv-card-head">
                                    <span className="onboarding-pv-card-title is-real">
                                      {d.name}
                                    </span>
                                    <span className="onboarding-pv-card-pct is-real tabular-nums">
                                      {d.mastery}%
                                    </span>
                                  </div>
                                  <div className="onboarding-pv-bar is-real">
                                    <span
                                      style={{
                                        width: `${d.mastery}%`,
                                        backgroundColor: deckScale.brand,
                                      }}
                                    />
                                  </div>
                                  <div className="onboarding-pv-card-foot">
                                    <span className="onboarding-pv-card-due is-real tabular-nums">
                                      {t('dueReviewPill', { n: d.due })}
                                    </span>
                                    <span
                                      className="onboarding-pv-card-play is-real"
                                      style={{
                                        backgroundColor: deckScale.brandSoft,
                                        borderColor: deckScale.brandBorder,
                                        color: deckScale.brandText,
                                      }}
                                    >
                                      <PlayTriangleIcon className="w-2.5 h-2.5 rtl:scale-x-[-1]" />
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="onboarding-preview-frame onboarding-preview-frame--stage">
                      <div className="onboarding-preview-reviewer onboarding-preview-reviewer--interactive">
                        {showPaperStack && (
                          <div
                            className="onboarding-pv-rev-glow"
                            style={{ color: paperSlots.current.ambientGlow }}
                          />
                        )}
                        <div className="onboarding-pv-rev-progress">
                          <span
                            style={{
                              width: `${((demoCardIndex % demoCards.length) + 1) * 33.3}%`,
                            }}
                          />
                        </div>

                        <div className="onboarding-pv-rev-topbar">
                          <span className="onboarding-pv-rev-hint">
                            {t('onboardingTryCardHint')}
                          </span>
                          <span className="onboarding-pv-rev-count tabular-nums">
                            {`${(demoCardIndex % demoCards.length) + 1} / ${demoCards.length}`}
                          </span>
                        </div>

                        <div className="onboarding-pv-rev-stack">
                          {showPaperStack && (
                            <>
                              <div
                                aria-hidden="true"
                                className={`onboarding-pv-rev-under is-back ${paperSlots.surfaceClass}`}
                                style={{
                                  backgroundColor: paperSlots.afterNext.bg,
                                  borderColor: paperSlots.afterNext.border,
                                  boxShadow: paperSlots.underShadow,
                                  transform: formatStackTransform(stackPoses.layer2),
                                }}
                              />
                              <div
                                aria-hidden="true"
                                className={`onboarding-pv-rev-under is-mid ${paperSlots.surfaceClass}`}
                                style={{
                                  backgroundColor: paperSlots.next.bg,
                                  borderColor: paperSlots.next.border,
                                  boxShadow: paperSlots.underShadow,
                                  transform: formatStackTransform(stackPoses.layer1),
                                }}
                              />
                            </>
                          )}
                          <div
                            key={demoCardIndex}
                            onClick={() => {
                              if (!demoFlipped && demoSwipeDir === 'none') {
                                setDemoFlipped(true);
                              }
                            }}
                            className={`onboarding-pv-rev-card ${
                              showPaperStack ? paperSlots.surfaceClass : ''
                            } ${
                              demoSwipeDir === 'left'
                                ? 'reviewer-card-swipe-left'
                                : demoSwipeDir === 'right'
                                ? 'reviewer-card-swipe-right'
                                : demoCardIndex > 0
                                ? demoEnterAlt
                                  ? 'onboarding-demo-rise-alt'
                                  : 'onboarding-demo-rise'
                                : ''
                            } ${!demoFlipped ? 'is-flippable' : ''}`}
                            style={
                              showPaperStack
                                ? ({
                                    ...paperSlots.current.cssVars,
                                    backgroundColor: paperSlots.current.bg,
                                    borderColor: paperSlots.current.border,
                                    boxShadow: paperSlots.topShadow,
                                  } as React.CSSProperties)
                                : undefined
                            }
                          >
                            <div className="onboarding-pv-rev-front">
                              <div className="onboarding-pv-rev-word">{activeDemoCard.front}</div>
                              <div className="onboarding-pv-rev-phonetic">{activeDemoCard.sub}</div>
                            </div>
                            {demoFlipped && (
                              <>
                                <div className="onboarding-pv-rev-divider" />
                                <div className="onboarding-pv-rev-back">
                                  <span className="onboarding-pv-rev-meaning">
                                    {activeDemoCard.meaning}
                                  </span>
                                  <span className="onboarding-pv-rev-example">
                                    {activeDemoCard.example}
                                  </span>
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="onboarding-pv-rev-dock-wrap">
                          {!demoFlipped ? (
                            <button
                              type="button"
                              onClick={() => {
                                appActions.trackFeature('onboarding_try_card');
                                setDemoFlipped(true);
                              }}
                              style={
                                useLightNoteCta
                                  ? {
                                      backgroundColor:
                                        'color-mix(in srgb, var(--brand) 76%, #1E1915)',
                                      color: '#FAF6F0',
                                      boxShadow:
                                        '0 6px 18px rgba(36, 28, 22, 0.22), inset 0 1px 0 rgba(255, 250, 240, 0.16)',
                                    }
                                  : undefined
                              }
                              className="onboarding-pv-rev-reveal-btn"
                            >
                              {t('showAnswerBtn')}
                            </button>
                          ) : answerButtonMode === 'binary' ? (
                            <div className="onboarding-pv-rev-dock onboarding-pv-rev-dock--binary">
                              <button
                                type="button"
                                onClick={() => handleDemoRate(1)}
                                className="onboarding-pv-rate is-again"
                              >
                                <strong>{t('rateAgain')}</strong>
                                <em>10m</em>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDemoRate(3)}
                                className="onboarding-pv-rate is-good"
                              >
                                <strong>{t('rateGood')}</strong>
                                <em>4d</em>
                              </button>
                            </div>
                          ) : (
                            <div className="onboarding-pv-rev-dock onboarding-pv-rev-dock--four">
                              <button
                                type="button"
                                onClick={() => handleDemoRate(1)}
                                className="onboarding-pv-rate is-again"
                              >
                                <strong>{t('rateAgain')}</strong>
                                <em>10m</em>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDemoRate(2)}
                                className="onboarding-pv-rate is-hard"
                              >
                                <strong>{t('rateHard')}</strong>
                                <em>1d</em>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDemoRate(3)}
                                className="onboarding-pv-rate is-good"
                              >
                                <strong>{t('rateGood')}</strong>
                                <em>4d</em>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDemoRate(4)}
                                className="onboarding-pv-rate is-easy"
                              >
                                <strong>{t('rateEasy')}</strong>
                                <em>9d</em>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Clean Bottom Navigation (Step 4 finale only; Steps 2 & 3 embed footer inside left split pane) */}
        {isLast && (
          <footer className="onboarding-welcome-footer">
            <button
              type="button"
              onClick={() => navigateToStep(activeIndexRef.current - 1)}
              className="onboarding-welcome-btn onboarding-welcome-btn--ghost"
            >
              <ChevronLeftIcon
                className="w-3.5 h-3.5 shrink-0 rtl:scale-x-[-1]"
                strokeWidth={2.1}
              />
              <span>{t('onboardingPrevBtn')}</span>
            </button>

            <div className="onboarding-welcome-actions">
              {!isLast && (
                <button
                  type="button"
                  onClick={() => navigateToStep(activeIndexRef.current + 1)}
                  className="onboarding-welcome-btn onboarding-welcome-btn--primary"
                >
                  <span>{t('onboardingNextBtn')}</span>
                  <ChevronRightIcon
                    className="w-3.5 h-3.5 shrink-0 rtl:scale-x-[-1]"
                    strokeWidth={2.2}
                  />
                </button>
              )}

              {isLast && finishMode === 'study' && (
                <>
                  <button
                    type="button"
                    data-onboarding-action="explore"
                    onClick={handleExplore}
                    className="onboarding-welcome-btn onboarding-welcome-btn--secondary"
                  >
                    {t('onboardingExploreBtn')}
                  </button>
                  <button
                    type="button"
                    data-onboarding-action="start-study"
                    onClick={handleStartStudy}
                    className="onboarding-welcome-btn onboarding-welcome-btn--primary"
                  >
                    <span>{t('onboardingStartStudyBtn')}</span>
                    <BeginArrowIcon />
                  </button>
                </>
              )}

              {isLast && finishMode === 'empty' && (
                <>
                  <button
                    type="button"
                    data-onboarding-action="enter-workspace"
                    onClick={handleEnterWorkspace}
                    className="onboarding-welcome-btn onboarding-welcome-btn--ghost"
                  >
                    {t('onboardingExploreBtn')}
                  </button>
                  <button
                    type="button"
                    data-onboarding-action="import-apkg"
                    onClick={handleImportApkg}
                    className="onboarding-welcome-btn onboarding-welcome-btn--secondary"
                  >
                    {t('onboardingImportApkgBtn')}
                  </button>
                  <button
                    type="button"
                    data-onboarding-action="create-first-card"
                    onClick={handleCreateFirstCard}
                    className="onboarding-welcome-btn onboarding-welcome-btn--primary"
                  >
                    <span>{t('onboardingCreateFirstCardBtn')}</span>
                    <BeginArrowIcon />
                  </button>
                </>
              )}

              {isLast && finishMode === 'explore' && (
                <button
                  type="button"
                  data-onboarding-action="enter-workspace"
                  onClick={handleEnterWorkspace}
                  className="onboarding-welcome-btn onboarding-welcome-btn--primary"
                >
                  <span>{t('onboardingExploreBtn')}</span>
                  <BeginArrowIcon />
                </button>
              )}
            </div>
          </footer>
        )}
      </div>
    </section>
  );
};
