/**
 * 学习反馈提示音（本地离线音频优先，Web Audio 兜底，SSR 安全）。
 * 覆盖答对、答错及牌组完成；默认关闭，开启时仅在桌面常规学习页生效，禅模式保持静音避免打断心流。
 */

export const REVIEW_CORRECT_SOUND_URL = './sounds/review-correct.wav';
export const REVIEW_WRONG_SOUND_URL = './sounds/review-wrong.wav';
export const REVIEW_COMPLETE_SOUND_URL = './sounds/review-complete.mp3';
/** 100% 音量对应的最大样本增益（默认 60% 即 0.51）。 */
export const REVIEW_FEEDBACK_AUDIO_MAX_GAIN = 0.85;
export const DEFAULT_REVIEW_FEEDBACK_AUDIO_VOLUME_PCT = 60;
export const REVIEW_FEEDBACK_AUDIO_VOLUME = 0.51;

type FeedbackKind = 'correct' | 'wrong' | 'complete';

const SOUND_URLS: Record<FeedbackKind, string> = {
  correct: REVIEW_CORRECT_SOUND_URL,
  wrong: REVIEW_WRONG_SOUND_URL,
  complete: REVIEW_COMPLETE_SOUND_URL,
};

let sharedAudioCtx: AudioContext | null = null;
const cachedElements: Partial<Record<FeedbackKind, HTMLAudioElement>> = {};
const decodedBuffers: Partial<Record<FeedbackKind, AudioBuffer>> = {};
const decodingPromises: Partial<Record<FeedbackKind, Promise<void>>> = {};
let activeBufferSource: AudioBufferSourceNode | null = null;
let audioPipelineWarmed = false;
let feedbackVolumePct = DEFAULT_REVIEW_FEEDBACK_AUDIO_VOLUME_PCT;

function computeEffectiveAudioVolume(): number {
  const ratio = Math.max(0, Math.min(100, feedbackVolumePct)) / 100;
  return Math.round(REVIEW_FEEDBACK_AUDIO_MAX_GAIN * ratio * 1000) / 1000;
}

/** 读取当前学习提示音音量百分比（0–100）。 */
export function getReviewFeedbackAudioVolume(): number {
  return feedbackVolumePct;
}

/** 更新学习提示音音量百分比（0–100），立即同步到已缓存的 Audio 实例。 */
export function setReviewFeedbackAudioVolume(pct: number): void {
  const next = Number.isFinite(pct)
    ? Math.max(0, Math.min(100, Math.round(pct)))
    : DEFAULT_REVIEW_FEEDBACK_AUDIO_VOLUME_PCT;
  feedbackVolumePct = next;
  const vol = computeEffectiveAudioVolume();
  for (const kind of ['correct', 'wrong', 'complete'] as const) {
    const el = cachedElements[kind];
    if (el) {
      el.volume = vol;
    }
  }
}

function canFetchAudioBuffers(): boolean {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  const protocol = window.location?.protocol || '';
  return protocol === 'http:' || protocol === 'https:';
}

function getAudioElement(kind: FeedbackKind): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor = (window as unknown as { Audio?: typeof Audio }).Audio;
  if (typeof AudioCtor !== 'function') return null;

  const existing = cachedElements[kind];
  if (existing) {
    existing.volume = computeEffectiveAudioVolume();
    return existing;
  }

  try {
    const el = new AudioCtor(SOUND_URLS[kind]);
    el.preload = 'auto';
    el.volume = computeEffectiveAudioVolume();
    cachedElements[kind] = el;
    return el;
  } catch {
    return null;
  }
}

function ensureDecodedBuffer(kind: FeedbackKind): void {
  if (!canFetchAudioBuffers() || decodedBuffers[kind] || decodingPromises[kind]) return;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;

  decodingPromises[kind] = fetch(SOUND_URLS[kind])
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('fetch failed'))))
    .then((arrayBuf) => {
      if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
        sharedAudioCtx = new Ctx();
      }
      return sharedAudioCtx.decodeAudioData(arrayBuf.slice(0));
    })
    .then((audioBuf) => {
      decodedBuffers[kind] = audioBuf;
    })
    .catch(() => {
      // 静默回退到 HTMLAudioElement，不在受限环境抛出噪声
    })
    .finally(() => {
      delete decodingPromises[kind];
    });
}

function stopActiveBufferSource(): void {
  if (!activeBufferSource) return;
  try {
    activeBufferSource.stop();
  } catch {
    // 已结束或未启动，安全忽略
  }
  try {
    activeBufferSource.disconnect();
  } catch {
    // 安全忽略
  }
  activeBufferSource = null;
}

/**
 * 预加载 3 段本地提示音并静默预热音频输出管线，消除首次评分时的冷启动半拍延迟。
 * 在进入复习或首次翻面（用户手势上下文内）调用，完全无声且幂等。
 */
export function preloadReviewFeedbackSounds(): void {
  if (typeof window === 'undefined') return;
  for (const kind of ['correct', 'wrong', 'complete'] as const) {
    const alreadyCached = Boolean(cachedElements[kind]);
    const el = getAudioElement(kind);
    if (!alreadyCached && el && typeof el.load === 'function') {
      try {
        el.load();
      } catch {
        // 忽略不支持 load() 的测试替身或受限环境
      }
    }
    ensureDecodedBuffer(kind);
  }

  if (audioPipelineWarmed) return;
  audioPipelineWarmed = true;
  withRunningAudioContext((ctx) => {
    try {
      if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
        const silentBuf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      }
    } catch {
      // 忽略静默预热异常
    }
  });
}

/** 测试或热切换环境时清空缓存的 Audio 实例。 */
export function resetReviewFeedbackAudioCache(): void {
  stopActiveBufferSource();
  delete cachedElements.correct;
  delete cachedElements.wrong;
  delete cachedElements.complete;
  delete decodedBuffers.correct;
  delete decodedBuffers.wrong;
  delete decodedBuffers.complete;
  delete decodingPromises.correct;
  delete decodingPromises.wrong;
  delete decodingPromises.complete;
  audioPipelineWarmed = false;
  feedbackVolumePct = DEFAULT_REVIEW_FEEDBACK_AUDIO_VOLUME_PCT;
}

function playDecodedBuffer(kind: FeedbackKind): boolean {
  const buf = decodedBuffers[kind];
  if (!buf || !sharedAudioCtx || sharedAudioCtx.state === 'closed') return false;
  if (sharedAudioCtx.state !== 'running') {
    void sharedAudioCtx.resume().catch(() => {});
    return false;
  }
  try {
    stopActiveBufferSource();
    for (const k of ['correct', 'wrong', 'complete'] as const) {
      const other = cachedElements[k];
      if (other && typeof other.pause === 'function' && !other.paused) {
        other.pause();
        other.currentTime = 0;
      }
    }
    const src = sharedAudioCtx.createBufferSource();
    const gain = sharedAudioCtx.createGain();
    src.buffer = buf;
    gain.gain.setValueAtTime(computeEffectiveAudioVolume(), sharedAudioCtx.currentTime);
    src.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    src.onended = () => {
      if (activeBufferSource === src) {
        activeBufferSource = null;
      }
    };
    activeBufferSource = src;
    src.start(0);
    return true;
  } catch {
    return false;
  }
}

function playFeedbackSample(kind: FeedbackKind, fallbackSynth: () => void): void {
  if (feedbackVolumePct <= 0) return;
  if (playDecodedBuffer(kind)) {
    return;
  }
  ensureDecodedBuffer(kind);

  const el = getAudioElement(kind);
  if (!el) {
    fallbackSynth();
    return;
  }
  try {
    stopActiveBufferSource();
    for (const k of ['correct', 'wrong', 'complete'] as const) {
      if (k === kind) continue;
      const other = cachedElements[k];
      if (other && typeof other.pause === 'function' && !other.paused) {
        other.pause();
        other.currentTime = 0;
      }
    }
    if (!el.paused || el.currentTime !== 0) {
      el.currentTime = 0;
    }
    const playResult = el.play();
    if (playResult && typeof playResult.catch === 'function') {
      void playResult.catch(() => {
        fallbackSynth();
      });
    }
  } catch {
    fallbackSynth();
  }
}

function withRunningAudioContext(run: (ctx: AudioContext) => void): void {
  if (typeof window === 'undefined') return;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new Ctx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => {
          if (ctx.state === 'running') {
            run(ctx);
          }
        })
        .catch(() => {});
      return;
    }
    run(ctx);
  } catch {
    // 忽略浏览器音频自动播放限制或设备不可用异常
  }
}

function playSynthCorrectFallback(): void {
  withRunningAudioContext((ctx) => {
    try {
      const now = ctx.currentTime + 0.005;
      [523.25, 659.25].forEach((freq, idx) => {
        const start = now + idx * 0.065;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        const peak = Math.max(0.0002, 0.24 * (feedbackVolumePct / 100));
        gain.gain.linearRampToValueAtTime(peak, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    } catch {
      // 忽略音频播放异常
    }
  });
}

function playSynthWrongFallback(): void {
  withRunningAudioContext((ctx) => {
    try {
      const now = ctx.currentTime + 0.005;
      [329.63, 261.63].forEach((freq, idx) => {
        const start = now + idx * 0.085;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        const peak = Math.max(0.0002, 0.2 * (feedbackVolumePct / 100));
        gain.gain.linearRampToValueAtTime(peak, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    } catch {
      // 忽略音频播放异常
    }
  });
}

function playSynthCompleteFallback(): void {
  withRunningAudioContext((ctx) => {
    try {
      const now = ctx.currentTime + 0.005;
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        const start = now + idx * 0.09;
        const duration = idx === 3 ? 0.42 : 0.18;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        const peak = Math.max(0.0002, 0.22 * (feedbackVolumePct / 100));
        gain.gain.linearRampToValueAtTime(peak, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      });
    } catch {
      // 忽略音频播放异常
    }
  });
}

/** 答题正确提示音（优先播放本地 review-correct.wav，失败时回退至 Web Audio 合成音）。 */
export function playMcqCorrectChime(): void {
  playFeedbackSample('correct', playSynthCorrectFallback);
}

/** 答题有误提示音（优先播放本地 review-wrong.wav，失败时回退至 Web Audio 合成音）。 */
export function playMcqWrongTone(): void {
  playFeedbackSample('wrong', playSynthWrongFallback);
}

/** 牌组学习完成庆祝提示音（优先播放本地 review-complete.mp3，失败时回退至 Web Audio 琶音）。 */
export function playReviewCompleteFanfare(): void {
  playFeedbackSample('complete', playSynthCompleteFallback);
}

/**
 * 复习进度条跨过阶段里程碑（25% / 50% / 75%）时的轻柔 Web Audio 泛音。
 * 音量跟随「学习提示音音量」滑块（0% 时静默），峰值轻于单卡评分提示音，建议错峰调用。
 */
export function playReviewMilestoneChime(percent: 25 | 50 | 75): void {
  if (feedbackVolumePct <= 0) return;
  const notes =
    percent === 25
      ? [523.25, 659.25]
      : percent === 50
      ? [587.33, 739.99]
      : [659.25, 783.99, 987.77];
  withRunningAudioContext((ctx) => {
    try {
      const now = ctx.currentTime + 0.005;
      const peak = Math.max(0.0002, 0.13 * (feedbackVolumePct / 100));
      notes.forEach((freq, idx) => {
        const start = now + idx * 0.068;
        const isLast = idx === notes.length - 1;
        const duration = isLast ? 0.28 : 0.16;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      });
    } catch {
      // 忽略音频播放异常
    }
  });
}
