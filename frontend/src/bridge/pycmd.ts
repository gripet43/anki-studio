// ============================================================================
// Anki Studio — Strongly-Typed IPC Client (`window.pycmd` Bridge)
// Supports <2ms native Python communication in Anki 26.x
// ============================================================================

export interface BridgeResponse<T> {
  status: 'success' | 'error';
  data?: T;
  message?: string;
}

export type DeckLimitScope = 'deck' | 'preset';

export interface DeckOptionsData {
  deckId: string;
  deckName: string;
  presetId: string;
  presetName: string;
  newPerDay: number;
  revPerDay: number;
  presetNewPerDay?: number;
  presetRevPerDay?: number;
  hasDeckNewLimit?: boolean;
  hasDeckRevLimit?: boolean;
  sharedPresetDeckCount?: number;
  sharedPresetDeckNames?: string[];
  learningSteps: string;
  relearningSteps: string;
  leechThreshold: number;
  desiredRetention: number;
}

export type CardFlagColor = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface FlagColorSpec {
  flag: Exclude<CardFlagColor, 0>;
  hex: string;
  bgSoft: string;
  borderHex: string;
  shortZh: string;
  labelZh: string;
  shortEn: string;
  labelEn: string;
}

export const ANKI_FLAG_PALETTE: Record<Exclude<CardFlagColor, 0>, FlagColorSpec> = {
  1: {
    flag: 1,
    hex: '#EF4444',
    bgSoft: 'rgba(239, 68, 68, 0.14)',
    borderHex: 'rgba(239, 68, 68, 0.38)',
    shortZh: '红旗',
    labelZh: '红旗 · 重点错题',
    shortEn: 'Red',
    labelEn: 'Red · Key Mistake',
  },
  2: {
    flag: 2,
    hex: '#F97316',
    bgSoft: 'rgba(249, 115, 22, 0.14)',
    borderHex: 'rgba(249, 115, 22, 0.38)',
    shortZh: '橙旗',
    labelZh: '橙旗 · 易混待查',
    shortEn: 'Orange',
    labelEn: 'Orange · Confusing',
  },
  3: {
    flag: 3,
    hex: '#10B981',
    bgSoft: 'rgba(16, 185, 129, 0.14)',
    borderHex: 'rgba(16, 185, 129, 0.38)',
    shortZh: '绿旗',
    labelZh: '绿旗 · 进阶巩固',
    shortEn: 'Green',
    labelEn: 'Green · Consolidate',
  },
  4: {
    flag: 4,
    hex: '#3B82F6',
    bgSoft: 'rgba(59, 130, 246, 0.14)',
    borderHex: 'rgba(59, 130, 246, 0.38)',
    shortZh: '蓝旗',
    labelZh: '蓝旗 · 核心考点',
    shortEn: 'Blue',
    labelEn: 'Blue · Core Point',
  },
  5: {
    flag: 5,
    hex: '#EC4899',
    bgSoft: 'rgba(236, 72, 153, 0.14)',
    borderHex: 'rgba(236, 72, 153, 0.38)',
    shortZh: '粉旗',
    labelZh: '粉旗 · 灵感拓展',
    shortEn: 'Pink',
    labelEn: 'Pink · Insight',
  },
  6: {
    flag: 6,
    hex: '#06B6D4',
    bgSoft: 'rgba(6, 182, 212, 0.14)',
    borderHex: 'rgba(6, 182, 212, 0.38)',
    shortZh: '青旗',
    labelZh: '青旗 · 背诵金句',
    shortEn: 'Cyan',
    labelEn: 'Cyan · Key Quote',
  },
  7: {
    flag: 7,
    hex: '#8B5CF6',
    bgSoft: 'rgba(139, 92, 246, 0.14)',
    borderHex: 'rgba(139, 92, 246, 0.38)',
    shortZh: '紫旗',
    labelZh: '紫旗 · 考前必看',
    shortEn: 'Purple',
    labelEn: 'Purple · Must Review',
  },
};

export interface CustomStudyLibraryFilter {
  query?: string;
  status?: string;
  difficulty?: string;
  flag?: string;
  tag?: string;
  deckId?: string;
  sortBy?: string;
}

export interface CustomStudyBreakdown {
  new: number;
  learning: number;
  dueReview: number;
  aheadReview: number;
  skippedSuspended: number;
}

export interface CustomStudyParams {
  preset: 'mistakes' | 'flagged' | 'ahead' | 'extra_new' | 'library' | 'custom';
  deckId?: string;
  days?: number;
  flag?: string;
  tag?: string;
  cardScope?: 'all' | 'due' | 'review' | 'new';
  sortOrder?: 'keep_order' | 'lapses_desc' | 'ivl_asc' | 'random' | 'due_asc';
  limit?: number | 'all';
  isPreviewOnly?: boolean;
  cardIds?: string[];
  libraryFilter?: CustomStudyLibraryFilter;
}

export type MaintenanceToolType =
  | 'check_db'
  | 'check_empty_cards'
  | 'clean_empty_cards'
  | 'check_media'
  | 'clean_unused_media'
  | 'open_native_tool';

export interface MaintenanceReportData {
  success: boolean;
  toolType: MaintenanceToolType;
  status?: 'ok' | 'warning';
  integrityResult?: string;
  cardCount?: number;
  noteCount?: number;
  revlogCount?: number;
  emptyCount?: number;
  removedCount?: number;
  totalFiles?: number;
  referencedCount?: number;
  unusedCount?: number;
  missingCount?: number;
  unusedFiles?: string[];
  missingFiles?: string[];
  message?: string;
  error?: string;
}

export interface DeckItem {
  id: string;
  parentId?: string | null;
  name: string;
  fullName: string;
  depth: number;
  isChild: boolean;
  totalCards: number;
  /** 未暂停的有效总卡数（含子牌组，排除 queue = -1），用于考前倒计时实时精准测算。 */
  activeCards?: number;
  /** 未学新卡精确数（含子牌组，type = 0 且 queue != -1），用于考前倒计时实时精准测算。 */
  unseenNewCards?: number;
  dueReview: number;
  dueNew: number;
  learnCount: number;
  reviewCount: number;
  mastery: number;
  masteryBreakdown?: MasteryBreakdown;
  icon: 'book' | 'code' | 'heart' | 'folder' | 'layers' | 'sparkles';
  accent: 'indigo' | 'blue' | 'emerald' | 'amber' | 'rose' | 'purple';
  childrenCount: number;
  options?: DeckOptionsData;
}

/** 熟记度构成：四个互斥阶段的占比，取值 0–1，四段之和为 1。 */
export interface MasteryBreakdown {
  mature: number;
  review: number;
  learning: number;
  new: number;
}

export interface HeatmapCell {
  date: string;
  count: number;
  accuracy?: number;
  level: 0 | 1 | 2 | 3 | 4;
  isStreakFrozen?: boolean;
}

export interface VacationStuckPreset {
  id: string;
  name: string;
  target: number;
  actual: number | null;
  error?: string;
}

export interface VacationPendingLimitRestore {
  reason: 'restore_failed' | 'empty_snapshot' | 'collection_unavailable' | string;
  hasSavedLimits: boolean;
  stuckPresets: VacationStuckPreset[];
  failedCount: number;
}

export interface VacationState {
  isActive: boolean;
  startDate: string;
  endDate: string;
  days: number;
  remainingDays: number;
  reason: string;
  freezeNewCards: boolean;
  frozenDates: string[];
  shiftedCardCount?: number;
  easyDaysApplied?: boolean;
  easyDaysAdjustedCount?: number;
  createdAt?: string;
  pendingLimitRestore?: VacationPendingLimitRestore | null;
}

export interface EasyDaysSummary {
  enabled: boolean;
  hasMinimumDays: boolean;
  hasReducedDays: boolean;
  minimumWeekdays: number[];
  reducedWeekdays: number[];
  presetCount: number;
  mixedPresets: boolean;
  effectiveWeights?: number[] | null;
}

export interface BacklogStatus {
  totalDue: number;
  overdueCount: number;
  todayDueReviewCount?: number;
  hasAvalanche: boolean;
  suggestedDays: number;
  perDayEstimate?: number;
}

export interface RescueCardSample {
  id: string;
  front: string;
  deckName: string;
  intervalDays: number;
  dayOffset: number;
  newDueDate: string;
}

export interface RescueDayDistribution {
  dayOffset: number;
  date: string;
  dateLabel: string;
  count: number;
  easyDayLevel?: 'normal' | 'reduced' | 'minimum';
}

export interface VacationHistoryItem {
  id: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: 'active' | 'completed' | 'ended_early' | 'cancelled';
  shiftedCardCount?: number;
  easyDaysApplied?: boolean;
  easyDaysAdjustedCount?: number;
  createdAt?: string;
  endedAt?: string;
  cancelledAt?: string;
}

export interface RescueReceipt {
  id: string;
  timestamp: string;
  totalCardsBefore: number;
  totalCardsAfter: number;
  lostCards: number;
  rescheduledCount: number;
  mode: 'amortize' | 'shift';
  days: number;
  effectiveDays?: number;
  easyDaysApplied?: boolean;
  easyDaysSkippedMinDays?: number;
  dayDistribution: RescueDayDistribution[];
  cardSamples: RescueCardSample[];
  canUndo: boolean;
  status?: 'active' | 'undone';
  undoneAt?: string;
  includeTodayDue?: boolean;
  skippedConflictsCount?: number;
}

export interface ForecastDayItem {
  dayOffset: number;
  label: string;
  total: number;
  mature: number;
  young: number;
}

export type StatsPeriod = '7d' | '30d' | '90d' | 'all';
export type RetentionGranularity = 'day' | '3day' | 'week' | 'month';

export interface RetentionPoint {
  period: string;
  retentionRate: number;
  lapseRate: number;
  reviews: number;
  bucketDate?: string;
}

export interface HourlyDistributionItem {
  hour: string;
  count: number;
  accuracy: number;
}

export interface RetentionBucket {
  pass: number;
  total: number;
  rate: number;
}

export interface AnswerButtonsData {
  again: number;
  hard: number;
  good: number;
  easy: number;
  total: number;
  young: RetentionBucket;
  mature: RetentionBucket;
}

export interface TrueRetentionPeriod {
  young: RetentionBucket;
  mature: RetentionBucket;
  overall: RetentionBucket;
}

export interface TrueRetentionData {
  last30d: TrueRetentionPeriod;
  allTime: TrueRetentionPeriod;
  selectedPeriod?: TrueRetentionPeriod;
}

export interface DeckHealthRow {
  deckId: string;
  deckName: string;
  totalCards: number;
  matureCards: number;
  maturePct: number;
  periodReviews: number;
  trueRetention: RetentionBucket;
  desiredRetention: number | null;
  againRate: number;
  dueNext7d: number;
}

export interface AdvancedStatsBestHour {
  hour: string;
  hourNum: number;
  count: number;
  accuracy: number;
}

export interface AdvancedStatsSummary {
  deckId: string;
  period?: StatsPeriod;
  periodDays?: number | null;
  reviewsInPeriod?: number;
  reviewsPrevPeriod?: number | null;
  focusMinutesInPeriod?: number;
  newlyMaturedInPeriod?: number;
  newlyMatured7d: number;
  newlyMatured30d: number;
  reviewsThisWeek: number;
  reviewsLastWeek: number;
  focusMinutesThisWeek: number;
  desiredRetention: number | null;
  bestHour: AdvancedStatsBestHour | null;
}

export interface AdvancedStatsData {
  maturityBreakdown: {
    newCards: number;
    learning: number;
    young: number;
    mature: number;
    suspended: number;
    buried: number;
    total: number;
  };
  forecast30d: ForecastDayItem[];
  retentionCurve: RetentionPoint[];
  retentionGranularity?: RetentionGranularity;
  hourlyDistribution: HourlyDistributionItem[];
  answerButtons: AnswerButtonsData;
  trueRetention: TrueRetentionData;
  dailyLoad: number;
  deckComparison?: DeckHealthRow[];
  summary?: AdvancedStatsSummary;
}

export interface EnvInfo {
  platform: 'mac' | 'win' | 'linux';
  osName: string;
  ankiVersion: string;
  platformBadge: string;
  /** Anki Studio 自身版本（来自 manifest.json 的 human_version）。 */
  studioVersion?: string;
  mediaBaseUrl?: string;
  mediaHttpBaseUrl?: string;
}

export type ReviewStageWidth = 'standard' | 'auto' | 'wide' | 'full';
export type ReviewDockPosition = 'bottom' | 'side';
export type ReviewSwipeAction = 'again' | 'hard' | 'good' | 'easy';
export type SupportPromptStatus =
  | 'idle'
  | 'snoozed'
  | 'opened_unconfirmed'
  | 'feedback'
  | 'liked'
  | 'opted_out'
  | 'exhausted';

export interface SupportPromptState {
  status: SupportPromptStatus;
  promptCount: number;
  lastPromptedAt: number;
  lastVersion: string;
  activeDays?: number;
  lastActiveDate?: string;
  coreActionCount?: number;
}
export type ReviewContentScale = 70 | 80 | 90 | 100 | 115 | 130 | 150;
export const REVIEW_CONTENT_SCALES: readonly ReviewContentScale[] = [70, 80, 90, 100, 115, 130, 150] as const;
export type ReviewFontFamily = 'default' | 'sans' | 'serif' | 'mono';
export type ReviewLineHeight = 'compact' | 'normal' | 'relaxed';
export type ReviewTextAlign = 'auto' | 'left' | 'center';
export type CardPaperStyle = 'note' | 'cotton' | 'grid' | 'clean';

export const AVATAR_PRESET_IDS = [
  'book',
  'owl',
  'leaf',
  'spark',
  'cat',
  'mountain',
  'compass',
  'flame',
] as const;

export type AvatarPresetId = (typeof AVATAR_PRESET_IDS)[number];

export type CustomAvatarConfig =
  | { kind: 'initial' }
  | { kind: 'preset'; presetId: AvatarPresetId }
  | { kind: 'image'; dataUrl: string };

export interface PickAvatarImageResult {
  picked: boolean;
  dataUrl?: string;
  canceled?: boolean;
  unsupported?: boolean;
  error?: string;
  errorCode?: 'invalid_type' | 'too_large' | 'decode_failed' | 'read_failed';
}

export interface UserPreferences {
  theme: 'auto' | 'light' | 'dark';
  accentColor: 'indigo' | 'emerald' | 'cyan' | 'rose' | 'amber' | 'teal' | 'violet' | 'slate';
  language: string;
  customNickname: string;
  /** 本地个人头像配置（不随 AnkiWeb 同步）。 */
  customAvatar?: CustomAvatarConfig;
  collapsedDeckIds: string[];
  /** 用户在牌组管理页自定义的牌组同级排序 ID 列表（按 Profile 隔离持久化）。 */
  deckOrderIds?: string[];
  /** 左侧主导航栏是否收起为紧凑图标栏（全局界面偏好）。 */
  sidebarCollapsed?: boolean;
  /** 全局原生沙盒兼容模式开关（默认开启，所有复习卡片统一走原生等价沙盒渲染）。 */
  compatMode?: boolean;
  /** 卡片渲染模式：'native'（原生高保真，默认）或 'minimal'（Studio 极简统一排版）。 */
  cardRenderMode?: 'native' | 'minimal';
  sandboxNoteTypeIds?: string[];
  debugMode?: boolean;
  showShortcutHints?: boolean;
  /** 是否展示主题配套插画与首页问候水印（默认开启）。 */
  showIllustrations?: boolean;
  /** 是否在首页显示学习小贴士（默认开启；设置中关闭后永久隐藏）。 */
  showDashboardTips?: boolean;
  /** 首页学习小贴士「今天不再显示」的日期（YYYY-MM-DD，持久化到 config）。 */
  tipsHiddenOn?: string;
  /** 匿名使用统计开关（默认开启，可关闭）。 */
  analyticsEnabled?: boolean;
  /** 答题按钮布局：'binary'（简洁双按钮，默认）或 'four'（原生四按钮）。 */
  answerButtonMode?: 'binary' | 'four';
  /** 连续制卡：添加后保留窗口、清空正文，保留牌组/卡型/标签。 */
  continuousCardCreation?: boolean;
  /** 学习模式卡片显示正面时是否自动播放正面音频（默认关闭）。 */
  autoPlayFrontAudio?: boolean;
  /** 学习模式翻面显示答案时是否自动播放背面音频；无背面音频时回退播放正面音频（默认开启）。 */
  autoPlayBackAudio?: boolean;
  /** 学习模式卡片舞台宽度档位。 */
  reviewStageWidth?: ReviewStageWidth;
  /** 学习模式卡片内容流式缩放比例（%）。 */
  reviewContentScale?: ReviewContentScale;
  /** 学习模式卡片字体（跨端同步）。 */
  reviewFontFamily?: ReviewFontFamily;
  /** 学习模式卡片行距（跨端同步）。 */
  reviewLineHeight?: ReviewLineHeight;
  /** 学习模式卡片对齐方式（跨端同步）。 */
  reviewTextAlign?: ReviewTextAlign;
  /** 常规学习卡片纸面材质（Track A & 选择题适用，兼容沙盒与禅模式豁免）。 */
  cardPaperStyle?: CardPaperStyle;
  /** 学习模式操作栏位置：'bottom'（底部，默认）或 'side'（右侧栏）。 */
  reviewDockPosition?: ReviewDockPosition;
  /** 学习页面双指滑动手势开关（左右滑评分 / 下拉翻面），默认开启。 */
  reviewSwipeGestures?: boolean;
  /** 翻面后双指左滑对应的评分动作（默认 again）。 */
  reviewSwipeLeftAction?: ReviewSwipeAction;
  /** 翻面后双指右滑对应的评分动作（默认 good）。 */
  reviewSwipeRightAction?: ReviewSwipeAction;
  /** 选择题选项随机打乱（默认开启；"以上皆是/都不对"固定置底）。 */
  mcqShuffleOptions?: boolean;
  /** 卡片音频播放音量（0–100，默认 100）。 */
  cardAudioVolume?: number;
  /** 答题对错轻提示音效开关（默认关闭；禅模式下保持静音）。 */
  reviewFeedbackSound?: boolean;
  /** 学习提示音音量（0–100，默认 60）。 */
  reviewFeedbackSoundVolume?: number;
  /** 评分后显示顶部提示开关（默认开启；禅模式下保持静默）。 */
  showReviewRatingToast?: boolean;
  /** 复习进度条阶段里程碑与伴读小猫轻呼应开关（默认开启；禅模式下保持静默）。 */
  showReviewMilestones?: boolean;
  /** 禅模式音效开关（默认开启）。 */
  zenSoundEnabled?: boolean;
  /** 禅模式音效音量（0–1，默认 0.5）。 */
  zenSfxVolume?: number;
  /** 禅模式背景声景音量（0–1，默认 0.5）。 */
  zenAmbienceVolume?: number;
  /** 禅模式背景声景（silent / rain / wind / warmth）。 */
  zenAmbience?: 'silent' | 'rain' | 'wind' | 'warmth';
  /** AnkiWeb 支持引导弹窗全局持久化状态。 */
  supportPrompt?: SupportPromptState;
  /** 最近一次查看的「新版亮点（What's New）」版本开屏弹窗 ID（全局）。 */
  lastSeenWhatsNewId?: string;
  /** 首次打开新手引导（Onboarding）完成状态（全局：'' / 'pending' / 'legacy' / 'v1'）。 */
  onboardingCompletedId?: string;
  /** 侧边栏常用功能速查按钮的一次性未读红点是否已查看（全局）。 */
  quickGuideSeen?: boolean;
  /** 当前 Profile 是否已见过首页倒计时一次性发现小红点（按 Profile 隔离持久化）。 */
  studyGoalHintSeen?: boolean;
}

export interface SafetyWarning {
  ticketId: string;
  state: 'recovered' | 'partial' | 'orphaned';
  restored: number;
  failed: string[];
  mismatches: string[];
}

export interface DayBoundaryInfo {
  available: boolean;
  schedToday: number;
  dayCutoff: number;
  dayStartSec: number;
  logicalDate: string;
  rolloverHour: number;
  serverNow: number;
}

export interface DayRolloverCheckResult {
  changed: boolean;
  reason: 'rollover' | 'schedule_adjusted' | 'unchanged' | 'unavailable' | string;
  source?: string;
  dayBoundary: DayBoundaryInfo;
  previousSchedToday?: number | null;
  previousDayCutoff?: number | null;
}

export interface StudyGoalDraft {
  id: string;
  title: string;
  targetDate: string;
  deckIds: string[];
  bufferDays: number;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
}

export interface StudyGoalDeckPacing {
  deckId: string;
  deckName: string;
  fullName: string;
  activeTotal: number;
  studiedCount: number;
  unseenNew: number;
  studiedPct: number;
  currentNewPerDay: number;
  suggestedNewPerDay: number;
  daysNeededAtCurrent: number | null;
  projectedShortfall: number;
  status: 'completed' | 'on_track' | 'behind' | 'passed';
  presetId: string;
  presetName: string;
  isPresetShared: boolean;
  sharedDeckNames: string[];
}

export type StudyGoalPacingStatus =
  | 'unbound'
  | 'completed'
  | 'on_track'
  | 'behind'
  | 'sprint'
  | 'passed';

export interface StudyGoalPacing {
  hasBoundDecks: boolean;
  deckCount: number;
  activeTotal: number;
  studiedCount: number;
  unseenNew: number;
  studiedPct: number;
  bufferDays: number;
  effectiveBufferDays: number;
  inSprintBuffer: boolean;
  newCardWindowDays: number;
  vacationOverlapDays: number;
  effectiveStudyDays: number;
  currentNewPerDayTotal: number;
  suggestedNewPerDayTotal: number;
  projectedShortfall: number;
  daysNeededAtCurrent: number | null;
  estimatedFinishDate: string | null;
  reviewDaysBeforeExam: number | null;
  status: StudyGoalPacingStatus;
  decks: StudyGoalDeckPacing[];
}

export interface StudyGoalItem extends StudyGoalDraft {
  daysLeft: number;
  isToday: boolean;
  isPassed: boolean;
  pacing: StudyGoalPacing;
}

export interface StudyGoalsSnapshot {
  logicalDate: string;
  goals: StudyGoalItem[];
}

export interface StartupSyncState {
  inProgress: boolean;
  autoSyncExpected: boolean;
  collectionReady?: boolean;
  completed: boolean;
  completedOk: boolean;
  completedAt: number;
}

export interface UpcomingReviewPeak {
  dayOffset: number;
  targetDate: string;
  count: number;
  avg7d: number;
  dailyLoad: number;
}

export interface DashboardData {
  userName: string;
  profileName?: string;
  greeting: string;
  dateDisplay: string;
  dayBoundary?: DayBoundaryInfo;
  synced: boolean;
  syncedAt?: number;
  startupSync?: StartupSyncState;
  language?: string;
  envInfo?: EnvInfo;
  preferences?: UserPreferences;
  vacation?: VacationState;
  backlog?: BacklogStatus;
  easyDays?: EasyDaysSummary;
  upcomingPeak?: UpcomingReviewPeak | null;
  todayStats: {
    completed: number;
    totalTodayWorkload?: number;
    dailyGoal: number;
    remainingForGoal: number;
    estimatedMinutes: number;
    dueReview: number;
    dueNew: number;
    totalPending: number;
    correctRateToday: number;
  };
  streak: {
    current: number;
    longest: number;
    weekActiveDays: number;
    weekTotalDays: number;
  };
  decks: DeckItem[];
  /** 原生 Anki 当前选中的牌组 ID（`col.decks.current()["id"]`），用于在切回 Studio 时保持同步。 */
  currentDeckId?: string | null;
  heatmap: {
    totalYearReviews: number;
    weekTotalCards: number;
    dailyAverage: number;
    retentionRate: number;
    wowChange: string;
    wowDeltaPct?: number | null;
    cells: HeatmapCell[];
  };
  weeklyRhythm: {
    days: Array<{
      label: string;
      count: number;
      minutes?: number;
      isToday: boolean;
      date: string;
    }>;
    avgSecondsPerCard: number;
    longestSessionMinutes: number;
  };
  advancedStats?: AdvancedStatsData;
  studyGoals?: StudyGoalsSnapshot;
  allTags?: string[];
  safetyWarning?: SafetyWarning | null;
  lastRescueReceipt?: RescueReceipt | null;
  vacationHistory?: VacationHistoryItem[];
  rescueHistory?: RescueReceipt[];
}

export type NativeDialogTarget =
  | 'browser'
  | 'deck_options'
  | 'stats'
  | 'add'
  | 'preferences'
  | 'addons'
  | 'notetypes';

export interface OpenNativeDialogResult {
  opened: boolean;
  target: NativeDialogTarget;
  error?: string;
}

export interface ReviewHistoryEntry {
  id: string;
  date: string;
  remembered: boolean;
  label: string;
}

export interface ReviewCardItem {
  id: string;
  noteId: string;
  notetypeId?: string;
  noteTypeName?: string;
  isCloze?: boolean;
  /** 1-based 原生 Anki 卡序（card.ord + 1），供沙盒挂到 body 的 cardN 类名使用。 */
  cardOrd?: number;
  clozeCardIndex?: number;
  clozeSiblingCount?: number;
  cardType?: 'new' | 'learning' | 'review';
  isPreviewOnly?: boolean;
  deckId: string;
  deckName: string;
  fullDeckName: string;
  front: string;
  reading: string;
  meaning: string;
  etymology: string;
  example: string;
  extraHint: string;
  frontHtml: string;
  frontAnswerHtml?: string;
  backHtml: string;
  replaceFrontOnFlip?: boolean;
  sandboxFrontHtml?: string;
  sandboxBackHtml?: string;
  sandboxCss?: string;
  /** 从卡型 CSS 中抽出的头部脚本（如 `</style><script>...</script><style>` 注入的 CryptoJS），在沙盒 `<head>` 先于正文执行。 */
  sandboxHeadHtml?: string;
  /** 卡型 `@font-face` 声明对应的本地字体描述符（按需经 `get_sandbox_font_data` 拉取一次并在父页面缓存注入 `FontFace`）。 */
  sandboxFonts?: SandboxFontSpec[];
  /** 本地 HTTP 媒体服务根地址（用于沙盒内动态相对脚本路径改写）。 */
  sandboxMediaBaseUrl?: string;
  /** 按需预载的本地媒体脚本 URL 列表（如 jQuery 模板使用的 _jquery.min.js）。 */
  sandboxPreloadScripts?: string[];
  /** 模板脚本依赖配套全局或纯脚本渲染（如 gData / Image Occlusion / Enhanced Cloze）：后端自动标记，前端无需手动开兼容模式。 */
  needsSandbox?: boolean;
  audioFiles?: string[];
  frontAudioFiles?: string[];
  backAudioFiles?: string[];
  sandboxQuestionAudioFiles?: string[];
  sandboxAnswerAudioFiles?: string[];
  fields: Record<string, string>;
  fieldOrder?: string[];
  tags: string[];
  reps: number;
  /** Raw `cards.reps` from SQLite (for optimistic concurrency; distinct from revlog display count). */
  cardReps?: number;
  cardMod?: number;
  lapses: number;
  intervalDays: number;
  stability: number;
  difficulty: number;
  lastReviewText: string;
  suspended: boolean;
  buried?: boolean;
  flags: number;
  predictions: {
    again: string;
    hard: string;
    good: string;
    easy: string;
  };
  history: ReviewHistoryEntry[];
  /** 选择题结构化元数据（单选/多选模板由 Track A 原生交互组件渲染）。 */
  mcq?: McqCardData;
  /** 后端高置信度提示：当前 Track A 卡片包含脚本/交互元素或渲染为空，建议切兼容沙盒。 */
  compatSuggested?: boolean;
  compatSuggestReason?: 'script' | 'interactive' | 'empty_render' | '';
}

export interface McqOptionItem {
  index: number;
  html: string;
  plain: string;
  anchorLast: boolean;
}

export interface McqCardData {
  mode: 'single' | 'multiple';
  questionHtml: string;
  options: McqOptionItem[];
  correctIndices: number[];
  explanationHtml: string;
}

export interface SandboxFontSpec {
  family: string;
  file: string;
  style?: string;
  weight?: string;
  stretch?: string;
  unicodeRange?: string;
}

export interface CardSandboxPreviewData {
  available?: boolean;
  cardId?: string;
  cardOrd?: number;
  sandboxFrontHtml?: string;
  sandboxBackHtml?: string;
  sandboxBackOnlyHtml?: string;
  sandboxCss?: string;
  sandboxHeadHtml?: string;
  sandboxFonts?: SandboxFontSpec[];
  sandboxMediaBaseUrl?: string;
  sandboxPreloadScripts?: string[];
  audioFiles?: string[];
  frontAudioFiles?: string[];
  backAudioFiles?: string[];
  sandboxQuestionAudioFiles?: string[];
  sandboxAnswerAudioFiles?: string[];
}

export type LibrarySortOption =
  | 'default'
  | 'due_asc'
  | 'lapses_desc'
  | 'ivl_asc'
  | 'ivl_desc'
  | 'stability_asc'
  | 'front_asc'
  | 'newest';

export interface LibraryFacetCounts {
  statusCounts: Record<string, number>;
  difficultyCounts: Record<string, number>;
  flagCounts: Record<string, number>;
  tagCounts: Record<string, number>;
  tagAllCount: number;
  deckCounts?: Record<string, number>;
  deckAllCount?: number;
}

export interface SelectFilteredCardIdsResponse {
  cardIds: string[];
  expandedCardIds?: string[];
  total: number;
  expandedTotal?: number;
}

export interface LibraryCardSibling {
  id: string;
  ord: number;
  label: string;
  status: 'due' | 'new' | 'suspended' | 'review' | 'buried' | 'completed';
  suspended: boolean;
  buried?: boolean;
  dueText: string;
  mastery: number;
  reps: number;
  lapses?: number;
  intervalDays: number;
  isCloze?: boolean;
}

export interface LibraryCardItem {
  id: string;
  noteId: string;
  /** 卡型 id：用来在 cardStyles 里挑对应的模板样式表（旧后端可能缺省）。 */
  notetypeId?: string;
  noteTypeName?: string;
  isCloze?: boolean;
  siblingCardIds?: string[];
  siblingCount?: number;
  siblingCards?: LibraryCardSibling[];
  deckId: string;
  deckName: string;
  fullDeckName?: string;
  front: string;
  back: string;
  frontHtml?: string;
  backHtml?: string;
  /** 翻面时是否整页替换正面（与复习界面同源；Cloze / IO 恒为 false）。 */
  replaceFrontOnFlip?: boolean;
  audioFiles?: string[];
  frontAudioFiles?: string[];
  backAudioFiles?: string[];
  fields?: Record<string, string>;
  fieldOrder?: string[];
  reading?: string;
  etymology?: string;
  example?: string;
  extraHint?: string;
  tags: string[];
  mastery: number;
  stability: number;
  difficultyLevel: 'high' | 'medium' | 'low';
  dueText: string;
  dueRaw?: number;
  status: 'due' | 'new' | 'suspended' | 'review' | 'buried' | 'completed';
  ratedToday?: boolean;
  suspended: boolean;
  buried?: boolean;
  flags?: number;
  reps: number;
  lapses?: number;
  intervalDays: number;
  lastReviewText?: string;
  nextReviewText?: string;
}

export interface CardDebugAnomaly {
  code: string;
  message: string;
}

export interface CardDebugInfoResponse {
  available: boolean;
  reason?: string;
  error?: string;
  cardId?: string;
  cardInfo?: {
    id: string;
    nid: string;
    did: string;
    ord: number;
    type: number;
    queue: number;
    ivl: number;
    due: number;
    reps: number;
    lapses: number;
    flags: number;
    data?: string;
  };
  noteInfo?: {
    id: string;
    mid: string;
    tags: string[];
    rawFields: Record<string, string>;
  };
  noteTypeInfo?: {
    id: string;
    name: string;
    modelType: number | null;
    modelTypeLabel: string;
    css: string;
    fieldNames: string[];
    templateCount: number;
    activeOrd: number;
    activeTemplate: {
      name: string;
      qfmt: string;
      afmt: string;
    };
    allTemplateNames: string[];
    templateDetectionFlags?: {
      needsScriptShim: boolean;
      hasScriptTag: boolean;
      hasGData: boolean;
      hasImageOcclusionKeyword: boolean;
    };
  };
  nativeRender?: {
    questionHtml: string;
    answerHtml: string;
    error?: string | null;
  };
  clozeAndCharDiagnostics?: {
    anomalies: CardDebugAnomaly[];
    validClozeFields: string[];
    brokenClozeCandidates: Array<{ field: string; index: number; snippet: string }>;
    htmlInsideClozeFields: string[];
    invisibleChars: Array<{ field: string; index: number; codepoint: string; context: string }>;
    qfmtHasClozeFilter: boolean;
    afmtHasClozeFilter: boolean;
  };
  runtime?: {
    envInfo?: EnvInfo;
    pythonVersion?: string;
    osDetail?: string;
    qtVersion?: string;
    patchHealth?: Record<string, unknown>;
    configSnapshot?: Record<string, unknown>;
  };
}

export interface CallAnkiOptions {
  /** Override bridge IPC timeout in ms; pass `0` or `null` to disable timeout for interactive dialogs. */
  timeoutMs?: number | null;
}

/** Actions that open modal native OS dialogs or run long collection scans where execution can exceed 8s. */
const NO_TIMEOUT_ACTIONS = new Set([
  'pick_avatar_image',
  'trigger_native_import',
  'trigger_native_export',
  'run_maintenance',
  'set_vacation',
  'end_vacation',
  'cancel_vacation',
  'restore_vacation_limits',
  'rescue_backlog',
  'undo_rescue',
  'save_share_card_png',
  'export_ai_card_skill',
  'open_native_dialog',
]);

export function isAnkiNativeEnv(): boolean {
  return typeof window !== 'undefined' && typeof (window as any).pycmd === 'function';
}

export async function callAnki<T = any>(
  action: string,
  data: Record<string, any> = {},
  options: CallAnkiOptions = {}
): Promise<T> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ action, data });
    const command = `modern_anki:${payload}`;

    if (typeof window !== 'undefined' && typeof (window as any).pycmd === 'function') {
      let isSettled = false;
      const disableTimeout =
        options.timeoutMs === 0 ||
        options.timeoutMs === null ||
        (options.timeoutMs === undefined && NO_TIMEOUT_ACTIONS.has(action));
      const timeoutMs = disableTimeout ? null : (options.timeoutMs ?? 8000);
      const timer =
        timeoutMs !== null
          ? setTimeout(() => {
              if (!isSettled) {
                isSettled = true;
                // Resolving with {} made every caller treat a dead bridge as a valid
                // response; reject instead so catch blocks and success checks work.
                reject(new Error(`Anki bridge '${action}' timed out after ${timeoutMs}ms`));
              }
            }, timeoutMs)
          : null;

      (window as any).pycmd(command, (rawRes: string) => {
        if (isSettled) return;
        isSettled = true;
        if (timer !== null) clearTimeout(timer);
        try {
          if (!rawRes) {
            reject(new Error(`Anki bridge '${action}' returned an empty response`));
            return;
          }
          const res: BridgeResponse<T> = JSON.parse(rawRes);
          if (res.status === 'success') {
            resolve(res.data as T);
          } else {
            reject(new Error(res.message || 'Anki bridge error'));
          }
        } catch (err) {
          reject(err);
        }
      });
    } else {
      resolve(null as unknown as T);
    }
  });
}

export type NativeHapticPattern = 'alignment' | 'generic' | 'level_change' | 'firm' | 'strong';

/**
 * Fires a subtle native macOS Taptic Engine pulse (no-op on Web / Linux / Windows).
 * Silently swallows bridge errors so gesture responsiveness is never impacted.
 */
export function triggerNativeHaptic(pattern: NativeHapticPattern = 'alignment'): void {
  if (!isAnkiNativeEnv()) return;
  callAnki('trigger_haptic', { pattern }).catch(() => {
    // Graceful no-op when host bridge lacks haptic support
  });
}
