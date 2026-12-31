import React, { useCallback, useEffect, useRef, useState } from 'react';
import { triggerNativeHaptic } from '../../bridge/pycmd';
import {
  AccentColor,
  defaultShowIllustrationsForAccent,
  getAccentAtmosphere,
  IllustrationPackId,
} from '../../utils/themeTokens';
import {
  COCO_BOOK_DIZZY_DURATION_MS,
  COCO_BOOK_DIZZY_THRESHOLD_MS,
  CocoPropId,
  CocoPropStage,
  buildCocoPropKeyframes,
  createCocoPropState,
  getCocoPropDurationMs,
  playCocoDizzySound,
  playCocoPropSound,
  readLiveTransform,
  runCocoElementAnimation,
  stepCocoProp,
} from '../../utils/cocoInteraction';
import {
  getCocoMilestoneChoreography,
  type ReviewMilestonePercent,
} from '../../utils/reviewMilestones';
import { getAppState, useAppStore } from '../../stores/useAppStore';

interface IllustrationProps {
  accentColor: AccentColor;
  isDark?: boolean;
  /** 可选覆盖全局 showIllustrations 开关，默认跟随用户设置。 */
  enabled?: boolean;
}

interface DeckEmblemProps extends IllustrationProps {
  deckAccent: string;
}

const preventFocusAndDrag = (e: React.MouseEvent<HTMLButtonElement>) => {
  e.preventDefault();
  e.stopPropagation();
};

const stopDoubleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
  e.stopPropagation();
};

function notifyCocoFeedback(propId: CocoPropId, stage: CocoPropStage) {
  const appState = getAppState();
  if (appState.reviewFeedbackSound && !appState.zenMode) {
    playCocoPropSound(propId, stage);
  }
  triggerNativeHaptic('alignment');
}

function notifyCocoDizzyFeedback() {
  const appState = getAppState();
  if (appState.reviewFeedbackSound && !appState.zenMode) {
    playCocoDizzySound();
  }
  triggerNativeHaptic('generic');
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

const GREETING_SPROUT_CEL_MS = 1180;
const GREETING_TEA_CEL_MS = 1380;
const CELEBRATION_JUMP_CEL_MS = 1240;

/**
 * 位点 A · 首页问候右侧水印插画（Placement A · 贴合问候语向中部留白渐变淡出，避开长昵称重叠）。
 * 桌面地平线与闪卡纹丝不动，按原画物件切层 + 逐帧手绘 6 帧赛璐璐精灵驱动微交互：
 * - 左侧沙漏：刚体 180° 翻转 → 反向落桌余震 → 360° 利落空翻；
 * - 中间 Coco：常规态不重建 DOM 持续提速翻页（1× → 1.55× → 2.25×），下班态 6 帧手绘茶气浮升与星点交替闪烁；
 * - 右侧书桌嫩芽：6 帧手绘微风弯折 + 甩落露珠 + 回弹复原。
 */
export const GreetingVignette: React.FC<GreetingVignetteProps> = ({
  accentColor,
  enabled,
  allDone = false,
  syncing = false,
}) => {
  const { showIllustrations } = useAppStore();
  const stateRef = useRef(createCocoPropState());
  const bookTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dizzyThresholdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dizzyRecoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sproutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const teaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hourglassMotionRef = useRef<HTMLDivElement>(null);
  const bookSpriteRef = useRef<HTMLDivElement>(null);

  const [sproutCel, setSproutCel] = useState<{ playing: boolean; seq: number }>({
    playing: false,
    seq: 0,
  });
  const [teaCel, setTeaCel] = useState<{ playing: boolean; seq: number }>({
    playing: false,
    seq: 0,
  });
  const [bookFlipping, setBookFlipping] = useState(false);
  const [bookDizzy, setBookDizzy] = useState(false);
  const [bookStage, setBookStage] = useState<CocoPropStage>(1);

  const clearDizzyTimers = useCallback(() => {
    if (dizzyThresholdTimerRef.current) {
      clearTimeout(dizzyThresholdTimerRef.current);
      dizzyThresholdTimerRef.current = null;
    }
    if (dizzyRecoverTimerRef.current) {
      clearTimeout(dizzyRecoverTimerRef.current);
      dizzyRecoverTimerRef.current = null;
    }
  }, []);

  const stopBookFlip = useCallback(() => {
    if (bookTimerRef.current) {
      clearTimeout(bookTimerRef.current);
      bookTimerRef.current = null;
    }
    if (dizzyThresholdTimerRef.current) {
      clearTimeout(dizzyThresholdTimerRef.current);
      dizzyThresholdTimerRef.current = null;
    }
    setBookFlipping(false);
  }, []);

  useEffect(() => {
    return () => {
      if (bookTimerRef.current) {
        clearTimeout(bookTimerRef.current);
        bookTimerRef.current = null;
      }
      if (sproutTimerRef.current) {
        clearTimeout(sproutTimerRef.current);
        sproutTimerRef.current = null;
      }
      if (teaTimerRef.current) {
        clearTimeout(teaTimerRef.current);
        teaTimerRef.current = null;
      }
      clearDizzyTimers();
    };
  }, [clearDizzyTimers]);

  useEffect(() => {
    if (syncing || allDone) {
      stopBookFlip();
      clearDizzyTimers();
      setBookDizzy(false);
    }
  }, [syncing, allDone, stopBookFlip, clearDizzyTimers]);

  // 连点翻书时绝不重置回第 1 帧，而是平滑调整正在播放的精灵动画倍速
  useEffect(() => {
    if (!bookFlipping || syncing) return;
    const el = bookSpriteRef.current;
    if (!el || typeof el.getAnimations !== 'function') return;
    const rate = bookStage === 3 ? 2.25 : bookStage === 2 ? 1.55 : 1;
    el.getAnimations().forEach((anim) => {
      try {
        anim.playbackRate = rate;
      } catch {
        // 忽略不支持 playbackRate 的运行环境
      }
    });
  }, [bookFlipping, bookStage, syncing]);

  if (!(enabled ?? showIllustrations)) return null;

  const isDone = !syncing && allDone;
  const isDizzy = !syncing && !isDone && bookDizzy;
  const isPokeFlipping = !syncing && !isDone && !isDizzy && bookFlipping;

  const handleHourglassClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isPokeFlipping) stopBookFlip();
    const res = stepCocoProp(stateRef.current, 'hourglass', Date.now());
    if (!res.accepted) return;
    const el = hourglassMotionRef.current;
    const bundle = buildCocoPropKeyframes('hourglass', res.stage, readLiveTransform(el));
    runCocoElementAnimation(el, bundle.primary, res.durationMs);
    notifyCocoFeedback('hourglass', res.stage);
  };

  const handleSproutClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (isPokeFlipping) stopBookFlip();
    const res = stepCocoProp(stateRef.current, 'sprout', Date.now());
    if (!res.accepted) return;
    if (sproutTimerRef.current) clearTimeout(sproutTimerRef.current);
    setSproutCel((prev) => ({ playing: true, seq: prev.seq + 1 }));
    sproutTimerRef.current = setTimeout(() => {
      sproutTimerRef.current = null;
      setSproutCel((prev) => ({ ...prev, playing: false }));
    }, GREETING_SPROUT_CEL_MS);
    notifyCocoFeedback('sprout', res.stage);
  };

  const handleCenterClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (syncing) return;
    if (isDone) {
      const res = stepCocoProp(stateRef.current, 'tea', Date.now());
      if (!res.accepted) return;
      if (teaTimerRef.current) clearTimeout(teaTimerRef.current);
      setTeaCel((prev) => ({ playing: true, seq: prev.seq + 1 }));
      teaTimerRef.current = setTimeout(() => {
        teaTimerRef.current = null;
        setTeaCel((prev) => ({ ...prev, playing: false }));
      }, GREETING_TEA_CEL_MS);
      notifyCocoFeedback('tea', res.stage);
      return;
    }

    // 正在晕眼转圈恢复期间忽略多余连点，确保完整看完晕眼彩蛋
    if (isDizzy) return;

    const res = stepCocoProp(stateRef.current, 'book', Date.now());
    if (!res.accepted) return;
    if (bookTimerRef.current) clearTimeout(bookTimerRef.current);
    setBookStage(res.stage);
    setBookFlipping(true);
    // 连续翻书开始时启动 3 秒计时器；期间只要不断续翻、未停下，满 3 秒立刻切入转圈晕眼
    if (!dizzyThresholdTimerRef.current) {
      dizzyThresholdTimerRef.current = setTimeout(() => {
        dizzyThresholdTimerRef.current = null;
        if (bookTimerRef.current) {
          clearTimeout(bookTimerRef.current);
          bookTimerRef.current = null;
        }
        setBookFlipping(false);
        setBookDizzy(true);
        notifyCocoDizzyFeedback();
        if (dizzyRecoverTimerRef.current) clearTimeout(dizzyRecoverTimerRef.current);
        dizzyRecoverTimerRef.current = setTimeout(() => {
          dizzyRecoverTimerRef.current = null;
          delete stateRef.current.entries.book;
          setBookDizzy(false);
        }, COCO_BOOK_DIZZY_DURATION_MS);
      }, COCO_BOOK_DIZZY_THRESHOLD_MS);
    }
    bookTimerRef.current = setTimeout(() => {
      bookTimerRef.current = null;
      if (dizzyThresholdTimerRef.current) {
        clearTimeout(dizzyThresholdTimerRef.current);
        dizzyThresholdTimerRef.current = null;
      }
      setBookFlipping(false);
    }, res.durationMs);
    notifyCocoFeedback('book', res.stage);
  };

  return (
    <div className="hidden md:block greeting-watermark-stage">
      <div
        className="greeting-watermark-canvas"
        data-accent={accentColor}
        data-done={isDone ? 'true' : 'false'}
        data-syncing={syncing ? 'true' : 'false'}
        data-dizzy={isDizzy ? 'true' : 'false'}
      >
        {syncing || isPokeFlipping ? (
          <div
            ref={bookSpriteRef}
            className={`greeting-watermark-glyph ${
              syncing
                ? 'greeting-watermark-glyph--syncing'
                : 'greeting-watermark-glyph--poke-flip'
            }`}
            data-accent={accentColor}
            data-done="false"
            data-syncing={syncing ? 'true' : 'false'}
            aria-hidden="true"
          />
        ) : isDone ? (
          <>
            <div
              className="greeting-watermark-glyph greeting-watermark-glyph--done-base"
              data-accent={accentColor}
              data-done="true"
              data-syncing="false"
              aria-hidden="true"
            />
            <div
              ref={hourglassMotionRef}
              className="coco-prop-motion coco-prop-motion--done-hourglass"
              aria-hidden="true"
            >
              <div
                className="greeting-watermark-glyph greeting-watermark-glyph--done-hourglass"
                data-accent={accentColor}
              />
            </div>
            <div
              className="greeting-watermark-glyph greeting-watermark-glyph--done-sprout-cel"
              data-accent={accentColor}
              data-cel-playing={sproutCel.playing ? 'true' : 'false'}
              data-cel-parity={sproutCel.seq % 2}
              aria-hidden="true"
            />
            <div
              className="greeting-watermark-glyph greeting-watermark-glyph--done-tea-cel"
              data-accent={accentColor}
              data-cel-playing={teaCel.playing ? 'true' : 'false'}
              data-cel-parity={teaCel.seq % 2}
              aria-hidden="true"
            />
          </>
        ) : (
          <>
            <div
              className={`greeting-watermark-glyph ${
                isDizzy
                  ? 'greeting-watermark-glyph--dizzy-base'
                  : 'greeting-watermark-glyph--base'
              }`}
              data-accent={accentColor}
              data-done="false"
              data-syncing="false"
              aria-hidden="true"
            />
            {isDizzy && (
              <>
                <div
                  className="coco-prop-motion coco-prop-motion--greeting-dizzy-eye-l"
                  aria-hidden="true"
                >
                  <div
                    className="greeting-watermark-glyph greeting-watermark-glyph--dizzy-eye-l"
                    data-accent={accentColor}
                  />
                </div>
                <div
                  className="coco-prop-motion coco-prop-motion--greeting-dizzy-eye-r"
                  aria-hidden="true"
                >
                  <div
                    className="greeting-watermark-glyph greeting-watermark-glyph--dizzy-eye-r"
                    data-accent={accentColor}
                  />
                </div>
              </>
            )}
            <div
              ref={hourglassMotionRef}
              className="coco-prop-motion coco-prop-motion--greeting-hourglass"
              aria-hidden="true"
            >
              <div
                className="greeting-watermark-glyph greeting-watermark-glyph--hourglass"
                data-accent={accentColor}
              />
            </div>
            <div
              className="greeting-watermark-glyph greeting-watermark-glyph--sprout-cel"
              data-accent={accentColor}
              data-cel-playing={sproutCel.playing ? 'true' : 'false'}
              data-cel-parity={sproutCel.seq % 2}
              aria-hidden="true"
            />
          </>
        )}

        {!syncing && (
          <>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Hourglass"
              data-no-drag="true"
              data-coco-interactive="greeting-hourglass"
              onMouseDown={preventFocusAndDrag}
              onDoubleClick={stopDoubleClick}
              onClick={handleHourglassClick}
              className={`coco-hotspot ${
                isDone ? 'coco-hotspot--done-hourglass' : 'coco-hotspot--greeting-hourglass'
              }`}
            />
            <button
              type="button"
              tabIndex={-1}
              aria-label="Coco"
              data-no-drag="true"
              data-coco-interactive={isDone ? 'greeting-tea' : 'greeting-book'}
              onMouseDown={preventFocusAndDrag}
              onDoubleClick={stopDoubleClick}
              onClick={handleCenterClick}
              className={`coco-hotspot ${
                isDone ? 'coco-hotspot--done-coco' : 'coco-hotspot--greeting-coco'
              }`}
            />
            <button
              type="button"
              tabIndex={-1}
              aria-label="Sprout"
              data-no-drag="true"
              data-coco-interactive="greeting-sprout"
              onMouseDown={preventFocusAndDrag}
              onDoubleClick={stopDoubleClick}
              onClick={handleSproutClick}
              className={`coco-hotspot ${
                isDone ? 'coco-hotspot--done-sprout' : 'coco-hotspot--greeting-sprout'
              }`}
            />
          </>
        )}
      </div>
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
  /** 草稿本遮罩打开时暂停交互与淡出，避免画笔靠近边角时误触 */
  scratchpadOpen?: boolean;
  /** 复习进度条跨过 25% / 50% / 75% 里程碑时的静默伴读联动信号 */
  milestoneSignal?: { seq: number; percent: ReviewMilestonePercent } | null;
  /** 当前复习卡片/翻面活跃标识，静默停留 45 秒后自动触发一次安静洗脸陪伴 */
  activityKey?: string;
}

type LeftCornerCelClip = 'wave' | 'pat' | 'groom' | 'doze';
type RightCornerCelClip = 'sprout' | 'tail';

const LEFT_CORNER_CEL_DURATIONS_MS: Record<LeftCornerCelClip, number> = {
  wave: 1180,
  pat: 1260,
  groom: 2520,
  doze: 1680,
};

const LEFT_CORNER_GROOM_IDLE_MS = 45000;
const LEFT_CORNER_CLICK_CYCLE: readonly LeftCornerCelClip[] = ['wave', 'pat', 'groom', 'doze'];

const RIGHT_CORNER_CEL_DURATIONS_MS: Record<RightCornerCelClip, number> = {
  sprout: 1160,
  tail: 1560,
};

/**
 * 位点 C · 学习专注页左下与右下外围真·逐帧手绘伴读边饰（彻底摒弃 scale/skew 纸片拉伸）。
 * 全套 6 组 6 帧 4-bit 透明精灵图通过像素配准锁定笔记本/书堆锚点，点击、静默陪伴或进度条里程碑触发时流畅逐帧播放：
 * - 左下角 Coco（4 阶段轮换）：抬爪挥手眨眼（wave）→ 飞机耳眯眼享受（pat）→ 舔爪洗脸（groom）→ 低头打盹惊醒竖耳（doze）；
 * - 右下角书堆（双热区独立）：书顶嫩芽柔风弯曲抖露珠（sprout）、书后大毛尾 S 形波浪与探耳躲猫猫（tail）。
 */
export const ReviewerCornerDecor: React.FC<ReviewerCornerDecorProps> = ({
  accentColor,
  isDark = false,
  inspectorOpen = false,
  scratchpadOpen = false,
  milestoneSignal = null,
  activityKey,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  const stateRef = useRef(createCocoPropState());
  const lastMilestoneSeqRef = useRef<number>(0);
  const leftTapIndexRef = useRef<number>(0);
  const leftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleGroomTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [leftCel, setLeftCel] = useState<{
    clip: LeftCornerCelClip;
    playing: boolean;
    seq: number;
  }>({ clip: 'wave', playing: false, seq: 0 });

  const [rightCel, setRightCel] = useState<{
    clip: RightCornerCelClip;
    playing: boolean;
    seq: number;
  }>({ clip: 'sprout', playing: false, seq: 0 });

  const isVisible = Boolean(enabled ?? showIllustrations);
  const isSuppressed = inspectorOpen || scratchpadOpen;

  useEffect(() => {
    return () => {
      if (leftTimerRef.current) clearTimeout(leftTimerRef.current);
      if (rightTimerRef.current) clearTimeout(rightTimerRef.current);
      if (idleGroomTimerRef.current) clearTimeout(idleGroomTimerRef.current);
    };
  }, []);

  const playLeftCel = useCallback((clip: LeftCornerCelClip) => {
    if (idleGroomTimerRef.current) {
      clearTimeout(idleGroomTimerRef.current);
      idleGroomTimerRef.current = null;
    }
    if (leftTimerRef.current) {
      clearTimeout(leftTimerRef.current);
      leftTimerRef.current = null;
    }
    setLeftCel((prev) => ({ clip, playing: true, seq: prev.seq + 1 }));
    leftTimerRef.current = setTimeout(() => {
      leftTimerRef.current = null;
      setLeftCel((prev) => (prev.clip === clip ? { ...prev, playing: false } : prev));
    }, LEFT_CORNER_CEL_DURATIONS_MS[clip] + 40);
  }, []);

  const playRightCel = useCallback((clip: RightCornerCelClip) => {
    if (rightTimerRef.current) {
      clearTimeout(rightTimerRef.current);
      rightTimerRef.current = null;
    }
    setRightCel((prev) => ({ clip, playing: true, seq: prev.seq + 1 }));
    rightTimerRef.current = setTimeout(() => {
      rightTimerRef.current = null;
      setRightCel((prev) => (prev.clip === clip ? { ...prev, playing: false } : prev));
    }, RIGHT_CORNER_CEL_DURATIONS_MS[clip] + 40);
  }, []);

  const playCornerCelAction = useCallback(
    (
      propId: 'tail-left' | 'pencil' | 'sprout-right' | 'tail-right',
      stage: CocoPropStage,
      silent: boolean
    ) => {
      if (propId === 'tail-left') {
        const clip: LeftCornerCelClip = silent
          ? stage === 2
            ? 'pat'
            : stage === 3
            ? 'doze'
            : 'wave'
          : LEFT_CORNER_CLICK_CYCLE[leftTapIndexRef.current % LEFT_CORNER_CLICK_CYCLE.length];
        if (!silent) {
          leftTapIndexRef.current += 1;
        }
        playLeftCel(clip);
      } else if (propId === 'pencil') {
        playLeftCel('wave');
      } else if (propId === 'sprout-right') {
        playRightCel('sprout');
      } else {
        playRightCel('tail');
      }
      if (!silent) {
        notifyCocoFeedback(propId, stage);
      }
    },
    [playLeftCel, playRightCel]
  );

  useEffect(() => {
    if (!milestoneSignal || !isVisible || isSuppressed) return;
    if (milestoneSignal.seq <= lastMilestoneSeqRef.current) return;
    lastMilestoneSeqRef.current = milestoneSignal.seq;
    const { propId, stage } = getCocoMilestoneChoreography(milestoneSignal.percent);
    playCornerCelAction(propId, stage, true);
  }, [milestoneSignal, isVisible, isSuppressed, playCornerCelAction]);

  useEffect(() => {
    if (idleGroomTimerRef.current) {
      clearTimeout(idleGroomTimerRef.current);
      idleGroomTimerRef.current = null;
    }
    if (!activityKey || !isVisible || isSuppressed) return;
    idleGroomTimerRef.current = setTimeout(() => {
      idleGroomTimerRef.current = null;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      playLeftCel('groom');
    }, LEFT_CORNER_GROOM_IDLE_MS);
    return () => {
      if (idleGroomTimerRef.current) {
        clearTimeout(idleGroomTimerRef.current);
        idleGroomTimerRef.current = null;
      }
    };
  }, [activityKey, isVisible, isSuppressed, playLeftCel]);

  if (!isVisible) return null;

  const triggerCornerProp = (
    propId: 'tail-left' | 'pencil' | 'sprout-right' | 'tail-right',
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    const res = stepCocoProp(stateRef.current, propId, Date.now());
    if (!res.accepted) return;
    playCornerCelAction(propId, res.stage, false);
  };

  return (
    <div
      className={`reviewer-corner-decor pointer-events-none select-none hidden sm:block absolute inset-x-0 bottom-0 z-[11] transition-opacity duration-200 ${
        isSuppressed ? 'opacity-0' : isDark ? 'opacity-45' : 'opacity-65'
      }`}
    >
      <div className="w-full h-28 relative">
        {/* Bottom-Left Corner: Pre-mounted 6-frame hand-drawn cel sprites (zero mask-image swap flash) */}
        <div
          className="coco-corner-stage absolute bottom-0 start-0 w-24 h-24 md:w-28 md:h-28"
          data-suppressed={isSuppressed ? 'true' : 'false'}
        >
          {(['wave', 'pat', 'groom', 'doze'] as const).map((clip) => {
            const isActive = leftCel.clip === clip;
            return (
              <div
                key={clip}
                className="reviewer-corner-glyph reviewer-corner-cel reviewer-corner-cel--left"
                data-accent={accentColor}
                data-cel-clip={clip}
                data-cel-active={isActive ? 'true' : 'false'}
                data-cel-playing={isActive && leftCel.playing ? 'true' : 'false'}
                data-cel-parity={isActive ? leftCel.seq % 2 : 0}
                aria-hidden="true"
              />
            );
          })}
          {!isSuppressed && (
            <>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Coco"
                data-no-drag="true"
                data-coco-interactive="corner-left-tail"
                onMouseDown={preventFocusAndDrag}
                onDoubleClick={stopDoubleClick}
                onClick={(e) => triggerCornerProp('tail-left', e)}
                className="coco-hotspot coco-hotspot--corner-left-coco"
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label="Pencil"
                data-no-drag="true"
                data-coco-interactive="corner-left-pencil"
                onMouseDown={preventFocusAndDrag}
                onDoubleClick={stopDoubleClick}
                onClick={(e) => triggerCornerProp('pencil', e)}
                className="coco-hotspot coco-hotspot--corner-left-pencil"
              />
            </>
          )}
        </div>

        {/* Bottom-Right Corner: Pre-mounted 6-frame hand-drawn cel sprites (zero mask-image swap flash) */}
        <div
          className="coco-corner-stage absolute bottom-0 end-0 w-24 h-24 md:w-28 md:h-28"
          data-suppressed={isSuppressed ? 'true' : 'false'}
        >
          {(['sprout', 'tail'] as const).map((clip) => {
            const isActive = rightCel.clip === clip;
            return (
              <div
                key={clip}
                className="reviewer-corner-glyph reviewer-corner-cel reviewer-corner-cel--right"
                data-accent={accentColor}
                data-cel-clip={clip}
                data-cel-active={isActive ? 'true' : 'false'}
                data-cel-playing={isActive && rightCel.playing ? 'true' : 'false'}
                data-cel-parity={isActive ? rightCel.seq % 2 : 0}
                aria-hidden="true"
              />
            );
          })}
          {!isSuppressed && (
            <>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Sprout"
                data-no-drag="true"
                data-coco-interactive="corner-right-sprout"
                onMouseDown={preventFocusAndDrag}
                onDoubleClick={stopDoubleClick}
                onClick={(e) => triggerCornerProp('sprout-right', e)}
                className="coco-hotspot coco-hotspot--corner-right-sprout"
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label="Coco tail"
                data-no-drag="true"
                data-coco-interactive="corner-right-tail"
                onMouseDown={preventFocusAndDrag}
                onDoubleClick={stopDoubleClick}
                onClick={(e) => triggerCornerProp('tail-right', e)}
                className="coco-hotspot coco-hotspot--corner-right-tail"
              />
            </>
          )}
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
 * 当 `animated` 为 true 时使用 6 帧逐帧手绘赛璐璐精灵（下蹲蓄力 → 起跳腾空 → 轻盈落回闪卡堆，闪卡堆纹丝不动），
 * 入场自动播放一次，点击通过奇偶帧动画名切换实现零重建 DOM 丝滑重播。
 */
export const CelebrationIllustration: React.FC<CelebrationIllustrationProps> = ({
  accentColor,
  enabled,
  animated = false,
}) => {
  const { showIllustrations } = useAppStore();
  const stateRef = useRef(createCocoPropState());
  const celTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasAnimatedRef = useRef(animated);
  const [cel, setCel] = useState<{ playing: boolean; seq: number }>({
    playing: animated,
    seq: animated ? 1 : 0,
  });

  useEffect(() => {
    const justEnabled = !wasAnimatedRef.current && animated;
    wasAnimatedRef.current = animated;
    if (!animated) {
      if (celTimerRef.current) {
        clearTimeout(celTimerRef.current);
        celTimerRef.current = null;
      }
      setCel((prev) => (prev.playing ? { ...prev, playing: false } : prev));
      return;
    }
    if (justEnabled) {
      setCel((prev) => ({ playing: true, seq: prev.seq + 1 }));
    }
    if (celTimerRef.current) clearTimeout(celTimerRef.current);
    celTimerRef.current = setTimeout(() => {
      celTimerRef.current = null;
      setCel((prev) => ({ ...prev, playing: false }));
    }, CELEBRATION_JUMP_CEL_MS);
    return () => {
      if (celTimerRef.current) {
        clearTimeout(celTimerRef.current);
        celTimerRef.current = null;
      }
    };
  }, [animated]);

  if (!(enabled ?? showIllustrations)) return null;

  if (!animated) {
    return (
      <div
        className="celebration-illustration-stage relative w-[210px] h-[132px] max-w-full mx-auto flex items-center justify-center overflow-visible"
        data-animated="false"
        aria-hidden="true"
      >
        <div
          className="celebration-illustration-glyph"
          data-accent={accentColor}
        />
      </div>
    );
  }

  const handleCelebrationClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const res = stepCocoProp(stateRef.current, 'celebration', Date.now());
    if (!res.accepted) return;
    if (celTimerRef.current) clearTimeout(celTimerRef.current);
    setCel((prev) => ({ playing: true, seq: prev.seq + 1 }));
    celTimerRef.current = setTimeout(() => {
      celTimerRef.current = null;
      setCel((prev) => ({ ...prev, playing: false }));
    }, CELEBRATION_JUMP_CEL_MS);
    notifyCocoFeedback('celebration', res.stage);
  };

  return (
    <div
      className="celebration-illustration-stage relative w-[210px] h-[132px] max-w-full mx-auto flex items-center justify-center overflow-visible"
      data-animated="true"
      data-interactive="true"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Coco"
        data-no-drag="true"
        data-coco-interactive="celebration"
        onMouseDown={preventFocusAndDrag}
        onDoubleClick={stopDoubleClick}
        onClick={handleCelebrationClick}
        className="coco-celebration-btn absolute inset-0"
      >
        <span
          className="block celebration-illustration-glyph celebration-illustration-glyph--cel absolute inset-0"
          data-accent={accentColor}
          data-cel-playing={cel.playing ? 'true' : 'false'}
          data-cel-parity={cel.seq % 2}
          aria-hidden="true"
        />
      </button>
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
  | 'customize'
  | 'celebration'
  | 'workspace'
  | 'stats_upgrade'
  | 'share_card'
  | 'scratchpad'
  | 'native_editor'
  | 'countdown'
  | 'custom_study'
  | 'zen'
  | 'study_flow'
  | 'paper_style'
  | 'native_dialogs'
  | 'easy_days'
  | 'goals_peak';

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
    variant === 'customize'
      ? 'onboarding-customize-glyph'
      : variant === 'celebration'
      ? 'celebration-illustration-glyph'
      : variant === 'workspace'
      ? 'onboarding-workspace-glyph'
      : variant === 'stats_upgrade'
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
      : variant === 'paper_style'
      ? 'whats-new-paper-style-glyph'
      : variant === 'native_dialogs'
      ? 'whats-new-native-dialogs-glyph'
      : variant === 'easy_days'
      ? 'whats-new-easy-days-glyph'
      : variant === 'goals_peak'
      ? 'whats-new-goals-peak-glyph'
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
