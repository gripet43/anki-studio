import React from 'react';
import {
  AccentColor,
  defaultShowIllustrationsForAccent,
  getAccentAtmosphere,
  IllustrationPackId,
} from '../../utils/themeTokens';
import { useAppStore } from '../../stores/useAppStore';

interface IllustrationProps {
  accentColor: AccentColor;
  isDark?: boolean;
  /** 可选覆盖全局 showIllustrations 开关，默认跟随用户设置。 */
  enabled?: boolean;
}

interface DeckEmblemProps extends IllustrationProps {
  deckAccent: string;
}

export function resolveIllustrationPack(accentColor: AccentColor): IllustrationPackId {
  return getAccentAtmosphere(accentColor).pack;
}

export function hasIllustrationPack(
  accentColor: AccentColor,
  showIllustrations?: boolean
): boolean {
  const effective =
    showIllustrations !== undefined
      ? showIllustrations
      : defaultShowIllustrationsForAccent(accentColor);
  return Boolean(effective);
}

export interface GreetingVignetteProps extends IllustrationProps {
  /** 今日待办已全部清空且今日完成过复习时切换为「下班喝茶猫」彩蛋形态 */
  allDone?: boolean;
  /** 正在同步合集或加载本地数据时切换为「小猫翻书」帧动画形态 */
  syncing?: boolean;
}

/**
 * 位点 A · 首页问候右侧水印插画（Placement A · 贴合问候语向中部留白渐变淡出，避开长昵称重叠）。
 * 所有 8 套配色（含经典蓝）均共用统一伴读小猫插画，仅受「显示插画」开关控制；
 * 同步中播放 4 帧手绘翻书动画；今日任务全部完成后自动切换为合书捧茶的「下班猫」彩蛋。
 */
export const GreetingVignette: React.FC<GreetingVignetteProps> = ({
  accentColor,
  enabled,
  allDone = false,
  syncing = false,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  const glyphClasses = [
    'greeting-watermark-glyph',
    syncing
      ? 'greeting-watermark-glyph--syncing'
      : allDone
      ? 'greeting-watermark-glyph--done'
      : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className="hidden md:block greeting-watermark-stage"
      aria-hidden="true"
    >
      <div
        className={glyphClasses}
        data-accent={accentColor}
        data-done={!syncing && allDone ? 'true' : 'false'}
        data-syncing={syncing ? 'true' : 'false'}
      />
    </div>
  );
};

/**
 * 位点 B · 牌组藏书票微章（统一伴读小猫主题，按 `deck.accent` 的 6 个形态槽位呈现）。
 * 当「显示插画」关闭时返回 null，交由原生极简线条图标渲染。
 */
export const ThemedDeckEmblem: React.FC<DeckEmblemProps> = ({
  deckAccent,
  isDark = false,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  const slot: 'book' | 'code' | 'heart' | 'folder' | 'sparkles' | 'layers' =
    deckAccent === 'blue'
      ? 'code'
      : deckAccent === 'emerald'
      ? 'heart'
      : deckAccent === 'amber'
      ? 'folder'
      : deckAccent === 'rose'
      ? 'sparkles'
      : deckAccent === 'purple'
      ? 'layers'
      : 'book';

  const ink = 'currentColor';
  const washAlpha = isDark ? 0.22 : 0.16;

  return (
    <svg className="w-[21px] h-[21px]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      {slot === 'book' && (
        <>
          <path
            d="M6 10l-1-5 4 3h6l4-3-1 5v4a6 6 0 0 1-12 0v-4z"
            fill={ink}
            fillOpacity={washAlpha}
            stroke={ink}
            strokeWidth="1.65"
            strokeLinejoin="round"
          />
          <circle cx="9.8" cy="13" r="1" fill={ink} />
          <circle cx="14.2" cy="13" r="1" fill={ink} />
        </>
      )}
      {slot === 'code' && (
        <>
          <ellipse
            cx="12"
            cy="14.5"
            rx="4.2"
            ry="3.2"
            fill={ink}
            fillOpacity={washAlpha}
            stroke={ink}
            strokeWidth="1.6"
          />
          <circle cx="7.5" cy="9.5" r="1.45" fill={ink} />
          <circle cx="10.5" cy="7.5" r="1.45" fill={ink} />
          <circle cx="13.8" cy="7.5" r="1.45" fill={ink} />
          <circle cx="16.5" cy="9.5" r="1.45" fill={ink} />
        </>
      )}
      {slot === 'heart' && (
        <>
          <path
            d="M5 12c2.5-3.8 7.8-4 11 0 1.4-1.5 2.5-2.2 3.2-2.2v4.4c-.7 0-1.8-.7-3.2-2.2-3.2 4-8.5 3.8-11 0z"
            fill={ink}
            fillOpacity={washAlpha}
            stroke={ink}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </>
      )}
      {slot === 'folder' && (
        <>
          <circle
            cx="12"
            cy="12"
            r="7"
            fill={ink}
            fillOpacity={washAlpha}
            stroke={ink}
            strokeWidth="1.65"
          />
          <path
            d="M7.5 9.5c3 1.5 6.5 1.5 9 0M7 14c3.2-1.5 6.8-1.5 10 0"
            stroke={ink}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      )}
      {slot === 'sparkles' && (
        <>
          <path
            d="M7 9l2-3 3 2 3-2 2 3v6a5 5 0 0 1-10 0V9z"
            fill={ink}
            fillOpacity={washAlpha}
            stroke={ink}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="10" cy="12" r="0.9" fill={ink} />
          <circle cx="14" cy="12" r="0.9" fill={ink} />
          <path
            d="M11 14.2l1 .9 1-.9"
            stroke={ink}
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {slot === 'layers' && (
        <>
          <rect
            x="4.5"
            y="13"
            width="15"
            height="4.5"
            rx="1.5"
            fill={ink}
            fillOpacity={washAlpha}
            stroke={ink}
            strokeWidth="1.6"
          />
          <rect
            x="6"
            y="7.5"
            width="12"
            height="4.5"
            rx="1.5"
            fill={ink}
            fillOpacity={washAlpha}
            stroke={ink}
            strokeWidth="1.6"
          />
        </>
      )}
    </svg>
  );
};

export interface ReviewerCornerDecorProps extends IllustrationProps {
  /** 侧边 Inspector 抽屉打开时自动淡出，避免与面板边缘发生视觉碰撞 */
  inspectorOpen?: boolean;
}

/**
 * 位点 C · 学习专注页左下与右下外围轻巧边饰（仅辅助情绪氛围，不抢卡片焦点）。
 * 与位点 A 一致采用统一单色稚拙手绘 Alpha 蒙版（1x/2x PNG），由 CSS 主题色动态染色。
 */
export const ReviewerCornerDecor: React.FC<ReviewerCornerDecorProps> = ({
  accentColor,
  isDark = false,
  inspectorOpen = false,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className={`reviewer-corner-decor pointer-events-none select-none hidden sm:block absolute inset-x-0 bottom-0 z-0 transition-opacity duration-200 ${
        inspectorOpen ? 'opacity-0' : isDark ? 'opacity-45' : 'opacity-65'
      }`}
      aria-hidden="true"
    >
      <div className="w-full h-28 relative">
        {/* Bottom-Left Corner */}
        <div className="absolute bottom-0 start-0 w-24 h-24 md:w-28 md:h-28">
          <div
            className="reviewer-corner-glyph reviewer-corner-glyph--left"
            data-accent={accentColor}
          />
        </div>

        {/* Bottom-Right Corner */}
        <div className="absolute bottom-0 end-0 w-24 h-24 md:w-28 md:h-28">
          <div
            className="reviewer-corner-glyph reviewer-corner-glyph--right"
            data-accent={accentColor}
          />
        </div>
      </div>
    </div>
  );
};

export interface CelebrationIllustrationProps extends IllustrationProps {
  /** 开启两段式庆祝仪式感动效（欢呼起跳入场 + 安静星光微闪），默认关闭以保持弹窗静帧 */
  animated?: boolean;
}

/**
 * 位点 D1 · 学习完成仪式页中心主插画。
 * 开启「显示插画」时渲染统一伴读小猫庆祝插画；关闭时回退至原有 ✓ 对勾徽章。
 * 当 `animated` 为 true 时拆分主体层与两组手绘星光层，演绎「欢呼起跳 → 落稳微闪」两段式仪式感。
 */
export const CelebrationIllustration: React.FC<CelebrationIllustrationProps> = ({
  accentColor,
  enabled,
  animated = false,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className="celebration-illustration-stage relative w-[210px] h-[132px] max-w-full mx-auto flex items-center justify-center overflow-visible"
      data-animated={animated ? 'true' : 'false'}
      aria-hidden="true"
    >
      {animated ? (
        <>
          <div
            className="celebration-illustration-glyph celebration-illustration-glyph--hero absolute inset-0"
            data-accent={accentColor}
          />
          <div
            className="celebration-illustration-glyph celebration-illustration-glyph--stars-a absolute inset-0"
            data-accent={accentColor}
          />
          <div
            className="celebration-illustration-glyph celebration-illustration-glyph--stars-b absolute inset-0"
            data-accent={accentColor}
          />
        </>
      ) : (
        <div
          className="celebration-illustration-glyph"
          data-accent={accentColor}
        />
      )}
    </div>
  );
};

/**
 * 位点 D2 · 空状态引导小插画（暂无牌组 / 搜索清空等安静空白场景）。
 */
export const EmptyStateIllustration: React.FC<IllustrationProps> = ({
  accentColor,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className="empty-illustration-stage w-[136px] h-[90px] mx-auto mb-1 flex items-center justify-center"
      aria-hidden="true"
    >
      <div
        className="empty-illustration-glyph"
        data-accent={accentColor}
      />
    </div>
  );
};

/**
 * 位点 D3 · 成功新建学习倒计时仪式页中心插画。
 * 伴读小猫高举目标小旗立于星标台历与沙漏旁；开启「显示插画」时渲染，关闭时回退至极简徽章。
 */
export const CountdownCreatedIllustration: React.FC<IllustrationProps> = ({
  accentColor,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className="countdown-illustration-stage w-[224px] h-[140px] max-w-full mx-auto flex items-center justify-center"
      aria-hidden="true"
    >
      <div
        className="countdown-illustration-glyph"
        data-accent={accentColor}
      />
    </div>
  );
};

/**
 * 位点 D4 · 休假静休圣殿（Vacation Sanctuary）主插画：摘下圆眼镜蜷在软垫打盹的伴读猫。
 */
export const VacationNapIllustration: React.FC<IllustrationProps> = ({
  accentColor,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className="vacation-illustration-stage w-[240px] h-[152px] max-w-full mx-auto flex items-center justify-center"
      aria-hidden="true"
    >
      <div
        className="vacation-illustration-glyph"
        data-accent={accentColor}
      />
    </div>
  );
};

/**
 * 位点 D5 · 卡片库空状态 / 搜不到结果：举着放大镜在闪卡堆里认真寻找的侦探猫。
 */
export const SearchEmptyIllustration: React.FC<IllustrationProps> = ({
  accentColor,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className="search-empty-illustration-stage w-[168px] h-[112px] max-w-full mx-auto mb-1 flex items-center justify-center"
      aria-hidden="true"
    >
      <div
        className="search-empty-illustration-glyph"
        data-accent={accentColor}
      />
    </div>
  );
};

export interface BacklogReliefIllustrationProps extends IllustrationProps {
  /** 紧凑模式（用于雪崩减负方案 Before -> After 预览栏中段） */
  compact?: boolean;
}

/**
 * 位点 D6 · 雪崩减负 / 减负记录空态：把积压卡片码成三小摞平缓台阶的温柔理卡猫。
 */
export const BacklogReliefIllustration: React.FC<BacklogReliefIllustrationProps> = ({
  accentColor,
  enabled,
  compact = false,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className={`rescue-illustration-stage ${
        compact ? 'w-[126px] h-[74px] hidden sm:flex shrink-0' : 'w-[196px] h-[116px] mx-auto flex'
      } max-w-full items-center justify-center`}
      aria-hidden="true"
    >
      <div
        className="rescue-illustration-glyph"
        data-accent={accentColor}
      />
    </div>
  );
};

/**
 * 位点 D7 · 统计页零复习数据空态：坐在笔记本旁抬头仰望上升星轨曲线的观星猫。
 */
export const StatsEmptyIllustration: React.FC<IllustrationProps> = ({
  accentColor,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className="stats-empty-illustration-stage w-[184px] h-[116px] max-w-full mx-auto flex items-center justify-center"
      aria-hidden="true"
    >
      <div
        className="stats-empty-illustration-glyph"
        data-accent={accentColor}
      />
    </div>
  );
};

/**
 * 位点 D8 · 好评致谢页（SupportPromptModal thanks）：捧着大爱心眯眼微笑的致谢猫。
 */
export const ThanksHeartIllustration: React.FC<IllustrationProps> = ({
  accentColor,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  if (!(enabled ?? showIllustrations)) return null;

  return (
    <div
      className="thanks-illustration-stage w-[180px] h-[120px] max-w-full mx-auto flex items-center justify-center"
      aria-hidden="true"
    >
      <div
        className="thanks-illustration-glyph"
        data-accent={accentColor}
      />
    </div>
  );
};

export type WhatsNewIllustrationVariant =
  | 'stats_upgrade'
  | 'share_card'
  | 'scratchpad'
  | 'native_editor'
  | 'countdown'
  | 'custom_study'
  | 'zen'
  | 'study_flow';

export interface WhatsNewSlideIllustrationProps extends IllustrationProps {
  variant: WhatsNewIllustrationVariant;
}

/**
 * 位点 D9 · 新版亮点（What's New）开屏引导主插画：统一伴读小猫单色 Alpha 蒙版。
 * 作为功能导览弹窗的核心视觉区，默认始终展示（不受边角伴读装饰开关隐藏）。
 */
export const WhatsNewSlideIllustration: React.FC<WhatsNewSlideIllustrationProps> = ({
  variant,
  accentColor,
  enabled = true,
}) => {
  if (!enabled) return null;

  const glyphClass =
    variant === 'stats_upgrade'
      ? 'whats-new-stats-upgrade-glyph'
      : variant === 'share_card'
      ? 'whats-new-share-card-glyph'
      : variant === 'scratchpad'
      ? 'whats-new-scratchpad-glyph'
      : variant === 'native_editor'
      ? 'whats-new-native-editor-glyph'
      : variant === 'study_flow'
      ? 'whats-new-study-flow-glyph'
      : variant === 'custom_study'
      ? 'whats-new-custom-study-glyph'
      : variant === 'countdown'
      ? 'countdown-illustration-glyph'
      : 'whats-new-zen-glyph';

  return (
    <div
      className="whats-new-illustration-stage w-[236px] h-[148px] max-w-full mx-auto flex items-center justify-center"
      aria-hidden="true"
    >
      <div
        className={glyphClass}
        data-accent={accentColor}
        data-whats-new-variant={variant}
      />
    </div>
  );
};

export type OnboardingIllustrationVariant =
  | 'welcome'
  | 'customize'
  | 'workspace'
  | 'sanctuary';

export interface OnboardingSlideIllustrationProps extends IllustrationProps {
  variant: OnboardingIllustrationVariant;
}

/**
 * 位点 D10 · 首次启动新手引导（Onboarding）主插画：统一伴读小猫单色 Alpha 蒙版。
 * 作为新装引导向导的核心视觉区，默认始终展示并随第 2 页实时换色。
 */
export const OnboardingSlideIllustration: React.FC<OnboardingSlideIllustrationProps> = ({
  variant,
  accentColor,
  enabled = true,
}) => {
  if (!enabled) return null;

  const glyphClass =
    variant === 'welcome'
      ? 'onboarding-welcome-glyph'
      : variant === 'customize'
      ? 'onboarding-customize-glyph'
      : variant === 'workspace'
      ? 'onboarding-workspace-glyph'
      : 'onboarding-sanctuary-glyph';

  return (
    <div
      className="whats-new-illustration-stage w-[236px] h-[148px] max-w-full mx-auto flex items-center justify-center"
      aria-hidden="true"
    >
      <div
        className={glyphClass}
        data-accent={accentColor}
        data-onboarding-variant={variant}
      />
    </div>
  );
};
