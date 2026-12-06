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
  playCocoDizzySound,
  playCocoPropSound,
  readLiveTransform,
  runCocoElementAnimation,
  stepCocoProp,
} from '../../utils/cocoInteraction';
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

/**
 * 位点 A · 首页问候右侧水印插画（Placement A · 贴合问候语向中部留白渐变淡出，避开长昵称重叠）。
 * 桌面地平线与闪卡纹丝不动，按原画物件切层 + Web Animations API 合成层驱动三阶段微交互：
 * - 左侧沙漏：180° 翻转 → 反向落桌余震 → 360° 利落空翻；
 * - 中间 Coco：常规态不重建 DOM 持续提速翻页（1× → 1.55× → 2.25×），下班态原画茶气浮升与星点呼吸；
 * - 右侧书桌嫩芽：柔韧拂风 → 抖落露珠微颤 → 舒展长高并保持（再点回落）。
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

  const hourglassMotionRef = useRef<HTMLDivElement>(null);
  const sproutMotionRef = useRef<HTMLDivElement>(null);
  const steamMotionRef = useRef<HTMLDivElement>(null);
  const starsMotionRef = useRef<HTMLDivElement>(null);
  const bookSpriteRef = useRef<HTMLDivElement>(null);

  const [sproutGrown, setSproutGrown] = useState(false);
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
    if (res.stage === 3) {
      setSproutGrown(true);
    } else if (res.stage === 1 && sproutGrown) {
      setSproutGrown(false);
    }
    const el = sproutMotionRef.current;
    const bundle = buildCocoPropKeyframes('sprout', res.stage, readLiveTransform(el));
    runCocoElementAnimation(el, bundle.primary, res.durationMs);
    notifyCocoFeedback('sprout', res.stage);
  };

  const handleCenterClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (syncing) return;
    if (isDone) {
      const res = stepCocoProp(stateRef.current, 'tea', Date.now());
      if (!res.accepted) return;
      const steamEl = steamMotionRef.current;
      const bundle = buildCocoPropKeyframes('tea', res.stage, readLiveTransform(steamEl));
      runCocoElementAnimation(steamEl, bundle.primary, res.durationMs);
      if (bundle.secondary) {
        runCocoElementAnimation(starsMotionRef.current, bundle.secondary, res.durationMs);
      }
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
              ref={sproutMotionRef}
              className={`coco-prop-motion coco-prop-motion--done-sprout ${
                sproutGrown ? 'coco-state--sprout-grown' : ''
              }`}
              aria-hidden="true"
            >
              <div
                className="greeting-watermark-glyph greeting-watermark-glyph--done-sprout"
                data-accent={accentColor}
              />
            </div>
            <div
              ref={steamMotionRef}
              className="coco-prop-motion coco-prop-motion--done-steam"
              aria-hidden="true"
            >
              <div
                className="greeting-watermark-glyph greeting-watermark-glyph--done-steam"
                data-accent={accentColor}
              />
            </div>
            <div
              ref={starsMotionRef}
              className="coco-prop-motion coco-prop-motion--done-stars"
              aria-hidden="true"
            >
              <div
                className="greeting-watermark-glyph greeting-watermark-glyph--done-stars"
                data-accent={accentColor}
              />
            </div>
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
              ref={sproutMotionRef}
              className={`coco-prop-motion coco-prop-motion--greeting-sprout ${
                sproutGrown ? 'coco-state--sprout-grown' : ''
              }`}
              aria-hidden="true"
            >
              <div
                className="greeting-watermark-glyph greeting-watermark-glyph--sprout"
                data-accent={accentColor}
              />
            </div>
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
}

/**
 * 位点 C · 学习专注页左下与右下外围轻巧边饰（仅辅助情绪氛围，不抢卡片焦点）。
 * 外层独立 GPU 合成容器承载 Web Animations API 连续物理采样动效，内层静态 Alpha 蒙版永不重绘：
 * - 左下角陪读细尾：尾尖轻勾 → 惬意双扫 → 傲娇啪甩顿住；
 * - 左下角桌上铅笔：顺轴轻滚 → 轻敲桌面两下思考 → 轻拨滑远再滚回；
 * - 右下角书顶嫩芽：点头致意 → 弹性双摆 → 歪头偏向卡片偷看再回正；
 * - 右下角书后大毛尾：探头轻晃 → 轻微炸毛一抖 → 害羞缩进书堆后躲藏片刻再探出。
 */
export const ReviewerCornerDecor: React.FC<ReviewerCornerDecorProps> = ({
  accentColor,
  isDark = false,
  inspectorOpen = false,
  scratchpadOpen = false,
  enabled,
}) => {
  const { showIllustrations } = useAppStore();
  const stateRef = useRef(createCocoPropState());

  const leftCatRef = useRef<HTMLDivElement>(null);
  const leftEyesRef = useRef<HTMLDivElement>(null);
  const leftEyesClosedRef = useRef<HTMLDivElement>(null);
  const leftEyesHappyRef = useRef<HTMLDivElement>(null);
  const leftTailRef = useRef<HTMLDivElement>(null);
  const pencilRef = useRef<HTMLDivElement>(null);
  const rightSproutRef = useRef<HTMLDivElement>(null);
  const rightTailRef = useRef<HTMLDivElement>(null);

  if (!(enabled ?? showIllustrations)) return null;

  const isSuppressed = inspectorOpen || scratchpadOpen;

  const triggerCornerProp = (
    propId: 'tail-left' | 'pencil' | 'sprout-right' | 'tail-right',
    el: HTMLDivElement | null,
    e: React.MouseEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    const res = stepCocoProp(stateRef.current, propId, Date.now());
    if (!res.accepted) return;
    const bundle = buildCocoPropKeyframes(propId, res.stage, readLiveTransform(el));
    runCocoElementAnimation(el, bundle.primary, res.durationMs);
    if (propId === 'tail-left' || propId === 'pencil') {
      if (bundle.secondary) {
        runCocoElementAnimation(leftCatRef.current, bundle.secondary, res.durationMs);
      }
      if (bundle.tertiary) {
        runCocoElementAnimation(leftEyesRef.current, bundle.tertiary, res.durationMs);
      }
      // 每次切阶段时取消上一个表情层残留动画，确保闭眼与弯弯眯眯眼绝不叠加打架
      if (bundle.eyesClosed) {
        runCocoElementAnimation(leftEyesClosedRef.current, bundle.eyesClosed, res.durationMs);
      } else {
        leftEyesClosedRef.current?.getAnimations?.().forEach((a) => a.cancel());
      }
      if (bundle.eyesHappy) {
        runCocoElementAnimation(leftEyesHappyRef.current, bundle.eyesHappy, res.durationMs);
      } else {
        leftEyesHappyRef.current?.getAnimations?.().forEach((a) => a.cancel());
      }
      if (propId === 'pencil' && bundle.quaternary) {
        runCocoElementAnimation(leftTailRef.current, bundle.quaternary, res.durationMs);
      }
    }
    notifyCocoFeedback(propId, res.stage);
  };

  return (
    <div
      className={`reviewer-corner-decor pointer-events-none select-none hidden sm:block absolute inset-x-0 bottom-0 z-[11] transition-opacity duration-200 ${
        isSuppressed ? 'opacity-0' : isDark ? 'opacity-45' : 'opacity-65'
      }`}
    >
      <div className="w-full h-28 relative">
        {/* Bottom-Left Corner: grounded notebook (base) + seamless unbroken Coco (paws-anchored lean/squash + eyes + nested tail) + desk pencil */}
        <div
          className="coco-corner-stage absolute bottom-0 start-0 w-24 h-24 md:w-28 md:h-28"
          data-suppressed={isSuppressed ? 'true' : 'false'}
        >
          <div
            className="reviewer-corner-glyph reviewer-corner-glyph--left-base"
            data-accent={accentColor}
            aria-hidden="true"
          />
          <div
            ref={leftCatRef}
            className="coco-prop-motion coco-prop-motion--left-cat"
            aria-hidden="true"
          >
            <div
              className="reviewer-corner-glyph reviewer-corner-glyph--left-cat"
              data-accent={accentColor}
            />
            <div
              ref={leftEyesRef}
              className="coco-prop-motion coco-prop-motion--left-eyes"
              aria-hidden="true"
            >
              <div
                className="reviewer-corner-glyph reviewer-corner-glyph--left-eyes"
                data-accent={accentColor}
              />
            </div>
            <div
              ref={leftEyesClosedRef}
              className="coco-prop-motion coco-prop-motion--left-eyes-closed"
              aria-hidden="true"
            >
              <div
                className="reviewer-corner-glyph reviewer-corner-glyph--left-eyes-closed"
                data-accent={accentColor}
              />
            </div>
            <div
              ref={leftEyesHappyRef}
              className="coco-prop-motion coco-prop-motion--left-eyes-happy"
              aria-hidden="true"
            >
              <div
                className="reviewer-corner-glyph reviewer-corner-glyph--left-eyes-happy"
                data-accent={accentColor}
              />
            </div>
            <div
              ref={leftTailRef}
              className="coco-prop-motion coco-prop-motion--left-tail"
              aria-hidden="true"
            >
              <div
                className="reviewer-corner-glyph reviewer-corner-glyph--left-tail"
                data-accent={accentColor}
              />
            </div>
          </div>
          <div
            ref={pencilRef}
            className="coco-prop-motion coco-prop-motion--left-pencil"
            aria-hidden="true"
          >
            <div
              className="reviewer-corner-glyph reviewer-corner-glyph--left-pencil"
              data-accent={accentColor}
            />
          </div>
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
                onClick={(e) => triggerCornerProp('tail-left', leftTailRef.current, e)}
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
                onClick={(e) => triggerCornerProp('pencil', pencilRef.current, e)}
                className="coco-hotspot coco-hotspot--corner-left-pencil"
              />
            </>
          )}
        </div>

        {/* Bottom-Right Corner: 3-book stack (base) + peeking top sprout + hiding fluffy tail behind books */}
        <div
          className="coco-corner-stage absolute bottom-0 end-0 w-24 h-24 md:w-28 md:h-28"
          data-suppressed={isSuppressed ? 'true' : 'false'}
        >
          <div
            className="reviewer-corner-glyph reviewer-corner-glyph--right-base"
            data-accent={accentColor}
            aria-hidden="true"
          />
          <div
            ref={rightSproutRef}
            className="coco-prop-motion coco-prop-motion--right-sprout"
            aria-hidden="true"
          >
            <div
              className="reviewer-corner-glyph reviewer-corner-glyph--right-sprout"
              data-accent={accentColor}
            />
          </div>
          <div className="coco-tail-right-clip" aria-hidden="true">
            <div
              ref={rightTailRef}
              className="coco-prop-motion coco-prop-motion--right-tail"
            >
              <div
                className="reviewer-corner-glyph reviewer-corner-glyph--right-tail"
                data-accent={accentColor}
              />
            </div>
          </div>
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
                onClick={(e) => triggerCornerProp('sprout-right', rightSproutRef.current, e)}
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
                onClick={(e) => triggerCornerProp('tail-right', rightTailRef.current, e)}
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
 * 当 `animated` 为 true 时拆分主体层与两组手绘星光层，点击通过 WAAPI 丝滑重播欢呼与星光脉冲，不闪屏不重建 DOM。
 */
export const CelebrationIllustration: React.FC<CelebrationIllustrationProps> = ({
  accentColor,
  enabled,
  animated = false,
}) => {
  const { showIllustrations } = useAppStore();
  const stateRef = useRef(createCocoPropState());
  const heroMotionRef = useRef<HTMLSpanElement>(null);
  const starsAMotionRef = useRef<HTMLSpanElement>(null);
  const starsBMotionRef = useRef<HTMLSpanElement>(null);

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
    const heroEl = heroMotionRef.current;
    const bundle = buildCocoPropKeyframes('celebration', res.stage, readLiveTransform(heroEl));
    runCocoElementAnimation(heroEl, bundle.primary, res.durationMs);
    if (bundle.secondary) {
      runCocoElementAnimation(starsAMotionRef.current, bundle.secondary, res.durationMs);
      runCocoElementAnimation(starsBMotionRef.current, bundle.secondary, Math.round(res.durationMs * 1.12));
    }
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
        <span className="block relative w-full h-full" aria-hidden="true">
          <span
            ref={heroMotionRef}
            className="coco-prop-motion coco-prop-motion--celebration-hero"
          >
            <span
              className="block celebration-illustration-glyph celebration-illustration-glyph--hero absolute inset-0"
              data-accent={accentColor}
            />
          </span>
          <span
            ref={starsAMotionRef}
            className="coco-prop-motion coco-prop-motion--celebration-stars"
          >
            <span
              className="block celebration-illustration-glyph celebration-illustration-glyph--stars-a absolute inset-0"
              data-accent={accentColor}
            />
          </span>
          <span
            ref={starsBMotionRef}
            className="coco-prop-motion coco-prop-motion--celebration-stars"
          >
            <span
              className="block celebration-illustration-glyph celebration-illustration-glyph--stars-b absolute inset-0"
              data-accent={accentColor}
            />
          </span>
        </span>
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
