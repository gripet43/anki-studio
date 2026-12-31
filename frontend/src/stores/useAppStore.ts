// ============================================================================
// Anki Studio — Global State Store (100% Real Anki Collection Driven)
// Implements all 14 audit bug fixes, 9 UX enhancements (semantic sync timestamp,
// SettingsModal, developer-only DesignSystemView, etc.), dynamic daily workload,
// Deck Options & FSRS Presets, 7-Color Flags, Custom Study / Mistake Drills,
// i18n language & OS platform adaptation, and two-way Anki lifecycle listeners.
// ============================================================================

import { useSyncExternalStore } from 'react';
import {
  AdvancedStatsData,
  AVATAR_PRESET_IDS,
  AvatarPresetId,
  callAnki,
  CardFlagColor,
  CardPaperStyle,
  CustomAvatarConfig,
  CustomStudyBreakdown,
  CustomStudyLibraryFilter,
  CustomStudyParams,
  DashboardData,
  DayBoundaryInfo,
  DayRolloverCheckResult,
  DeckItem,
  DeckOptionsData,
  EnvInfo,
  isAnkiNativeEnv,
  LibraryCardItem,
  LibraryFacetCounts,
  SelectFilteredCardIdsResponse,
  LibrarySortOption,
  NativeDialogTarget,
  OpenNativeDialogResult,
  PickAvatarImageResult,
  RescueReceipt,
  REVIEW_CONTENT_SCALES,
  ReviewCardItem,
  ReviewContentScale,
  ReviewDockPosition,
  ReviewFontFamily,
  ReviewLineHeight,
  ReviewStageWidth,
  ReviewSwipeAction,
  ReviewTextAlign,
  StudyGoalDeckPacing,
  StudyGoalDraft,
  StudyGoalItem,
  StudyGoalPacing,
  StatsPeriod,
  StudyGoalPacingStatus,
  StudyGoalsSnapshot,
  SupportPromptState,
  SupportPromptStatus,
  UserPreferences,
} from '../bridge/pycmd';

import {
  DEFAULT_SWIPE_LEFT_ACTION,
  DEFAULT_SWIPE_RIGHT_ACTION,
  normalizeReviewSwipeAction,
} from '../utils/reviewSwipeGesture';
import { normalizeCardPaperStyle } from '../utils/cardPaperStyle';
import {
  ActiveGuideTour,
  GUIDE_TOURS,
  GuidePrepareAction,
  REVIEWER_HINT_TOURS,
  ReviewerHintId,
} from '../utils/guideTours';
import {
  computeOfflineStudyGoalsSnapshot,
  resolveLocalLogicalDate,
} from '../utils/studyGoals';

export { AVATAR_PRESET_IDS };
export type {
  AvatarPresetId,
  CardFlagColor,
  CardPaperStyle,
  CustomAvatarConfig,
  CustomStudyBreakdown,
  CustomStudyLibraryFilter,
  CustomStudyParams,
  DeckOptionsData,
  LibraryCardItem,
  LibraryFacetCounts,
  SelectFilteredCardIdsResponse,
  LibrarySortOption,
  RescueReceipt,
  ReviewCardItem,
  ReviewContentScale,
  ReviewDockPosition,
  ReviewFontFamily,
  ReviewLineHeight,
  ReviewStageWidth,
  ReviewSwipeAction,
  ReviewTextAlign,
  StudyGoalDeckPacing,
  StudyGoalDraft,
  StudyGoalItem,
  StudyGoalPacing,
  StudyGoalPacingStatus,
  StudyGoalsSnapshot,
  SupportPromptState,
  SupportPromptStatus,
};
import {
  AvatarImageError,
  type CropAvatarOptions,
  cropImageToSquareAvatarDataUrl,
  DEFAULT_CUSTOM_AVATAR,
  normalizeCustomAvatarConfig,
} from '../utils/avatarImage';
import {
  applySupportPromptOutcome,
  DEFAULT_SUPPORT_PROMPT_STATE,
  isSupportPromptTerminal,
  normalizeSupportPromptState,
  recordSupportPromptActivity,
  SUPPORT_PROMPT_MIN_SESSION_ACCURACY,
  type SupportPromptOutcome,
  type SupportPromptTriggerSource,
} from '../utils/supportPrompt';
import {
  CURRENT_WHATS_NEW_ID,
  normalizeWhatsNewId,
} from '../utils/whatsNew';
import {
  CURRENT_ONBOARDING_ID,
  detectBootOnboardingPending,
  isOnboardingCompleted,
  normalizeOnboardingId,
  ONBOARDING_PENDING_ID,
} from '../utils/onboarding';
import type { QuickGuideActionId, QuickGuideCategoryId } from '../utils/quickGuide';
import { EMPTY_ADVANCED_STATS, EMPTY_DASHBOARD } from '../data/mockData';
import {
  detectBrowserLanguage,
  detectOSPlatform,
  formatRelativeSyncLabel,
  formatShortcut,
  LanguageOption,
  ResolvedLanguage,
  resolveLanguage,
  translate,
} from '../i18n/translations';
import { renderMathAndRichHtml } from '../utils/mathRenderer';
import {
  AccentColor,
  defaultShowIllustrationsForAccent,
  detectSystemDark,
  normalizeThemeMode,
  ThemeMode,
} from '../utils/themeTokens';
import {
  resolveAudioFilesToPlay,
  resolveAutoPlayAudioFiles,
  resolveManualPlayAudioFiles,
} from '../utils/reviewAudio';
import {
  playMcqCorrectChime,
  playMcqWrongTone,
  playReviewCompleteFanfare,
  preloadReviewFeedbackSounds,
  setReviewFeedbackAudioVolume,
} from '../utils/reviewFeedbackAudio';
import {
  playZenCompleteBell,
  playZenEnterBell,
  playZenPaperTouch,
  setZenAmbienceDucked,
  setZenAmbienceScene,
  setZenAmbienceVolume,
  setZenSfxVolume,
  stopZenAmbience,
} from '../utils/zenAudio';
import { runZenViewTransition } from '../utils/viewTransition';
import type { ZenAmbienceScene } from '../utils/zenMode';
import {
  applyDeckOrder,
  type DropPosition,
  moveSiblingDeckByStep,
  normalizeDeckOrderIds,
  reorderSiblingDecks,
  sortDecksDefault,
} from '../utils/deckOrder';
import {
  normalizeSelectedCardIds,
  selectVisibleCardIds,
  toggleSelectAllVisible,
} from '../utils/librarySelection';

export type NavTab = 'dashboard' | 'library' | 'stats' | 'decks' | 'design-system';
export type { AccentColor, ThemeMode };
export type LibraryViewMode = 'gallery' | 'table';
export type FlagFilterValue = 'all' | 'flagged' | '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7';

export const REVIEW_SNOOZE_DURATION_MS = 30 * 60 * 1000;

export interface CustomStudyLibraryContext {
  mode: 'selection' | 'filter';
  cardIds?: string[];
  selectedNoteCount?: number;
  libraryFilter?: CustomStudyLibraryFilter;
  filterSummaryChips?: string[];
  estimatedCount?: number;
}

export interface SnoozedCardEntry {
  card: ReviewCardItem;
  snoozedAtMs: number;
  dueAtMs: number;
  scopeDeckId: string;
  scopedSessionId: string | null;
  isPreviewOnly: boolean;
}

export interface UndoSnapshot {
  cardIndex: number;
  deckCardIndex?: number;
  card: ReviewCardItem;
  previousQueue: ReviewCardItem[];
  previousDecks: DeckItem[];
  previousTodayStats: DashboardData['todayStats'];
  previousStreak?: DashboardData['streak'];
  sessionStudied: number;
  sessionUniqueCardIds?: string[];
  sessionNativeRemainingCount?: number | null;
  sessionCorrect: number;
  sessionTotalTimeMs: number;
  wasSessionComplete: boolean;
  dayKey?: number | null;
  wasFlipped?: boolean;
  nativeUndoable?: boolean;
  previousSnoozedCards?: Record<string, SnoozedCardEntry>;
  previousLibraryCards?: LibraryCardItem[];
  previousLibraryTotalCount?: number;
  previousLibraryFilteredCount?: number;
}

export interface PendingDayRolloverInfo {
  fromSchedToday: number;
  toSchedToday: number;
  logicalDate: string;
  detectedAtMs: number;
  source?: string;
}

export interface AppState {
  isLoading: boolean;
  /** Bumps on Anki profile switch so reused WebViews remount local component state. */
  profileGeneration: number;

  // Navigation & Overlays
  activeTab: NavTab;
  inReviewMode: boolean;
  isSessionComplete: boolean;
  reviewLoading: boolean;
  reviewLoadError: string | null;
  isPreviewSession: boolean;
  /** 本次复习会话的范围：具体 deckId 或 'all'（首页「开始今日学习」）。 */
  reviewScopeDeckId: string;
  activeDeckId: string | null;
  cmdKOpen: boolean;
  quickAddOpen: boolean;
  editingCardData: ReviewCardItem | LibraryCardItem | null;
  settingsOpen: boolean;
  settingsInitialTab?:
    | 'appearance'
    | 'answer'
    | 'shortcuts'
    | 'sync'
    | 'maintenance'
    | 'native'
    | 'about';
  vacationModalOpen: boolean;
  vacationModalTab: 'status' | 'history';
  vacationProgress: {
    action: string;
    stage: string;
    processed: number;
    total: number;
  } | null;
  icuModalOpen: boolean;
  icuModalTab: 'rescue' | 'history';
  rescueModalOpen: boolean;
  receiptModalOpen: boolean;
  currentRescueReceipt: RescueReceipt | null;
  customStudyModalOpen: boolean;
  customStudyInitialPreset: CustomStudyParams['preset'];
  customStudyInitialDeckId: string | null;
  customStudyInitialDays: number | null;
  customStudyLibraryContext: CustomStudyLibraryContext | null;
  /** 若本次复习来自自定义学习（选卡/筛选/专题），限定学习步回流与暂缓池匹配的卡片 ID 集合；普通牌组复习为 null。 */
  scopedSessionCardIds: string[] | null;
  /** Profile 级 30 分钟跳过暂缓池：零数据库写入、跨切卡与续取队列保持冷却，到期自动复现。 */
  snoozedCards: Record<string, SnoozedCardEntry>;
  supportPromptModalOpen: boolean;
  supportPromptModalTestMode: boolean;
  supportPromptModalSource: SupportPromptTriggerSource;
  supportPromptTaskCompleted: boolean;
  whatsNewModalOpen: boolean;
  whatsNewManualOpen: boolean;
  whatsNewHydrated: boolean;
  whatsNewShownThisSession: boolean;
  onboardingModalOpen: boolean;
  onboardingManualOpen: boolean;
  onboardingHydrated: boolean;
  onboardingShownThisSession: boolean;
  quickGuideOpen: boolean;
  quickGuideInitialTab: QuickGuideCategoryId;
  quickGuideHighlightItemId: string | null;
  activeGuideTour: ActiveGuideTour | null;
  pendingReviewerHints: ReviewerHintId[];
  studyGoalsModalOpen: boolean;
  studyGoalsModalMode: 'overview' | 'create' | 'edit';
  studyGoalsInitialGoalId: string | null;
  pendingDeckOptionsId: string | null;
  inspectorOpen: boolean;
  scratchpadOpen: boolean;
  debugModeUnlocked: boolean;
  /** 会话级极简禅模式（不持久化跨重启）：仅保留极简首页与纯净学习页。 */
  zenMode: boolean;
  /** 进入禅模式前所在的主工作台页签，退出时还原。 */
  zenReturnTab: NavTab;
  /** 是否在普通复习中途直接切换进入禅模式；若为 true，复习未完成时退出禅模式将无缝落回当前卡片的普通复习页。 */
  zenEnteredFromReview: boolean;
  /** 禅模式音效开关（燃香/颂钵/法鼓/微纸触感，默认开启，独立于环境声景）。 */
  zenSoundEnabled: boolean;
  /** 禅模式音效音量（0–1，默认 0.5 即 50%）。 */
  zenSfxVolume: number;
  /** 禅模式环境声景音量（0–1，默认 0.5 即 50%）。 */
  zenAmbienceVolume: number;
  /** 禅模式可选环境声景底床（严格默认 'silent' 静默；可一键切至檐雨/松风/暖寂）。 */
  zenAmbience: ZenAmbienceScene;
  /** 「露地」一息入禅结界过渡是否展示中（可随时点击/按键跳过，减弱动效自动跳过）。 */
  zenThresholdVisible: boolean;
  /** 焚香结界是否正在淡出交接至禅首页（用于延迟唤醒背景香炉 Canvas，避免进入瞬间双 Retina 画布并发）。 */
  zenThresholdExiting: boolean;

  // Cloud Sync State (Entire Main Interface Scope)
  syncing: boolean;
  isInitialSyncing: boolean;
  syncJustFinished: boolean;
  /** Only true after an explicit manual sync finishes, so passive startup auto-sync never replays card entrance animations. */
  syncRevealCards: boolean;
  lastSyncedTimestamp: number;
  lastSyncedText: string;

  // Theme, i18n, Nickname & Platform
  theme: ThemeMode;
  systemDark: boolean;
  accentColor: AccentColor;
  languagePref: LanguageOption;
  resolvedLang: ResolvedLanguage;
  customNickname: string;
  customAvatar: CustomAvatarConfig;
  showShortcutHints: boolean;
  /** 是否展示主题配套插画（默认开启）。 */
  showIllustrations: boolean;
  /** 连续制卡：添加后保留窗口并清空正文，保留牌组/卡型/标签。 */
  continuousCardCreation: boolean;
  /** 首页牌组标题旁是否显示学习小贴士（默认开启；设置中关闭后永久隐藏）。 */
  showDashboardTips: boolean;
  /** 首页牌组标题旁的学习小贴士「今天不再显示」日期（YYYY-MM-DD）。 */
  tipsHiddenOn: string;
  /** 匿名使用统计开关（只上报匿名计数，不含卡片内容）。 */
  analyticsEnabled: boolean;
  /** 答题按钮布局：二选一（默认）或原生四按钮。 */
  answerButtonMode: 'binary' | 'four';
  /** 显示卡片正面时自动播放正面音频（默认关闭）。 */
  autoPlayFrontAudio: boolean;
  /** 翻面显示答案时自动播放背面音频；无背面音频时回退播一遍正面音频（默认开启）。 */
  autoPlayBackAudio: boolean;
  /** 学习模式卡片舞台宽度档位。 */
  reviewStageWidth: ReviewStageWidth;
  /** 学习模式卡片内容流式缩放比例（%）。 */
  reviewContentScale: ReviewContentScale;
  /** 学习模式卡片字体（跨端同步）。 */
  reviewFontFamily: ReviewFontFamily;
  /** 学习模式卡片行距（跨端同步）。 */
  reviewLineHeight: ReviewLineHeight;
  /** 学习模式卡片对齐方式（跨端同步）。 */
  reviewTextAlign: ReviewTextAlign;
  /** 常规学习卡片纸面材质（Track A & 选择题适用）。 */
  cardPaperStyle: CardPaperStyle;
  /** 学习模式操作栏位置（bottom | side）。 */
  reviewDockPosition: ReviewDockPosition;
  /** 学习页面双指滑动快捷手势开关（默认开启）。 */
  reviewSwipeGestures: boolean;
  /** 翻面后双指左滑对应的评分动作（默认 again）。 */
  reviewSwipeLeftAction: ReviewSwipeAction;
  /** 翻面后双指右滑对应的评分动作（默认 good）。 */
  reviewSwipeRightAction: ReviewSwipeAction;
  /** 选择题选项随机排序（默认开启；"以上皆是/都不对"固定置底）。 */
  mcqShuffleOptions: boolean;
  /** 卡片朗读音频音量（0–100，默认 100）。 */
  cardAudioVolume: number;
  /** 答题对错提示音（默认关闭；禅模式下静音）。 */
  reviewFeedbackSound: boolean;
  /** 学习提示音音量（0–100，默认 60）。 */
  reviewFeedbackSoundVolume: number;
  /** 评分后显示顶部提示（默认开启；禅模式下静默）。 */
  showReviewRatingToast: boolean;
  /** 复习进度条阶段里程碑与伴读小猫轻呼应（默认开启；禅模式下静默）。 */
  showReviewMilestones: boolean;
  /** AnkiWeb 支持引导弹窗全局持久化状态。 */
  supportPrompt: SupportPromptState;
  /** 最近一次查看的新版亮点弹窗 ID（全局持久化）。 */
  lastSeenWhatsNewId: string;
  /** 首次打开新手引导完成状态（全局持久化：'' / 'pending' / 'legacy' / 'v1'）。 */
  onboardingCompletedId: string;
  /** 侧边栏常用功能速查按钮的一次性未读红点是否已查看（默认 true 避免未水合前闪烁）。 */
  quickGuideSeen: boolean;
  /** 当前 Profile 是否已见过首页倒计时一次性发现小红点（默认 true 避免未水合前闪烁）。 */
  studyGoalHintSeen: boolean;
  envInfo: EnvInfo;

  // Dashboard, Decks & Statistics
  dashboard: DashboardData;
  dayBoundary: DayBoundaryInfo | null;
  pendingDayRollover: PendingDayRolloverInfo | null;
  reviewSessionDayKey: number | null;
  decks: DeckItem[];
  advancedStats: AdvancedStatsData;
  statsDeckId: string;
  statsPeriod: StatsPeriod;
  statsFocusSection: 'forecast' | null;
  statsLoading: boolean;
  showAllDashboardDecks: boolean;
  collapsedDeckIds: string[];
  /** 用户在牌组管理页自定义的牌组同级排序 ID 列表（按 Profile 隔离持久化）。 */
  deckOrderIds: string[];
  /** 左侧主导航栏是否收起为紧凑图标栏（72px）。 */
  sidebarCollapsed: boolean;
  /** 全局原生沙盒兼容模式开关（开启后所有复习卡片统一走沙盒兼容渲染）。 */
  compatMode: boolean;
  sandboxNoteTypeIds: string[];

  // Reviewer & Real Timing
  reviewQueue: ReviewCardItem[];
  currentCardIndex: number;
  /** 确定性卡片纸堆槽位递增索引（推进 +1、撤销恢复、新会话归零）。 */
  deckCardIndex: number;
  isCardFlipped: boolean;
  cardShownAtMs: number;
  sessionTotalTimeMs: number;
  revealedHintsCount: number;
  optionKeyHeld: boolean;
  sessionStudiedCount: number;
  sessionUniqueCardIds: string[];
  sessionNativeRemainingCount: number | null;
  sessionCorrectCount: number;
  /** 每次开启新复习会话时单调递增（撤销不递增），用于里程碑高水位去重隔离。 */
  reviewSessionEpoch: number;
  undoStack: UndoSnapshot[];
  playingAudioFile: string | null;

  // Inline Editor State
  inlineEditing: boolean;
  editingField: string | null;
  slashMenuOpen: boolean;
  lastSavedTimestamp: string;

  // Global Search Cmd+K
  cmdKQuery: string;
  cmdKSelectedIndex: number;
  cmdKResults: LibraryCardItem[];
  cmdKTotalCount: number;
  /** notetypeId → 作用域化模板 CSS（背面：已揭开模板隐藏内容）。 */
  cmdKCardStyles: Record<string, string>;
  /** notetypeId → 正面专用模板 CSS（保留模板 display:none，不提前揭底）。 */
  cmdKFrontCardStyles: Record<string, string>;
  cmdKSearching: boolean;

  // Card Library & Faceted Filters + Backend Pagination
  libraryCards: LibraryCardItem[];
  /** notetypeId → 作用域化模板 CSS（背面：已揭开模板隐藏内容）。 */
  libraryCardStyles: Record<string, string>;
  /** notetypeId → 正面专用模板 CSS（保留模板 display:none）。 */
  libraryFrontCardStyles: Record<string, string>;
  libraryTotalCount: number;
  libraryFilteredCount: number;
  libraryFacetCounts: LibraryFacetCounts | null;
  libraryHasMoreFromBackend: boolean;
  libraryAllTags: string[];
  libraryLoaded: boolean;
  libraryStale: boolean;
  librarySearching: boolean;
  libraryLoadingMore: boolean;
  libraryViewMode: LibraryViewMode;
  librarySearchQuery: string;
  libraryVisibleCount: number;
  filterStatus: 'all' | 'due' | 'new' | 'suspended' | 'review' | 'buried' | 'completed';
  filterDifficulty: 'all' | 'high' | 'medium' | 'low';
  filterFlag: FlagFilterValue;
  filterTag: string;
  filterDeckId: string;
  librarySortBy: LibrarySortOption;
  selectedCardIds: string[];
  /** 是否已全选当前筛选条件下的全部匹配卡片（含未加载分页）。 */
  libraryAllFilteredSelected: boolean;
  /** 正在向后端拉取当前筛选条件的全部卡片 ID。 */
  librarySelectingAllMatching: boolean;
  /** 跨页全选时后端返回的完整展开子卡 ID（用于自定义学习不漏掉未加载页的同笔记子卡）。 */
  libraryExpandedSelectedCardIds: string[] | null;
  /** 卡片库「多选模式」：开启后才显示勾选框，默认关闭。 */
  librarySelectionMode: boolean;
  /** 从首页/牌组页「自定义学习」一键跳转卡片库挑卡时的轻量引导态。 */
  libraryCustomStudyPickMode: boolean;

  // Toast Notification
  toastMessage: string | null;
}

function detectBootAccent(): AccentColor {
  try {
    const qs = typeof window !== 'undefined' ? window.location?.search || '' : '';
    const m = /(?:^|[?&])accent=(indigo|emerald|cyan|rose|amber|teal|violet|slate)(?:&|$)/.exec(qs);
    if (m) return m[1] as AccentColor;
  } catch {}
  return 'indigo';
}

function detectBootTheme(): ThemeMode {
  try {
    const qs = typeof window !== 'undefined' ? window.location?.search || '' : '';
    const m = /(?:^|[?&])theme=(auto|light|dark)(?:&|$)/.exec(qs);
    if (m) return m[1] as ThemeMode;
  } catch {}
  return 'auto';
}

const initialPlatform = detectOSPlatform();
const initialLang = detectBrowserLanguage();
const initialBootOnboarding = detectBootOnboardingPending();
const initialBootAccent = detectBootAccent();
const initialBootTheme = detectBootTheme();

export const DEFAULT_LIBRARY_SORT: LibrarySortOption = 'newest';
export const LIBRARY_VISIBLE_STEP = 24;
export const LIBRARY_PAGE_SIZE = 48;
export const REVIEW_INITIAL_BATCH_SIZE = 8;
export const REVIEW_HYDRATE_CHUNK_SIZE = 25;
/** Heavy custom-template decks can take >8s to serialize 100 cards synchronously on Windows. */
export const REVIEW_QUEUE_TIMEOUT_MS = 30000;

/** Build a fresh default Library state slice (used for initial load & profile switches). */
export function createEmptyLibraryState() {
  return {
    libraryCards: [] as LibraryCardItem[],
    libraryCardStyles: {} as Record<string, string>,
    libraryFrontCardStyles: {} as Record<string, string>,
    libraryTotalCount: 0,
    libraryFilteredCount: 0,
    libraryFacetCounts: null as LibraryFacetCounts | null,
    libraryHasMoreFromBackend: false,
    libraryAllTags: [] as string[],
    libraryLoaded: false,
    libraryStale: false,
    librarySearching: false,
    libraryLoadingMore: false,
    librarySearchQuery: '',
    libraryVisibleCount: LIBRARY_VISIBLE_STEP,
    filterStatus: 'all' as AppState['filterStatus'],
    filterDifficulty: 'all' as AppState['filterDifficulty'],
    filterFlag: 'all' as FlagFilterValue,
    filterTag: 'all',
    filterDeckId: 'all',
    librarySortBy: DEFAULT_LIBRARY_SORT,
    selectedCardIds: [] as string[],
    libraryAllFilteredSelected: false,
    librarySelectingAllMatching: false,
    libraryExpandedSelectedCardIds: null as string[] | null,
    librarySelectionMode: false,
    libraryCustomStudyPickMode: false,
  };
}

const initialState: AppState = {
  isLoading: true,
  profileGeneration: 0,

  activeTab: 'dashboard',
  inReviewMode: false,
  isSessionComplete: false,
  reviewLoading: false,
  reviewLoadError: null,
  isPreviewSession: false,
  reviewScopeDeckId: '',
  activeDeckId: null,
  cmdKOpen: false,
  quickAddOpen: false,
  editingCardData: null,
  settingsOpen: false,
  settingsInitialTab: 'appearance',
  vacationModalOpen: false,
  vacationModalTab: 'status',
  vacationProgress: null,
  icuModalOpen: false,
  icuModalTab: 'rescue',
  rescueModalOpen: false,
  receiptModalOpen: false,
  currentRescueReceipt: null,
  customStudyModalOpen: false,
  customStudyInitialPreset: 'mistakes',
  customStudyInitialDeckId: null,
  customStudyInitialDays: null,
  customStudyLibraryContext: null,
  scopedSessionCardIds: null,
  snoozedCards: {},
  supportPromptModalOpen: false,
  supportPromptModalTestMode: false,
  supportPromptModalSource: 'review',
  supportPromptTaskCompleted: false,
  whatsNewModalOpen: false,
  whatsNewManualOpen: false,
  whatsNewHydrated: false,
  whatsNewShownThisSession: false,
  onboardingModalOpen: initialBootOnboarding,
  onboardingManualOpen: false,
  onboardingHydrated: false,
  onboardingShownThisSession: initialBootOnboarding,
  quickGuideOpen: false,
  quickGuideInitialTab: 'review',
  quickGuideHighlightItemId: null,
  activeGuideTour: null,
  pendingReviewerHints: [],
  studyGoalsModalOpen: false,
  studyGoalsModalMode: 'overview',
  studyGoalsInitialGoalId: null,
  pendingDeckOptionsId: null,
  inspectorOpen: false,
  scratchpadOpen: false,
  debugModeUnlocked: false,
  zenMode: false,
  zenReturnTab: 'dashboard',
  zenEnteredFromReview: false,
  zenSoundEnabled: true,
  zenSfxVolume: 0.5,
  zenAmbienceVolume: 0.5,
  zenAmbience: 'silent',
  zenThresholdVisible: false,
  zenThresholdExiting: false,

  syncing: false,
  isInitialSyncing: true,
  syncJustFinished: false,
  syncRevealCards: false,
  lastSyncedTimestamp: Date.now(),
  lastSyncedText: translate(initialLang, 'syncing'),

  theme: initialBootTheme,
  systemDark: detectSystemDark(),
  accentColor: initialBootAccent,
  languagePref: 'auto',
  resolvedLang: initialLang,
  customNickname: '',
  customAvatar: DEFAULT_CUSTOM_AVATAR,
  showShortcutHints: false,
  showIllustrations: true,
  continuousCardCreation: false,
  showDashboardTips: true,
  tipsHiddenOn: '',
  analyticsEnabled: true,
  answerButtonMode: 'binary',
  autoPlayFrontAudio: false,
  autoPlayBackAudio: true,
  cardAudioVolume: 100,
  reviewStageWidth: 'auto',
  reviewContentScale: 100,
  reviewFontFamily: 'default',
  reviewLineHeight: 'normal',
  reviewTextAlign: 'auto',
  cardPaperStyle: 'note',
  reviewDockPosition: 'bottom',
  reviewSwipeGestures: false,
  reviewSwipeLeftAction: DEFAULT_SWIPE_LEFT_ACTION,
  reviewSwipeRightAction: DEFAULT_SWIPE_RIGHT_ACTION,
  mcqShuffleOptions: true,
  reviewFeedbackSound: false,
  reviewFeedbackSoundVolume: 60,
  showReviewRatingToast: true,
  showReviewMilestones: true,
  supportPrompt: { ...DEFAULT_SUPPORT_PROMPT_STATE },
  lastSeenWhatsNewId: '',
  onboardingCompletedId: initialBootOnboarding ? ONBOARDING_PENDING_ID : '',
  quickGuideSeen: true,
  studyGoalHintSeen: true,
  envInfo: {
    platform: initialPlatform,
    osName: initialPlatform === 'mac' ? 'macOS' : initialPlatform === 'win' ? 'Windows' : 'Linux',
    ankiVersion: '26.9',
    platformBadge: `${initialPlatform === 'mac' ? 'macOS' : initialPlatform === 'win' ? 'Windows' : 'Linux'} · 26.9`,
  },

  dashboard: EMPTY_DASHBOARD,
  dayBoundary: null,
  pendingDayRollover: null,
  reviewSessionDayKey: null,
  decks: [],
  advancedStats: EMPTY_ADVANCED_STATS,
  statsDeckId: 'all',
  statsPeriod: '30d',
  statsLoading: false,
  statsFocusSection: null,
  showAllDashboardDecks: false,
  collapsedDeckIds: [],
  deckOrderIds: [],
  sidebarCollapsed: false,
  compatMode: false,
  sandboxNoteTypeIds: [],

  reviewQueue: [],
  currentCardIndex: 0,
  deckCardIndex: 0,
  isCardFlipped: false,
  cardShownAtMs: Date.now(),
  sessionTotalTimeMs: 0,
  revealedHintsCount: 2,
  optionKeyHeld: false,
  sessionStudiedCount: 0,
  sessionUniqueCardIds: [],
  sessionNativeRemainingCount: null,
  sessionCorrectCount: 0,
  reviewSessionEpoch: 0,
  undoStack: [],
  playingAudioFile: null,

  inlineEditing: false,
  editingField: null,
  slashMenuOpen: false,
  lastSavedTimestamp: translate(initialLang, 'autoSaved'),

  cmdKQuery: '',
  cmdKSelectedIndex: 0,
  cmdKResults: [],
  cmdKTotalCount: 0,
  cmdKCardStyles: {},
  cmdKFrontCardStyles: {},
  cmdKSearching: false,

  libraryViewMode: 'gallery',
  ...createEmptyLibraryState(),

  toastMessage: null,
};

let state: AppState = { ...initialState };
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

const EMPTY_CMDK_STATE: Pick<
  AppState,
  | 'cmdKQuery'
  | 'cmdKSelectedIndex'
  | 'cmdKResults'
  | 'cmdKTotalCount'
  | 'cmdKCardStyles'
  | 'cmdKFrontCardStyles'
  | 'cmdKSearching'
> = {
  cmdKQuery: '',
  cmdKSelectedIndex: 0,
  cmdKResults: [],
  cmdKTotalCount: 0,
  cmdKCardStyles: {},
  cmdKFrontCardStyles: {},
  cmdKSearching: false,
};

let libraryDebounceTimer: any = null;
let libraryRequestSeq = 0;
let statsRequestSeq = 0;
let librarySelectAllSeq = 0;
let cmdKDebounceTimer: any = null;
let cmdKRequestSeq = 0;
let zenAudioSaveTimer: ReturnType<typeof setTimeout> | null = null;
let audioVolumeSaveTimer: ReturnType<typeof setTimeout> | null = null;
let feedbackVolumeSaveTimer: ReturnType<typeof setTimeout> | null = null;
let snoozeWakeTimer: ReturnType<typeof setTimeout> | null = null;
let supportPromptSaveTimer: ReturnType<typeof setTimeout> | null = null;
let lastSupportSearchTrackMs = 0;

function trackSupportWorkspaceActivity(opts?: {
  actionDelta?: number;
  markTaskCompleted?: boolean;
  throttleSearchMs?: number;
}) {
  if (isSupportPromptTerminal(state.supportPrompt)) return;
  if (opts?.throttleSearchMs && opts.throttleSearchMs > 0) {
    const now = Date.now();
    if (lastSupportSearchTrackMs > 0 && now - lastSupportSearchTrackMs < opts.throttleSearchMs) {
      if (opts.markTaskCompleted !== false && !state.supportPromptTaskCompleted) {
        setAppState({ supportPromptTaskCompleted: true });
      }
      return;
    }
    lastSupportSearchTrackMs = now;
  }

  const nextPrompt = recordSupportPromptActivity(state.supportPrompt, {
    actionDelta: opts?.actionDelta ?? 1,
  });
  const nextCompleted =
    opts?.markTaskCompleted !== false ? true : state.supportPromptTaskCompleted;
  setAppState({
    supportPrompt: nextPrompt,
    supportPromptTaskCompleted: nextCompleted,
  });

  if (isAnkiNativeEnv()) {
    if (supportPromptSaveTimer) {
      clearTimeout(supportPromptSaveTimer);
    }
    supportPromptSaveTimer = setTimeout(() => {
      supportPromptSaveTimer = null;
      callAnki('save_preferences', { supportPrompt: state.supportPrompt }).catch(() => {});
    }, 1500);
  }
}

function clearSnoozeWakeTimer() {
  if (snoozeWakeTimer) {
    clearTimeout(snoozeWakeTimer);
    snoozeWakeTimer = null;
  }
}

function isCardActivelySnoozed(
  cardId: string,
  snoozed: Record<string, SnoozedCardEntry>,
  nowMs: number
): boolean {
  const entry = snoozed[cardId];
  return Boolean(entry && entry.dueAtMs > nowMs);
}

function isSnoozedEntryInCurrentSession(entry: SnoozedCardEntry, cur: AppState): boolean {
  if (Array.isArray(cur.scopedSessionCardIds) && cur.scopedSessionCardIds.length > 0) {
    return cur.scopedSessionCardIds.includes(entry.card.id);
  }
  const scope = cur.reviewScopeDeckId || cur.activeDeckId || 'all';
  if (!scope || scope === 'all') {
    return cur.isPreviewSession ? entry.isPreviewOnly : !entry.isPreviewOnly;
  }
  if (entry.scopeDeckId === scope || entry.card.deckId === scope) {
    return true;
  }
  const targetDeck = cur.decks.find((d) => d.id === scope);
  if (targetDeck) {
    const cardDeckName = entry.card.fullDeckName || entry.card.deckName || '';
    if (cardDeckName === targetDeck.fullName || cardDeckName.startsWith(`${targetDeck.fullName}::`)) {
      return true;
    }
  }
  return false;
}

/** 返回当前复习作用域内所有仍在暂缓冷却期（未满 30 分钟）的暂缓条目，按到期先后排序。 */
export function getActiveSnoozedEntriesForSession(
  cur: AppState,
  nowMs = Date.now()
): SnoozedCardEntry[] {
  return Object.values(cur.snoozedCards)
    .filter((entry) => entry.dueAtMs > nowMs && isSnoozedEntryInCurrentSession(entry, cur))
    .sort((a, b) => a.dueAtMs - b.dueAtMs);
}

function extractDueSnoozedForSession(
  cur: AppState,
  nowMs: number,
  excludeCardIds?: Set<string>
): { dueCards: ReviewCardItem[]; nextSnoozed: Record<string, SnoozedCardEntry> } {
  const dueEntries: SnoozedCardEntry[] = [];
  const nextSnoozed: Record<string, SnoozedCardEntry> = {};
  for (const [cid, entry] of Object.entries(cur.snoozedCards)) {
    if (entry.dueAtMs <= nowMs && isSnoozedEntryInCurrentSession(entry, cur)) {
      dueEntries.push(entry);
    } else {
      nextSnoozed[cid] = entry;
    }
  }
  if (dueEntries.length === 0) {
    return { dueCards: [], nextSnoozed: cur.snoozedCards };
  }
  dueEntries.sort((a, b) => a.dueAtMs - b.dueAtMs);
  const dueCards: ReviewCardItem[] = [];
  for (const entry of dueEntries) {
    if (excludeCardIds && excludeCardIds.has(entry.card.id)) continue;
    dueCards.push({ ...entry.card });
  }
  return { dueCards, nextSnoozed };
}

function scheduleNextSnoozeWakeTimer() {
  clearSnoozeWakeTimer();
  if (typeof window === 'undefined' || !state.inReviewMode) return;
  const nowMs = Date.now();
  let earliestDueAt = Infinity;
  for (const entry of Object.values(state.snoozedCards)) {
    if (!isSnoozedEntryInCurrentSession(entry, state)) continue;
    if (entry.dueAtMs < earliestDueAt) {
      earliestDueAt = entry.dueAtMs;
    }
  }
  if (!Number.isFinite(earliestDueAt)) return;
  const delayMs = Math.max(250, Math.min(earliestDueAt - nowMs + 50, 2147483647));
  snoozeWakeTimer = setTimeout(() => {
    snoozeWakeTimer = null;
    appActions.wakeDueSnoozedCards(Date.now());
  }, delayMs);
  if (typeof (snoozeWakeTimer as { unref?: () => void })?.unref === 'function') {
    (snoozeWakeTimer as { unref?: () => void }).unref!();
  }
}

function removeCardsFromSnoozed(
  snoozed: Record<string, SnoozedCardEntry>,
  predicate: (entry: SnoozedCardEntry, cid: string) => boolean
): Record<string, SnoozedCardEntry> {
  let changed = false;
  const next: Record<string, SnoozedCardEntry> = {};
  for (const [cid, entry] of Object.entries(snoozed)) {
    if (predicate(entry, cid)) {
      changed = true;
    } else {
      next[cid] = entry;
    }
  }
  return changed ? next : snoozed;
}

function cancelPendingLibraryRequests() {
  libraryRequestSeq += 1;
  librarySelectAllSeq += 1;
  if (libraryDebounceTimer) {
    clearTimeout(libraryDebounceTimer);
    libraryDebounceTimer = null;
  }
}

/**
 * Yield one browser paint frame before calling synchronous Qt WebEngine `pycmd`
 * IPC, so immediate button loading feedback (spinner / disabled state) visibly
 * renders before Python runs on the Qt main thread.
 */
function yieldForPaint(): Promise<void> {
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      setTimeout(resolve, 0);
    });
  });
}

function persistZenAudioPrefs(
  patch: {
    zenSoundEnabled?: boolean;
    zenSfxVolume?: number;
    zenAmbienceVolume?: number;
    zenAmbience?: ZenAmbienceScene;
  },
  debounceMs = 0
) {
  if (!isAnkiNativeEnv()) return;
  if (zenAudioSaveTimer) {
    clearTimeout(zenAudioSaveTimer);
    zenAudioSaveTimer = null;
  }
  const flush = () => {
    zenAudioSaveTimer = null;
    callAnki('save_preferences', {
      zenSoundEnabled: state.zenSoundEnabled,
      zenSfxVolume: state.zenSfxVolume,
      zenAmbienceVolume: state.zenAmbienceVolume,
      zenAmbience: state.zenAmbience,
      ...patch,
    }).catch(() => {});
  };
  if (debounceMs > 0) {
    zenAudioSaveTimer = setTimeout(flush, debounceMs);
  } else {
    flush();
  }
}

function cancelPendingCmdKSearch() {
  cmdKRequestSeq += 1;
  if (cmdKDebounceTimer) {
    clearTimeout(cmdKDebounceTimer);
    cmdKDebounceTimer = null;
  }
}

export function getAppState(): AppState {
  return state;
}

export function setAppState(updater: Partial<AppState> | ((prev: AppState) => Partial<AppState>)) {
  const rawPartial = typeof updater === 'function' ? updater(state) : updater;
  let nextPartial = rawPartial;
  const isOpeningCmdK = rawPartial.cmdKOpen === true && !state.cmdKOpen;
  const isClosingCmdK = rawPartial.cmdKOpen === false && state.cmdKOpen;
  if (isOpeningCmdK || isClosingCmdK) {
    cancelPendingCmdKSearch();
    nextPartial = { ...EMPTY_CMDK_STATE, ...rawPartial };
  }
  state = { ...state, ...nextPartial };
  emitChange();
}

let toastTimer: any = null;
export function showToast(message: string) {
  if (toastTimer) clearTimeout(toastTimer);
  setAppState({ toastMessage: message });
  toastTimer = setTimeout(() => {
    setAppState({ toastMessage: null });
  }, 2600);
  if (toastTimer && typeof toastTimer.unref === 'function') {
    toastTimer.unref();
  }
}

const tState = (key: any, params?: Record<string, string | number>) =>
  translate(state.resolvedLang, key, params);

let coldStartInProgress = false;
let coldStartStartTs = 0;
let analyticsStarted = false;
let audioHighlightTimer: any = null;
let reviewTransitionEpoch = 0;
let reviewSessionSeq = 0;
let answerInFlightCardKey: string | null = null;
let answerTokenSeq = 0;
let pendingHydrationCardIds: string[] = [];
let pendingHydrationSessionSeq = 0;
let activeHydrationPromise: Promise<void> | null = null;
let lastNotifiedRolloverSchedToday: number | null = null;
let rolloverCheckInFlight: Promise<void> | null = null;

function resetReviewQueueHydration(): number {
  reviewSessionSeq += 1;
  pendingHydrationCardIds = [];
  pendingHydrationSessionSeq = reviewSessionSeq;
  activeHydrationPromise = null;
  return reviewSessionSeq;
}

function appendHydratedCardsToState(
  cards: ReviewCardItem[],
  sessionSeq: number,
  reqGen: number
): ReviewCardItem[] {
  if (
    cards.length === 0 ||
    sessionSeq !== reviewSessionSeq ||
    reqGen !== state.profileGeneration ||
    !state.inReviewMode
  ) {
    return [];
  }
  const nowMs = Date.now();
  const existingIds = new Set(state.reviewQueue.map((c) => c.id));
  const freshCards = cards.filter(
    (c) => !existingIds.has(c.id) && !isCardActivelySnoozed(c.id, state.snoozedCards, nowMs)
  );
  if (freshCards.length === 0) return [];
  setAppState((prev) => {
    if (sessionSeq !== reviewSessionSeq || reqGen !== prev.profileGeneration || !prev.inReviewMode) {
      return {};
    }
    const prevIds = new Set(prev.reviewQueue.map((c) => c.id));
    const uniqueFresh = freshCards.filter((c) => !prevIds.has(c.id));
    if (uniqueFresh.length === 0) return {};
    return {
      reviewQueue: [...prev.reviewQueue, ...uniqueFresh],
    };
  });
  return freshCards;
}

function startBackgroundQueueHydration(
  remainingIds: string[],
  isPreviewOnly: boolean,
  sessionSeq: number,
  reqGen: number
) {
  if (!isAnkiNativeEnv() || !Array.isArray(remainingIds) || remainingIds.length === 0) {
    return;
  }
  if (sessionSeq !== reviewSessionSeq || reqGen !== state.profileGeneration || !state.inReviewMode) {
    return;
  }
  pendingHydrationCardIds = remainingIds.map((id) => String(id)).filter(Boolean);
  pendingHydrationSessionSeq = sessionSeq;

  const runner = (async () => {
    try {
      while (pendingHydrationCardIds.length > 0) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 24);
          if (typeof (timer as { unref?: () => void })?.unref === 'function') {
            (timer as { unref?: () => void }).unref!();
          }
        });
        if (
          sessionSeq !== reviewSessionSeq ||
          pendingHydrationSessionSeq !== sessionSeq ||
          reqGen !== state.profileGeneration ||
          !state.inReviewMode
        ) {
          return;
        }
        const chunk = pendingHydrationCardIds.splice(0, REVIEW_HYDRATE_CHUNK_SIZE);
        if (chunk.length === 0) break;
        const res = await callAnki<{ cards?: ReviewCardItem[] }>(
          'get_review_queue',
          {
            cardIds: chunk,
            limit: chunk.length,
            isPreviewOnly,
          },
          { timeoutMs: REVIEW_QUEUE_TIMEOUT_MS }
        );
        if (
          sessionSeq !== reviewSessionSeq ||
          pendingHydrationSessionSeq !== sessionSeq ||
          reqGen !== state.profileGeneration ||
          !state.inReviewMode
        ) {
          return;
        }
        if (Array.isArray(res?.cards) && res.cards.length > 0) {
          appendHydratedCardsToState(res.cards, sessionSeq, reqGen);
        }
      }
    } catch {
      // Background hydration failure is non-fatal; continueReviewSession pulls from scheduler when reached.
    } finally {
      if (pendingHydrationSessionSeq === sessionSeq) {
        activeHydrationPromise = null;
      }
    }
  })();
  activeHydrationPromise = runner;
}

async function waitForQueueHydrationIfNeeded(sessionSeq: number, reqGen: number) {
  if (
    activeHydrationPromise &&
    pendingHydrationSessionSeq === sessionSeq &&
    reqGen === state.profileGeneration
  ) {
    try {
      await activeHydrationPromise;
    } catch {
      // Ignore background errors; continueReviewSession handles fallback safely.
    }
  }
}

function collectQueuedSiblingCardIds(
  cardId: string,
  noteId: string | undefined | null
): string[] {
  const nid = String(noteId || '').trim();
  if (!nid) return [];
  const sibIds: string[] = [];
  const seen = new Set<string>([String(cardId)]);
  for (const c of state.reviewQueue) {
    if (String(c.noteId || '') === nid && !seen.has(c.id)) {
      seen.add(c.id);
      sibIds.push(c.id);
    }
  }
  for (const entry of Object.values(state.snoozedCards)) {
    const c = entry?.card;
    if (c && String(c.noteId || '') === nid && !seen.has(c.id)) {
      seen.add(c.id);
      sibIds.push(c.id);
    }
  }
  return sibIds;
}

function isRolloverTransition(
  prev: DayBoundaryInfo | null | undefined,
  next: DayBoundaryInfo | null | undefined
): boolean {
  return Boolean(prev?.available && next?.available && next.schedToday !== prev.schedToday);
}

function buildPendingRollover(
  fromSchedToday: number,
  next: DayBoundaryInfo,
  source?: string
): PendingDayRolloverInfo {
  return {
    fromSchedToday,
    toSchedToday: next.schedToday,
    logicalDate: next.logicalDate,
    detectedAtMs: Date.now(),
    source,
  };
}

function notifyDayRolloverOnce(schedToday: number) {
  if (lastNotifiedRolloverSchedToday === schedToday) return;
  lastNotifiedRolloverSchedToday = schedToday;
  showToast(tState('dayRolloverToast'));
}

function autoPlayCardSide(card: ReviewCardItem | undefined | null, side: 'front' | 'back') {
  if (!card || !state.inReviewMode || state.isSessionComplete) return;
  const files = resolveAutoPlayAudioFiles(card, side, {
    autoPlayFrontAudio: state.autoPlayFrontAudio,
    autoPlayBackAudio: state.autoPlayBackAudio,
  });
  if (files.length > 0) {
    appActions.playAudio(files, true);
  }
}

function trackAnalytics(
  event: 'review_session' | 'feature_use',
  payload: Record<string, unknown>
) {
  if (!isAnkiNativeEnv() || !state.analyticsEnabled) return;
  callAnki('analytics_track', { event, ...payload }).catch(() => {});
}

let lastCardReviewTrackedDay = '';
let reviewSessionAnalyticsReported = false;

function trackCardReviewOncePerDay() {
  const todayKey = new Date().toDateString();
  if (lastCardReviewTrackedDay === todayKey) return;
  lastCardReviewTrackedDay = todayKey;
  trackAnalytics('feature_use', { feature: 'card_review' });
}

function flushPartialReviewSessionAnalytics() {
  if (
    reviewSessionAnalyticsReported ||
    !state.inReviewMode ||
    state.isSessionComplete ||
    state.isPreviewSession ||
    state.sessionStudiedCount <= 0
  ) {
    return;
  }
  reviewSessionAnalyticsReported = true;
  trackAnalytics('review_session', { cards: state.sessionStudiedCount });
}

interface NativeSyncFinishResult {
  ok: boolean;
  syncedAt?: number;
  error?: string;
  reason?: string;
}

const MIN_INITIAL_SYNC_ANIMATION_MS = 1800;
const STARTUP_SYNC_START_GRACE_MS = 5000;
const STARTUP_SYNC_MAX_WAIT_MS = 25000;

interface StartupSyncOutcome {
  waited: boolean;
  completed: boolean;
  ok: boolean;
  syncedAt?: number;
  error?: string;
}

interface StartupSyncWaiter {
  onStarted: () => void;
  onFinished: (result: NativeSyncFinishResult) => void;
  cancel: () => void;
}

let sessionVerifiedSyncTs = 0;
let syncJustFinishedTimer: any = null;
let pendingSyncFinishResolver: ((result: NativeSyncFinishResult) => void) | null = null;
let activeStartupSyncWaiter: StartupSyncWaiter | null = null;
let coldStartSyncFinishedResult: NativeSyncFinishResult | null = null;

function waitForStartupSync(
  startupSync: DashboardData['startupSync'],
  reqGen: number
): Promise<StartupSyncOutcome> {
  if (coldStartSyncFinishedResult) {
    const res = coldStartSyncFinishedResult;
    coldStartSyncFinishedResult = null;
    return Promise.resolve({
      waited: true,
      completed: true,
      ok: res.ok,
      syncedAt: res.syncedAt,
      error: res.error,
    });
  }
  if (!startupSync) {
    return Promise.resolve({ waited: false, completed: false, ok: false });
  }
  if (startupSync.completed) {
    return Promise.resolve({
      waited: false,
      completed: true,
      ok: Boolean(startupSync.completedOk),
      syncedAt: startupSync.completedAt || undefined,
    });
  }
  const alreadyStarted = Boolean(startupSync.inProgress) || state.syncing;
  const waitingForCollection = startupSync.collectionReady === false;
  const shouldWait = alreadyStarted || Boolean(startupSync.autoSyncExpected) || waitingForCollection;
  if (!shouldWait) {
    return Promise.resolve({ waited: false, completed: false, ok: false });
  }

  return new Promise<StartupSyncOutcome>((resolve) => {
    let settled = false;
    let started = alreadyStarted;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;
    let maxTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
      if (maxTimer) {
        clearTimeout(maxTimer);
        maxTimer = null;
      }
      if (activeStartupSyncWaiter === waiter) {
        activeStartupSyncWaiter = null;
      }
    };

    const finish = (outcome: StartupSyncOutcome) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(outcome);
    };

    const armMaxTimer = () => {
      if (maxTimer) return;
      maxTimer = setTimeout(() => {
        finish({ waited: true, completed: false, ok: false });
      }, STARTUP_SYNC_MAX_WAIT_MS);
      if (typeof (maxTimer as { unref?: () => void })?.unref === 'function') {
        (maxTimer as { unref?: () => void }).unref!();
      }
    };

    const waiter: StartupSyncWaiter = {
      onStarted: () => {
        if (settled || reqGen !== state.profileGeneration) return;
        started = true;
        if (graceTimer) {
          clearTimeout(graceTimer);
          graceTimer = null;
        }
        armMaxTimer();
      },
      onFinished: (result) => {
        if (settled || reqGen !== state.profileGeneration) return;
        finish({
          waited: true,
          completed: true,
          ok: result.ok,
          syncedAt: result.syncedAt,
          error: result.error,
        });
      },
      cancel: () => {
        finish({ waited: false, completed: false, ok: false });
      },
    };

    if (activeStartupSyncWaiter) {
      activeStartupSyncWaiter.cancel();
    }
    activeStartupSyncWaiter = waiter;

    if (started) {
      armMaxTimer();
    } else {
      graceTimer = setTimeout(() => {
        if (!started) {
          finish({ waited: false, completed: false, ok: false });
        }
      }, STARTUP_SYNC_START_GRACE_MS);
      if (typeof (graceTimer as { unref?: () => void })?.unref === 'function') {
        (graceTimer as { unref?: () => void }).unref!();
      }
    }
  });
}

function scheduleSyncJustFinishedClear(durationMs = 2600) {
  if (syncJustFinishedTimer) clearTimeout(syncJustFinishedTimer);
  syncJustFinishedTimer = setTimeout(() => {
    syncJustFinishedTimer = null;
    setAppState({ syncJustFinished: false, syncRevealCards: false });
  }, durationMs);
}

function resetSyncIndicatorToSnapshot() {
  if (syncJustFinishedTimer) {
    clearTimeout(syncJustFinishedTimer);
    syncJustFinishedTimer = null;
  }
  setAppState({
    syncing: false,
    syncJustFinished: false,
    syncRevealCards: false,
    lastSyncedText:
      state.lastSyncedTimestamp > 0
        ? formatRelativeSyncLabel(state.lastSyncedTimestamp, state.resolvedLang)
        : tState('notSyncedShort'),
  });
}

/**
 * Merge authoritative backend serialization (and converted companion notetype metadata)
 * returned by `update_card_inline` into reviewer, library, Cmd+K, and sandbox stores.
 */
function applyInlineUpdateResponse(cardId: string, res: any) {
  if (!res || typeof res !== 'object') return;
  const reviewCard = res.reviewCard && typeof res.reviewCard === 'object' ? (res.reviewCard as ReviewCardItem) : null;
  const siblingReviewCards =
    res.siblingReviewCards && typeof res.siblingReviewCards === 'object'
      ? (res.siblingReviewCards as Record<string, ReviewCardItem>)
      : null;
  const libraryCard =
    res.libraryCard && typeof res.libraryCard === 'object' ? (res.libraryCard as LibraryCardItem) : null;
  const cardStyles =
    res.cardStyles && typeof res.cardStyles === 'object' ? (res.cardStyles as Record<string, string>) : null;
  const cardFrontStyles =
    res.cardFrontStyles && typeof res.cardFrontStyles === 'object'
      ? (res.cardFrontStyles as Record<string, string>)
      : null;
  const sandboxIds = Array.isArray(res.sandboxNoteTypeIds)
    ? res.sandboxNoteTypeIds.map((x: unknown) => String(x))
    : null;
  const prunedSet = new Set<string>(
    Array.isArray(res.prunedCardIds) ? res.prunedCardIds.map((x: unknown) => String(x)) : []
  );

  if (
    reviewCard ||
    siblingReviewCards ||
    libraryCard ||
    cardStyles ||
    cardFrontStyles ||
    sandboxIds ||
    prunedSet.size > 0
  ) {
    setAppState((prev) => {
      const patch: Partial<AppState> = {};
      if (reviewCard || siblingReviewCards || prunedSet.size > 0) {
        const prevIdx = prev.currentCardIndex;
        const nextQueue: ReviewCardItem[] = [];
        const seenUpcomingIds = new Set<string>();
        let nextCurrentCardIndex = prevIdx;
        let activeRowKept = false;
        let upcomingKeptCount = 0;

        for (let i = 0; i < prev.reviewQueue.length; i += 1) {
          const c = prev.reviewQueue[i];
          const isEditedRow = c.id === cardId || (reviewCard && c.id === String(reviewCard.id));
          const sibCard = siblingReviewCards ? siblingReviewCards[c.id] : undefined;
          const replacement = isEditedRow && reviewCard ? reviewCard : sibCard;
          if (!replacement && prunedSet.has(c.id)) {
            if (i < prevIdx) {
              nextCurrentCardIndex -= 1;
            }
            continue;
          }
          const updatedRow = replacement
            ? { ...replacement, isPreviewOnly: c.isPreviewOnly }
            : c;
          if (i < prevIdx) {
            nextQueue.push(updatedRow);
          } else if (!seenUpcomingIds.has(updatedRow.id)) {
            seenUpcomingIds.add(updatedRow.id);
            if (i === prevIdx) {
              nextCurrentCardIndex = nextQueue.length;
              activeRowKept = true;
            }
            nextQueue.push(updatedRow);
            upcomingKeptCount += 1;
          }
        }
        patch.reviewQueue = nextQueue;
        if (prev.reviewQueue.length > 0) {
          if (activeRowKept) {
            if (nextCurrentCardIndex !== prevIdx) {
              patch.currentCardIndex = nextCurrentCardIndex;
            }
          } else {
            patch.currentCardIndex =
              nextQueue.length === 0
                ? 0
                : Math.min(Math.max(0, nextCurrentCardIndex), nextQueue.length - 1);
            if (prev.inReviewMode && upcomingKeptCount === 0) {
              patch.isSessionComplete = true;
            }
          }
        }

        if (Object.keys(prev.snoozedCards).length > 0) {
          let snoozedChanged = false;
          const nextSnoozed: Record<string, SnoozedCardEntry> = {};
          for (const [cid, entry] of Object.entries(prev.snoozedCards)) {
            const replacement =
              (reviewCard && (cid === cardId || cid === String(reviewCard.id)) ? reviewCard : null) ||
              (siblingReviewCards ? siblingReviewCards[cid] : null);
            if (!replacement && prunedSet.has(cid)) {
              snoozedChanged = true;
              continue;
            }
            if (replacement) {
              snoozedChanged = true;
              nextSnoozed[cid] = {
                ...entry,
                card: { ...replacement, isPreviewOnly: entry.isPreviewOnly },
              };
            } else {
              nextSnoozed[cid] = entry;
            }
          }
          if (snoozedChanged) {
            patch.snoozedCards = nextSnoozed;
          }
        }
      }
      if (libraryCard || prunedSet.size > 0) {
        const mergeLibraryList = (list: LibraryCardItem[]): LibraryCardItem[] => {
          const out: LibraryCardItem[] = [];
          const seenKeys = new Set<string>();
          for (const c of list) {
            const isTarget =
              c.id === cardId ||
              (libraryCard &&
                (c.id === String(libraryCard.id) ||
                  (Boolean(libraryCard.noteId) && c.noteId === String(libraryCard.noteId))));
            const nextItem = isTarget && libraryCard ? libraryCard : c;
            if (!(isTarget && libraryCard) && prunedSet.has(c.id)) {
              continue;
            }
            const dedupeKey = nextItem.noteId || nextItem.id;
            if (!seenKeys.has(dedupeKey)) {
              seenKeys.add(dedupeKey);
              out.push(nextItem);
            }
          }
          return out;
        };
        patch.libraryCards = mergeLibraryList(prev.libraryCards);
        patch.cmdKResults = mergeLibraryList(prev.cmdKResults);
      }
      if (prunedSet.size > 0) {
        const nextSelected = prev.selectedCardIds.filter((id) => !prunedSet.has(id));
        patch.selectedCardIds = nextSelected;
        if (nextSelected.length !== prev.selectedCardIds.length) {
          patch.libraryAllFilteredSelected = false;
          patch.libraryExpandedSelectedCardIds = null;
        }
      }
      if (cardStyles) {
        patch.libraryCardStyles = { ...prev.libraryCardStyles, ...cardStyles };
        if (prev.cmdKOpen) {
          patch.cmdKCardStyles = { ...prev.cmdKCardStyles, ...cardStyles };
        }
      }
      if (cardFrontStyles) {
        patch.libraryFrontCardStyles = { ...prev.libraryFrontCardStyles, ...cardFrontStyles };
        if (prev.cmdKOpen) {
          patch.cmdKFrontCardStyles = { ...prev.cmdKFrontCardStyles, ...cardFrontStyles };
        }
      }
      if (sandboxIds) {
        patch.sandboxNoteTypeIds = sandboxIds;
      }
      return patch;
    });
  }

  if (res.convertedToCloze && isAnkiNativeEnv()) {
    callAnki('get_note_types', {}).catch(() => {});
  }
}

export function applyQueueFlagToLibraryCards(
  cards: LibraryCardItem[],
  ids: string[],
  field: 'suspended' | 'buried',
  enabled: boolean,
  applyToNote: boolean
): LibraryCardItem[] {
  const idSet = new Set(ids);
  const nextStatus: LibraryCardItem['status'] = enabled ? field : 'due';
  const nextDueText = enabled
    ? tState(field === 'suspended' ? 'statusSuspended' : 'statusBuried')
    : tState('statusDue');
  return cards.map((c) => {
    const cardTargeted =
      idSet.has(c.id) || Boolean(c.siblingCardIds?.some((sid) => idSet.has(sid)));
    if (!cardTargeted) return c;
    if (!applyToNote && c.siblingCards && c.siblingCards.length > 1) {
      const nextSibs = c.siblingCards.map((s) =>
        idSet.has(s.id)
          ? { ...s, [field]: enabled, status: nextStatus, dueText: nextDueText }
          : s
      );
      const allFlagged = nextSibs.every((s) => Boolean(s[field]));
      const firstActive = nextSibs.find((s) => !s[field]) || nextSibs[0];
      return {
        ...c,
        siblingCards: nextSibs,
        [field]: allFlagged,
        status: firstActive.status,
        dueText: firstActive.dueText,
      };
    }
    const nextSibs = c.siblingCards?.map((s) => ({
      ...s,
      [field]: enabled,
      status: nextStatus,
      dueText: nextDueText,
    }));
    return {
      ...c,
      [field]: enabled,
      status: nextStatus,
      dueText: nextDueText,
      ...(nextSibs ? { siblingCards: nextSibs } : {}),
    };
  });
}

// ---- Actions ----

/** 为评分、跳过、暂停、搁置与删除构建可一致回退的复习队列与统计快照。 */
function buildReviewUndoSnapshot(
  cur: AppState,
  card: ReviewCardItem,
  options?: {
    wasFlipped?: boolean;
    nativeUndoable?: boolean;
    includeLibrarySnapshot?: boolean;
    includeSnoozedSnapshot?: boolean;
  }
): UndoSnapshot {
  return {
    cardIndex: cur.currentCardIndex,
    deckCardIndex: cur.deckCardIndex,
    card,
    previousQueue: [...cur.reviewQueue],
    previousDecks: cur.decks.map((d) => ({ ...d })),
    previousTodayStats: { ...cur.dashboard.todayStats },
    previousStreak: { ...cur.dashboard.streak },
    sessionStudied: cur.sessionStudiedCount,
    sessionUniqueCardIds: [...cur.sessionUniqueCardIds],
    sessionNativeRemainingCount: cur.sessionNativeRemainingCount,
    sessionCorrect: cur.sessionCorrectCount,
    sessionTotalTimeMs: cur.sessionTotalTimeMs,
    wasSessionComplete: cur.isSessionComplete,
    dayKey: cur.dayBoundary?.available ? cur.dayBoundary.schedToday : cur.reviewSessionDayKey,
    wasFlipped: options?.wasFlipped ?? cur.isCardFlipped,
    nativeUndoable: options?.nativeUndoable,
    ...(options?.includeSnoozedSnapshot
      ? { previousSnoozedCards: { ...cur.snoozedCards } }
      : {}),
    ...(options?.includeLibrarySnapshot
      ? {
          previousLibraryCards: [...cur.libraryCards],
          previousLibraryTotalCount: cur.libraryTotalCount,
          previousLibraryFilteredCount: cur.libraryFilteredCount,
        }
      : {}),
  };
}

export const appActions = {
  async initFromAnki(
    silent = false,
    options?: {
      skipReviewQueueRefresh?: boolean;
      syncNativeActiveDeck?: boolean;
      skipLibraryRefresh?: boolean;
    }
  ) {
    if (coldStartInProgress && silent) {
      return;
    }

    const isFirstLaunch = !silent && (state.isInitialSyncing || coldStartInProgress);
    if (!silent) {
      coldStartInProgress = true;
      coldStartStartTs = Date.now();
      coldStartSyncFinishedResult = null;
      setAppState({ isLoading: true, isInitialSyncing: true, syncJustFinished: false, syncRevealCards: false });
    }

    if (!isAnkiNativeEnv()) {
      // On Anki 26 QtWebEngine, the SPA bundle can mount from file:// a few dozen ms before
      // AnkiWebView finishes injecting window.pycmd. Wait briefly for pycmd instead of aborting
      // cold-start sync into a premature non-native fallback.
      const isFileHost = typeof window !== 'undefined' && window.location?.protocol === 'file:';
      if (!silent && isFileHost) {
        const deadline = Date.now() + 3000;
        while (!isAnkiNativeEnv() && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
      }
      if (!isAnkiNativeEnv()) {
        coldStartInProgress = false;
        setAppState({ isLoading: false, isInitialSyncing: false });
        return;
      }
    }

    const reqGen = state.profileGeneration;
    const shouldRefreshLibrary = state.activeTab === 'library' && !options?.skipLibraryRefresh;

    const fetchDashboardSnapshot = () =>
      Promise.all([
        callAnki<DashboardData>('get_dashboard', {
          language: state.languagePref === 'auto' ? undefined : state.languagePref,
          customNickname: state.customNickname || undefined,
        }),
        shouldRefreshLibrary
          ? callAnki<{
              total: number;
              collectionTotal?: number;
              filteredCount: number;
              facetCounts?: LibraryFacetCounts | null;
              hasMore: boolean;
              cards: LibraryCardItem[];
              allTags: string[];
            }>('search_cards', {
              query: state.librarySearchQuery,
              status: state.filterStatus,
              difficulty: state.filterDifficulty,
              flag: state.filterFlag,
              tag: state.filterTag,
              deckId: state.filterDeckId,
              sortBy: state.librarySortBy,
              offset: 0,
              limit: LIBRARY_PAGE_SIZE,
              includeFacets: true,
            })
          : Promise.resolve(null),
      ]);

    try {
      let dash: DashboardData | null = null;
      let searchRes: { total: number; collectionTotal?: number; filteredCount: number; facetCounts?: LibraryFacetCounts | null; hasMore: boolean; cards: LibraryCardItem[]; allTags: string[] } | null = null;
      let startupSyncCompletedOk = false;
      let startupSyncCompletedTs = 0;

      if (isFirstLaunch && !state.onboardingModalOpen) {
        // Lightweight zero-SQL probe first so we wait for Anki's startup sync without
        // running a redundant heavy get_dashboard SQL scan on the Qt main thread.
        let probeSync: DashboardData['startupSync'] | undefined;
        try {
          const probed = await callAnki<DashboardData['startupSync']>('get_startup_sync_state');
          if (probed && typeof probed === 'object' && 'inProgress' in probed) {
            probeSync = probed;
          }
        } catch {
          probeSync = undefined;
        }
        if (reqGen !== state.profileGeneration) {
          return;
        }
        if (probeSync) {
          const syncOutcome = await waitForStartupSync(probeSync, reqGen);
          if (reqGen !== state.profileGeneration) {
            return;
          }
          if (syncOutcome.completed) {
            if (syncOutcome.ok) {
              startupSyncCompletedOk = true;
              startupSyncCompletedTs = syncOutcome.syncedAt || Date.now();
              sessionVerifiedSyncTs = Math.max(sessionVerifiedSyncTs, startupSyncCompletedTs);
            } else if (syncOutcome.error) {
              showToast(syncOutcome.error);
            }
          }
          if (syncOutcome.waited) {
            // Let Anki's post-sync mw.reset() tick settle before querying dashboard
            // so the loading animation keeps compositing smoothly without a Qt main-thread pile-up.
            await new Promise((resolve) => setTimeout(resolve, 80));
            if (reqGen !== state.profileGeneration) {
              return;
            }
          }
        }
      }

      [dash, searchRes] = await fetchDashboardSnapshot();

      if (reqGen !== state.profileGeneration) {
        return;
      }

      if (isFirstLaunch && !state.onboardingModalOpen) {
        const elapsedMs = Date.now() - coldStartStartTs;
        if (elapsedMs < MIN_INITIAL_SYNC_ANIMATION_MS) {
          await new Promise((resolve) =>
            setTimeout(resolve, MIN_INITIAL_SYNC_ANIMATION_MS - elapsedMs)
          );
          if (reqGen !== state.profileGeneration) {
            return;
          }
          if (!startupSyncCompletedOk && coldStartSyncFinishedResult) {
            const lateRes = coldStartSyncFinishedResult;
            coldStartSyncFinishedResult = null;
            if (lateRes.ok) {
              startupSyncCompletedOk = true;
              startupSyncCompletedTs = lateRes.syncedAt || Date.now();
              sessionVerifiedSyncTs = Math.max(sessionVerifiedSyncTs, startupSyncCompletedTs);
              const [freshDash, freshSearchRes] = await fetchDashboardSnapshot();
              if (reqGen !== state.profileGeneration) {
                return;
              }
              if (freshDash) {
                dash = freshDash;
              }
              if (freshSearchRes) {
                searchRes = freshSearchRes;
              }
            } else if (lateRes.error) {
              showToast(lateRes.error);
            }
          }
        }
      }

      const dashValid = Boolean(dash && dash.todayStats && Array.isArray(dash.decks));
      const realDecks = dash?.decks || [];
      const realCards = searchRes ? searchRes.cards || [] : state.libraryCards;
      const prefs = dash?.preferences;
      const nextDeckOrderIds = Array.isArray(prefs?.deckOrderIds)
        ? normalizeDeckOrderIds(prefs.deckOrderIds)
        : dashValid
        ? []
        : state.deckOrderIds;
      const orderedDecks = applyDeckOrder(realDecks, nextDeckOrderIds);
      const effectiveLang = resolveLanguage(
        prefs?.language || state.languagePref,
        dash?.language
      );

      coldStartInProgress = false;
      coldStartSyncFinishedResult = null;
      if (!analyticsStarted && isAnkiNativeEnv()) {
        analyticsStarted = true;
        callAnki('analytics_start', { locale: effectiveLang }).catch(() => {});
      }

      const hasBackendSyncTs = typeof dash?.syncedAt === 'number';
      const backendSyncTs = hasBackendSyncTs ? (dash!.syncedAt as number) : 0;
      if (!silent && hasBackendSyncTs && backendSyncTs <= 0 && sessionVerifiedSyncTs < coldStartStartTs) {
        sessionVerifiedSyncTs = 0;
      }
      const genuineSyncTs = hasBackendSyncTs
        ? (backendSyncTs > 0 || sessionVerifiedSyncTs > 0
            ? Math.max(backendSyncTs, sessionVerifiedSyncTs)
            : 0)
        : (sessionVerifiedSyncTs > 0 ? sessionVerifiedSyncTs : (state.lastSyncedTimestamp || 0));

      const incomingStats = dash?.advancedStats;
      const hasPopulatedStats = Boolean(
        incomingStats && incomingStats.maturityBreakdown && incomingStats.maturityBreakdown.total > 0
      );

      const prevBoundary = state.dayBoundary;
      const nextBoundary =
        dashValid && dash?.dayBoundary?.available ? dash.dayBoundary : prevBoundary;
      const rolledOver = isRolloverTransition(prevBoundary, nextBoundary);
      const nextPendingRollover =
        rolledOver && state.inReviewMode && !state.isPreviewSession && prevBoundary && nextBoundary
          ? buildPendingRollover(prevBoundary.schedToday, nextBoundary, 'init')
          : !state.inReviewMode
          ? null
          : state.pendingDayRollover;

      const nativeDeckId =
        dash?.currentDeckId && orderedDecks.some((d) => d.id === String(dash.currentDeckId))
          ? String(dash.currentDeckId)
          : null;
      const nextActiveDeckId =
        (options?.syncNativeActiveDeck || !state.activeDeckId) && nativeDeckId
          ? nativeDeckId
          : orderedDecks.some((d) => d.id === state.activeDeckId)
          ? state.activeDeckId
          : nativeDeckId || orderedDecks[0]?.id || null;
      const nativeDeckChangedInReview = Boolean(
        options?.syncNativeActiveDeck &&
          nativeDeckId &&
          state.inReviewMode &&
          !state.isPreviewSession &&
          !state.scopedSessionCardIds &&
          state.reviewScopeDeckId !== 'all' &&
          state.reviewScopeDeckId !== nativeDeckId
      );

      const preserveScopedStats =
        (state.statsDeckId !== 'all' || state.statsPeriod !== '30d') &&
        state.advancedStats.summary?.deckId === state.statsDeckId &&
        (state.advancedStats.summary?.period || '30d') === state.statsPeriod;

      const fallbackSyncJustFinished = silent ? state.syncJustFinished : false;
      const nextSyncJustFinished = startupSyncCompletedOk ? true : fallbackSyncJustFinished;
      if (startupSyncCompletedOk) {
        scheduleSyncJustFinishedClear(2600);
      }

      setAppState({
        isLoading: false,
        isInitialSyncing: false,
        syncing: silent ? state.syncing : false,
        syncJustFinished: nextSyncJustFinished,
        syncRevealCards: silent ? state.syncRevealCards : false,
        decks: orderedDecks,
        activeDeckId: nextActiveDeckId,
        ...(nativeDeckChangedInReview
          ? {
              reviewScopeDeckId: nativeDeckId!,
              isSessionComplete: false,
              reviewLoading: true,
              reviewLoadError: null,
              reviewQueue: [],
              currentCardIndex: 0,
              deckCardIndex: 0,
              isCardFlipped: false,
              inlineEditing: false,
              editingField: null,
              slashMenuOpen: false,
            }
          : {}),
        advancedStats: preserveScopedStats
          ? state.advancedStats
          : hasPopulatedStats
          ? incomingStats!
          : dashValid
          ? incomingStats || EMPTY_ADVANCED_STATS
          : state.advancedStats,
        theme: prefs?.theme ? normalizeThemeMode(prefs.theme) : state.theme,
        accentColor: prefs?.accentColor || state.accentColor,
        languagePref: (prefs?.language as LanguageOption) || state.languagePref,
        resolvedLang: effectiveLang,
        customNickname: dashValid && prefs ? (prefs.customNickname ?? '') : state.customNickname,
        customAvatar:
          dashValid && prefs
            ? normalizeCustomAvatarConfig(prefs.customAvatar)
            : state.customAvatar,
        collapsedDeckIds: prefs?.collapsedDeckIds ?? (dashValid ? [] : state.collapsedDeckIds),
        deckOrderIds: nextDeckOrderIds,
        sidebarCollapsed:
          prefs?.sidebarCollapsed !== undefined
            ? Boolean(prefs.sidebarCollapsed)
            : state.sidebarCollapsed,
        compatMode:
          prefs?.compatMode !== undefined
            ? Boolean(prefs.compatMode)
            : state.compatMode,
        sandboxNoteTypeIds: Array.isArray(prefs?.sandboxNoteTypeIds)
          ? prefs.sandboxNoteTypeIds.map((id) => String(id))
          : dashValid
          ? []
          : state.sandboxNoteTypeIds,
        showShortcutHints: prefs?.showShortcutHints !== undefined ? prefs.showShortcutHints : state.showShortcutHints,
        showIllustrations:
          prefs?.showIllustrations !== undefined
            ? Boolean(prefs.showIllustrations)
            : state.showIllustrations,
        continuousCardCreation:
          prefs?.continuousCardCreation !== undefined
            ? Boolean(prefs.continuousCardCreation)
            : state.continuousCardCreation,
        showDashboardTips:
          prefs?.showDashboardTips !== undefined
            ? Boolean(prefs.showDashboardTips)
            : state.showDashboardTips,
        tipsHiddenOn: prefs?.tipsHiddenOn !== undefined ? prefs.tipsHiddenOn : state.tipsHiddenOn,
        analyticsEnabled: prefs?.analyticsEnabled !== undefined ? prefs.analyticsEnabled : state.analyticsEnabled,
        answerButtonMode: prefs?.answerButtonMode === 'four' ? 'four' : 'binary',
        autoPlayFrontAudio:
          prefs?.autoPlayFrontAudio !== undefined
            ? Boolean(prefs.autoPlayFrontAudio)
            : state.autoPlayFrontAudio,
        autoPlayBackAudio:
          prefs?.autoPlayBackAudio !== undefined
            ? Boolean(prefs.autoPlayBackAudio)
            : state.autoPlayBackAudio,
        reviewStageWidth:
          prefs?.reviewStageWidth && ['standard', 'auto', 'wide', 'full'].includes(prefs.reviewStageWidth)
            ? prefs.reviewStageWidth
            : state.reviewStageWidth,
        reviewContentScale:
          prefs?.reviewContentScale &&
          REVIEW_CONTENT_SCALES.includes(prefs.reviewContentScale as ReviewContentScale)
            ? (prefs.reviewContentScale as ReviewContentScale)
            : state.reviewContentScale,
        reviewFontFamily:
          prefs?.reviewFontFamily &&
          ['default', 'sans', 'serif', 'mono'].includes(prefs.reviewFontFamily)
            ? prefs.reviewFontFamily
            : state.reviewFontFamily,
        reviewLineHeight:
          prefs?.reviewLineHeight &&
          ['compact', 'normal', 'relaxed'].includes(prefs.reviewLineHeight)
            ? prefs.reviewLineHeight
            : state.reviewLineHeight,
        reviewTextAlign:
          prefs?.reviewTextAlign &&
          ['auto', 'left', 'center'].includes(prefs.reviewTextAlign)
            ? prefs.reviewTextAlign
            : state.reviewTextAlign,
        cardPaperStyle:
          prefs?.cardPaperStyle !== undefined
            ? normalizeCardPaperStyle(prefs.cardPaperStyle)
            : state.cardPaperStyle,
        reviewDockPosition:
          prefs?.reviewDockPosition === 'side' || prefs?.reviewDockPosition === 'bottom'
            ? prefs.reviewDockPosition
            : state.reviewDockPosition,
        reviewSwipeGestures:
          prefs?.reviewSwipeGestures !== undefined
            ? Boolean(prefs.reviewSwipeGestures)
            : state.reviewSwipeGestures,
        reviewSwipeLeftAction:
          prefs?.reviewSwipeLeftAction !== undefined
            ? normalizeReviewSwipeAction(prefs.reviewSwipeLeftAction, DEFAULT_SWIPE_LEFT_ACTION)
            : state.reviewSwipeLeftAction,
        reviewSwipeRightAction:
          prefs?.reviewSwipeRightAction !== undefined
            ? normalizeReviewSwipeAction(prefs.reviewSwipeRightAction, DEFAULT_SWIPE_RIGHT_ACTION)
            : state.reviewSwipeRightAction,
        mcqShuffleOptions:
          prefs?.mcqShuffleOptions !== undefined
            ? Boolean(prefs.mcqShuffleOptions)
            : state.mcqShuffleOptions,
        cardAudioVolume:
          typeof prefs?.cardAudioVolume === 'number' && Number.isFinite(prefs.cardAudioVolume)
            ? Math.max(0, Math.min(100, Math.round(prefs.cardAudioVolume)))
            : state.cardAudioVolume,
        reviewFeedbackSound:
          prefs?.reviewFeedbackSound !== undefined
            ? Boolean(prefs.reviewFeedbackSound)
            : state.reviewFeedbackSound,
        reviewFeedbackSoundVolume:
          typeof prefs?.reviewFeedbackSoundVolume === 'number' &&
          Number.isFinite(prefs.reviewFeedbackSoundVolume)
            ? Math.max(0, Math.min(100, Math.round(prefs.reviewFeedbackSoundVolume)))
            : state.reviewFeedbackSoundVolume,
        showReviewRatingToast:
          prefs?.showReviewRatingToast !== undefined
            ? Boolean(prefs.showReviewRatingToast)
            : state.showReviewRatingToast,
        showReviewMilestones:
          prefs?.showReviewMilestones !== undefined
            ? Boolean(prefs.showReviewMilestones)
            : state.showReviewMilestones,
        zenSoundEnabled:
          prefs?.zenSoundEnabled !== undefined
            ? Boolean(prefs.zenSoundEnabled)
            : state.zenSoundEnabled,
        zenSfxVolume:
          typeof prefs?.zenSfxVolume === 'number' && Number.isFinite(prefs.zenSfxVolume)
            ? Math.max(0, Math.min(1, Math.round(prefs.zenSfxVolume * 100) / 100))
            : state.zenSfxVolume,
        zenAmbienceVolume:
          typeof prefs?.zenAmbienceVolume === 'number' && Number.isFinite(prefs.zenAmbienceVolume)
            ? Math.max(0, Math.min(1, Math.round(prefs.zenAmbienceVolume * 100) / 100))
            : state.zenAmbienceVolume,
        zenAmbience:
          prefs?.zenAmbience && ['silent', 'rain', 'wind', 'warmth'].includes(prefs.zenAmbience)
            ? prefs.zenAmbience
            : state.zenAmbience,
        supportPrompt:
          prefs?.supportPrompt !== undefined
            ? normalizeSupportPromptState(prefs.supportPrompt)
            : state.supportPrompt,
        lastSeenWhatsNewId:
          prefs?.lastSeenWhatsNewId !== undefined
            ? normalizeWhatsNewId(prefs.lastSeenWhatsNewId)
            : state.lastSeenWhatsNewId,
        whatsNewHydrated: dashValid ? true : state.whatsNewHydrated,
        onboardingCompletedId:
          prefs?.onboardingCompletedId !== undefined
            ? normalizeOnboardingId(prefs.onboardingCompletedId)
            : state.onboardingCompletedId,
        onboardingHydrated: dashValid ? true : state.onboardingHydrated,
        quickGuideSeen:
          prefs?.quickGuideSeen !== undefined
            ? Boolean(prefs.quickGuideSeen)
            : state.quickGuideSeen,
        studyGoalHintSeen:
          dashValid && (dash!.studyGoals?.goals?.length ?? 0) > 0
            ? true
            : prefs?.studyGoalHintSeen !== undefined
            ? Boolean(prefs.studyGoalHintSeen)
            : state.studyGoalHintSeen,
        ...(dashValid &&
        prefs?.onboardingCompletedId !== undefined &&
        isOnboardingCompleted(prefs.onboardingCompletedId) &&
        state.onboardingModalOpen &&
        !state.onboardingManualOpen
          ? { onboardingModalOpen: false }
          : {}),
        debugModeUnlocked: Boolean(prefs?.debugMode) || state.debugModeUnlocked,
        envInfo: dash?.envInfo || state.envInfo,
        lastSyncedTimestamp: genuineSyncTs,
        lastSyncedText: genuineSyncTs > 0
          ? formatRelativeSyncLabel(genuineSyncTs, effectiveLang, Math.max(Date.now(), genuineSyncTs))
          : translate(effectiveLang, 'notSyncedShort'),
        dashboard: dashValid
          ? {
              ...dash!,
              synced: genuineSyncTs > 0,
              syncedAt: genuineSyncTs,
              decks: orderedDecks,
              studyGoals: dash!.studyGoals || state.dashboard.studyGoals || EMPTY_DASHBOARD.studyGoals,
            }
          : EMPTY_DASHBOARD,
        dayBoundary: nextBoundary ?? null,
        pendingDayRollover: nextPendingRollover,
        reviewSessionDayKey:
          state.inReviewMode && state.reviewSessionDayKey === null && nextBoundary?.available
            ? nextBoundary.schedToday
            : state.reviewSessionDayKey,
        ...(searchRes
          ? {
              libraryCards: realCards,
              libraryTotalCount: searchRes.collectionTotal ?? searchRes.total ?? realCards.length,
              libraryFilteredCount: searchRes.filteredCount ?? realCards.length,
              libraryFacetCounts: searchRes.facetCounts ?? state.libraryFacetCounts,
              libraryHasMoreFromBackend: Boolean(searchRes.hasMore),
              libraryAllTags: searchRes.allTags || dash?.allTags || state.libraryAllTags,
              libraryLoaded: true,
              libraryStale: false,
              libraryLoadingMore: false,
            }
          : {
              libraryStale: options?.skipLibraryRefresh ? state.libraryStale : true,
              libraryAllTags:
                Array.isArray(dash?.allTags) && dash!.allTags!.length > 0
                  ? dash!.allTags!
                  : state.libraryAllTags,
            }),
        cmdKResults: state.cmdKQuery.trim() ? state.cmdKResults : [],
      });

      setZenSfxVolume(state.zenSfxVolume);
      setZenAmbienceVolume(state.zenAmbienceVolume);
      setReviewFeedbackAudioVolume(state.reviewFeedbackSoundVolume);

      if (rolledOver) {
        clearSnoozeWakeTimer();
        if (Object.keys(state.snoozedCards).length > 0) {
          setAppState({ snoozedCards: {} });
        }
      }
      if (rolledOver && !state.inReviewMode && nextBoundary?.available) {
        notifyDayRolloverOnce(nextBoundary.schedToday);
      }

      const reviewScope = nativeDeckChangedInReview
        ? nativeDeckId!
        : state.reviewScopeDeckId || nextActiveDeckId || '';
      const shouldRefreshActiveQueue =
        !options?.skipReviewQueueRefresh &&
        state.inReviewMode &&
        (!state.isSessionComplete || nativeDeckChangedInReview) &&
        !state.isPreviewSession &&
        !state.scopedSessionCardIds &&
        !rolledOver &&
        !nextPendingRollover &&
        Boolean(reviewScope);

      if (shouldRefreshActiveQueue) {
        try {
          const refreshSessionSeq = resetReviewQueueHydration();
          const freshReviewRes = await callAnki<{
            cards: ReviewCardItem[];
            remainingCardIds?: string[];
            totalDue: number;
            error?: string;
          }>(
            'start_review',
            {
              deckId: reviewScope,
              includePreviewWhenEmpty: false,
              initialBatchSize: REVIEW_INITIAL_BATCH_SIZE,
            },
            { timeoutMs: REVIEW_QUEUE_TIMEOUT_MS }
          );
          if (reqGen !== state.profileGeneration) {
            return;
          }
          if (
            freshReviewRes &&
            Array.isArray(freshReviewRes.cards) &&
            getAppState().inReviewMode &&
            !getAppState().pendingDayRollover
          ) {
            const nowMs = Date.now();
            const filteredFreshCards = freshReviewRes.cards.filter(
              (c) => !isCardActivelySnoozed(c.id, getAppState().snoozedCards, nowMs)
            );
            if (freshReviewRes.error && filteredFreshCards.length === 0) {
              setAppState({
                reviewQueue: [],
                currentCardIndex: 0,
                reviewLoading: false,
                reviewLoadError: freshReviewRes.error,
                isSessionComplete: false,
                isCardFlipped: false,
                inlineEditing: false,
                editingField: null,
                slashMenuOpen: false,
              });
            } else if (filteredFreshCards.length === 0) {
              setAppState({
                reviewQueue: [],
                currentCardIndex: 0,
                reviewLoading: false,
                reviewLoadError: null,
                isSessionComplete: true,
                isCardFlipped: false,
                inlineEditing: false,
                editingField: null,
                slashMenuOpen: false,
              });
            } else {
              setAppState((prev) => {
                if (!prev.inReviewMode || prev.pendingDayRollover) return {};
                const newQueue = filteredFreshCards;
                const activeCardId = prev.reviewQueue[prev.currentCardIndex]?.id;
                const matchedIdx = activeCardId
                  ? newQueue.findIndex((c) => c.id === activeCardId)
                  : -1;
                const stayedOnSameCard = matchedIdx >= 0;
                return {
                  reviewQueue: newQueue,
                  currentCardIndex: stayedOnSameCard ? matchedIdx : 0,
                  reviewLoading: false,
                  reviewLoadError: null,
                  isSessionComplete: false,
                  ...(stayedOnSameCard
                    ? {}
                    : {
                        isCardFlipped: false,
                        inlineEditing: false,
                        editingField: null,
                        slashMenuOpen: false,
                        cardShownAtMs: Date.now(),
                      }),
                };
              });
              if (
                Array.isArray(freshReviewRes.remainingCardIds) &&
                freshReviewRes.remainingCardIds.length > 0
              ) {
                startBackgroundQueueHydration(
                  freshReviewRes.remainingCardIds,
                  false,
                  refreshSessionSeq,
                  reqGen
                );
              }
            }
          }
        } catch (err: any) {
          if (reqGen === state.profileGeneration && nativeDeckChangedInReview && getAppState().inReviewMode) {
            setAppState({
              reviewQueue: [],
              currentCardIndex: 0,
              reviewLoading: false,
              reviewLoadError: String(err?.message || tState('reviewLoadFailedTitle')),
              isSessionComplete: false,
            });
          }
        }
      }

      const safetyWarning = dash?.safetyWarning;
      if (safetyWarning) {
        showToast(tState('autoSaved'));
      }

      // Fetch comprehensive statistics after first-screen Dashboard paint & reveal animation settle
      if (!silent) {
        setTimeout(() => {
          if (reqGen !== state.profileGeneration) return;
          appActions.refreshStatistics(effectiveLang);
        }, 450);
      } else {
        appActions.refreshStatistics(effectiveLang);
      }
    } catch {
      if (reqGen !== state.profileGeneration) return;
      coldStartInProgress = false;
      setAppState({ isLoading: false, isInitialSyncing: false, syncJustFinished: false, syncRevealCards: false });
    }
  },

  async refreshStatistics(
    langOverride?: string,
    deckIdOverride?: string,
    periodOverride?: StatsPeriod,
    rollback?: { statsDeckId: string; statsPeriod: StatsPeriod }
  ) {
    const targetDeckId = deckIdOverride !== undefined ? deckIdOverride : state.statsDeckId || 'all';
    const targetPeriod: StatsPeriod =
      periodOverride !== undefined ? periodOverride : state.statsPeriod || '30d';
    if (!isAnkiNativeEnv()) {
      setAppState({ statsDeckId: targetDeckId, statsPeriod: targetPeriod, statsLoading: false });
      return;
    }
    const reqGen = state.profileGeneration;
    const reqSeq = ++statsRequestSeq;
    setAppState({ statsLoading: true });
    try {
      const stats = await callAnki<AdvancedStatsData>('get_statistics', {
        language:
          langOverride ||
          (state.languagePref === 'auto' ? state.resolvedLang : state.languagePref),
        deckId: targetDeckId,
        period: targetPeriod,
      });
      if (reqGen !== state.profileGeneration || reqSeq !== statsRequestSeq) return;
      if (stats && stats.maturityBreakdown) {
        setAppState((prev) => ({
          advancedStats: stats,
          statsLoading: false,
          dashboard:
            targetDeckId === 'all'
              ? {
                  ...prev.dashboard,
                  advancedStats: stats,
                }
              : prev.dashboard,
        }));
      } else {
        setAppState({
          statsLoading: false,
          ...(rollback ? rollback : {}),
        });
        if (rollback) {
          showToast(tState('operationFailedToast'));
        }
      }
    } catch {
      if (reqGen === state.profileGeneration && reqSeq === statsRequestSeq) {
        setAppState({
          statsLoading: false,
          ...(rollback ? rollback : {}),
        });
        if (rollback) {
          showToast(tState('operationFailedToast'));
        }
      }
    }
  },

  setStatsDeckFilter(deckId: string) {
    const normalized = deckId && deckId.trim() ? deckId.trim() : 'all';
    if (
      normalized === state.statsDeckId &&
      state.advancedStats.summary?.deckId === normalized &&
      (state.advancedStats.summary?.period || '30d') === state.statsPeriod
    ) {
      return;
    }
    const prevRollback = { statsDeckId: state.statsDeckId, statsPeriod: state.statsPeriod };
    setAppState({ statsDeckId: normalized });
    void appActions.refreshStatistics(undefined, normalized, state.statsPeriod, prevRollback);
  },

  setStatsPeriod(period: StatsPeriod) {
    const normalized: StatsPeriod =
      period === '7d' || period === '30d' || period === '90d' || period === 'all' ? period : '30d';
    if (
      normalized === state.statsPeriod &&
      state.advancedStats.summary?.period === normalized &&
      (state.advancedStats.summary?.deckId || 'all') === state.statsDeckId
    ) {
      return;
    }
    const prevRollback = { statsDeckId: state.statsDeckId, statsPeriod: state.statsPeriod };
    setAppState({ statsPeriod: normalized });
    void appActions.refreshStatistics(undefined, state.statsDeckId, normalized, prevRollback);
  },

  async refreshDashboard(silent = true) {
    return this.initFromAnki(silent);
  },

  async checkDayRollover(source = 'frontend') {
    if (!isAnkiNativeEnv() || state.isInitialSyncing || state.syncing) return;
    if (rolloverCheckInFlight) return rolloverCheckInFlight;

    rolloverCheckInFlight = (async () => {
      try {
        const prevBoundary = state.dayBoundary;
        const res = await callAnki<DayRolloverCheckResult>('check_day_rollover', {
          source,
          schedToday: prevBoundary?.available ? prevBoundary.schedToday : undefined,
          dayCutoff: prevBoundary?.available ? prevBoundary.dayCutoff : undefined,
        });
        if (!res?.dayBoundary?.available) return;
        const clientShifted = isRolloverTransition(prevBoundary, res.dayBoundary);
        if (res.changed || clientShifted) {
          await appActions.handleDayChanged({
            source: res.source || source,
            reason: clientShifted ? 'rollover' : res.reason,
            dayBoundary: res.dayBoundary,
          });
        } else if (
          !prevBoundary?.available ||
          prevBoundary.dayCutoff !== res.dayBoundary.dayCutoff
        ) {
          setAppState({ dayBoundary: res.dayBoundary });
        }
      } catch {}
    })().finally(() => {
      rolloverCheckInFlight = null;
    });
    return rolloverCheckInFlight;
  },

  async handleDayChanged(detail?: {
    source?: string;
    reason?: string;
    dayBoundary?: DayBoundaryInfo;
  }) {
    const nextBoundary = detail?.dayBoundary;
    if (!nextBoundary?.available) {
      if (isAnkiNativeEnv()) {
        await appActions.initFromAnki(true);
      }
      return;
    }

    const prevBoundary = state.dayBoundary;
    const isRollover =
      detail?.reason === 'rollover' || isRolloverTransition(prevBoundary, nextBoundary);

    if (
      prevBoundary?.available &&
      prevBoundary.schedToday === nextBoundary.schedToday &&
      prevBoundary.dayCutoff === nextBoundary.dayCutoff &&
      !isRollover
    ) {
      return;
    }

    const nextPending =
      isRollover && state.inReviewMode && !state.isPreviewSession
        ? buildPendingRollover(
            prevBoundary?.available
              ? prevBoundary.schedToday
              : state.reviewSessionDayKey ?? nextBoundary.schedToday - 1,
            nextBoundary,
            detail?.source
          )
        : !state.inReviewMode
        ? null
        : state.pendingDayRollover;

    setAppState({
      dayBoundary: nextBoundary,
      pendingDayRollover: nextPending,
    });

    if (isAnkiNativeEnv()) {
      await appActions.initFromAnki(true, { skipReviewQueueRefresh: true });
    }

    if (isRollover && !state.inReviewMode) {
      notifyDayRolloverOnce(nextBoundary.schedToday);
    }
  },

  async updatePreferences(patch: {
    theme?: ThemeMode;
    accentColor?: AccentColor;
    language?: LanguageOption;
    customNickname?: string;
    customAvatar?: CustomAvatarConfig;
    collapsedDeckIds?: string[];
    deckOrderIds?: string[];
    sidebarCollapsed?: boolean;
    compatMode?: boolean;
    cardRenderMode?: 'native' | 'minimal';
    showShortcutHints?: boolean;
    showIllustrations?: boolean;
    continuousCardCreation?: boolean;
    showDashboardTips?: boolean;
    tipsHiddenOn?: string;
    analyticsEnabled?: boolean;
    answerButtonMode?: 'binary' | 'four';
    autoPlayFrontAudio?: boolean;
    autoPlayBackAudio?: boolean;
    cardAudioVolume?: number;
    reviewStageWidth?: ReviewStageWidth;
    reviewContentScale?: ReviewContentScale;
    reviewFontFamily?: ReviewFontFamily;
    reviewLineHeight?: ReviewLineHeight;
    reviewTextAlign?: ReviewTextAlign;
    cardPaperStyle?: CardPaperStyle;
    reviewDockPosition?: ReviewDockPosition;
    reviewSwipeGestures?: boolean;
    reviewSwipeLeftAction?: ReviewSwipeAction;
    reviewSwipeRightAction?: ReviewSwipeAction;
    mcqShuffleOptions?: boolean;
    reviewFeedbackSound?: boolean;
    reviewFeedbackSoundVolume?: number;
    showReviewRatingToast?: boolean;
    showReviewMilestones?: boolean;
    supportPrompt?: SupportPromptState;
    lastSeenWhatsNewId?: string;
    onboardingCompletedId?: string;
    quickGuideSeen?: boolean;
    studyGoalHintSeen?: boolean;
  }): Promise<boolean> {
    const normalizedTheme = patch.theme !== undefined ? normalizeThemeMode(patch.theme) : undefined;
    const nextLangPref = patch.language !== undefined ? patch.language : state.languagePref;
    const nextResolvedLang = resolveLanguage(nextLangPref, state.dashboard.language);
    const normalizedAvatar =
      patch.customAvatar !== undefined
        ? normalizeCustomAvatarConfig(patch.customAvatar)
        : undefined;
    const prevAvatar = state.customAvatar;
    const normalizedDeckOrderIds =
      patch.deckOrderIds !== undefined ? normalizeDeckOrderIds(patch.deckOrderIds) : undefined;

    setAppState({
      ...(normalizedTheme ? { theme: normalizedTheme } : {}),
      ...(patch.accentColor ? { accentColor: patch.accentColor } : {}),
      ...(patch.language ? { languagePref: patch.language, resolvedLang: nextResolvedLang } : {}),
      ...(patch.customNickname !== undefined ? { customNickname: patch.customNickname } : {}),
      ...(normalizedAvatar !== undefined ? { customAvatar: normalizedAvatar } : {}),
      ...(patch.collapsedDeckIds ? { collapsedDeckIds: patch.collapsedDeckIds } : {}),
      ...(normalizedDeckOrderIds !== undefined
        ? {
            deckOrderIds: normalizedDeckOrderIds,
            decks: applyDeckOrder(state.decks, normalizedDeckOrderIds),
            dashboard: {
              ...state.dashboard,
              decks: applyDeckOrder(state.dashboard.decks, normalizedDeckOrderIds),
            },
          }
        : {}),
      ...(patch.sidebarCollapsed !== undefined
        ? { sidebarCollapsed: Boolean(patch.sidebarCollapsed) }
        : {}),
      ...(patch.compatMode !== undefined
        ? { compatMode: Boolean(patch.compatMode) }
        : {}),
      ...(patch.showShortcutHints !== undefined ? { showShortcutHints: patch.showShortcutHints } : {}),
      ...(patch.showIllustrations !== undefined
        ? { showIllustrations: Boolean(patch.showIllustrations) }
        : {}),
      ...(patch.continuousCardCreation !== undefined
        ? { continuousCardCreation: Boolean(patch.continuousCardCreation) }
        : {}),
      ...(patch.showDashboardTips !== undefined
        ? {
            showDashboardTips: Boolean(patch.showDashboardTips),
            ...(patch.showDashboardTips && patch.tipsHiddenOn === undefined
              ? { tipsHiddenOn: '' }
              : {}),
          }
        : {}),
      ...(patch.tipsHiddenOn !== undefined ? { tipsHiddenOn: patch.tipsHiddenOn } : {}),
      ...(patch.analyticsEnabled !== undefined ? { analyticsEnabled: patch.analyticsEnabled } : {}),
      ...(patch.answerButtonMode !== undefined ? { answerButtonMode: patch.answerButtonMode } : {}),
      ...(patch.autoPlayFrontAudio !== undefined
        ? { autoPlayFrontAudio: Boolean(patch.autoPlayFrontAudio) }
        : {}),
      ...(patch.autoPlayBackAudio !== undefined
        ? { autoPlayBackAudio: Boolean(patch.autoPlayBackAudio) }
        : {}),
      ...(patch.reviewStageWidth !== undefined ? { reviewStageWidth: patch.reviewStageWidth } : {}),
      ...(patch.reviewContentScale !== undefined ? { reviewContentScale: patch.reviewContentScale } : {}),
      ...(patch.reviewFontFamily !== undefined ? { reviewFontFamily: patch.reviewFontFamily } : {}),
      ...(patch.reviewLineHeight !== undefined ? { reviewLineHeight: patch.reviewLineHeight } : {}),
      ...(patch.reviewTextAlign !== undefined ? { reviewTextAlign: patch.reviewTextAlign } : {}),
      ...(patch.cardPaperStyle !== undefined
        ? { cardPaperStyle: normalizeCardPaperStyle(patch.cardPaperStyle) }
        : {}),
      ...(patch.reviewDockPosition !== undefined ? { reviewDockPosition: patch.reviewDockPosition } : {}),
      ...(patch.reviewSwipeGestures !== undefined
        ? { reviewSwipeGestures: Boolean(patch.reviewSwipeGestures) }
        : {}),
      ...(patch.reviewSwipeLeftAction !== undefined
        ? {
            reviewSwipeLeftAction: normalizeReviewSwipeAction(
              patch.reviewSwipeLeftAction,
              DEFAULT_SWIPE_LEFT_ACTION
            ),
          }
        : {}),
      ...(patch.reviewSwipeRightAction !== undefined
        ? {
            reviewSwipeRightAction: normalizeReviewSwipeAction(
              patch.reviewSwipeRightAction,
              DEFAULT_SWIPE_RIGHT_ACTION
            ),
          }
        : {}),
      ...(patch.mcqShuffleOptions !== undefined
        ? { mcqShuffleOptions: Boolean(patch.mcqShuffleOptions) }
        : {}),
      ...(patch.cardAudioVolume !== undefined
        ? {
            cardAudioVolume: Math.max(
              0,
              Math.min(100, Math.round(Number(patch.cardAudioVolume) || 0))
            ),
          }
        : {}),
      ...(patch.reviewFeedbackSound !== undefined
        ? { reviewFeedbackSound: Boolean(patch.reviewFeedbackSound) }
        : {}),
      ...(patch.reviewFeedbackSoundVolume !== undefined
        ? {
            reviewFeedbackSoundVolume: Math.max(
              0,
              Math.min(100, Math.round(Number(patch.reviewFeedbackSoundVolume) || 0))
            ),
          }
        : {}),
      ...(patch.showReviewRatingToast !== undefined
        ? { showReviewRatingToast: Boolean(patch.showReviewRatingToast) }
        : {}),
      ...(patch.showReviewMilestones !== undefined
        ? { showReviewMilestones: Boolean(patch.showReviewMilestones) }
        : {}),
      ...(patch.supportPrompt !== undefined
        ? { supportPrompt: normalizeSupportPromptState(patch.supportPrompt) }
        : {}),
      ...(patch.lastSeenWhatsNewId !== undefined
        ? { lastSeenWhatsNewId: normalizeWhatsNewId(patch.lastSeenWhatsNewId) }
        : {}),
      ...(patch.onboardingCompletedId !== undefined
        ? { onboardingCompletedId: normalizeOnboardingId(patch.onboardingCompletedId) }
        : {}),
      ...(patch.quickGuideSeen !== undefined
        ? { quickGuideSeen: Boolean(patch.quickGuideSeen) }
        : {}),
      ...(patch.studyGoalHintSeen !== undefined
        ? { studyGoalHintSeen: Boolean(patch.studyGoalHintSeen) }
        : {}),
    });

    if (patch.reviewFeedbackSoundVolume !== undefined) {
      setReviewFeedbackAudioVolume(state.reviewFeedbackSoundVolume);
    }

    if (isAnkiNativeEnv()) {
      const reqGen = state.profileGeneration;
      try {
        const bridgePatch = {
          ...patch,
          ...(normalizedAvatar !== undefined ? { customAvatar: normalizedAvatar } : {}),
          ...(normalizedDeckOrderIds !== undefined ? { deckOrderIds: normalizedDeckOrderIds } : {}),
        };
        const res = await callAnki<{ saved?: boolean; preferences?: UserPreferences }>(
          'save_preferences',
          bridgePatch
        );
        if (reqGen !== state.profileGeneration) return false;
        if (normalizedAvatar !== undefined && res?.preferences?.customAvatar !== undefined) {
          setAppState({
            customAvatar: normalizeCustomAvatarConfig(res.preferences.customAvatar),
          });
        }
        if (patch.language !== undefined || patch.customNickname !== undefined) {
          await appActions.initFromAnki(false);
        }
        if (normalizedAvatar !== undefined) {
          if (normalizedAvatar.kind !== 'initial') {
            trackAnalytics('feature_use', { feature: 'avatar_custom' });
          }
          showToast(
            tState(
              normalizedAvatar.kind === 'initial' ? 'avatarResetToast' : 'avatarSavedToast'
            )
          );
        }
        if (patch.theme !== undefined || patch.accentColor !== undefined) {
          trackAnalytics('feature_use', { feature: 'theme_change' });
        }
        if (patch.language !== undefined) {
          trackAnalytics('feature_use', { feature: 'language_change' });
        }
        if (patch.cardPaperStyle !== undefined) {
          trackAnalytics('feature_use', { feature: 'card_paper_style' });
        }
        if (
          patch.reviewStageWidth !== undefined ||
          patch.reviewContentScale !== undefined ||
          patch.reviewFontFamily !== undefined ||
          patch.reviewLineHeight !== undefined ||
          patch.reviewTextAlign !== undefined ||
          patch.reviewDockPosition !== undefined ||
          patch.reviewSwipeGestures !== undefined ||
          patch.reviewSwipeLeftAction !== undefined ||
          patch.reviewSwipeRightAction !== undefined ||
          patch.mcqShuffleOptions !== undefined ||
          patch.reviewFeedbackSound !== undefined ||
          patch.showReviewRatingToast !== undefined ||
          patch.showReviewMilestones !== undefined ||
          patch.answerButtonMode !== undefined
        ) {
          trackAnalytics('feature_use', { feature: 'view_tuning' });
        }
        if (patch.autoPlayFrontAudio !== undefined || patch.autoPlayBackAudio !== undefined) {
          trackAnalytics('feature_use', { feature: 'audio_autoplay' });
        }
        return true;
      } catch {
        if (normalizedAvatar !== undefined) {
          setAppState({ customAvatar: prevAvatar });
          if (normalizedAvatar.kind === 'image') {
            showToast(tState('avatarUploadTooLargeToast'));
          }
          return false;
        }
        return false;
      }
    }

    if (normalizedAvatar !== undefined) {
      showToast(
        tState(
          normalizedAvatar.kind === 'initial' ? 'avatarResetToast' : 'avatarSavedToast'
        )
      );
    }
    return true;
  },

  async saveAvatarFromImageSource(
    source: File | Blob | string,
    options?: CropAvatarOptions
  ): Promise<boolean> {
    try {
      const dataUrl = await cropImageToSquareAvatarDataUrl(source, options);
      return await appActions.updatePreferences({
        customAvatar: { kind: 'image', dataUrl },
      });
    } catch (err) {
      if (err instanceof AvatarImageError && err.code === 'invalid_type') {
        showToast(tState('avatarUploadInvalidToast'));
      } else {
        showToast(tState('avatarUploadTooLargeToast'));
      }
      return false;
    }
  },

  async pickNativeAvatarDataUrl(onFallbackToFilePicker?: () => void): Promise<string | null> {
    if (!isAnkiNativeEnv()) {
      onFallbackToFilePicker?.();
      return null;
    }
    try {
      const res = await callAnki<PickAvatarImageResult>('pick_avatar_image', {}, { timeoutMs: 0 });
      if (res?.unsupported) {
        onFallbackToFilePicker?.();
        return null;
      }
      if (res?.canceled || (!res?.picked && !res?.error && !res?.dataUrl)) {
        return null;
      }
      if (res?.error) {
        if (
          res.errorCode === 'invalid_type' ||
          /svg|format|mime|type|ext|unsupported|header|raster|invalid/i.test(String(res.error))
        ) {
          showToast(tState('avatarUploadInvalidToast'));
        } else {
          showToast(tState('avatarUploadTooLargeToast'));
        }
        return null;
      }
      if (res?.picked && res.dataUrl) {
        return res.dataUrl;
      }
      return null;
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (/unknown action/i.test(msg)) {
        onFallbackToFilePicker?.();
        return null;
      }
      if (/svg|format|mime|type|ext|unsupported|header|raster|invalid/i.test(msg)) {
        showToast(tState('avatarUploadInvalidToast'));
      } else {
        showToast(tState('avatarUploadTooLargeToast'));
      }
      return null;
    }
  },

  async pickNativeAvatarImage(onFallbackToFilePicker?: () => void): Promise<boolean> {
    const dataUrl = await appActions.pickNativeAvatarDataUrl(onFallbackToFilePicker);
    if (!dataUrl) return false;
    return await appActions.saveAvatarFromImageSource(dataUrl);
  },

  searchLibraryDebounced(overrides?: {
    query?: string;
    status?: 'all' | 'due' | 'new' | 'suspended' | 'review' | 'buried' | 'completed';
    difficulty?: 'all' | 'high' | 'medium' | 'low';
    flag?: FlagFilterValue;
    tag?: string;
    deckId?: string;
    sortBy?: LibrarySortOption;
  }) {
    trackAnalytics('feature_use', { feature: 'library_search' });
    const nextQuery = overrides?.query !== undefined ? overrides.query : state.librarySearchQuery;
    const nextStatus = overrides?.status !== undefined ? overrides.status : state.filterStatus;
    const nextDifficulty =
      overrides?.difficulty !== undefined ? overrides.difficulty : state.filterDifficulty;
    const nextFlag = overrides?.flag !== undefined ? overrides.flag : state.filterFlag;
    const nextTag = overrides?.tag !== undefined ? overrides.tag : state.filterTag;
    const nextDeckId = overrides?.deckId !== undefined ? overrides.deckId : state.filterDeckId;
    const nextSortBy = overrides?.sortBy !== undefined ? overrides.sortBy : state.librarySortBy;

    cancelPendingLibraryRequests();
    const reqSeq = libraryRequestSeq;
    const reqGen = state.profileGeneration;

    const filterScopeChanged =
      nextQuery !== state.librarySearchQuery ||
      nextStatus !== state.filterStatus ||
      nextDifficulty !== state.filterDifficulty ||
      nextFlag !== state.filterFlag ||
      nextTag !== state.filterTag ||
      nextDeckId !== state.filterDeckId;

    setAppState({
      librarySearchQuery: nextQuery,
      filterStatus: nextStatus,
      filterDifficulty: nextDifficulty,
      filterFlag: nextFlag,
      filterTag: nextTag,
      filterDeckId: nextDeckId,
      librarySortBy: nextSortBy,
      libraryVisibleCount: LIBRARY_VISIBLE_STEP,
      libraryLoadingMore: false,
      ...(filterScopeChanged
        ? {
            selectedCardIds: [],
            libraryAllFilteredSelected: false,
            librarySelectingAllMatching: false,
            libraryExpandedSelectedCardIds: null,
          }
        : {}),
    });

    const isMeaningfulUserFilter =
      Boolean(overrides) &&
      filterScopeChanged &&
      Boolean(
        nextQuery.trim() ||
          nextStatus !== 'all' ||
          nextDifficulty !== 'all' ||
          nextFlag !== 'all' ||
          nextTag !== 'all' ||
          nextDeckId !== 'all'
      );
    if (isMeaningfulUserFilter) {
      trackSupportWorkspaceActivity({ throttleSearchMs: 3500, markTaskCompleted: true });
    }

    if (!isAnkiNativeEnv()) return;

    setAppState({ librarySearching: true });

    libraryDebounceTimer = setTimeout(async () => {
      libraryDebounceTimer = null;
      if (reqSeq !== libraryRequestSeq || reqGen !== state.profileGeneration) return;
      try {
        const res = await callAnki<{
          total: number;
          collectionTotal?: number;
          filteredCount: number;
          facetCounts?: LibraryFacetCounts | null;
          hasMore: boolean;
          cards: LibraryCardItem[];
          allTags: string[];
          cardStyles?: Record<string, string>;
          cardFrontStyles?: Record<string, string>;
        }>('search_cards', {
          query: nextQuery,
          status: nextStatus,
          difficulty: nextDifficulty,
          flag: nextFlag,
          tag: nextTag,
          deckId: nextDeckId,
          sortBy: nextSortBy,
          offset: 0,
          limit: LIBRARY_PAGE_SIZE,
          includeFacets: true,
        });
        if (reqSeq !== libraryRequestSeq || reqGen !== state.profileGeneration) return;
        if (res && Array.isArray(res.cards)) {
          setAppState((prev) => ({
            libraryCards: res.cards,
            libraryTotalCount: res.collectionTotal ?? prev.libraryTotalCount,
            libraryFilteredCount: res.filteredCount ?? res.cards.length,
            libraryFacetCounts:
              res.facetCounts !== undefined && res.facetCounts !== null
                ? res.facetCounts
                : prev.libraryFacetCounts,
            libraryHasMoreFromBackend: Boolean(res.hasMore),
            libraryAllTags: res.allTags || prev.libraryAllTags,
            libraryCardStyles: { ...prev.libraryCardStyles, ...(res.cardStyles || {}) },
            libraryFrontCardStyles: {
              ...prev.libraryFrontCardStyles,
              ...(res.cardFrontStyles || {}),
            },
            libraryLoaded: true,
            libraryStale: false,
            librarySearching: false,
            libraryLoadingMore: false,
          }));
        } else {
          setAppState({ librarySearching: false, libraryLoadingMore: false });
        }
      } catch {
        if (reqSeq !== libraryRequestSeq || reqGen !== state.profileGeneration) return;
        setAppState({ librarySearching: false, libraryLoadingMore: false });
      }
    }, 200);
  },

  resetLibraryFilters() {
    appActions.searchLibraryDebounced({
      query: '',
      status: 'all',
      difficulty: 'all',
      flag: 'all',
      tag: 'all',
      deckId: 'all',
      sortBy: DEFAULT_LIBRARY_SORT,
    });
  },

  async loadMoreLibraryCards() {
    if (state.libraryLoadingMore) return;

    const nextVisible = state.libraryVisibleCount + LIBRARY_VISIBLE_STEP;
    const needsBackendFetch =
      isAnkiNativeEnv() &&
      state.libraryHasMoreFromBackend &&
      nextVisible > state.libraryCards.length;

    if (!needsBackendFetch) {
      setAppState({ libraryVisibleCount: nextVisible });
      return;
    }

    const reqSeq = ++libraryRequestSeq;
    const reqGen = state.profileGeneration;
    const currentOffset = state.libraryCards.length;
    setAppState({ libraryLoadingMore: true });

    await yieldForPaint();
    if (reqSeq !== libraryRequestSeq || reqGen !== state.profileGeneration) return;

    try {
      const res = await callAnki<{
        total: number;
        filteredCount: number;
        hasMore: boolean;
        cards: LibraryCardItem[];
        cardStyles?: Record<string, string>;
        cardFrontStyles?: Record<string, string>;
      }>('search_cards', {
        query: state.librarySearchQuery,
        status: state.filterStatus,
        difficulty: state.filterDifficulty,
        flag: state.filterFlag,
        tag: state.filterTag,
        deckId: state.filterDeckId,
        sortBy: state.librarySortBy,
        offset: currentOffset,
        limit: LIBRARY_PAGE_SIZE,
        includeFacets: false,
      });
      if (reqSeq !== libraryRequestSeq || reqGen !== state.profileGeneration) return;

      if (res && Array.isArray(res.cards)) {
        setAppState((prev) => {
          const existingIds = new Set(prev.libraryCards.map((c) => c.id));
          const existingNotes = new Set(prev.libraryCards.map((c) => c.noteId || c.id));
          const appended = res.cards.filter(
            (c) => !existingIds.has(c.id) && !existingNotes.has(c.noteId || c.id)
          );
          const mergedCards = [...prev.libraryCards, ...appended];
          const hasMoreBackend = Boolean(res.hasMore) && appended.length > 0;
          return {
            libraryCards: mergedCards,
            libraryVisibleCount: hasMoreBackend
              ? nextVisible
              : Math.min(nextVisible, mergedCards.length),
            libraryFilteredCount: res.filteredCount ?? prev.libraryFilteredCount,
            libraryHasMoreFromBackend: hasMoreBackend,
            libraryCardStyles: { ...prev.libraryCardStyles, ...(res.cardStyles || {}) },
            libraryFrontCardStyles: {
              ...prev.libraryFrontCardStyles,
              ...(res.cardFrontStyles || {}),
            },
            libraryLoadingMore: false,
          };
        });
      } else {
        setAppState({ libraryLoadingMore: false });
      }
    } catch {
      if (reqSeq !== libraryRequestSeq || reqGen !== state.profileGeneration) return;
      setAppState({ libraryLoadingMore: false });
      showToast(tState('loadMoreCardsFailedToast'));
    }
  },

  searchCmdKDebounced(query: string, options?: { immediate?: boolean }) {
    cancelPendingCmdKSearch();
    const seq = cmdKRequestSeq;

    if (!query.trim()) {
      setAppState({
        ...EMPTY_CMDK_STATE,
        cmdKQuery: query,
      });
      return;
    }

    setAppState({ cmdKQuery: query, cmdKSelectedIndex: 0 });
    if (query.trim().length > 0) {
      trackSupportWorkspaceActivity({ throttleSearchMs: 3500, markTaskCompleted: true });
    }

    if (!isAnkiNativeEnv()) {
      const stripQuotes = (raw: string) =>
        raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')
          ? raw.slice(1, -1).replace(/\\(["\\])/g, '$1')
          : raw;
      const tokens =
        query
          .trim()
          .match(/(?:[^\s"]+|"(?:\\.|[^"\\])*")+/g)
          ?.filter(Boolean) || [];
      const matched = state.libraryCards.filter((c) => {
        const deckLower = (c.fullDeckName || c.deckName || '').toLowerCase();
        const shortDeckLower = (c.deckName || '').toLowerCase();
        const frontLower = (c.front || '').toLowerCase();
        const backLower = (c.back || '').toLowerCase();
        const tagsLower = (c.tags || []).map((tag) => tag.toLowerCase());
        return tokens.every((tok) => {
          const low = tok.toLowerCase();
          if (low === 'is:due') return c.status === 'due' && !c.suspended && !c.buried;
          if (low === 'is:new') return c.status === 'new' && !c.suspended && !c.buried;
          if (low === 'is:buried') return Boolean(c.buried || c.status === 'buried');
          if (low === 'is:suspended') return Boolean(c.suspended || c.status === 'suspended');
          if (low === 'is:review') return c.status === 'review' && !c.suspended && !c.buried;
          if (low.startsWith('deck:')) {
            const target = stripQuotes(tok.slice(5)).trim().toLowerCase();
            if (!target) return true;
            return (
              deckLower === target ||
              shortDeckLower === target ||
              deckLower.startsWith(`${target}::`)
            );
          }
          if (low.startsWith('tag:')) {
            const target = stripQuotes(tok.slice(4)).trim().toLowerCase();
            if (!target) return true;
            return tagsLower.some((tag) => tag === target || tag.startsWith(`${target}::`));
          }
          const plain = stripQuotes(tok).toLowerCase();
          return (
            frontLower.includes(plain) ||
            backLower.includes(plain) ||
            deckLower.includes(plain) ||
            tagsLower.some((tag) => tag.includes(plain))
          );
        });
      });
      setAppState({
        cmdKResults: matched,
        cmdKTotalCount: matched.length,
        cmdKSearching: false,
      });
      return;
    }

    setAppState({ cmdKSearching: true });
    trackAnalytics('feature_use', { feature: 'command_palette' });

    const runSearch = async () => {
      cmdKDebounceTimer = null;
      if (seq !== cmdKRequestSeq || !state.cmdKOpen) return;
      try {
        const res = await callAnki<{
          total: number;
          filteredCount: number;
          cards: LibraryCardItem[];
          cardStyles?: Record<string, string>;
          cardFrontStyles?: Record<string, string>;
        }>('search_cards', {
          query: query.trim(),
          status: 'all',
          difficulty: 'all',
          flag: 'all',
          tag: 'all',
          deckId: 'all',
          offset: 0,
          limit: 200,
          includeFacets: false,
        });
        if (seq !== cmdKRequestSeq || !state.cmdKOpen) return;
        if (res && Array.isArray(res.cards)) {
          const totalCount =
            typeof res.filteredCount === 'number' && Number.isFinite(res.filteredCount)
              ? Math.max(res.filteredCount, res.cards.length)
              : res.cards.length;
          setAppState({
            cmdKResults: res.cards,
            cmdKTotalCount: totalCount,
            cmdKCardStyles: res.cardStyles || {},
            cmdKFrontCardStyles: res.cardFrontStyles || {},
            cmdKSearching: false,
          });
        } else {
          setAppState({ cmdKSearching: false });
        }
      } catch {
        if (seq !== cmdKRequestSeq || !state.cmdKOpen) return;
        setAppState({ cmdKSearching: false });
      }
    };

    if (options?.immediate) {
      void runSearch();
    } else {
      cmdKDebounceTimer = setTimeout(runSearch, 180);
    }
  },

  handleNativeSyncStarted() {
    if (coldStartInProgress || state.isInitialSyncing) {
      activeStartupSyncWaiter?.onStarted();
      return;
    }
    if (state.syncing || pendingSyncFinishResolver) {
      return;
    }
    const lang = state.resolvedLang;
    setAppState({
      syncing: true,
      syncJustFinished: false,
      syncRevealCards: false,
      lastSyncedText: translate(lang, 'syncing'),
    });
  },

  handleNativeSyncFinished(detail?: {
    synced?: boolean;
    syncedAt?: number;
    error?: string;
    reason?: string;
  }) {
    const ok = detail?.synced !== false;

    if (ok) {
      const verifiedTs =
        typeof detail?.syncedAt === 'number' && detail.syncedAt > 0
          ? detail.syncedAt
          : Date.now();
      sessionVerifiedSyncTs = Math.max(sessionVerifiedSyncTs, verifiedTs);
    }

    if (pendingSyncFinishResolver) {
      const resolve = pendingSyncFinishResolver;
      pendingSyncFinishResolver = null;
      resolve({
        ok,
        syncedAt: detail?.syncedAt,
        error: detail?.error,
        reason: detail?.reason,
      });
      return;
    }

    if (activeStartupSyncWaiter) {
      const waiter = activeStartupSyncWaiter;
      activeStartupSyncWaiter = null;
      waiter.onFinished({
        ok,
        syncedAt: detail?.syncedAt,
        error: detail?.error,
        reason: detail?.reason,
      });
      return;
    }

    if (coldStartInProgress || state.isInitialSyncing) {
      coldStartSyncFinishedResult = {
        ok,
        syncedAt: detail?.syncedAt,
        error: detail?.error,
        reason: detail?.reason,
      };
      setAppState({ syncing: false });
      return;
    }

    setAppState({ syncing: false });

    if (!ok) {
      resetSyncIndicatorToSnapshot();
      if (detail?.error) {
        showToast(detail.error);
      }
      return;
    }

    const verifiedTs = sessionVerifiedSyncTs > 0 ? sessionVerifiedSyncTs : Date.now();
    setAppState({
      syncing: false,
      syncJustFinished: true,
      syncRevealCards: false,
      lastSyncedTimestamp: verifiedTs,
      lastSyncedText: formatRelativeSyncLabel(verifiedTs, state.resolvedLang, verifiedTs),
      dashboard: { ...state.dashboard, synced: true, syncedAt: verifiedTs },
    });
    scheduleSyncJustFinishedClear(2600);
    if (isAnkiNativeEnv()) {
      appActions.initFromAnki(true);
    }
  },

  async syncCollection() {
    if (state.syncing) return;
    trackAnalytics('feature_use', { feature: 'sync' });
    if (syncJustFinishedTimer) {
      clearTimeout(syncJustFinishedTimer);
      syncJustFinishedTimer = null;
    }
    setAppState({
      syncing: true,
      syncJustFinished: false,
      syncRevealCards: false,
      lastSyncedText: tState('syncing'),
    });

    const startTime = Date.now();
    const MIN_SYNC_VISUAL_MS = 1000;
    let safetyTimer: any = null;

    const finishPromise: Promise<NativeSyncFinishResult> = isAnkiNativeEnv()
      ? new Promise<NativeSyncFinishResult>((resolve) => {
          pendingSyncFinishResolver = resolve;
          safetyTimer = setTimeout(() => {
            if (pendingSyncFinishResolver === resolve) {
              pendingSyncFinishResolver = null;
              resolve({ ok: false, reason: 'timeout' });
            }
          }, 25000);
        })
      : Promise.resolve<NativeSyncFinishResult>({ ok: true, syncedAt: Date.now() });

    try {
      let syncRes: {
        synced?: boolean;
        triggeredNativeSync?: boolean;
        asyncPending?: boolean;
        mediaSyncInProgress?: boolean;
        requiresLogin?: boolean;
        syncedAt?: number;
      } = { synced: true };

      if (isAnkiNativeEnv()) {
        if (typeof requestAnimationFrame === 'function') {
          await new Promise<void>((resolve) => {
            requestAnimationFrame(() => setTimeout(resolve, 0));
          });
        }
        syncRes = await callAnki('sync');
      }

      if (syncRes?.requiresLogin) {
        if (safetyTimer) clearTimeout(safetyTimer);
        pendingSyncFinishResolver = null;
        resetSyncIndicatorToSnapshot();
        showToast(tState('syncCloudTitle'));
        return;
      }

      if (syncRes && syncRes.synced === false) {
        if (safetyTimer) clearTimeout(safetyTimer);
        pendingSyncFinishResolver = null;
        throw new Error(tState('notSyncedShort'));
      }

      if (syncRes?.mediaSyncInProgress) {
        if (safetyTimer) clearTimeout(safetyTimer);
        pendingSyncFinishResolver = null;
        const elapsed = Date.now() - startTime;
        if (elapsed < MIN_SYNC_VISUAL_MS) {
          await new Promise((resolve) => setTimeout(resolve, MIN_SYNC_VISUAL_MS - elapsed));
        }
        resetSyncIndicatorToSnapshot();
        showToast(tState('syncing'));
        return;
      }

      if (isAnkiNativeEnv() && syncRes && syncRes.asyncPending !== true && pendingSyncFinishResolver) {
        if (safetyTimer) clearTimeout(safetyTimer);
        const resolve = pendingSyncFinishResolver;
        pendingSyncFinishResolver = null;
        resolve({ ok: true, syncedAt: syncRes.syncedAt || Date.now() });
      }

      const [nativeResult] = await Promise.all([
        finishPromise,
        new Promise((resolve) => setTimeout(resolve, MIN_SYNC_VISUAL_MS)),
      ]);
      if (safetyTimer) clearTimeout(safetyTimer);

      if (!nativeResult.ok) {
        if (nativeResult.reason === 'timeout') {
          resetSyncIndicatorToSnapshot();
          if (isAnkiNativeEnv()) {
            appActions.initFromAnki(true);
          }
          return;
        }
        throw new Error(nativeResult.error || tState('notSyncedShort'));
      }

      const verifiedTs =
        typeof nativeResult.syncedAt === 'number' && nativeResult.syncedAt > 0
          ? nativeResult.syncedAt
          : sessionVerifiedSyncTs > 0
          ? sessionVerifiedSyncTs
          : Date.now();
      sessionVerifiedSyncTs = Math.max(sessionVerifiedSyncTs, verifiedTs);

      if (isAnkiNativeEnv()) {
        await appActions.initFromAnki(true);
      }

      setAppState({
        syncing: false,
        syncJustFinished: true,
        syncRevealCards: true,
        lastSyncedTimestamp: verifiedTs,
        lastSyncedText: formatRelativeSyncLabel(verifiedTs, state.resolvedLang, verifiedTs),
        dashboard: { ...state.dashboard, synced: true, syncedAt: verifiedTs },
      });

      scheduleSyncJustFinishedClear(2600);
    } catch (err: any) {
      if (safetyTimer) clearTimeout(safetyTimer);
      pendingSyncFinishResolver = null;
      const elapsed = Date.now() - startTime;
      if (elapsed < MIN_SYNC_VISUAL_MS) {
        await new Promise((resolve) => setTimeout(resolve, MIN_SYNC_VISUAL_MS - elapsed));
      }
      setAppState({
        syncing: false,
        syncJustFinished: false,
        syncRevealCards: false,
        lastSyncedText: tState('notSyncedShort'),
      });
      showToast(`${err?.message || tState('notSyncedShort')}`);
    }
  },

  openSettings(
    tab: 'appearance' | 'shortcuts' | 'sync' | 'maintenance' | 'native' | 'about' = 'appearance'
  ) {
    setAppState({ settingsOpen: true, settingsInitialTab: tab });
  },

  async triggerNativeImport() {
    if (isAnkiNativeEnv()) {
      trackAnalytics('feature_use', { feature: 'import_export' });
      try {
        const res = await callAnki<{ success: boolean; message?: string }>('trigger_native_import', {});
        showToast(res?.message || tState('settingsImportApkgTitle'));
        return res;
      } catch (err: any) {
        showToast(err?.message || tState('settingsImportApkgTitle'));
      }
    } else {
      showToast(tState('settingsImportApkgTitle'));
    }
  },

  async triggerNativeExport() {
    if (isAnkiNativeEnv()) {
      trackAnalytics('feature_use', { feature: 'import_export' });
      try {
        const res = await callAnki<{ success: boolean; message?: string }>('trigger_native_export', {});
        showToast(res?.message || tState('settingsExportApkgTitle'));
        return res;
      } catch (err: any) {
        showToast(err?.message || tState('settingsExportApkgTitle'));
      }
    } else {
      showToast(tState('settingsExportApkgTitle'));
    }
  },

  async ensureMcqNoteTypes(modes?: Array<'single' | 'multiple'>) {
    if (!isAnkiNativeEnv()) {
      showToast(tState('mcqTemplatesReadyToast'));
      return { success: true, models: [] };
    }
    try {
      const res = await callAnki<{ success?: boolean; models?: unknown[]; error?: string }>(
        'ensure_mcq_notetypes',
        modes && modes.length ? { modes } : {}
      );
      if (!res || res.success === false) {
        showToast(res?.error || tState('operationFailedToast'));
        return res;
      }
      void callAnki('get_note_types', {}).catch(() => {});
      showToast(tState('mcqTemplatesReadyToast'));
      return res;
    } catch (err: any) {
      showToast(err?.message || tState('operationFailedToast'));
      return { success: false, error: String(err) };
    }
  },

  async exportAiCardSkill(language?: string) {
    if (!isAnkiNativeEnv()) {
      showToast(tState('aiSkillExportDesktopOnlyToast'));
      return { saved: false, unsupported: true };
    }
    try {
      const res = await callAnki<{
        saved?: boolean;
        path?: string;
        canceled?: boolean;
        unsupported?: boolean;
        error?: string;
      }>('export_ai_card_skill', {
        filename: 'anki-studio-card-maker.zip',
        language: language || state.resolvedLang,
      });
      if (res?.saved) {
        trackAnalytics('feature_use', { feature: 'ai_skill_export' });
        showToast(tState('aiSkillExportedToast'));
        return res;
      }
      if (res?.canceled) {
        return res;
      }
      if (res?.unsupported) {
        showToast(tState('aiSkillExportDesktopOnlyToast'));
        return res;
      }
      showToast(res?.error || tState('operationFailedToast'));
      return res;
    } catch (err: any) {
      showToast(err?.message || tState('operationFailedToast'));
      return { saved: false, error: String(err) };
    }
  },

  async runMaintenanceAction(
    toolType:
      | 'check_db'
      | 'check_empty_cards'
      | 'clean_empty_cards'
      | 'check_media'
      | 'clean_unused_media'
      | 'open_native_tool',
    extraData?: Record<string, any>
  ) {
    if (isAnkiNativeEnv()) {
      trackAnalytics('feature_use', { feature: 'maintenance' });
      try {
        const res = await callAnki<any>('run_maintenance', {
          toolType,
          ...(extraData || {}),
        });
        if (res?.message) {
          showToast(res.message);
        }
        if (toolType === 'clean_empty_cards' || toolType === 'check_db') {
          await appActions.initFromAnki(true);
        }
        return res;
      } catch (err: any) {
        showToast(err?.message || tState('settingsMaintTitle'));
        return { success: false, toolType, error: String(err) };
      }
    }

    if (toolType === 'check_db') {
      const msg = `${tState('settingsCheckDbTitle')} (OK: ${state.libraryTotalCount})`;
      showToast(msg);
      return {
        success: true,
        toolType: 'check_db',
        status: 'ok',
        integrityResult: 'ok',
        cardCount: state.libraryTotalCount,
        noteCount: state.libraryTotalCount,
        revlogCount: state.dashboard.heatmap.totalYearReviews,
        message: msg,
      };
    }
    if (toolType === 'check_empty_cards' || toolType === 'clean_empty_cards') {
      const msg = `${tState('settingsEmptyCardsTitle')}: 0`;
      showToast(msg);
      return {
        success: true,
        toolType,
        emptyCount: 0,
        removedCount: 0,
        message: msg,
      };
    }
    if (toolType === 'check_media' || toolType === 'clean_unused_media') {
      const msg = `${tState('settingsCheckMediaTitle')}: 0`;
      showToast(msg);
      return {
        success: true,
        toolType,
        totalFiles: 0,
        referencedCount: 0,
        unusedCount: 0,
        missingCount: 0,
        unusedFiles: [],
        missingFiles: [],
        message: msg,
      };
    }
    return { success: true, toolType };
  },

  openVacationModal(tab: 'status' | 'history' = 'status') {
    setAppState({ vacationModalOpen: true, vacationModalTab: tab });
  },

  closeVacationModal() {
    setAppState({ vacationModalOpen: false });
  },

  openSupportPromptModal(
    testMode = false,
    source: SupportPromptTriggerSource = testMode ? 'manual' : 'review'
  ) {
    setAppState({
      supportPromptModalOpen: true,
      supportPromptModalTestMode: Boolean(testMode),
      supportPromptModalSource: source,
      supportPromptTaskCompleted: false,
    });
  },

  closeSupportPromptModal() {
    setAppState({
      supportPromptModalOpen: false,
      supportPromptModalTestMode: false,
      supportPromptModalSource: 'review',
      supportPromptTaskCompleted: false,
    });
  },

  openWhatsNewModal(manual = false) {
    setAppState({
      whatsNewModalOpen: true,
      whatsNewManualOpen: Boolean(manual),
      whatsNewShownThisSession: true,
    });
    trackAnalytics('feature_use', { feature: 'whats_new_open' });
    if (!manual && state.lastSeenWhatsNewId !== CURRENT_WHATS_NEW_ID) {
      void appActions.updatePreferences({ lastSeenWhatsNewId: CURRENT_WHATS_NEW_ID });
    }
  },

  closeWhatsNewModal() {
    setAppState({
      whatsNewModalOpen: false,
      whatsNewManualOpen: false,
    });
    if (state.lastSeenWhatsNewId !== CURRENT_WHATS_NEW_ID) {
      void appActions.updatePreferences({ lastSeenWhatsNewId: CURRENT_WHATS_NEW_ID });
    }
  },

  openOnboardingModal(manual = false) {
    setAppState({
      onboardingModalOpen: true,
      onboardingManualOpen: Boolean(manual),
      onboardingShownThisSession: true,
    });
    trackAnalytics('feature_use', { feature: 'onboarding_open' });
  },

  completeOnboardingModal(
    source?: 'skip' | 'explore' | 'start_study' | 'import_apkg' | 'create_card' | 'enter'
  ) {
    setAppState({
      onboardingModalOpen: false,
      onboardingManualOpen: false,
    });
    const patch: { onboardingCompletedId?: string; lastSeenWhatsNewId?: string } = {};
    if (!isOnboardingCompleted(state.onboardingCompletedId)) {
      patch.onboardingCompletedId = CURRENT_ONBOARDING_ID;
    }
    if (state.lastSeenWhatsNewId !== CURRENT_WHATS_NEW_ID) {
      patch.lastSeenWhatsNewId = CURRENT_WHATS_NEW_ID;
    }
    if (Object.keys(patch).length > 0) {
      void appActions.updatePreferences(patch);
    }
    trackAnalytics('feature_use', { feature: 'onboarding_complete' });
    if (source === 'start_study') {
      trackAnalytics('feature_use', { feature: 'onboarding_start_study' });
    } else if (source === 'skip') {
      trackAnalytics('feature_use', { feature: 'onboarding_skip' });
    } else if (source === 'explore' || source === 'enter') {
      trackAnalytics('feature_use', { feature: 'onboarding_explore' });
    }
  },

  openQuickGuide(opts?: { tab?: QuickGuideCategoryId; highlightItemId?: string | null }) {
    setAppState({
      quickGuideOpen: true,
      quickGuideInitialTab: opts?.tab ?? 'review',
      quickGuideHighlightItemId: opts?.highlightItemId ?? null,
    });
    if (!state.quickGuideSeen) {
      void appActions.updatePreferences({ quickGuideSeen: true });
    }
    trackAnalytics('feature_use', { feature: 'quick_guide_open' });
  },

  closeQuickGuide() {
    setAppState({
      quickGuideOpen: false,
      quickGuideHighlightItemId: null,
    });
  },

  _runGuidePrepare(prepare?: GuidePrepareAction) {
    if (!prepare) return;
    switch (prepare) {
      case 'open_settings_maintenance':
        setAppState({
          quickAddOpen: false,
          cmdKOpen: false,
          vacationModalOpen: false,
          icuModalOpen: false,
          studyGoalsModalOpen: false,
          settingsOpen: true,
          settingsInitialTab: 'maintenance',
        });
        break;
      case 'open_settings_answer':
        setAppState({
          quickAddOpen: false,
          cmdKOpen: false,
          vacationModalOpen: false,
          icuModalOpen: false,
          studyGoalsModalOpen: false,
          settingsOpen: true,
          settingsInitialTab: 'answer',
        });
        break;
      case 'open_settings_appearance':
        setAppState({
          quickAddOpen: false,
          cmdKOpen: false,
          vacationModalOpen: false,
          icuModalOpen: false,
          studyGoalsModalOpen: false,
          settingsOpen: true,
          settingsInitialTab: 'appearance',
        });
        break;
      case 'open_settings_native':
        setAppState({
          quickAddOpen: false,
          cmdKOpen: false,
          vacationModalOpen: false,
          icuModalOpen: false,
          studyGoalsModalOpen: false,
          settingsOpen: true,
          settingsInitialTab: 'native',
        });
        break;
      case 'open_decks':
        setAppState({
          settingsOpen: false,
          quickAddOpen: false,
          cmdKOpen: false,
          activeTab: 'decks',
        });
        break;
      case 'open_library':
        setAppState({
          settingsOpen: false,
          quickAddOpen: false,
          cmdKOpen: false,
          activeTab: 'library',
        });
        break;
      case 'open_stats':
        setAppState({
          settingsOpen: false,
          quickAddOpen: false,
          cmdKOpen: false,
          activeTab: 'stats',
        });
        break;
      case 'open_cmdk':
        setAppState({
          settingsOpen: false,
          quickAddOpen: false,
          cmdKOpen: true,
        });
        break;
      case 'open_quick_add':
        setAppState({
          settingsOpen: false,
          cmdKOpen: false,
        });
        appActions.openQuickAdd();
        break;
      case 'open_goals_create':
        setAppState({
          settingsOpen: false,
          quickAddOpen: false,
          cmdKOpen: false,
        });
        appActions.openStudyGoalsModal(null, 'create');
        break;
      case 'open_vacation':
        setAppState({
          settingsOpen: false,
          quickAddOpen: false,
          cmdKOpen: false,
        });
        appActions.openVacationModal('status');
        break;
      case 'open_rescue':
        setAppState({
          settingsOpen: false,
          quickAddOpen: false,
          cmdKOpen: false,
        });
        appActions.openIcuModal('rescue');
        break;
      case 'toggle_zen':
        setAppState({
          settingsOpen: false,
          quickAddOpen: false,
          cmdKOpen: false,
        });
        appActions.toggleZenMode();
        break;
      default:
        break;
    }
  },

  startGuideTour(tourId: string) {
    setAppState({
      quickGuideOpen: false,
      quickGuideHighlightItemId: null,
    });
    if (tourId === 'zen') {
      appActions._runGuidePrepare('toggle_zen');
      return;
    }
    const steps = GUIDE_TOURS[tourId];
    if (!steps || steps.length === 0) return;
    appActions._runGuidePrepare(steps[0].prepare);
    setAppState({
      activeGuideTour: {
        tourId,
        stepIndex: 0,
        steps,
      },
    });
  },

  advanceGuideTour() {
    const tour = state.activeGuideTour;
    if (!tour) return;
    const nextIndex = tour.stepIndex + 1;
    if (nextIndex >= tour.steps.length) {
      setAppState({ activeGuideTour: null });
      return;
    }
    appActions._runGuidePrepare(tour.steps[nextIndex].prepare);
    setAppState({
      activeGuideTour: {
        ...tour,
        stepIndex: nextIndex,
      },
    });
  },

  dismissGuideTour() {
    if (state.activeGuideTour) {
      setAppState({ activeGuideTour: null });
    }
  },

  queueReviewerHint(hintId: ReviewerHintId, startNow = false) {
    const nextHints = state.pendingReviewerHints.includes(hintId)
      ? state.pendingReviewerHints
      : [...state.pendingReviewerHints, hintId];
    setAppState({
      quickGuideOpen: false,
      quickGuideHighlightItemId: null,
      pendingReviewerHints: nextHints,
    });
    if (startNow && state.dashboard.todayStats.totalPending > 0) {
      void appActions.startReview();
      return;
    }
    showToast(translate(state.resolvedLang, 'guideReviewerHintQueuedToast'));
  },

  consumePendingReviewerHint() {
    if (state.activeGuideTour || state.pendingReviewerHints.length === 0) return;
    const [hintId, ...rest] = state.pendingReviewerHints;
    const step = REVIEWER_HINT_TOURS[hintId];
    setAppState({
      pendingReviewerHints: rest,
      activeGuideTour: step
        ? {
            tourId: `reviewer_${hintId}`,
            stepIndex: 0,
            steps: [step],
          }
        : null,
    });
  },

  runQuickGuideAction(actionId: QuickGuideActionId) {
    setAppState({
      quickGuideOpen: false,
      quickGuideHighlightItemId: null,
    });
    switch (actionId) {
      case 'start_review':
        if (state.dashboard.todayStats.totalPending > 0) {
          void appActions.startReview();
        } else {
          setAppState({ activeTab: 'dashboard' });
        }
        break;
      case 'open_settings_answer':
        setAppState({ settingsOpen: true, settingsInitialTab: 'answer' });
        break;
      case 'open_settings_appearance':
        setAppState({ settingsOpen: true, settingsInitialTab: 'appearance' });
        break;
      case 'open_settings_shortcuts':
        setAppState({ settingsOpen: true, settingsInitialTab: 'shortcuts' });
        break;
      case 'toggle_zen':
        appActions.toggleZenMode();
        break;
      case 'open_decks':
        setAppState({ activeTab: 'decks' });
        break;
      case 'open_library':
        setAppState({ activeTab: 'library' });
        break;
      case 'open_stats':
        setAppState({ activeTab: 'stats' });
        break;
      case 'open_cmdk':
        setAppState({ cmdKOpen: true });
        break;
      case 'open_quick_add':
        appActions.openQuickAdd();
        break;
      case 'open_study_goals':
        appActions.openStudyGoalsModal();
        break;
      case 'open_vacation':
        appActions.openVacationModal('status');
        break;
      case 'open_rescue':
        appActions.openIcuModal('rescue');
        break;
      case 'open_onboarding':
        appActions.openOnboardingModal(true);
        break;
      default:
        break;
    }
  },

  openStudyGoalsModal(
    goalId: string | null = null,
    mode: 'overview' | 'create' | 'edit' = 'overview'
  ) {
    setAppState({
      studyGoalsModalOpen: true,
      studyGoalsModalMode: mode,
      studyGoalsInitialGoalId: goalId,
    });
    if (!state.studyGoalHintSeen) {
      void appActions.updatePreferences({ studyGoalHintSeen: true });
    }
  },

  closeStudyGoalsModal() {
    setAppState({
      studyGoalsModalOpen: false,
      studyGoalsModalMode: 'overview',
      studyGoalsInitialGoalId: null,
    });
  },

  async saveStudyGoals(drafts: StudyGoalDraft[], toastMessage?: string): Promise<boolean> {
    const gen = state.profileGeneration;
    if (isAnkiNativeEnv()) {
      try {
        const res = await callAnki<{
          saved: boolean;
          studyGoals?: StudyGoalsSnapshot;
          error?: string;
        }>('save_study_goals', { goals: drafts });
        if (state.profileGeneration !== gen) return false;
        if (res?.saved && res.studyGoals) {
          setAppState((prev) => ({
            studyGoalHintSeen: true,
            dashboard: {
              ...prev.dashboard,
              studyGoals: res.studyGoals,
            },
          }));
          trackAnalytics('feature_use', { feature: 'study_countdown' });
          if (toastMessage) showToast(toastMessage);
          return true;
        }
        showToast(res?.error || tState('studyGoalsSaveFailedToast'));
        return false;
      } catch (err: any) {
        if (state.profileGeneration !== gen) return false;
        showToast(err?.message || tState('studyGoalsSaveFailedToast'));
        return false;
      }
    }

    const offlineSnapshot = computeOfflineStudyGoalsSnapshot(
      drafts,
      state.decks,
      state.dashboard.studyGoals?.logicalDate || resolveLocalLogicalDate(state.dayBoundary),
      state.dashboard.vacation
    );
    setAppState((prev) => ({
      studyGoalHintSeen: true,
      dashboard: {
        ...prev.dashboard,
        studyGoals: offlineSnapshot,
      },
    }));
    if (toastMessage) showToast(toastMessage);
    return true;
  },

  async applyStudyGoalDeckLimit(deckId: string, newPerDay: number): Promise<boolean> {
    return appActions.applyStudyGoalSuggestedLimits([{ deckId, newPerDay }]);
  },

  async applyStudyGoalSuggestedLimits(
    deckUpdates: Array<{ deckId: string; newPerDay: number }>
  ): Promise<boolean> {
    const dedupedMap = new Map<string, number>();
    for (const item of deckUpdates) {
      const id = String(item?.deckId || '').trim();
      if (!id) continue;
      const clampedNew = Math.max(0, Math.min(9999, Math.round(Number(item.newPerDay) || 0)));
      dedupedMap.set(id, clampedNew);
    }
    const validUpdates = Array.from(dedupedMap.entries()).map(([deckId, newPerDay]) => ({
      deckId,
      newPerDay,
    }));
    if (validUpdates.length === 0) return false;

    const gen = state.profileGeneration;
    if (isAnkiNativeEnv()) {
      const nativeUpdates = validUpdates.filter((u) => /^\d+$/.test(u.deckId));
      if (nativeUpdates.length === 0) return false;
      let succeeded = 0;
      let firstError = '';
      for (const update of nativeUpdates) {
        try {
          const res = await callAnki<{ saved: boolean; error?: string }>('save_deck_options', {
            deckId: update.deckId,
            newPerDay: update.newPerDay,
            limitScope: 'deck',
          });
          if (state.profileGeneration !== gen) return false;
          if (res?.saved === false) {
            if (!firstError && res.error) firstError = res.error;
          } else {
            succeeded += 1;
          }
        } catch (err: any) {
          if (state.profileGeneration !== gen) return false;
          if (!firstError && err?.message) firstError = String(err.message);
        }
      }

      if (succeeded === 0) {
        showToast(firstError || tState('deckOptionsTitle'));
        return false;
      }

      await appActions.initFromAnki(true);
      if (state.profileGeneration !== gen) return false;
      trackAnalytics('feature_use', { feature: 'study_goal_apply_limit' });
      if (nativeUpdates.length === 1 && succeeded === 1) {
        showToast(tState('studyGoalAppliedLimitToast', { n: nativeUpdates[0].newPerDay }));
      } else if (succeeded === nativeUpdates.length) {
        showToast(tState('studyGoalAppliedBatchToast', { count: succeeded }));
      } else {
        showToast(
          tState('studyGoalAppliedPartialToast', {
            applied: succeeded,
            total: nativeUpdates.length,
          })
        );
      }
      return succeeded === nativeUpdates.length;
    }

    const nextDecks = state.decks.map((d) => {
      const targetNew = dedupedMap.get(d.id);
      if (targetNew === undefined) return d;
      const baseOpts: DeckOptionsData = d.options || {
        deckId: d.id,
        deckName: d.fullName || d.name,
        presetId: '1',
        presetName: 'Default',
        newPerDay: 20,
        revPerDay: 200,
        learningSteps: '1m 10m',
        relearningSteps: '10m',
        leechThreshold: 8,
        desiredRetention: 0.9,
      };
      return {
        ...d,
        options: { ...baseOpts, newPerDay: targetNew, hasDeckNewLimit: true },
      };
    });
    const currentDrafts = (state.dashboard.studyGoals?.goals || []).map((g) => ({
      id: g.id,
      title: g.title,
      targetDate: g.targetDate,
      deckIds: [...(g.deckIds || [])],
      bufferDays: g.bufferDays,
      pinned: g.pinned,
      archived: g.archived,
      createdAt: g.createdAt,
    }));
    const offlineSnapshot = computeOfflineStudyGoalsSnapshot(
      currentDrafts,
      nextDecks,
      state.dashboard.studyGoals?.logicalDate || resolveLocalLogicalDate(state.dayBoundary),
      state.dashboard.vacation
    );
    setAppState((prev) => ({
      decks: nextDecks,
      dashboard: {
        ...prev.dashboard,
        decks: nextDecks,
        studyGoals: offlineSnapshot,
      },
    }));
    if (validUpdates.length === 1) {
      showToast(tState('studyGoalAppliedLimitToast', { n: validUpdates[0].newPerDay }));
    } else {
      showToast(tState('studyGoalAppliedBatchToast', { count: validUpdates.length }));
    }
    return true;
  },

  openStatsForecast() {
    setAppState({ statsFocusSection: 'forecast', statsDeckId: 'all' });
    appActions.setActiveTab('stats');
  },

  clearStatsFocusSection() {
    setAppState({ statsFocusSection: null });
  },

  openDeckOptionsFromGoals(deckId: string) {
    setAppState({
      studyGoalsModalOpen: false,
      studyGoalsModalMode: 'overview',
      studyGoalsInitialGoalId: null,
      activeTab: 'decks',
      pendingDeckOptionsId: deckId,
    });
  },

  recordSupportPromptOutcome(outcome: SupportPromptOutcome) {
    if (state.supportPromptModalTestMode) {
      return;
    }
    if (supportPromptSaveTimer) {
      clearTimeout(supportPromptSaveTimer);
      supportPromptSaveTimer = null;
    }
    const next = applySupportPromptOutcome(
      state.supportPrompt,
      outcome,
      state.envInfo.studioVersion || ''
    );
    void appActions.updatePreferences({ supportPrompt: next });
  },

  setVacationTab(tab: 'status' | 'history') {
    setAppState({ vacationModalTab: tab });
  },

  openIcuModal(
    tab: 'rescue' | 'history' = 'rescue',
    receipt?: RescueReceipt | null
  ) {
    const target =
      receipt !== undefined
        ? receipt
        : state.currentRescueReceipt || state.dashboard.lastRescueReceipt || null;
    setAppState({
      icuModalOpen: true,
      icuModalTab: tab,
      currentRescueReceipt: target,
      rescueModalOpen: true,
      receiptModalOpen: tab === 'history',
    });
  },

  closeIcuModal() {
    setAppState({
      icuModalOpen: false,
      rescueModalOpen: false,
      receiptModalOpen: false,
    });
  },

  setIcuTab(tab: 'rescue' | 'history') {
    setAppState({ icuModalTab: tab });
  },

  openRescueModal() {
    appActions.openIcuModal('rescue');
  },

  closeRescueModal() {
    appActions.closeIcuModal();
  },

  openReceiptModal(receipt?: RescueReceipt) {
    appActions.openIcuModal('history', receipt);
  },

  closeReceiptModal() {
    appActions.closeIcuModal();
  },

  openCustomStudyModal(
    preset: CustomStudyParams['preset'] = 'mistakes',
    deckId?: string,
    libraryContext?: CustomStudyLibraryContext | null,
    initialDays?: number | null
  ) {
    setAppState({
      customStudyModalOpen: true,
      customStudyInitialPreset: libraryContext ? 'library' : preset,
      customStudyInitialDeckId: deckId || null,
      customStudyInitialDays:
        typeof initialDays === 'number' && initialDays > 0 ? Math.round(initialDays) : null,
      customStudyLibraryContext: libraryContext ?? null,
    });
  },

  closeCustomStudyModal() {
    setAppState({ customStudyModalOpen: false, customStudyInitialDays: null });
  },

  /** 从首页/牌组页「自定义学习」弹窗一键接力跳转卡片库并自动进入多选挑卡引导态。 */
  openLibraryForCustomStudy(deckId?: string) {
    reviewTransitionEpoch += 1;
    resetReviewQueueHydration();
    if (state.inReviewMode) {
      flushPartialReviewSessionAnalytics();
      appActions.stopAudio();
    }
    const normalizedDeckId = deckId && deckId !== 'all' ? deckId : null;
    const deckChanged = Boolean(normalizedDeckId && normalizedDeckId !== state.filterDeckId);

    setAppState({
      customStudyModalOpen: false,
      customStudyInitialDays: null,
      customStudyLibraryContext: null,
      activeTab: 'library',
      inReviewMode: false,
      isSessionComplete: false,
      inlineEditing: false,
      inspectorOpen: false,
      librarySelectionMode: true,
      libraryCustomStudyPickMode: true,
      ...(normalizedDeckId ? { filterDeckId: normalizedDeckId } : {}),
    });

    if (deckChanged && normalizedDeckId) {
      appActions.searchLibraryDebounced({ deckId: normalizedDeckId });
    } else if (isAnkiNativeEnv() && (!state.libraryLoaded || state.libraryStale)) {
      appActions.searchLibraryDebounced();
    }
  },

  dismissLibraryCustomStudyPickMode() {
    setAppState({ libraryCustomStudyPickMode: false });
  },

  async startCustomStudySession(params: CustomStudyParams) {
    const defaultPreview = params.preset === 'library' ? false : true;
    const isPreview = params.isPreviewOnly ?? defaultPreview;
    appActions.stopAudio();
    const epoch = ++reviewTransitionEpoch;
    const sessionSeq = resetReviewQueueHydration();
    const reqGen = state.profileGeneration;
    setAppState({ isLoading: true });

    try {
      if (isAnkiNativeEnv()) {
        const res = await callAnki<{
          success?: boolean;
          cards?: ReviewCardItem[];
          cardIds?: string[];
          remainingCardIds?: string[];
          count?: number;
          totalMatched?: number;
          isPreviewOnly?: boolean;
          breakdown?: CustomStudyBreakdown;
        }>(
          'start_custom_study',
          {
            ...params,
            initialBatchSize: REVIEW_INITIAL_BATCH_SIZE,
          },
          { timeoutMs: REVIEW_QUEUE_TIMEOUT_MS }
        );

        if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration) {
          setAppState({ isLoading: false });
          return { success: false, count: 0 };
        }

        if (!res || res.success === false || !Array.isArray(res.cards) || res.cards.length === 0) {
          setAppState({ isLoading: false });
          showToast(tState('emptyLibraryTitle'));
          return { success: false, count: 0 };
        }

        const sessionIds =
          Array.isArray(res.cardIds) && res.cardIds.length > 0
            ? res.cardIds.map((id) => String(id))
            : res.cards.map((c) => c.id);
        const sessionIdSet = new Set(sessionIds);
        const clearedSnoozed = removeCardsFromSnoozed(state.snoozedCards, (_entry, cid) =>
          sessionIdSet.has(cid)
        );
        const effectiveScopeDeckId =
          params.deckId && params.deckId !== 'all' ? params.deckId : 'all';
        const effectivePreview = Boolean(res.isPreviewOnly ?? isPreview);
        if (state.inReviewMode) {
          flushPartialReviewSessionAnalytics();
        }
        reviewSessionAnalyticsReported = false;

        setAppState({
          isLoading: false,
          customStudyModalOpen: false,
          libraryCustomStudyPickMode: false,
          activeDeckId:
            params.deckId && params.deckId !== 'all' ? params.deckId : state.activeDeckId,
          reviewScopeDeckId: effectiveScopeDeckId,
          scopedSessionCardIds: sessionIds,
          snoozedCards: clearedSnoozed,
          inReviewMode: true,
          isSessionComplete: false,
          reviewLoading: false,
          reviewLoadError: null,
          isPreviewSession: effectivePreview,
          pendingDayRollover: null,
          reviewSessionDayKey: state.dayBoundary?.available ? state.dayBoundary.schedToday : null,
          reviewQueue: res.cards,
          currentCardIndex: 0,
          deckCardIndex: 0,
          isCardFlipped: false,
          cardShownAtMs: Date.now(),
          sessionStudiedCount: 0,
          sessionUniqueCardIds: [],
          sessionNativeRemainingCount: null,
          sessionCorrectCount: 0,
          sessionTotalTimeMs: 0,
          reviewSessionEpoch: state.reviewSessionEpoch + 1,
          undoStack: [],
          revealedHintsCount: 2,
          inlineEditing: false,
          inspectorOpen: false,
          slashMenuOpen: false,
        });

        scheduleNextSnoozeWakeTimer();
        autoPlayCardSide(res.cards[0], 'front');
        if (Array.isArray(res.remainingCardIds) && res.remainingCardIds.length > 0) {
          startBackgroundQueueHydration(
            res.remainingCardIds,
            effectivePreview,
            sessionSeq,
            reqGen
          );
        }
        trackAnalytics('feature_use', { feature: 'custom_study' });
        trackSupportWorkspaceActivity({ markTaskCompleted: false });
        showToast(`${tState('customStudyModalTitle')}: ${sessionIds.length} ${tState('cardsUnit')}`);
        return { success: true, count: sessionIds.length };
      }

      const limit =
        params.limit === 'all'
          ? 500
          : Math.max(1, Math.min(500, Number(params.limit) || (params.preset === 'library' ? 500 : 30)));
      let candidates = state.libraryCards.filter((c) => !c.suspended);
      if (params.preset === 'library' && Array.isArray(params.cardIds) && params.cardIds.length > 0) {
        const wanted = new Set(params.cardIds);
        const byId = new Map(candidates.map((c) => [c.id, c]));
        candidates = params.cardIds
          .map((id) => byId.get(id))
          .filter((c): c is LibraryCardItem => Boolean(c));
        if (candidates.length === 0) {
          candidates = state.libraryCards.filter(
            (c) =>
              !c.suspended &&
              (wanted.has(c.id) || Boolean(c.siblingCardIds?.some((sid) => wanted.has(sid))))
          );
        }
      } else {
        if (params.deckId && params.deckId !== 'all') {
          candidates = candidates.filter((c) => c.deckId === params.deckId);
        }
        if (params.flag && params.flag !== 'all') {
          if (params.flag === 'flagged') {
            candidates = candidates.filter((c) => (c.flags || 0) > 0);
          } else {
            candidates = candidates.filter((c) => (c.flags || 0) === Number(params.flag));
          }
        }
        if (params.tag && params.tag !== 'all') {
          candidates = candidates.filter((c) => c.tags.includes(params.tag!));
        }
        if (params.preset === 'extra_new') {
          candidates = candidates.filter((c) => c.status === 'new');
        }
      }

      const selected = candidates.slice(0, limit);
      if (selected.length === 0) {
        setAppState({ isLoading: false });
        showToast(tState('emptyLibraryTitle'));
        return { success: false, count: 0 };
      }

      const selectedIds = selected.map((c) => c.id);
      const selectedSet = new Set(selectedIds);
      setAppState({
        isLoading: false,
        customStudyModalOpen: false,
        libraryCustomStudyPickMode: false,
        snoozedCards: removeCardsFromSnoozed(state.snoozedCards, (_entry, cid) =>
          selectedSet.has(cid)
        ),
      });
      await appActions.startReview(
        params.deckId && params.deckId !== 'all' ? params.deckId : undefined,
        false,
        isPreview,
        { limit, cardIds: selectedIds, scopedSessionCardIds: selectedIds }
      );
      return { success: true, count: selected.length };
    } catch (err: any) {
      setAppState({ isLoading: false });
      showToast(err?.message || tState('customStudyModalTitle'));
      return { success: false, count: 0 };
    }
  },

  async saveDeckOptions(params: {
    deckId: string;
    newPerDay: number;
    revPerDay: number;
    limitScope?: 'deck' | 'preset';
    learningSteps: string;
    relearningSteps: string;
    leechThreshold: number;
    desiredRetention: number;
  }) {
    const limitScope = params.limitScope === 'preset' ? 'preset' : 'deck';
    const targetDeck = state.decks.find((d) => d.id === params.deckId);
    const prevOpts = targetDeck?.options;
    const presetId = prevOpts?.presetId || '1';
    const clampedRet = Math.max(0.7, Math.min(0.97, Number(params.desiredRetention) || 0.9));
    const roundedNew = Math.max(0, Math.min(9999, Math.round(params.newPerDay)));
    const roundedRev = Math.max(0, Math.min(9999, Math.round(params.revPerDay)));
    const optimisticOptions: DeckOptionsData = {
      ...(prevOpts || {}),
      deckId: params.deckId,
      deckName: targetDeck?.fullName || 'Default',
      presetId,
      presetName: prevOpts?.presetName || 'Default',
      newPerDay: roundedNew,
      revPerDay: roundedRev,
      presetNewPerDay:
        limitScope === 'preset' ? roundedNew : (prevOpts?.presetNewPerDay ?? prevOpts?.newPerDay ?? roundedNew),
      presetRevPerDay:
        limitScope === 'preset' ? roundedRev : (prevOpts?.presetRevPerDay ?? prevOpts?.revPerDay ?? roundedRev),
      hasDeckNewLimit: limitScope === 'deck',
      hasDeckRevLimit: limitScope === 'deck',
      learningSteps: params.learningSteps.trim() || '1m 10m',
      relearningSteps: params.relearningSteps.trim() || '10m',
      leechThreshold: Math.max(1, Math.min(99, Math.round(params.leechThreshold || 8))),
      desiredRetention: Math.round(clampedRet * 100) / 100,
    };

    const prevDecks = state.decks;
    setAppState((prev) => ({
      decks: prev.decks.map((d) => {
        if (d.id === params.deckId) {
          return { ...d, options: optimisticOptions };
        }
        if (limitScope === 'preset' && d.options && d.options.presetId === presetId) {
          return {
            ...d,
            options: {
              ...d.options,
              presetNewPerDay: roundedNew,
              presetRevPerDay: roundedRev,
              newPerDay: d.options.hasDeckNewLimit ? d.options.newPerDay : roundedNew,
              revPerDay: d.options.hasDeckRevLimit ? d.options.revPerDay : roundedRev,
              learningSteps: optimisticOptions.learningSteps,
              relearningSteps: optimisticOptions.relearningSteps,
              leechThreshold: optimisticOptions.leechThreshold,
              desiredRetention: optimisticOptions.desiredRetention,
            },
          };
        }
        return d;
      }),
    }));

    if (isAnkiNativeEnv() && /^\d+$/.test(params.deckId)) {
      const reqGen = state.profileGeneration;
      try {
        const res = await callAnki<{ saved: boolean; options?: DeckOptionsData; error?: string }>(
          'save_deck_options',
          { ...optimisticOptions, limitScope }
        );
        if (reqGen !== state.profileGeneration) return { saved: false };
        if (res?.saved === false) {
          setAppState({ decks: prevDecks });
          showToast(res.error || tState('deckOptionsTitle'));
          return res;
        }
        await appActions.initFromAnki(true);
        trackAnalytics('feature_use', { feature: 'deck_options' });
      } catch (err: any) {
        if (reqGen === state.profileGeneration) {
          setAppState({ decks: prevDecks });
        }
        showToast(err?.message || tState('deckOptionsTitle'));
        return { saved: false };
      }
    }

    showToast(
      `${tState('deckOptionsTitle')} (${optimisticOptions.newPerDay}/${optimisticOptions.revPerDay} · FSRS ${Math.round(optimisticOptions.desiredRetention * 100)}%)`
    );
    return { saved: true, options: optimisticOptions };
  },

  handleVacationProgress(detail: unknown) {
    if (!detail || typeof detail !== 'object') return;
    const raw = detail as Record<string, unknown>;
    const action = typeof raw.action === 'string' ? raw.action : '';
    const stage = typeof raw.stage === 'string' ? raw.stage : '';
    if (!action || !stage) return;
    const processed = typeof raw.processed === 'number' && Number.isFinite(raw.processed) ? Math.max(0, Math.floor(raw.processed)) : 0;
    const total = typeof raw.total === 'number' && Number.isFinite(raw.total) ? Math.max(0, Math.floor(raw.total)) : 0;
    setAppState({
      vacationProgress: { action, stage, processed, total },
    });
  },

  async setVacation(params: {
    days: number;
    reason: string;
    freezeNewCards?: boolean;
    shiftReviewCards?: boolean;
    freezeStreak?: boolean;
    respectEasyDays?: boolean;
  }) {
    const reqGen = state.profileGeneration;
    setAppState({
      isLoading: true,
      vacationProgress: { action: 'set_vacation', stage: 'preparing', processed: 0, total: 0 },
    });
    await yieldForPaint();
    if (reqGen !== state.profileGeneration) return;
    try {
      const res = await callAnki<{
        success: boolean;
        message?: string;
        vacation?: any;
        vacationHistory?: any[];
        easyDaysApplied?: boolean;
      }>('set_vacation', params);
      if (reqGen !== state.profileGeneration) return;
      if (res?.success === false) {
        setAppState({ isLoading: false, vacationProgress: null });
        showToast(res?.message || tState('vacationModalTitle'));
        return res;
      }
      const nextDashboard = {
        ...state.dashboard,
        ...(res?.vacation
          ? {
              vacation: {
                ...(state.dashboard.vacation || {}),
                ...res.vacation,
                isActive: true,
                pendingLimitRestore: null,
              },
            }
          : {}),
        ...(Array.isArray(res?.vacationHistory) ? { vacationHistory: res.vacationHistory } : {}),
      };
      setAppState({
        dashboard: nextDashboard,
        vacationModalOpen: false,
        isLoading: false,
        vacationProgress: null,
      });
      trackAnalytics('feature_use', { feature: 'vacation' });
      if (res?.easyDaysApplied) {
        trackAnalytics('feature_use', { feature: 'easy_days_schedule' });
      }
      showToast(`${tState('vacationActiveBadge')} (${params.days} ${tState('daysUnit')})`);
      setTimeout(() => {
        if (reqGen !== state.profileGeneration) return;
        void appActions.refreshDashboard(true);
        appActions.syncCollection();
      }, 80);
      return res;
    } catch (err: any) {
      if (reqGen !== state.profileGeneration) return;
      setAppState({ isLoading: false, vacationProgress: null });
      showToast(err?.message || tState('vacationModalTitle'));
    }
  },

  async endVacation() {
    const reqGen = state.profileGeneration;
    setAppState({
      isLoading: true,
      vacationProgress: { action: 'end_vacation', stage: 'preparing', processed: 0, total: 0 },
    });
    await yieldForPaint();
    if (reqGen !== state.profileGeneration) return;
    try {
      const res = await callAnki<{
        success: boolean;
        message?: string;
        limitRestoreOk?: boolean;
        limitRestoreWarning?: string;
        limitRestoreFailedPresets?: Array<{ id: string; name: string }>;
        pendingLimitRestore?: any;
        vacationHistory?: any[];
      }>('end_vacation', {});
      if (reqGen !== state.profileGeneration) return;
      const restoreFailed = res?.limitRestoreOk === false;
      const nextDashboard = {
        ...state.dashboard,
        vacation: {
          ...(state.dashboard.vacation || {
            isActive: false,
            startDate: '',
            endDate: '',
            days: 0,
            remainingDays: 0,
            reason: '',
            freezeNewCards: false,
            frozenDates: [],
          }),
          isActive: false,
          remainingDays: 0,
          pendingLimitRestore: res?.pendingLimitRestore ?? null,
        },
        ...(Array.isArray(res?.vacationHistory) ? { vacationHistory: res.vacationHistory } : {}),
      };
      setAppState({
        dashboard: nextDashboard,
        isLoading: false,
        vacationProgress: null,
        vacationModalOpen: restoreFailed ? true : false,
        ...(restoreFailed ? { vacationModalTab: 'status' as const } : {}),
      });
      if (restoreFailed) {
        const failedNames = (res?.limitRestoreFailedPresets || [])
          .map((p) => p.name || `#${p.id}`)
          .join(', ');
        showToast(
          res?.limitRestoreWarning ||
            tState('vacationLimitRestoreFailedToast', {
              n: (res?.limitRestoreFailedPresets || []).length || 1,
              names: failedNames || '-',
            })
        );
      } else {
        showToast(res?.message || tState('endVacationBtn'));
      }
      setTimeout(() => {
        if (reqGen !== state.profileGeneration) return;
        void appActions.refreshDashboard(true);
        appActions.syncCollection();
      }, 80);
      return res;
    } catch (err: any) {
      if (reqGen !== state.profileGeneration) return;
      setAppState({ isLoading: false, vacationProgress: null });
      showToast(err?.message || tState('endVacationBtn'));
    }
  },

  async cancelVacation() {
    const reqGen = state.profileGeneration;
    setAppState({
      isLoading: true,
      vacationProgress: { action: 'cancel_vacation', stage: 'preparing', processed: 0, total: 0 },
    });
    await yieldForPaint();
    if (reqGen !== state.profileGeneration) return;
    try {
      const res = await callAnki<{
        success: boolean;
        message?: string;
        limitRestoreOk?: boolean;
        limitRestoreWarning?: string;
        limitRestoreFailedPresets?: Array<{ id: string; name: string }>;
        pendingLimitRestore?: any;
        vacationHistory?: any[];
      }>('cancel_vacation', {});
      if (reqGen !== state.profileGeneration) return;
      if (res?.success === false) {
        setAppState({
          isLoading: false,
          vacationProgress: null,
          vacationModalOpen: true,
          vacationModalTab: 'status',
        });
        showToast(res?.message || tState('vacationRevertBtn'));
        setTimeout(() => {
          if (reqGen !== state.profileGeneration) return;
          void appActions.refreshDashboard(true);
        }, 80);
        return res;
      }
      const restoreFailed = res?.limitRestoreOk === false;
      const nextDashboard = {
        ...state.dashboard,
        vacation: {
          ...(state.dashboard.vacation || {
            isActive: false,
            startDate: '',
            endDate: '',
            days: 0,
            remainingDays: 0,
            reason: '',
            freezeNewCards: false,
            frozenDates: [],
          }),
          isActive: false,
          remainingDays: 0,
          pendingLimitRestore: res?.pendingLimitRestore ?? null,
        },
        ...(Array.isArray(res?.vacationHistory) ? { vacationHistory: res.vacationHistory } : {}),
      };
      setAppState({
        dashboard: nextDashboard,
        isLoading: false,
        vacationProgress: null,
        vacationModalOpen: restoreFailed ? true : false,
        ...(restoreFailed ? { vacationModalTab: 'status' as const } : {}),
      });
      if (restoreFailed) {
        const failedNames = (res?.limitRestoreFailedPresets || [])
          .map((p) => p.name || `#${p.id}`)
          .join(', ');
        showToast(
          res?.limitRestoreWarning ||
            tState('vacationLimitRestoreFailedToast', {
              n: (res?.limitRestoreFailedPresets || []).length || 1,
              names: failedNames || '-',
            })
        );
      } else {
        showToast(res?.message || tState('vacationRevertBtn'));
      }
      setTimeout(() => {
        if (reqGen !== state.profileGeneration) return;
        void appActions.refreshDashboard(true);
        appActions.syncCollection();
      }, 80);
      return res;
    } catch (err: any) {
      if (reqGen !== state.profileGeneration) return;
      setAppState({ isLoading: false, vacationProgress: null });
      showToast(err?.message || tState('vacationRevertBtn'));
    }
  },

  async restoreVacationLimits(opts?: {
    useDefaultFallback?: boolean;
    fallbackLimit?: number;
    dismiss?: boolean;
  }) {
    const reqGen = state.profileGeneration;
    setAppState({
      isLoading: true,
      vacationProgress: { action: 'restore_vacation_limits', stage: 'preparing', processed: 0, total: 0 },
    });
    await yieldForPaint();
    if (reqGen !== state.profileGeneration) return;
    try {
      const res = await callAnki<{
        success: boolean;
        dismissed?: boolean;
        limitRestoreOk?: boolean;
        restoredDeckCount?: number;
        failedPresets?: Array<{ id: string; name: string; error?: string }>;
        pendingLimitRestore?: any;
        message?: string;
        error?: string;
      }>('restore_vacation_limits', opts || {});
      if (reqGen !== state.profileGeneration) return;
      const nextDashboard = {
        ...state.dashboard,
        ...(state.dashboard.vacation
          ? {
              vacation: {
                ...state.dashboard.vacation,
                pendingLimitRestore: res?.pendingLimitRestore ?? null,
              },
            }
          : {}),
      };
      setAppState({ dashboard: nextDashboard, isLoading: false, vacationProgress: null });
      if (res?.dismissed) {
        showToast(tState('vacationLimitRestoreDismissBtn'));
        setTimeout(() => {
          if (reqGen !== state.profileGeneration) return;
          void appActions.refreshDashboard(true);
        }, 80);
        return res;
      }
      if (res?.success && res?.limitRestoreOk !== false) {
        showToast(
          tState('vacationLimitRestoreSuccessToast', {
            n: res.restoredDeckCount || 1,
          })
        );
        setTimeout(() => {
          if (reqGen !== state.profileGeneration) return;
          void appActions.refreshDashboard(true);
          appActions.syncCollection();
        }, 80);
      } else {
        const failedNames = (res?.failedPresets || [])
          .map((p) => p.name || `#${p.id}`)
          .join(', ');
        showToast(
          failedNames
            ? tState('vacationLimitRestoreFailedToast', {
                n: (res?.failedPresets || []).length,
                names: failedNames,
              })
            : res?.message || res?.error || tState('vacationLimitRestoreWarningTitle')
        );
        setTimeout(() => {
          if (reqGen !== state.profileGeneration) return;
          void appActions.refreshDashboard(true);
        }, 80);
      }
      return res;
    } catch (err: any) {
      if (reqGen !== state.profileGeneration) return;
      setAppState({ isLoading: false, vacationProgress: null });
      showToast(err?.message || tState('vacationLimitRestoreWarningTitle'));
    }
  },

  async rescueBacklog(params: {
    mode: 'amortize' | 'shift';
    days: number;
    deckId?: string;
    includeTodayDue?: boolean;
    respectEasyDays?: boolean;
  }) {
    const reqGen = state.profileGeneration;
    setAppState({
      isLoading: true,
      vacationProgress: { action: 'rescue_backlog', stage: 'preparing', processed: 0, total: 0 },
    });
    await yieldForPaint();
    if (reqGen !== state.profileGeneration) return { success: false, message: '' };
    try {
      const res = await callAnki<{
        success: boolean;
        message?: string;
        error?: string;
        count: number;
        receipt?: RescueReceipt;
        rescueHistory?: RescueReceipt[];
        easyDaysApplied?: boolean;
      }>('rescue_backlog', params);
      if (reqGen !== state.profileGeneration) return { success: false, message: '' };

      if (res?.success !== true) {
        setAppState({ isLoading: false, vacationProgress: null });
        const msg = res?.error || res?.message || tState('backlogModalTitle');
        showToast(msg);
        return { success: false, message: msg };
      }

      const receipt = res?.receipt || null;
      const nextDashboard = {
        ...state.dashboard,
        ...(Array.isArray(res?.rescueHistory) ? { rescueHistory: res.rescueHistory } : {}),
        ...(receipt ? { lastRescueReceipt: receipt } : {}),
      };
      setAppState({
        dashboard: nextDashboard,
        isLoading: false,
        vacationProgress: null,
        icuModalOpen: true,
        icuModalTab: 'history',
        currentRescueReceipt: receipt,
        rescueModalOpen: true,
        receiptModalOpen: Boolean(receipt),
      });

      trackAnalytics('feature_use', { feature: 'relief' });
      if (res?.easyDaysApplied || receipt?.easyDaysApplied) {
        trackAnalytics('feature_use', { feature: 'easy_days_schedule' });
      }
      showToast(res?.message || tState('backlogModalTitle'));
      setTimeout(() => {
        if (reqGen !== state.profileGeneration) return;
        void appActions.initFromAnki(true);
        appActions.syncCollection();
      }, 80);
      return res || { success: true, message: tState('backlogModalTitle') };
    } catch (err: any) {
      if (reqGen !== state.profileGeneration) return { success: false, message: '' };
      setAppState({ isLoading: false, vacationProgress: null });
      showToast(err?.message || tState('backlogModalTitle'));
      return { success: false, message: String(err) };
    }
  },

  async undoRescue() {
    const reqGen = state.profileGeneration;
    setAppState({
      isLoading: true,
      vacationProgress: { action: 'undo_rescue', stage: 'preparing', processed: 0, total: 0 },
    });
    await yieldForPaint();
    if (reqGen !== state.profileGeneration) return { success: false, message: '' };
    try {
      const res = await callAnki<{
        success: boolean;
        message: string;
        count?: number;
        hasConflicts?: boolean;
        skippedConflictsCount?: number;
        receipt?: RescueReceipt;
        rescueHistory?: RescueReceipt[];
      }>('undo_rescue', {});
      if (reqGen !== state.profileGeneration) return { success: false, message: '' };
      if (res?.success !== true) {
        setAppState({ isLoading: false, vacationProgress: null });
        showToast(res?.message || tState('icuUndoReliefBtn'));
        if (res?.hasConflicts) {
          setTimeout(() => {
            if (reqGen !== state.profileGeneration) return;
            void appActions.initFromAnki(true);
          }, 80);
        }
        return { success: false, message: res?.message || tState('icuUndoReliefBtn') };
      }
      const updatedReceipt =
        res?.receipt ||
        (state.currentRescueReceipt
          ? {
              ...state.currentRescueReceipt,
              canUndo: false,
              status: 'undone' as const,
              ...(typeof res?.skippedConflictsCount === 'number'
                ? { skippedConflictsCount: res.skippedConflictsCount }
                : {}),
            }
          : null);
      const nextDashboard = {
        ...state.dashboard,
        ...(Array.isArray(res?.rescueHistory) ? { rescueHistory: res.rescueHistory } : {}),
        ...(updatedReceipt ? { lastRescueReceipt: updatedReceipt } : {}),
      };
      setAppState({
        dashboard: nextDashboard,
        isLoading: false,
        vacationProgress: null,
        currentRescueReceipt: updatedReceipt,
        icuModalTab: 'history',
      });
      showToast(res?.message || tState('icuUndoReliefBtn'));
      setTimeout(() => {
        if (reqGen !== state.profileGeneration) return;
        void appActions.initFromAnki(true);
        appActions.syncCollection();
      }, 80);
      return res;
    } catch (err: any) {
      if (reqGen !== state.profileGeneration) return { success: false, message: '' };
      setAppState({ isLoading: false, vacationProgress: null });
      showToast(err?.message || tState('icuUndoReliefBtn'));
      return { success: false, message: String(err) };
    }
  },

  async startLowEnergySession(deckId?: string) {
    setAppState({ isLoading: true });
    try {
      const lowRes = await callAnki<{ success?: boolean; cardIds?: Array<string | number>; count?: number }>(
        'start_low_energy',
        { deckId, limit: 15 }
      );
      if (lowRes?.success === false || !Array.isArray(lowRes?.cardIds)) {
        setAppState({ isLoading: false });
        showToast(tState('lowEnergyBtn'));
        return;
      }
      const curatedIds = Array.isArray(lowRes?.cardIds)
        ? lowRes.cardIds.map((id) => String(id))
        : undefined;
      await appActions.startReview(deckId || undefined, false, false, {
        limit: 15,
        cardIds: curatedIds && curatedIds.length > 0 ? curatedIds : undefined,
      });
      setAppState({ isLoading: false });
      trackAnalytics('feature_use', { feature: 'low_energy' });
      showToast(`${tState('lowEnergyBtn')}: 15 ${tState('cardsUnit')}`);
    } catch (err: any) {
      setAppState({ isLoading: false });
      showToast(err?.message || tState('lowEnergyBtn'));
    }
  },

  setActiveTab(tab: NavTab) {
    reviewTransitionEpoch += 1;
    resetReviewQueueHydration();
    if (tab !== 'library') {
      librarySelectAllSeq += 1;
    }
    if (state.inReviewMode) {
      flushPartialReviewSessionAnalytics();
      appActions.stopAudio();
    }
    setAppState({
      activeTab: tab,
      inReviewMode: false,
      isSessionComplete: false,
      inlineEditing: false,
      inspectorOpen: false,
      ...(tab !== 'library'
        ? {
            librarySelectionMode: false,
            libraryCustomStudyPickMode: false,
            selectedCardIds: [],
            libraryAllFilteredSelected: false,
            librarySelectingAllMatching: false,
            libraryExpandedSelectedCardIds: null,
          }
        : {}),
    });
    if (tab === 'stats' && isAnkiNativeEnv()) {
      trackAnalytics('feature_use', { feature: 'stats_view' });
      appActions.refreshStatistics();
    } else if (tab === 'decks' && isAnkiNativeEnv()) {
      trackAnalytics('feature_use', { feature: 'decks_view' });
    } else if (tab === 'library' && isAnkiNativeEnv() && (!state.libraryLoaded || state.libraryStale)) {
      appActions.searchLibraryDebounced();
    }
  },

  unlockAndOpenDesignSystem() {
    if (state.inReviewMode) {
      flushPartialReviewSessionAnalytics();
      appActions.stopAudio();
    }
    setAppState({
      debugModeUnlocked: true,
      activeTab: 'design-system',
      inReviewMode: false,
      settingsOpen: false,
    });
    showToast(tState('designSystemTitle'));
  },

  toggleDeckCollapse(deckId: string) {
    const exists = state.collapsedDeckIds.includes(deckId);
    const nextCollapsed = exists
      ? state.collapsedDeckIds.filter((id) => id !== deckId)
      : [...state.collapsedDeckIds, deckId];
    appActions.updatePreferences({ collapsedDeckIds: nextCollapsed });
  },

  async reorderDecks(
    draggedId: string,
    targetSiblingId: string,
    position: DropPosition
  ): Promise<boolean> {
    const prevDecks = state.decks;
    const prevDashDecks = state.dashboard.decks;
    const prevOrderIds = state.deckOrderIds;
    const prevNorm = normalizeDeckOrderIds(prevOrderIds);
    const nextOrderIds = reorderSiblingDecks(
      prevDecks,
      prevOrderIds,
      draggedId,
      targetSiblingId,
      position
    );
    if (
      nextOrderIds.length === prevNorm.length &&
      nextOrderIds.every((id, idx) => id === prevNorm[idx])
    ) {
      return true;
    }

    const gen = state.profileGeneration;
    const nextDecks = applyDeckOrder(prevDecks, nextOrderIds);
    const nextDashDecks = applyDeckOrder(prevDashDecks, nextOrderIds);
    setAppState({
      deckOrderIds: nextOrderIds,
      decks: nextDecks,
      dashboard: { ...state.dashboard, decks: nextDashDecks },
    });

    if (isAnkiNativeEnv()) {
      const ok = await appActions.updatePreferences({ deckOrderIds: nextOrderIds });
      if (gen !== state.profileGeneration) return false;
      if (!ok) {
        setAppState({
          deckOrderIds: prevOrderIds,
          decks: prevDecks,
          dashboard: { ...state.dashboard, decks: prevDashDecks },
        });
        return false;
      }
    }
    return true;
  },

  async moveDeckByStep(deckId: string, direction: -1 | 1): Promise<boolean> {
    const prevDecks = state.decks;
    const prevDashDecks = state.dashboard.decks;
    const prevOrderIds = state.deckOrderIds;
    const nextOrderIds = moveSiblingDeckByStep(prevDecks, prevOrderIds, deckId, direction);
    if (!nextOrderIds) return false;

    const gen = state.profileGeneration;
    const nextDecks = applyDeckOrder(prevDecks, nextOrderIds);
    const nextDashDecks = applyDeckOrder(prevDashDecks, nextOrderIds);
    setAppState({
      deckOrderIds: nextOrderIds,
      decks: nextDecks,
      dashboard: { ...state.dashboard, decks: nextDashDecks },
    });

    if (isAnkiNativeEnv()) {
      const ok = await appActions.updatePreferences({ deckOrderIds: nextOrderIds });
      if (gen !== state.profileGeneration) return false;
      if (!ok) {
        setAppState({
          deckOrderIds: prevOrderIds,
          decks: prevDecks,
          dashboard: { ...state.dashboard, decks: prevDashDecks },
        });
        return false;
      }
    }
    return true;
  },

  async resetDeckOrder(): Promise<boolean> {
    const prevDecks = state.decks;
    const prevDashDecks = state.dashboard.decks;
    const prevOrderIds = state.deckOrderIds;
    const gen = state.profileGeneration;
    const restoredDecks = sortDecksDefault(prevDecks);
    const restoredDashDecks = sortDecksDefault(prevDashDecks);

    setAppState({
      deckOrderIds: [],
      decks: restoredDecks,
      dashboard: { ...state.dashboard, decks: restoredDashDecks },
    });

    if (isAnkiNativeEnv()) {
      const ok = await appActions.updatePreferences({ deckOrderIds: [] });
      if (gen !== state.profileGeneration) return false;
      if (!ok) {
        setAppState({
          deckOrderIds: prevOrderIds,
          decks: prevDecks,
          dashboard: { ...state.dashboard, decks: prevDashDecks },
        });
        return false;
      }
      await appActions.initFromAnki(true, { skipReviewQueueRefresh: true });
      if (gen !== state.profileGeneration) return false;
    }

    showToast(tState('deckOrderResetToast'));
    return true;
  },

  toggleSidebar(forceCollapsed?: boolean) {
    const nextCollapsed =
      typeof forceCollapsed === 'boolean' ? forceCollapsed : !state.sidebarCollapsed;
    if (nextCollapsed === state.sidebarCollapsed) return;
    trackAnalytics('feature_use', { feature: 'sidebar_toggle' });
    void appActions.updatePreferences({ sidebarCollapsed: nextCollapsed });
  },

  toggleCompatMode(forceEnabled?: boolean) {
    const nextEnabled =
      typeof forceEnabled === 'boolean' ? forceEnabled : !state.compatMode;
    if (nextEnabled === state.compatMode) return;
    trackAnalytics('feature_use', { feature: 'sandbox_compat' });
    void appActions.updatePreferences({
      compatMode: nextEnabled,
      cardRenderMode: nextEnabled ? 'native' : 'minimal',
    });
  },

  async toggleNoteTypeSandbox(notetypeId: string, forceEnabled?: boolean) {
    const cleanId = String(notetypeId || '').trim();
    if (!cleanId) return;
    const exists = state.sandboxNoteTypeIds.includes(cleanId);
    const shouldEnable = typeof forceEnabled === 'boolean' ? forceEnabled : !exists;
    if (shouldEnable === exists) return;
    const nextIds = shouldEnable
      ? [...state.sandboxNoteTypeIds, cleanId]
      : state.sandboxNoteTypeIds.filter((id) => id !== cleanId);
    setAppState({ sandboxNoteTypeIds: nextIds });

    if (isAnkiNativeEnv()) {
      const reqGen = state.profileGeneration;
      try {
        const res = await callAnki<{
          saved: boolean;
          sandboxNoteTypeIds?: string[];
        }>('toggle_notetype_sandbox', {
          notetypeId: cleanId,
          enabled: shouldEnable,
        });
        if (reqGen !== state.profileGeneration) return;
        if (res && Array.isArray(res.sandboxNoteTypeIds)) {
          setAppState({
            sandboxNoteTypeIds: res.sandboxNoteTypeIds.map((id) => String(id)),
          });
        }
        trackAnalytics('feature_use', { feature: 'sandbox_compat' });
      } catch {}
    }
    showToast(
      shouldEnable
        ? tState('compatTemplateEnabledToast')
        : tState('compatTemplateDisabledToast')
    );
  },

  async openNativeDialog(
    target: NativeDialogTarget,
    params?: Record<string, unknown>
  ): Promise<boolean> {
    if (!isAnkiNativeEnv()) {
      showToast(tState('openInNativeEditorBtn'));
      return false;
    }
    try {
      const res = await callAnki<OpenNativeDialogResult>('open_native_dialog', {
        target,
        ...(params || {}),
      });
      if (res?.opened) {
        trackAnalytics('feature_use', { feature: 'native_dialog_open' });
        return true;
      }
      showToast(res?.error || tState('operationFailedToast'));
      return false;
    } catch (err: any) {
      showToast(err?.message || tState('operationFailedToast'));
      return false;
    }
  },

  async createDeck(name: string, parentFullName?: string) {
    const clean = name.trim();
    if (!clean) return;
    const fullName = parentFullName ? `${parentFullName}::${clean}` : clean;
    const depth = fullName.split('::').length - 1;
    let newId = `deck-${Date.now()}`;

    if (isAnkiNativeEnv()) {
      try {
        const res = await callAnki<{ id: string; name: string }>('create_deck', { name: fullName });
        if (res?.id) newId = res.id;
        await appActions.initFromAnki(false);
        trackAnalytics('feature_use', { feature: 'deck_manage' });
        showToast(`${tState('newDeckBtn')}: ${fullName}`);
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
      }
      return;
    }

    const parentDeck = parentFullName
      ? state.decks.find((d) => d.fullName === parentFullName || d.name === parentFullName)
      : null;

    const newDeck: DeckItem = {
      id: newId,
      parentId: parentDeck ? parentDeck.id : null,
      name: clean.split('::').pop() || clean,
      fullName,
      depth,
      isChild: depth > 0,
      totalCards: 0,
      dueReview: 0,
      dueNew: 0,
      learnCount: 0,
      reviewCount: 0,
      mastery: 0,
      icon: 'folder',
      accent: 'indigo',
      childrenCount: 0,
    };

    setAppState((prev) => {
      const updated = prev.decks.map((d) =>
        parentDeck && d.id === parentDeck.id ? { ...d, childrenCount: d.childrenCount + 1 } : d
      );
      return {
        decks: [...updated, newDeck],
      };
    });
    showToast(`${tState('newDeckBtn')}: ${fullName}`);
  },

  async renameDeck(deckId: string, newNameInput: string) {
    const clean = newNameInput.trim();
    if (!clean) return;

    const target = state.decks.find((d) => d.id === deckId);
    let fullNewName = clean;
    if (target && target.isChild && !clean.includes('::') && target.fullName.includes('::')) {
      const parentPrefix = target.fullName.slice(0, target.fullName.lastIndexOf('::'));
      fullNewName = `${parentPrefix}::${clean}`;
    }

    if (isAnkiNativeEnv() && /^\d+$/.test(deckId)) {
      try {
        await callAnki('rename_deck', { deckId, name: fullNewName });
        await appActions.initFromAnki(false);
        trackAnalytics('feature_use', { feature: 'deck_manage' });
        showToast(`${tState('deckActionRename')}: ${fullNewName}`);
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
      }
      return;
    }

    const shortName = fullNewName.split('::').pop() || fullNewName;
    const oldPrefix = target ? `${target.fullName}::` : '';

    setAppState((prev) => ({
      decks: prev.decks.map((d) => {
        if (d.id === deckId) {
          return {
            ...d,
            name: shortName,
            fullName: fullNewName,
            depth: fullNewName.split('::').length - 1,
            isChild: fullNewName.includes('::'),
          };
        }
        if (oldPrefix && d.fullName.startsWith(oldPrefix)) {
          const updatedChildFull = `${fullNewName}::${d.fullName.slice(oldPrefix.length)}`;
          return {
            ...d,
            fullName: updatedChildFull,
            depth: updatedChildFull.split('::').length - 1,
          };
        }
        return d;
      }),
    }));
    showToast(`${tState('deckActionRename')}: ${fullNewName}`);
  },

  async deleteDeck(deckId: string) {
    const target = state.decks.find((d) => d.id === deckId);
    if (!target) return;

    if (isAnkiNativeEnv() && /^\d+$/.test(deckId)) {
      try {
        await callAnki('delete_deck', { deckId });
        await appActions.initFromAnki(false);
        trackAnalytics('feature_use', { feature: 'deck_manage' });
        showToast(`${tState('batchDelete')}: ${target.fullName}`);
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
      }
      return;
    }

    setAppState((prev) => ({
      decks: prev.decks.filter(
        (d) => d.id !== deckId && !d.fullName.startsWith(`${target.fullName}::`)
      ),
    }));
    showToast(`${tState('batchDelete')}: ${target.fullName}`);
  },

  async setDeckSuspended(deckId: string, suspended: boolean) {
    const target = state.decks.find((d) => d.id === deckId);
    if (!target) return;

    if (isAnkiNativeEnv() && /^\d+$/.test(deckId)) {
      const reqGen = state.profileGeneration;
      try {
        const res = await callAnki<{
          success?: boolean;
          affected?: number;
          error?: string;
        }>('set_deck_suspended', { deckId, suspended });
        if (reqGen !== state.profileGeneration) return;
        if (!res || res.success === false) {
          showToast(res?.error || tState('operationFailedToast'));
          return;
        }
        const affected = Number(res.affected || 0);
        await appActions.initFromAnki(false);
        trackAnalytics('feature_use', { feature: 'deck_manage' });
        if (affected === 0) {
          showToast(tState('deckSuspendNoChangeToast', { name: target.name }));
        } else {
          showToast(
            tState(suspended ? 'deckSuspendedToast' : 'deckUnsuspendedToast', {
              name: target.name,
              count: affected.toLocaleString(),
            })
          );
        }
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
      }
      return;
    }

    const prefix = `${target.fullName}::`;
    const matchesDeck = (fullName: string) => fullName === target.fullName || fullName.startsWith(prefix);
    const affected = suspended
      ? typeof target.activeCards === 'number'
        ? target.activeCards
        : target.totalCards
      : Math.max(0, target.totalCards - (typeof target.activeCards === 'number' ? target.activeCards : target.totalCards));

    setAppState((prev) => ({
      decks: prev.decks.map((d) => {
        if (!matchesDeck(d.fullName)) return d;
        return {
          ...d,
          activeCards: suspended ? 0 : d.totalCards,
          dueNew: suspended ? 0 : d.dueNew,
          dueReview: suspended ? 0 : d.dueReview,
        };
      }),
      libraryCards: prev.libraryCards.map((c) => {
        if (!matchesDeck(c.deckName)) return c;
        return {
          ...c,
          suspended,
          status: suspended ? 'suspended' : c.status === 'suspended' ? 'review' : c.status,
        };
      }),
    }));
    if (affected === 0) {
      showToast(tState('deckSuspendNoChangeToast', { name: target.name }));
    } else {
      showToast(
        tState(suspended ? 'deckSuspendedToast' : 'deckUnsuspendedToast', {
          name: target.name,
          count: affected.toLocaleString(),
        })
      );
    }
  },

  async prefetchReviewQueue(
    deckId?: string,
    includePreview = false
  ): Promise<{ cards: ReviewCardItem[]; isPreviewOnly?: boolean } | null> {
    if (!isAnkiNativeEnv()) return null;
    const targetDeckId = deckId || state.activeDeckId || state.decks[0]?.id || '';
    try {
      const res = await callAnki<{ cards: ReviewCardItem[]; isPreviewOnly?: boolean; error?: string }>(
        'start_review',
        {
          deckId: targetDeckId,
          includePreviewWhenEmpty: includePreview,
        },
        { timeoutMs: REVIEW_QUEUE_TIMEOUT_MS }
      );
      if (res && !res.error && Array.isArray(res.cards)) {
        return { cards: res.cards, isPreviewOnly: res.isPreviewOnly };
      }
      return null;
    } catch {
      return null;
    }
  },

  async startReview(
    deckId?: string,
    startOnAnswerSide = false,
    includePreview = false,
    options?: {
      limit?: number;
      cardIds?: string[];
      scopedSessionCardIds?: string[] | null;
      preloadedCards?: ReviewCardItem[];
      preloadedIsPreview?: boolean;
    }
  ) {
    const targetDeckId = deckId || state.activeDeckId || state.decks[0]?.id || '';
    const nextScopedIds = options?.scopedSessionCardIds ?? null;
    appActions.stopAudio();
    if (state.reviewFeedbackSound && !state.zenMode) {
      preloadReviewFeedbackSounds();
    }
    const epoch = ++reviewTransitionEpoch;
    const sessionSeq = resetReviewQueueHydration();
    const reqGen = state.profileGeneration;

    // Fast atomic handoff when cards were prefetched during Zen Mode's drum/incense glide:
    // avoids empty-frame flash, IPC hitch, and double-mount on card reveal.
    if (Array.isArray(options?.preloadedCards)) {
      const nowMs = Date.now();
      const cards = options.preloadedCards.filter(
        (c) => !isCardActivelySnoozed(c.id, state.snoozedCards, nowMs)
      );
      const returnedIds = new Set(cards.map((c) => c.id));
      const prunedSnoozed = removeCardsFromSnoozed(
        state.snoozedCards,
        (entry, cid) => entry.dueAtMs <= nowMs && returnedIds.has(cid)
      );
      if (state.inReviewMode) {
        flushPartialReviewSessionAnalytics();
      }
      reviewSessionAnalyticsReported = false;
      setAppState({
        activeDeckId: targetDeckId,
        reviewScopeDeckId: targetDeckId || 'all',
        scopedSessionCardIds: nextScopedIds,
        snoozedCards: prunedSnoozed,
        inReviewMode: true,
        isSessionComplete: cards.length === 0,
        reviewLoading: false,
        reviewLoadError: null,
        isPreviewSession: Boolean(options.preloadedIsPreview || includePreview),
        pendingDayRollover: null,
        reviewSessionDayKey: state.dayBoundary?.available ? state.dayBoundary.schedToday : null,
        reviewQueue: cards,
        currentCardIndex: 0,
        deckCardIndex: 0,
        isCardFlipped: startOnAnswerSide,
        cardShownAtMs: nowMs,
        sessionStudiedCount: 0,
        sessionUniqueCardIds: [],
        sessionNativeRemainingCount: null,
        sessionCorrectCount: 0,
        sessionTotalTimeMs: 0,
        reviewSessionEpoch: state.reviewSessionEpoch + 1,
        undoStack: [],
        revealedHintsCount: 2,
        inlineEditing: false,
        inspectorOpen: false,
        slashMenuOpen: false,
      });
      scheduleNextSnoozeWakeTimer();
      if (cards.length > 0) {
        autoPlayCardSide(cards[0], startOnAnswerSide ? 'back' : 'front');
      }
      return;
    }

    const isNative = isAnkiNativeEnv();
    if (state.inReviewMode) {
      flushPartialReviewSessionAnalytics();
    }
    reviewSessionAnalyticsReported = false;
    setAppState({
      activeDeckId: targetDeckId,
      reviewScopeDeckId: targetDeckId || 'all',
      scopedSessionCardIds: nextScopedIds,
      inReviewMode: true,
      isSessionComplete: false,
      reviewLoading: isNative,
      reviewLoadError: null,
      ...(isNative ? { reviewQueue: [] } : {}),
      isPreviewSession: includePreview,
      pendingDayRollover: null,
      reviewSessionDayKey: state.dayBoundary?.available ? state.dayBoundary.schedToday : null,
      currentCardIndex: 0,
      deckCardIndex: 0,
      isCardFlipped: startOnAnswerSide,
      cardShownAtMs: Date.now(),
      sessionStudiedCount: 0,
      sessionUniqueCardIds: [],
      sessionNativeRemainingCount: null,
      sessionCorrectCount: 0,
      sessionTotalTimeMs: 0,
      reviewSessionEpoch: state.reviewSessionEpoch + 1,
      undoStack: [],
      revealedHintsCount: 2,
      inlineEditing: false,
      inspectorOpen: false,
      scratchpadOpen: false,
      slashMenuOpen: false,
    });

    if (isNative) {
      try {
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
          await new Promise<void>((resolve) => {
            window.requestAnimationFrame(() => setTimeout(resolve, 0));
          });
          if (epoch !== reviewTransitionEpoch || !state.inReviewMode) {
            return;
          }
        }
        const res = await callAnki<{
          cards: ReviewCardItem[];
          remainingCardIds?: string[];
          isPreviewOnly?: boolean;
          error?: string;
        }>(
          'start_review',
          {
            deckId: targetDeckId,
            includePreviewWhenEmpty: includePreview,
            initialBatchSize: REVIEW_INITIAL_BATCH_SIZE,
            ...(options?.limit ? { limit: options.limit } : {}),
            ...(options?.cardIds ? { cardIds: options.cardIds } : {}),
          },
          { timeoutMs: REVIEW_QUEUE_TIMEOUT_MS }
        );
        if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) {
          return;
        }
        const nowMs = Date.now();
        const rawCards = res?.cards || [];
        const cards = rawCards.filter(
          (c) => !isCardActivelySnoozed(c.id, state.snoozedCards, nowMs)
        );
        if (res?.error && cards.length === 0) {
          setAppState({
            reviewQueue: [],
            currentCardIndex: 0,
            reviewLoading: false,
            reviewLoadError: res.error,
            isPreviewSession: Boolean(res?.isPreviewOnly || includePreview),
            isSessionComplete: false,
          });
          return;
        }
        const returnedIds = new Set(cards.map((c) => c.id));
        const prunedSnoozed = removeCardsFromSnoozed(
          state.snoozedCards,
          (entry, cid) => entry.dueAtMs <= nowMs && returnedIds.has(cid)
        );
        const effectivePreview = Boolean(res?.isPreviewOnly || includePreview);
        const totalDueNum =
          !effectivePreview && !nextScopedIds && typeof (res as any)?.totalDue === 'number'
            ? Number((res as any).totalDue)
            : null;
        setAppState({
          reviewQueue: cards,
          snoozedCards: prunedSnoozed,
          currentCardIndex: 0,
          reviewLoading: false,
          reviewLoadError: null,
          isPreviewSession: effectivePreview,
          sessionNativeRemainingCount: totalDueNum,
          isSessionComplete: cards.length === 0,
          cardShownAtMs: nowMs,
        });
        scheduleNextSnoozeWakeTimer();
        if (cards.length > 0) {
          autoPlayCardSide(cards[0], startOnAnswerSide ? 'back' : 'front');
        }
        if (Array.isArray(res?.remainingCardIds) && res.remainingCardIds.length > 0) {
          startBackgroundQueueHydration(
            res.remainingCardIds,
            effectivePreview,
            sessionSeq,
            reqGen
          );
        }
        return;
      } catch (err: any) {
        if (epoch !== reviewTransitionEpoch || !state.inReviewMode) {
          return;
        }
        setAppState({
          reviewQueue: [],
          currentCardIndex: 0,
          reviewLoading: false,
          reviewLoadError: String(err?.message || tState('reviewLoadFailedTitle')),
          isSessionComplete: false,
        });
        scheduleNextSnoozeWakeTimer();
        return;
      }
    }

    const nowMs = Date.now();
    const targetDeck = state.decks.find((d) => d.id === targetDeckId);
    const matchingLibCards = state.libraryCards.filter((c) => {
      if (c.suspended) return false;
      if (isCardActivelySnoozed(c.id, state.snoozedCards, nowMs)) return false;
      if (options?.cardIds && !options.cardIds.includes(c.id)) return false;
      const inDeck =
        !targetDeckId ||
        c.deckId === targetDeckId ||
        (targetDeck && (c.fullDeckName || c.deckName).startsWith(targetDeck.fullName));
      if (!inDeck) return false;
      if (includePreview || options?.cardIds) return true;
      return c.status === 'due' || c.status === 'new';
    });

    const synthesizedQueue: ReviewCardItem[] = matchingLibCards.map((cardItem) => ({
      id: cardItem.id,
      noteId: cardItem.noteId,
      noteTypeName: 'Basic',
      isCloze: (cardItem.frontHtml || cardItem.front).includes('{{c1::'),
      cardType: cardItem.status === 'new' ? 'new' : 'review',
      isPreviewOnly: includePreview,
      deckId: cardItem.deckId,
      deckName: cardItem.deckName,
      fullDeckName: cardItem.fullDeckName || cardItem.deckName,
      front: cardItem.front,
      reading: cardItem.reading || '',
      meaning: cardItem.back,
      etymology: cardItem.etymology || '',
      example: cardItem.example || '',
      extraHint: cardItem.extraHint || '',
      frontHtml: cardItem.frontHtml || cardItem.front,
      frontAnswerHtml: cardItem.frontHtml || cardItem.front,
      backHtml: cardItem.backHtml || cardItem.back,
      audioFiles: cardItem.audioFiles || [],
      frontAudioFiles: cardItem.frontAudioFiles,
      backAudioFiles: cardItem.backAudioFiles,
      fields: cardItem.fields || {
        [tState('cardFrontLabel')]: cardItem.front,
        [tState('cardBackLabel')]: cardItem.back,
      },
      fieldOrder: cardItem.fields
        ? Object.keys(cardItem.fields)
        : [tState('cardFrontLabel'), tState('cardBackLabel')],
      tags: cardItem.tags,
      reps: cardItem.reps,
      lapses: 0,
      intervalDays: cardItem.intervalDays,
      stability: cardItem.stability,
      difficulty: 5.0,
      lastReviewText: cardItem.lastReviewText || tState('statusNew'),
      suspended: cardItem.suspended,
      flags: cardItem.flags || 0,
      predictions: {
        again: '10m',
        hard: '2d',
        good: '4d',
        easy: '9d',
      },
      history: [],
    }));

    setAppState({
      reviewQueue: synthesizedQueue,
      currentCardIndex: 0,
      reviewLoading: false,
      reviewLoadError: null,
      isPreviewSession: includePreview,
      isSessionComplete: synthesizedQueue.length === 0,
      cardShownAtMs: Date.now(),
    });
    scheduleNextSnoozeWakeTimer();
    if (synthesizedQueue.length > 0 && epoch === reviewTransitionEpoch && state.inReviewMode) {
      autoPlayCardSide(synthesizedQueue[0], startOnAnswerSide ? 'back' : 'front');
    }
  },

  openCardInReviewerAndEdit(cardItem: LibraryCardItem, startEditing = true) {
    if (startEditing) {
      appActions.openCardEditor(cardItem);
      return;
    }

    const existingIdx = state.reviewQueue.findIndex((c) => c.id === cardItem.id);
    if (existingIdx >= 0) {
      setAppState({
        inReviewMode: true,
        isSessionComplete: false,
        currentCardIndex: existingIdx,
        isCardFlipped: true,
        cardShownAtMs: Date.now(),
        inlineEditing: startEditing,
        inspectorOpen: true,
        cmdKOpen: false,
      });
      return;
    }

    const synthesized: ReviewCardItem = {
      id: cardItem.id,
      noteId: cardItem.noteId,
      noteTypeName: 'Basic',
      isCloze: (cardItem.frontHtml || cardItem.front).includes('{{c1::'),
      cardType: cardItem.status === 'new' ? 'new' : 'review',
      deckId: cardItem.deckId,
      deckName: cardItem.deckName,
      fullDeckName: cardItem.fullDeckName || cardItem.deckName,
      front: cardItem.front,
      reading: cardItem.reading || `${cardItem.deckName}`,
      meaning: cardItem.back,
      etymology: cardItem.etymology || '',
      example: cardItem.example || '',
      extraHint: cardItem.extraHint || '',
      frontHtml: cardItem.frontHtml || cardItem.front,
      frontAnswerHtml: cardItem.frontHtml || cardItem.front,
      backHtml: cardItem.backHtml || cardItem.back,
      audioFiles: cardItem.audioFiles || [],
      frontAudioFiles: cardItem.frontAudioFiles,
      backAudioFiles: cardItem.backAudioFiles,
      fields: cardItem.fields || {
        [tState('cardFrontLabel')]: cardItem.front,
        [tState('cardBackLabel')]: cardItem.back,
        ...(cardItem.example ? { [tState('exampleLabel')]: cardItem.example } : {}),
      },
      fieldOrder: cardItem.fields
        ? Object.keys(cardItem.fields)
        : [
            tState('cardFrontLabel'),
            tState('cardBackLabel'),
            ...(cardItem.example ? [tState('exampleLabel')] : []),
          ],
      tags: cardItem.tags,
      reps: cardItem.reps,
      lapses: 0,
      intervalDays: cardItem.intervalDays,
      stability: cardItem.stability,
      difficulty: cardItem.difficultyLevel === 'high' ? 7.2 : 4.8,
      lastReviewText: cardItem.lastReviewText || '',
      suspended: cardItem.suspended,
      flags: cardItem.flags || 0,
      predictions: {
        again: '10m',
        hard: '2d',
        good: '4d',
        easy: '9d',
      },
      history: [],
    };

    const sessionSeq = resetReviewQueueHydration();
    const reqGen = state.profileGeneration;
    setAppState((prev) => ({
      reviewQueue: [synthesized, ...prev.reviewQueue],
      currentCardIndex: 0,
      inReviewMode: true,
      isSessionComplete: false,
      isCardFlipped: true,
      cardShownAtMs: Date.now(),
      inlineEditing: startEditing,
      inspectorOpen: true,
      cmdKOpen: false,
    }));

    if (isAnkiNativeEnv()) {
      void callAnki<{ cards?: ReviewCardItem[] }>('get_review_queue', {
        cardIds: [cardItem.id],
        limit: 1,
        isPreviewOnly: true,
      })
        .then((res) => {
          if (
            reqGen !== state.profileGeneration ||
            sessionSeq !== reviewSessionSeq ||
            !state.inReviewMode
          ) {
            return;
          }
          const richCard = res?.cards?.[0];
          if (!richCard) return;
          setAppState((prev) => {
            const idx = prev.reviewQueue.findIndex((c) => c.id === cardItem.id);
            if (idx < 0) return {};
            const nextQueue = [...prev.reviewQueue];
            nextQueue[idx] = { ...richCard, isPreviewOnly: prev.reviewQueue[idx].isPreviewOnly };
            return { reviewQueue: nextQueue };
          });
        })
        .catch(() => {});
    }
  },

  exitReview() {
    flushPartialReviewSessionAnalytics();
    const wasComplete = state.isSessionComplete;
    const studied = state.sessionStudiedCount;
    const correct = state.sessionCorrectCount;
    const wasPreview = state.isPreviewSession;
    reviewTransitionEpoch += 1;
    resetReviewQueueHydration();
    clearSnoozeWakeTimer();
    appActions.stopAudio();
    setAppState({
      inReviewMode: false,
      isSessionComplete: false,
      reviewLoading: false,
      reviewLoadError: null,
      isPreviewSession: false,
      scopedSessionCardIds: null,
      zenEnteredFromReview: false,
      pendingDayRollover: null,
      reviewSessionDayKey: null,
      undoStack: [],
      inlineEditing: false,
      inspectorOpen: false,
      scratchpadOpen: false,
      slashMenuOpen: false,
      ...(wasComplete ? { supportPromptTaskCompleted: false } : {}),
    });
    if (!wasComplete && studied >= 3) {
      const accPct = Math.round((correct / studied) * 100);
      const smoothSession = wasPreview
        ? studied >= 5
        : accPct >= SUPPORT_PROMPT_MIN_SESSION_ACCURACY;
      const delta = Math.min(4, Math.max(1, Math.ceil(studied / 5)));
      trackSupportWorkspaceActivity({
        actionDelta: delta,
        markTaskCompleted: smoothSession,
      });
      if (!smoothSession && state.supportPromptTaskCompleted) {
        setAppState({ supportPromptTaskCompleted: false });
      }
    }
    if (isAnkiNativeEnv()) {
      appActions.initFromAnki(true);
    }
  },

  enterZenMode() {
    if (state.zenMode) return;
    const wasInReview = state.inReviewMode;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const shouldShowThreshold = !prefersReducedMotion && !wasInReview;
    runZenViewTransition('enter', () => {
      if (state.zenMode) return;
      setAppState({
        zenMode: true,
        zenReturnTab: state.activeTab,
        zenEnteredFromReview: wasInReview,
        zenThresholdVisible: shouldShowThreshold,
        zenThresholdExiting: false,
        cmdKOpen: false,
        quickAddOpen: false,
        editingCardData: null,
        settingsOpen: false,
        vacationModalOpen: false,
        icuModalOpen: false,
        rescueModalOpen: false,
        receiptModalOpen: false,
        customStudyModalOpen: false,
        quickGuideOpen: false,
        activeGuideTour: null,
        studyGoalsModalOpen: false,
        whatsNewModalOpen: false,
        onboardingModalOpen: false,
        supportPromptModalOpen: false,
        inspectorOpen: false,
        scratchpadOpen: false,
        inlineEditing: false,
        slashMenuOpen: false,
        optionKeyHeld: false,
      });
    });
    setZenSfxVolume(state.zenSfxVolume);
    setZenAmbienceVolume(state.zenAmbienceVolume);
    if (state.zenAmbience !== 'silent' && state.zenAmbienceVolume > 0) {
      // Defer Web Audio ambience initialization past first paint so CoreAudio / AudioContext
      // startup never stalls the Workspace -> Zen transition on macOS QtWebEngine.
      const targetAmbience = state.zenAmbience;
      const ambienceTimer = setTimeout(() => {
        if (state.zenMode && state.zenAmbience === targetAmbience && state.zenAmbienceVolume > 0) {
          setZenAmbienceScene(targetAmbience, true);
        }
      }, 120);
      if (typeof (ambienceTimer as unknown as { unref?: () => void })?.unref === 'function') {
        (ambienceTimer as unknown as { unref: () => void }).unref();
      }
    } else {
      stopZenAmbience(0.4);
    }
    if (isAnkiNativeEnv()) {
      const chromeTimer = setTimeout(() => {
        if (state.zenMode) {
          callAnki('set_zen_window_chrome', { hidden: true }).catch(() => {});
        }
      }, 0);
      if (typeof (chromeTimer as unknown as { unref?: () => void })?.unref === 'function') {
        (chromeTimer as unknown as { unref: () => void }).unref();
      }
    }
    // When the interactive incense ceremony is shown, the singing bowl is choreographed to strike
    // at the golden peak after the user lights the incense; when skipping the threshold (reduced motion,
    // mid-review entry, or repeat same-day entry), strike gently after first paint.
    if (!shouldShowThreshold) {
      const bellTimer = setTimeout(() => {
        if (state.zenMode) {
          playZenEnterBell(state.zenSoundEnabled);
        }
      }, 80);
      if (typeof (bellTimer as unknown as { unref?: () => void })?.unref === 'function') {
        (bellTimer as unknown as { unref: () => void }).unref();
      }
    }
    trackAnalytics('feature_use', { feature: 'zen_mode' });
    if (wasInReview) {
      showToast(
        tState('zenEnteredInReviewToast', {
          key: formatShortcut('Cmd Shift Z', state.envInfo.platform),
        })
      );
    }
  },

  dismissZenThreshold() {
    if (state.zenThresholdVisible || state.zenThresholdExiting) {
      setAppState({ zenThresholdVisible: false, zenThresholdExiting: false });
    }
  },

  toggleZenSound() {
    const next = !state.zenSoundEnabled;
    const restoredVol = next && state.zenSfxVolume <= 0 ? 0.5 : state.zenSfxVolume;
    if (next) {
      setZenSfxVolume(restoredVol);
    }
    setAppState({ zenSoundEnabled: next, zenSfxVolume: restoredVol });
    persistZenAudioPrefs({ zenSoundEnabled: next, zenSfxVolume: restoredVol });
    if (next) {
      playZenPaperTouch(true, 'settle');
    }
  },

  setZenSfxVolume(volume: number) {
    const clamped = Number.isFinite(volume)
      ? Math.max(0, Math.min(1, Math.round(volume * 100) / 100))
      : 0.5;
    setZenSfxVolume(clamped);
    if (clamped <= 0) {
      setAppState({ zenSfxVolume: 0, zenSoundEnabled: false });
      persistZenAudioPrefs({ zenSfxVolume: 0, zenSoundEnabled: false }, 200);
      return;
    }
    setAppState({ zenSfxVolume: clamped, zenSoundEnabled: true });
    persistZenAudioPrefs({ zenSfxVolume: clamped, zenSoundEnabled: true }, 200);
  },

  setZenAmbienceVolume(volume: number) {
    const clamped = Number.isFinite(volume)
      ? Math.max(0, Math.min(1, Math.round(volume * 100) / 100))
      : 0.5;
    setZenAmbienceVolume(clamped);
    setAppState({ zenAmbienceVolume: clamped });
    persistZenAudioPrefs({ zenAmbienceVolume: clamped }, 200);
    if (clamped > 0 && state.zenAmbience !== 'silent') {
      setZenAmbienceScene(state.zenAmbience, true);
    }
  },

  setZenAmbience(scene: ZenAmbienceScene) {
    if (scene === 'silent') {
      setAppState({ zenAmbience: 'silent' });
      setZenAmbienceScene('silent', false);
      persistZenAudioPrefs({ zenAmbience: 'silent' });
      return;
    }
    const effectiveVol = state.zenAmbienceVolume <= 0 ? 0.5 : state.zenAmbienceVolume;
    setZenAmbienceVolume(effectiveVol);
    setAppState({ zenAmbience: scene, zenAmbienceVolume: effectiveVol });
    setZenAmbienceScene(scene, true);
    persistZenAudioPrefs({ zenAmbience: scene, zenAmbienceVolume: effectiveVol });
    trackAnalytics('feature_use', { feature: 'zen_ambience' });
  },

  exitZenMode() {
    if (!state.zenMode) return;
    if (state.inReviewMode) {
      // Entered Zen Mode mid-review and still studying: drop cleanly back to standard Reviewer on the same card.
      if (!state.isSessionComplete && state.zenEnteredFromReview) {
        stopZenAmbience(1.25);
        if (isAnkiNativeEnv()) {
          callAnki('set_zen_window_chrome', { hidden: false }).catch(() => {});
        }
        runZenViewTransition('exit', () => {
          setAppState({
            zenMode: false,
            zenEnteredFromReview: false,
            zenThresholdVisible: false,
            zenThresholdExiting: false,
            optionKeyHeld: false,
          });
        });
        return;
      }
      appActions.exitZenModeAndReview();
      return;
    }
    const returnTab = state.zenReturnTab || 'dashboard';
    stopZenAmbience(1.25);
    if (isAnkiNativeEnv()) {
      callAnki('set_zen_window_chrome', { hidden: false }).catch(() => {});
    }
    runZenViewTransition('exit', () => {
      setAppState({
        zenMode: false,
        zenEnteredFromReview: false,
        zenThresholdVisible: false,
        zenThresholdExiting: false,
        optionKeyHeld: false,
        activeTab: returnTab,
      });
    });
  },

  exitZenModeAndReview() {
    const wasInReview = state.inReviewMode;
    const returnTab = wasInReview ? 'dashboard' : state.zenReturnTab || 'dashboard';
    stopZenAmbience(1.25);
    if (isAnkiNativeEnv()) {
      callAnki('set_zen_window_chrome', { hidden: false }).catch(() => {});
    }
    runZenViewTransition('exit', () => {
      setAppState({
        zenMode: false,
        zenEnteredFromReview: false,
        zenThresholdVisible: false,
        zenThresholdExiting: false,
        activeTab: returnTab,
        optionKeyHeld: false,
      });
      if (wasInReview) {
        appActions.exitReview();
      }
    });
  },

  toggleZenMode() {
    if (state.zenMode) {
      appActions.exitZenMode();
    } else {
      appActions.enterZenMode();
    }
  },

  flipCard() {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    const nextFlipped = !state.isCardFlipped;
    setAppState({ isCardFlipped: nextFlipped });
    if (nextFlipped) {
      if (state.reviewFeedbackSound && !state.zenMode) {
        preloadReviewFeedbackSounds();
      }
      if (state.zenMode) {
        const backWillAutoPlay =
          resolveAutoPlayAudioFiles(currentCard, 'back', {
            autoPlayFrontAudio: state.autoPlayFrontAudio,
            autoPlayBackAudio: state.autoPlayBackAudio,
          }).length > 0;
        if (!backWillAutoPlay) {
          playZenPaperTouch(state.zenSoundEnabled, 'flip');
        }
      }
      autoPlayCardSide(currentCard, 'back');
    } else {
      appActions.stopAudio();
    }
  },

  setCardAudioVolume(volumePct: number) {
    const clamped = Number.isFinite(volumePct)
      ? Math.max(0, Math.min(100, Math.round(volumePct)))
      : 100;
    setAppState({ cardAudioVolume: clamped });
    if (audioVolumeSaveTimer) clearTimeout(audioVolumeSaveTimer);
    audioVolumeSaveTimer = setTimeout(() => {
      audioVolumeSaveTimer = null;
      if (isAnkiNativeEnv()) {
        callAnki('save_preferences', { cardAudioVolume: state.cardAudioVolume }).catch(() => {});
      }
    }, 160);
  },

  setReviewFeedbackSoundVolume(volumePct: number) {
    const clamped = Number.isFinite(volumePct)
      ? Math.max(0, Math.min(100, Math.round(volumePct)))
      : 60;
    setReviewFeedbackAudioVolume(clamped);
    setAppState({ reviewFeedbackSoundVolume: clamped });
    if (feedbackVolumeSaveTimer) clearTimeout(feedbackVolumeSaveTimer);
    feedbackVolumeSaveTimer = setTimeout(() => {
      feedbackVolumeSaveTimer = null;
      if (isAnkiNativeEnv()) {
        callAnki('save_preferences', {
          reviewFeedbackSoundVolume: state.reviewFeedbackSoundVolume,
        }).catch(() => {});
      }
    }, 160);
  },

  async playAudio(target?: string | string[], silentToast = false) {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    const explicitFiles = resolveAudioFilesToPlay(target);
    const files =
      explicitFiles.length > 0
        ? explicitFiles
        : resolveManualPlayAudioFiles(currentCard, state.isCardFlipped);
    const targetFile = files[0];
    if (!targetFile) {
      if (!silentToast && !state.zenMode) {
        showToast(tState('readAloud'));
      }
      return;
    }

    if (audioHighlightTimer) {
      clearTimeout(audioHighlightTimer);
      audioHighlightTimer = null;
    }
    if (state.zenMode && state.zenAmbience !== 'silent' && state.zenAmbienceVolume > 0) {
      setZenAmbienceDucked(true, 2600);
    }
    setAppState({ playingAudioFile: targetFile });
    if (isAnkiNativeEnv()) {
      try {
        await callAnki('play_audio', {
          filename: targetFile,
          filenames: files,
          volume: state.cardAudioVolume,
        });
        if (!silentToast) {
          trackAnalytics('feature_use', { feature: 'audio_play' });
        }
      } catch {}
    }

    if (!silentToast && !state.zenMode) {
      showToast(
        files.length > 1
          ? `${tState('readAloud')}: ${targetFile} (+${files.length - 1})`
          : `${tState('readAloud')}: ${targetFile}`
      );
    }
    audioHighlightTimer = setTimeout(() => {
      audioHighlightTimer = null;
      setAppState({ playingAudioFile: null });
    }, 900);
  },

  /** 停止 Anki 原生 AVPlayer 正在播放的音频（离开复习界面/切换卡片时调用）。 */
  stopAudio() {
    if (audioHighlightTimer) {
      clearTimeout(audioHighlightTimer);
      audioHighlightTimer = null;
    }
    if (state.zenMode) {
      setZenAmbienceDucked(false, 0);
    }
    setAppState({ playingAudioFile: null });
    if (isAnkiNativeEnv()) {
      callAnki('stop_audio', {}).catch(() => {});
    }
  },

  revealNextHint() {
    setAppState((prev) => ({
      revealedHintsCount: prev.revealedHintsCount >= 3 ? 1 : prev.revealedHintsCount + 1,
    }));
  },

  /**
   * 当前队列快照用完后，重新向 Anki 调度器要一次队列。
   *
   * 刚答完的新卡/复习卡还处在 1m / 10m 学习步里，`get_queued_cards()` 的
   * learn-ahead 会把它们放回队列（原生 Anki 也是这么继续的）。
   * 若本次会话为自定义学习选定集（`scopedSessionCardIds` 非空），则仅向后端
   * 请求该选定集内仍处于日内学习步的卡片，绝不越界拉取所在牌组其他卡。
   * 同时自动过滤仍在 30 分钟跳过冷却期内的暂缓卡片。
   */
  async continueReviewSession(options?: { forDayRollover?: boolean }): Promise<ReviewCardItem[] | null> {
    if (!isAnkiNativeEnv()) return null;
    const cur = getAppState();
    const scope = cur.reviewScopeDeckId || cur.activeDeckId || 'all';
    const scopedIds =
      !options?.forDayRollover &&
      Array.isArray(cur.scopedSessionCardIds) &&
      cur.scopedSessionCardIds.length > 0
        ? cur.scopedSessionCardIds
        : null;
    try {
      const res = await callAnki<{ cards: ReviewCardItem[] }>(
        'start_review',
        scopedIds
          ? {
              deckId: scope,
              cardIds: scopedIds,
              onlyIntradayLearning: true,
              limit: Math.max(1, scopedIds.length),
            }
          : {
              deckId: scope,
              includePreviewWhenEmpty: false,
            },
        { timeoutMs: REVIEW_QUEUE_TIMEOUT_MS }
      );
      const nowMs = Date.now();
      const snoozed = getAppState().snoozedCards;
      const cards = (res?.cards || []).filter((c) => !isCardActivelySnoozed(c.id, snoozed, nowMs));
      return cards.length > 0 ? cards : null;
    } catch {
      return null;
    }
  },

  /** 在学习横幅点击“立即同步”时，手动将当前队列平滑切换为新一天的实时队列。 */
  async syncPendingDayRolloverQueue() {
    appActions.stopAudio();
    clearSnoozeWakeTimer();
    const epoch = ++reviewTransitionEpoch;
    const sessionSeq = resetReviewQueueHydration();
    const reqGen = state.profileGeneration;
    const scope = state.reviewScopeDeckId || state.activeDeckId || 'all';

    if (isAnkiNativeEnv()) {
      try {
        const res = await callAnki<{
          cards: ReviewCardItem[];
          remainingCardIds?: string[];
          isPreviewOnly?: boolean;
        }>(
          'start_review',
          {
            deckId: scope,
            includePreviewWhenEmpty: false,
            initialBatchSize: REVIEW_INITIAL_BATCH_SIZE,
          },
          { timeoutMs: REVIEW_QUEUE_TIMEOUT_MS }
        );
        if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) return;
        const cards = res?.cards || [];
        const effectivePreview = Boolean(res?.isPreviewOnly);
        setAppState((prev) => ({
          reviewQueue: cards,
          scopedSessionCardIds: null,
          snoozedCards: {},
          currentCardIndex: 0,
          isPreviewSession: effectivePreview,
          isSessionComplete: cards.length === 0,
          isCardFlipped: false,
          cardShownAtMs: Date.now(),
          pendingDayRollover: null,
          reviewSessionDayKey: prev.dayBoundary?.available
            ? prev.dayBoundary.schedToday
            : prev.reviewSessionDayKey,
        }));
        if (cards.length > 0) {
          autoPlayCardSide(cards[0], 'front');
        }
        if (Array.isArray(res?.remainingCardIds) && res.remainingCardIds.length > 0) {
          startBackgroundQueueHydration(
            res.remainingCardIds,
            effectivePreview,
            sessionSeq,
            reqGen
          );
        }
        showToast(tState('dayRolloverQueueSyncedToast', { n: cards.length }));
        await appActions.initFromAnki(true, { skipReviewQueueRefresh: true });
        return;
      } catch {}
    }

    setAppState((prev) => ({
      scopedSessionCardIds: null,
      snoozedCards: {},
      pendingDayRollover: null,
      reviewSessionDayKey: prev.dayBoundary?.available
        ? prev.dayBoundary.schedToday
        : prev.reviewSessionDayKey,
    }));
  },

  /**
   * 跳过当前卡片，30 分钟后再次出现（零数据库写入、零 revlog 污染，且安全隔离撤销栈）。
   */
  async snoozeCurrentReviewCard(durationMs = REVIEW_SNOOZE_DURATION_MS) {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    if (!currentCard || state.isSessionComplete) return;

    appActions.stopAudio();
    const epoch = ++reviewTransitionEpoch;
    const reqGen = state.profileGeneration;
    const nowMs = Date.now();
    const safeDurationMs = Math.max(1000, durationMs);
    const dueAtMs = nowMs + safeDurationMs;
    const isPreview = Boolean(state.isPreviewSession || currentCard.isPreviewOnly);

    const snapshot = buildReviewUndoSnapshot(state, currentCard, {
      wasFlipped: state.isCardFlipped,
      nativeUndoable: false,
      includeSnoozedSnapshot: true,
    });

    const nextSnoozedBase: Record<string, SnoozedCardEntry> = {
      ...state.snoozedCards,
      [currentCard.id]: {
        card: { ...currentCard },
        snoozedAtMs: nowMs,
        dueAtMs,
        scopeDeckId: state.reviewScopeDeckId || state.activeDeckId || 'all',
        scopedSessionId: state.scopedSessionCardIds ? 'scoped' : null,
        isPreviewOnly: isPreview,
      },
    };

    const beforeSlice = state.reviewQueue.slice(0, state.currentCardIndex);
    const afterSlice = state.reviewQueue
      .slice(state.currentCardIndex + 1)
      .filter((c) => c.id !== currentCard.id);

    const upcomingIdSet = new Set(afterSlice.map((c) => c.id));
    const { dueCards, nextSnoozed } = extractDueSnoozedForSession(
      { ...state, snoozedCards: nextSnoozedBase },
      nowMs,
      upcomingIdSet
    );

    let nextQueue = [...beforeSlice, ...dueCards, ...afterSlice];
    let isQueueExhausted = state.currentCardIndex >= nextQueue.length;
    if (isQueueExhausted && isAnkiNativeEnv()) {
      const curSessionSeq = reviewSessionSeq;
      await waitForQueueHydrationIfNeeded(curSessionSeq, reqGen);
      if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) {
        return;
      }
      const hydratedTail = state.reviewQueue.filter(
        (c) =>
          c.id !== currentCard.id &&
          !nextQueue.some((q) => q.id === c.id) &&
          !isCardActivelySnoozed(c.id, nextSnoozed, nowMs)
      );
      if (hydratedTail.length > 0) {
        nextQueue = [...nextQueue, ...hydratedTail];
        isQueueExhausted = state.currentCardIndex >= nextQueue.length;
      }
    }

    let continuation: ReviewCardItem[] | null = null;
    if (isQueueExhausted && !isPreview && isAnkiNativeEnv()) {
      // Temporarily reflect snoozed card before continueReviewSession filters results.
      setAppState({ snoozedCards: nextSnoozed });
      continuation = await appActions.continueReviewSession();
      if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) {
        return;
      }
    }

    const finalQueue = continuation ?? nextQueue;
    const finalIndex = continuation
      ? 0
      : isQueueExhausted
      ? Math.max(0, finalQueue.length - 1)
      : state.currentCardIndex;
    const nextIsComplete = continuation ? false : isQueueExhausted;

    setAppState((prev) => ({
      undoStack: [...prev.undoStack, snapshot],
      snoozedCards: nextSnoozed,
      reviewQueue: finalQueue,
      currentCardIndex: finalIndex,
      deckCardIndex: prev.deckCardIndex + 1,
      isSessionComplete: nextIsComplete,
      isCardFlipped: false,
      inlineEditing: false,
      editingField: null,
      slashMenuOpen: false,
      inspectorOpen: false,
      cardShownAtMs: Date.now(),
      revealedHintsCount: 2,
    }));

    scheduleNextSnoozeWakeTimer();
    trackAnalytics('feature_use', { feature: 'skip_card_30m' });

    if (epoch === reviewTransitionEpoch && state.inReviewMode && !nextIsComplete) {
      autoPlayCardSide(state.reviewQueue[state.currentCardIndex], 'front');
    }

    const mins = Math.max(1, Math.round(safeDurationMs / 60000));
    showToast(tState('skipCard30mToast', { mins }));
  },

  /** 将所有已满 30 分钟冷却期、且属于当前复习范围的暂缓卡片放回复习队列。 */
  wakeDueSnoozedCards(nowMs = Date.now()): number {
    if (!state.inReviewMode) return 0;
    const upcomingIdSet = new Set(
      state.isSessionComplete
        ? []
        : state.reviewQueue.slice(state.currentCardIndex).map((c) => c.id)
    );
    const { dueCards, nextSnoozed } = extractDueSnoozedForSession(state, nowMs, upcomingIdSet);
    if (nextSnoozed === state.snoozedCards) {
      scheduleNextSnoozeWakeTimer();
      return 0;
    }

    if (dueCards.length === 0) {
      setAppState({ snoozedCards: nextSnoozed });
      scheduleNextSnoozeWakeTimer();
      return 0;
    }

    if (state.isSessionComplete || state.reviewQueue.length === 0) {
      setAppState({
        snoozedCards: nextSnoozed,
        reviewQueue: dueCards,
        currentCardIndex: 0,
        isSessionComplete: false,
        isCardFlipped: false,
        inlineEditing: false,
        editingField: null,
        slashMenuOpen: false,
        cardShownAtMs: nowMs,
        revealedHintsCount: 2,
      });
      autoPlayCardSide(dueCards[0], 'front');
      if (!state.zenMode) {
        showToast(tState('snoozedCardsReturnedToast', { n: dueCards.length }));
      }
    } else {
      setAppState((prev) => {
        const insertAt = Math.min(prev.currentCardIndex + 1, prev.reviewQueue.length);
        const updatedQueue = [
          ...prev.reviewQueue.slice(0, insertAt),
          ...dueCards,
          ...prev.reviewQueue.slice(insertAt),
        ];
        return {
          snoozedCards: nextSnoozed,
          reviewQueue: updatedQueue,
        };
      });
    }

    scheduleNextSnoozeWakeTimer();
    return dueCards.length;
  },

  /** 在复习完成页点击「立即学习已跳过卡片」时，不等满 30 分钟直接唤回暂缓卡片。 */
  resumeSnoozedCardsNow(): number {
    if (!state.inReviewMode) return 0;
    const entries = Object.values(state.snoozedCards)
      .filter((entry) => isSnoozedEntryInCurrentSession(entry, state))
      .sort((a, b) => a.snoozedAtMs - b.snoozedAtMs);
    if (entries.length === 0) return 0;

    const resumedIds = new Set(entries.map((e) => e.card.id));
    const nextSnoozed = removeCardsFromSnoozed(state.snoozedCards, (_entry, cid) =>
      resumedIds.has(cid)
    );
    const cards = entries.map((e) => ({ ...e.card }));
    const nowMs = Date.now();

    if (state.isSessionComplete || state.reviewQueue.length === 0) {
      setAppState({
        snoozedCards: nextSnoozed,
        reviewQueue: cards,
        currentCardIndex: 0,
        isSessionComplete: false,
        isCardFlipped: false,
        inlineEditing: false,
        editingField: null,
        slashMenuOpen: false,
        cardShownAtMs: nowMs,
        revealedHintsCount: 2,
      });
      autoPlayCardSide(cards[0], 'front');
    } else {
      const existingUpcoming = new Set(
        state.reviewQueue.slice(state.currentCardIndex).map((c) => c.id)
      );
      const deduped = cards.filter((c) => !existingUpcoming.has(c.id));
      setAppState((prev) => {
        const insertAt = Math.min(prev.currentCardIndex + 1, prev.reviewQueue.length);
        return {
          snoozedCards: nextSnoozed,
          reviewQueue: [
            ...prev.reviewQueue.slice(0, insertAt),
            ...deduped,
            ...prev.reviewQueue.slice(insertAt),
          ],
        };
      });
    }

    scheduleNextSnoozeWakeTimer();
    showToast(tState('snoozedCardsResumedToast', { n: cards.length }));
    return cards.length;
  },

  async answerCurrentCard(
    ease: 1 | 2 | 3 | 4,
    options?: { skipZenTouchSound?: boolean; skipFeedbackSound?: boolean }
  ) {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    if (!currentCard) return;
    if (answerInFlightCardKey !== null) return;

    const flightKey = `${currentCard.id}:${currentCard.reps}:${++answerTokenSeq}`;
    answerInFlightCardKey = flightKey;
    try {
    // 翻到下一张前先停掉上一张可能还在播的音频（原生复习界面同样会停）
    appActions.stopAudio();
    const epoch = ++reviewTransitionEpoch;
    const reqGen = state.profileGeneration;

    const realElapsedMs = Math.max(500, Math.min(60000, Date.now() - state.cardShownAtMs));
    const isPreview = Boolean(state.isPreviewSession || currentCard.isPreviewOnly);
    const isNative = isAnkiNativeEnv();
    const isNativeDriven = Boolean(
      isNative && !isPreview && !state.scopedSessionCardIds && /^\d+$/.test(currentCard.id)
    );

    const snapshot = buildReviewUndoSnapshot(state, currentCard, {
      wasFlipped: true,
    });

    let answerRes: {
      answered?: boolean;
      rated?: boolean;
      stale?: boolean;
      duplicateIgnored?: boolean;
      error?: string;
      updatedQueue?: number;
      predictions?: ReviewCardItem['predictions'];
      nativeNextResolved?: boolean;
      nextCard?: ReviewCardItem | null;
      prefetchCard?: ReviewCardItem | null;
      nativeRemainingCount?: number;
    } | null = null;

    if (isNative && !isPreview && /^\d+$/.test(currentCard.id)) {
      try {
        const nowPreMs = Date.now();
        const activeSnoozedIds = Object.keys(state.snoozedCards).filter(
          (cid) => cid !== currentCard.id && isCardActivelySnoozed(cid, state.snoozedCards, nowPreMs)
        );
        const expectedReps =
          typeof currentCard.cardReps === 'number' ? currentCard.cardReps : currentCard.reps;
        const answerToken = `${currentCard.id}:${expectedReps}:${nowPreMs}:${answerTokenSeq}`;
        answerRes = await callAnki<{
          answered?: boolean;
          rated?: boolean;
          stale?: boolean;
          duplicateIgnored?: boolean;
          error?: string;
          updatedQueue?: number;
          predictions?: ReviewCardItem['predictions'];
          nativeNextResolved?: boolean;
          nextCard?: ReviewCardItem | null;
          prefetchCard?: ReviewCardItem | null;
          nativeRemainingCount?: number;
        }>('answer_card', {
          cardId: currentCard.id,
          ease,
          elapsedMs: realElapsedMs,
          isPreviewOnly: false,
          answerToken,
          expectedReps,
          ...(isNativeDriven
            ? {
                fetchNextNative: true,
                scopeDeckId: state.reviewScopeDeckId || state.activeDeckId || 'all',
                excludeCardIds: activeSnoozedIds,
              }
            : {}),
        });
        if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) {
          return;
        }
        if (answerRes?.duplicateIgnored || answerRes?.stale) {
          if (answerRes.nativeNextResolved) {
            if (answerRes.nextCard) {
              setAppState((prev) => {
                const trimmed = prev.reviewQueue.slice(0, prev.currentCardIndex);
                const nextSlice = [answerRes!.nextCard!];
                if (answerRes!.prefetchCard && answerRes!.prefetchCard.id !== answerRes!.nextCard!.id) {
                  nextSlice.push(answerRes!.prefetchCard);
                }
                return {
                  reviewQueue: [...trimmed, ...nextSlice],
                  isSessionComplete: false,
                  isCardFlipped: false,
                  cardShownAtMs: Date.now(),
                  ...(typeof answerRes!.nativeRemainingCount === 'number'
                    ? { sessionNativeRemainingCount: answerRes!.nativeRemainingCount }
                    : {}),
                };
              });
              autoPlayCardSide(answerRes.nextCard, 'front');
            } else {
              setAppState({
                isSessionComplete: true,
                isCardFlipped: false,
                ...(typeof answerRes.nativeRemainingCount === 'number'
                  ? { sessionNativeRemainingCount: answerRes.nativeRemainingCount }
                  : {}),
              });
            }
            return;
          }
          if (answerRes.stale) {
            const recovered = await appActions.continueReviewSession();
            if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) {
              return;
            }
            if (recovered && recovered.length > 0) {
              setAppState({
                reviewQueue: recovered,
                currentCardIndex: 0,
                isSessionComplete: false,
                isCardFlipped: false,
                cardShownAtMs: Date.now(),
              });
              autoPlayCardSide(recovered[0], 'front');
            } else {
              setAppState({
                isSessionComplete: true,
                isCardFlipped: false,
              });
            }
          }
          return;
        }
        if (answerRes && (answerRes.answered === false || answerRes.rated === false)) {
          showToast(answerRes.error || tState('operationFailedToast'));
          return;
        }
      } catch (err: any) {
        if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration) {
          return;
        }
        showToast(err?.message || tState('operationFailedToast'));
        return;
      }
    }

    if (!isPreview) {
      trackCardReviewOncePerDay();
    }

    const isCorrect = ease > 1;
    const isNewCard = currentCard.cardType === 'new';

    // 清理当前卡可能残留的暂缓记录，并将已满 30 分钟的暂缓卡片精准插到下一顺位。
    const nowMs = Date.now();
    const cleanedSnoozed = removeCardsFromSnoozed(
      state.snoozedCards,
      (_entry, cid) => cid === currentCard.id
    );

    let nextQueue: ReviewCardItem[];
    let nextSnoozed: Record<string, SnoozedCardEntry>;
    let isLastCard: boolean;
    let nextNativeRemaining: number | null = state.sessionNativeRemainingCount;

    if (isNativeDriven && answerRes?.nativeNextResolved) {
      // 原生 v3 调度器直驱：不再在前端强行把 ease === 1 的卡插队到主队列前面，
      // 直接采纳后端 get_queued_cards 返回的下一顺位卡片，与同版本原生 Anki 保持一致。
      resetReviewQueueHydration();
      const nativeSlice: ReviewCardItem[] = [];
      const sliceIds = new Set<string>();
      const { dueCards: dueSnoozedCards, nextSnoozed: resolvedSnoozed } =
        extractDueSnoozedForSession(
          { ...state, snoozedCards: cleanedSnoozed },
          nowMs,
          sliceIds
        );
      nextSnoozed = resolvedSnoozed;
      for (const sc of dueSnoozedCards) {
        if (!sliceIds.has(sc.id)) {
          sliceIds.add(sc.id);
          nativeSlice.push(sc);
        }
      }
      if (answerRes.nextCard && !sliceIds.has(answerRes.nextCard.id)) {
        sliceIds.add(answerRes.nextCard.id);
        nativeSlice.push(answerRes.nextCard);
      }
      if (answerRes.prefetchCard && !sliceIds.has(answerRes.prefetchCard.id)) {
        sliceIds.add(answerRes.prefetchCard.id);
        nativeSlice.push(answerRes.prefetchCard);
      }
      nextQueue = [
        ...state.reviewQueue.slice(0, state.currentCardIndex + 1),
        ...nativeSlice,
      ];
      isLastCard = nativeSlice.length === 0;
      if (typeof answerRes.nativeRemainingCount === 'number') {
        nextNativeRemaining = answerRes.nativeRemainingCount;
      }
    } else {
      nextQueue = [...state.reviewQueue];
      // 仅在非原生离线模拟模式下保留轻量本地回流；原生定向特训由 continueReviewSession 续取学习步。
      if (!isNative && ease === 1 && !isPreview) {
        nextQueue.push({
          ...currentCard,
          cardType: 'learning',
          reps: currentCard.reps + 1,
          lapses: currentCard.lapses + 1,
          ...(answerRes?.predictions ? { predictions: answerRes.predictions } : {}),
        });
      }
      const upcomingIdsAfterCurrent = new Set(
        nextQueue.slice(state.currentCardIndex + 1).map((c) => c.id)
      );
      const { dueCards: dueSnoozedCards, nextSnoozed: resolvedSnoozed } =
        extractDueSnoozedForSession(
          { ...state, snoozedCards: cleanedSnoozed },
          nowMs,
          upcomingIdsAfterCurrent
        );
      nextSnoozed = resolvedSnoozed;
      if (dueSnoozedCards.length > 0) {
        nextQueue.splice(state.currentCardIndex + 1, 0, ...dueSnoozedCards);
      }

      isLastCard = state.currentCardIndex + 1 >= nextQueue.length;
      if (isLastCard && isNative) {
        const curSessionSeq = reviewSessionSeq;
        await waitForQueueHydrationIfNeeded(curSessionSeq, reqGen);
        if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) {
          return;
        }
        const existingIds = new Set(nextQueue.map((c) => c.id));
        const hydratedTail = state.reviewQueue.filter(
          (c) => !existingIds.has(c.id) && !isCardActivelySnoozed(c.id, nextSnoozed, nowMs)
        );
        if (hydratedTail.length > 0) {
          nextQueue.push(...hydratedTail);
          isLastCard = state.currentCardIndex + 1 >= nextQueue.length;
        }
      }
    }

    const hasPendingDayRollover = Boolean(
      !isPreview &&
        (state.pendingDayRollover ||
          (state.dayBoundary?.available &&
            state.reviewSessionDayKey !== null &&
            state.dayBoundary.schedToday !== state.reviewSessionDayKey))
    );

    // 若已跨越新一天：等当前评分落库后，自动从调度器拉取今日全新队列；
    // 否则在同日最后一张时通过 learn-ahead 续取剩余学习步卡片。
    let continuation: ReviewCardItem[] | null = null;
    let rolloverMergedCards: ReviewCardItem[] | null = null;
    if (hasPendingDayRollover && isNative) {
      rolloverMergedCards = (await appActions.continueReviewSession({ forDayRollover: true })) ?? [];
      if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) {
        return;
      }
    } else if (isLastCard && !isPreview && !(isNativeDriven && answerRes?.nativeNextResolved)) {
      continuation = await appActions.continueReviewSession();
      if (epoch !== reviewTransitionEpoch || reqGen !== state.profileGeneration || !state.inReviewMode) {
        return;
      }
    }
    if (
      !reviewSessionAnalyticsReported &&
      (rolloverMergedCards !== null
        ? rolloverMergedCards.length === 0
        : isLastCard && !isPreview && !continuation)
    ) {
      reviewSessionAnalyticsReported = true;
      trackAnalytics('review_session', { cards: state.sessionStudiedCount + 1 });
    }

    const shouldDecrementDue = !isPreview && ease > 1;
    const nextDueNew = shouldDecrementDue && isNewCard
      ? Math.max(0, state.dashboard.todayStats.dueNew - 1)
      : state.dashboard.todayStats.dueNew;
    const nextDueReview = shouldDecrementDue && !isNewCard
      ? Math.max(0, state.dashboard.todayStats.dueReview - 1)
      : state.dashboard.todayStats.dueReview;
    const nextCompleted = isPreview
      ? state.dashboard.todayStats.completed
      : state.dashboard.todayStats.completed + 1;
    const nextTotalPending = nextDueNew + nextDueReview;
    const nextTotalWorkload = nextCompleted + nextTotalPending;

    const updatedDecks = state.decks.map((d) => {
      if (!shouldDecrementDue) return d;
      const matchesDeck =
        d.id === currentCard.deckId ||
        currentCard.fullDeckName === d.fullName ||
        currentCard.fullDeckName.startsWith(`${d.fullName}::`);
      if (!matchesDeck) return d;
      return {
        ...d,
        dueNew: isNewCard ? Math.max(0, d.dueNew - 1) : d.dueNew,
        dueReview: !isNewCard ? Math.max(0, d.dueReview - 1) : d.dueReview,
      };
    });

    if (rolloverMergedCards !== null || continuation !== null) {
      resetReviewQueueHydration();
    }

    setAppState((prev) => {
      const nextStreak =
        !isPreview && prev.dashboard.todayStats.completed === 0
          ? (() => {
              const nextCurrent = prev.dashboard.streak.current + 1;
              return {
                ...prev.dashboard.streak,
                current: nextCurrent,
                longest: Math.max(prev.dashboard.streak.longest, nextCurrent),
              };
            })()
          : prev.dashboard.streak;

      return {
        undoStack: [...prev.undoStack, snapshot],
        reviewQueue: rolloverMergedCards ?? continuation ?? nextQueue,
        snoozedCards: rolloverMergedCards !== null ? {} : nextSnoozed,
        scopedSessionCardIds: rolloverMergedCards !== null ? null : prev.scopedSessionCardIds,
        decks: updatedDecks,
        currentCardIndex:
          rolloverMergedCards !== null || continuation
            ? 0
            : isLastCard
            ? prev.currentCardIndex
            : prev.currentCardIndex + 1,
        deckCardIndex: rolloverMergedCards !== null ? 0 : prev.deckCardIndex + 1,
        isSessionComplete:
          rolloverMergedCards !== null
            ? rolloverMergedCards.length === 0
            : continuation
            ? false
            : isLastCard,
        pendingDayRollover: rolloverMergedCards !== null ? null : prev.pendingDayRollover,
        reviewSessionDayKey:
          rolloverMergedCards !== null && prev.dayBoundary?.available
            ? prev.dayBoundary.schedToday
            : prev.reviewSessionDayKey,
        isCardFlipped: false,
        cardShownAtMs: Date.now(),
        revealedHintsCount: 2,
        sessionStudiedCount: prev.sessionStudiedCount + 1,
        sessionUniqueCardIds: prev.sessionUniqueCardIds.includes(currentCard.id)
          ? prev.sessionUniqueCardIds
          : [...prev.sessionUniqueCardIds, currentCard.id],
        sessionNativeRemainingCount:
          rolloverMergedCards !== null ? rolloverMergedCards.length : nextNativeRemaining,
        sessionCorrectCount: prev.sessionCorrectCount + (isCorrect ? 1 : 0),
        sessionTotalTimeMs: prev.sessionTotalTimeMs + realElapsedMs,
        dashboard: {
          ...prev.dashboard,
          decks: updatedDecks,
          streak: nextStreak,
          todayStats: {
            ...prev.dashboard.todayStats,
            completed: nextCompleted,
            totalTodayWorkload: nextTotalWorkload,
            dailyGoal: nextTotalWorkload,
            remainingForGoal: nextTotalPending,
            dueNew: nextDueNew,
            dueReview: nextDueReview,
            totalPending: nextTotalPending,
          },
        },
      };
    });

    scheduleNextSnoozeWakeTimer();

    // 开启学习提示音时：普通卡评分播放答对/答错提示音，完成当前牌组时播放通关庆祝音；
    // 内置选择题卡已在提交时播放答对/答错音，仅在最后一张完成牌组时播放庆祝音；禅模式始终静音。
    if (state.reviewFeedbackSound && !state.zenMode) {
      if (state.isSessionComplete) {
        playReviewCompleteFanfare();
      } else if (!currentCard.mcq && !options?.skipFeedbackSound) {
        if (isCorrect) {
          playMcqCorrectChime();
        } else {
          playMcqWrongTone();
        }
      }
    }

    if (!isPreview && state.sessionStudiedCount === 1) {
      trackSupportWorkspaceActivity({ actionDelta: 1, markTaskCompleted: false });
    }

    if (rolloverMergedCards !== null) {
      if (rolloverMergedCards.length > 0 && epoch === reviewTransitionEpoch && state.inReviewMode) {
        autoPlayCardSide(rolloverMergedCards[0], 'front');
      }
      if (!state.zenMode) {
        showToast(tState('dayRolloverQueueSyncedToast', { n: rolloverMergedCards.length }));
      }
      appActions.initFromAnki(true, { skipReviewQueueRefresh: true });
      return;
    }

    if (continuation) {
      if (epoch === reviewTransitionEpoch && state.inReviewMode && !state.isSessionComplete) {
        autoPlayCardSide(state.reviewQueue[state.currentCardIndex], 'front');
      }
      // 一批学完了但调度器还有卡：明确告诉用户是「本批完成、继续下一批」，
      // 而不是让他误以为今日已学完（也不能显示今日完成）。禅模式下静默继续不报张数。
      if (!state.zenMode) {
        showToast(tState('batchContinueToast', { n: nextQueue.length }));
      }
      return;
    }

    if (epoch === reviewTransitionEpoch && state.inReviewMode && !state.isSessionComplete) {
      autoPlayCardSide(state.reviewQueue[state.currentCardIndex], 'front');
    }

    // 禅模式下评分保持完全静谧：不弹黑色 Toast，也不暴露 FSRS 预计间隔时间；
    // 仅在圆满收官时响起双音颂钵，普通切卡在无语音冲突时配极微纸木落声。
    if (state.zenMode) {
      if (state.isSessionComplete) {
        playZenCompleteBell(state.zenSoundEnabled);
      } else if (!options?.skipZenTouchSound) {
        const nextCard = state.reviewQueue[state.currentCardIndex];
        const nextWillAutoPlay =
          resolveAutoPlayAudioFiles(nextCard, 'front', {
            autoPlayFrontAudio: state.autoPlayFrontAudio,
            autoPlayBackAudio: state.autoPlayBackAudio,
          }).length > 0;
        if (!nextWillAutoPlay) {
          playZenPaperTouch(state.zenSoundEnabled, 'settle');
        }
      }
      return;
    }

    if (state.showReviewRatingToast) {
      const dynamicIvl =
        ease === 1
          ? currentCard.predictions.again
          : ease === 2
          ? currentCard.predictions.hard
          : ease === 3
          ? currentCard.predictions.good
          : currentCard.predictions.easy;

      const ratingName = {
        1: tState('rateAgain'),
        2: tState('rateHard'),
        3: tState('rateGood'),
        4: tState('rateEasy'),
      }[ease];

      showToast(`${ratingName} · ${dynamicIvl}`);
    }
    } finally {
      if (answerInFlightCardKey === flightKey) {
        answerInFlightCardKey = null;
      }
    }
  },

  async undoLastReview() {
    appActions.stopAudio();
    reviewTransitionEpoch += 1;
    if (state.undoStack.length === 0) {
      if (state.zenMode) {
        return;
      }
      if (isAnkiNativeEnv()) {
        try {
          const res = await callAnki<{ undone: boolean; label: string }>('undo');
          showToast(res?.label || tState('undoBtnShort'));
          await appActions.initFromAnki(false);
          return;
        } catch {}
      }
      showToast(tState('undoBtnShort'));
      return;
    }

    const last = state.undoStack[state.undoStack.length - 1];
    const crossedDay = Boolean(
      last.dayKey != null &&
        state.dayBoundary?.available &&
        last.dayKey !== state.dayBoundary.schedToday
    );
    const shouldCallNativeUndo =
      isAnkiNativeEnv() &&
      last.nativeUndoable !== false &&
      (!state.isPreviewSession || last.nativeUndoable === true);
    if (shouldCallNativeUndo) {
      if (crossedDay) {
        try {
          await callAnki('undo');
        } catch {}
      } else {
        callAnki('undo').catch(() => {});
      }
    }
    trackAnalytics('feature_use', { feature: 'undo_review' });

    setAppState((prev) => ({
      undoStack: prev.undoStack.slice(0, -1),
      reviewQueue: last.previousQueue,
      decks: crossedDay ? prev.decks : last.previousDecks,
      currentCardIndex: last.cardIndex,
      deckCardIndex:
        last.deckCardIndex !== undefined
          ? last.deckCardIndex
          : Math.max(0, prev.deckCardIndex - 1),
      isSessionComplete: false,
      isCardFlipped: last.wasFlipped ?? true,
      cardShownAtMs: Date.now(),
      sessionStudiedCount: last.sessionStudied,
      sessionUniqueCardIds: last.sessionUniqueCardIds ?? prev.sessionUniqueCardIds,
      sessionNativeRemainingCount:
        last.sessionNativeRemainingCount !== undefined
          ? last.sessionNativeRemainingCount
          : prev.sessionNativeRemainingCount,
      sessionCorrectCount: last.sessionCorrect,
      sessionTotalTimeMs: last.sessionTotalTimeMs,
      ...(last.previousSnoozedCards !== undefined
        ? { snoozedCards: last.previousSnoozedCards }
        : {}),
      ...(last.previousLibraryCards !== undefined
        ? {
            libraryCards: last.previousLibraryCards,
            libraryTotalCount: last.previousLibraryTotalCount ?? prev.libraryTotalCount,
            libraryFilteredCount: last.previousLibraryFilteredCount ?? prev.libraryFilteredCount,
          }
        : {}),
      dashboard: crossedDay
        ? prev.dashboard
        : {
            ...prev.dashboard,
            decks: last.previousDecks,
            todayStats: last.previousTodayStats,
            streak: last.previousStreak ?? prev.dashboard.streak,
          },
    }));
    scheduleNextSnoozeWakeTimer();
    if (crossedDay && isAnkiNativeEnv()) {
      appActions.initFromAnki(true, { skipReviewQueueRefresh: true });
    }
    if (state.zenMode) {
      playZenPaperTouch(state.zenSoundEnabled, 'flip');
    } else {
      showToast(`${tState('undoBtnShort')}: ${last.card.front}`);
    }
  },

  async deleteCurrentReviewCard() {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    if (!currentCard) return;

    const snapshot = buildReviewUndoSnapshot(state, currentCard, {
      wasFlipped: state.isCardFlipped,
      nativeUndoable: true,
      includeLibrarySnapshot: true,
      includeSnoozedSnapshot: true,
    });

    appActions.stopAudio();
    const epoch = ++reviewTransitionEpoch;
    const reqGen = state.profileGeneration;
    if (isAnkiNativeEnv()) {
      try {
        const res = await callAnki<{ deleted?: boolean; error?: string }>('delete_cards', {
          cardId: currentCard.id,
          noteId: currentCard.noteId,
        });
        if (reqGen !== state.profileGeneration) return;
        if (res && res.deleted === false) {
          showToast(res.error || tState('operationFailedToast'));
          return;
        }
        trackAnalytics('feature_use', { feature: 'card_delete' });
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
        return;
      }
    }

    const nextQueue = state.reviewQueue.filter(
      (c) => c.id !== currentCard.id && c.noteId !== currentCard.noteId
    );
    const nextLib = state.libraryCards.filter(
      (c) => c.id !== currentCard.id && c.noteId !== currentCard.noteId
    );
    const nextIdx = Math.min(state.currentCardIndex, Math.max(0, nextQueue.length - 1));

    setAppState((prev) => ({
      undoStack: [...prev.undoStack, snapshot],
      reviewQueue: nextQueue,
      snoozedCards: removeCardsFromSnoozed(
        prev.snoozedCards,
        (entry, cid) => cid === currentCard.id || entry.card.noteId === currentCard.noteId
      ),
      libraryCards: nextLib,
      libraryTotalCount: Math.max(0, prev.libraryTotalCount - 1),
      libraryFilteredCount: Math.max(0, prev.libraryFilteredCount - 1),
      currentCardIndex: nextIdx,
      deckCardIndex: prev.deckCardIndex + 1,
      isSessionComplete: nextQueue.length === 0,
      isCardFlipped: false,
      inlineEditing: false,
      inspectorOpen: false,
      cardShownAtMs: Date.now(),
    }));
    scheduleNextSnoozeWakeTimer();

    if (epoch === reviewTransitionEpoch && state.inReviewMode && !state.isSessionComplete) {
      autoPlayCardSide(state.reviewQueue[state.currentCardIndex], 'front');
    }
    showToast(`${tState('deleteCardBtn')}: ${currentCard.front}`);
  },

  async toggleSuspendCurrentReviewCard(scope: 'card' | 'note' = 'card') {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    if (!currentCard) return;

    const nextSuspended = scope === 'note' ? true : !currentCard.suspended;
    const snapshot = nextSuspended
      ? buildReviewUndoSnapshot(state, currentCard, {
          wasFlipped: state.isCardFlipped,
          nativeUndoable: true,
          includeLibrarySnapshot: true,
          includeSnoozedSnapshot: true,
        })
      : null;
    if (nextSuspended) {
      appActions.stopAudio();
    }
    const epoch = ++reviewTransitionEpoch;
    const reqGen = state.profileGeneration;
    let affectedIds = new Set<string>(
      scope === 'note' && currentCard.noteId
        ? state.reviewQueue
            .filter((c) => c.noteId && c.noteId === currentCard.noteId)
            .map((c) => c.id)
        : [currentCard.id]
    );
    affectedIds.add(currentCard.id);
    if (isAnkiNativeEnv()) {
      try {
        const res = await callAnki<{ cardIds?: string[] }>('toggle_suspend', {
          cardId: currentCard.id,
          suspend: nextSuspended,
          scope,
        });
        if (reqGen !== state.profileGeneration) return;
        if (res && Array.isArray(res.cardIds) && res.cardIds.length > 0) {
          affectedIds = new Set(res.cardIds.map((id) => String(id)));
          affectedIds.add(currentCard.id);
        }
        trackAnalytics('feature_use', { feature: 'card_suspend' });
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
        return;
      }
    }

    const nextLib = state.libraryCards.map((c) =>
      affectedIds.has(c.id)
        ? {
            ...c,
            suspended: nextSuspended,
            status: (nextSuspended ? 'suspended' : 'due') as LibraryCardItem['status'],
            dueText: nextSuspended ? tState('statusSuspended') : c.dueText,
          }
        : c
    );

    if (nextSuspended) {
      const nextQueue = state.reviewQueue.filter((c) => !affectedIds.has(c.id));
      const nextIdx = Math.min(state.currentCardIndex, Math.max(0, nextQueue.length - 1));
      setAppState((prev) => ({
        undoStack: snapshot ? [...prev.undoStack, snapshot] : prev.undoStack,
        reviewQueue: nextQueue,
        snoozedCards: removeCardsFromSnoozed(
          prev.snoozedCards,
          (_entry, cid) => affectedIds.has(cid)
        ),
        libraryCards: nextLib,
        currentCardIndex: nextIdx,
        deckCardIndex: prev.deckCardIndex + 1,
        isSessionComplete: nextQueue.length === 0,
        isCardFlipped: false,
        cardShownAtMs: Date.now(),
      }));
      scheduleNextSnoozeWakeTimer();
      if (epoch === reviewTransitionEpoch && state.inReviewMode && !state.isSessionComplete) {
        autoPlayCardSide(state.reviewQueue[state.currentCardIndex], 'front');
      }
      showToast(
        `${tState(scope === 'note' ? 'suspendNoteBtn' : 'suspendCardBtn')}: ${currentCard.front}`
      );
    } else {
      await appActions.saveInlineCardUpdate({ suspended: false });
      showToast(tState('unsuspendCardBtn'));
    }
  },

  buryCurrentReviewCard: async (scope: 'card' | 'note' = 'card') => {
    const state = getAppState();
    const currentCard = state.reviewQueue[state.currentCardIndex];
    if (!currentCard) return;

    const snapshot = buildReviewUndoSnapshot(state, currentCard, {
      wasFlipped: state.isCardFlipped,
      nativeUndoable: true,
      includeLibrarySnapshot: true,
      includeSnoozedSnapshot: true,
    });

    appActions.stopAudio();
    const epoch = ++reviewTransitionEpoch;
    const reqGen = state.profileGeneration;
    let affectedIds = new Set<string>(
      scope === 'note' && currentCard.noteId
        ? state.reviewQueue
            .filter((c) => c.noteId && c.noteId === currentCard.noteId)
            .map((c) => c.id)
        : [currentCard.id]
    );
    affectedIds.add(currentCard.id);
    if (isAnkiNativeEnv()) {
      try {
        const res = await callAnki<{ cardIds?: string[] }>('toggle_bury', {
          cardId: currentCard.id,
          bury: true,
          scope,
        });
        if (reqGen !== getAppState().profileGeneration) return;
        if (res && Array.isArray(res.cardIds) && res.cardIds.length > 0) {
          affectedIds = new Set(res.cardIds.map((id) => String(id)));
          affectedIds.add(currentCard.id);
        }
        trackAnalytics('feature_use', { feature: 'card_bury' });
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
        return;
      }
    }

    const nextLib = state.libraryCards.map((c) =>
      affectedIds.has(c.id)
        ? {
            ...c,
            buried: true,
            status: 'buried' as LibraryCardItem['status'],
            dueText: tState('statusBuried'),
          }
        : c
    );

    const nextQueue = state.reviewQueue.filter((c) => !affectedIds.has(c.id));
    const nextIdx = Math.min(state.currentCardIndex, Math.max(0, nextQueue.length - 1));
    setAppState((prev) => ({
      undoStack: [...prev.undoStack, snapshot],
      reviewQueue: nextQueue,
      snoozedCards: removeCardsFromSnoozed(
        prev.snoozedCards,
        (_entry, cid) => affectedIds.has(cid)
      ),
      libraryCards: nextLib,
      currentCardIndex: nextIdx,
      deckCardIndex: prev.deckCardIndex + 1,
      isSessionComplete: nextQueue.length === 0,
      isCardFlipped: false,
      cardShownAtMs: Date.now(),
    }));
    scheduleNextSnoozeWakeTimer();
    if (epoch === reviewTransitionEpoch && state.inReviewMode && !state.isSessionComplete) {
      autoPlayCardSide(state.reviewQueue[state.currentCardIndex], 'front');
    }
    showToast(
      `${tState(scope === 'note' ? 'buryNoteBtn' : 'buryCardBtn')}: ${currentCard.front}`
    );
  },

  async forgetCurrentReviewCard() {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    if (!currentCard) return;

    const snapshot = buildReviewUndoSnapshot(state, currentCard, {
      wasFlipped: state.isCardFlipped,
      nativeUndoable: true,
      includeLibrarySnapshot: true,
    });

    appActions.stopAudio();
    const epoch = ++reviewTransitionEpoch;
    if (isAnkiNativeEnv()) {
      try {
        const res = await callAnki<{ changed?: boolean; error?: string }>('forget_cards', {
          cardId: currentCard.id,
          restorePosition: true,
          resetCounts: false,
        });
        if (res && res.changed === false) {
          showToast(res.error || tState('forgetCardFailedToast'));
          return;
        }
        trackAnalytics('feature_use', { feature: 'card_forget' });
      } catch (err) {
        showToast(err instanceof Error ? err.message : tState('forgetCardFailedToast'));
        return;
      }
    }

    const nextLib = state.libraryCards.map((c) =>
      c.id === currentCard.id
        ? {
            ...c,
            status: 'new' as LibraryCardItem['status'],
            dueText: tState('statusNew'),
            intervalDays: 0,
            suspended: false,
            buried: false,
          }
        : c
    );

    const nextQueue = state.reviewQueue.filter((c) => c.id !== currentCard.id);
    const nextIdx = Math.min(state.currentCardIndex, Math.max(0, nextQueue.length - 1));
    setAppState((prev) => ({
      undoStack: [...prev.undoStack, snapshot],
      reviewQueue: nextQueue,
      libraryCards: nextLib,
      currentCardIndex: nextIdx,
      deckCardIndex: prev.deckCardIndex + 1,
      isSessionComplete: nextQueue.length === 0,
      isCardFlipped: false,
      inlineEditing: false,
      cardShownAtMs: Date.now(),
    }));
    if (epoch === reviewTransitionEpoch && state.inReviewMode && !state.isSessionComplete) {
      autoPlayCardSide(state.reviewQueue[state.currentCardIndex], 'front');
    }
    showToast(`${tState('forgetCardToast')}: ${currentCard.front}`);
  },

  async setCurrentReviewCardFlag(flag: CardFlagColor, toggleIfSame = true) {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    if (!currentCard) return;

    const currentFlag = (currentCard.flags || 0) as CardFlagColor;
    const nextFlag: CardFlagColor =
      toggleIfSame && flag > 0 && currentFlag === flag ? 0 : flag;

    const prevQueue = state.reviewQueue;
    const prevLib = state.libraryCards;
    const nextQueue = [...state.reviewQueue];
    nextQueue[state.currentCardIndex] = {
      ...currentCard,
      flags: nextFlag,
    };

    const nextLib = state.libraryCards.map((c) =>
      c.id === currentCard.id ? { ...c, flags: nextFlag } : c
    );

    setAppState({
      reviewQueue: nextQueue,
      libraryCards: nextLib,
    });

    if (isAnkiNativeEnv() && /^\d+$/.test(currentCard.id)) {
      const reqGen = state.profileGeneration;
      try {
        const res = await callAnki<{ changed?: boolean; error?: string }>('set_card_flag', {
          cardId: currentCard.id,
          flag: nextFlag,
        });
        if (reqGen !== state.profileGeneration) return;
        if (res && res.changed === false) {
          setAppState({ reviewQueue: prevQueue, libraryCards: prevLib });
          showToast(res.error || tState('operationFailedToast'));
          return;
        }
        // `set_user_flag_for_cards` pushes onto Anki's native undo stack; clear the
        // frontend review snapshot stack so pressing Z never reverts the wrong op.
        if (state.inReviewMode && state.undoStack.length > 0) {
          setAppState({ undoStack: [] });
        }
        trackAnalytics('feature_use', { feature: 'card_flag' });
      } catch (err: any) {
        if (reqGen === state.profileGeneration) {
          setAppState({ reviewQueue: prevQueue, libraryCards: prevLib });
        }
        showToast(err?.message || tState('operationFailedToast'));
        return;
      }
    }

    if (nextFlag === 0) {
      showToast(tState('flagNone'));
    } else {
      showToast(tState(`flagLabel_${nextFlag}` as any));
    }
  },

  enterInlineEdit(field?: string, openInspector = true) {
    setAppState({
      inlineEditing: true,
      editingField: field ?? tState('cardBackLabel'),
      inspectorOpen: openInspector,
      isCardFlipped: true,
    });
  },

  exitInlineEdit() {
    setAppState({
      inlineEditing: false,
      editingField: null,
      slashMenuOpen: false,
    });
  },

  async saveInlineCardUpdate(updates: Partial<ReviewCardItem>) {
    const currentCard = state.reviewQueue[state.currentCardIndex];
    if (!currentCard) return;

    const mergedFields: Record<string, string> = updates.fields
      ? { ...currentCard.fields, ...updates.fields }
      : {
          ...currentCard.fields,
          ...(updates.front !== undefined ? { [tState('cardFrontLabel')]: updates.front } : {}),
          ...(updates.meaning !== undefined ? { [tState('cardBackLabel')]: updates.meaning } : {}),
          ...(updates.example !== undefined ? { [tState('exampleLabel')]: updates.example } : {}),
        };

    const fieldKeys = currentCard.fieldOrder || Object.keys(mergedFields);
    const firstFieldVal =
      fieldKeys.length > 0 ? mergedFields[fieldKeys[0]] : updates.front || currentCard.front;
    const secondFieldVal =
      fieldKeys.length > 1
        ? mergedFields[fieldKeys[1]]
        : updates.meaning || currentCard.meaning;

    const updatedCard: ReviewCardItem = {
      ...currentCard,
      ...updates,
      front: updates.front ?? firstFieldVal ?? currentCard.front,
      meaning: updates.meaning ?? secondFieldVal ?? currentCard.meaning,
      frontHtml: updates.frontHtml ?? updates.front ?? firstFieldVal ?? currentCard.frontHtml,
      frontAnswerHtml:
        updates.frontAnswerHtml ?? updates.front ?? firstFieldVal ?? currentCard.frontAnswerHtml,
      backHtml: updates.backHtml ?? updates.meaning ?? secondFieldVal ?? currentCard.backHtml,
      fields: mergedFields,
    };

    const hasInlineCloze =
      /\{\{c\d+::/i.test(updatedCard.front || '') ||
      /\{\{c\d+::/i.test(updatedCard.meaning || '') ||
      Object.values(updatedCard.fields || {}).some((v) => /\{\{c\d+::/i.test(String(v || '')));
    const nextUpdatedCard: ReviewCardItem = hasInlineCloze
      ? {
          ...updatedCard,
          isCloze: true,
          frontHtml: /\{\{c\d+::/i.test(updatedCard.frontHtml || '')
            ? renderMathAndRichHtml(updatedCard.frontHtml, true)
            : updatedCard.frontHtml?.includes('anki-native-card')
              ? updatedCard.frontHtml
              : renderMathAndRichHtml(updatedCard.front, true),
          frontAnswerHtml: /\{\{c\d+::/i.test(
            updatedCard.frontAnswerHtml || updatedCard.frontHtml || ''
          )
            ? renderMathAndRichHtml(
                updatedCard.frontAnswerHtml || updatedCard.frontHtml,
                false
              )
            : updatedCard.frontAnswerHtml?.includes('anki-native-card')
              ? updatedCard.frontAnswerHtml
              : renderMathAndRichHtml(updatedCard.front, false),
        }
      : updatedCard;

    const prevQueue = state.reviewQueue;
    const prevLib = state.libraryCards;
    const nextQueue = [...state.reviewQueue];
    nextQueue[state.currentCardIndex] = nextUpdatedCard;

    const nextLib = state.libraryCards.map((c) =>
      c.id === currentCard.id
        ? {
            ...c,
            front: nextUpdatedCard.front,
            back: nextUpdatedCard.meaning,
            frontHtml: nextUpdatedCard.frontHtml,
            backHtml: nextUpdatedCard.backHtml,
            fields: nextUpdatedCard.fields,
            tags: nextUpdatedCard.tags,
            suspended: nextUpdatedCard.suspended,
            deckId: nextUpdatedCard.deckId,
            deckName: nextUpdatedCard.deckName,
          }
        : c
    );

    setAppState({
      reviewQueue: nextQueue,
      libraryCards: nextLib,
      lastSavedTimestamp: tState('autoSaved'),
    });

    if (isAnkiNativeEnv()) {
      const reqGen = state.profileGeneration;
      try {
        const res = await callAnki<any>('update_card_inline', {
          cardId: nextUpdatedCard.id,
          noteId: nextUpdatedCard.noteId,
          fields: nextUpdatedCard.fields,
          front: nextUpdatedCard.front,
          meaning: nextUpdatedCard.meaning,
          example: nextUpdatedCard.example,
          tags: nextUpdatedCard.tags,
          suspended: nextUpdatedCard.suspended,
          deckId: nextUpdatedCard.deckId,
          deckName: nextUpdatedCard.deckName,
          queuedSiblingCardIds: collectQueuedSiblingCardIds(
            nextUpdatedCard.id,
            nextUpdatedCard.noteId
          ),
        });
        if (reqGen !== state.profileGeneration) return;
        if (res && res.saved === false) {
          setAppState({ reviewQueue: prevQueue, libraryCards: prevLib });
          showToast(res.error || tState('operationFailedToast'));
          return;
        }
        applyInlineUpdateResponse(nextUpdatedCard.id, res);
        // `update_note` creates a new top native Undo entry; clear stale review undo snapshots.
        if (state.inReviewMode && state.undoStack.length > 0) {
          setAppState({ undoStack: [] });
        }
        trackAnalytics('feature_use', { feature: 'card_edit' });
      } catch (err: any) {
        if (reqGen === state.profileGeneration) {
          setAppState({ reviewQueue: prevQueue, libraryCards: prevLib });
        }
        showToast(err?.message || tState('operationFailedToast'));
        return;
      }
    }
    showToast(tState('autoSaved'));
  },

  async pasteImageFromClipboard(file: File): Promise<string | null> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = async () => {
        const base64Data = String(reader.result || '');
        const ext = file.name?.split('.').pop() || 'png';
        if (isAnkiNativeEnv()) {
          try {
            const res = await callAnki<{
              saved: boolean;
              filename: string;
              fileUrl: string;
              htmlTag: string;
              error?: string;
            }>('save_pasted_image', {
              base64Data,
              ext,
              filename: `paste_${Date.now()}.${ext}`,
            });
            if (res?.saved && res?.fileUrl) {
              trackAnalytics('feature_use', { feature: 'paste_image' });
              showToast(`${tState('autoSaved')}: ${res.filename}`);
              resolve(`<img src="${res.fileUrl}" data-anki-media="${res.filename}" />`);
              return;
            }
            showToast(res?.error || tState('operationFailedToast'));
            resolve(null);
            return;
          } catch (err: any) {
            showToast(err?.message || tState('operationFailedToast'));
            resolve(null);
            return;
          }
        }
        resolve(`<img src="${base64Data}" />`);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  },

  openQuickAdd(defaultDeckId?: string) {
    // 'all' 是复习会话的全局作用域，不是真实牌组 id，不能塞给制卡器默认牌组
    const fallbackDeckId =
      state.activeDeckId && state.activeDeckId !== 'all' ? state.activeDeckId : null;
    setAppState({
      quickAddOpen: true,
      editingCardData: null,
      activeDeckId: defaultDeckId || fallbackDeckId,
    });
  },

  openCardEditor(card: ReviewCardItem | LibraryCardItem) {
    setAppState({
      quickAddOpen: true,
      editingCardData: card,
    });
  },

  closeCardEditor() {
    setAppState({
      quickAddOpen: false,
      editingCardData: null,
    });
  },

  async openNativeCardEditor(card: { id: string; noteId?: string }): Promise<boolean> {
    if (!card?.id && !card?.noteId) return false;
    if (!isAnkiNativeEnv()) {
      showToast(tState('openInNativeEditorBtn'));
      return false;
    }
    try {
      const res = await callAnki<{ opened?: boolean; error?: string }>(
        'open_native_editor',
        {
          cardId: card.id,
          noteId: card.noteId,
          queuedSiblingCardIds: collectQueuedSiblingCardIds(card.id, card.noteId),
        },
        { timeoutMs: 15000 }
      );
      if (res?.opened) {
        setAppState({
          quickAddOpen: false,
          editingCardData: null,
        });
        trackAnalytics('feature_use', { feature: 'native_editor_open' });
        return true;
      }
      showToast(res?.error || tState('nativeEditorOpenFailedToast'));
      return false;
    } catch (err: any) {
      showToast(err?.message || tState('nativeEditorOpenFailedToast'));
      return false;
    }
  },

  handleNativeEditorClosed(detail?: Record<string, any>) {
    if (!detail || typeof detail !== 'object') return;
    const cardId = String(
      detail.cardId || detail.reviewCard?.id || detail.libraryCard?.id || ''
    ).trim();
    if (cardId) {
      applyInlineUpdateResponse(cardId, detail);
    }
    setAppState((prev) => ({
      libraryStale: true,
      ...(prev.inReviewMode && prev.undoStack.length > 0 ? { undoStack: [] } : {}),
    }));
    if (isAnkiNativeEnv()) {
      const deferredGen = state.profileGeneration;
      const deferTimer = setTimeout(() => {
        if (deferredGen !== state.profileGeneration) return;
        void appActions.initFromAnki(true, {
          skipReviewQueueRefresh: state.inReviewMode,
          skipLibraryRefresh: state.activeTab !== 'library',
        });
      }, 220);
      if (typeof (deferTimer as { unref?: () => void })?.unref === 'function') {
        (deferTimer as { unref?: () => void }).unref!();
      }
    }
  },

  async saveCardEdits(payload: {
    cardId: string;
    noteId: string;
    deckId: string;
    deckName: string;
    front: string;
    back: string;
    tags: string[];
    fields?: Record<string, string>;
  }): Promise<boolean> {
    const isCloze =
      /\{\{c\d+::/i.test(payload.front) ||
      /\{\{c\d+::/i.test(payload.back) ||
      Object.values(payload.fields || {}).some((v) => /\{\{c\d+::/i.test(String(v || '')));
    const optimisticFrontHtml = /\{\{c\d+::/i.test(payload.front)
      ? renderMathAndRichHtml(payload.front, true)
      : payload.front;
    const optimisticFrontAnswerHtml = /\{\{c\d+::/i.test(payload.front)
      ? renderMathAndRichHtml(payload.front, false)
      : payload.front;

    let nativeRes: any = null;
    if (isAnkiNativeEnv()) {
      const reqGen = state.profileGeneration;
      try {
        nativeRes = await callAnki<any>('update_card_inline', {
          cardId: payload.cardId,
          noteId: payload.noteId,
          deckId: payload.deckId,
          deckName: payload.deckName,
          front: payload.front,
          meaning: payload.back,
          tags: payload.tags,
          fields: payload.fields,
          queuedSiblingCardIds: collectQueuedSiblingCardIds(payload.cardId, payload.noteId),
        });
        if (reqGen !== state.profileGeneration) return false;
        if (nativeRes && nativeRes.saved === false) {
          showToast(nativeRes.error || tState('operationFailedToast'));
          return false;
        }
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
        return false;
      }
    }

    const updatedQueue = state.reviewQueue.map((cur) =>
      cur.id === payload.cardId
        ? {
            ...cur,
            deckId: payload.deckId,
            deckName: payload.deckName,
            front: payload.front,
            meaning: payload.back,
            frontHtml: optimisticFrontHtml,
            frontAnswerHtml: optimisticFrontAnswerHtml,
            backHtml: payload.back,
            tags: payload.tags,
            isCloze,
            fields: payload.fields ? { ...cur.fields, ...payload.fields } : cur.fields,
          }
        : cur
    );

    const updatedLib = state.libraryCards.map((c) =>
      c.id === payload.cardId
        ? {
            ...c,
            deckId: payload.deckId,
            deckName: payload.deckName,
            front: payload.front,
            back: payload.back,
            frontHtml: optimisticFrontHtml,
            backHtml: payload.back,
            tags: payload.tags,
            fields: payload.fields ? { ...c.fields, ...payload.fields } : c.fields,
          }
        : c
    );

    const updatedCmdK = state.cmdKResults.map((c) =>
      c.id === payload.cardId
        ? {
            ...c,
            deckId: payload.deckId,
            deckName: payload.deckName,
            front: payload.front,
            back: payload.back,
            tags: payload.tags,
          }
        : c
    );

    setAppState({
      reviewQueue: updatedQueue,
      libraryCards: updatedLib,
      cmdKResults: updatedCmdK,
      quickAddOpen: false,
      editingCardData: null,
      ...(state.inReviewMode ? { undoStack: [] } : {}),
    });

    if (isAnkiNativeEnv()) {
      applyInlineUpdateResponse(payload.cardId, nativeRes);
      trackAnalytics('feature_use', { feature: 'card_edit' });
      // Defer background dashboard sync past the 120ms modal exit transition so synchronous
      // Qt WebEngine pycmd IPC never stalls D3D11 frame presentation mid-close (Windows anti-flicker).
      // `applyInlineUpdateResponse` already merged the authoritative `libraryCard` in place.
      const deferredGen = state.profileGeneration;
      const deferTimer = setTimeout(() => {
        if (deferredGen !== state.profileGeneration) return;
        void appActions.initFromAnki(true, {
          skipReviewQueueRefresh: state.inReviewMode,
          skipLibraryRefresh: true,
        });
      }, 220);
      if (typeof (deferTimer as { unref?: () => void })?.unref === 'function') {
        (deferTimer as { unref?: () => void }).unref!();
      }
    }

    trackSupportWorkspaceActivity({ markTaskCompleted: true });
    showToast(tState('autoSaved'));
    return true;
  },

  async quickAddCard(payload: {
    deckId: string;
    deckName: string;
    front: string;
    back: string;
    tags: string[];
    modelId?: string;
    createReverseCard?: boolean;
    notePreset?: string;
    fields?: Record<string, string>;
    /** 图片遮挡：交给后端写 Anki 原生 Image Occlusion 笔记（1 张笔记 = 1 张卡）。 */
    imageOcclusion?: {
      occlusions: string;
      image: string;
      header: string;
      mode: string;
      previewHtml: string;
      backExtra?: string;
    };
  }): Promise<boolean> {
    let createdCardId = `card-${Date.now()}`;
    let createdNoteId = `note-${Date.now()}`;
    const targetDeckName = payload.deckName || state.decks[0]?.name || 'Default';
    const targetDeckId = payload.deckId || state.decks[0]?.id || '1';

    if (isAnkiNativeEnv()) {
      const reqGen = state.profileGeneration;
      try {
        const res = await callAnki<{
          cardId?: string;
          noteId?: string;
          deckId?: string;
          createdCount?: number;
          saved?: boolean;
          error?: string;
        }>('quick_add', {
          ...payload,
          deckId: targetDeckId,
          deckName: targetDeckName,
        });
        if (reqGen !== state.profileGeneration) return false;
        if (!res || res.saved === false || res.error) {
          showToast(res?.error || tState('operationFailedToast'));
          return false;
        }
        if (res.cardId) createdCardId = res.cardId;
        if (res.noteId) createdNoteId = res.noteId;
        const createdCount =
          typeof res.createdCount === 'number' && res.createdCount > 0
            ? res.createdCount
            : payload.createReverseCard
            ? 2
            : 1;
        if (state.inReviewMode && state.undoStack.length > 0) {
          setAppState({ undoStack: [] });
        }
        const deferredGen = state.profileGeneration;
        const deferTimer = setTimeout(() => {
          if (deferredGen !== state.profileGeneration) return;
          void appActions.initFromAnki(true, {
            skipReviewQueueRefresh: state.inReviewMode,
          });
        }, 220);
        if (typeof (deferTimer as unknown as { unref?: () => void }).unref === 'function') {
          (deferTimer as unknown as { unref: () => void }).unref();
        }
        trackAnalytics('feature_use', { feature: 'quick_add' });
        trackSupportWorkspaceActivity({ markTaskCompleted: true });
        showToast(
          tState('cardAddedToast', { count: createdCount, deck: targetDeckName })
        );
        return true;
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
        return false;
      }
    }

    // 遮挡卡没有自由正文，预览卡片用固定标题占位，免得预览里出现一张空白卡。
    const mockFront = payload.front || (payload.imageOcclusion ? tState('ioButtonLabel') : '');
    const isCloze = mockFront.includes('{{c1::') || payload.back.includes('{{c1::');
    const effectiveTags = payload.tags;
    const newLibCard: LibraryCardItem = {
      id: createdCardId,
      noteId: createdNoteId,
      deckId: targetDeckId,
      deckName: targetDeckName,
      front: mockFront,
      back: payload.back || (isCloze ? mockFront : ''),
      frontHtml: mockFront,
      backHtml: payload.back || mockFront,
      fields: payload.fields || (isCloze
        ? { Text: payload.front, 'Back Extra': payload.back }
        : {
            [tState('cardFrontLabel')]: payload.front,
            [tState('cardBackLabel')]: payload.back,
          }),
      tags: effectiveTags,
      mastery: 0,
      stability: 0,
      difficultyLevel: 'medium',
      dueText: tState('statusNew'),
      status: 'new',
      suspended: false,
      flags: 0,
      reps: 0,
      lapses: 0,
      intervalDays: 0,
    };

    const cardsToPrepend: LibraryCardItem[] = [newLibCard];
    if (payload.createReverseCard && !isCloze && payload.back.trim()) {
      cardsToPrepend.push({
        ...newLibCard,
        id: `${createdCardId}-rev`,
        noteId: `${createdNoteId}-rev`,
        front: payload.back,
        back: payload.front,
        frontHtml: payload.back,
        backHtml: payload.front,
        fields: {
          [tState('cardFrontLabel')]: payload.back,
          [tState('cardBackLabel')]: payload.front,
        },
      });
    }

    setAppState((prev) => ({
      libraryCards: [...cardsToPrepend, ...prev.libraryCards],
      libraryTotalCount: prev.libraryTotalCount + cardsToPrepend.length,
      libraryFilteredCount: prev.libraryFilteredCount + cardsToPrepend.length,
      cmdKResults: [...cardsToPrepend, ...prev.cmdKResults],
    }));

    trackSupportWorkspaceActivity({ markTaskCompleted: true });
    showToast(
      tState('cardAddedToast', {
        count: cardsToPrepend.length,
        deck: targetDeckName,
      })
    );
    return true;
  },

  toggleCardSelection(cardId: string) {
    librarySelectAllSeq += 1;
    setAppState((prev) => {
      const exists = prev.selectedCardIds.includes(cardId);
      return {
        selectedCardIds: exists
          ? prev.selectedCardIds.filter((id) => id !== cardId)
          : [...prev.selectedCardIds, cardId],
        libraryAllFilteredSelected: false,
        librarySelectingAllMatching: false,
        libraryExpandedSelectedCardIds: null,
      };
    });
  },

  toggleSelectAllVisibleCards(visibleCardIds: string[]) {
    librarySelectAllSeq += 1;
    setAppState((prev) => ({
      selectedCardIds: toggleSelectAllVisible(visibleCardIds, prev.selectedCardIds),
      libraryAllFilteredSelected: false,
      librarySelectingAllMatching: false,
      libraryExpandedSelectedCardIds: null,
    }));
  },

  selectVisibleLibraryCards(visibleCardIds: string[]) {
    librarySelectAllSeq += 1;
    setAppState((prev) => ({
      selectedCardIds: selectVisibleCardIds(visibleCardIds, prev.selectedCardIds),
      libraryAllFilteredSelected: false,
      librarySelectingAllMatching: false,
      libraryExpandedSelectedCardIds: null,
    }));
  },

  async selectAllFilteredLibraryCards(fallbackAllIds?: string[]): Promise<boolean> {
    if (state.librarySelectingAllMatching) return false;
    const reqSeq = ++librarySelectAllSeq;
    const reqGen = state.profileGeneration;

    if (!isAnkiNativeEnv()) {
      const ids = normalizeSelectedCardIds(
        fallbackAllIds && fallbackAllIds.length > 0
          ? fallbackAllIds
          : state.libraryCards.map((c) => c.id)
      );
      setAppState({
        selectedCardIds: ids,
        libraryAllFilteredSelected: ids.length > 0,
        librarySelectingAllMatching: false,
        libraryExpandedSelectedCardIds: null,
      });
      return ids.length > 0;
    }

    setAppState({ librarySelectingAllMatching: true });
    await yieldForPaint();
    if (reqSeq !== librarySelectAllSeq || reqGen !== state.profileGeneration) return false;

    try {
      const res = await callAnki<SelectFilteredCardIdsResponse>('select_filtered_card_ids', {
        query: state.librarySearchQuery,
        status: state.filterStatus,
        difficulty: state.filterDifficulty,
        flag: state.filterFlag,
        tag: state.filterTag,
        deckId: state.filterDeckId,
        sortBy: state.librarySortBy,
      });
      if (reqSeq !== librarySelectAllSeq || reqGen !== state.profileGeneration) return false;
      const nextIds = normalizeSelectedCardIds(res?.cardIds || []);
      const expandedIds = Array.isArray(res?.expandedCardIds)
        ? normalizeSelectedCardIds(res.expandedCardIds)
        : null;
      setAppState({
        selectedCardIds: nextIds,
        libraryAllFilteredSelected: nextIds.length > 0,
        librarySelectingAllMatching: false,
        libraryExpandedSelectedCardIds: expandedIds && expandedIds.length > 0 ? expandedIds : null,
      });
      return nextIds.length > 0;
    } catch (err: any) {
      if (reqSeq !== librarySelectAllSeq || reqGen !== state.profileGeneration) return false;
      setAppState({ librarySelectingAllMatching: false });
      showToast(err?.message || tState('operationFailedToast'));
      return false;
    }
  },

  setLibrarySelectionMode(enabled: boolean) {
    if (!enabled) {
      librarySelectAllSeq += 1;
    }
    setAppState({
      librarySelectionMode: enabled,
      selectedCardIds: enabled ? state.selectedCardIds : [],
      ...(enabled
        ? {}
        : {
            libraryCustomStudyPickMode: false,
            libraryAllFilteredSelected: false,
            librarySelectingAllMatching: false,
            libraryExpandedSelectedCardIds: null,
          }),
    });
  },

  clearCardSelection() {
    librarySelectAllSeq += 1;
    setAppState({
      selectedCardIds: [],
      libraryAllFilteredSelected: false,
      librarySelectingAllMatching: false,
      libraryExpandedSelectedCardIds: null,
    });
  },

  async executeBatchAction(
    actionType:
      | 'suspend'
      | 'unsuspend'
      | 'bury'
      | 'unbury'
      | 'setFlag'
      | 'addTag'
      | 'removeTag'
      | 'findReplace'
      | 'resetProgress'
      | 'moveDeck'
      | 'delete',
    payload?: {
      tag?: string;
      targetDeckId?: string;
      targetDeckName?: string;
      flag?: CardFlagColor;
      findText?: string;
      replaceText?: string;
      fieldScope?: 'all' | 'front' | 'back';
      ignoreCase?: boolean;
      applyToNote?: boolean;
    },
    overrideIds?: string[]
  ) {
    const ids = overrideIds && overrideIds.length > 0 ? overrideIds : state.selectedCardIds;
    if (ids.length === 0) return;

    if (isAnkiNativeEnv()) {
      const reqGen = state.profileGeneration;
      try {
        const res = await callAnki<{ success?: boolean; error?: string }>('batch_action', {
          actionType,
          cardIds: ids,
          tag: payload?.tag,
          targetDeckId: payload?.targetDeckId,
          targetDeckName: payload?.targetDeckName,
          flag: payload?.flag,
          findText: payload?.findText,
          replaceText: payload?.replaceText,
          fieldScope: payload?.fieldScope,
          ignoreCase: payload?.ignoreCase,
          applyToNote: payload?.applyToNote ?? true,
        });
        if (reqGen !== state.profileGeneration) return;
        if (res && res.success === false) {
          showToast(res.error || tState('operationFailedToast'));
          return;
        }
        trackAnalytics('feature_use', { feature: 'library_batch' });
      } catch (err: any) {
        showToast(err?.message || tState('operationFailedToast'));
        return;
      }
    }

    trackSupportWorkspaceActivity({ markTaskCompleted: true });

    const idSet = new Set(ids);

    if (actionType === 'suspend' || actionType === 'unsuspend') {
      const shouldSuspend = actionType === 'suspend';
      const applyToNote = payload?.applyToNote !== false;
      setAppState((prev) => ({
        libraryCards: applyQueueFlagToLibraryCards(
          prev.libraryCards,
          ids,
          'suspended',
          shouldSuspend,
          applyToNote
        ),
      }));
      showToast(`${shouldSuspend ? tState('batchSuspend') : tState('batchUnsuspend')} (${ids.length})`);
    } else if (actionType === 'bury' || actionType === 'unbury') {
      const shouldBury = actionType === 'bury';
      const applyToNote = payload?.applyToNote !== false;
      setAppState((prev) => ({
        libraryCards: applyQueueFlagToLibraryCards(
          prev.libraryCards,
          ids,
          'buried',
          shouldBury,
          applyToNote
        ),
      }));
      showToast(`${shouldBury ? tState('batchBury') : tState('batchUnbury')} (${ids.length})`);
    } else if (actionType === 'setFlag') {
      const nextFlag = (payload?.flag ?? 0) as CardFlagColor;
      setAppState((prev) => ({
        libraryCards: prev.libraryCards.map((c) =>
          idSet.has(c.id) ? { ...c, flags: nextFlag } : c
        ),
      }));
      showToast(
        nextFlag === 0
          ? `${tState('flagNone')} (${ids.length})`
          : `${tState(`flagLabel_${nextFlag}` as any)} (${ids.length})`
      );
    } else if (actionType === 'delete') {
      librarySelectAllSeq += 1;
      setAppState((prev) => ({
        libraryCards: prev.libraryCards.filter((c) => !idSet.has(c.id)),
        libraryTotalCount: Math.max(0, prev.libraryTotalCount - ids.length),
        libraryFilteredCount: Math.max(0, prev.libraryFilteredCount - ids.length),
        selectedCardIds: [],
        libraryAllFilteredSelected: false,
        librarySelectingAllMatching: false,
        libraryExpandedSelectedCardIds: null,
      }));
      showToast(`${tState('batchDelete')} (${ids.length})`);
    } else if (actionType === 'addTag') {
      const rawTag = (payload?.tag || '').trim();
      if (!rawTag) return;
      const newTags = rawTag.split(/[\s,，]+/).filter(Boolean);
      setAppState((prev) => ({
        libraryCards: prev.libraryCards.map((c) => {
          if (!idSet.has(c.id)) return c;
          const merged = Array.from(new Set([...c.tags, ...newTags]));
          return { ...c, tags: merged };
        }),
      }));
      showToast(`${tState('batchAddTag')} (${ids.length})`);
    } else if (actionType === 'removeTag') {
      const rawTag = (payload?.tag || '').trim();
      if (!rawTag) return;
      const removeSet = new Set(
        rawTag
          .split(/[\s,，]+/)
          .map((t) => t.replace(/^#+/, '').toLowerCase())
          .filter(Boolean)
      );
      setAppState((prev) => ({
        libraryCards: prev.libraryCards.map((c) => {
          if (!idSet.has(c.id)) return c;
          const nextTags = c.tags.filter((t) => !removeSet.has(t.toLowerCase()));
          return { ...c, tags: nextTags };
        }),
      }));
      showToast(`${tState('tagsLabel')} (${ids.length})`);
    } else if (actionType === 'findReplace') {
      const findText = payload?.findText ?? '';
      const replaceText = payload?.replaceText ?? '';
      const fieldScope = payload?.fieldScope || 'all';
      const ignoreCase = Boolean(payload?.ignoreCase);
      if (!findText) return;

      const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escapeRegExp(findText), ignoreCase ? 'gi' : 'g');
      let replacedCardCount = 0;

      setAppState((prev) => ({
        libraryCards: prev.libraryCards.map((c) => {
          if (!idSet.has(c.id)) return c;
          let changed = false;
          let nextFront = c.front;
          let nextBack = c.back;
          let nextFrontHtml = c.frontHtml || c.front;
          let nextBackHtml = c.backHtml || c.back;

          if (fieldScope === 'all' || fieldScope === 'front') {
            if (regex.test(nextFront) || regex.test(nextFrontHtml)) {
              nextFront = nextFront.replace(regex, replaceText);
              nextFrontHtml = nextFrontHtml.replace(regex, replaceText);
              changed = true;
            }
          }
          if (fieldScope === 'all' || fieldScope === 'back') {
            if (regex.test(nextBack) || regex.test(nextBackHtml)) {
              nextBack = nextBack.replace(regex, replaceText);
              nextBackHtml = nextBackHtml.replace(regex, replaceText);
              changed = true;
            }
          }
          if (changed) replacedCardCount++;
          return changed
            ? {
                ...c,
                front: nextFront,
                back: nextBack,
                frontHtml: nextFrontHtml,
                backHtml: nextBackHtml,
              }
            : c;
        }),
      }));

      showToast(`${tState('autoSaved')} (${replacedCardCount || ids.length})`);
    } else if (actionType === 'resetProgress') {
      setAppState((prev) => ({
        libraryCards: prev.libraryCards.map((c) =>
          idSet.has(c.id)
            ? { ...c, mastery: 0, reps: 0, dueText: tState('statusNew'), status: 'new' }
            : c
        ),
      }));
      showToast(`${tState('batchResetProgress')} (${ids.length})`);
    } else if (actionType === 'moveDeck') {
      const targetDeck = state.decks.find(
        (d) => d.id === payload?.targetDeckId || d.name === payload?.targetDeckName
      );
      const targetDeckId = targetDeck?.id || payload?.targetDeckId || state.decks[0]?.id || '1';
      const targetDeckName =
        targetDeck?.name || payload?.targetDeckName || state.decks[0]?.name || 'Default';

      setAppState((prev) => ({
        libraryCards: prev.libraryCards.map((c) =>
          idSet.has(c.id)
            ? {
                ...c,
                deckId: targetDeckId,
                deckName: targetDeckName,
                fullDeckName: targetDeck?.fullName || targetDeckName,
              }
            : c
        ),
      }));
      showToast(`${tState('batchMoveDeck')}: ${targetDeckName}`);
    }

    if (isAnkiNativeEnv()) {
      const deferredGen = state.profileGeneration;
      const deferTimer = setTimeout(() => {
        if (deferredGen !== state.profileGeneration) return;
        void appActions.initFromAnki(true, { skipLibraryRefresh: true });
      }, 220);
      if (typeof (deferTimer as unknown as { unref?: () => void }).unref === 'function') {
        (deferTimer as unknown as { unref: () => void }).unref();
      }
    }
  },

  async triggerNativeEscape() {
    setAppState({ settingsOpen: false });
    if (isAnkiNativeEnv()) {
      trackAnalytics('feature_use', { feature: 'switch_native' });
      await callAnki('toggle_native_ui');
    } else {
      showToast(tState('switchToNative'));
    }
  },

  trackFeature(feature: string) {
    trackAnalytics('feature_use', { feature });
  },

  setTheme(theme: ThemeMode) {
    appActions.updatePreferences({ theme });
  },

  setAccentColor(accentColor: AccentColor) {
    appActions.updatePreferences({
      accentColor,
      showIllustrations: defaultShowIllustrationsForAccent(accentColor),
    });
  },

  setLanguage(language: LanguageOption) {
    appActions.updatePreferences({ language });
  },

  moveWindow(dx: number, dy: number) {
    if (isAnkiNativeEnv()) {
      callAnki('move_window', { dx, dy }).catch(() => {});
    }
  },

  async startSystemMove(): Promise<boolean> {
    if (!isAnkiNativeEnv()) return false;
    try {
      const res = await callAnki<{ started?: boolean }>('start_system_move', {});
      return Boolean(res?.started);
    } catch {
      return false;
    }
  },

  toggleMaximize() {
    if (isAnkiNativeEnv()) {
      callAnki('toggle_maximize', {}).catch(() => {});
    }
  },

  async handleProfileChanged() {
    reviewTransitionEpoch += 1;
    resetReviewQueueHydration();
    clearSnoozeWakeTimer();
    if (activeStartupSyncWaiter) {
      activeStartupSyncWaiter.cancel();
      activeStartupSyncWaiter = null;
    }
    coldStartSyncFinishedResult = null;
    sessionVerifiedSyncTs = 0;
    coldStartInProgress = false;
    cancelPendingCmdKSearch();
    cancelPendingLibraryRequests();
    if (zenAudioSaveTimer) {
      clearTimeout(zenAudioSaveTimer);
      zenAudioSaveTimer = null;
    }
    if (supportPromptSaveTimer) {
      clearTimeout(supportPromptSaveTimer);
      supportPromptSaveTimer = null;
    }
    lastSupportSearchTrackMs = 0;
    stopZenAmbience(0.35);
    if (isAnkiNativeEnv()) {
      callAnki('set_zen_window_chrome', { hidden: false }).catch(() => {});
    }
    flushPartialReviewSessionAnalytics();
    reviewSessionAnalyticsReported = false;
    setAppState((prev) => ({
      profileGeneration: prev.profileGeneration + 1,
      activeTab: 'dashboard',
      inReviewMode: false,
      isSessionComplete: false,
      reviewLoading: false,
      reviewLoadError: null,
      isPreviewSession: false,
      reviewScopeDeckId: '',
      scopedSessionCardIds: null,
      snoozedCards: {},
      activeDeckId: null,
      cmdKOpen: false,
      quickAddOpen: false,
      editingCardData: null,
      settingsOpen: false,
      vacationModalOpen: false,
      icuModalOpen: false,
      rescueModalOpen: false,
      receiptModalOpen: false,
      currentRescueReceipt: null,
      customStudyModalOpen: false,
      customStudyInitialDays: null,
      customStudyLibraryContext: null,
      supportPromptModalOpen: false,
      supportPromptModalTestMode: false,
      supportPromptModalSource: 'review',
      supportPromptTaskCompleted: false,
      whatsNewModalOpen: false,
      whatsNewManualOpen: false,
      onboardingModalOpen: false,
      onboardingManualOpen: false,
      quickGuideOpen: false,
      quickGuideHighlightItemId: null,
      activeGuideTour: null,
      pendingReviewerHints: [],
      studyGoalsModalOpen: false,
      studyGoalsModalMode: 'overview',
      studyGoalsInitialGoalId: null,
      studyGoalHintSeen: true,
      vacationProgress: null,
      pendingDeckOptionsId: null,
      inspectorOpen: false,
      scratchpadOpen: false,
      zenMode: false,
      zenReturnTab: 'dashboard',
      zenEnteredFromReview: false,
      zenAmbience: 'silent',
      zenThresholdVisible: false,
      zenThresholdExiting: false,
      isLoading: true,
      isInitialSyncing: true,
      syncing: false,
      syncJustFinished: false,
      syncRevealCards: false,
      lastSyncedTimestamp: 0,
      lastSyncedText: translate(prev.resolvedLang, 'notSyncedShort'),
      customNickname: '',
      customAvatar: DEFAULT_CUSTOM_AVATAR,
      dashboard: EMPTY_DASHBOARD,
      dayBoundary: null,
      pendingDayRollover: null,
      reviewSessionDayKey: null,
      decks: [],
      advancedStats: EMPTY_ADVANCED_STATS,
      statsDeckId: 'all',
      statsPeriod: '30d',
      statsFocusSection: null,
      statsLoading: false,
      showAllDashboardDecks: false,
      collapsedDeckIds: [],
      deckOrderIds: [],
      sandboxNoteTypeIds: [],
      reviewQueue: [],
      currentCardIndex: 0,
      deckCardIndex: 0,
      isCardFlipped: false,
      sessionStudiedCount: 0,
      sessionUniqueCardIds: [],
      sessionNativeRemainingCount: null,
      sessionCorrectCount: 0,
      reviewSessionEpoch: prev.reviewSessionEpoch + 1,
      undoStack: [],
      playingAudioFile: null,
      inlineEditing: false,
      editingField: null,
      slashMenuOpen: false,
      ...EMPTY_CMDK_STATE,
      ...createEmptyLibraryState(),
    }));
    await appActions.initFromAnki(false);
  },
};

export function useAppStore(): AppState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getAppState,
    getAppState
  );
}

export function useAppStoreSelector<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => selector(state),
    () => selector(state)
  );
}
