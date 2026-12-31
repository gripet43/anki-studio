import type { TranslationKey } from '../i18n/translations';
import type { ReviewerHintId } from './guideTours';
import type {
  OnboardingIllustrationVariant,
  WhatsNewIllustrationVariant,
} from '../components/common/ThemeIllustrations';

export type QuickGuideCategoryId = 'review' | 'organize' | 'rhythm' | 'workspace';

export type QuickGuideActionId =
  | 'start_review'
  | 'open_settings_answer'
  | 'toggle_zen'
  | 'open_decks'
  | 'open_library'
  | 'open_cmdk'
  | 'open_quick_add'
  | 'open_study_goals'
  | 'open_vacation'
  | 'open_rescue'
  | 'open_stats'
  | 'open_settings_appearance'
  | 'open_settings_shortcuts'
  | 'open_onboarding';

export type QuickGuideIconId =
  | 'scratchpad'
  | 'mcq'
  | 'snooze'
  | 'zen'
  | 'editor'
  | 'batch_suspend'
  | 'library'
  | 'search'
  | 'quick_add'
  | 'countdown'
  | 'vacation'
  | 'rescue'
  | 'stats'
  | 'appearance'
  | 'layout'
  | 'native';

export type QuickGuideIllustrationSpec =
  | { kind: 'whatsNew'; variant: WhatsNewIllustrationVariant }
  | { kind: 'onboarding'; variant: OnboardingIllustrationVariant }
  | { kind: 'vacation' }
  | { kind: 'rescue' }
  | { kind: 'search' }
  | { kind: 'empty' }
  | { kind: 'thanks' };

export interface QuickGuideCategory {
  id: QuickGuideCategoryId;
  labelKey: TranslationKey;
}

export interface QuickGuideItem {
  id: string;
  category: QuickGuideCategoryId;
  icon: QuickGuideIconId;
  illustration: QuickGuideIllustrationSpec;
  titleKey: TranslationKey;
  /** One-sentence value proposition shown in the detail header */
  descKey: TranslationKey;
  /** UI location breadcrumb pill, e.g. "设置 › 维护 › 初始化选择题模板" */
  pathKey?: TranslationKey;
  /** 2–4 concrete numbered how-to steps */
  stepKeys: readonly TranslationKey[];
  /** Optional 1-line pro tip or caveat */
  tipKey?: TranslationKey;
  shortcut?: string;
  /** Tour ID in GUIDE_TOURS (or 'zen') for guided "Take me there" spotlight */
  tourId?: string;
  /** Deferred reviewer hint ID for in-review features */
  reviewerHintId?: ReviewerHintId;
  /** Keywords used by Cmd+K smart matching and Quick Guide search */
  keywords: readonly string[];
}

export const QUICK_GUIDE_CATEGORIES: readonly QuickGuideCategory[] = [
  { id: 'review', labelKey: 'quickGuideTabReview' },
  { id: 'organize', labelKey: 'quickGuideTabOrganize' },
  { id: 'rhythm', labelKey: 'quickGuideTabRhythm' },
  { id: 'workspace', labelKey: 'quickGuideTabWorkspace' },
] as const;

export const QUICK_GUIDE_ITEMS: readonly QuickGuideItem[] = [
  // ---- Group 1: Review Flow ----
  {
    id: 'mcq',
    category: 'review',
    icon: 'mcq',
    illustration: { kind: 'whatsNew', variant: 'study_flow' },
    titleKey: 'quickGuideItemMcqTitle',
    descKey: 'quickGuideItemMcqDesc',
    pathKey: 'quickGuidePathMcq',
    stepKeys: [
      'quickGuideStepMcq1',
      'quickGuideStepMcq2',
      'quickGuideStepMcq3',
      'quickGuideStepMcq4',
    ],
    tipKey: 'quickGuideTipMcq',
    shortcut: '1-6',
    tourId: 'mcq',
    keywords: ['单选', '多选', '选择题', '洗牌', 'mcq', 'multiple choice', 'single choice', 'shuffle'],
  },
  {
    id: 'scratchpad',
    category: 'review',
    icon: 'scratchpad',
    illustration: { kind: 'whatsNew', variant: 'scratchpad' },
    titleKey: 'quickGuideItemScratchpadTitle',
    descKey: 'quickGuideItemScratchpadDesc',
    pathKey: 'quickGuidePathScratchpad',
    stepKeys: [
      'quickGuideStepScratchpad1',
      'quickGuideStepScratchpad2',
      'quickGuideStepScratchpad3',
    ],
    tipKey: 'quickGuideTipScratchpad',
    shortcut: 'Cmd + D',
    reviewerHintId: 'scratchpad',
    keywords: ['草稿纸', '草稿', '画板', '手写', '演算', 'scratchpad', 'draw', 'sketch', 'canvas'],
  },
  {
    id: 'snooze',
    category: 'review',
    icon: 'snooze',
    illustration: { kind: 'empty' },
    titleKey: 'quickGuideItemSnoozeTitle',
    descKey: 'quickGuideItemSnoozeDesc',
    pathKey: 'quickGuidePathSnooze',
    stepKeys: [
      'quickGuideStepSnooze1',
      'quickGuideStepSnooze2',
      'quickGuideStepSnooze3',
    ],
    tipKey: 'quickGuideTipSnooze',
    shortcut: 'S',
    reviewerHintId: 'snooze',
    keywords: ['暂缓', '跳过', '30分钟', 'snooze', 'skip'],
  },
  {
    id: 'zen',
    category: 'review',
    icon: 'zen',
    illustration: { kind: 'whatsNew', variant: 'zen' },
    titleKey: 'quickGuideItemZenTitle',
    descKey: 'quickGuideItemZenDesc',
    pathKey: 'quickGuidePathZen',
    stepKeys: ['quickGuideStepZen1', 'quickGuideStepZen2', 'quickGuideStepZen3'],
    shortcut: 'Cmd + Shift + Z',
    tourId: 'zen',
    keywords: ['禅模式', '禅', '白噪音', '专注', 'zen', 'zen mode', 'ambience', 'focus'],
  },
  {
    id: 'native_editor',
    category: 'review',
    icon: 'editor',
    illustration: { kind: 'whatsNew', variant: 'native_editor' },
    titleKey: 'quickGuideItemNativeEditorTitle',
    descKey: 'quickGuideItemNativeEditorDesc',
    pathKey: 'quickGuidePathNativeEditor',
    stepKeys: ['quickGuideStepNativeEditor1', 'quickGuideStepNativeEditor2'],
    tipKey: 'quickGuideTipNativeEditor',
    shortcut: 'E',
    reviewerHintId: 'native_editor',
    keywords: ['原生编辑器', '行内编辑', 'hypertts', 'native editor', 'edit card'],
  },

  // ---- Group 2: Decks & Library ----
  {
    id: 'deck_batch_suspend',
    category: 'organize',
    icon: 'batch_suspend',
    illustration: { kind: 'onboarding', variant: 'workspace' },
    titleKey: 'quickGuideItemDeckSuspendTitle',
    descKey: 'quickGuideItemDeckSuspendDesc',
    pathKey: 'quickGuidePathDeckSuspend',
    stepKeys: [
      'quickGuideStepDeckSuspend1',
      'quickGuideStepDeckSuspend2',
      'quickGuideStepDeckSuspend3',
    ],
    tipKey: 'quickGuideTipDeckSuspend',
    tourId: 'deck_batch_suspend',
    keywords: ['批量暂停', '批量恢复', '暂停牌组', '取消暂停', 'suspend', 'unsuspend', 'batch suspend'],
  },
  {
    id: 'library_batch',
    category: 'organize',
    icon: 'library',
    illustration: { kind: 'whatsNew', variant: 'custom_study' },
    titleKey: 'quickGuideItemLibraryBatchTitle',
    descKey: 'quickGuideItemLibraryBatchDesc',
    pathKey: 'quickGuidePathLibraryBatch',
    stepKeys: [
      'quickGuideStepLibraryBatch1',
      'quickGuideStepLibraryBatch2',
      'quickGuideStepLibraryBatch3',
    ],
    tipKey: 'quickGuideTipLibraryBatch',
    shortcut: 'Cmd + A',
    tourId: 'library_batch',
    keywords: ['卡片库', '多选批量', '定向特训', '挑卡', '悬停翻面', 'library', 'custom study', 'cram'],
  },
  {
    id: 'global_search',
    category: 'organize',
    icon: 'search',
    illustration: { kind: 'search' },
    titleKey: 'quickGuideItemSearchTitle',
    descKey: 'quickGuideItemSearchDesc',
    pathKey: 'quickGuidePathSearch',
    stepKeys: ['quickGuideStepSearch1', 'quickGuideStepSearch2', 'quickGuideStepSearch3'],
    shortcut: 'Cmd + K',
    tourId: 'global_search',
    keywords: ['全局搜索', '搜索语法', 'command palette', 'search syntax'],
  },
  {
    id: 'quick_add',
    category: 'organize',
    icon: 'quick_add',
    illustration: { kind: 'onboarding', variant: 'welcome' },
    titleKey: 'quickGuideItemQuickAddTitle',
    descKey: 'quickGuideItemQuickAddDesc',
    pathKey: 'quickGuidePathQuickAdd',
    stepKeys: [
      'quickGuideStepQuickAdd1',
      'quickGuideStepQuickAdd2',
      'quickGuideStepQuickAdd3',
    ],
    tipKey: 'quickGuideTipQuickAdd',
    shortcut: 'N',
    tourId: 'quick_add',
    keywords: ['快速制卡', '新建卡片', '挖空', '连续制卡', '拖拽排序', 'quick add', 'cloze', 'reorder'],
  },

  // ---- Group 3: Pacing & Relief ----
  {
    id: 'countdown',
    category: 'rhythm',
    icon: 'countdown',
    illustration: { kind: 'whatsNew', variant: 'countdown' },
    titleKey: 'quickGuideItemCountdownTitle',
    descKey: 'quickGuideItemCountdownDesc',
    pathKey: 'quickGuidePathCountdown',
    stepKeys: [
      'quickGuideStepCountdown1',
      'quickGuideStepCountdown2',
      'quickGuideStepCountdown3',
    ],
    tourId: 'countdown',
    keywords: ['倒计时', '考前', '配速', '学习目标', 'countdown', 'study goal', 'pacing', 'exam'],
  },
  {
    id: 'vacation',
    category: 'rhythm',
    icon: 'vacation',
    illustration: { kind: 'vacation' },
    titleKey: 'quickGuideItemVacationTitle',
    descKey: 'quickGuideItemVacationDesc',
    pathKey: 'quickGuidePathVacation',
    stepKeys: ['quickGuideStepVacation1', 'quickGuideStepVacation2'],
    tipKey: 'quickGuideTipVacation',
    tourId: 'vacation',
    keywords: ['休假', '请假', '不断签', '冻结', 'vacation', 'streak freeze', 'break'],
  },
  {
    id: 'rescue',
    category: 'rhythm',
    icon: 'rescue',
    illustration: { kind: 'rescue' },
    titleKey: 'quickGuideItemRescueTitle',
    descKey: 'quickGuideItemRescueDesc',
    pathKey: 'quickGuidePathRescue',
    stepKeys: ['quickGuideStepRescue1', 'quickGuideStepRescue2', 'quickGuideStepRescue3'],
    tipKey: 'quickGuideTipRescue',
    tourId: 'rescue',
    keywords: ['减负', '积压', '雪崩', '削峰', '平摊', 'rescue', 'backlog', 'overdue', 'amortize'],
  },
  {
    id: 'stats_share',
    category: 'rhythm',
    icon: 'stats',
    illustration: { kind: 'whatsNew', variant: 'share_card' },
    titleKey: 'quickGuideItemStatsTitle',
    descKey: 'quickGuideItemStatsDesc',
    pathKey: 'quickGuidePathStats',
    stepKeys: ['quickGuideStepStats1', 'quickGuideStepStats2'],
    tourId: 'stats_share',
    keywords: ['学习统计', '留存率', '海报', '成就分享', '打卡图', 'statistics', 'retention', 'share card'],
  },

  // ---- Group 4: Workspace & Native ----
  {
    id: 'appearance_illustrations',
    category: 'workspace',
    icon: 'appearance',
    illustration: { kind: 'onboarding', variant: 'customize' },
    titleKey: 'quickGuideItemAppearanceTitle',
    descKey: 'quickGuideItemAppearanceDesc',
    pathKey: 'quickGuidePathAppearance',
    stepKeys: [
      'quickGuideStepAppearance1',
      'quickGuideStepAppearance2',
      'quickGuideStepAppearance3',
    ],
    tipKey: 'quickGuideTipAppearance',
    tourId: 'appearance_illustrations',
    keywords: ['插画', '小猫', 'coco', '换主题', '配色', '主题色', '暗黑', 'illustration', 'illustrations', 'theme', 'accent'],
  },
  {
    id: 'layout_gestures',
    category: 'workspace',
    icon: 'layout',
    illustration: { kind: 'onboarding', variant: 'sanctuary' },
    titleKey: 'quickGuideItemLayoutTitle',
    descKey: 'quickGuideItemLayoutDesc',
    pathKey: 'quickGuidePathLayout',
    stepKeys: [
      'quickGuideStepLayout1',
      'quickGuideStepLayout2',
      'quickGuideStepLayout3',
    ],
    shortcut: 'Cmd + \\',
    tourId: 'layout_gestures',
    keywords: ['侧边栏', '右侧栏', '手势', '双指滑动', '二键', '四键', 'sidebar', 'swipe', 'gesture', 'dock'],
  },
  {
    id: 'native_switch',
    category: 'workspace',
    icon: 'native',
    illustration: { kind: 'thanks' },
    titleKey: 'quickGuideItemNativeSwitchTitle',
    descKey: 'quickGuideItemNativeSwitchDesc',
    pathKey: 'quickGuidePathNativeSwitch',
    stepKeys: ['quickGuideStepNativeSwitch1', 'quickGuideStepNativeSwitch2'],
    shortcut: 'Ctrl + Opt + M',
    tourId: 'native_switch',
    keywords: ['原生', '切回原生', '快捷键', 'native', 'shortcut', 'shortcuts'],
  },
] as const;

export interface QuickGuideMatch {
  category: QuickGuideCategoryId;
  itemId: string;
  item: QuickGuideItem;
}

const GENERAL_HELP_KEYWORDS = [
  '帮助',
  '指南',
  '使用指南',
  '常用功能',
  '怎么用',
  '教程',
  '速查',
  'help',
  'guide',
  'quick guide',
  'tips',
  'how to',
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordMatches(normalizedQuery: string, keyword: string): boolean {
  const kw = keyword.toLowerCase();
  if (/^[a-z0-9\s-]+$/i.test(kw)) {
    const re = new RegExp(`(?:^|\\b)${escapeRegex(kw)}(?:\\b|$)`, 'i');
    return re.test(normalizedQuery);
  }
  return normalizedQuery.includes(kw);
}

/**
 * Matches a Command Palette query against Studio feature keywords.
 * Deliberately ignores Anki native search operators (deck:, tag:, is:, etc.)
 * and unrelated study vocabulary.
 */
export function matchQuickGuideQuery(rawQuery: string): QuickGuideMatch | null {
  const q = rawQuery.trim().toLowerCase();
  if (q.length < 2) return null;
  if (/\b(?:deck|tag|is|flag|prop|note|card|rated|added|edited):/i.test(q)) {
    return null;
  }

  for (const item of QUICK_GUIDE_ITEMS) {
    for (const kw of item.keywords) {
      if (keywordMatches(q, kw)) {
        return { category: item.category, itemId: item.id, item };
      }
    }
  }

  for (const kw of GENERAL_HELP_KEYWORDS) {
    if (keywordMatches(q, kw)) {
      const first = QUICK_GUIDE_ITEMS[0];
      return { category: first.category, itemId: first.id, item: first };
    }
  }

  return null;
}

/**
 * Filters Quick Guide items for the in-modal search box (matches keywords + localized title/desc).
 */
export function filterQuickGuideItems(
  rawQuery: string,
  t: (key: TranslationKey) => string
): readonly QuickGuideItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return QUICK_GUIDE_ITEMS;
  return QUICK_GUIDE_ITEMS.filter((item) => {
    if (t(item.titleKey).toLowerCase().includes(q)) return true;
    if (t(item.descKey).toLowerCase().includes(q)) return true;
    if (item.pathKey && t(item.pathKey).toLowerCase().includes(q)) return true;
    return item.keywords.some((kw) => kw.toLowerCase().includes(q) || q.includes(kw.toLowerCase()));
  });
}
