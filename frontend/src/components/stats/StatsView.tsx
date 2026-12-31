import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { isAnkiNativeEnv, type DeckHealthRow, type StatsPeriod } from '../../bridge/pycmd';
import { translate, type TranslationKey } from '../../i18n/translations';
import { appActions, showToast, useAppStore } from '../../stores/useAppStore';
import { getAccentScale, resolveThemeMode } from '../../utils/themeTokens';
import { handleWindowDoubleClick, startWindowDrag } from '../../utils/windowDrag';
import {
  buildPrimaryStatsInsight,
  computeWeeklyDeltaPct,
  detectUpcomingForecastPeak,
  snapAheadPresetDays,
} from '../../utils/statsInsights';
import { useChartRovingFocus } from '../../hooks/useChartRovingFocus';
import { HoverCard } from '../common/HoverCard';
import { StudioSelect, type StudioSelectOption } from '../common/StudioSelect';
import {
  ChartTooltipContent,
  ChartTooltipPortal,
  Tooltip,
  type ChartTooltipRow,
} from '../common/Tooltip';
import { CheckIcon, CloseIcon } from '../common/Icons';
import {
  hasIllustrationPack,
  StatsEmptyIllustration,
} from '../common/ThemeIllustrations';
import { StatsShareCardModal } from './StatsShareCardModal';

const RETENTION_SVG_W = 420;
const RETENTION_SVG_H = 140;
const RETENTION_PAD_X = 12;
const RETENTION_PAD_TOP = 14;
const RETENTION_PAD_BOTTOM = 10;

interface PlottedPoint {
  idx: number;
  x: number;
  y: number;
  xPct: number;
  yPct: number;
  period: string;
  bucketDate?: string;
  reviews: number;
  retentionRate: number;
}

type RetentionTone = 'neutral' | 'success' | 'warning' | 'danger';

export function getRetentionTone(rate: number | null, target: number): RetentionTone {
  if (rate === null || !Number.isFinite(rate)) return 'neutral';
  if (rate >= target) return 'success';
  if (rate >= target - 10) return 'warning';
  return 'danger';
}

function getRetentionToneStyles(tone: RetentionTone): {
  textClass: string;
  barColor: string;
  pillClass: string;
} {
  if (tone === 'success') {
    return {
      textClass: 'text-[var(--status-success-text)]',
      barColor: 'var(--status-success)',
      pillClass: 'stats-kpi-pill--success',
    };
  }
  if (tone === 'warning') {
    return {
      textClass: 'text-[var(--status-warning-text)]',
      barColor: 'var(--status-warning)',
      pillClass: 'stats-kpi-pill--warning',
    };
  }
  if (tone === 'danger') {
    return {
      textClass: 'text-[var(--status-danger-text)]',
      barColor: 'var(--status-danger)',
      pillClass: 'stats-kpi-pill--danger',
    };
  }
  return {
    textClass: 'text-[var(--text-muted)]',
    barColor: 'var(--dashboard-track)',
    pillClass: 'stats-kpi-pill--neutral',
  };
}

function getDismissedInsightStorageKey(profileName: string): string {
  return `anki_studio_dismissed_stats_insight:${profileName || 'default'}`;
}

function readDismissedInsightKey(profileName: string): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    return window.localStorage.getItem(getDismissedInsightStorageKey(profileName));
  } catch {
    return null;
  }
}

function writeDismissedInsightKey(profileName: string, value: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(getDismissedInsightStorageKey(profileName), value);
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

function stripParenthetical(label: string): string {
  return label.replace(/\s*[（(][^）)]*[）)]\s*$/, '').trim() || label;
}

function normalizeHourLabel(rawHour: string): string {
  const trimmed = rawHour.trim();
  if (!trimmed) return '--:--';
  return trimmed.includes(':') ? trimmed : `${trimmed.padStart(2, '0')}:00`;
}

function extractHourNumber(rawHour: string): string {
  return normalizeHourLabel(rawHour).replace(/:00$/, '');
}

/**
 * Builds Fritsch-Carlson monotone cubic spline SVG paths (stroke + closed area fill)
 * across contiguous non-empty weeks so the curve stays smooth and never overshoots bounds.
 */
function buildMonotoneSplinePaths(
  segments: PlottedPoint[][],
  bottomY: number,
): Array<{ linePath: string; areaPath: string }> {
  const result: Array<{ linePath: string; areaPath: string }> = [];

  for (const pts of segments) {
    if (pts.length < 2) continue;

    const n = pts.length;
    const slopes: number[] = new Array(n - 1);
    for (let i = 0; i < n - 1; i += 1) {
      const dx = pts[i + 1].x - pts[i].x;
      slopes[i] = dx !== 0 ? (pts[i + 1].y - pts[i].y) / dx : 0;
    }

    const tangents: number[] = new Array(n);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];
    for (let i = 1; i < n - 1; i += 1) {
      if (slopes[i - 1] * slopes[i] <= 0) {
        tangents[i] = 0;
      } else {
        tangents[i] = (slopes[i - 1] + slopes[i]) / 2;
      }
    }

    let linePath = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i += 1) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const dx = p1.x - p0.x;
      const cp1x = p0.x + dx / 3;
      const cp1y = Math.max(
        RETENTION_PAD_TOP,
        Math.min(bottomY, p0.y + (tangents[i] * dx) / 3),
      );
      const cp2x = p1.x - dx / 3;
      const cp2y = Math.max(
        RETENTION_PAD_TOP,
        Math.min(bottomY, p1.y - (tangents[i + 1] * dx) / 3),
      );
      linePath += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }

    const first = pts[0];
    const last = pts[n - 1];
    const areaPath = `${linePath} L ${last.x.toFixed(1)} ${bottomY.toFixed(1)} L ${first.x.toFixed(1)} ${bottomY.toFixed(1)} Z`;
    result.push({ linePath, areaPath });
  }

  return result;
}

interface CardInfoHintProps {
  heading: string;
  body: React.ReactNode;
}

const CardInfoHint: React.FC<CardInfoHintProps> = ({ heading, body }) => (
  <HoverCard
    size="sm"
    side="bottom"
    align="start"
    offset={6}
    ariaLabel={heading}
    content={
      <div className="space-y-1 text-[11px] leading-[1.55]">
        <div className="font-semibold text-[var(--text-primary)]">{heading}</div>
        <div className="text-[var(--text-secondary)]">{body}</div>
      </div>
    }
  >
    <button
      type="button"
      aria-label={heading}
      className="w-6 h-6 -my-0.5 rounded-full inline-flex items-center justify-center text-[var(--text-muted)]/75 hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1"
    >
      <svg
        className="w-3.5 h-3.5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 16v-4" />
        <path d="M12 8h.01" />
      </svg>
    </button>
  </HoverCard>
);

export type DeckSortKey = 'deckName' | 'maturePct' | 'periodReviews' | 'trueRetention' | 'againRate' | 'dueNext7d';

export function compareDeckHealthRows(
  a: DeckHealthRow,
  b: DeckHealthRow,
  sort: { key: DeckSortKey; dir: 'asc' | 'desc' },
): number {
  const dir = sort.dir === 'asc' ? 1 : -1;
  if (sort.key === 'deckName') {
    return a.deckName.localeCompare(b.deckName) * dir;
  }
  if (sort.key === 'trueRetention') {
    const aHas = a.trueRetention.total >= 10;
    const bHas = b.trueRetention.total >= 10;
    if (!aHas && !bHas) return 0;
    if (!aHas) return 1;
    if (!bHas) return -1;
    return (a.trueRetention.rate - b.trueRetention.rate) * dir;
  }
  return (a[sort.key] - b[sort.key]) * dir;
}

const PERIOD_OPTIONS: Array<{ value: StatsPeriod; key: 'statsPeriod7d' | 'statsPeriod30d' | 'statsPeriod90d' | 'statsPeriodAll' }> = [
  { value: '7d', key: 'statsPeriod7d' },
  { value: '30d', key: 'statsPeriod30d' },
  { value: '90d', key: 'statsPeriod90d' },
  { value: 'all', key: 'statsPeriodAll' },
];

const HOURLY_AXIS_TICKS: Array<{ idx: number; label: string; secondary?: boolean }> = [
  { idx: 0, label: '00:00' },
  { idx: 6, label: '06:00', secondary: true },
  { idx: 12, label: '12:00' },
  { idx: 18, label: '18:00', secondary: true },
  { idx: 23, label: '23:00' },
];

export const StatsView: React.FC = () => {
  const {
    advancedStats,
    dashboard,
    dayBoundary,
    decks,
    statsDeckId,
    statsPeriod,
    statsFocusSection,
    statsLoading,
    theme,
    systemDark,
    accentColor,
    customAvatar,
    showIllustrations,
    resolvedLang,
    isInitialSyncing,
    syncing,
    syncJustFinished,
    syncRevealCards,
  } = useAppStore();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const forecastCardRef = useRef<HTMLDivElement>(null);
  const t = (key: TranslationKey, params?: Record<string, string | number>) =>
    translate(resolvedLang, key, params);
  const isSyncPending = isInitialSyncing || syncing;

  const resolvedTheme = resolveThemeMode(theme, systemDark);
  const accentScale = getAccentScale(accentColor, resolvedTheme);
  const brandHex = accentScale.brand;
  const uid = useId().replace(/:/g, '');
  const retentionGradId = `stats-retention-grad-${uid}`;
  const periodRadioName = `stats-period-${uid}`;

  // 面板入场错峰：与卡片库 Gallery（LibraryView）共用同一套节奏 ——
  // 每档 28ms、最多 12 档。上限既是防止大屏上一屏几十块面板排队到失去耐心，
  // 也因为视觉上超过 ~330ms 的延迟就不像"一起进来"而像"一个个蹦出来"了。
  // 实际动效定义在 index.css 的 `.stats-panel-enter`（与 `.library-card-enter` 同源）。
  const ENTER_STAGGER_MS = 28;
  const ENTER_STAGGER_MAX = 12;
  const enterDelay = (index: number): React.CSSProperties => ({
    animationDelay: `${Math.min(index, ENTER_STAGGER_MAX) * ENTER_STAGGER_MS}ms`,
  });

  // Interactive hover state unified with ChartTooltipPortal / ChartTooltipContent
  const [hoveredForecastIdx, setHoveredForecastIdx] = useState<number | null>(null);
  const [forecastAnchorEl, setForecastAnchorEl] = useState<HTMLElement | null>(null);
  const [activeMaturityKey, setActiveMaturityKey] = useState<string | null>(null);
  const [hoveredMaturitySeg, setHoveredMaturitySeg] = useState<{
    label: string;
    count: number;
    pctLabel: string;
    tone: ChartTooltipRow['tone'];
  } | null>(null);
  const [maturityAnchorEl, setMaturityAnchorEl] = useState<HTMLElement | null>(null);
  const [hoveredRetentionIdx, setHoveredRetentionIdx] = useState<number | null>(null);
  const [retentionAnchorEl, setRetentionAnchorEl] = useState<HTMLElement | null>(null);
  const [hoveredHourlyIdx, setHoveredHourlyIdx] = useState<number | null>(null);
  const [hourlyAnchorEl, setHourlyAnchorEl] = useState<HTMLElement | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const profileKey = dashboard.profileName || dashboard.userName || 'default';
  const [dismissedInsightKey, setDismissedInsightKey] = useState<string | null>(() =>
    readDismissedInsightKey(profileKey),
  );
  useEffect(() => {
    setDismissedInsightKey(readDismissedInsightKey(profileKey));
  }, [profileKey]);
  const [deckSort, setDeckSort] = useState<{ key: DeckSortKey; dir: 'asc' | 'desc' }>({
    key: 'periodReviews',
    dir: 'desc',
  });
  const [showAllDecksTable, setShowAllDecksTable] = useState(false);

  const {
    maturityBreakdown,
    forecast30d,
    retentionCurve,
    retentionGranularity,
    hourlyDistribution,
    answerButtons,
    trueRetention,
    dailyLoad,
    summary,
    deckComparison = [],
  } = advancedStats;

  const forecastRoving = useChartRovingFocus<HTMLDivElement>({
    count: forecast30d.length,
    onFocusMove: (idx, el) => {
      setHoveredForecastIdx(idx);
      setForecastAnchorEl(el as HTMLElement | null);
    },
  });
  const retentionRoving = useChartRovingFocus<HTMLButtonElement>({
    count: retentionCurve.length,
    initialIndex: Math.max(0, retentionCurve.length - 1),
    onFocusMove: (idx, el) => {
      setHoveredRetentionIdx(idx);
      setRetentionAnchorEl(el as HTMLElement | null);
    },
  });
  const hourlyRoving = useChartRovingFocus<HTMLDivElement>({
    count: hourlyDistribution.length,
    onFocusMove: (idx, el) => {
      setHoveredHourlyIdx(idx);
      setHourlyAnchorEl(el as HTMLElement | null);
    },
  });

  const hasSingleDeck = statsDeckId !== 'all' && /^\d+$/.test(statsDeckId);
  const deckFilterOptions = useMemo<StudioSelectOption[]>(() => {
    const opts: StudioSelectOption[] = [
      { value: 'all', label: t('statsScopeAllDecks') },
    ];
    for (const d of decks) {
      opts.push({
        value: d.id,
        label: d.fullName || d.name,
      });
    }
    return opts;
  }, [decks, resolvedLang]);

  const upcomingPeak = useMemo(
    () => detectUpcomingForecastPeak(advancedStats),
    [advancedStats]
  );
  const primaryInsight = useMemo(
    () => buildPrimaryStatsInsight(advancedStats, { selectedDeckId: statsDeckId }),
    [advancedStats, statsDeckId]
  );
  const reviewsInPeriod = summary?.reviewsInPeriod ?? summary?.reviewsThisWeek ?? 0;
  const reviewsPrevPeriod =
    summary?.reviewsPrevPeriod !== undefined
      ? summary.reviewsPrevPeriod
      : summary?.reviewsLastWeek ?? null;
  const periodDeltaPct = useMemo(() => {
    if (statsPeriod === 'all' || reviewsPrevPeriod === null) return null;
    return computeWeeklyDeltaPct(reviewsInPeriod, reviewsPrevPeriod);
  }, [statsPeriod, reviewsInPeriod, reviewsPrevPeriod]);
  const matureSharePct = useMemo(() => {
    if (maturityBreakdown.total <= 0) return 0;
    return Math.round((maturityBreakdown.mature / maturityBreakdown.total) * 100);
  }, [maturityBreakdown.mature, maturityBreakdown.total]);

  const formatFocusDuration = useCallback(
    (mins: number): string => {
      if (mins <= 0) return '0m';
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      if (h > 0 && m > 0) return `${h}h ${m}m`;
      if (h > 0) return `${h}h`;
      return `${m}m`;
    },
    []
  );

  const openLibraryWithMaturityKey = useCallback(
    (segKey: string) => {
      type LibStatus = 'all' | 'due' | 'review' | 'new' | 'completed' | 'suspended' | 'buried';
      const statusMap: Record<string, LibStatus> = {
        mature: 'review',
        young: 'review',
        learning: 'due',
        new: 'new',
        suspended: 'suspended',
        buried: 'buried',
      };
      const mappedStatus: LibStatus = statusMap[segKey] || 'all';
      appActions.setActiveTab('library');
      appActions.searchLibraryDebounced({
        deckId: statsDeckId,
        status: mappedStatus,
        query: '',
      });
    },
    [statsDeckId]
  );

  const handleInsightAction = useCallback(() => {
    if (!primaryInsight?.actionKind) return;
    if (primaryInsight.actionKind === 'custom_study_ahead') {
      appActions.openCustomStudyModal(
        'ahead',
        hasSingleDeck ? statsDeckId : undefined,
        undefined,
        upcomingPeak ? snapAheadPresetDays(upcomingPeak.dayOffset) : undefined
      );
    } else if (primaryInsight.actionKind === 'deck_options' && hasSingleDeck) {
      appActions.openDeckOptionsFromGoals(statsDeckId);
    } else if (primaryInsight.actionKind === 'library_suspended') {
      openLibraryWithMaturityKey('suspended');
    }
  }, [primaryInsight, hasSingleDeck, statsDeckId, upcomingPeak, openLibraryWithMaturityKey]);

  const showSkeleton =
    (isSyncPending || statsLoading) &&
    maturityBreakdown.total === 0 &&
    answerButtons.total === 0;

  useEffect(() => {
    if (statsFocusSection !== 'forecast' || showSkeleton) return;
    const node = forecastCardRef.current;
    if (node && typeof node.scrollIntoView === 'function') {
      const prefersReduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      node.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'center',
      });
    }
    appActions.clearStatsFocusSection();
  }, [statsFocusSection, showSkeleton]);
  const isPeriodRefreshing = statsLoading && !showSkeleton;
  const periodTransitionClass = isPeriodRefreshing
    ? 'opacity-70 transition-opacity duration-150'
    : 'transition-opacity duration-150';

  const roundedDailyLoad = Math.round(dailyLoad);
  const maxForecast = Math.max(1, dailyLoad, ...forecast30d.map((d) => d.total));
  const dailyLoadLinePct =
    dailyLoad > 0 ? Math.min(92, Math.max(8, (dailyLoad / maxForecast) * 100)) : 0;
  const maxHourly = Math.max(1, ...hourlyDistribution.map((h) => h.count));

  const buttonRows = [
    {
      key: 'again',
      value: answerButtons.again,
      label: t('rateAgain'),
      color: 'var(--status-danger)',
    },
    {
      key: 'hard',
      value: answerButtons.hard,
      label: t('rateHard'),
      color: 'var(--status-warning)',
    },
    {
      key: 'good',
      value: answerButtons.good,
      label: t('rateGood'),
      color: brandHex,
    },
    {
      key: 'easy',
      value: answerButtons.easy,
      label: t('rateEasy'),
      color: 'var(--status-success)',
    },
  ];
  const answerTotal = Math.max(1, answerButtons.total);
  const againPct =
    answerButtons.total > 0
      ? Math.round((answerButtons.again / answerButtons.total) * 100)
      : 0;

  const formatRateFixed = (rate: number, total: number) =>
    total > 0 ? `${Number(rate).toFixed(1)}%` : '--';

  const totalCards = Math.max(1, maturityBreakdown.total);
  const maturePct = (maturityBreakdown.mature / totalCards) * 100;
  const youngPct = (maturityBreakdown.young / totalCards) * 100;
  const learnPct = (maturityBreakdown.learning / totalCards) * 100;
  const newPct = (maturityBreakdown.newCards / totalCards) * 100;
  const suspPct = (maturityBreakdown.suspended / totalCards) * 100;
  const buriedPct = ((maturityBreakdown.buried || 0) / totalCards) * 100;

  const formatPctLabel = (count: number, rawPct: number) => {
    if (count === 0) return '0%';
    const rounded = Math.round(rawPct);
    if (rounded === 0) return '<1%';
    return `${rounded}%`;
  };

  // Unified 6-stage lifecycle palette (consistent with Forecast card: Mature=brand, Young=brand-tint;
  // Unseen uses subtle diagonal stripe pattern so it clearly separates from empty track and Buried).
  const maturitySegments: Array<{
    key: string;
    widthPct: number;
    count: number;
    pctLabel: string;
    label: string;
    shortLabel: string;
    swatchStyle: React.CSSProperties;
    swatchClass?: string;
    textToneClass: string;
    tone: ChartTooltipRow['tone'];
  }> = [
    {
      key: 'mature',
      widthPct: maturePct,
      count: maturityBreakdown.mature,
      pctLabel: formatPctLabel(maturityBreakdown.mature, maturePct),
      label: t('statsMatureCardsLegend'),
      shortLabel: stripParenthetical(t('statsMatureCardsLegend')),
      swatchStyle: { backgroundColor: brandHex },
      textToneClass: 'text-[var(--text-primary)]',
      tone: 'brand',
    },
    {
      key: 'young',
      widthPct: youngPct,
      count: maturityBreakdown.young,
      pctLabel: formatPctLabel(maturityBreakdown.young, youngPct),
      label: t('statsYoungCardsLegend'),
      shortLabel: stripParenthetical(t('statsYoungCardsLegend')),
      swatchStyle: { backgroundColor: accentScale.heatmap[2] },
      textToneClass: 'text-[var(--text-primary)]',
      tone: 'info',
    },
    {
      key: 'learning',
      widthPct: learnPct,
      count: maturityBreakdown.learning,
      pctLabel: formatPctLabel(maturityBreakdown.learning, learnPct),
      label: t('statsLearningCardsLegend'),
      shortLabel: stripParenthetical(t('statsLearningCardsLegend')),
      swatchStyle: { backgroundColor: 'var(--status-warning)' },
      textToneClass: 'text-[var(--text-primary)]',
      tone: 'warning',
    },
    {
      key: 'new',
      widthPct: newPct,
      count: maturityBreakdown.newCards,
      pctLabel: formatPctLabel(maturityBreakdown.newCards, newPct),
      label: t('statsUnseenCardsLegend'),
      shortLabel: t('statsUnseenCardsLegend'),
      swatchStyle: {},
      swatchClass: 'stats-maturity-unseen',
      textToneClass: 'text-[var(--text-secondary)]',
      tone: 'muted',
    },
    {
      key: 'suspended',
      widthPct: suspPct,
      count: maturityBreakdown.suspended,
      pctLabel: formatPctLabel(maturityBreakdown.suspended, suspPct),
      label: t('statusSuspended'),
      shortLabel: t('statusSuspended'),
      swatchStyle: { backgroundColor: 'var(--status-danger)' },
      textToneClass:
        maturityBreakdown.suspended > 0
          ? 'text-[var(--status-danger-text)]'
          : 'text-[var(--text-muted)]',
      tone: 'danger',
    },
    {
      key: 'buried',
      widthPct: buriedPct,
      count: maturityBreakdown.buried || 0,
      pctLabel: formatPctLabel(maturityBreakdown.buried || 0, buriedPct),
      label: t('statusBuried'),
      shortLabel: t('statusBuried'),
      swatchStyle: { backgroundColor: 'var(--text-muted)', opacity: 0.6 },
      textToneClass: 'text-[var(--text-muted)]',
      tone: 'muted',
    },
  ];

  const retentionTarget = summary?.desiredRetention ?? 90;

  // Dynamic retention baseline + smooth area-line SVG geometry (bucketDate proportional X when available)
  const {
    retentionBaseline,
    latestRetention,
    latestRetentionNum,
    minRetentionNum,
    maxRetentionNum,
    plottedPoints,
    splineSegments,
    targetYPct,
    hasRetentionData,
  } = useMemo(() => {
    const valid = retentionCurve.filter((p) => p.reviews > 0);
    const minRate =
      valid.length > 0 ? Math.min(...valid.map((p) => p.retentionRate)) : 75;
    const maxRate =
      valid.length > 0 ? Math.max(...valid.map((p) => p.retentionRate)) : 90;
    const baseline = Math.max(0, Math.min(75, Math.floor((minRate - 6) / 10) * 10));

    const lastValidPoint = valid.length > 0 ? valid[valid.length - 1] : null;
    const lastPoint = retentionCurve[retentionCurve.length - 1];
    const resolvedLatestNum =
      lastPoint && lastPoint.reviews > 0
        ? Number(lastPoint.retentionRate)
        : lastValidPoint
        ? Number(lastValidPoint.retentionRate)
        : !hasSingleDeck && dashboard.heatmap.retentionRate > 0
        ? Number(dashboard.heatmap.retentionRate)
        : null;
    const latest =
      resolvedLatestNum !== null ? `${resolvedLatestNum.toFixed(1)}%` : '--';

    const usableW = RETENTION_SVG_W - RETENTION_PAD_X * 2;
    const usableH = RETENTION_SVG_H - RETENTION_PAD_TOP - RETENTION_PAD_BOTTOM;
    const denom = Math.max(1, 100 - baseline);
    const totalPts = Math.max(1, retentionCurve.length);

    // Check if all points carry valid monotonically increasing bucketDate timestamps
    const parsedTimes = retentionCurve.map((pt) =>
      pt.bucketDate ? Date.parse(pt.bucketDate) : Number.NaN,
    );
    const hasValidDates =
      totalPts > 1 &&
      parsedTimes.every((ts) => Number.isFinite(ts)) &&
      parsedTimes[totalPts - 1] > parsedTimes[0];
    const minTs = hasValidDates ? parsedTimes[0] : 0;
    const spanTs = hasValidDates ? parsedTimes[totalPts - 1] - minTs : 1;

    const pts: PlottedPoint[] = retentionCurve.map((pt, idx) => {
      const clamped = Math.max(baseline, Math.min(100, pt.retentionRate));
      const ratio =
        totalPts === 1
          ? 0.5
          : hasValidDates
          ? (parsedTimes[idx] - minTs) / spanTs
          : idx / (totalPts - 1);
      const x = RETENTION_PAD_X + ratio * usableW;
      const y = RETENTION_PAD_TOP + ((100 - clamped) / denom) * usableH;
      return {
        idx,
        x,
        y,
        xPct: (x / RETENTION_SVG_W) * 100,
        yPct: (y / RETENTION_SVG_H) * 100,
        period: pt.period,
        bucketDate: pt.bucketDate,
        reviews: pt.reviews,
        retentionRate: pt.retentionRate,
      };
    });

    const contiguous: PlottedPoint[][] = [];
    let currentRun: PlottedPoint[] = [];
    for (const p of pts) {
      if (p.reviews > 0) {
        currentRun.push(p);
      } else if (currentRun.length > 0) {
        contiguous.push(currentRun);
        currentRun = [];
      }
    }
    if (currentRun.length > 0) contiguous.push(currentRun);

    const splines = buildMonotoneSplinePaths(
      contiguous,
      RETENTION_SVG_H - RETENTION_PAD_BOTTOM,
    );

    const clampedTarget = Math.max(0, Math.min(100, retentionTarget));
    const yTarget =
      baseline < clampedTarget
        ? ((RETENTION_PAD_TOP + ((100 - clampedTarget) / denom) * usableH) / RETENTION_SVG_H) * 100
        : null;

    return {
      retentionBaseline: baseline,
      latestRetention: latest,
      latestRetentionNum: resolvedLatestNum,
      minRetentionNum: Math.round(minRate),
      maxRetentionNum: Math.round(maxRate),
      plottedPoints: pts,
      splineSegments: splines,
      targetYPct: yTarget,
      hasRetentionData: valid.length > 0,
    };
  }, [retentionCurve, dashboard.heatmap.retentionRate, hasSingleDeck, retentionTarget]);

  // Peak hour summary & Golden Hour normalization
  const { peakHourTop, peakHourSummary, goldenHourNorm } = useMemo(() => {
    const activeHours = hourlyDistribution.filter((h) => h.count > 0);
    if (activeHours.length === 0) {
      return {
        peakHourTop: null as { hour: string; count: number; accuracy: number } | null,
        peakHourSummary: t('statsNoHourlyData'),
        goldenHourNorm: null as string | null,
      };
    }
    const sorted = [...activeHours].sort((a, b) => b.count - a.count);
    const top = sorted[0];
    const resolvedBest = summary?.bestHour
      ? normalizeHourLabel(summary.bestHour.hour)
      : normalizeHourLabel(top.hour);
    return {
      peakHourTop: {
        hour: normalizeHourLabel(top.hour),
        count: top.count,
        accuracy: top.accuracy,
      },
      peakHourSummary: t('statsPeakHourSummary', {
        hour: extractHourNumber(top.hour),
        count: top.count.toLocaleString(),
        acc: top.accuracy,
      }),
      goldenHourNorm: resolvedBest,
    };
  }, [hourlyDistribution, summary?.bestHour, resolvedLang]);

  const formatForecastLabel = (day: { dayOffset: number; label: string }) => {
    if (day.dayOffset === 0) return t('todayLabel');
    if (/^\+\d+d$/i.test(day.label.trim())) {
      return t('statsDaysLater', { n: day.dayOffset });
    }
    return day.label;
  };

  const formatRetentionPeriod = (idx: number, total: number, rawLabel?: string) => {
    if (retentionGranularity && retentionGranularity !== 'week' && rawLabel) {
      return rawLabel;
    }
    if (rawLabel && !/^W-?\d+$/i.test(rawLabel) && rawLabel !== 'This wk') {
      return rawLabel;
    }
    const weeksAgo = Math.max(0, total - 1 - idx);
    return weeksAgo === 0 ? t('statsThisWeekLabel') : t('statsWeeksAgo', { n: weeksAgo });
  };

  const retentionAxisTicks = useMemo(() => {
    const total = retentionCurve.length;
    if (total === 0) return [];
    const indices =
      total <= 5
        ? Array.from({ length: total }, (_, i) => i)
        : [
            0,
            Math.round((total - 1) * 0.25),
            Math.round((total - 1) * 0.5),
            Math.round((total - 1) * 0.75),
            total - 1,
          ];
    const unique = Array.from(new Set(indices));
    return unique.map((idx, pos) => ({
      idx,
      label: formatRetentionPeriod(idx, total, retentionCurve[idx]?.period),
      isLast: idx === total - 1,
      secondary: unique.length >= 4 && (pos === 1 || pos === unique.length - 2),
    }));
  }, [retentionCurve, retentionGranularity, resolvedLang]);

  const forecastPeakDay = useMemo(() => {
    if (!forecast30d.length) return null;
    return forecast30d.reduce((best, cur) => (cur.total > best.total ? cur : best), forecast30d[0]);
  }, [forecast30d]);

  const hoveredForecastDay =
    hoveredForecastIdx !== null ? forecast30d[hoveredForecastIdx] ?? null : null;
  const hoveredRetentionPt =
    hoveredRetentionIdx !== null ? retentionCurve[hoveredRetentionIdx] ?? null : null;
  const hoveredHourlyItem =
    hoveredHourlyIdx !== null ? hourlyDistribution[hoveredHourlyIdx] ?? null : null;

  const matureShortLabel = stripParenthetical(t('statsMatureCardsLegend'));
  const youngShortLabel = stripParenthetical(t('statsYoungCardsLegend'));
  const cardBase =
    'dashboard-surface stats-chart-card rounded-2xl border p-5 sm:p-6 flex flex-col justify-between relative';

  const periodPillLabel =
    statsPeriod === '7d'
      ? t('statsPeriod7d')
      : statsPeriod === '30d'
      ? t('statsPeriod30d')
      : statsPeriod === '90d'
      ? t('statsPeriod90d')
      : t('statsPeriodAll');

  const trueRetentionLeftLabel =
    statsPeriod === '7d'
      ? t('statsLast7dLabel')
      : statsPeriod === '90d'
      ? t('statsLast90dLabel')
      : t('statsLast30dLabel');
  const trueRetentionLeftData =
    statsPeriod === 'all'
      ? trueRetention.last30d
      : trueRetention.selectedPeriod ?? trueRetention.last30d;

  const newlyMaturedInPeriod =
    summary?.newlyMaturedInPeriod ?? summary?.newlyMatured7d ?? 0;
  const focusMinutesInPeriod =
    summary?.focusMinutesInPeriod ?? summary?.focusMinutesThisWeek ?? 0;
  const paceBaseline = Math.max(reviewsInPeriod, reviewsPrevPeriod ?? 0, 1);
  const paceFillPct =
    reviewsInPeriod > 0
      ? Math.max(4, Math.min(100, Math.round((reviewsInPeriod / paceBaseline) * 100)))
      : 0;
  const pacePriorTickPct =
    statsPeriod !== 'all' &&
    reviewsPrevPeriod !== null &&
    reviewsPrevPeriod > 0 &&
    reviewsInPeriod > reviewsPrevPeriod
      ? Math.max(4, Math.min(96, Math.round((reviewsPrevPeriod / reviewsInPeriod) * 100)))
      : null;

  const handleDeckSort = useCallback((key: DeckSortKey) => {
    setDeckSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'desc' ? 'asc' : 'desc' }
        : { key, dir: key === 'deckName' ? 'asc' : 'desc' }
    );
  }, []);

  const sortedDeckComparison = useMemo<DeckHealthRow[]>(() => {
    if (!deckComparison.length) return [];
    const list = [...deckComparison];
    list.sort((a, b) => compareDeckHealthRows(a, b, deckSort));
    return list;
  }, [deckComparison, deckSort]);

  const visibleDeckRows = showAllDecksTable
    ? sortedDeckComparison
    : sortedDeckComparison.slice(0, 8);

  const handleSelectComparisonDeck = useCallback((deckId: string) => {
    appActions.setStatsDeckFilter(deckId);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const tr30TargetTickPct = Math.max(5, Math.min(98, retentionTarget));
  const heatmapCells = dashboard.heatmap.cells || [];
  const activeHeatmapDays = heatmapCells.filter((c) => c.count > 0).length;
  const activeHeatmapPct =
    heatmapCells.length > 0
      ? Math.max(activeHeatmapDays > 0 ? 4 : 0, Math.round((activeHeatmapDays / heatmapCells.length) * 100))
      : dashboard.heatmap.totalYearReviews > 0
      ? 100
      : 0;
  const avgRetentionRate = dashboard.heatmap.retentionRate || 0;
  const avgRetentionMeterPct = avgRetentionRate > 0 ? Math.max(2, Math.min(100, avgRetentionRate)) : 0;
  const avgRetentionTone = getRetentionTone(avgRetentionRate > 0 ? avgRetentionRate : null, retentionTarget);
  const avgRetentionStyle = getRetentionToneStyles(avgRetentionTone);

  const trendGapDelta =
    latestRetentionNum !== null ? latestRetentionNum - retentionTarget : null;
  const trendTone = getRetentionTone(latestRetentionNum, retentionTarget);
  const trendStyle = getRetentionToneStyles(trendTone);
  const trendBadgeLabel =
    trendGapDelta !== null
      ? t('statsRetentionGapTarget', {
          delta: `${trendGapDelta >= 0 ? '+' : ''}${trendGapDelta.toFixed(1)}%`,
        })
      : '--';

  const kpiColumnCount = hasSingleDeck ? 2 : 4;
  const activeInsightDismissKey = useMemo(() => {
    if (!primaryInsight) return null;
    if (primaryInsight.kind === 'peak_ahead') {
      const baseIso = dayBoundary?.logicalDate;
      const offsetDays = Number(primaryInsight.params.days || 0);
      const baseDate = baseIso ? new Date(`${baseIso}T12:00:00Z`) : new Date();
      baseDate.setUTCDate(baseDate.getUTCDate() + offsetDays);
      const peakIso = baseDate.toISOString().slice(0, 10);
      return `${statsDeckId}:${statsPeriod}:peak_ahead:${peakIso}`;
    }
    return `${statsDeckId}:${statsPeriod}:${primaryInsight.kind}`;
  }, [primaryInsight, statsDeckId, statsPeriod, dayBoundary?.logicalDate]);

  const showInsightBar = Boolean(
    !showSkeleton &&
      primaryInsight &&
      activeInsightDismissKey !== null &&
      dismissedInsightKey !== activeInsightDismissKey
  );
  const retentionInsightPeriodLabel =
    statsPeriod === 'all' ? t('statsAllTimeLabel') : trueRetentionLeftLabel;
  const insightText = primaryInsight
    ? primaryInsight.kind === 'peak_ahead'
      ? t('statsInsightPeakAhead', primaryInsight.params)
      : primaryInsight.kind === 'retention_low'
      ? t('statsInsightRetentionLow', {
          ...primaryInsight.params,
          period: retentionInsightPeriodLabel,
        })
      : primaryInsight.kind === 'retention_high'
      ? t('statsInsightRetentionHigh', {
          ...primaryInsight.params,
          period: retentionInsightPeriodLabel,
        })
      : primaryInsight.kind === 'suspended_backlog'
      ? t('statsInsightSuspended', primaryInsight.params)
      : t('statsInsightSteadyGolden', {
          ...primaryInsight.params,
          period: periodPillLabel,
        })
    : '';

  const forecastTicks: Array<{ dayOffset: number; label: string; isFirst?: boolean; secondary?: boolean }> = [
    { dayOffset: 0, label: t('todayLabel'), isFirst: true },
    { dayOffset: 5, label: t('statsDaysLater', { n: 5 }), secondary: true },
    { dayOffset: 10, label: t('statsDaysLater', { n: 10 }) },
    { dayOffset: 15, label: t('statsDaysLater', { n: 15 }), secondary: true },
    { dayOffset: 20, label: t('statsDaysLater', { n: 20 }) },
    { dayOffset: 25, label: t('statsDaysLater', { n: 25 }), secondary: true },
    { dayOffset: 29, label: t('statsDaysLater', { n: 29 }) },
  ];

  return (
    <div ref={scrollContainerRef} className="flex-1 h-full overflow-y-auto select-none">
      <div className="max-w-[1440px] mx-auto px-6 sm:px-8 py-6 pb-20 space-y-4">
        {/* Page Header — Title + Subtitle Insight Stack & Relaxed Controls */}
        <header
          onMouseDown={startWindowDrag}
          onDoubleClick={handleWindowDoubleClick}
          className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pb-1 select-none cursor-default"
        >
          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-1 min-w-0">
              <h1 className="text-[22px] font-bold tracking-tight text-[var(--text-primary)] shrink-0">
                {t('statsPageTitle')}
              </h1>
              {isAnkiNativeEnv() && (
                <>
                  <span aria-hidden="true" className="w-px h-3.5 bg-[var(--border-subtle)] shrink-0" />
                  <Tooltip variant="compact" content={t('openNativeStatsTip')} side="bottom">
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={() =>
                        void appActions.openNativeDialog('stats', {
                          deckId: hasSingleDeck ? statsDeckId : undefined,
                        })
                      }
                      aria-label={t('openNativeStatsBtn')}
                      className="group inline-flex items-center gap-1 px-1.5 py-0.5 -mx-1 rounded-md text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--brand-text)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--brand-text)] focus-visible:outline-offset-2"
                    >
                      <span className="whitespace-nowrap">{t('openNativeStatsBtn')}</span>
                      <svg
                        className="w-3 h-3 opacity-60 group-hover:opacity-100 rtl:-scale-x-100 transition-opacity shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M7 17 17 7" />
                        <path d="M7 7h10v10" />
                      </svg>
                    </button>
                  </Tooltip>
                </>
              )}
              {isSyncPending || statsLoading ? (
                <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--status-warning-text)] shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-warning)] motion-safe:animate-ping" />
                  <span>{syncing ? t('statsSyncingCloud') : t('statsCalculatingLocal')}</span>
                </span>
              ) : syncJustFinished ? (
                <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[var(--status-success-text)] animate-sync-reveal shrink-0">
                  <CheckIcon className="w-3.5 h-3.5" strokeWidth={2.6} />
                  <span>{t('syncCompleted')}</span>
                </span>
              ) : null}
            </div>
            {showInsightBar && primaryInsight && !isSyncPending && (
              <div
                onMouseDown={(e) => e.stopPropagation()}
                className="group/tip flex items-center gap-1.5 mt-0.5 min-w-0 max-w-[640px]"
              >
                <span
                  aria-hidden="true"
                  className={`shrink-0 inline-flex items-center ${
                    primaryInsight.tone === 'warning'
                      ? 'text-[var(--status-warning)]'
                      : primaryInsight.tone === 'success'
                      ? 'text-[var(--status-success)]'
                      : 'text-[var(--brand-text)] opacity-70'
                  }`}
                >
                  {primaryInsight.tone === 'warning' ? (
                    <svg
                      className="w-3.5 h-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                      <path d="M12 9v4" />
                      <path d="M12 17h.01" />
                    </svg>
                  ) : primaryInsight.tone === 'success' ? (
                    <svg
                      className="w-3.5 h-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="12" r="9.5" />
                      <path d="m8.5 12.5 2.5 2.5 4.5-5" />
                    </svg>
                  ) : (
                    <svg
                      className="w-3.5 h-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M9 18h6" />
                      <path d="M10 22h4" />
                      <path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V18h6v-1.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2Z" />
                    </svg>
                  )}
                </span>
                <Tooltip variant="compact" content={insightText} onlyWhenTruncated>
                  <span className="min-w-0 line-clamp-2 [text-wrap:pretty] text-[12px] leading-relaxed text-[var(--text-secondary)]">
                    {insightText}
                  </span>
                </Tooltip>
                {primaryInsight.actionKind && (
                  <button
                    type="button"
                    onClick={handleInsightAction}
                    className="inline-flex items-center gap-0.5 shrink-0 text-[12px] font-medium text-[var(--brand-text)] hover:text-[var(--brand)] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1 rounded-sm"
                  >
                    <span>
                      {primaryInsight.actionKind === 'custom_study_ahead'
                        ? t('statsActionSmoothAhead')
                        : primaryInsight.actionKind === 'deck_options'
                        ? t('statsActionDeckOptions')
                        : t('statsActionOpenLibrary')}
                    </span>
                    <svg
                      className="w-3 h-3 rtl:rotate-180"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                )}
                <Tooltip variant="compact" content={t('close')}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      if (activeInsightDismissKey) {
                        setDismissedInsightKey(activeInsightDismissKey);
                        writeDismissedInsightKey(profileKey, activeInsightDismissKey);
                      }
                    }}
                    aria-label={t('close')}
                    className="w-5 h-5 rounded-md flex items-center justify-center shrink-0 cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] opacity-55 hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1"
                  >
                    <CloseIcon className="w-3 h-3" />
                  </button>
                </Tooltip>
              </div>
            )}
          </div>

          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="flex flex-wrap items-center gap-3 shrink-0 ms-auto"
          >
            <fieldset className="stats-period-fieldset shrink-0">
              <legend className="sr-only">{t('statsPeriodAria')}</legend>
              <div className="settings-segmented-bar stats-period-bar">
                {PERIOD_OPTIONS.map((opt) => {
                  const active = statsPeriod === opt.value;
                  return (
                    <label
                      key={opt.value}
                      data-selected={active ? 'true' : undefined}
                      className="settings-segmented-option"
                    >
                      <input
                        type="radio"
                        name={periodRadioName}
                        value={opt.value}
                        checked={active}
                        onChange={() => appActions.setStatsPeriod(opt.value)}
                        className="sr-only"
                      />
                      <span>{t(opt.key)}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {decks.length > 0 && (
              <StudioSelect
                value={statsDeckId}
                options={deckFilterOptions}
                onChange={(val) => appActions.setStatsDeckFilter(val)}
                ariaLabel={t('statsDeckFilterAria')}
                size="md"
                align="end"
                className="max-w-[220px]"
              />
            )}
            <button
              type="button"
              data-guide-anchor="stats.shareBtn"
              onClick={() => {
                appActions.trackFeature('share_card');
                setShareModalOpen(true);
              }}
              className="btn-secondary !h-9 !px-3.5 !rounded-[10px] !text-[12px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <svg
                className="w-3.5 h-3.5 shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                <path d="M4 22h16" />
                <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
              </svg>
              <span>{t('statsShareBtn')}</span>
            </button>
          </div>
        </header>

        {/* Row 0: Container-Queried KPI Bento (4 cards for All Decks, 2 for single deck) */}
        <div className="stats-overview-shell">
          <div className="stats-kpi-grid" data-columns={kpiColumnCount}>
            {showSkeleton ? (
              Array.from({ length: kpiColumnCount }, (_, i) => i).map((i) => (
                <div
                  key={i}
                  className="stats-panel-enter dashboard-surface stats-kpi-card border"
                  style={enterDelay(i)}
                >
                  <div className="stats-kpi-head">
                    <div className="h-3.5 w-24 rounded animate-skeleton-shimmer opacity-55" />
                    <div className="h-5 w-12 rounded-full animate-skeleton-shimmer opacity-45" />
                  </div>
                  <div className="h-8 w-28 rounded animate-skeleton-shimmer opacity-65" />
                  <div className="stats-kpi-foot">
                    <div className="h-3 w-36 rounded animate-skeleton-shimmer opacity-45" />
                    <div className="stats-kpi-meter opacity-45" />
                  </div>
                </div>
              ))
            ) : (
              <>
                {/* 1. Newly Matured Long-Term Memory */}
                <article
                  className={`stats-panel-enter dashboard-surface stats-kpi-card border ${periodTransitionClass}`}
                  style={enterDelay(0)}
                >
                  <header className="stats-kpi-head">
                    <div className="stats-kpi-title-group">
                      <h2 className="stats-kpi-label">{t('statsPulseMaturedTitle')}</h2>
                      <CardInfoHint
                        heading={t('statsPulseMaturedTitle')}
                        body={t('statsPulseMaturedHint')}
                      />
                    </div>
                    <span className="stats-kpi-pill stats-kpi-pill--neutral">
                      {periodPillLabel}
                    </span>
                  </header>
                  <div className="stats-kpi-value-row">
                    <span className="stats-kpi-value selectable-text text-[var(--status-success-text)]">
                      +{newlyMaturedInPeriod.toLocaleString()}
                    </span>
                    <span className="stats-kpi-unit">{t('cardsUnit')}</span>
                  </div>
                  <div className="stats-kpi-foot">
                    <div className="stats-kpi-meter" aria-hidden="true">
                      <span
                        className="stats-kpi-meter-fill"
                        style={{
                          inlineSize: `${matureSharePct > 0 ? Math.max(3, matureSharePct) : 0}%`,
                          backgroundColor: 'var(--status-success)',
                        }}
                      />
                    </div>
                  </div>
                </article>

                {/* 2. Period Learning Pace & Focus Time */}
                <article
                  className={`stats-panel-enter dashboard-surface stats-kpi-card border ${periodTransitionClass}`}
                  style={enterDelay(1)}
                >
                  <header className="stats-kpi-head">
                    <div className="stats-kpi-title-group">
                      <h2 className="stats-kpi-label">{t('statsPulseRhythmPeriodTitle')}</h2>
                      <CardInfoHint
                        heading={t('statsPulseRhythmPeriodTitle')}
                        body={t('statsKpiRhythmHint')}
                      />
                    </div>
                    {periodDeltaPct !== null ? (
                      <span
                        className={`stats-kpi-pill ${
                          periodDeltaPct >= 0
                            ? 'stats-kpi-pill--success'
                            : 'stats-kpi-pill--neutral'
                        }`}
                      >
                        <svg
                          className="w-3 h-3 shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          {periodDeltaPct >= 0 ? (
                            <>
                              <path d="M7 17 17 7" />
                              <path d="M8 7h9v9" />
                            </>
                          ) : (
                            <>
                              <path d="M7 7 17 17" />
                              <path d="M17 8v9H8" />
                            </>
                          )}
                        </svg>
                        <span>
                          {t('statsPulseVsPrevPeriod', {
                            delta: `${periodDeltaPct >= 0 ? '+' : ''}${periodDeltaPct}%`,
                          })}
                        </span>
                      </span>
                    ) : (
                      <span className="stats-kpi-pill stats-kpi-pill--neutral">
                        {periodPillLabel}
                      </span>
                    )}
                  </header>
                  <div className="stats-kpi-value-row">
                    <span className="stats-kpi-value selectable-text text-[var(--text-primary)]">
                      {reviewsInPeriod.toLocaleString()}
                    </span>
                    <span className="stats-kpi-unit">{t('cardsUnit')}</span>
                  </div>
                  <div className="stats-kpi-foot">
                    <div className="stats-kpi-meta">
                      <svg
                        className="w-3.5 h-3.5 shrink-0 opacity-80"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="9.5" />
                        <path d="M12 7v5l3 2" />
                      </svg>
                      <span className="truncate">
                        {t('statsPulseFocusTime', {
                          time: formatFocusDuration(focusMinutesInPeriod),
                        })}
                      </span>
                    </div>
                    <div className="stats-kpi-meter" aria-hidden="true">
                      <span
                        className="stats-kpi-meter-fill"
                        style={{
                          inlineSize: `${paceFillPct}%`,
                          backgroundColor: brandHex,
                        }}
                      />
                      {pacePriorTickPct !== null && (
                        <span
                          className="stats-kpi-meter-target"
                          style={{ insetInlineStart: `${pacePriorTickPct}%` }}
                        />
                      )}
                    </div>
                  </div>
                </article>

                {/* 3 & 4. Half-Year Cumulative Reviews + All-Time Average Retention (All-Decks scope) */}
                {!hasSingleDeck && (
                  <>
                    <article
                      className={`stats-panel-enter dashboard-surface stats-kpi-card border ${
                        syncRevealCards ? 'animate-sync-reveal' : ''
                      }`}
                      style={enterDelay(2)}
                    >
                      <header className="stats-kpi-head">
                        <div className="stats-kpi-title-group">
                          <h2 className="stats-kpi-label">{t('statsTotalReviewsLabel')}</h2>
                          <CardInfoHint
                            heading={t('statsTotalReviewsLabel')}
                            body={t('statsKpiTotalReviewsHint')}
                          />
                        </div>
                        <span className="stats-kpi-pill stats-kpi-pill--neutral">
                          {t('statsScopeFixedHalfYear')}
                        </span>
                      </header>
                      <div className="stats-kpi-value-row">
                        <span className="stats-kpi-value selectable-text text-[var(--text-primary)]">
                          {dashboard.heatmap.totalYearReviews.toLocaleString()}
                        </span>
                        <span className="stats-kpi-unit">{t('cardsUnit')}</span>
                      </div>
                      <div className="stats-kpi-foot">
                        <div className="stats-kpi-meta">
                          <span className="truncate">
                            {t('dailyAvg')} {dashboard.heatmap.dailyAverage.toLocaleString()} ·{' '}
                            {t('weekStudied')}{' '}
                            {dashboard.heatmap.weekTotalCards.toLocaleString()}
                          </span>
                        </div>
                        <div className="stats-kpi-meter" aria-hidden="true">
                          <span
                            className="stats-kpi-meter-fill"
                            style={{
                              inlineSize: `${activeHeatmapPct}%`,
                              backgroundColor: brandHex,
                            }}
                          />
                        </div>
                      </div>
                    </article>

                    <article
                      className={`stats-panel-enter dashboard-surface stats-kpi-card border ${
                        syncRevealCards ? 'animate-sync-reveal' : ''
                      }`}
                      style={enterDelay(4)}
                    >
                      <header className="stats-kpi-head">
                        <div className="stats-kpi-title-group">
                          <h2 className="stats-kpi-label">{t('statsAvgRetentionLabel')}</h2>
                          <CardInfoHint
                            heading={t('statsAvgRetentionLabel')}
                            body={t('statsKpiAvgRetentionHint')}
                          />
                        </div>
                        <span className="stats-kpi-pill stats-kpi-pill--neutral">
                          {t('statsScopeAllHistory')}
                        </span>
                      </header>
                      <div className="stats-kpi-value-row">
                        <span
                          className={`stats-kpi-value selectable-text ${avgRetentionStyle.textClass}`}
                        >
                          {avgRetentionRate > 0 ? `${avgRetentionRate}%` : '--'}
                        </span>
                      </div>
                      <div className="stats-kpi-foot">
                        <div className="stats-kpi-meta">
                          <span className="truncate">
                            {t('statsPeriodLatestLabel')} {latestRetention}
                          </span>
                        </div>
                        <div className="stats-kpi-meter" aria-hidden="true">
                          <span
                            className="stats-kpi-meter-fill"
                            style={{
                              inlineSize: `${avgRetentionMeterPct}%`,
                              backgroundColor: avgRetentionStyle.barColor,
                            }}
                          />
                          {avgRetentionRate > 0 && (
                            <span
                              className="stats-kpi-meter-target"
                              style={{ insetInlineStart: `${tr30TargetTickPct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    </article>
                  </>
                )}
              </>
            )}
          </div>
        </div>

        {/* Row 1: 30-Day Forecast (8) + Card Maturity (4) */}
        <section className="grid grid-cols-12 gap-4">
          {/* 1. 30-Day Review Load Forecast */}
          <div
            ref={forecastCardRef}
            className={`stats-panel-enter col-span-12 xl:col-span-8 ${cardBase}`}
            style={enterDelay(3)}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {t('statsForecast30dTitle')}
                </h2>
                <CardInfoHint
                  heading={t('statsForecast30dTitle')}
                  body={
                    <div className="space-y-1">
                      <p>{t('statsForecast30dSub')}</p>
                      <p className="text-[10.5px] text-[var(--text-muted)]">
                        {t('statsMatureCardsLegend')} · {t('statsYoungCardsLegend')}
                      </p>
                    </div>
                  }
                />
              </div>

              <div className="flex items-center gap-3.5 text-[11.5px] tabular-nums">
                <span className="stats-legend-secondary flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: brandHex }}
                  />
                  <span>{matureShortLabel}</span>
                </span>
                <span className="stats-legend-secondary flex items-center gap-1.5 text-[var(--text-secondary)]">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: accentScale.heatmap[2] }}
                  />
                  <span>{youngShortLabel}</span>
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-text)] text-[11px] font-semibold">
                  {t('dailyAvg')} {roundedDailyLoad}
                </span>
                {upcomingPeak?.isSpike && (
                  <button
                    type="button"
                    onClick={() =>
                      appActions.openCustomStudyModal(
                        'ahead',
                        hasSingleDeck ? statsDeckId : undefined,
                        undefined,
                        snapAheadPresetDays(upcomingPeak.dayOffset)
                      )
                    }
                    className="btn-ghost !h-6 !px-2 !text-[11px] text-[var(--brand-text)] cursor-pointer"
                  >
                    {t('statsActionSmoothAhead')}
                  </button>
                )}
              </div>
            </div>

            {showSkeleton ? (
              <div className="h-[148px] flex items-end gap-1.5 px-1">
                {[55, 72, 42, 65, 80, 48, 35, 62, 50, 44, 68, 58, 36, 46, 52].map((h, i) => (
                  <div
                    key={i}
                    style={{ height: `${h}%` }}
                    className="flex-1 rounded-t-sm animate-skeleton-shimmer opacity-50"
                  />
                ))}
              </div>
            ) : (
              <figure className="m-0">
                <figcaption className="sr-only">
                  {t('statsForecastSummarySr', {
                    avg: roundedDailyLoad,
                    peakDay: forecastPeakDay ? formatForecastLabel(forecastPeakDay) : t('todayLabel'),
                    peakTotal: forecastPeakDay ? forecastPeakDay.total.toLocaleString() : '0',
                  })}
                </figcaption>
                <div
                  dir="ltr"
                  className="h-[148px] flex items-end gap-1 px-1 relative"
                  onMouseLeave={() => {
                    setHoveredForecastIdx(null);
                    setForecastAnchorEl(null);
                  }}
                >
                  {/* Subtle horizontal gridlines + Y-axis max tick */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 inset-y-0 flex flex-col justify-between"
                  >
                    <div className="border-t border-[var(--chart-grid)] relative">
                      <span className="absolute start-0 -top-3.5 text-[9.5px] tabular-nums text-[var(--text-muted)]">
                        {Math.round(maxForecast).toLocaleString()}
                      </span>
                    </div>
                    <div className="border-t border-[var(--chart-grid)]" />
                    <div className="border-t border-[var(--chart-grid)]" />
                    <div />
                  </div>

                  {/* Daily average dashed reference line with inline label */}
                  {dailyLoadLinePct > 0 && (
                    <div
                      aria-hidden="true"
                      style={{ bottom: `${dailyLoadLinePct}%` }}
                      className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--brand)]/40 z-10"
                    >
                      <span className="absolute end-0 -top-3.5 text-[9.5px] font-medium tabular-nums text-[var(--brand-text)] bg-[var(--bg-card)]/90 px-1 rounded">
                        {t('dailyAvg')} {roundedDailyLoad}
                      </span>
                    </div>
                  )}

                  <ChartTooltipPortal
                    open={Boolean(hoveredForecastDay && forecastAnchorEl)}
                    anchorEl={forecastAnchorEl}
                    repositionKey={hoveredForecastIdx}
                    onClose={() => {
                      setHoveredForecastIdx(null);
                      setForecastAnchorEl(null);
                    }}
                    content={
                      hoveredForecastDay ? (
                        <ChartTooltipContent
                          eyebrow={`${formatForecastLabel(hoveredForecastDay)} · ${hoveredForecastDay.total.toLocaleString()} ${t('cardsUnit')}`}
                          rows={[
                            {
                              label: t('statsMatureCardsLegend'),
                              value: hoveredForecastDay.mature.toLocaleString(),
                              tone: 'brand',
                            },
                            {
                              label: t('statsYoungCardsLegend'),
                              value: hoveredForecastDay.young.toLocaleString(),
                              tone: 'info',
                            },
                          ]}
                        />
                      ) : null
                    }
                  />

                  {forecast30d.map((day, idx) => {
                    const totalH =
                      day.total > 0
                        ? Math.max(6, Math.round((day.total / maxForecast) * 100))
                        : 0;
                    const matureRatio =
                      day.total > 0 ? Math.round((day.mature / day.total) * 100) : 0;
                    const hasBoth = day.mature > 0 && day.young > 0;
                    const isHovered = hoveredForecastIdx === idx;
                    return (
                      <div
                        key={day.dayOffset}
                        ref={forecastRoving.setItemRef(idx)}
                        tabIndex={forecastRoving.getTabIndex(idx)}
                        role="img"
                        aria-label={`${formatForecastLabel(day)}: ${day.total} (${day.mature} / ${day.young})`}
                        onKeyDown={(e) => forecastRoving.handleKeyDown(idx, e)}
                        onMouseEnter={(e) => {
                          setHoveredForecastIdx(idx);
                          setForecastAnchorEl(e.currentTarget);
                        }}
                        onFocus={(e) => {
                          forecastRoving.setActiveIndex(idx);
                          setHoveredForecastIdx(idx);
                          setForecastAnchorEl(e.currentTarget);
                        }}
                        onBlur={() => {
                          setHoveredForecastIdx(null);
                          setForecastAnchorEl(null);
                        }}
                        className="relative z-10 flex-1 h-full flex flex-col justify-end items-center group cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1 rounded-sm"
                      >
                        {day.total > 0 ? (
                          <div
                            data-active={isHovered ? 'true' : undefined}
                            style={{
                              height: `${totalH}%`,
                              backgroundColor: accentScale.heatmap[2],
                            }}
                            className={`stats-chart-bar w-full max-w-[14px] rounded-t-[4px] overflow-hidden flex flex-col justify-end transition-[height,background-color,opacity,transform,filter] duration-200 ${
                              isHovered
                                ? 'scale-x-110 ring-2 ring-[var(--brand)]/60 brightness-105'
                                : 'group-hover:brightness-105'
                            }`}
                          >
                            {day.mature > 0 && (
                              <div
                                style={{
                                  height: `${matureRatio}%`,
                                  backgroundColor: brandHex,
                                }}
                                className={`w-full ${
                                  hasBoth ? 'border-t border-white/45 dark:border-black/25' : ''
                                }`}
                              />
                            )}
                          </div>
                        ) : (
                          <div className="w-full max-w-[10px] h-[2px] rounded-full bg-[var(--dashboard-track)] opacity-60" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Bar-aligned X-axis ticks */}
                <div
                  dir="ltr"
                  className="relative h-6 pt-2 px-1 text-[10.5px] tabular-nums text-[var(--text-muted)] border-t border-[var(--border-subtle)]/75 mt-2"
                >
                  {(forecast30d.length <= 1 ? forecastTicks.slice(0, 1) : forecastTicks).map((tick) => {
                    const count = Math.max(1, forecast30d.length);
                    const pct =
                      tick.dayOffset === 0
                        ? 0
                        : tick.dayOffset >= count - 1
                        ? 100
                        : ((tick.dayOffset + 0.5) / count) * 100;
                    const translateClass =
                      tick.dayOffset === 0
                        ? ''
                        : tick.dayOffset >= count - 1
                        ? '-translate-x-full'
                        : '-translate-x-1/2';
                    return (
                      <span
                        key={tick.dayOffset}
                        style={{ left: `${pct}%` }}
                        className={`absolute top-2 whitespace-nowrap ${translateClass} ${
                          tick.isFirst ? 'font-semibold text-[var(--brand-text)]' : ''
                        } ${tick.secondary ? 'stats-axis-tick--secondary' : ''}`}
                      >
                        {tick.label}
                      </span>
                    );
                  })}
                </div>
              </figure>
            )}
          </div>

          {/* 2. Card Maturity Distribution Breakdown */}
          <div
            className={`stats-panel-enter col-span-12 xl:col-span-4 ${cardBase}`}
            style={enterDelay(4)}
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {t('statsMaturityTitle')}
                </h2>
                <CardInfoHint
                  heading={t('statsMaturityTitle')}
                  body={
                    <div className="space-y-1">
                      <p>
                        {t('statsMaturitySub', {
                          total: maturityBreakdown.total.toLocaleString(),
                        })}
                      </p>
                      <p className="text-[10.5px] text-[var(--text-muted)]">
                        {t('statsMatureCardsLegend')} · {t('statsYoungCardsLegend')}
                      </p>
                    </div>
                  }
                />
              </div>
              <span className="text-[12px] font-medium tabular-nums selectable-text text-[var(--text-secondary)] shrink-0">
                {maturityBreakdown.total.toLocaleString()} {t('cardsUnit')}
              </span>
            </div>

            {showSkeleton ? (
              <div className="space-y-3 my-auto">
                <div className="w-full h-2.5 rounded-full animate-skeleton-shimmer" />
                <div className="space-y-2.5 pt-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <div key={n} className="h-4 rounded animate-skeleton-shimmer opacity-60" />
                  ))}
                </div>
              </div>
            ) : (
              <figure className="m-0 flex-1 flex flex-col justify-between gap-4 relative">
                <figcaption className="sr-only">
                  {t('statsMaturitySummarySr', {
                    total: maturityBreakdown.total.toLocaleString(),
                    mature: maturityBreakdown.mature.toLocaleString(),
                    young: maturityBreakdown.young.toLocaleString(),
                    learning: maturityBreakdown.learning.toLocaleString(),
                    newCards: maturityBreakdown.newCards.toLocaleString(),
                    suspended: maturityBreakdown.suspended.toLocaleString(),
                    buried: (maturityBreakdown.buried || 0).toLocaleString(),
                  })}
                </figcaption>
                <ChartTooltipPortal
                  open={Boolean(hoveredMaturitySeg && maturityAnchorEl)}
                  anchorEl={maturityAnchorEl}
                  repositionKey={hoveredMaturitySeg?.label}
                  onClose={() => {
                    setHoveredMaturitySeg(null);
                    setMaturityAnchorEl(null);
                  }}
                  content={
                    hoveredMaturitySeg ? (
                      <ChartTooltipContent
                        eyebrow={hoveredMaturitySeg.label}
                        rows={[
                          {
                            label: hoveredMaturitySeg.pctLabel,
                            value: `${hoveredMaturitySeg.count.toLocaleString()} ${t('cardsUnit')}`,
                            tone: hoveredMaturitySeg.tone,
                          },
                        ]}
                      />
                    ) : null
                  }
                />

                {/* Full-width stacked progress bar (pointer hover/click; keyboard delegated to legend rows below) */}
                <div
                  role="img"
                  aria-label={t('statsMaturityTitle')}
                  onMouseLeave={() => {
                    setActiveMaturityKey(null);
                    setHoveredMaturitySeg(null);
                    setMaturityAnchorEl(null);
                  }}
                  className="w-full h-2.5 rounded-full overflow-hidden flex gap-[1px] bg-[var(--dashboard-track)]"
                >
                  {maturitySegments.map((seg) => {
                    if (seg.count <= 0) return null;
                    const isDimmed =
                      activeMaturityKey !== null && activeMaturityKey !== seg.key;
                    return (
                      <button
                        key={seg.key}
                        type="button"
                        tabIndex={-1}
                        onClick={() => openLibraryWithMaturityKey(seg.key)}
                        aria-label={`${seg.label}: ${seg.count.toLocaleString()} ${t('cardsUnit')} (${seg.pctLabel}) — ${t('statsClickSegmentHint')}`}
                        style={{
                          width: `${seg.widthPct}%`,
                          minWidth: seg.count > 0 ? '3px' : undefined,
                          ...seg.swatchStyle,
                          opacity: isDimmed ? 0.32 : seg.swatchStyle.opacity ?? 1,
                        }}
                        onMouseEnter={(e) => {
                          setActiveMaturityKey(seg.key);
                          setHoveredMaturitySeg({
                            label: seg.label,
                            count: seg.count,
                            pctLabel: seg.pctLabel,
                            tone: seg.tone,
                          });
                          setMaturityAnchorEl(e.currentTarget);
                        }}
                        className={`stats-maturity-seg ${seg.swatchClass ?? ''} h-full border-0 p-0 transition-[width,opacity,filter] duration-150 cursor-pointer hover:brightness-110 outline-none`}
                      />
                    );
                  })}
                </div>

                {/* Synchronized legend rows with bidirectional highlight & click-through to Library */}
                <div
                  className="space-y-1 text-[12px]"
                  onMouseLeave={() => setActiveMaturityKey(null)}
                >
                  {maturitySegments.map((seg) => {
                    const isActive = activeMaturityKey === seg.key;
                    const isZero = seg.count === 0;
                    return (
                      <button
                        key={seg.key}
                        type="button"
                        disabled={isZero}
                        onClick={() => {
                          if (!isZero) openLibraryWithMaturityKey(seg.key);
                        }}
                        onMouseEnter={() => {
                          if (!isZero) setActiveMaturityKey(seg.key);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-1.5 -mx-1.5 py-1 rounded-lg transition-colors duration-150 text-start focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1 ${
                          isActive
                            ? 'bg-[var(--bg-subtle)] cursor-pointer'
                            : isZero
                            ? 'opacity-65 cursor-default'
                            : 'hover:bg-[var(--bg-subtle)]/70 cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-2.5 h-2.5 rounded-full shrink-0 ${seg.swatchClass ?? ''}`}
                            style={seg.swatchStyle}
                          />
                          <span
                            className={`truncate ${
                              isZero
                                ? 'text-[var(--text-muted)]'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {seg.shortLabel}
                          </span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className={`font-semibold selectable-text ${seg.textToneClass}`}>
                            {seg.count.toLocaleString()}
                          </span>
                          <span className="w-[38px] text-end text-[11px] text-[var(--text-secondary)]">
                            {seg.pctLabel}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </figure>
            )}
          </div>
        </section>

        {/* Row 2: Adaptive Retention Curve (6) + 24-Hour Activity (6) */}
        <section className="grid grid-cols-12 gap-4">
          {/* 3. Historical Retention Smooth Area-Line Curve */}
          <div
            className={`stats-panel-enter col-span-12 lg:col-span-6 ${cardBase} ${periodTransitionClass}`}
            style={enterDelay(5)}
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {t('statsRetentionTrendTitle')}
                </h2>
                <CardInfoHint
                  heading={t('statsRetentionTrendTitle')}
                  body={t('statsRetentionTrendSub')}
                />
              </div>
              <span className={`stats-kpi-pill ${trendStyle.pillClass}`}>
                {trendBadgeLabel}
              </span>
            </div>

            {showSkeleton ? (
              <div className="h-[140px] rounded-xl animate-skeleton-shimmer opacity-45" />
            ) : !hasRetentionData ? (
              <div className="h-[140px] flex items-center justify-center text-[12px] text-[var(--text-muted)]">
                {hasIllustrationPack(accentColor, showIllustrations) ? (
                  <StatsEmptyIllustration
                    accentColor={accentColor}
                    isDark={resolvedTheme === 'dark'}
                  />
                ) : (
                  '--'
                )}
              </div>
            ) : (
              <figure className="m-0">
                <figcaption className="sr-only">
                  {t('statsRetentionSummarySr', {
                    count: retentionCurve.length,
                    latest: latestRetention,
                    min: minRetentionNum,
                    max: maxRetentionNum,
                  })}
                </figcaption>
                <div
                  dir="ltr"
                  className="h-[140px] relative"
                  onMouseLeave={() => {
                    setHoveredRetentionIdx(null);
                    setRetentionAnchorEl(null);
                  }}
                >
                  {/* Y-axis faint horizontal gridlines */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-[14px] bottom-[10px] flex flex-col justify-between"
                  >
                    <div className="border-t border-[var(--chart-grid)] relative">
                      <span className="absolute start-0 -top-3 text-[9.5px] tabular-nums text-[var(--text-muted)]">
                        100%
                      </span>
                    </div>
                    <div className="border-t border-[var(--chart-grid)]" />
                    <div className="border-t border-[var(--chart-grid)] relative">
                      <span className="absolute start-0 -top-3 text-[9.5px] tabular-nums text-[var(--text-muted)]">
                        {retentionBaseline}%
                      </span>
                    </div>
                  </div>

                  {/* Target Retention Dashed Reference Line */}
                  {targetYPct !== null && (
                    <div
                      aria-hidden="true"
                      style={{ top: `${targetYPct}%` }}
                      className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--status-success)]/45"
                    >
                      <span className="absolute end-0 -top-3.5 text-[9.5px] font-medium tabular-nums text-[var(--status-success-text)]">
                        {retentionTarget}%
                      </span>
                    </div>
                  )}

                  {/* Active vertical hairline guide */}
                  {hoveredRetentionIdx !== null && plottedPoints[hoveredRetentionIdx] && (
                    <div
                      aria-hidden="true"
                      style={{ left: `${plottedPoints[hoveredRetentionIdx].xPct}%` }}
                      className="pointer-events-none absolute top-[10px] bottom-[8px] w-px bg-[var(--brand)]/30"
                    />
                  )}

                  {/* Smooth monotone cubic spline SVG */}
                  <svg
                    viewBox={`0 0 ${RETENTION_SVG_W} ${RETENTION_SVG_H}`}
                    preserveAspectRatio="none"
                    className="w-full h-full overflow-visible pointer-events-none"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id={retentionGradId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={brandHex} stopOpacity="0.22" />
                        <stop offset="100%" stopColor={brandHex} stopOpacity="0.01" />
                      </linearGradient>
                    </defs>
                    {splineSegments.map((seg, i) => (
                      <g key={i}>
                        <path d={seg.areaPath} fill={`url(#${retentionGradId})`} />
                        <path
                          d={seg.linePath}
                          fill="none"
                          stroke={brandHex}
                          strokeWidth="2.25"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          vectorEffect="non-scaling-stroke"
                        />
                      </g>
                    ))}
                  </svg>

                  <ChartTooltipPortal
                    open={Boolean(hoveredRetentionPt && retentionAnchorEl)}
                    anchorEl={retentionAnchorEl}
                    repositionKey={hoveredRetentionIdx}
                    onClose={() => {
                      setHoveredRetentionIdx(null);
                      setRetentionAnchorEl(null);
                    }}
                    content={
                      hoveredRetentionPt && hoveredRetentionIdx !== null ? (
                        <ChartTooltipContent
                          eyebrow={
                            hoveredRetentionPt.bucketDate
                              ? `${formatRetentionPeriod(hoveredRetentionIdx, retentionCurve.length, hoveredRetentionPt.period)} · ${hoveredRetentionPt.bucketDate}`
                              : formatRetentionPeriod(hoveredRetentionIdx, retentionCurve.length, hoveredRetentionPt.period)
                          }
                        >
                          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold tabular-nums whitespace-nowrap">
                            <span className="text-[var(--brand-text)]">
                              {hoveredRetentionPt.reviews.toLocaleString()} {t('cardsUnit')}
                            </span>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">
                              ·
                            </span>
                            <span className={getRetentionToneStyles(getRetentionTone(hoveredRetentionPt.reviews > 0 ? hoveredRetentionPt.retentionRate : null, retentionTarget)).textClass}>
                              {hoveredRetentionPt.reviews > 0
                                ? `${Number(hoveredRetentionPt.retentionRate).toFixed(1)}%`
                                : '--'}
                            </span>
                          </div>
                        </ChartTooltipContent>
                      ) : null
                    }
                  />

                  {/* Interactive hit-zone dots with roving focus */}
                  {plottedPoints.map((pt) => {
                    const isLatest = pt.idx === plottedPoints.length - 1;
                    const isHovered = hoveredRetentionIdx === pt.idx;
                    const hasReviews = pt.reviews > 0;
                    return (
                      <button
                        key={`${pt.idx}-${pt.period}`}
                        ref={retentionRoving.setItemRef(pt.idx)}
                        type="button"
                        tabIndex={retentionRoving.getTabIndex(pt.idx)}
                        aria-label={`${formatRetentionPeriod(pt.idx, plottedPoints.length, pt.period)}: ${
                          hasReviews ? `${Number(pt.retentionRate).toFixed(1)}%` : '--'
                        } (${pt.reviews})`}
                        style={{
                          left: `${pt.xPct}%`,
                          top: `${pt.yPct}%`,
                        }}
                        onKeyDown={(e) => retentionRoving.handleKeyDown(pt.idx, e)}
                        onMouseEnter={(e) => {
                          setHoveredRetentionIdx(pt.idx);
                          setRetentionAnchorEl(e.currentTarget);
                        }}
                        onFocus={(e) => {
                          retentionRoving.setActiveIndex(pt.idx);
                          setHoveredRetentionIdx(pt.idx);
                          setRetentionAnchorEl(e.currentTarget);
                        }}
                        onBlur={() => {
                          setHoveredRetentionIdx(null);
                          setRetentionAnchorEl(null);
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-0"
                      >
                        {hasReviews ? (
                          <span
                            style={{
                              backgroundColor:
                                isHovered || isLatest ? brandHex : 'var(--bg-card)',
                              borderColor: brandHex,
                            }}
                            className={`stats-chart-dot rounded-full border-2 transition-transform duration-150 ${
                              isHovered
                                ? 'w-3 h-3 scale-110 ring-4 ring-[var(--brand)]/20'
                                : isLatest
                                ? 'w-2.5 h-2.5'
                                : 'w-2 h-2'
                            }`}
                          />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--border-subtle)]" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div
                  dir="ltr"
                  className="pt-2 px-1 flex items-center justify-between text-[10.5px] tabular-nums text-[var(--text-muted)] border-t border-[var(--border-subtle)]/75 mt-2"
                >
                  {retentionAxisTicks.map((tick) => (
                    <span
                      key={tick.idx}
                      className={`${
                        tick.isLast ? 'font-semibold text-[var(--brand-text)]' : ''
                      } ${tick.secondary ? 'stats-axis-tick--secondary' : ''}`}
                    >
                      {tick.label}
                    </span>
                  ))}
                </div>
              </figure>
            )}
          </div>

          {/* 4. 24-Hour Study Time Distribution */}
          <div
            className={`stats-panel-enter col-span-12 lg:col-span-6 ${cardBase} ${periodTransitionClass}`}
            style={enterDelay(6)}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {t('statsHourlyTitle')}
                </h2>
                <CardInfoHint
                  heading={t('statsHourlyTitle')}
                  body={peakHourSummary}
                />
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span className="stats-legend-secondary inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                  <span
                    aria-hidden="true"
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: brandHex }}
                  />
                  <span>{t('statsHourlyPeakLegend')}</span>
                </span>
                <span className="stats-legend-secondary inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
                  <span
                    aria-hidden="true"
                    className="stats-golden-dot w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--status-success)' }}
                  />
                  <span>{t('statsHourlyGoldenLegend')}</span>
                </span>
                {summary?.bestHour || peakHourTop ? (
                  <span className="px-2.5 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-text)] text-[11.5px] font-semibold tabular-nums shrink-0">
                    {t('statsGoldenHourBadge', {
                      hour: (summary?.bestHour ?? peakHourTop)!.hour,
                    })}{' '}
                    · {(summary?.bestHour ?? peakHourTop)!.accuracy}%
                  </span>
                ) : (
                  <span className="text-[11.5px] text-[var(--text-muted)] tabular-nums">--</span>
                )}
              </div>
            </div>

            {showSkeleton ? (
              <div className="h-[140px] flex items-end gap-1 px-1">
                {[12, 8, 10, 14, 18, 25, 38, 46, 30, 52, 65, 84, 78, 45, 22, 14].map(
                  (h, i) => (
                    <div
                      key={i}
                      style={{ height: `${h}%` }}
                      className="flex-1 rounded-t-sm animate-skeleton-shimmer opacity-50"
                    />
                  ),
                )}
              </div>
            ) : (
              <figure className="m-0">
                <figcaption className="sr-only">
                  {t('statsHourlySummarySr', { summary: peakHourSummary })}
                </figcaption>
                <div
                  dir="ltr"
                  className="h-[140px] flex items-end gap-1 px-1 relative"
                  onMouseLeave={() => {
                    setHoveredHourlyIdx(null);
                    setHourlyAnchorEl(null);
                  }}
                >
                  {/* Subtle horizontal gridlines matching Card 1 */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 inset-y-0 flex flex-col justify-between"
                  >
                    <div className="border-t border-[var(--chart-grid)]" />
                    <div className="border-t border-[var(--chart-grid)]" />
                    <div className="border-t border-[var(--chart-grid)]" />
                    <div />
                  </div>

                  <ChartTooltipPortal
                    open={Boolean(hoveredHourlyItem && hourlyAnchorEl)}
                    anchorEl={hourlyAnchorEl}
                    repositionKey={hoveredHourlyIdx}
                    onClose={() => {
                      setHoveredHourlyIdx(null);
                      setHourlyAnchorEl(null);
                    }}
                    content={
                      hoveredHourlyItem ? (
                        <ChartTooltipContent eyebrow={normalizeHourLabel(hoveredHourlyItem.hour)}>
                          <div className="flex items-center gap-1.5 text-[11.5px] font-semibold tabular-nums whitespace-nowrap">
                            <span className="text-[var(--brand-text)]">
                              {hoveredHourlyItem.count.toLocaleString()} {t('cardsUnit')}
                            </span>
                            <span aria-hidden="true" className="text-[var(--text-muted)]">
                              ·
                            </span>
                            <span className="text-[var(--status-success-text)]">
                              {hoveredHourlyItem.accuracy}%
                            </span>
                          </div>
                        </ChartTooltipContent>
                      ) : null
                    }
                  />

                  {hourlyDistribution.map((item, idx) => {
                    const hPct =
                      item.count > 0
                        ? Math.max(6, Math.round((item.count / maxHourly) * 100))
                        : 0;
                    const isPeak = item.count > 0 && item.count >= maxHourly * 0.65;
                    const isGolden =
                      item.count > 0 &&
                      goldenHourNorm !== null &&
                      normalizeHourLabel(item.hour) === goldenHourNorm;
                    const isHovered = hoveredHourlyIdx === idx;
                    return (
                      <div
                        key={item.hour}
                        ref={hourlyRoving.setItemRef(idx)}
                        tabIndex={hourlyRoving.getTabIndex(idx)}
                        role="img"
                        aria-label={`${normalizeHourLabel(item.hour)}: ${item.count} (${item.accuracy}%)`}
                        onKeyDown={(e) => hourlyRoving.handleKeyDown(idx, e)}
                        onMouseEnter={(e) => {
                          setHoveredHourlyIdx(idx);
                          setHourlyAnchorEl(e.currentTarget);
                        }}
                        onFocus={(e) => {
                          hourlyRoving.setActiveIndex(idx);
                          setHoveredHourlyIdx(idx);
                          setHourlyAnchorEl(e.currentTarget);
                        }}
                        onBlur={() => {
                          setHoveredHourlyIdx(null);
                          setHourlyAnchorEl(null);
                        }}
                        className="relative z-10 flex-1 min-w-0 h-full flex flex-col items-center justify-end group cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1 rounded-sm"
                      >
                        {isGolden && (
                          <span
                            aria-hidden="true"
                            className="stats-golden-dot w-1.5 h-1.5 rounded-full mb-1 shrink-0"
                            style={{ backgroundColor: 'var(--status-success)' }}
                          />
                        )}
                        {item.count > 0 ? (
                          <div
                            data-peak={isPeak ? 'true' : undefined}
                            data-active={isHovered ? 'true' : undefined}
                            style={{
                              height: `${hPct}%`,
                              backgroundColor:
                                isPeak || isHovered ? brandHex : accentScale.brandMutedBar,
                            }}
                            className={`stats-chart-bar w-full max-w-[12px] rounded-t-[4px] transition-[height,background-color,opacity,transform,filter] duration-200 ${
                              isHovered
                                ? 'scale-x-110 ring-2 ring-[var(--brand)]/60 brightness-105'
                                : isGolden
                                ? 'ring-1 ring-[var(--status-success)]/70'
                                : 'group-hover:brightness-105'
                            }`}
                          />
                        ) : (
                          <div className="w-full max-w-[8px] h-[2px] rounded-full bg-[var(--dashboard-track)] opacity-60" />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Bar-aligned 24-hour X-axis ticks */}
                <div
                  dir="ltr"
                  className="relative h-6 pt-2 px-1 text-[10.5px] tabular-nums text-[var(--text-muted)] border-t border-[var(--border-subtle)]/75 mt-2"
                >
                  {HOURLY_AXIS_TICKS.map((tick) => {
                    const count = Math.max(1, hourlyDistribution.length || 24);
                    const pct =
                      tick.idx === 0
                        ? 0
                        : tick.idx >= count - 1
                        ? 100
                        : ((tick.idx + 0.5) / count) * 100;
                    const translateClass =
                      tick.idx === 0
                        ? ''
                        : tick.idx >= count - 1
                        ? '-translate-x-full'
                        : '-translate-x-1/2';
                    return (
                      <span
                        key={tick.idx}
                        style={{ left: `${pct}%` }}
                        className={`absolute top-2 whitespace-nowrap ${translateClass} ${
                          tick.secondary ? 'stats-axis-tick--secondary' : ''
                        }`}
                      >
                        {tick.label}
                      </span>
                    );
                  })}
                </div>
              </figure>
            )}
          </div>
        </section>

        {/* Row 3: Anki official "Answer Buttons" + "True Retention" metrics */}
        <section className="grid grid-cols-12 gap-4">
          {/* 5. Answer Buttons — reveals card-quality and scheduling problems */}
          <div
            className={`stats-panel-enter col-span-12 lg:col-span-6 ${cardBase} ${periodTransitionClass}`}
            style={enterDelay(7)}
          >
            <div className="flex items-center justify-between gap-2 mb-5">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {t('statsAnswerButtonsTitle')}
                </h2>
                <CardInfoHint
                  heading={t('statsAnswerButtonsTitle')}
                  body={t('statsAnswerButtonsSub', {
                    total: answerButtons.total.toLocaleString(),
                  })}
                />
              </div>
              <span className="shrink-0 px-2.5 py-0.5 rounded-md bg-[var(--status-danger-soft)] text-[var(--status-danger-text)] text-[11.5px] font-semibold tabular-nums">
                {t('rateAgain')} {againPct}%
              </span>
            </div>

            {showSkeleton ? (
              <div className="space-y-3 my-auto">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-5 rounded animate-skeleton-shimmer opacity-55" />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {buttonRows.map((row) => {
                  const rawShare =
                    answerButtons.total > 0 ? (row.value / answerTotal) * 100 : 0;
                  const pct = Math.round(rawShare);
                  return (
                    <div key={row.key} className="flex items-center gap-3 text-[12px]">
                      <span className="w-[46px] sm:w-[54px] shrink-0 text-[var(--text-secondary)] truncate">
                        {row.label}
                      </span>
                      <div
                        role="progressbar"
                        aria-valuenow={pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${row.label}: ${row.value.toLocaleString()} (${pct}%)`}
                        className="flex-1 h-2 rounded-full bg-[var(--dashboard-track)] overflow-hidden"
                      >
                        {row.value > 0 && (
                          <div
                            style={{
                              width: `${rawShare}%`,
                              backgroundColor: row.color,
                            }}
                            className="stats-chart-bar h-full min-w-[4px] rounded-full transition-[width] duration-300"
                          />
                        )}
                      </div>
                      <span className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="min-w-[46px] text-end font-semibold selectable-text text-[var(--text-primary)]">
                          {row.value.toLocaleString()}
                        </span>
                        <span className="w-[34px] text-end text-[11px] text-[var(--text-secondary)]">
                          {pct}%
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-5 pt-3.5 grid grid-cols-2 gap-4 text-[11.5px] border-t border-[var(--border-subtle)]/75">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)] truncate">
                  {stripParenthetical(t('statsYoungPassRateLabel'))}
                </span>
                <span className="font-semibold tabular-nums selectable-text text-[var(--text-primary)]">
                  {formatRateFixed(answerButtons.young.rate, answerButtons.young.total)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)] truncate">
                  {stripParenthetical(t('statsMaturePassRateLabel'))}
                </span>
                <span className="font-semibold tabular-nums selectable-text text-[var(--text-primary)]">
                  {formatRateFixed(answerButtons.mature.rate, answerButtons.mature.total)}
                </span>
              </div>
            </div>
          </div>

          {/* 6. True Retention — Anki's official FSRS calibration metric */}
          <div
            className={`stats-panel-enter col-span-12 lg:col-span-6 ${cardBase} ${periodTransitionClass}`}
            style={enterDelay(8)}
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {t('statsTrueRetentionTitle')}
                </h2>
                <CardInfoHint
                  heading={t('statsTrueRetentionTitle')}
                  body={t('statsTrueRetentionSub')}
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {summary?.desiredRetention !== null && summary?.desiredRetention !== undefined && (
                  <span className="px-2 py-0.5 rounded-md bg-[var(--brand-soft)] text-[var(--brand-text)] text-[11px] font-semibold tabular-nums">
                    {t('statsPulseTargetRetention', { target: summary.desiredRetention })}
                  </span>
                )}
                {hasSingleDeck && (
                  <button
                    type="button"
                    onClick={() => appActions.openDeckOptionsFromGoals(statsDeckId)}
                    className="btn-ghost !h-6 !px-2 !text-[11px] text-[var(--brand-text)] shrink-0 cursor-pointer"
                  >
                    {t('statsActionDeckOptions')}
                  </button>
                )}
              </div>
            </div>

            {showSkeleton ? (
              <div className="grid grid-cols-2 gap-3 my-auto">
                <div className="h-[88px] rounded-xl animate-skeleton-shimmer opacity-55" />
                <div className="h-[88px] rounded-xl animate-skeleton-shimmer opacity-55" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  {[
                    {
                      key: 'selectedPeriod',
                      title: trueRetentionLeftLabel,
                      data: trueRetentionLeftData,
                    },
                    {
                      key: 'allTime',
                      title: t('statsAllTimeLabel'),
                      data: trueRetention.allTime,
                    },
                  ].map((block) => (
                    <div
                      key={block.key}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-4 py-3"
                    >
                      <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                        {block.title}
                      </div>
                      <div className="text-[26px] leading-tight font-bold tracking-tight tabular-nums selectable-text text-[var(--brand-text)] mt-0.5">
                        {formatRateFixed(block.data.overall.rate, block.data.overall.total)}
                      </div>
                      <div className="text-[11px] tabular-nums selectable-text text-[var(--text-muted)] mt-0.5">
                        {block.data.overall.pass.toLocaleString()} /{' '}
                        {block.data.overall.total.toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Accessible 3-column mini comparison table (zero hardcoded English) */}
                <div className="pt-3 border-t border-[var(--border-subtle)]/75">
                  <table className="w-full text-[11.5px] tabular-nums border-collapse">
                    <thead>
                      <tr className="text-[10.5px] font-medium text-[var(--text-muted)]">
                        <td className="pb-1.5" />
                        <th scope="col" className="text-end font-medium pb-1.5 w-[84px]">
                          {trueRetentionLeftLabel}
                        </th>
                        <th scope="col" className="text-end font-medium pb-1.5 w-[84px]">
                          {t('statsAllTimeLabel')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <th
                          scope="row"
                          className="text-start font-normal text-[var(--text-secondary)] py-1"
                        >
                          {youngShortLabel}
                        </th>
                        <td className="text-end font-semibold selectable-text text-[var(--text-primary)] py-1">
                          {formatRateFixed(
                            trueRetentionLeftData.young.rate,
                            trueRetentionLeftData.young.total,
                          )}
                        </td>
                        <td className="text-end font-semibold selectable-text text-[var(--text-primary)] py-1">
                          {formatRateFixed(
                            trueRetention.allTime.young.rate,
                            trueRetention.allTime.young.total,
                          )}
                        </td>
                      </tr>
                      <tr>
                        <th
                          scope="row"
                          className="text-start font-normal text-[var(--text-secondary)] py-1"
                        >
                          {matureShortLabel}
                        </th>
                        <td className="text-end font-semibold selectable-text text-[var(--text-primary)] py-1">
                          {formatRateFixed(
                            trueRetentionLeftData.mature.rate,
                            trueRetentionLeftData.mature.total,
                          )}
                        </td>
                        <td className="text-end font-semibold selectable-text text-[var(--text-primary)] py-1">
                          {formatRateFixed(
                            trueRetention.allTime.mature.rate,
                            trueRetention.allTime.mature.total,
                          )}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Row 4: Deck Horizontal Health Comparison Table (All-Decks scope with >=2 decks) */}
        {!hasSingleDeck && !showSkeleton && sortedDeckComparison.length >= 2 && (
          <section
            className={`stats-panel-enter ${cardBase} ${periodTransitionClass}`}
            style={enterDelay(9)}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {t('statsDeckCompareTitle')}
                </h2>
                <CardInfoHint
                  heading={t('statsDeckCompareTitle')}
                  body={t('statsDeckCompareSub')}
                />
              </div>
              <span className="stats-kpi-pill stats-kpi-pill--neutral">
                {periodPillLabel}
              </span>
            </div>

            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full text-[12px] border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-muted)]">
                    {(
                      [
                        { key: 'deckName', label: t('statsDeckColDeck'), align: 'start' },
                        { key: 'maturePct', label: t('statsDeckColMastery'), align: 'end' },
                        { key: 'periodReviews', label: t('statsDeckColReviews'), align: 'end' },
                        { key: 'trueRetention', label: t('statsDeckColRetention'), align: 'end' },
                        { key: 'againRate', label: t('statsDeckColAgain'), align: 'end' },
                        { key: 'dueNext7d', label: t('statsDeckColDue7d'), align: 'end' },
                      ] as Array<{ key: DeckSortKey; label: string; align: 'start' | 'end' }>
                    ).map((col) => {
                      const active = deckSort.key === col.key;
                      return (
                        <th
                          key={col.key}
                          scope="col"
                          aria-sort={
                            active
                              ? deckSort.dir === 'asc'
                                ? 'ascending'
                                : 'descending'
                              : 'none'
                          }
                          className={`pb-2.5 font-medium ${col.align === 'start' ? 'text-start pe-3' : 'text-end px-2.5 last:pe-0'}`}
                        >
                          <button
                            type="button"
                            onClick={() => handleDeckSort(col.key)}
                            className={`inline-flex items-center gap-1 cursor-pointer transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1 rounded-sm ${
                              active ? 'text-[var(--text-primary)] font-semibold' : ''
                            }`}
                          >
                            <span>{col.label}</span>
                            {active && (
                              <span aria-hidden="true" className="text-[10px] text-[var(--brand-text)]">
                                {deckSort.dir === 'desc' ? '↓' : '↑'}
                              </span>
                            )}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]/60 tabular-nums">
                  {visibleDeckRows.map((row) => {
                    const hasRetentionSample = row.trueRetention.total >= 10;
                    const rowTarget = row.desiredRetention ?? retentionTarget;
                    const rowRetStyle = getRetentionToneStyles(
                      getRetentionTone(hasRetentionSample ? row.trueRetention.rate : null, rowTarget),
                    );
                    const retentionTone = hasRetentionSample
                      ? `${rowRetStyle.textClass} font-semibold`
                      : 'text-[var(--text-muted)]';
                    const againTone =
                      row.periodReviews === 0
                        ? 'text-[var(--text-muted)]'
                        : row.periodReviews >= 10 && row.againRate >= 18
                        ? 'text-[var(--status-danger-text)] font-semibold'
                        : 'text-[var(--text-secondary)]';
                    return (
                      <tr
                        key={row.deckId}
                        onClick={() => handleSelectComparisonDeck(row.deckId)}
                        className="group hover:bg-[var(--bg-subtle)]/70 transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 pe-3 max-w-[240px]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectComparisonDeck(row.deckId);
                            }}
                            className="w-full text-start flex items-center gap-2 min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 rounded-sm"
                          >
                            <Tooltip variant="compact" content={row.deckName} onlyWhenTruncated>
                              <span className="font-medium text-[var(--text-primary)] group-hover:text-[var(--brand-text)] transition-colors truncate">
                                {row.deckName}
                              </span>
                            </Tooltip>
                            <span className="text-[11px] selectable-text text-[var(--text-muted)] shrink-0">
                              {row.totalCards.toLocaleString()}
                            </span>
                          </button>
                        </td>
                        <td className="py-2.5 px-2.5 text-end">
                          <div className="inline-flex items-center justify-end gap-2">
                            <span
                              aria-hidden="true"
                              className="hidden sm:inline-block w-14 h-1.5 rounded-full bg-[var(--dashboard-track)] overflow-hidden"
                            >
                              <span
                                className="block h-full rounded-full"
                                style={{
                                  width: `${Math.max(row.maturePct > 0 ? 4 : 0, Math.min(100, row.maturePct))}%`,
                                  backgroundColor: brandHex,
                                }}
                              />
                            </span>
                            <span className="w-[36px] text-end selectable-text text-[var(--text-secondary)]">
                              {Math.round(row.maturePct)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2.5 text-end font-semibold selectable-text text-[var(--text-primary)]">
                          {row.periodReviews.toLocaleString()}
                        </td>
                        <td className={`py-2.5 px-2.5 text-end selectable-text ${retentionTone}`}>
                          {hasRetentionSample ? `${row.trueRetention.rate.toFixed(1)}%` : '--'}
                        </td>
                        <td className={`py-2.5 px-2.5 text-end selectable-text ${againTone}`}>
                          {row.periodReviews > 0 ? `${row.againRate.toFixed(1)}%` : '--'}
                        </td>
                        <td className="py-2.5 ps-2.5 text-end">
                          <span className="inline-flex items-center justify-end gap-1 selectable-text text-[var(--text-primary)] font-medium">
                            <span>{row.dueNext7d.toLocaleString()}</span>
                            <svg
                              className="w-3 h-3 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity rtl:rotate-180"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="m9 18 6-6-6-6" />
                            </svg>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {sortedDeckComparison.length > 8 && (
              <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)]/75 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllDecksTable((v) => !v)}
                  className="btn-ghost !h-7 !px-3 !text-[11.5px] text-[var(--brand-text)] cursor-pointer"
                >
                  {showAllDecksTable
                    ? t('statsDeckCompareCollapse')
                    : t('statsDeckCompareShowAll', { n: sortedDeckComparison.length })}
                </button>
              </div>
            )}
          </section>
        )}
      </div>

      <StatsShareCardModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        stats={advancedStats}
        deckLabel={
          deckFilterOptions.find((o) => o.value === statsDeckId)?.label ||
          t('statsScopeAllDecks')
        }
        isSingleDeck={hasSingleDeck}
        streakDays={dashboard.streak?.current || 0}
        totalYearReviews={dashboard.heatmap.totalYearReviews || 0}
        userDisplayName={dashboard.userName || t('defaultUser')}
        customAvatar={customAvatar}
        accentColor={accentColor}
        resolvedTheme={resolvedTheme}
        resolvedLang={resolvedLang}
        onNotify={(msg) => showToast(msg)}
      />
    </div>
  );
};
