import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePresence } from '../../hooks/usePresence';
import { isRtlLanguage, translate, type TranslationKey } from '../../i18n/translations';
import { appActions, useAppStore } from '../../stores/useAppStore';
import { isTypingTarget } from '../../utils/domTarget';
import {
  runWhatsNewSlideTransition,
  type WhatsNewSlideDirection,
} from '../../utils/viewTransition';
import {
  WHATS_NEW_DISPLAY_VERSION,
  WHATS_NEW_SLIDES,
  type WhatsNewSlide,
} from '../../utils/whatsNew';
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from './Icons';
import { WhatsNewSlideIllustration } from './ThemeIllustrations';

let supportsDisplayTransitionCache: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransitionCache !== undefined) {
    return supportsDisplayTransitionCache;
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
  // Intentional shorthand: browsers without allow-discrete drop the rule so display:none applies immediately.
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  window.getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransitionCache = window.getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransitionCache;
}

function supportsTopLayerExit(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.CSS?.supports?.('overlay', 'auto')) &&
    canTransitionDisplay()
  );
}

const WhereHintIcon: React.FC = () => (
  <svg
    className="w-3.5 h-3.5 shrink-0 text-[var(--brand-text)] mt-[0.1875rem]"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="10" />
    <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
  </svg>
);

export const WhatsNewModal: React.FC = () => {
  const { whatsNewModalOpen, resolvedLang, accentColor } = useAppStore();
  const [activeIndex, setActiveIndex] = useState(0);
  const [slideAnimDir, setSlideAnimDir] = useState<'none' | WhatsNewSlideDirection>('none');
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const primaryActionRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);
  const prevIndexRef = useRef(0);
  const activeIndexRef = useRef(0);

  const t = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);

  const totalSlides = WHATS_NEW_SLIDES.length;
  const clampedIndex = Math.max(0, Math.min(totalSlides - 1, activeIndex));
  activeIndexRef.current = clampedIndex;
  const slide: WhatsNewSlide = WHATS_NEW_SLIDES[clampedIndex];
  const isFirst = clampedIndex === 0;
  const isLast = clampedIndex === totalSlides - 1;
  const isRtl = isRtlLanguage(resolvedLang);

  const navigateToSlide = useCallback(
    (rawTarget: number) => {
      const current = activeIndexRef.current;
      const target = Math.max(0, Math.min(totalSlides - 1, rawTarget));
      if (target === current) return;
      const logicalDir: WhatsNewSlideDirection = target > current ? 'forward' : 'backward';
      const visualDir: WhatsNewSlideDirection = isRtl
        ? logicalDir === 'forward'
          ? 'backward'
          : 'forward'
        : logicalDir;

      runWhatsNewSlideTransition(viewportRef.current, visualDir, (usedVT) => {
        activeIndexRef.current = target;
        setSlideAnimDir(usedVT ? 'none' : visualDir);
        setActiveIndex(target);
      });
    },
    [isRtl, totalSlides]
  );

  const presence = usePresence(whatsNewModalOpen, 220);

  const closeDialogTopLayer = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog || !dialog.open) {
      appActions.closeWhatsNewModal();
      return;
    }

    if (supportsTopLayerExit()) {
      dialog.close();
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
        dialog.close();
      }
    });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (whatsNewModalOpen) {
      if (!wasOpenRef.current) {
        activeIndexRef.current = 0;
        setSlideAnimDir('none');
        setActiveIndex(0);
        prevIndexRef.current = 0;
      }
      wasOpenRef.current = true;
      if (dialog) {
        delete dialog.dataset.closing;
        dialog.returnValue = '';
        primaryActionRef.current?.setAttribute('autofocus', '');
        if (!dialog.open && typeof dialog.showModal === 'function') {
          try {
            dialog.showModal();
          } catch {
            // Ignore edge HMR / already-open modal errors
          }
        }
      }
      return;
    }

    wasOpenRef.current = false;
    if (dialog && dialog.open) {
      closeDialogTopLayer(dialog);
    }
  }, [whatsNewModalOpen, presence.mounted, closeDialogTopLayer]);

  useEffect(() => {
    if (!whatsNewModalOpen) {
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
  }, [whatsNewModalOpen, clampedIndex]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!presence.mounted || !dialog) return;

    const handleNativeClose = () => {
      dialog.returnValue = '';
      appActions.closeWhatsNewModal();
    };

    const handleNativeCancel = (e: Event) => {
      e.preventDefault();
    };

    dialog.addEventListener('close', handleNativeClose);
    dialog.addEventListener('cancel', handleNativeCancel);
    return () => {
      dialog.removeEventListener('close', handleNativeClose);
      dialog.removeEventListener('cancel', handleNativeCancel);
    };
  }, [presence.mounted, closeDialogTopLayer]);

  useEffect(() => {
    if (!whatsNewModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        const cur = activeIndexRef.current;
        navigateToSlide(isRtl ? cur - 1 : cur + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = activeIndexRef.current;
        navigateToSlide(isRtl ? cur + 1 : cur - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [whatsNewModalOpen, isRtl, navigateToSlide]);

  if (!presence.mounted) return null;

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'none' } as React.DialogHTMLAttributes<HTMLDialogElement>)}
      aria-labelledby={titleId}
      className="whats-new-dialog"
    >
      <div className="whats-new-dialog-surface">
        <div ref={viewportRef} className="whats-new-viewport">
          <div className="whats-new-stage">
            <div className="whats-new-topbar">
              <span className="whats-new-badge">
                {t('whatsNewBadge', { version: WHATS_NEW_DISPLAY_VERSION })}
              </span>
            </div>

            <div
              key={slide.id}
              data-slide-dir={slideAnimDir}
              className="whats-new-stage-art"
            >
              <WhatsNewSlideIllustration
                variant={slide.illustration}
                accentColor={accentColor}
                enabled={true}
              />
            </div>
          </div>

          <div className="whats-new-body">
            <div
              key={slide.id}
              data-slide-dir={slideAnimDir}
              className="whats-new-copy-slide"
            >
              <h2
                ref={headingRef}
                id={titleId}
                tabIndex={-1}
                className="whats-new-title"
              >
                {t(slide.titleKey)}
              </h2>
              <p className="whats-new-desc">{t(slide.descKey)}</p>

              {slide.whereKey && (
                <div className="whats-new-where">
                  <WhereHintIcon />
                  <p className="whats-new-where-text">
                    <span className="whats-new-where-label">{t('whatsNewWhereLabel')}</span>
                    <span className="whats-new-where-path">{t(slide.whereKey)}</span>
                  </p>
                </div>
              )}

              {slide.chipKeys && slide.chipKeys.length > 0 && (
                <ul className="whats-new-chip-list" role="list">
                  {slide.chipKeys.map((chipKey) => (
                    <li key={chipKey} className="whats-new-chip">
                      <CheckIcon
                        className="w-3.5 h-3.5 shrink-0 text-[var(--brand-text)]"
                        strokeWidth={2.4}
                      />
                      <span>{t(chipKey)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="whats-new-footer">
          <nav aria-label={t('whatsNewPaginationLabel')} className="whats-new-dots">
            {WHATS_NEW_SLIDES.map((item, idx) => {
              const isActive = idx === clampedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToSlide(idx)}
                  aria-label={t('whatsNewStepAria', {
                    current: idx + 1,
                    total: totalSlides,
                  })}
                  aria-current={isActive ? 'step' : undefined}
                  className="whats-new-dot-btn"
                >
                  <span
                    aria-hidden="true"
                    className={`whats-new-dot-pill ${isActive ? 'is-active' : ''}`}
                  />
                </button>
              );
            })}
          </nav>

          <div className="whats-new-nav-actions">
            {!isFirst && (
              <button
                type="button"
                onClick={() => navigateToSlide(activeIndexRef.current - 1)}
                className="whats-new-btn whats-new-btn--secondary"
              >
                <ChevronLeftIcon
                  className="w-3.5 h-3.5 shrink-0 rtl:scale-x-[-1]"
                  strokeWidth={2.1}
                />
                <span>{t('whatsNewPrevBtn')}</span>
              </button>
            )}

            <button
              ref={primaryActionRef}
              type="button"
              onClick={() => {
                if (isLast) {
                  closeDialogTopLayer(dialogRef.current);
                } else {
                  navigateToSlide(activeIndexRef.current + 1);
                }
              }}
              className="whats-new-btn whats-new-btn--primary"
            >
              <span>{isLast ? t('whatsNewDoneBtn') : t('whatsNewNextBtn')}</span>
              {!isLast && (
                <ChevronRightIcon
                  className="w-3.5 h-3.5 shrink-0 rtl:scale-x-[-1]"
                  strokeWidth={2.2}
                />
              )}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
