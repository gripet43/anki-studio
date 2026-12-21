import React, { useEffect, useRef, useState } from 'react';
import { usePresence } from '../../hooks/usePresence';
import type { TranslationKey } from '../../i18n/translations';
import {
  COCO_WALKER_STRIDE_MS,
  getCocoProgressStage,
  resolveCocoWalkerMode,
  type ReviewMilestoneNodeState,
  type ReviewMilestonePercent,
} from '../../utils/reviewMilestones';
import { Tooltip } from '../common/Tooltip';

export interface ReviewerProgressBarProps {
  value: number;
  max: number;
  progressPct: number;
  completedCount: number;
  totalSessionCards: number;
  color: string;
  milestones: readonly ReviewMilestoneNodeState[];
  showMilestones: boolean;
  showCocoRunner?: boolean;
  compact?: boolean;
  justReachedPercent?: ReviewMilestonePercent | null;
  whisperPercent?: ReviewMilestonePercent | null;
  isCompleteBar?: boolean;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}

const preventFocusAndDrag = (e: React.MouseEvent<HTMLElement>) => {
  e.preventDefault();
  e.stopPropagation();
};

function getMilestoneLabelKey(percent: ReviewMilestonePercent): TranslationKey {
  if (percent === 25) return 'reviewMilestone25';
  if (percent === 50) return 'reviewMilestone50';
  return 'reviewMilestone75';
}

/**
 * 复习页顶部/右侧栏统一进度条组件：
 * - 完整保留原生 `<progress>` 无障碍语义；
 * - 按自适应节点在 25% / 50% / 75% 叠加低干扰微里程碑印章与 2.2s 静默微胶囊；
 * - 使用逻辑方向属性 `inset-inline-start` 原生兼容阿拉伯语 RTL，且零常驻 `transform` 满足 Windows 防频闪铁律。
 */
export const ReviewerProgressBar: React.FC<ReviewerProgressBarProps> = ({
  value,
  max,
  progressPct,
  completedCount,
  totalSessionCards,
  color,
  milestones,
  showMilestones,
  showCocoRunner = true,
  compact = false,
  justReachedPercent = null,
  whisperPercent = null,
  isCompleteBar = false,
  t,
}) => {
  const safeMax = Math.max(1, max);
  const safeValue = Math.max(0, Math.min(safeMax, value));
  const fillPct = Math.max(0, Math.min(100, (safeValue / safeMax) * 100));
  const cocoStage = getCocoProgressStage(fillPct);
  const showActiveMilestones = Boolean(showMilestones && !isCompleteBar);
  const showAnimatedCoco = Boolean(showActiveMilestones && showCocoRunner && !compact);

  // 仅当已完成数前进时让小 Coco 切入 6 帧漫步/冲刺小跑，到位后完全静止待命（看题时零干扰）
  const prevCompletedRef = useRef<number>(completedCount);
  const strideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isWalking, setIsWalking] = useState(false);
  const [strideSeq, setStrideSeq] = useState(0);

  useEffect(() => {
    const prev = prevCompletedRef.current;
    prevCompletedRef.current = completedCount;
    if (!showAnimatedCoco) {
      if (strideTimerRef.current) {
        clearTimeout(strideTimerRef.current);
        strideTimerRef.current = null;
      }
      setIsWalking(false);
      return;
    }
    if (completedCount > prev) {
      setIsWalking(true);
      setStrideSeq((s) => s + 1);
      if (strideTimerRef.current) clearTimeout(strideTimerRef.current);
      strideTimerRef.current = setTimeout(() => {
        strideTimerRef.current = null;
        setIsWalking(false);
      }, COCO_WALKER_STRIDE_MS);
    } else if (completedCount < prev) {
      if (strideTimerRef.current) {
        clearTimeout(strideTimerRef.current);
        strideTimerRef.current = null;
      }
      setIsWalking(false);
    }
  }, [completedCount, showAnimatedCoco]);

  useEffect(() => {
    return () => {
      if (strideTimerRef.current) clearTimeout(strideTimerRef.current);
    };
  }, []);

  const walkerMode = resolveCocoWalkerMode(isWalking || justReachedPercent !== null, fillPct);
  const whisperPresence = usePresence(Boolean(showActiveMilestones && whisperPercent !== null), 180);
  const lastWhisperPercentRef = useRef<ReviewMilestonePercent | null>(null);
  if (whisperPercent !== null) {
    lastWhisperPercentRef.current = whisperPercent;
  }
  const activeWhisperPercent = whisperPercent ?? lastWhisperPercentRef.current;

  return (
    <div
      className="reviewer-progress-track"
      data-compact={compact ? 'true' : 'false'}
      data-milestones={showActiveMilestones && milestones.length > 0 ? 'true' : 'false'}
      style={{ ['--reviewer-progress-color' as string]: color }}
    >
      <progress
        className="reviewer-progress"
        value={safeValue}
        max={safeMax}
        aria-label={t('todayProgressTitle')}
        aria-valuetext={`${safeValue} / ${safeMax} (${progressPct}%)`}
        style={{ ['--reviewer-progress-color' as string]: color }}
      />

      {showActiveMilestones && milestones.length > 0 && (
        <div className="reviewer-milestone-layer">
          {milestones.map((node) => {
            const label = t(getMilestoneLabelKey(node.percent));
            const tooltipContent = node.reached
              ? t('reviewMilestoneTooltipReached', {
                  pct: node.percent,
                  label,
                  done: Math.min(totalSessionCards, Math.max(completedCount, node.targetCards)),
                  total: totalSessionCards,
                })
              : t('reviewMilestoneTooltipRemaining', {
                  pct: node.percent,
                  label,
                  remaining: node.remainingCards,
                });
            const isJustReached = justReachedPercent === node.percent;
            const isHalfway = node.percent === 50;

            return (
              <div
                key={node.percent}
                className="reviewer-milestone-slot"
                style={{ insetInlineStart: `calc(${node.percent}% - 9px)` }}
              >
                <Tooltip
                  variant="compact"
                  content={tooltipContent}
                  side="bottom"
                  offset={8}
                  triggerClassName="inline-flex items-center justify-center w-full h-full"
                >
                  <span
                    tabIndex={-1}
                    data-no-drag="true"
                    data-milestone-percent={node.percent}
                    data-reached={node.reached ? 'true' : 'false'}
                    data-halfway={isHalfway ? 'true' : 'false'}
                    data-just-reached={isJustReached ? 'true' : 'false'}
                    onMouseDown={preventFocusAndDrag}
                    className={`reviewer-milestone-hit ${
                      compact ? 'reviewer-milestone-hit--compact' : ''
                    }`}
                  >
                    <span
                      className="reviewer-milestone-badge"
                      data-reached={node.reached ? 'true' : 'false'}
                      data-halfway={isHalfway ? 'true' : 'false'}
                      data-compact={compact ? 'true' : 'false'}
                      data-just-reached={isJustReached ? 'true' : 'false'}
                      aria-hidden="true"
                    />
                  </span>
                </Tooltip>
              </div>
            );
          })}
        </div>
      )}

      {showAnimatedCoco && (
        <div
          className="reviewer-coco-runner"
          data-coco-runner="true"
          data-coco-stage={cocoStage}
          data-coco-mode={walkerMode}
          data-stride-parity={strideSeq % 2}
          data-celebrating={justReachedPercent !== null ? 'true' : 'false'}
          style={{
            insetInlineStart: `clamp(2px, calc(${fillPct}% - 19px), calc(100% - 40px))`,
          }}
          aria-hidden="true"
        >
          {(['idle', 'walk', 'sprint'] as const).map((mode) => (
            <span
              key={mode}
              className="reviewer-coco-runner-sprite"
              data-mode={mode}
              data-active={walkerMode === mode ? 'true' : 'false'}
            />
          ))}
        </div>
      )}

      {showActiveMilestones && whisperPresence.mounted && activeWhisperPercent !== null && (
        <div
          className={`reviewer-milestone-whisper-anchor ${
            compact ? 'reviewer-milestone-whisper-anchor--compact' : ''
          }`}
          style={compact ? undefined : { insetInlineStart: `${activeWhisperPercent}%` }}
          aria-hidden="true"
        >
          <div
            className="reviewer-milestone-whisper"
            data-state={whisperPresence.state}
            data-milestone-whisper={activeWhisperPercent}
          >
            <span className="reviewer-milestone-whisper-dot" />
            <span className="tabular-nums">
              {activeWhisperPercent}% · {t(getMilestoneLabelKey(activeWhisperPercent))}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
