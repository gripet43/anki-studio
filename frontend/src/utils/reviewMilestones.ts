/**
 * 复习进度条微里程碑纯逻辑引擎（零 DOM、100% SSR 安全，可独立单测）。
 *
 * 设计原则：
 * - 仅奖励“过程与推进”（真实完成数 / 本轮总卡片数），绝不奖励“连续选 Good 连击”或惩罚遗忘，
 *   防止诱导用户在忘记时虚点 Good 而污染 FSRS 调度算法；
 * - 小牌组自适应密度：< 8 张不插中间节点，8–11 张仅保留 50% 过半节点，>= 12 张完整呈现 25/50/75%；
 * - 会话单调去重：撤销（Cmd+Z）回退后节点状态如实回落，但同一会话内已庆祝过的节点再次跨过时
 *   安静点亮，不重复弹出微胶囊、音效或 Coco 动作。
 */

export type ReviewMilestonePercent = 25 | 50 | 75;
export type CocoProgressStage = 1 | 2 | 3 | 4;
export type CocoWalkerMode = 'idle' | 'walk' | 'sprint';

/** 答卡后小 Coco 沿进度条迈步/小跑前进的持续时长（毫秒） */
export const COCO_WALKER_STRIDE_MS = 580;

/**
 * 按当前完成百分比返回进度条小 Coco 的四阶段情绪进化：
 * 1 (0–24%): 起步 · 2 (25–49%): 热身 · 3 (50–74%): 稳步 · 4 (75–99%): 兴奋冲刺
 */
export function getCocoProgressStage(completedPct: number): CocoProgressStage {
  const safe = Number.isFinite(completedPct) ? completedPct : 0;
  if (safe >= 75) return 4;
  if (safe >= 50) return 3;
  if (safe >= 25) return 2;
  return 1;
}

/**
 * 决定进度条「走墙头小 Coco」当前播放的 6 帧手绘精灵模式：
 * - 思考卡片静候时：`idle`（稳稳站立、舒缓轻摆尾与偶尔眨眼，不打扰专注）；
 * - 评卡推进且进度 < 75%：`walk`（经典 6 帧猫步漫步前行）；
 * - 评卡推进且进度 >= 75%：`sprint`（弯弯眯眯眼 + 腾空小跑 + 极简风线星点冲刺）。
 */
export function resolveCocoWalkerMode(isMoving: boolean, completedPct: number): CocoWalkerMode {
  if (!isMoving) return 'idle';
  return getCocoProgressStage(completedPct) >= 4 ? 'sprint' : 'walk';
}

/** 仅显示 50% 过半节点的最小本轮卡片数 */
export const REVIEW_MILESTONE_HALFWAY_ONLY_MIN = 8;
/** 完整显示 25% / 50% / 75% 三个节点的最小本轮卡片数 */
export const REVIEW_MILESTONE_FULL_MIN = 12;
/** 静默微胶囊停留时长（毫秒） */
export const REVIEW_MILESTONE_WHISPER_MS = 2200;
/** 里程碑轻和弦相对单卡评分音的错峰延迟（毫秒） */
export const REVIEW_MILESTONE_SOUND_DELAY_MS = 220;

export interface ReviewMilestoneNodeState {
  percent: ReviewMilestonePercent;
  reached: boolean;
  targetCards: number;
  remainingCards: number;
}

export interface ReviewMilestoneEvaluationInput {
  completedCount: number;
  totalSessionCards: number;
  isSessionComplete: boolean;
  celebrated: ReadonlySet<ReviewMilestonePercent>;
}

export interface ReviewMilestoneSnapshot {
  milestones: ReviewMilestoneNodeState[];
  completedPct: number;
  newlyTriggered: ReviewMilestonePercent | null;
}

export interface CocoMilestoneChoreography {
  propId: 'sprout-right' | 'tail-left' | 'pencil';
  stage: 1 | 2;
}

const HALFWAY_ONLY_MILESTONES: readonly ReviewMilestonePercent[] = [50];
const FULL_MILESTONES: readonly ReviewMilestonePercent[] = [25, 50, 75];

/**
 * 根据本轮总卡片数返回自适应里程碑节点列表。
 */
export function getActiveReviewMilestones(
  totalSessionCards: number
): readonly ReviewMilestonePercent[] {
  const safeTotal = Number.isFinite(totalSessionCards) ? Math.floor(totalSessionCards) : 0;
  if (safeTotal < REVIEW_MILESTONE_HALFWAY_ONLY_MIN) return [];
  if (safeTotal < REVIEW_MILESTONE_FULL_MIN) return HALFWAY_ONLY_MILESTONES;
  return FULL_MILESTONES;
}

/**
 * 基于真实完成数计算当前所有里程碑节点状态，以及本次是否首次跨过某个新阈值。
 */
export function evaluateReviewMilestoneProgress(
  input: ReviewMilestoneEvaluationInput
): ReviewMilestoneSnapshot {
  const safeTotal = Number.isFinite(input.totalSessionCards)
    ? Math.max(0, Math.floor(input.totalSessionCards))
    : 0;
  const safeCompleted = Number.isFinite(input.completedCount)
    ? Math.max(0, Math.floor(input.completedCount))
    : 0;

  const activePercents = getActiveReviewMilestones(safeTotal);
  const completedPct = input.isSessionComplete
    ? 100
    : safeTotal > 0
    ? Math.min(100, (safeCompleted / safeTotal) * 100)
    : 0;

  let newlyTriggered: ReviewMilestonePercent | null = null;
  const milestones: ReviewMilestoneNodeState[] = activePercents.map((percent) => {
    const targetCards = Math.max(1, Math.ceil((safeTotal * percent) / 100));
    const reached = input.isSessionComplete || (safeTotal > 0 && completedPct >= percent);
    const remainingCards = reached ? 0 : Math.max(0, targetCards - safeCompleted);
    if (reached && !input.isSessionComplete && !input.celebrated.has(percent)) {
      newlyTriggered = percent;
    }
    return {
      percent,
      reached,
      targetCards,
      remainingCards,
    };
  });

  return {
    milestones,
    completedPct,
    newlyTriggered,
  };
}

/**
 * 将进度里程碑映射为 ReviewerCornerDecor 既有的 Coco 分层 WAAPI 伴读动作（零新增图片素材）。
 */
export function getCocoMilestoneChoreography(
  percent: ReviewMilestonePercent
): CocoMilestoneChoreography {
  if (percent === 25) {
    return { propId: 'sprout-right', stage: 1 };
  }
  if (percent === 50) {
    return { propId: 'tail-left', stage: 2 };
  }
  return { propId: 'pencil', stage: 2 };
}
