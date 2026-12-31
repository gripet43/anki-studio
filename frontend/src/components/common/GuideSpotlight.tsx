import React, { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { translate } from '../../i18n/translations';
import { appActions, useAppStore } from '../../stores/useAppStore';
import { resolveThemeMode } from '../../utils/themeTokens';
import { CloseIcon } from './Icons';

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

const PADDING = 6;
const POPOVER_W = 312;
const POPOVER_EST_H = 164;
const VIEWPORT_MARGIN = 12;
const ANCHOR_TIMEOUT_MS = 1800;

function findVisibleAnchor(anchorId: string): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const nodes = document.querySelectorAll<HTMLElement>(`[data-guide-anchor="${anchorId}"]`);
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return el;
    }
  }
  return null;
}

function computePopoverStyle(target: RectBox, vw: number, vh: number): React.CSSProperties {
  const paddedTop = Math.max(0, target.top - PADDING);
  const paddedLeft = Math.max(0, target.left - PADDING);
  const paddedBottom = Math.min(vh, target.top + target.height + PADDING);
  const paddedRight = Math.min(vw, target.left + target.width + PADDING);
  const centerX = (paddedLeft + paddedRight) / 2;

  const clampedLeft = Math.max(
    VIEWPORT_MARGIN,
    Math.min(vw - POPOVER_W - VIEWPORT_MARGIN, centerX - POPOVER_W / 2)
  );

  // Prefer below, flip above if not enough room below, else side/center
  const spaceBelow = vh - paddedBottom - VIEWPORT_MARGIN;
  const spaceAbove = paddedTop - VIEWPORT_MARGIN;

  if (spaceBelow >= POPOVER_EST_H) {
    return { top: paddedBottom + 10, left: clampedLeft, width: POPOVER_W };
  }
  if (spaceAbove >= POPOVER_EST_H) {
    return {
      bottom: vh - paddedTop + 10,
      left: clampedLeft,
      width: POPOVER_W,
    };
  }
  // Place beside if wide enough
  const spaceRight = vw - paddedRight - VIEWPORT_MARGIN;
  if (spaceRight >= POPOVER_W + 12) {
    return {
      top: Math.max(VIEWPORT_MARGIN, Math.min(vh - POPOVER_EST_H - VIEWPORT_MARGIN, paddedTop)),
      left: paddedRight + 12,
      width: POPOVER_W,
    };
  }
  const spaceLeft = paddedLeft - VIEWPORT_MARGIN;
  if (spaceLeft >= POPOVER_W + 12) {
    return {
      top: Math.max(VIEWPORT_MARGIN, Math.min(vh - POPOVER_EST_H - VIEWPORT_MARGIN, paddedTop)),
      left: Math.max(VIEWPORT_MARGIN, paddedLeft - POPOVER_W - 12),
      width: POPOVER_W,
    };
  }
  return {
    bottom: VIEWPORT_MARGIN + 8,
    left: clampedLeft,
    width: POPOVER_W,
  };
}

export const GuideSpotlight: React.FC = () => {
  const { activeGuideTour, theme, systemDark, resolvedLang } = useAppStore();
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [portalHost, setPortalHost] = useState<Element | null>(null);

  const isDark = resolveThemeMode(theme, systemDark) === 'dark';
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);

  const currentStep =
    activeGuideTour && activeGuideTour.steps[activeGuideTour.stepIndex]
      ? activeGuideTour.steps[activeGuideTour.stepIndex]
      : null;

  // Locate target anchor, scroll into view, track geometry, and listen for direct clicks
  useEffect(() => {
    if (!currentStep || typeof document === 'undefined') {
      setTargetRect(null);
      setFallbackMode(false);
      setPortalHost(null);
      return;
    }

    let cancelled = false;
    let boundEl: HTMLElement | null = null;
    let observer: MutationObserver | null = null;
    let rafId: number | null = null;
    let settleTimer: number | null = null;
    let advanceTimer: number | null = null;

    const updatePortalHost = () => {
      const openDialog = document.querySelector('dialog[open]');
      setPortalHost(openDialog || document.body);
    };

    const measure = () => {
      if (cancelled || !boundEl) return;
      if (!document.contains(boundEl)) {
        boundEl = findVisibleAnchor(currentStep.anchor);
      }
      if (!boundEl) return;
      const r = boundEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setTargetRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      }
    };

    const handleTargetClick = () => {
      if (currentStep.advanceOnAnchorClick === false) return;
      if (advanceTimer !== null) window.clearTimeout(advanceTimer);
      advanceTimer = window.setTimeout(() => {
        if (!cancelled) {
          appActions.advanceGuideTour();
        }
      }, 180);
    };

    const bindElement = (el: HTMLElement) => {
      if (boundEl === el) return;
      if (boundEl) {
        boundEl.removeAttribute('data-guide-spotlight-target');
        boundEl.removeEventListener('click', handleTargetClick, true);
      }
      boundEl = el;
      boundEl.setAttribute('data-guide-spotlight-target', 'true');
      boundEl.addEventListener('click', handleTargetClick, true);
      setFallbackMode(false);
      updatePortalHost();
      try {
        boundEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch {
        // Ignore in non-browser environments
      }
      measure();
      // Re-measure after smooth scroll settles
      settleTimer = window.setTimeout(measure, 280);
    };

    const tryFind = (): boolean => {
      const el = findVisibleAnchor(currentStep.anchor);
      if (el) {
        bindElement(el);
        return true;
      }
      return false;
    };

    setTargetRect(null);
    setFallbackMode(false);
    updatePortalHost();

    if (!tryFind()) {
      observer = new MutationObserver(() => {
        if (tryFind() && observer) {
          observer.disconnect();
          observer = null;
        }
      });
      observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    }

    const timeoutId = window.setTimeout(() => {
      if (!cancelled && !boundEl) {
        if (observer) {
          observer.disconnect();
          observer = null;
        }
        updatePortalHost();
        setFallbackMode(true);
      }
    }, ANCHOR_TIMEOUT_MS);

    const onViewportChange = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(measure);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        appActions.dismissGuideTour();
      }
    };

    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      if (advanceTimer !== null) window.clearTimeout(advanceTimer);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
      if (boundEl) {
        boundEl.removeAttribute('data-guide-spotlight-target');
        boundEl.removeEventListener('click', handleTargetClick, true);
      }
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [activeGuideTour?.tourId, activeGuideTour?.stepIndex, currentStep]);

  // Keep layout synced immediately on step switch in SSR-safe way
  useLayoutEffect(() => {
    if (!currentStep) {
      setTargetRect(null);
    }
  }, [currentStep]);

  if (!activeGuideTour || !currentStep) return null;

  const totalSteps = activeGuideTour.steps.length;
  const currentNum = activeGuideTour.stepIndex + 1;
  const isLast = currentNum >= totalSteps;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const padded = targetRect
    ? {
        top: Math.max(0, targetRect.top - PADDING),
        left: Math.max(0, targetRect.left - PADDING),
        right: Math.min(vw, targetRect.left + targetRect.width + PADDING),
        bottom: Math.min(vh, targetRect.top + targetRect.height + PADDING),
        width: targetRect.width + PADDING * 2,
        height: targetRect.height + PADDING * 2,
      }
    : null;

  const popoverStyle: React.CSSProperties =
    targetRect && !fallbackMode
      ? computePopoverStyle(targetRect, vw, vh)
      : {
          bottom: 24,
          left: '50%',
          transform: 'translateX(-50%)',
          width: POPOVER_W,
        };

  const bodyText =
    fallbackMode && currentStep.fallbackBodyKey
      ? t(currentStep.fallbackBodyKey)
      : t(currentStep.bodyKey);

  const content = (
    <div
      data-guide-spotlight="true"
      data-guide-tour-id={activeGuideTour.tourId}
      data-guide-step-index={activeGuideTour.stepIndex}
      className="fixed inset-0 z-[120] pointer-events-none select-none"
      role="region"
      aria-live="polite"
      aria-label={t('quickGuideTitle')}
    >
      {/* 4-rectangle cutout dim overlay (bg-black/35, target stays directly clickable) */}
      {padded && !fallbackMode ? (
        <>
          <div
            className="fixed bg-black/35 pointer-events-auto"
            style={{ top: 0, left: 0, right: 0, height: padded.top }}
          />
          <div
            className="fixed bg-black/35 pointer-events-auto"
            style={{ top: padded.bottom, left: 0, right: 0, bottom: 0 }}
          />
          <div
            className="fixed bg-black/35 pointer-events-auto"
            style={{
              top: padded.top,
              left: 0,
              width: padded.left,
              height: Math.max(0, padded.bottom - padded.top),
            }}
          />
          <div
            className="fixed bg-black/35 pointer-events-auto"
            style={{
              top: padded.top,
              left: padded.right,
              right: 0,
              height: Math.max(0, padded.bottom - padded.top),
            }}
          />

          {/* 2px Brand Highlight Ring + Subtle Motion-Safe Pulse */}
          <div
            data-guide-spotlight-ring="true"
            className="fixed rounded-xl border-2 border-[var(--brand)] pointer-events-none"
            style={{
              top: padded.top,
              left: padded.left,
              width: Math.max(0, padded.right - padded.left),
              height: Math.max(0, padded.bottom - padded.top),
              boxShadow: '0 0 0 3px rgba(var(--brand-rgb), 0.18)',
            }}
          >
            <span
              aria-hidden="true"
              className="absolute -inset-1 rounded-[14px] border border-[var(--brand)]/50 motion-safe:animate-pulse pointer-events-none"
            />
          </div>
        </>
      ) : null}

      {/* Instruction Popover Card */}
      <div
        data-guide-spotlight-card="true"
        style={popoverStyle}
        className={`fixed z-[121] pointer-events-auto rounded-2xl border p-4 shadow-2xl ${
          isDark
            ? 'bg-[#1D1E26] border-[#323444] text-[#F2F3F7] shadow-[0_20px_60px_rgba(0,0,0,0.65)]'
            : 'bg-white border-[var(--border-subtle)] text-[#1D1D1F] shadow-[0_18px_48px_rgba(15,23,42,0.18)]'
        }`}
      >
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-mono font-semibold tabular-nums bg-[var(--brand-soft)] text-[var(--brand-text)] shrink-0">
              {currentNum} / {totalSteps}
            </span>
            <h3 className="text-[13px] font-bold tracking-tight truncate">
              {t(currentStep.titleKey)}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => appActions.dismissGuideTour()}
            aria-label={t('close')}
            className="w-6 h-6 rounded-md flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <CloseIcon className="w-3.5 h-3.5" />
          </button>
        </div>

        <p className="text-[12px] leading-relaxed text-[var(--text-secondary)] text-pretty m-0">
          {bodyText}
        </p>

        <div className="mt-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => appActions.dismissGuideTour()}
            className="text-[11.5px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer px-1.5 py-1 rounded-md"
          >
            {t('guideSpotlightSkipBtn')}
          </button>
          <button
            type="button"
            onClick={() => appActions.advanceGuideTour()}
            className="btn-primary !h-8 !px-3.5 !text-[12px] shrink-0"
          >
            {isLast ? t('guideSpotlightDoneBtn') : t('guideSpotlightNextBtn')}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined' || !portalHost) {
    return content;
  }
  return createPortal(content, portalHost);
};
