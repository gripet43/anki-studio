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
 * Progressive theme / accent cross-fade via `document.startViewTransition`.
 * Safely falls back to a synchronous state update in SSR, reduced-motion,
 * Windows Qt6 WebEngine (ANGLE D3D11 snapshot flash prevention), hidden
 * documents, or runtimes without `startViewTransition`.
 */
export function runThemeViewTransition(apply: () => void): boolean {
  if (
    typeof document === 'undefined' ||
    typeof window === 'undefined' ||
    document.visibilityState === 'hidden' ||
    isWindowsRuntime()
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

  try {
    activeThemeViewTransition = true;
    const transition = docWithVT.startViewTransition(() => {
      flushSync(apply);
    });
    const finish = transition?.finished;
    if (finish && typeof finish.finally === 'function') {
      void finish
        .catch(() => {})
        .finally(() => {
          activeThemeViewTransition = false;
        });
    } else {
      activeThemeViewTransition = false;
    }
    return true;
  } catch {
    activeThemeViewTransition = false;
    apply();
    return false;
  }
}

/**
 * Serene workspace <-> Zen sanctuary cross-dissolve via `document.startViewTransition`.
 * Safely falls back to a synchronous state update in SSR, reduced-motion,
 * hidden documents, or runtimes without `startViewTransition`.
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
  if (reduced || isWindowsRuntime() || typeof docWithVT.startViewTransition !== 'function') {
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

  const cleanup = () => {
    root.classList.remove(cls);
  };

  try {
    const transition = docWithVT.startViewTransition(() => {
      flushSync(apply);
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
    apply();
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
  if (reduced || isWindowsRuntime()) {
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
