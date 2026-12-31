/**
 * Coco 伴读插画分物件物理微交互引擎（纯逻辑 + Web Animations API，SSR 安全，可独立单测）。
 *
 * 工程与手感原则：
 * - 真·物理连续曲线：所有物件动效通过阻尼谐振 / 连续插值采样 24–36 帧 GPU `transform: translate3d(...)`
 *   关键帧，交由 Web Animations API 在合成线程以原生 60/120Hz 渲染，彻底消除分段 CSS 关键帧停顿感；
 * - 零卡顿连点：绝不销毁重建 DOM 节点；快速连点按最小可视节拍推进 1 → 2 → 3 阶段，
 *   并从当前实时 `transform` 衔接过渡，绝不反复卡死在第一帧；第 3 阶段完整剧情（如躲进书后、歪头偷看）
 *   受保护期守护，避免误触瞬间打断；
 * - 零外来粒子：全部动态基于原画单色手绘 Alpha 切层；
 * - 轻材质拟音：仅在开启复习反馈音效且非禅模式时，播放极轻的翻页纸声、木质轻叩或瓷杯泛音。
 */

export type CocoPropId =
  | 'hourglass'
  | 'book'
  | 'sprout'
  | 'tea'
  | 'tail-left'
  | 'pencil'
  | 'tail-right'
  | 'sprout-right'
  | 'celebration';

export type CocoPropStage = 1 | 2 | 3;

/** 同一物件两次有效触发的最小可视节拍，防止狂点时动画永远停在 0% 第一帧 */
export const COCO_PROP_MIN_BEAT_MS = 300;
/** 第 3 阶段长剧情（躲书后 / 歪头偷看）的保护窗口，确保核心彩蛋动作不被下一次误点瞬间打断 */
export const COCO_PROP_STAGE3_GUARD_MS = 950;
export const COCO_PROP_STREAK_WINDOW_MS = 3800;
/** 首页 Coco 连续翻书满 3 秒触发转圈晕眼彩蛋 */
export const COCO_BOOK_DIZZY_THRESHOLD_MS = 3000;
/** Coco 晕眼转圈持续时间（结束后恢复清醒常态） */
export const COCO_BOOK_DIZZY_DURATION_MS = 3200;

export function shouldTriggerBookDizzy(flipStartedAtMs: number | null, nowMs: number): boolean {
  return flipStartedAtMs !== null && nowMs - flipStartedAtMs >= COCO_BOOK_DIZZY_THRESHOLD_MS;
}

export const COCO_PROP_STAGE_DURATIONS_MS: Record<CocoPropId, Record<CocoPropStage, number>> = {
  hourglass: { 1: 620, 2: 720, 3: 820 },
  book: { 1: 660, 2: 960, 3: 1080 },
  sprout: { 1: 720, 2: 580, 3: 840 },
  tea: { 1: 1120, 2: 1220, 3: 1580 },
  'tail-left': { 1: 920, 2: 1160, 3: 2100 },
  pencil: { 1: 620, 2: 720, 3: 1180 },
  'tail-right': { 1: 820, 2: 720, 3: 2400 },
  'sprout-right': { 1: 620, 2: 780, 3: 2050 },
  celebration: { 1: 860, 2: 720, 3: 1120 },
};

export interface CocoPropEntry {
  lastTriggeredMs: number;
  stage: CocoPropStage;
}

export interface CocoPropState {
  entries: Partial<Record<CocoPropId, CocoPropEntry>>;
}

export interface CocoPropStepResult {
  accepted: boolean;
  stage: CocoPropStage;
  durationMs: number;
}

export function createCocoPropState(): CocoPropState {
  return { entries: {} };
}

export function getCocoPropDurationMs(propId: CocoPropId, stage: CocoPropStage): number {
  return COCO_PROP_STAGE_DURATIONS_MS[propId][stage];
}

function getMinGuardMs(propId: CocoPropId, prevStage: CocoPropStage): number {
  if (prevStage === 3 && (propId === 'tail-right' || propId === 'sprout-right' || propId === 'tail-left')) {
    return COCO_PROP_STAGE3_GUARD_MS;
  }
  return COCO_PROP_MIN_BEAT_MS;
}

/**
 * 推进指定物件的一次点击：
 * - 处于最小可视节拍内直接忽略（保留当前丝滑过渡，防止卡第一帧）；
 * - 3.8s 连点窗口内按 1 → 2 → 3 → 1 演进，超时归回阶段 1。
 */
export function stepCocoProp(
  state: CocoPropState,
  propId: CocoPropId,
  nowMs: number
): CocoPropStepResult {
  const prev = state.entries[propId];
  if (prev && prev.lastTriggeredMs > 0) {
    const elapsed = nowMs - prev.lastTriggeredMs;
    if (elapsed < getMinGuardMs(propId, prev.stage)) {
      return {
        accepted: false,
        stage: prev.stage,
        durationMs: getCocoPropDurationMs(propId, prev.stage),
      };
    }
  }

  const withinStreak =
    Boolean(prev) &&
    prev!.lastTriggeredMs > 0 &&
    nowMs - prev!.lastTriggeredMs <= COCO_PROP_STREAK_WINDOW_MS;

  const nextStage: CocoPropStage = withinStreak
    ? ((prev!.stage === 3 ? 1 : prev!.stage + 1) as CocoPropStage)
    : 1;

  state.entries[propId] = {
    lastTriggeredMs: nowMs,
    stage: nextStage,
  };

  return {
    accepted: true,
    stage: nextStage,
    durationMs: getCocoPropDurationMs(propId, nextStage),
  };
}

// ============================================================================
// High-FPS Continuous Physics Keyframe Samplers (60/120Hz Compositor Thread)
// ============================================================================

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

const easeInOutSine = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t));

const easeOutCubic = (t: number): number => {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
};

const easeInOutCubic = (t: number): number => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/** 平滑阻尼正弦波：t∈[0,1] 起点和终点精确归零，零速度突变 */
function dampedWave(t: number, cycles: number, decay: number): number {
  const env = Math.sin(Math.PI * t) * Math.exp(-decay * t);
  return Math.sin(2 * Math.PI * cycles * t) * env;
}

function fmt(n: number): string {
  return Number(n.toFixed(3)).toString();
}

function tf(tx = 0, ty = 0, rot = 0, sx = 1, sy = 1, skewX = 0): string {
  const parts = [`translate3d(${fmt(tx)}px, ${fmt(ty)}px, 0)`];
  if (rot !== 0) parts.push(`rotate(${fmt(rot)}deg)`);
  if (skewX !== 0) parts.push(`skewX(${fmt(skewX)}deg)`);
  if (sx !== 1 || sy !== 1) parts.push(`scale(${fmt(sx)}, ${fmt(sy)})`);
  return parts.join(' ');
}

function sampleFrames(
  steps: number,
  evalFrame: (t: number) => Keyframe,
  fromTransform?: string | null
): Keyframe[] {
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const kf = evalFrame(t);
    kf.offset = Number(t.toFixed(4));
    frames.push(kf);
  }
  // 若从半途打断衔接，用实时 transform 替代第 0 帧，避免瞬间跳回 0°
  if (fromTransform && fromTransform !== 'none' && frames.length > 1) {
    frames[0] = { ...frames[0], transform: fromTransform };
  }
  return frames;
}

export interface CocoPropKeyframeBundle {
  primary: Keyframe[];
  /** 联动副图层（如喝茶猫星点、左下角 Coco 头部歪头/蹭蹭/打盹） */
  secondary?: Keyframe[];
  /** 联动第三图层（如左下角 Coco 睁眼瞳孔视线追踪与显隐） */
  tertiary?: Keyframe[];
  /** 联动闭眼眼睑图层（轻眨眼与打盹小鸡啄米，无缝淡切绝不无眼） */
  eyesClosed?: Keyframe[];
  /** 联动弯弯眯眯眼图层（首页喝茶猫同款 ◠ ◠ 呆萌享受表情） */
  eyesHappy?: Keyframe[];
  /** 联动第四图层（如拨动铅笔时左下角尾巴的微动呼应） */
  quaternary?: Keyframe[];
}

/**
 * 为指定物件和阶段生成连续物理采样的 WAAPI 关键帧（全部以 `easing: 'linear'` 在合成线程丝滑插值）。
 */
export function buildCocoPropKeyframes(
  propId: CocoPropId,
  stage: CocoPropStage,
  fromTransform?: string | null
): CocoPropKeyframeBundle {
  if (propId === 'hourglass') {
    if (stage === 1) {
      return {
        primary: sampleFrames(
          28,
          (t) => {
            const lift = -4.5 * Math.sin(Math.PI * t);
            const rot = 180 * easeInOutCubic(t) + 6 * Math.sin(Math.PI * t) * Math.exp(-3 * t);
            return { transform: tf(0, lift, rot) };
          },
          fromTransform
        ),
      };
    }
    if (stage === 2) {
      return {
        primary: sampleFrames(
          32,
          (t) => {
            const lift = t < 0.72 ? -5 * Math.sin((Math.PI * t) / 0.72) : 0;
            const baseRot = t < 0.72 ? -180 * easeInOutCubic(t / 0.72) : -180;
            const settle = t >= 0.68 ? dampedWave((t - 0.68) / 0.32, 1.5, 2.2) * 8 : 0;
            return { transform: tf(0, lift, baseRot + settle) };
          },
          fromTransform
        ),
      };
    }
    return {
      primary: sampleFrames(
        36,
        (t) => {
          const lift = -6.5 * Math.sin(Math.PI * t);
          const rot = 360 * easeInOutCubic(t) + (t > 0.75 ? dampedWave((t - 0.75) / 0.25, 1, 2) * 6 : 0);
          return { transform: tf(0, lift, rot) };
        },
        fromTransform
      ),
    };
  }

  if (propId === 'sprout') {
    if (stage === 1) {
      // 窗边微风：茎弯叶随（rotate + 柔韧 skewX）
      return {
        primary: sampleFrames(
          28,
          (t) => {
            const w = dampedWave(t, 1.35, 1.8);
            return { transform: tf(0, 0, -9.5 * w, 1, 1, -5.5 * w) };
          },
          fromTransform
        ),
      };
    }
    if (stage === 2) {
      // 抖落露珠：高频轻盈弹性微颤
      return {
        primary: sampleFrames(
          28,
          (t) => {
            const w = dampedWave(t, 2.6, 2.1);
            const bounce = Math.sin(Math.PI * t) * 0.04;
            return { transform: tf(0, 0, -7.5 * w, 1 - bounce * 0.5, 1 + bounce, -3 * w) };
          },
          fromTransform
        ),
      };
    }
    // 阶段 3：舒展长大（目标落稳到 scale 1.13, 1.18，配合持久 class 保持）
    return {
      primary: sampleFrames(
        30,
        (t) => {
          const grow = easeOutCubic(t);
          const dip = -0.1 * Math.sin(Math.PI * clamp01(t / 0.35)) * (t < 0.35 ? 1 : 0);
          const over = 0.06 * Math.sin(Math.PI * clamp01((t - 0.25) / 0.55)) * (t > 0.25 && t < 0.8 ? 1 : 0);
          const sx = 1 + 0.13 * grow - dip * 0.4 + over * 0.5;
          const sy = 1 + 0.18 * grow + dip + over;
          const rot = dampedWave(t, 1.2, 2.4) * 5;
          return { transform: tf(0, 0, rot, sx, sy) };
        },
        fromTransform
      ),
    };
  }

  if (propId === 'sprout-right') {
    if (stage === 1) {
      // 书顶嫩芽第 1 下：礼貌点头致意
      return {
        primary: sampleFrames(
          26,
          (t) => {
            const nod = Math.sin(Math.PI * t);
            const dip = t < 0.45 ? Math.sin((Math.PI * t) / 0.45) : -0.45 * Math.sin((Math.PI * (t - 0.45)) / 0.55);
            const sx = 1 + 0.055 * dip;
            const sy = 1 - 0.1 * dip;
            const rot = -5.5 * nod * Math.cos(Math.PI * t * 0.8);
            return { transform: tf(0, 0, rot, sx, sy) };
          },
          fromTransform
        ),
      };
    }
    if (stage === 2) {
      // 书顶嫩芽第 2 下：不倒翁弹性双摆
      return {
        primary: sampleFrames(
          30,
          (t) => {
            const w = dampedWave(t, 1.75, 1.6);
            return { transform: tf(0, 0, -13 * w, 1, 1 + 0.03 * Math.abs(w)) };
          },
          fromTransform
        ),
      };
    }
    // 书顶嫩芽第 3 下：向左歪头停留偷看卡片，点一下头再慢慢直起身
    return {
      primary: sampleFrames(
        40,
        (t) => {
          let lean = 0;
          if (t < 0.2) {
            lean = easeInOutCubic(t / 0.2);
          } else if (t < 0.76) {
            // 停留期间带一个好奇的小点头
            const peekNod = Math.sin(Math.PI * clamp01((t - 0.38) / 0.22));
            lean = 1 + 0.16 * peekNod;
          } else {
            lean = 1 - easeInOutCubic((t - 0.76) / 0.24);
          }
          const rot = -18.5 * lean;
          const tx = -1.4 * lean;
          const sy = 1 + 0.06 * Math.min(1, lean);
          return { transform: tf(tx, 0, rot, 1 + 0.03 * Math.min(1, lean), sy) };
        },
        fromTransform
      ),
    };
  }

  if (propId === 'tail-left') {
    // 辅助：平滑表情切换窗口 [start, end] 的权重 ∈ [0, 1]，确保全程总有清晰眼睛
    const exprWindow = (t: number, start: number, end: number, fade = 0.035): number => {
      if (t <= start || t >= end) return 0;
      if (t < start + fade) return easeInOutSine((t - start) / fade);
      if (t > end - fade) return easeInOutSine((end - t) / fade);
      return 1;
    };

    if (stage === 1) {
      // 第 1 下 · 呆萌歪头杀「嗯？」：大角度可爱歪头停留半拍 + 自然轻眨 + 尾巴小问号轻勾
      const gazeAt = (t: number) => {
        const look = Math.sin(Math.PI * easeInOutSine(t));
        return { tx: 1.0 * look, ty: -0.45 * look };
      };
      return {
        primary: sampleFrames(
          32,
          (t) => {
            const env = Math.sin(Math.PI * t);
            const arc = Math.sin(Math.PI * easeInOutSine(t));
            const rot = -10.5 * arc + 2.4 * Math.sin(t * Math.PI * 2.4) * env * Math.exp(-1.6 * t);
            const tipLag = -5.0 * Math.sin(Math.PI * clamp01((t - 0.07) / 0.93)) * (t > 0.07 ? 1 : 0);
            return { transform: tf(0, 0, rot, 1 - 0.015 * arc, 1 + 0.04 * arc, tipLag) };
          },
          fromTransform
        ),
        secondary: sampleFrames(36, (t) => {
          // 以猫爪为锚点的整体柔韧歪身歪头（skewX + 微幅 rotate），爪子死死贴稳笔记本、头身永不断开
          let tilt = 0;
          if (t < 0.24) {
            tilt = easeOutCubic(t / 0.24);
          } else if (t < 0.68) {
            tilt = 1 + 0.05 * Math.sin(Math.PI * ((t - 0.24) / 0.44));
          } else {
            const u = (t - 0.68) / 0.32;
            tilt = 1 - easeInOutCubic(u) - 0.08 * Math.sin(Math.PI * u);
          }
          return { transform: tf(0, 0, 1.8 * tilt, 1 + 0.012 * tilt, 1 - 0.012 * tilt, -6.8 * tilt) };
        }),
        tertiary: sampleFrames(36, (t) => {
          const { tx, ty } = gazeAt(t);
          const c = exprWindow(t, 0.22, 0.38, 0.03);
          return { transform: tf(tx, ty), opacity: Number((1 - c).toFixed(3)) };
        }),
        eyesClosed: sampleFrames(36, (t) => {
          const { tx, ty } = gazeAt(t);
          const c = exprWindow(t, 0.22, 0.38, 0.03);
          return { transform: tf(tx, ty), opacity: Number(c.toFixed(3)) };
        }),
      };
    }
    if (stage === 2) {
      // 第 2 下 · 被摸头享受：弯弯眯眯眼（◠ ◠）+ 爪子稳坐笔记本、整只猫软软压低左右蹭蹭 + 尾巴开心双扫
      return {
        primary: sampleFrames(
          36,
          (t) => {
            const env = Math.sin(Math.PI * t);
            const decay = Math.exp(-1.25 * t) * env;
            const rot = -13 * Math.sin(t * Math.PI * 3.8) * decay;
            const tipLag = -6.0 * Math.sin(t * Math.PI * 3.8 - 0.5) * decay;
            return { transform: tf(0, 0, rot, 1, 1 + 0.04 * Math.abs(rot) / 13, tipLag) };
          },
          fromTransform
        ),
        secondary: sampleFrames(36, (t) => {
          // 整只猫像被摸头一样软绵绵压低（squash）并左右轻蹭（skewX），爪子零悬空
          const env = Math.sin(Math.PI * t);
          const squash = Math.pow(env, 0.8);
          const nuzzle = Math.sin(t * Math.PI * 2.4) * env * 5.6;
          return { transform: tf(0, 0, 0, 1 + 0.045 * squash, 1 - 0.075 * squash, nuzzle) };
        }),
        tertiary: sampleFrames(40, (t) => {
          const h = exprWindow(t, 0.1, 0.78, 0.045);
          return { transform: tf(0, 0), opacity: Number((1 - h).toFixed(3)) };
        }),
        eyesHappy: sampleFrames(40, (t) => {
          // 弯弯眯眯眼清晰展示约 700ms，配合呆萌倒 V 小嘴反差感十足
          const h = exprWindow(t, 0.1, 0.78, 0.045);
          return { transform: tf(0, 0.3 * h), opacity: Number(h.toFixed(3)) };
        }),
      };
    }
    // 第 3 下 · 陪读犯困「小鸡啄米 → 啪！猛地惊醒坐直」呆萌彩蛋（全程以爪为底盘弹性压缩/挺直，绝不离地断头）
    return {
      primary: sampleFrames(
        52,
        (t) => {
          let rot = 0;
          let tipLag = 0;
          if (t < 0.52) {
            // 打盹时尾巴无精打采往外垂一点
            const droop = easeInOutSine(Math.min(1, t / 0.24));
            const sway = Math.sin(t * Math.PI * 3) * 1.4;
            rot = 5.5 * droop + sway;
            tipLag = 2.8 * droop;
          } else if (t < 0.64) {
            // 突然惊醒！尾巴「唰」地竖起猛翘
            const u = easeOutCubic((t - 0.52) / 0.12);
            rot = 5.5 * (1 - u) - 16.5 * u;
            tipLag = 2.8 * (1 - u) - 7.8 * u;
          } else if (t < 0.84) {
            // 惊醒后尾尖微颤停顿
            const u = (t - 0.64) / 0.2;
            const q = Math.sin(u * Math.PI * 4) * Math.exp(-2.2 * u);
            rot = -16.5 * (1 - 0.25 * u) + 2.4 * q;
            tipLag = -5.5 * (1 - 0.5 * u) + 3.0 * Math.sin(u * Math.PI * 4 - 0.5) * Math.exp(-2.2 * u);
          } else {
            // 装作若无其事慢慢收回
            const u = easeInOutCubic((t - 0.84) / 0.16);
            rot = -12.4 * (1 - u);
            tipLag = -2.75 * (1 - u);
          }
          const stretch = Math.min(1, Math.abs(rot) / 16.5);
          return { transform: tf(0, 0, rot, 1 - 0.025 * stretch, 1 + 0.04 * stretch, tipLag) };
        },
        fromTransform
      ),
      secondary: sampleFrames(56, (t) => {
        // 0..0.52 犯困小鸡啄米压低两次 → 0.52..0.64 猛地惊醒挺直腰板（stretch） → 0.64..1.0 心虚轻晃坐稳
        let sx = 1;
        let sy = 1;
        let skewX = 0;
        if (t < 0.24) {
          const u = easeInOutSine(t / 0.24);
          sx = 1 + 0.04 * u;
          sy = 1 - 0.075 * u;
          skewX = -3.8 * u;
        } else if (t < 0.36) {
          const u = easeInOutSine((t - 0.24) / 0.12);
          sx = 1.04 - 0.02 * u;
          sy = 0.925 + 0.035 * u;
          skewX = -3.8 + 1.6 * u;
        } else if (t < 0.52) {
          const u = easeInOutSine((t - 0.36) / 0.16);
          sx = 1.02 + 0.045 * u;
          sy = 0.96 - 0.07 * u;
          skewX = -2.2 - 3.2 * u;
        } else if (t < 0.63) {
          // 「啪！」突然惊醒，猛地挺直身板，爪子仍稳稳踩在笔记本上
          const u = easeOutCubic((t - 0.52) / 0.11);
          sx = 1.065 * (1 - u) + 0.955 * u;
          sy = 0.89 * (1 - u) + 1.075 * u;
          skewX = -5.4 * (1 - u) + 3.4 * u;
        } else if (t < 0.84) {
          // 心虚地左看右看微晃一下，缓缓恢复端正坐姿
          const u = (t - 0.63) / 0.21;
          const ease = easeInOutSine(u);
          sx = 0.955 + 0.045 * ease;
          sy = 1.075 - 0.075 * ease;
          skewX = 3.4 * (1 - ease) + 2.4 * Math.sin(u * Math.PI * 2) * (1 - u);
        } else {
          const u = (t - 0.84) / 0.16;
          skewX = -0.9 * Math.sin(Math.PI * u) * (1 - u);
        }
        return { transform: tf(0, 0, 0, sx, sy, skewX) };
      }),
      tertiary: sampleFrames(56, (t) => {
        // 打盹阶段闭眼，0.52 惊醒瞬间切回清晰大圆豆豆眼
        const sleepy = exprWindow(t, 0.05, 0.54, 0.035);
        const lookAround = t > 0.62 && t < 0.86 ? Math.sin(((t - 0.62) / 0.24) * Math.PI * 2) * 1.4 : 0;
        return { transform: tf(lookAround, 0), opacity: Number((1 - sleepy).toFixed(3)) };
      }),
      eyesClosed: sampleFrames(56, (t) => {
        const sleepy = exprWindow(t, 0.05, 0.54, 0.035);
        return { transform: tf(0, 0.35 * sleepy), opacity: Number(sleepy.toFixed(3)) };
      }),
    };
  }

  if (propId === 'tail-right') {
    if (stage === 1) {
      // 书后大毛尾第 1 下：先轻翘一探，再带尾尖延迟（skewX）的慵懒猫咪弧线轻甩
      return {
        primary: sampleFrames(
          32,
          (t) => {
            const env = Math.sin(Math.PI * t);
            const lift = -2.4 * Math.pow(env, 0.85);
            // 主干摆动与尾尖柔韧延迟（相位错开 0.45 rad，摆脱硬纸板感）
            const decay = Math.exp(-1.7 * t) * Math.sin(Math.PI * t);
            const rot = -3.2 * Math.sin(Math.PI * Math.min(1, t / 0.22)) + 10.5 * Math.sin(t * Math.PI * 2.4) * decay;
            const tipLag = 5.2 * Math.sin(t * Math.PI * 2.4 - 0.48) * decay;
            const stretch = 0.03 * env;
            return { transform: tf(0, lift, rot, 1 - stretch * 0.35, 1 + stretch, tipLag) };
          },
          fromTransform
        ),
      };
    }
    if (stage === 2) {
      // 书后大毛尾第 2 下：被挠到痒处——毛茸茸一蓬、利落两连轻抖再柔顺落定
      return {
        primary: sampleFrames(
          32,
          (t) => {
            const env = Math.sin(Math.PI * t);
            const puff = 0.085 * Math.pow(env, 0.75);
            const decay = Math.exp(-1.9 * t) * env;
            const quiver = Math.sin(t * Math.PI * 4.4) * decay * 9.2;
            const tipLag = Math.sin(t * Math.PI * 4.4 - 0.55) * decay * 5.8;
            return {
              transform: tf(
                0,
                -2.6 * env,
                quiver,
                1 + puff,
                1 + puff * 0.4,
                tipLag
              ),
            };
          },
          fromTransform
        ),
      };
    }
    // 书后大毛尾第 3 下：受惊一颤 → 哧溜藏进书后 → 偷偷探出毛尖试探晃两下 → 确认安全悠哉滑回
    return {
      primary: sampleFrames(
        52,
        (t) => {
          let ty = 0;
          let tx = 0;
          let rot = 0;
          let sx = 1;
          let sy = 1;
          let skewX = 0;
          if (t < 0.09) {
            // 受惊一瞬微蓬翘起
            const u = easeOutCubic(t / 0.09);
            ty = -3.2 * u;
            rot = 6.5 * u;
            sx = 1 + 0.06 * u;
            sy = 1 + 0.03 * u;
            skewX = 3.2 * u;
          } else if (t < 0.25) {
            // 顺书堆轮廓哧溜滑下去躲起来
            const u = easeInOutCubic((t - 0.09) / 0.16);
            ty = -3.2 * (1 - u) + 66 * u;
            tx = -4 * u;
            rot = 6.5 * (1 - u) - 8 * u;
            sx = 1 + 0.06 * (1 - u);
            sy = 1 + 0.03 * (1 - u);
            skewX = 3.2 * (1 - u) - 4 * u;
          } else if (t < 0.43) {
            // 完全藏在书后，安静停片刻
            ty = 66;
            tx = -4;
            rot = -8;
            skewX = -4;
          } else if (t < 0.54) {
            // 小心翼翼探出半截毛尖偷看
            const u = easeOutCubic((t - 0.43) / 0.11);
            ty = 66 - 38 * u;
            tx = -4 * (1 - u * 0.6);
            rot = -8 + 11 * u;
            skewX = -4 + 6.5 * u;
          } else if (t < 0.65) {
            // 探头时好奇轻晃一下确认安全
            const u = (t - 0.54) / 0.11;
            const w = Math.sin(u * Math.PI * 2);
            ty = 28 - 2 * Math.sin(u * Math.PI);
            tx = -1.6;
            rot = 3 + 4.5 * w;
            skewX = 2.5 + 3.5 * Math.sin(u * Math.PI * 2 - 0.45);
          } else if (t < 0.85) {
            // 确认没人抓，悠哉滑回原位并带一点轻盈过冲
            const u = easeInOutCubic((t - 0.65) / 0.2);
            const overshoot = Math.sin(Math.PI * u);
            ty = 28 * (1 - u) - 2.2 * overshoot;
            tx = -1.6 * (1 - u);
            rot = 3 * (1 - u) + 4.5 * overshoot;
            skewX = 2.5 * (1 - u) + 2.8 * overshoot;
          } else {
            // 优雅收尾微荡
            const u = (t - 0.85) / 0.15;
            const w = dampedWave(u, 1.1, 2.4);
            rot = 3.6 * w;
            skewX = 2.4 * Math.sin(u * Math.PI * 2.2 - 0.4) * Math.exp(-2.4 * u) * Math.sin(Math.PI * u);
          }
          return { transform: tf(tx, ty, rot, sx, sy, skewX) };
        },
        fromTransform
      ),
    };
  }

  if (propId === 'pencil') {
    // 拨动铅笔时的场景联动：Coco 闻声低头瞄向铅笔 + 瞳孔追看并清晰闭眼轻眨
    const makePencilGlanceHead = (holdEnd: number, leanDeg: number) =>
      sampleFrames(30, (t) => {
        let p = 0;
        if (t < 0.22) {
          p = easeOutCubic(t / 0.22);
        } else if (t < holdEnd) {
          p = 1;
        } else {
          p = 1 - easeInOutCubic((t - holdEnd) / (1 - holdEnd));
        }
        // 爪子稳坐笔记本，整只猫顺着铅笔方向微倾并轻低身看过去
        return { transform: tf(0, 0, 0, 1 + 0.015 * p, 1 - 0.025 * p, leanDeg * 0.7 * p) };
      });

    const pencilClosedWeight = (t: number, blinkStart: number, blinkEnd: number): number => {
      const fade = 0.03;
      if (t <= blinkStart || t >= blinkEnd) return 0;
      if (t < blinkStart + fade) return easeInOutSine((t - blinkStart) / fade);
      if (t > blinkEnd - fade) return easeInOutSine((blinkEnd - t) / fade);
      return 1;
    };

    const makePencilEyesPair = (holdEnd: number, blinkStart: number) => {
      const blinkEnd = blinkStart + 0.16;
      const gaze = (t: number) => {
        let p = 0;
        if (t < 0.18) {
          p = easeOutCubic(t / 0.18);
        } else if (t < holdEnd) {
          p = 1;
        } else {
          p = 1 - easeInOutCubic((t - holdEnd) / (1 - holdEnd));
        }
        return { tx: -1.8 * p, ty: 1.4 * p };
      };
      return {
        tertiary: sampleFrames(36, (t) => {
          const { tx, ty } = gaze(t);
          const c = pencilClosedWeight(t, blinkStart, blinkEnd);
          return { transform: tf(tx, ty), opacity: Number((1 - c).toFixed(3)) };
        }),
        eyesClosed: sampleFrames(36, (t) => {
          const { tx, ty } = gaze(t);
          const c = pencilClosedWeight(t, blinkStart, blinkEnd);
          return { transform: tf(tx, ty), opacity: Number(c.toFixed(3)) };
        }),
      };
    };

    if (stage === 1) {
      // 铅笔第 1 下：顺着斜轴在桌上轻滚来回，Coco 好奇瞄一眼
      return {
        primary: sampleFrames(
          26,
          (t) => {
            const w = dampedWave(t, 1.15, 1.8);
            return { transform: tf(3.8 * w, 1.5 * w, 3 * w) };
          },
          fromTransform
        ),
        secondary: makePencilGlanceHead(0.58, 4.2),
        ...makePencilEyesPair(0.58, 0.56),
      };
    }
    if (stage === 2) {
      // 铅笔第 2 下：思考时轻敲桌面两下，Coco 跟着节奏微点头并轻抖尾尖
      return {
        primary: sampleFrames(
          28,
          (t) => {
            const beat = (u: number) => Math.sin(Math.PI * clamp01(u));
            const tap1 = t < 0.46 ? beat(t / 0.46) : 0;
            const tap2 = t >= 0.46 && t < 0.9 ? beat((t - 0.46) / 0.44) * 0.82 : 0;
            const lift = tap1 + tap2;
            return { transform: tf(0, -2.4 * lift, -6.2 * lift) };
          },
          fromTransform
        ),
        secondary: makePencilGlanceHead(0.64, 5.2),
        ...makePencilEyesPair(0.64, 0.6),
        quaternary: sampleFrames(26, (t) => {
          const w = dampedWave(t, 1.2, 2.0);
          return { transform: tf(0, 0, -5.5 * w, 1, 1, -2.6 * w) };
        }),
      };
    }
    // 铅笔第 3 下：轻拨滑远一点，停顿半拍后慢慢滚回原位，Coco 全程目送
    return {
      primary: sampleFrames(
        34,
        (t) => {
          let p = 0;
          if (t < 0.26) {
            p = easeOutCubic(t / 0.26);
          } else if (t < 0.54) {
            p = 1;
          } else {
            p = 1 - easeInOutCubic((t - 0.54) / 0.46);
          }
          return { transform: tf(7 * p, 2.8 * p, 5.2 * p) };
        },
        fromTransform
      ),
      secondary: makePencilGlanceHead(0.7, 6.0),
      ...makePencilEyesPair(0.7, 0.64),
      quaternary: sampleFrames(30, (t) => {
        const w = dampedWave(t, 1.35, 1.8);
        return { transform: tf(0, 0, -6.8 * w, 1, 1, -3.2 * w) };
      }),
    };
  }

  if (propId === 'tea') {
    // 原画手绘茶气柔和浮升 + 第 2/3 阶段原画星点呼吸闪烁
    const reach = stage === 3 ? -8 : stage === 2 ? -6.5 : -5;
    const primary = sampleFrames(
      30,
      (t) => {
        const rise = easeInOutSine(t);
        const sway = Math.sin(2 * Math.PI * (stage === 3 ? 1.5 : 1) * t) * (stage === 3 ? 1.4 : 0.8);
        const ty = reach * Math.sin(Math.PI * t);
        const sx = 1 + 0.04 * Math.sin(Math.PI * t);
        const sy = 1 + 0.1 * Math.sin(Math.PI * t);
        const opacity = 0.55 + 0.45 * Math.sin(Math.PI * rise);
        return { transform: tf(sway, ty, 0, sx, sy), opacity: Number(opacity.toFixed(3)) };
      },
      fromTransform
    );

    const secondary =
      stage >= 2
        ? sampleFrames(28, (t) => {
            const cycles = stage === 3 ? 2 : 1;
            const pulse = Math.sin(2 * Math.PI * cycles * t);
            const scale = 1 + 0.065 * pulse;
            const opacity = 0.72 + 0.28 * pulse;
            return { transform: tf(0, 0, 0, scale, scale), opacity: Number(opacity.toFixed(3)) };
          })
        : undefined;

    return { primary, secondary };
  }

  if (propId === 'celebration') {
    // 庆祝猫点击丝滑重播：连续物理起跳欢呼，绝不闪现 opacity:0
    const hopHeight = stage === 2 ? -10 : -8.5;
    const primary = sampleFrames(
      30,
      (t) => {
        const y =
          t < 0.16
            ? 2.2 * Math.sin((Math.PI * t) / 0.16)
            : hopHeight * Math.sin(Math.PI * clamp01((t - 0.16) / 0.54)) * Math.exp(-1.2 * Math.max(0, t - 0.16));
        const rot = dampedWave(t, 1.5, 2.0) * 3.5;
        const squash = t < 0.16 ? 0.04 * Math.sin((Math.PI * t) / 0.16) : -0.03 * Math.sin(Math.PI * clamp01((t - 0.16) / 0.5));
        return { transform: tf(0, y, rot, 1 + squash, 1 - squash) };
      },
      fromTransform
    );
    const secondary = sampleFrames(28, (t) => {
      const cycles = stage === 3 ? 2 : 1;
      const pulse = Math.sin(Math.PI * cycles * t);
      return {
        transform: tf(0, 0, 0, 1 + 0.09 * pulse, 1 + 0.09 * pulse),
        opacity: Number((0.65 + 0.35 * Math.abs(pulse)).toFixed(3)),
      };
    });
    return { primary, secondary };
  }

  // book 由精灵图专用播放控制器驱动，这里保留安全兜底空帧
  return { primary: [{ transform: tf() }, { transform: tf() }] };
}

/**
 * 在目标 DOM 元素上以 Web Animations API 启动 GPU 合成动画，无缝承接半途打断的实时 transform。
 */
export function runCocoElementAnimation(
  el: HTMLElement | null,
  frames: Keyframe[],
  durationMs: number,
  onDone?: () => void
): Animation | null {
  if (!el || typeof el.animate !== 'function') return null;

  // 尊重系统减动画偏好：不播放空间位移动画
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return null;
  }

  // 取消该元素上正在进行的旧 WAAPI 动画
  const existing = typeof el.getAnimations === 'function' ? el.getAnimations() : [];
  existing.forEach((a) => a.cancel());

  el.style.willChange = 'transform';
  const anim = el.animate(frames, {
    duration: durationMs,
    easing: 'linear',
    fill: 'none',
  });

  const cleanup = () => {
    if (el) el.style.willChange = '';
    onDone?.();
  };
  anim.onfinish = cleanup;
  anim.oncancel = () => {
    if (el) el.style.willChange = '';
  };
  return anim;
}

/**
 * 读取元素当前的实时计算 transform（用于半途点击时丝滑衔接，避免回跳第一帧）。
 */
export function readLiveTransform(el: HTMLElement | null): string | null {
  if (!el || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return null;
  }
  const value = window.getComputedStyle(el).transform;
  return value && value !== 'none' ? value : null;
}

// ============================================================================
// Lightweight Tactile Material Audio (Optional, honors reviewFeedbackSound)
// ============================================================================

let cocoAudioCtx: AudioContext | null = null;

function getCocoAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!cocoAudioCtx) {
      cocoAudioCtx = new Ctx();
    }
    if (cocoAudioCtx.state === 'suspended') {
      void cocoAudioCtx.resume().catch(() => {});
    }
    return cocoAudioCtx;
  } catch {
    return null;
  }
}

function playSoftNoiseBurst(
  ctx: AudioContext,
  startAt: number,
  durationSec: number,
  filterFreq: number,
  q: number,
  peakGain: number
): void {
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x51a7;
  for (let i = 0; i < sampleCount; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const t = i / sampleCount;
    const env = Math.sin(Math.PI * t);
    data[i] = ((seed / 1073741823.5) - 1) * env;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, startAt);
  filter.Q.setValueAtTime(q, startAt);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + durationSec * 0.25);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(startAt);
  source.stop(startAt + durationSec + 0.01);
}

function playWoodTap(
  ctx: AudioContext,
  startAt: number,
  startFreq: number,
  peakGain = 0.025
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(startFreq, startAt);
  osc.frequency.exponentialRampToValueAtTime(startFreq * 0.48, startAt + 0.048);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.055);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + 0.06);
}

/**
 * 极轻量的材质拟音（纸页轻翻 / 木质轻叩 / 瓷杯轻温），按阶段微调声效节奏。
 */
export function playCocoPropSound(propId: CocoPropId, stage: CocoPropStage = 1): void {
  const ctx = getCocoAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    if (propId === 'book') {
      const count = stage;
      const gap = stage === 3 ? 0.13 : 0.22;
      for (let i = 0; i < count; i += 1) {
        playSoftNoiseBurst(ctx, now + i * gap, 0.08, 1800 + i * 160, 1.4, 0.022);
      }
      return;
    }

    if (propId === 'hourglass') {
      playWoodTap(ctx, now, 280, 0.024);
      if (stage >= 2) {
        playWoodTap(ctx, now + (stage === 3 ? 0.38 : 0.32), 240, 0.018);
      }
      return;
    }

    if (propId === 'pencil') {
      if (stage === 2) {
        playWoodTap(ctx, now, 380, 0.022);
        playWoodTap(ctx, now + 0.16, 410, 0.02);
      } else {
        playWoodTap(ctx, now, 340, 0.02);
      }
      return;
    }

    if (propId === 'tea') {
      const freqs = stage === 3 ? [659.25, 783.99] : [659.25];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + idx * 0.09;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.015, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.15);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.16);
      });
      return;
    }

    if (propId === 'celebration') {
      const freqs = stage === 3 ? [523.25, 659.25, 783.99] : [523.25, 783.99];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + idx * 0.055;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.022, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.15);
      });
      return;
    }

    playSoftNoiseBurst(ctx, now, 0.06, 2350 + stage * 180, 2.0, 0.012);
  } catch {
    // 忽略音频自动播放限制或无音频设备环境
  }
}

/**
 * 连续翻书触发晕眼时的轻柔卡通眩晕滑音（极低音量，仅在开启反馈音效且非禅模式时播放）。
 */
export function playCocoDizzySound(): void {
  const ctx = getCocoAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.42);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(11, now);
    lfoGain.gain.setValueAtTime(28, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.016, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + 0.48);
    lfo.stop(now + 0.48);
  } catch {
    // 忽略音频自动播放限制或无音频设备环境
  }
}
