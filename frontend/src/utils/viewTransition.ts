import { flushSync } from 'react-dom';

type ViewTransitionLike = {
  ready?: Promise<unknown>;
  finished?: Promise<unknown>;
};

type ViewTransitionOptionsLike = {
  update: () => void;
  types?: string[];
};

export type WhatsNewSlideDirection = 'forward' | 'backward';

let activeThemeViewTransition = false;

export function isThemeViewTransitionActive(): boolean {
  return activeThemeViewTransition;
}

function isWindowsRuntime(): boolean {
  if (typeof document !== 'undefined' && document.documentElement?.dataset?.platform === 'win') {
    return true;
  }
  if (typeof navigator !== 'undefined' && /\bWindows\b/i.test(navigator.userAgent || '')) {
    return true;
  }
  return false;
}

/**
 * Detects embedded Anki Desktop QtWebEngine runtimes (macOS, Windows, and Linux).
 * Full-viewport `document.startViewTransition()` inside Qt 6.11 / Chromium 140 WebEngine
 * can stall or trigger `GPU state invalid` during heavy DOM/Canvas/NSWindow transitions;
 * use safe CSS compositor fallbacks instead.
 */
function isEmbeddedQtWebEngineRuntime(): boolean {
  if (typeof window !== 'undefined' && typeof (window as unknown as { pycmd?: unknown }).pycmd === 'function') {
    return true;
  }
  if (typeof navigator !== 'undefined' && /\bQtWebEngine\//i.test(navigator.userAgent || '')) {
    return true;
  }
  return false;
}

/**
 * Progressive theme / accent cross-fade via `document.startViewTransition`.
 * Safely falls back to a synchronous state update in SSR, reduced-motion,
 * Windows/macOS/Linux embedded Qt6 WebEngine, hidden documents, or runtimes
 * without `startViewTransition`.
 */
export function runThemeViewTransition(apply: () => void): boolean {
  if (
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    document.visibilityState === 'hidden' ||
    isWindowsRuntime() ||
    isEmbeddedQtWebEngineRuntime()
  ) {
    apply();
    return false;
  }

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const docWithVT = document as Document & {
    startViewTransition?: (cb: () => void) => ViewTransitionLike;
  };
  if (reduced || typeof docWithVT.startViewTransition !== 'function') {
    apply();
    return false;
  }

  let applied = false;
  const applyOnce = () => {
    if (applied) return;
    applied = true;
    apply();
  };
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  const cleanup = () => {
    if (watchdog !== null) {
      window.clearTimeout(watchdog);
      watchdog = null;
    }
    activeThemeViewTransition = false;
    applyOnce();
  };

  try {
    activeThemeViewTransition = true;
    watchdog = window.setTimeout(cleanup, 1200);
    const transition = docWithVT.startViewTransition(() => {
      try {
        flushSync(applyOnce);
      } catch {
        applyOnce();
      }
    });
    const finish = transition?.finished;
    if (finish && typeof finish.finally === 'function') {
      void finish.catch(() => {}).finally(cleanup);
    } else {
      cleanup();
    }
    return true;
  } catch {
    cleanup();
    return false;
  }
}

/**
 * Serene workspace <-> Zen sanctuary cross-dissolve.
 * Uses a zero-snapshot CSS compositor fade on embedded QtWebEngine (macOS/Win/Linux)
 * and Windows runtimes so full-screen ViewTransition GPU snapshots can never hang Anki.
 */
export function runZenViewTransition(
  direction: 'enter' | 'exit',
  apply: () => void
): boolean {
  if (
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    document.visibilityState === 'hidden'
  ) {
    apply();
    return false;
  }

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const docWithVT = document as Document & {
    startViewTransition?: (cb: () => void) => ViewTransitionLike;
  };
  const root = document.documentElement;
  if (
    reduced ||
    isWindowsRuntime() ||
    isEmbeddedQtWebEngineRuntime() ||
    typeof docWithVT.startViewTransition !== 'function'
  ) {
    if (!reduced && direction === 'enter') {
      root.classList.add('zen-vt-fallback');
      window.setTimeout(() => {
        root.classList.remove('zen-vt-fallback');
      }, 460);
    }
    apply();
    return false;
  }

  const cls = direction === 'enter' ? 'zen-vt-entering' : 'zen-vt-exiting';
  root.classList.remove('zen-vt-entering', 'zen-vt-exiting', 'zen-vt-fallback');
  root.classList.add(cls);

  let applied = false;
  const applyOnce = () => {
    if (applied) return;
    applied = true;
    apply();
  };
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  const cleanup = () => {
    if (watchdog !== null) {
      window.clearTimeout(watchdog);
      watchdog = null;
    }
    root.classList.remove(cls);
    applyOnce();
  };

  try {
    watchdog = window.setTimeout(cleanup, 1200);
    const transition = docWithVT.startViewTransition(() => {
      try {
        flushSync(applyOnce);
      } catch {
        applyOnce();
      }
    });
    const finish = transition?.finished;
    if (finish && typeof finish.finally === 'function') {
      void finish.catch(() => {}).finally(cleanup);
    } else {
      cleanup();
    }
    return true;
  } catch {
    cleanup();
    return false;
  }
}

function runTypedViewTransition(
  scopeEl: HTMLElement | null,
  vtType: string,
  apply: (usedViewTransition: boolean) => void
): boolean {
  if (
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    document.visibilityState === 'hidden'
  ) {
    apply(false);
    return false;
  }

  const reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  if (reduced || isWindowsRuntime() || isEmbeddedQtWebEngineRuntime()) {
    apply(false);
    return false;
  }

  const supportsActiveType = Boolean(
    window.CSS?.supports?.('selector(:active-view-transition-type(x))')
  );
  if (!supportsActiveType) {
    apply(false);
    return false;
  }

  const root = document.documentElement;
  const activateScope = (scopedHost: boolean) => {
    if (scopedHost && scopeEl) {
      scopeEl.setAttribute('data-vt-scope', 'active');
    } else {
      root?.setAttribute('data-vt-active-type', vtType);
    }
  };
  const cleanupScope = () => {
    scopeEl?.removeAttribute('data-vt-scope');
    root?.removeAttribute('data-vt-active-type');
  };

  const runOnHost = (
    host: {
      startViewTransition?: (
        opts: ViewTransitionOptionsLike
      ) => ViewTransitionLike;
    },
    scopedHost: boolean
  ): boolean => {
    activateScope(scopedHost);
    try {
      const transition = host.startViewTransition?.({
        update: () => {
          flushSync(() => {
            apply(true);
          });
        },
        types: [vtType],
      });
      if (!transition) {
        cleanupScope();
        return false;
      }
      transition.ready?.catch?.(() => {});
      const finished = transition.finished;
      if (finished && typeof finished.finally === 'function') {
        void finished.catch(() => {}).finally(cleanupScope);
      } else {
        cleanupScope();
      }
      return true;
    } catch {
      cleanupScope();
      return false;
    }
  };

  const supportsScopedTransition =
    typeof Element !== 'undefined' &&
    'startViewTransition' in Element.prototype &&
    Boolean(scopeEl) &&
    typeof (scopeEl as HTMLElement & { startViewTransition?: unknown }).startViewTransition ===
      'function';

  if (supportsScopedTransition && scopeEl) {
    if (
      runOnHost(
        scopeEl as HTMLElement & {
          startViewTransition?: (opts: ViewTransitionOptionsLike) => ViewTransitionLike;
        },
        true
      )
    ) {
      return true;
    }
  }

  const docWithVT = document as Document & {
    startViewTransition?: (opts: ViewTransitionOptionsLike) => ViewTransitionLike;
  };
  if (typeof docWithVT.startViewTransition === 'function') {
    if (runOnHost(docWithVT, false)) {
      return true;
    }
  }

  apply(false);
  return false;
}

/**
 * Directional slide transition for What's New pagination.
 * Prefers element-scoped `scopeEl.startViewTransition({ update, types })` when
 * supported, falls back to `document.startViewTransition({ update, types })`
 * when `:active-view-transition-type()` is supported, and otherwise delegates
 * to the caller's CSS compositor keyframe fallback (`apply(false)`).
 */
export function runWhatsNewSlideTransition(
  scopeEl: HTMLElement | null,
  direction: WhatsNewSlideDirection,
  apply: (usedViewTransition: boolean) => void
): boolean {
  const vtType = direction === 'forward' ? 'whats-new-forward' : 'whats-new-backward';
  return runTypedViewTransition(scopeEl, vtType, apply);
}

export type StudyGoalTransitionKind = 'forward' | 'backward' | 'created';

/**
 * Choreographed View Transition for the Study Goals 3-step wizard and created
 * celebration screen (follows DESIGN_SYSTEM.md §5.3).
 */
export function runStudyGoalTransition(
  scopeEl: HTMLElement | null,
  kind: StudyGoalTransitionKind,
  apply: (usedViewTransition: boolean) => void
): boolean {
  const vtType =
    kind === 'created'
      ? 'study-goal-created'
      : kind === 'forward'
      ? 'study-goal-forward'
      : 'study-goal-backward';
  return runTypedViewTransition(scopeEl, vtType, apply);
}
