import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { usePresence } from '../../hooks/usePresence';
import {
  isRtlLanguage,
  translate,
  type TranslationKey,
} from '../../i18n/translations';
import { appActions, type ThemeMode, useAppStore } from '../../stores/useAppStore';
import { getClosestFromTarget, isTypingTarget } from '../../utils/domTarget';
import {
  ONBOARDING_SLIDES,
  type OnboardingSlide,
} from '../../utils/onboarding';
import { ACCENT_COLOR_LIST, resolveThemeMode } from '../../utils/themeTokens';
import { runThemeViewTransition } from '../../utils/viewTransition';
import { AnkiStudioLogo } from './AnkiStudioLogo';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from './Icons';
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

export const OnboardingModal: React.FC = () => {
  const {
    onboardingModalOpen,
    onboardingManualOpen,
    resolvedLang,
    accentColor,
    theme,
    systemDark,
    answerButtonMode,
    envInfo,
    decks,
    dashboard,
  } = useAppStore();

  const [activeIndex, setActiveIndex] = useState(0);
  const [stepDir, setStepDir] = useState<'none' | 'forward' | 'backward'>('none');
  const titleId = useId();
  const accentLabelId = useId();
  const containerRef = useRef<HTMLElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const accentBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const wasOpenRef = useRef(false);
  const prevIndexRef = useRef(0);
  const activeIndexRef = useRef(0);

  const t = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);

  const totalSteps = ONBOARDING_SLIDES.length;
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
    const topDecks = decks.filter((d) => !d.isChild).slice(0, 3);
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
    ];
  }, [decks]);

  const previewPendingDisplay = totalCollectionCards > 0 ? todayPendingCount : 28;
  const previewStreakDisplay = streakDays > 0 ? streakDays : 7;
  const previewDeckLabel = previewDecks[0]?.name || 'Anki Studio';

  const bootImmediateRef = useRef(onboardingModalOpen && !onboardingManualOpen);
  if (!onboardingModalOpen) {
    bootImmediateRef.current = false;
  }
  const presence = usePresence(onboardingModalOpen, 180);
  const effectivePresenceState =
    bootImmediateRef.current && presence.state === 'entering' ? 'entered' : presence.state;

  const dismissOnboarding = useCallback(() => {
    appActions.completeOnboardingModal();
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
      activeIndexRef.current = target;
      setStepDir(visualDir);
      setActiveIndex(target);
    },
    [isRtl, totalSteps]
  );

  // Reset to Welcome step and manage focus save/restore when opening/closing
  useEffect(() => {
    if (onboardingModalOpen) {
      if (!wasOpenRef.current) {
        activeIndexRef.current = 0;
        prevIndexRef.current = 0;
        setStepDir('none');
        setActiveIndex(0);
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
  const activePaperName = t(`accentAtmoPaper_${accentColor}` as TranslationKey);
  const isMac = envInfo.platform === 'mac';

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
        <header className="onboarding-welcome-topbar">
          <span aria-hidden="true" />

          <nav aria-label={t('onboardingPaginationLabel')} className="onboarding-welcome-dots">
            {ONBOARDING_SLIDES.map((item, idx) => {
              const isActive = idx === clampedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToStep(idx)}
                  aria-label={t('whatsNewStepAria', {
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
            onClick={dismissOnboarding}
            className="onboarding-welcome-skip-btn"
          >
            {t('onboardingSkipBtn')}
          </button>
        </header>

        {/* Main Center Stage */}
        <div className="onboarding-welcome-main">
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
            ) : slide.id === 'zen' ? (
              /* Step 4: Minimalist Zen Mode & Natural Soundscapes */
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

                <div className="onboarding-preview-frame onboarding-preview-frame--zen" aria-hidden="true">
                  <div className="onboarding-preview-zen">
                    <div className="onboarding-pv-zen-enso">
                      <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
                        <path
                          d="M55.5 14.5C43.2 7.2 26.8 9.8 17.6 21.1C8.1 32.8 9.7 50.1 21.1 59.8C32.7 69.7 50.3 68.5 60.4 57.1C69.1 47.2 70.1 32.6 63.3 22.1"
                          stroke="currentColor"
                          strokeWidth="4.2"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                    <p className="onboarding-pv-zen-cue">{t('onboardingZenPreviewCue')}</p>
                    <div className="onboarding-pv-zen-pills">
                      <span>{t('zenAmbienceSilent')}</span>
                      <span className="is-active">{t('zenAmbienceRain')}</span>
                      <span>{t('zenAmbienceWind')}</span>
                      <span>{t('zenAmbienceWarmth')}</span>
                    </div>
                  </div>
                </div>

                <div className="onboarding-feature-grid">
                  <div className="onboarding-feature-card">
                    <div className="onboarding-feature-title">{t('onboardingZenFeat1Title')}</div>
                    <p className="onboarding-feature-desc">{t('onboardingZenFeat1Desc')}</p>
                  </div>
                  <div className="onboarding-feature-card">
                    <div className="onboarding-feature-title">{t('onboardingZenFeat2Title')}</div>
                    <p className="onboarding-feature-desc">{t('onboardingZenFeat2Desc')}</p>
                  </div>
                  <div className="onboarding-feature-card">
                    <div className="onboarding-feature-title">{t('onboardingZenFeat3Title')}</div>
                    <p className="onboarding-feature-desc">{t('onboardingZenFeat3Desc')}</p>
                  </div>
                </div>
              </>
            ) : slide.id === 'toolbox' ? (
              /* Step 5: Core Studio Capabilities Showcase */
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

                <div className="onboarding-toolbox-grid">
                  <article className="onboarding-toolbox-card">
                    <div className="onboarding-toolbox-art" aria-hidden="true">
                      <div className="countdown-illustration-glyph" data-accent={accentColor} />
                    </div>
                    <h2 className="onboarding-toolbox-title">{t('onboardingTool1Title')}</h2>
                    <p className="onboarding-toolbox-desc">{t('onboardingTool1Desc')}</p>
                  </article>

                  <article className="onboarding-toolbox-card">
                    <div className="onboarding-toolbox-art" aria-hidden="true">
                      <div className="whats-new-custom-study-glyph" data-accent={accentColor} />
                    </div>
                    <h2 className="onboarding-toolbox-title">{t('onboardingTool2Title')}</h2>
                    <p className="onboarding-toolbox-desc">{t('onboardingTool2Desc')}</p>
                  </article>

                  <article className="onboarding-toolbox-card">
                    <div className="onboarding-toolbox-art" aria-hidden="true">
                      <div className="vacation-illustration-glyph" data-accent={accentColor} />
                    </div>
                    <h2 className="onboarding-toolbox-title">{t('onboardingTool3Title')}</h2>
                    <p className="onboarding-toolbox-desc">{t('onboardingTool3Desc')}</p>
                  </article>
                </div>
              </>
            ) : (
              /* Steps 2 & 3: Streamlined Live Preview + Focused Controls */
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
                  {slide.id !== 'atmosphere' && (
                    <p className="onboarding-welcome-desc">{t(slide.descKey)}</p>
                  )}
                </div>

                {/* Step Controls Strip — Above Preview for Natural Top-Down Flow */}
                {slide.id === 'atmosphere' ? (
                  <div className="onboarding-controls-bar">
                    <fieldset className="onboarding-theme-fieldset">
                      <legend className="sr-only">{t('settingsThemeModeTitle')}</legend>
                      <div className="onboarding-theme-row">
                        {themeModes.map((opt) => {
                          const active = theme === opt.id;
                          return (
                            <label
                              key={opt.id}
                              data-selected={active ? 'true' : 'false'}
                              className="onboarding-choice-pill"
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

                    <span className="onboarding-controls-sep" aria-hidden="true" />

                    <div
                      role="radiogroup"
                      aria-labelledby={accentLabelId}
                      className="onboarding-accent-row"
                    >
                      <span id={accentLabelId} className="sr-only">
                        {t('settingsThemeColorTitle')}
                      </span>
                      {ACCENT_COLOR_LIST.map((a, swatchIdx) => {
                        const active = accentColor === a.id;
                        const modeScale = isDark ? a.dark : a.light;
                        const fullLabel = t(`accentName_${a.id}` as TranslationKey);
                        const paperLabel = t(`accentAtmoPaper_${a.id}` as TranslationKey);
                        const tooltipText = `${fullLabel} · ${paperLabel}`;
                        return (
                          <Tooltip key={a.id} variant="compact" content={tooltipText}>
                            <button
                              ref={(el) => {
                                accentBtnRefs.current[swatchIdx] = el;
                              }}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              aria-label={tooltipText}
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
                                else if (e.key === 'ArrowDown') delta = 1;
                                else if (e.key === 'ArrowUp') delta = -1;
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
                              style={{ '--swatch-color': modeScale.brand } as React.CSSProperties}
                              className="onboarding-accent-swatch"
                            >
                              {active && (
                                <CheckIcon
                                  className="w-3.5 h-3.5 text-white"
                                  strokeWidth={2.7}
                                />
                              )}
                            </button>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <fieldset className="onboarding-answer-fieldset">
                    <legend className="sr-only">{t('settingsAnswerButtonsTitle')}</legend>
                    <div className="onboarding-answer-cards">
                      <label
                        data-selected={answerButtonMode === 'binary' ? 'true' : 'false'}
                        className="onboarding-answer-card"
                      >
                        <input
                          type="radio"
                          name="onboarding-answer-mode"
                          value="binary"
                          checked={answerButtonMode === 'binary'}
                          onChange={() => {
                            void appActions.updatePreferences({ answerButtonMode: 'binary' });
                          }}
                          className="sr-only"
                        />
                        <div className="onboarding-answer-card-head">
                          <span className="onboarding-answer-card-title">
                            {t('answerButtonsBinary')}
                          </span>
                          <span className="onboarding-rec-badge">
                            {t('onboardingRecommendedTag')}
                          </span>
                        </div>
                        {isMac && (
                          <span className="onboarding-answer-card-hint">
                            {t('onboardingMacSwipeHint')}
                          </span>
                        )}
                      </label>

                      <label
                        data-selected={answerButtonMode === 'four' ? 'true' : 'false'}
                        className="onboarding-answer-card"
                      >
                        <input
                          type="radio"
                          name="onboarding-answer-mode"
                          value="four"
                          checked={answerButtonMode === 'four'}
                          onChange={() => {
                            void appActions.updatePreferences({ answerButtonMode: 'four' });
                          }}
                          className="sr-only"
                        />
                        <div className="onboarding-answer-card-head">
                          <span className="onboarding-answer-card-title">
                            {t('answerButtonsFour')}
                          </span>
                        </div>
                        <span className="onboarding-answer-card-hint">
                          {`${t('rateAgain')} · ${t('rateHard')} · ${t('rateGood')} · ${t('rateEasy')}`}
                        </span>
                      </label>
                    </div>
                  </fieldset>
                )}

                {/* Live Studio Preview Window (Minimal, Calm, Zero Noise) */}
                <div className="onboarding-preview-frame" aria-hidden="true">
                  <div className="onboarding-preview-chrome">
                    <span className="onboarding-preview-lights">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="onboarding-preview-chrome-title">
                      {slide.id === 'atmosphere' ? 'Anki Studio' : previewDeckLabel}
                    </span>
                    <span className="onboarding-preview-chrome-meta">
                      {slide.id === 'atmosphere'
                        ? `${activeAccentName} · ${activePaperName}`
                        : answerButtonMode === 'binary'
                        ? t('answerButtonsBinary')
                        : t('answerButtonsFour')}
                    </span>
                  </div>

                  {slide.id === 'atmosphere' ? (
                    <div className="onboarding-preview-dashboard">
                      {/* Slim Miniature Sidebar */}
                      <div className="onboarding-pv-sidebar">
                        <div className="onboarding-pv-sidebar-brand">
                          <AnkiStudioLogo size={13} />
                          <span>Anki Studio</span>
                        </div>
                        <div className="onboarding-pv-nav">
                          <span className="onboarding-pv-nav-item is-active">{t('navDashboard')}</span>
                          <span className="onboarding-pv-nav-item">{t('navLibrary')}</span>
                          <span className="onboarding-pv-nav-item">{t('navStats')}</span>
                        </div>
                        <div className="onboarding-pv-deck-list">
                          {previewDecks.map((d) => (
                            <div key={d.id} className="onboarding-pv-deck-row">
                              <span className="onboarding-pv-deck-dot" />
                              <span className="onboarding-pv-deck-name">{d.name}</span>
                              <span className="onboarding-pv-deck-due tabular-nums">{d.due}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Calm, Streamlined Miniature Main Dashboard (No Cluttered Heatmap) */}
                      <div className="onboarding-pv-main">
                        <div className="onboarding-pv-greeting">
                          <span className="onboarding-pv-greeting-title">{t('navDashboard')}</span>
                          <span className="onboarding-pv-greeting-streak">
                            {t('streakDays', { n: previewStreakDisplay })}
                          </span>
                        </div>

                        {/* Hero Progress Card */}
                        <div className="onboarding-pv-hero">
                          <div className="onboarding-pv-hero-left">
                            <svg className="onboarding-pv-ring" viewBox="0 0 36 36" aria-hidden="true">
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
                                strokeDashoffset="34"
                                transform="rotate(-90 18 18)"
                              />
                            </svg>
                            <div className="onboarding-pv-hero-metric">
                              <span className="onboarding-pv-hero-num tabular-nums">
                                {t('remainingCards', { n: previewPendingDisplay })}
                              </span>
                              <span className="onboarding-pv-hero-sub">
                                {t('todayProgressTitle')}
                              </span>
                            </div>
                          </div>
                          <span className="onboarding-pv-hero-cta">
                            {t('startTodayStudy')}
                          </span>
                        </div>

                        {/* 3 Clean Deck Cards */}
                        <div className="onboarding-pv-cards">
                          {previewDecks.map((d) => (
                            <div key={d.id} className="onboarding-pv-card">
                              <div className="onboarding-pv-card-head">
                                <span className="onboarding-pv-card-title">{d.name}</span>
                                <span className="onboarding-pv-card-pct tabular-nums">{d.mastery}%</span>
                              </div>
                              <div className="onboarding-pv-bar">
                                <span style={{ width: `${d.mastery}%` }} />
                              </div>
                              <div className="onboarding-pv-card-foot">
                                <span className="onboarding-pv-card-due tabular-nums">
                                  {t('dueReviewPill', { n: d.due })}
                                </span>
                                <span className="onboarding-pv-card-play" />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="onboarding-preview-reviewer">
                      <div className="onboarding-pv-rev-progress">
                        <span style={{ width: '42%' }} />
                      </div>
                      <div className="onboarding-pv-rev-card">
                        <div className="onboarding-pv-rev-front">
                          <span className="onboarding-pv-rev-tag">{t('questionSideBadge')}</span>
                          <div className="onboarding-pv-rev-word">Serendipity</div>
                          <div className="onboarding-pv-rev-phonetic">/ˌser.ənˈdɪp.ə.ti/</div>
                        </div>
                        <div className="onboarding-pv-rev-divider" />
                        <div className="onboarding-pv-rev-back">
                          <span className="onboarding-pv-rev-meaning">
                            {resolvedLang.startsWith('zh')
                              ? 'n. 不期而遇的美好发现；意外之喜'
                              : 'n. Finding valuable or pleasant things unexpectedly'}
                          </span>
                        </div>
                      </div>

                      <div className="onboarding-pv-rev-dock-wrap">
                        {answerButtonMode === 'binary' ? (
                          <div className="onboarding-pv-rev-dock onboarding-pv-rev-dock--binary">
                            <span className="onboarding-pv-rate is-again">
                              <strong>{t('rateAgain')}</strong>
                              <em>10m</em>
                            </span>
                            <span className="onboarding-pv-rate is-good">
                              <strong>{t('rateGood')}</strong>
                              <em>4d</em>
                            </span>
                          </div>
                        ) : (
                          <div className="onboarding-pv-rev-dock onboarding-pv-rev-dock--four">
                            <span className="onboarding-pv-rate is-again">
                              <strong>{t('rateAgain')}</strong>
                              <em>10m</em>
                            </span>
                            <span className="onboarding-pv-rate is-hard">
                              <strong>{t('rateHard')}</strong>
                              <em>1d</em>
                            </span>
                            <span className="onboarding-pv-rate is-good">
                              <strong>{t('rateGood')}</strong>
                              <em>4d</em>
                            </span>
                            <span className="onboarding-pv-rate is-easy">
                              <strong>{t('rateEasy')}</strong>
                              <em>9d</em>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Clean Bottom Navigation (Only on Steps 2 & 3, Zero Left-Corner Clutter) */}
        {!isWelcome && (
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
              <span>{t('whatsNewPrevBtn')}</span>
            </button>

            <div className="onboarding-welcome-actions">
              {!isLast && (
                <button
                  type="button"
                  onClick={() => navigateToStep(activeIndexRef.current + 1)}
                  className="onboarding-welcome-btn onboarding-welcome-btn--primary"
                >
                  <span>{t('whatsNewNextBtn')}</span>
                  <ChevronRightIcon
                    className="w-3.5 h-3.5 shrink-0 rtl:scale-x-[-1]"
                    strokeWidth={2.2}
                  />
                </button>
              )}

              {isLast && (
                <button
                  type="button"
                  data-onboarding-action="enter-workspace"
                  onClick={dismissOnboarding}
                  className="onboarding-welcome-btn onboarding-welcome-btn--primary"
                >
                  {t('onboardingEnterWorkspaceBtn')}
                </button>
              )}
            </div>
          </footer>
        )}
      </div>
    </section>
  );
};
