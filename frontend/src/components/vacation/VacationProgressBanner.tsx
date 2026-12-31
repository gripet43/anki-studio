import React from 'react';
import { SpinnerIcon } from '../common/Icons';

export interface VacationProgressSnapshot {
  action: string;
  stage: string;
  processed: number;
  total: number;
}

const STAGE_KEY_MAP: Record<string, string> = {
  preparing: 'vacationStagePreparing',
  backup: 'vacationStageBackup',
  freeze_limits: 'vacationStageFreezeLimits',
  shift_cards: 'vacationStageShiftCards',
  rollback: 'vacationStageRollback',
  load_snapshot: 'vacationStageLoadSnapshot',
  restore_cards: 'vacationStageRestoreCards',
  restore_limits: 'vacationStageRestoreLimits',
  scan_cards: 'vacationStageScanCards',
  reschedule_cards: 'vacationStageRescheduleCards',
  build_receipt: 'vacationStageBuildReceipt',
  check_conflicts: 'vacationStageCheckConflicts',
  verify: 'vacationStageVerify',
  save_config: 'vacationStageSaveConfig',
  refreshing: 'vacationStageRefreshing',
};

const CARD_LOOP_STAGES = new Set([
  'shift_cards',
  'restore_cards',
  'reschedule_cards',
  'rollback',
]);

function computeStagePercent(progress: VacationProgressSnapshot | null): number {
  const stage = progress?.stage || 'preparing';
  const total = progress?.total ?? 0;
  const processed = Math.min(total, progress?.processed ?? 0);

  switch (stage) {
    case 'preparing':
      return 8;
    case 'backup':
    case 'scan_cards':
    case 'load_snapshot':
    case 'check_conflicts':
      return 18;
    case 'freeze_limits':
      return 28;
    case 'shift_cards':
    case 'restore_cards':
    case 'reschedule_cards':
    case 'rollback':
      if (total > 0) {
        return Math.min(92, 30 + Math.round((processed / total) * 62));
      }
      return 58;
    case 'restore_limits':
    case 'build_receipt':
    case 'verify':
      return 92;
    case 'save_config':
      return 96;
    case 'refreshing':
      return 98;
    default:
      return 20;
  }
}

export interface VacationProgressBannerProps {
  progress: VacationProgressSnapshot | null;
  brandHex: string;
  t: (key: any, params?: any) => string;
}

export const VacationProgressBanner: React.FC<VacationProgressBannerProps> = ({
  progress,
  brandHex,
  t,
}) => {
  const stage = progress?.stage || 'preparing';
  const stageKey = STAGE_KEY_MAP[stage];
  const stageText = stageKey ? t(stageKey) : t('processingText');
  const total = progress?.total ?? 0;
  const processed = Math.min(total, progress?.processed ?? 0);
  const showCardCount = total > 0 && CARD_LOOP_STAGES.has(stage);
  const pct = computeStagePercent(progress);

  return (
    <div
      role="status"
      aria-live="polite"
      className="p-3.5 rounded-xl border border-[var(--brand-border)] bg-[var(--brand-soft)] space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SpinnerIcon className="w-4 h-4 text-[var(--brand-text)] motion-safe:animate-spin shrink-0" />
          <span className="text-[12.5px] font-semibold text-[var(--brand-text)] truncate">
            {stageText}
          </span>
        </div>
        <span className="text-[11px] font-mono tabular-nums font-semibold text-[var(--brand-text)] shrink-0">
          {showCardCount
            ? `${t('vacationProgressCardsCount', {
                processed: processed.toLocaleString(),
                total: total.toLocaleString(),
              })} · ${pct}%`
            : `${pct}%`}
        </span>
      </div>

      <div
        className="w-full h-1.5 rounded-full bg-black/[0.08] dark:bg-white/12 overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div
          className="h-full rounded-full transition-[width] duration-200 ease-out"
          style={{
            width: `${pct}%`,
            backgroundColor: brandHex,
          }}
        />
      </div>

      <p className="text-[11px] text-[var(--text-secondary)] leading-snug m-0">
        {t('vacationProgressHint')}
      </p>
    </div>
  );
};
