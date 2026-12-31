import React, { useCallback, useMemo } from 'react';
import type { McqCardData, McqOptionItem } from '../../bridge/pycmd';
import { translate } from '../../i18n/translations';
import { getClosestFromTarget } from '../../utils/domTarget';
import { renderMathAndRichHtml } from '../../utils/mathRenderer';
import { buildShuffledMcqOptions, evaluateMcqSelection } from '../../utils/mcq';

export interface McqReviewCardProps {
  mcq: McqCardData;
  cardKey: string;
  language: string;
  shuffleOptions: boolean;
  showShortcutHints: boolean;
  selectedIndices: number[];
  submitted: boolean;
  onSelectOption: (origIndex: number) => void;
  onConfirmMultiple: () => void;
  onImageZoom?: (target: { src: string; alt: string }) => void;
  previewMode?: boolean;
  scaleFactor?: number;
  typographyStyle?: React.CSSProperties;
}

export const McqReviewCard: React.FC<McqReviewCardProps> = ({
  mcq,
  cardKey,
  language,
  shuffleOptions,
  showShortcutHints,
  selectedIndices,
  submitted,
  onSelectOption,
  onConfirmMultiple,
  onImageZoom,
  previewMode = false,
  scaleFactor = 1,
  typographyStyle,
}) => {
  const t = useCallback(
    (key: string, params?: Record<string, string | number>) =>
      translate(language as any, key as any, params),
    [language]
  );

  const displayedOptions = useMemo<McqOptionItem[]>(
    () => buildShuffledMcqOptions(mcq.options, cardKey, shuffleOptions),
    [mcq.options, cardKey, shuffleOptions]
  );

  const correctSet = useMemo(() => new Set(mcq.correctIndices), [mcq.correctIndices]);
  const selectedSet = useMemo(() => new Set(selectedIndices), [selectedIndices]);

  const evaluation = useMemo(
    () =>
      submitted
        ? evaluateMcqSelection(mcq.mode, selectedIndices, mcq.correctIndices)
        : null,
    [submitted, mcq.mode, selectedIndices, mcq.correctIndices]
  );

  const correctDisplayLetters = useMemo(() => {
    const letters: string[] = [];
    displayedOptions.forEach((opt, displayIdx) => {
      if (correctSet.has(opt.index)) {
        letters.push(String.fromCharCode(65 + (displayIdx % 26)));
      }
    });
    return letters.join(', ');
  }, [displayedOptions, correctSet]);

  const isDirectReveal = submitted && selectedIndices.length === 0;
  const isMultiplePartialMiss = Boolean(
    submitted &&
      mcq.mode === 'multiple' &&
      !isDirectReveal &&
      evaluation &&
      !evaluation.isCorrect &&
      evaluation.wrongIndices.length === 0 &&
      evaluation.missedIndices.length > 0
  );

  const renderedQuestion = useMemo(
    () => renderMathAndRichHtml(mcq.questionHtml || '', false),
    [mcq.questionHtml]
  );

  const renderedExplanation = useMemo(
    () => (mcq.explanationHtml ? renderMathAndRichHtml(mcq.explanationHtml, false) : ''),
    [mcq.explanationHtml]
  );

  const handleRichContentClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (!onImageZoom) return;
      const img = getClosestFromTarget(e.target, 'img') as HTMLImageElement | null;
      if (img && img.src) {
        e.stopPropagation();
        onImageZoom({ src: img.src, alt: img.alt || '' });
      }
    },
    [onImageZoom]
  );

  const isScaled = scaleFactor !== 1 && !previewMode;
  const scaledPx = (base: number) => `${Math.round(base * scaleFactor * 10) / 10}px`;
  const stemStyle = isScaled ? { fontSize: scaledPx(18) } : undefined;
  const optionStyle = isScaled ? { fontSize: scaledPx(15) } : undefined;
  const badgeSizePx = Math.round(26 * Math.min(Math.max(scaleFactor, 0.8), 1.35));
  const badgeStyle = isScaled
    ? {
        inlineSize: `${badgeSizePx}px`,
        blockSize: `${badgeSizePx}px`,
        fontSize: scaledPx(12),
      }
    : undefined;
  const outcomeStyle = isScaled ? { fontSize: scaledPx(12.5) } : undefined;
  const explanationStyle = isScaled ? { fontSize: scaledPx(14) } : undefined;

  return (
    <div
      className="mcq-card w-full select-text"
      style={typographyStyle}
      data-mcq-mode={mcq.mode}
      data-mcq-submitted={submitted ? 'true' : 'false'}
    >
      {/* Question type pill + hint */}
      <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
        <span className="mcq-mode-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
          <span>{mcq.mode === 'multiple' ? t('mcqMultipleBadge') : t('mcqSingleBadge')}</span>
        </span>
        {mcq.mode === 'multiple' && !submitted && (
          <span className="text-[11px] text-[var(--text-secondary)]">
            {t('mcqMultipleSelectHint')}
          </span>
        )}
      </div>

      {/* Question stem */}
      <div
        className={`mcq-question rich-card-content font-semibold leading-relaxed text-[var(--text-primary)] ${
          previewMode ? 'text-[15px] mb-3.5' : 'text-[18px] mb-5'
        }`}
        style={stemStyle}
        onClick={handleRichContentClick}
        dangerouslySetInnerHTML={{ __html: renderedQuestion }}
      />

      {/* Options list */}
      <div
        role={mcq.mode === 'single' ? 'radiogroup' : 'group'}
        aria-label={mcq.mode === 'multiple' ? t('mcqMultipleBadge') : t('mcqSingleBadge')}
        className={`flex flex-col ${previewMode ? 'gap-2' : 'gap-2.5'}`}
      >
        {displayedOptions.map((opt, displayIdx) => {
          const isSelected = selectedSet.has(opt.index);
          const isCorrect = correctSet.has(opt.index);
          const letter = String.fromCharCode(65 + (displayIdx % 26));
          const optionHtml = renderMathAndRichHtml(opt.html || '', false);

          let stateClass = '';
          let statusPill: { label: string; kind: 'correct' | 'missed' } | null = null;
          let iconType: 'check' | 'cross' | 'missed' | null = null;

          if (submitted) {
            if (isCorrect && isSelected) {
              stateClass = 'mcq-option-correct';
              iconType = 'check';
            } else if (!isCorrect && isSelected) {
              stateClass = 'mcq-option-wrong';
              iconType = 'cross';
            } else if (isCorrect && !isSelected) {
              if (mcq.mode === 'multiple' && !isDirectReveal) {
                stateClass = 'mcq-option-missed';
                iconType = 'missed';
                statusPill = { label: t('mcqMissedOptionTag'), kind: 'missed' };
              } else {
                stateClass = 'mcq-option-correct';
                iconType = 'check';
                statusPill = { label: t('mcqCorrectOptionTag'), kind: 'correct' };
              }
            } else {
              stateClass = 'mcq-option-dimmed';
            }
          } else if (isSelected) {
            stateClass = 'mcq-option-selected';
          }

          return (
            <button
              key={`${opt.index}-${displayIdx}`}
              type="button"
              role={mcq.mode === 'single' ? 'radio' : 'checkbox'}
              aria-checked={isSelected}
              aria-disabled={submitted}
              disabled={submitted}
              onClick={() => {
                if (!submitted) onSelectOption(opt.index);
              }}
              style={optionStyle}
              className={`mcq-option w-full text-start flex items-start gap-3 rounded-xl border ${
                previewMode ? 'px-3 py-2 text-[13px]' : 'px-4 py-3 text-[15px]'
              } ${stateClass}`}
            >
              <span className="mcq-badge shrink-0 mt-0.5" style={badgeStyle}>
                {letter}
              </span>

              <span
                className="mcq-option-body flex-1 min-w-0 leading-snug break-words"
                onClick={handleRichContentClick}
                dangerouslySetInnerHTML={{ __html: optionHtml }}
              />

              {statusPill && (
                <span
                  className={`${
                    statusPill.kind === 'correct' ? 'mcq-correct-pill' : 'mcq-missed-pill'
                  } shrink-0 px-2 py-0.5 rounded-md text-[11px] font-medium`}
                >
                  {statusPill.label}
                </span>
              )}

              {iconType === 'check' && (
                <svg
                  className="mcq-status-icon w-5 h-5 shrink-0 mt-0.5 text-[var(--status-success-text)]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path className="animate-draw-check" d="M5 13l4 4L19 7" />
                </svg>
              )}

              {iconType === 'cross' && (
                <svg
                  className="mcq-status-icon w-5 h-5 shrink-0 mt-0.5 text-[var(--status-danger-text)]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6L6 18" />
                  <path d="M6 6l12 12" />
                </svg>
              )}

              {iconType === 'missed' && (
                <svg
                  className="mcq-status-icon w-5 h-5 shrink-0 mt-0.5 text-[var(--status-warning-text)]"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 8v4" />
                  <path d="M12 16h.01" />
                </svg>
              )}

              {!submitted && showShortcutHints && !previewMode && displayIdx < 6 && (
                <kbd className="mcq-kbd shrink-0 mt-0.5 px-1.5 py-0.5 rounded text-[11px] font-mono">
                  {displayIdx + 1}
                </kbd>
              )}
            </button>
          );
        })}
      </div>

      {/* Multiple-choice confirm CTA before reveal */}
      {mcq.mode === 'multiple' && !submitted && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-[12px] text-[var(--text-secondary)]">
            {t('mcqSelectedCountLabel', { count: selectedIndices.length })}
          </span>
          <button
            type="button"
            disabled={selectedIndices.length === 0}
            onClick={onConfirmMultiple}
            className="mcq-confirm-btn px-4 py-2 rounded-xl text-[13px] font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-2"
          >
            <span>{t('mcqConfirmBtn')}</span>
            {showShortcutHints && !previewMode && (
              <kbd className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-white/20">Space</kbd>
            )}
          </button>
        </div>
      )}

      {/* Post-submit outcome + Explanation */}
      {submitted && evaluation && (
        <div className="mt-4 space-y-3 ui-answer-reveal">
          <div
            style={outcomeStyle}
            className={`mcq-outcome-banner px-3.5 py-2 rounded-xl border text-[12.5px] font-medium flex items-center justify-between gap-2 flex-wrap ${
              evaluation.isCorrect ? 'mcq-outcome-correct' : 'mcq-outcome-wrong'
            }`}
          >
            <span>
              {evaluation.isCorrect
                ? t('mcqResultCorrect', { rating: t('rateGood') })
                : isDirectReveal
                ? t('mcqResultRevealed', { rating: t('rateAgain') })
                : isMultiplePartialMiss
                ? t('mcqResultIncomplete', { rating: t('rateAgain') })
                : t('mcqResultIncorrect', { rating: t('rateAgain') })}
            </span>
            {!evaluation.isCorrect && (
              <span className="text-[11.5px] opacity-90">
                {mcq.mode === 'multiple' && !isDirectReveal && evaluation.missedIndices.length > 0
                  ? `${t('mcqCorrectAnswerSummary', { answers: correctDisplayLetters })} · ${t('mcqMissedSummary', { count: evaluation.missedIndices.length })}`
                  : correctDisplayLetters
                  ? t('mcqCorrectAnswerSummary', { answers: correctDisplayLetters })
                  : null}
              </span>
            )}
          </div>

          {renderedExplanation.trim().length > 0 && (
            <div className="mcq-explanation rounded-xl border px-4 py-3 text-start">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)] mb-1.5">
                {t('mcqExplanationHeading')}
              </div>
              <div
                style={explanationStyle}
                className="rich-card-content text-[14px] leading-relaxed text-[var(--text-primary)] break-words"
                onClick={handleRichContentClick}
                dangerouslySetInnerHTML={{ __html: renderedExplanation }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
