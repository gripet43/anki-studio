import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from 'react';
import { DashboardView } from './components/dashboard/DashboardView';
import { StudyGoalsModal } from './components/dashboard/StudyGoalsModal';
import { DecksView } from './components/decks/DecksView';
import { DesignSystemView } from './components/design-system/DesignSystemView';
import { Sidebar } from './components/layout/Sidebar';
import { QuickAddDrawer } from './components/quick-add/QuickAddDrawer';
import { ReviewerView } from './components/reviewer/ReviewerView';
import { CommandPaletteModal } from './components/search/CommandPaletteModal';
import { LibraryView } from './components/search/LibraryView';
import { SettingsModal } from './components/settings/SettingsModal';
import { StatsView } from './components/stats/StatsView';
import { CustomStudyModal } from './components/study/CustomStudyModal';
import { VacationModal } from './components/vacation/VacationModal';
import { IcuRescueModal } from './components/vacation/IcuRescueModal';
import { SupportPromptModal } from './components/common/SupportPromptModal';
import { WhatsNewModal } from './components/common/WhatsNewModal';
import { OnboardingModal } from './components/common/OnboardingModal';
import { QuickGuideModal } from './components/common/QuickGuideModal';
import { GuideSpotlight } from './components/common/GuideSpotlight';
import { ZenHomeView } from './components/zen/ZenHomeView';
import { ZenReviewView } from './components/zen/ZenReviewView';
import { ZenThresholdOverlay } from './components/zen/ZenThresholdOverlay';
import { usePresence } from './hooks/usePresence';
import { ensureLanguageLoaded, isLanguageLoaded, isRtlLanguage, translate } from './i18n/translations';
import { appActions, getAppState, setAppState, showToast, useAppStore } from './stores/useAppStore';
import { isTypingTarget } from './utils/domTarget';
import { buildThemeCssVars, parseBootNightParam, resolveThemeMode } from './utils/themeTokens';
import {
  shouldTriggerWorkspaceSupportPrompt,
  SUPPORT_PROMPT_WORKSPACE_SETTLE_MS,
} from './utils/supportPrompt';
import {
  CURRENT_WHATS_NEW_ID,
  shouldAutoOpenWhatsNew,
  WHATS_NEW_SETTLE_MS,
} from './utils/whatsNew';
import {
  ONBOARDING_PENDING_ID,
  ONBOARDING_SETTLE_MS,
  shouldAutoOpenOnboarding,
} from './utils/onboarding';
import { isThemeViewTransitionActive } from './utils/viewTransition';
import { isZenBlockedGlobalShortcut } from './utils/zenMode';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export const App: React.FC = () => {
  const {
    activeTab,
    profileGeneration,
    isInitialSyncing,
    syncing,
    inReviewMode,
    zenMode,
    cmdKOpen,
    quickAddOpen,
    editingCardData,
    settingsOpen,
    vacationModalOpen,
    icuModalOpen,
    customStudyModalOpen,
    supportPromptModalOpen,
    whatsNewModalOpen,
    whatsNewHydrated,
    whatsNewShownThisSession,
    lastSeenWhatsNewId,
    onboardingModalOpen,
    onboardingHydrated,
    onboardingShownThisSession,
    onboardingCompletedId,
    studyGoalsModalOpen,
    quickGuideOpen,
    inlineEditing,
    scratchpadOpen,
    supportPrompt,
    supportPromptTaskCompleted,
    dashboard,
    envInfo,
    theme,
    systemDark,
    accentColor,
    resolvedLang,
    toastMessage,
    dayBoundary,
  } = useAppStore();

  const workspacePromptTriggeredRef = useRef(false);
  const whatsNewAutoTriggeredRef = useRef(false);
  const onboardingAutoTriggeredRef = useRef(false);

  const resolvedTheme = resolveThemeMode(theme, systemDark);
  const themeVars = useMemo(
    () => buildThemeCssVars(accentColor, resolvedTheme),
    [accentColor, resolvedTheme]
  );
  const isRtl = isRtlLanguage(resolvedLang);

  // Cache last non-empty toast message so exit animation renders the departing text cleanly (E2)
  const lastToastTextRef = useRef<string>(toastMessage || '');
  if (toastMessage) {
    lastToastTextRef.current = toastMessage;
  }
  const toastPresence = usePresence(Boolean(toastMessage), 120, toastMessage || undefined);

  // 语言字典懒加载：中英已随首包常驻，其余 14 种在切到对应语言时才拉一个 chunk。
  // 加载完成后强制重渲染一次，让已经渲染出去的文案换成目标语言。
  const [, forceLanguageRender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let alive = true;
    if (!isLanguageLoaded(resolvedLang)) {
      void ensureLanguageLoaded(resolvedLang).then(() => {
        if (alive) forceLanguageRender();
      });
    }
    return () => {
      alive = false;
    };
  }, [resolvedLang]);

  // Smooth 260ms color/surface cross-fade fallback when View Transitions are unavailable.
  // Skips initial mount, ViewTransition-handled switches, and language/RTL changes.
  const themeMountedRef = useRef<boolean>(false);
  const themeSwitchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!themeMountedRef.current) {
      themeMountedRef.current = true;
      return;
    }
    if (isThemeViewTransitionActive()) {
      return;
    }
    const rootEl = document.documentElement;
    rootEl.classList.add('theme-switching');
    if (themeSwitchTimerRef.current !== null) {
      clearTimeout(themeSwitchTimerRef.current);
    }
    themeSwitchTimerRef.current = setTimeout(() => {
      rootEl.classList.remove('theme-switching');
      themeSwitchTimerRef.current = null;
    }, 260);
    return () => {
      if (themeSwitchTimerRef.current !== null) {
        clearTimeout(themeSwitchTimerRef.current);
        themeSwitchTimerRef.current = null;
      }
    };
  }, [theme, resolvedTheme, accentColor]);

  // Synchronize CSS variables, color-scheme meta, theme class, and language/RTL direction onto document.documentElement
  // synchronously in layout phase so flushSync View Transitions capture updated tokens cleanly.
  useIsomorphicLayoutEffect(() => {
    const rootEl = document.documentElement;
    rootEl.classList.toggle('dark', resolvedTheme === 'dark');
    rootEl.classList.remove('oled');
    rootEl.dataset.themeMode = theme;
    rootEl.dataset.resolvedTheme = resolvedTheme;
    rootEl.dataset.accent = accentColor;
    rootEl.dataset.platform = envInfo.platform;
    rootEl.dir = isRtl ? 'rtl' : 'ltr';
    rootEl.lang = resolvedLang;
    rootEl.style.colorScheme = resolvedTheme;
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) {
      metaScheme.setAttribute('content', resolvedTheme);
    }
    for (const [k, v] of Object.entries(themeVars)) {
      rootEl.style.setProperty(k, v);
    }
  }, [theme, resolvedTheme, accentColor, envInfo.platform, themeVars, isRtl, resolvedLang]);

  useEffect(() => {
    appActions.initFromAnki();

    const onCollectionUpdated = (e: Event) => {
      // Guard: do not interrupt cold start sync or active manual sync while in progress
      const live = getAppState();
      if (live.isInitialSyncing || live.syncing) return;
      // Sync completion already runs a single coordinated refresh via handleNativeSyncFinished;
      // skip the paired duplicate `collection-updated` event emitted by `_on_sync_did_finish`.
      const detail = (e as CustomEvent)?.detail;
      if (detail?.source === 'sync') return;
      appActions.initFromAnki(true, {
        syncNativeActiveDeck: detail?.source === 'show_modern_ui',
      });
    };

    const onAnkiToast = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const msg = detail?.message;
      if (msg) {
        showToast(msg);
      }
    };

    const onSyncStarted = () => {
      appActions.handleNativeSyncStarted();
    };

    const onSyncFinished = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      appActions.handleNativeSyncFinished(detail);
    };

    const onOpenSettings = () => {
      setAppState({ zenMode: false, settingsOpen: true });
    };

    const onDayChanged = (e: Event) => {
      if (getAppState().isInitialSyncing) return;
      const detail = (e as CustomEvent)?.detail;
      appActions.handleDayChanged(detail);
    };

    const onProfileChanged = () => {
      appActions.handleProfileChanged();
    };

    const onNativeEditorClosed = (e: Event) => {
      if (getAppState().isInitialSyncing) return;
      const detail = (e as CustomEvent)?.detail;
      appActions.handleNativeEditorClosed(detail);
    };

    const onVacationProgress = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      appActions.handleVacationProgress(detail);
    };

    let lastWakeCheckMs = 0;
    const onWakeCheck = (source: string) => {
      const live = getAppState();
      if (live.isInitialSyncing || live.syncing) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastWakeCheckMs < 3000) return;
      lastWakeCheckMs = now;
      appActions.checkDayRollover(source);
    };
    const onWindowFocus = () => onWakeCheck('window_focus');
    const onVisibilityChange = () => onWakeCheck('visibility');

    const onNativeThemeChanged = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (typeof detail?.isDark === 'boolean') {
        setAppState({ systemDark: detail.isDark });
      }
    };

    // Anki's AnkiWebView toggles `night-mode` on <html> on `theme_did_change`; observing it
    // ensures auto theme follows system light/dark switches even when QtWebEngine's matchMedia is stale.
    let htmlNightObserver: MutationObserver | null = null;
    const rootEl = typeof document !== 'undefined' ? document.documentElement : null;
    if (rootEl && typeof MutationObserver !== 'undefined') {
      let lastHtmlNightMode = rootEl.classList.contains('night-mode');
      htmlNightObserver = new MutationObserver(() => {
        const nextNightMode = rootEl.classList.contains('night-mode');
        if (nextNightMode !== lastHtmlNightMode) {
          lastHtmlNightMode = nextNightMode;
          setAppState({ systemDark: nextNightMode });
        }
      });
      htmlNightObserver.observe(rootEl, { attributes: true, attributeFilter: ['class'] });
    }

    const mediaQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const onSystemThemeChange = (e: MediaQueryListEvent) => {
      setAppState({ systemDark: e.matches });
    };
    if (mediaQuery) {
      const hasHostNightHint =
        parseBootNightParam() !== null || Boolean(rootEl?.classList?.contains('night-mode'));
      if (!hasHostNightHint) {
        setAppState({ systemDark: mediaQuery.matches });
      }
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', onSystemThemeChange);
      } else if (typeof mediaQuery.addListener === 'function') {
        mediaQuery.addListener(onSystemThemeChange);
      }
    }

    window.addEventListener('anki:theme-changed', onNativeThemeChanged);
    window.addEventListener('anki:collection-updated', onCollectionUpdated);
    window.addEventListener('anki:profile-changed', onProfileChanged);
    window.addEventListener('anki:native-editor-closed', onNativeEditorClosed);
    window.addEventListener('anki:sync-started', onSyncStarted);
    window.addEventListener('anki:sync-finished', onSyncFinished);
    window.addEventListener('anki:vacation-progress', onVacationProgress);
    window.addEventListener('anki:toast', onAnkiToast);
    window.addEventListener('anki:open-settings', onOpenSettings);
    window.addEventListener('anki:day-changed', onDayChanged);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (htmlNightObserver) {
        htmlNightObserver.disconnect();
      }
      if (mediaQuery) {
        if (typeof mediaQuery.removeEventListener === 'function') {
          mediaQuery.removeEventListener('change', onSystemThemeChange);
        } else if (typeof mediaQuery.removeListener === 'function') {
          mediaQuery.removeListener(onSystemThemeChange);
        }
      }
      window.removeEventListener('anki:theme-changed', onNativeThemeChanged);
      window.removeEventListener('anki:collection-updated', onCollectionUpdated);
      window.removeEventListener('anki:profile-changed', onProfileChanged);
      window.removeEventListener('anki:native-editor-closed', onNativeEditorClosed);
      window.removeEventListener('anki:sync-started', onSyncStarted);
      window.removeEventListener('anki:sync-finished', onSyncFinished);
      window.removeEventListener('anki:vacation-progress', onVacationProgress);
      window.removeEventListener('anki:toast', onAnkiToast);
      window.removeEventListener('anki:open-settings', onOpenSettings);
      window.removeEventListener('anki:day-changed', onDayChanged);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Precise browser-side cutoff timer aligned to Anki's `day_cutoff + 2s` with overdue backoff
  useEffect(() => {
    if (!dayBoundary?.available || !dayBoundary.dayCutoff || dayBoundary.dayCutoff <= 0) {
      return;
    }
    let cancelled = false;
    let timerId: number | null = null;
    let retryDelayMs = 2000;

    const arm = (delayMs: number) => {
      if (cancelled) return;
      const bounded = Math.min(2_147_000_000, Math.max(1000, delayMs));
      timerId = window.setTimeout(async () => {
        if (cancelled) return;
        await appActions.checkDayRollover('frontend_cutoff_timer');
        if (cancelled) return;
        const latest = getAppState().dayBoundary;
        if (
          latest?.available &&
          latest.dayCutoff === dayBoundary.dayCutoff &&
          Date.now() >= latest.dayCutoff * 1000
        ) {
          retryDelayMs = Math.min(retryDelayMs * 2, 60_000);
          arm(retryDelayMs);
        }
      }, bounded);
    };

    const initialDelay = Math.max(1000, dayBoundary.dayCutoff * 1000 + 2000 - Date.now());
    arm(initialDelay);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [dayBoundary?.available, dayBoundary?.dayCutoff, dayBoundary?.schedToday]);

  // First-Launch Onboarding wizard: opens once for fresh installs (`onboardingCompletedId === 'pending'`)
  // after initial sync settles cleanly on Dashboard with no overlays or typing focus.
  useEffect(() => {
    if (onboardingAutoTriggeredRef.current) return;
    const isBusyOrOverlayOpen =
      inlineEditing ||
      cmdKOpen ||
      quickAddOpen ||
      Boolean(editingCardData) ||
      settingsOpen ||
      vacationModalOpen ||
      icuModalOpen ||
      customStudyModalOpen ||
      supportPromptModalOpen ||
      whatsNewModalOpen ||
      onboardingModalOpen ||
      studyGoalsModalOpen ||
      quickGuideOpen;
    const eligible = shouldAutoOpenOnboarding({
      completedId: onboardingCompletedId,
      hydrated: onboardingHydrated,
      isInitialSyncing,
      syncing,
      activeTab,
      inReviewMode,
      zenMode,
      isBusyOrOverlayOpen,
      hasShownThisSession: onboardingShownThisSession,
    });
    if (!eligible) return;

    const timer = window.setTimeout(() => {
      const live = getAppState();
      const hasNativeDialogOpen =
        typeof document !== 'undefined' && Boolean(document.querySelector('dialog[open]'));
      const typingNow =
        typeof document !== 'undefined' && isTypingTarget(document.activeElement);
      const stillBusy =
        live.inlineEditing ||
        live.cmdKOpen ||
        live.quickAddOpen ||
        Boolean(live.editingCardData) ||
        live.settingsOpen ||
        live.vacationModalOpen ||
        live.icuModalOpen ||
        live.customStudyModalOpen ||
        live.supportPromptModalOpen ||
        live.whatsNewModalOpen ||
        live.onboardingModalOpen ||
        live.studyGoalsModalOpen ||
        live.quickGuideOpen ||
        hasNativeDialogOpen ||
        typingNow;
      if (
        !shouldAutoOpenOnboarding({
          completedId: live.onboardingCompletedId,
          hydrated: live.onboardingHydrated,
          isInitialSyncing: live.isInitialSyncing,
          syncing: live.syncing,
          activeTab: live.activeTab,
          inReviewMode: live.inReviewMode,
          zenMode: live.zenMode,
          isBusyOrOverlayOpen: stillBusy,
          hasShownThisSession: live.onboardingShownThisSession,
        })
      ) {
        return;
      }
      onboardingAutoTriggeredRef.current = true;
      appActions.openOnboardingModal(false);
    }, ONBOARDING_SETTLE_MS);

    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    isInitialSyncing,
    syncing,
    inReviewMode,
    zenMode,
    inlineEditing,
    cmdKOpen,
    quickAddOpen,
    editingCardData,
    settingsOpen,
    vacationModalOpen,
    icuModalOpen,
    customStudyModalOpen,
    supportPromptModalOpen,
    whatsNewModalOpen,
    onboardingModalOpen,
    onboardingHydrated,
    onboardingShownThisSession,
    onboardingCompletedId,
    studyGoalsModalOpen,
    quickGuideOpen,
  ]);

  // What's New feature showcase: waits until initial sync settles cleanly on Dashboard
  // with no active dialogs/overlays or typing focus, then opens once per release highlight ID.
  useEffect(() => {
    if (whatsNewAutoTriggeredRef.current) return;
    const isBusyOrOverlayOpen =
      inlineEditing ||
      cmdKOpen ||
      quickAddOpen ||
      Boolean(editingCardData) ||
      settingsOpen ||
      vacationModalOpen ||
      icuModalOpen ||
      customStudyModalOpen ||
      supportPromptModalOpen ||
      whatsNewModalOpen ||
      onboardingModalOpen ||
      studyGoalsModalOpen ||
      quickGuideOpen;
    const onboardingPendingOrShown =
      onboardingCompletedId === ONBOARDING_PENDING_ID ||
      onboardingModalOpen ||
      onboardingShownThisSession;
    const eligible = shouldAutoOpenWhatsNew({
      lastSeenId: lastSeenWhatsNewId,
      currentId: CURRENT_WHATS_NEW_ID,
      hydrated: whatsNewHydrated,
      isInitialSyncing,
      syncing,
      activeTab,
      inReviewMode,
      zenMode,
      isBusyOrOverlayOpen,
      hasShownThisSession: whatsNewShownThisSession,
      onboardingPendingOrShown,
    });
    if (!eligible) return;

    const timer = window.setTimeout(() => {
      const live = getAppState();
      const hasNativeDialogOpen =
        typeof document !== 'undefined' && Boolean(document.querySelector('dialog[open]'));
      const typingNow =
        typeof document !== 'undefined' && isTypingTarget(document.activeElement);
      const stillBusy =
        live.inlineEditing ||
        live.cmdKOpen ||
        live.quickAddOpen ||
        Boolean(live.editingCardData) ||
        live.settingsOpen ||
        live.vacationModalOpen ||
        live.icuModalOpen ||
        live.customStudyModalOpen ||
        live.supportPromptModalOpen ||
        live.whatsNewModalOpen ||
        live.onboardingModalOpen ||
        live.studyGoalsModalOpen ||
        live.quickGuideOpen ||
        hasNativeDialogOpen ||
        typingNow;
      if (
        !shouldAutoOpenWhatsNew({
          lastSeenId: live.lastSeenWhatsNewId,
          currentId: CURRENT_WHATS_NEW_ID,
          hydrated: live.whatsNewHydrated,
          isInitialSyncing: live.isInitialSyncing,
          syncing: live.syncing,
          activeTab: live.activeTab,
          inReviewMode: live.inReviewMode,
          zenMode: live.zenMode,
          isBusyOrOverlayOpen: stillBusy,
          hasShownThisSession: live.whatsNewShownThisSession,
          onboardingPendingOrShown:
            live.onboardingCompletedId === ONBOARDING_PENDING_ID ||
            live.onboardingModalOpen ||
            live.onboardingShownThisSession,
        })
      ) {
        return;
      }
      whatsNewAutoTriggeredRef.current = true;
      appActions.openWhatsNewModal(false);
    }, WHATS_NEW_SETTLE_MS);

    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    isInitialSyncing,
    syncing,
    inReviewMode,
    zenMode,
    inlineEditing,
    cmdKOpen,
    quickAddOpen,
    editingCardData,
    settingsOpen,
    vacationModalOpen,
    icuModalOpen,
    customStudyModalOpen,
    supportPromptModalOpen,
    whatsNewModalOpen,
    whatsNewHydrated,
    whatsNewShownThisSession,
    lastSeenWhatsNewId,
    onboardingModalOpen,
    onboardingHydrated,
    onboardingShownThisSession,
    onboardingCompletedId,
    studyGoalsModalOpen,
    quickGuideOpen,
  ]);

  // Calm Dashboard support prompt trigger for search, creation, organization, and partial-review users:
  // waits until user settles back onto Dashboard with zero open dialogs/overlays/typing targets.
  useEffect(() => {
    if (workspacePromptTriggeredRef.current) return;
    if (
      whatsNewModalOpen ||
      whatsNewShownThisSession ||
      onboardingModalOpen ||
      onboardingShownThisSession
    ) {
      return;
    }
    if (activeTab !== 'dashboard' || inReviewMode || zenMode) return;
    const isBusyOrOverlayOpen =
      isInitialSyncing ||
      syncing ||
      inlineEditing ||
      cmdKOpen ||
      quickAddOpen ||
      Boolean(editingCardData) ||
      settingsOpen ||
      vacationModalOpen ||
      icuModalOpen ||
      customStudyModalOpen ||
      supportPromptModalOpen ||
      whatsNewModalOpen ||
      whatsNewShownThisSession ||
      onboardingModalOpen ||
      onboardingShownThisSession ||
      studyGoalsModalOpen ||
      quickGuideOpen;
    const eligible = shouldTriggerWorkspaceSupportPrompt({
      state: supportPrompt,
      streakDays: dashboard.streak?.current ?? 0,
      hasCompletedTaskInSession: supportPromptTaskCompleted,
      zenMode,
      inReviewMode,
      isBusyOrOverlayOpen,
      studioVersion: envInfo.studioVersion || '',
    });
    if (!eligible) return;

    const timer = window.setTimeout(() => {
      const live = getAppState();
      const hasNativeDialogOpen =
        typeof document !== 'undefined' && Boolean(document.querySelector('dialog[open]'));
      const typingNow =
        typeof document !== 'undefined' && isTypingTarget(document.activeElement);
      const stillBusy =
        live.isInitialSyncing ||
        live.syncing ||
        live.inlineEditing ||
        live.cmdKOpen ||
        live.quickAddOpen ||
        Boolean(live.editingCardData) ||
        live.settingsOpen ||
        live.vacationModalOpen ||
        live.icuModalOpen ||
        live.customStudyModalOpen ||
        live.supportPromptModalOpen ||
        live.whatsNewModalOpen ||
        live.whatsNewShownThisSession ||
        live.onboardingModalOpen ||
        live.onboardingShownThisSession ||
        live.studyGoalsModalOpen ||
        live.quickGuideOpen ||
        hasNativeDialogOpen ||
        typingNow;
      if (live.activeTab !== 'dashboard' || live.inReviewMode || live.zenMode || stillBusy) {
        return;
      }
      workspacePromptTriggeredRef.current = true;
      setAppState({ supportPromptTaskCompleted: false });
      appActions.openSupportPromptModal(false, 'workspace');
    }, SUPPORT_PROMPT_WORKSPACE_SETTLE_MS);

    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    isInitialSyncing,
    syncing,
    inReviewMode,
    zenMode,
    inlineEditing,
    cmdKOpen,
    quickAddOpen,
    editingCardData,
    settingsOpen,
    vacationModalOpen,
    icuModalOpen,
    customStudyModalOpen,
    supportPromptModalOpen,
    whatsNewModalOpen,
    whatsNewShownThisSession,
    onboardingModalOpen,
    onboardingShownThisSession,
    studyGoalsModalOpen,
    quickGuideOpen,
    supportPrompt,
    supportPromptTaskCompleted,
    dashboard.streak?.current,
    envInfo.studioVersion,
  ]);

  // Global keyboard shortcuts:
  // - Cmd+Shift+Z / Ctrl+Shift+Z: Toggle Minimalist Zen Mode
  // - Cmd+K / Ctrl+K: Search Palette (suppressed in Zen Mode)
  // - Cmd+\ / Ctrl+\: Collapse / Expand Left Navigation Sidebar (suppressed in Zen Mode / Reviewer)
  // - Ctrl+P / Cmd+, / Ctrl+,: Preferences & Settings Modal (suppressed in Zen Mode)
  // - N: Quick Add Drawer (suppressed in Zen Mode)
  // - ?: Quick Guide Modal (suppressed in Zen Mode / Reviewer)
  // - Ctrl+Opt+M / Ctrl+Alt+M: Fail-safe Native UI Toggle (always active)
  // - Ctrl+Shift+D: Developer Design System View (suppressed in Zen Mode)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        appActions.triggerNativeEscape();
        return;
      }

      const typing = isTypingTarget(e.target);

      // Cmd/Ctrl + Shift + Z: Toggle Zen Mode (blocked while typing, scratchpad active, or inside modals/inline edit)
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        e.shiftKey &&
        e.key.toLowerCase() === 'z'
      ) {
        if (
          !typing &&
          !inlineEditing &&
          !scratchpadOpen &&
          !cmdKOpen &&
          !quickAddOpen &&
          !editingCardData &&
          !settingsOpen &&
          !vacationModalOpen &&
          !icuModalOpen &&
          !customStudyModalOpen &&
          !supportPromptModalOpen &&
          !whatsNewModalOpen &&
          !onboardingModalOpen &&
          !studyGoalsModalOpen &&
          !quickGuideOpen
        ) {
          e.preventDefault();
          appActions.toggleZenMode();
        }
        return;
      }

      if (
        zenMode &&
        isZenBlockedGlobalShortcut(e.key, {
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          altKey: e.altKey,
          shiftKey: e.shiftKey,
        })
      ) {
        if (e.metaKey || e.ctrlKey) {
          e.preventDefault();
        }
        return;
      }

      const hasNativeDialogOpen =
        typeof document !== 'undefined' && Boolean(document.querySelector('dialog[open]'));
      const hasBlockingOverlayOpen =
        hasNativeDialogOpen ||
        quickAddOpen ||
        Boolean(editingCardData) ||
        vacationModalOpen ||
        icuModalOpen ||
        customStudyModalOpen ||
        supportPromptModalOpen ||
        whatsNewModalOpen ||
        onboardingModalOpen ||
        studyGoalsModalOpen ||
        quickGuideOpen;

      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd') {
        if (!typing && !hasBlockingOverlayOpen && !cmdKOpen && !settingsOpen) {
          e.preventDefault();
          appActions.unlockAndOpenDesignSystem();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        if (cmdKOpen || (!hasBlockingOverlayOpen && !settingsOpen)) {
          e.preventDefault();
          setAppState((prev) => ({ cmdKOpen: !prev.cmdKOpen }));
        }
        return;
      }

      // Cmd/Ctrl + \: Toggle collapsible left navigation sidebar
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        (e.key === '\\' || e.code === 'Backslash')
      ) {
        if (
          !typing &&
          !zenMode &&
          !inReviewMode &&
          !inlineEditing &&
          !cmdKOpen &&
          !settingsOpen &&
          !hasBlockingOverlayOpen
        ) {
          e.preventDefault();
          appActions.toggleSidebar();
        }
        return;
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        (e.key.toLowerCase() === 'p' || e.key === ',')
      ) {
        if (!hasBlockingOverlayOpen && !cmdKOpen) {
          e.preventDefault();
          setAppState((prev) =>
            prev.settingsOpen
              ? { settingsOpen: false }
              : { settingsOpen: true, settingsInitialTab: 'appearance' }
          );
        }
        return;
      }

      // N or A: Quick Add Drawer (A matches native Anki)
      if (
        !typing &&
        !zenMode &&
        !inReviewMode &&
        !inlineEditing &&
        !cmdKOpen &&
        !settingsOpen &&
        !hasBlockingOverlayOpen &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        (e.key.toLowerCase() === 'n' || e.key.toLowerCase() === 'a')
      ) {
        e.preventDefault();
        appActions.openQuickAdd();
        return;
      }

      // B / Shift+B: Card Library / Native Browser
      if (
        !typing &&
        !zenMode &&
        !inReviewMode &&
        !inlineEditing &&
        !cmdKOpen &&
        !settingsOpen &&
        !hasBlockingOverlayOpen &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'b'
      ) {
        e.preventDefault();
        if (e.shiftKey) {
          void appActions.openNativeDialog('browser');
        } else {
          appActions.setActiveTab('library');
        }
        return;
      }

      // D: Decks view (matches native Anki)
      if (
        !typing &&
        !zenMode &&
        !inReviewMode &&
        !inlineEditing &&
        !cmdKOpen &&
        !settingsOpen &&
        !hasBlockingOverlayOpen &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'd'
      ) {
        e.preventDefault();
        appActions.setActiveTab('decks');
        return;
      }

      // T: Statistics view (matches native Anki)
      if (
        !typing &&
        !zenMode &&
        !inReviewMode &&
        !inlineEditing &&
        !cmdKOpen &&
        !settingsOpen &&
        !hasBlockingOverlayOpen &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 't'
      ) {
        e.preventDefault();
        appActions.setActiveTab('stats');
        return;
      }

      // ?: Quick Guide Modal (toggle when open, open when workspace is idle)
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
        if (quickGuideOpen) {
          e.preventDefault();
          appActions.closeQuickGuide();
          return;
        }
        if (
          !zenMode &&
          !inReviewMode &&
          !inlineEditing &&
          !cmdKOpen &&
          !settingsOpen &&
          !hasBlockingOverlayOpen
        ) {
          e.preventDefault();
          appActions.openQuickGuide();
          return;
        }
      }

      // Y: Anki Standard Manual Cloud Sync (also quietly supported on Zen Home)
      if (
        !typing &&
        !inReviewMode &&
        !inlineEditing &&
        !cmdKOpen &&
        !settingsOpen &&
        !hasBlockingOverlayOpen &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'y'
      ) {
        e.preventDefault();
        appActions.syncCollection();
        return;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [
    zenMode,
    inReviewMode,
    inlineEditing,
    scratchpadOpen,
    cmdKOpen,
    quickAddOpen,
    editingCardData,
    settingsOpen,
    vacationModalOpen,
    icuModalOpen,
    customStudyModalOpen,
    supportPromptModalOpen,
    whatsNewModalOpen,
    onboardingModalOpen,
    studyGoalsModalOpen,
    quickGuideOpen,
  ]);

  const rootBg =
    resolvedTheme === 'dark'
      ? 'bg-[#131418] text-[#F2F3F7] dark'
      : 'bg-[var(--bg-canvas)] text-[#1D1D1F]';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      data-zen-mode={zenMode ? 'true' : undefined}
      style={themeVars as React.CSSProperties}
      className={`w-screen h-screen overflow-hidden flex font-sans antialiased ${rootBg}`}
    >
      {zenMode ? (
        <div
          key={`${profileGeneration}-zen-${inReviewMode ? 'review' : 'home'}`}
          className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative"
        >
          {inReviewMode ? <ZenReviewView /> : <ZenHomeView />}
          <ZenThresholdOverlay />
        </div>
      ) : (
        <>
          {/* Left Navigation Sidebar */}
          <Sidebar />

          {/* Main Workspace Area — Keyed inner wrapper for 160ms view enter animation (D) */}
          <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
            <div
              key={`${profileGeneration}-${activeTab}`}
              className="ui-view-enter flex-1 flex flex-col min-w-0 h-full overflow-hidden"
            >
              {activeTab === 'dashboard' && <DashboardView />}
              {activeTab === 'library' && <LibraryView />}
              {activeTab === 'decks' && <DecksView />}
              {activeTab === 'stats' && <StatsView />}
              {activeTab === 'design-system' && <DesignSystemView />}
            </div>
          </main>

          {/* Fullscreen Zen Reviewer & Inline WYSIWYG Editor */}
          {inReviewMode && <ReviewerView />}

          {/* Raycast-Style Global Search Modal (Cmd + K) */}
          <CommandPaletteModal />

          {/* Right Slide-Over Quick Add Drawer (Shortcut N) */}
          <QuickAddDrawer />

          {/* Unified Settings & 3-Layer Native Switch Guide Modal (Item #9) */}
          <SettingsModal />

          {/* Vacation Mode & Streak Freeze Modal */}
          <VacationModal />

          {/* ICU Backlog Crisis Rescue & Evidence Modal */}
          <IcuRescueModal />

          {/* Custom Study, Mistake Drill & Flag/Tag Cram Modal */}
          <CustomStudyModal />

          {/* Celebratory AnkiWeb Support & Feedback Modal */}
          <SupportPromptModal />

          {/* What's New Feature Showcase Modal */}
          <WhatsNewModal />

          {/* First-Launch Onboarding Wizard Modal */}
          <OnboardingModal />

          {/* Study Countdowns & Exam Pacing Modal */}
          <StudyGoalsModal />

          {/* Quick Guide / Feature Cheatsheet Modal (Shortcut ?) */}
          <QuickGuideModal />

          {/* Interactive Post-Navigation Spotlight Tour */}
          <GuideSpotlight />
        </>
      )}

      {/* Top-Center Dynamic Island Toast Notification with Presence Enter/Exit (E2) */}
      {toastPresence.mounted && (
        <div
          data-state={toastPresence.state}
          className={`fixed top-6 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2.5 rounded-full border shadow-2xl text-[12px] font-medium flex items-center gap-2.5 ui-toast select-none ${
            resolvedTheme === 'light'
              ? 'bg-[#1D1D1F] text-white border-black/10 shadow-[0_12px_36px_rgba(0,0,0,0.22)]'
              : 'bg-[#22232B] text-white border-white/10 shadow-[0_12px_36px_rgba(0,0,0,0.5)]'
          }`}
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{
              backgroundColor: 'var(--brand)',
              boxShadow: '0 0 8px rgba(var(--brand-rgb), 0.65)',
            }}
          />
          <span className="tracking-tight">{toastMessage || lastToastTextRef.current}</span>
        </div>
      )}
    </div>
  );
};

export default App;
