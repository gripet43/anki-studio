import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  callAnki,
  isAnkiNativeEnv,
  type AdvancedStatsData,
  type CustomAvatarConfig,
} from '../../bridge/pycmd';
import {
  isRtlLanguage,
  translate,
  type ResolvedLanguage,
  type TranslationKey,
} from '../../i18n/translations';
import { getAvatarInitial, normalizeCustomAvatarConfig } from '../../utils/avatarImage';
import {
  getAccentScale,
  type AccentColor,
} from '../../utils/themeTokens';
import { CloseIcon } from '../common/Icons';
import { Tooltip } from '../common/Tooltip';

export type ShareCardRatio = '3:4' | '1:1';
export type ShareCardMode = 'milestone' | 'weekly';
export type ShareCardStyle = 'ticket' | 'polaroid';

export const STUDY_QUOTES_ZH: readonly string[] = [
  '不积跬步，无以至千里。',
  '锲而不舍，金石可镂。',
  '博观而约取，厚积而薄发。',
  '千里之行，始于足下。',
  '日拱一卒，功不唐捐。',
  '读书之法，在循序而渐进。',
  '优秀不是一种行为，而是一种习惯。',
  '把每天的小事做扎实，时间会给答案。',
  '慢一点没关系，只要一直在往前走。',
  '今日的重复，是明日的从容。',
];

export const STUDY_QUOTES_ZH_TW: readonly string[] = [
  '不積跬步，無以至千里。',
  '鍥而不捨，金石可鏤。',
  '博觀而約取，厚積而薄發。',
  '千里之行，始於足下。',
  '日拱一卒，功不唐捐。',
  '讀書之法，在循序而漸進。',
  '優秀不是一種行為，而是一種習慣。',
  '把每天的小事做扎實，時間會給答案。',
  '慢一點沒關係，只要一直在往前走。',
  '今日的重複，是明日的從容。',
];

export const STUDY_QUOTES_JA: readonly string[] = [
  '継続は力なり。',
  '千里の道も一歩から。',
  '小さな積み重ねが、大きな力になる。',
  '学ぶことは、未来の自分への贈り物。',
  '今日の復習が、明日の自信になる。',
  '焦らず、休まず、一歩ずつ。',
];

export const STUDY_QUOTES_KO: readonly string[] = [
  '천 리 길도 한 걸음부터.',
  '꾸준함이 결국 실력이 된다.',
  '오늘의 작은 반복이 내일의 여유가 된다.',
  '천천히 가도 멈추지 않으면 닿는다.',
  '탁월함은 행동이 아니라 습관이다.',
];

export const STUDY_QUOTES_EN: readonly string[] = [
  'Small daily steps build lasting mastery.',
  'We are what we repeatedly do.',
  'Consistency quietly outperforms intensity.',
  'Every review is a seed for future clarity.',
  'Slow progress is still steady progress.',
  'Little by little, a little becomes a lot.',
  'Patience and persistence outlast talent.',
  'Keep showing up; time compounds the rest.',
];

export const STUDY_QUOTES_ES: readonly string[] = [
  'Paso a paso se llega lejos.',
  'La constancia vence lo que la prisa no alcanza.',
  'Cada repaso es claridad para el mañana.',
  'Lo pequeño hecho a diario construye maestría.',
  'Sigue adelante; el tiempo multiplica tu esfuerzo.',
];

export const STUDY_QUOTES_FR: readonly string[] = [
  'Petit à petit, l’oiseau fait son nid.',
  'La régularité dépasse l’intensité passagère.',
  'Chaque révision éclaire la mémoire de demain.',
  'L’excellence est une habitude, pas un hasard.',
  'Avancez à votre rythme, sans vous arrêter.',
];

export const STUDY_QUOTES_DE: readonly string[] = [
  'Steter Tropfen höhlt den Stein.',
  'Beständigkeit schlägt kurzfristige Eile.',
  'Jede Wiederholung schafft Klarheit für morgen.',
  'Kleine Schritte jeden Tag führen ans Ziel.',
  'Dranbleiben zahlt sich leise aus.',
];

export const STUDY_QUOTES_RU: readonly string[] = [
  'Дорогу осилит идущий.',
  'Постоянство важнее редких рывков.',
  'Каждое повторение укрепляет завтрашнюю ясность.',
  'Малые шаги каждый день ведут к мастерству.',
  'Не спеши — просто не останавливайся.',
];

export const STUDY_QUOTES_PT_BR: readonly string[] = [
  'De grão em grão se constrói o domínio.',
  'Constância supera intensidade passageira.',
  'Cada revisão hoje traz clareza amanhã.',
  'Excelência é um hábito diário.',
  'Continue avançando, um passo de cada vez.',
];

export const STUDY_QUOTES_IT: readonly string[] = [
  'A piccoli passi si va lontano.',
  'La costanza supera lo sforzo improvvisato.',
  'Ogni ripasso costruisce la chiarezza di domani.',
  'La padronanza nasce dalle abitudini quotidiane.',
  'Procedi con calma, ma senza fermarti.',
];

export const STUDY_QUOTES_AR: readonly string[] = [
  'قليلٌ دائم خيرٌ من كثيرٍ منقطع.',
  'الاستمرار الهادئ يصنع الإتقان.',
  'كل مراجعة اليوم نورٌ لذاكرة الغد.',
  'خطوةٌ صغيرة كل يوم تصنع فارقًا كبيرًا.',
  'تقدّم بثبات، فالوقت يبارك المثابرة.',
];

export const STUDY_QUOTES_VI: readonly string[] = [
  'Tích tiểu thành đại, bền bỉ ắt thành công.',
  'Đều đặn mỗi ngày hơn bứt phá nhất thời.',
  'Mỗi lượt ôn tập hôm nay là sự rõ ràng của ngày mai.',
  'Chậm mà chắc, chỉ cần không dừng lại.',
  'Xuất sắc không phải hành động, mà là thói quen.',
];

export const STUDY_QUOTES_TR: readonly string[] = [
  'Damlaya damlaya göl olur.',
  'Süreklilik, anlık yoğunluktan her zaman üstündür.',
  'Bugünkü her tekrar, yarının berraklığıdır.',
  'Küçük günlük adımlar kalıcı ustalık kurar.',
  'Yavaş ilerlemek sorun değil; yeter ki devam et.',
];

export const STUDY_QUOTES_PL: readonly string[] = [
  'Kropla drąży skałę.',
  'Systematyczność wygrywa z chwilowym zrywem.',
  'Każda powtórka buduje jasność jutra.',
  'Małe codzienne kroki tworzą trwałą wiedzę.',
  'Idź własnym tempem, byle naprzód.',
];

export const STUDY_QUOTES_NL: readonly string[] = [
  'Kleine stappen elke dag brengen blijvend meesterschap.',
  'Regelmaat wint het van korte uitbarstingen.',
  'Elke herhaling vandaag geeft rust voor morgen.',
  'Langzaam gaan geeft niet, zolang je maar doorgaat.',
  'Uitmuntendheid is een gewoonte, geen toeval.',
];

export function getQuotesForLang(lang: ResolvedLanguage): readonly string[] {
  switch (lang) {
    case 'zh-CN':
      return STUDY_QUOTES_ZH;
    case 'zh-TW':
      return STUDY_QUOTES_ZH_TW;
    case 'ja':
      return STUDY_QUOTES_JA;
    case 'ko':
      return STUDY_QUOTES_KO;
    case 'es':
      return STUDY_QUOTES_ES;
    case 'fr':
      return STUDY_QUOTES_FR;
    case 'de':
      return STUDY_QUOTES_DE;
    case 'ru':
      return STUDY_QUOTES_RU;
    case 'pt-BR':
      return STUDY_QUOTES_PT_BR;
    case 'it':
      return STUDY_QUOTES_IT;
    case 'ar':
      return STUDY_QUOTES_AR;
    case 'vi':
      return STUDY_QUOTES_VI;
    case 'tr':
      return STUDY_QUOTES_TR;
    case 'pl':
      return STUDY_QUOTES_PL;
    case 'nl':
      return STUDY_QUOTES_NL;
    default:
      return STUDY_QUOTES_EN;
  }
}

export function formatPolaroidQuote(quote: string, lang: ResolvedLanguage): string {
  if (lang === 'zh-CN' || lang === 'zh-TW' || lang === 'ja') {
    return `「${quote}」`;
  }
  if (lang === 'fr' || lang === 'ru' || lang === 'ar') {
    return `«${quote}»`;
  }
  return `“${quote}”`;
}

export interface ShareCardMetrics {
  eyebrow: string;
  heroLabel: string;
  heroValue: string;
  stampTop: string;
  stampBottom: string;
  polaroidStamp: string;
  detailLines: string[];
  polaroidSummary: string;
  scopeTitle: string;
  showScopeSubtitle: boolean;
  dateStamp: string;
}

export function buildShareCardMetrics(opts: {
  stats: AdvancedStatsData;
  mode: ShareCardMode;
  deckLabel: string;
  isSingleDeck: boolean;
  hideDeckName: boolean;
  streakDays: number;
  totalYearReviews: number;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
}): ShareCardMetrics {
  const {
    stats,
    mode,
    deckLabel,
    isSingleDeck,
    hideDeckName,
    streakDays,
    totalYearReviews,
    t,
  } = opts;
  const summary = stats.summary;
  const mb = stats.maturityBreakdown;
  const tr30 = stats.trueRetention?.last30d?.overall;

  const mins = summary?.focusMinutesThisWeek ?? 0;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const focusStr =
    mins <= 0 ? '0m' : h > 0 && m > 0 ? `${h}h ${m}m` : h > 0 ? `${h}h` : `${m}m`;

  const now = new Date();
  const dateStamp = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

  const retentionValue = tr30 && tr30.total > 0 ? `${tr30.rate}%` : '--';
  const safeStreak = Math.max(0, Math.round(streakDays || 0));
  const streakText = t('statsShareStreakDays', { n: safeStreak.toLocaleString() });
  const bestHour = summary?.bestHour;
  const scopeTitle = hideDeckName ? t('statsSharePrivateScope') : deckLabel;
  const showScopeSubtitle = isSingleDeck && !hideDeckName;

  if (mode === 'weekly') {
    const reviewsWeek = summary?.reviewsThisWeek ?? 0;
    const newlyMatured7d = summary?.newlyMatured7d ?? 0;
    const detailLines = [
      `${t('statsShareFocusLabel')} ${focusStr}`,
      `${t('statsShareHeroMastered')} +${newlyMatured7d.toLocaleString()}`,
      `${t('statsShareRetentionLabel')} ${retentionValue}`,
    ];
    return {
      eyebrow: t('statsShareEyebrow7d'),
      heroLabel: t('statsShareHeroWeeklyReviews'),
      heroValue: reviewsWeek.toLocaleString(),
      stampTop: t('statsShareStreakLabel'),
      stampBottom: streakText,
      polaroidStamp: `${reviewsWeek.toLocaleString()}`,
      detailLines,
      polaroidSummary: `${t('statsShareStreakLabel')} ${streakText} · ${t('statsShareFocusLabel')} ${focusStr} · ${t('statsShareRetentionLabel')} ${retentionValue}`,
      scopeTitle,
      showScopeSubtitle,
      dateStamp,
    };
  }

  const cumulativeReviews = Math.max(totalYearReviews || 0, stats.answerButtons?.total || 0);
  const useMasteredAsHero = isSingleDeck || cumulativeReviews <= 0;
  const heroVal = useMasteredAsHero
    ? mb.mature.toLocaleString()
    : cumulativeReviews.toLocaleString();

  const detailLines = [
    `${t('statsShareHeroMastered')} ${mb.mature.toLocaleString()}`,
    `${t('statsShareRetentionLabel')} ${retentionValue}`,
    bestHour && bestHour.count > 0
      ? `${bestHour.hour} · ${bestHour.accuracy}%`
      : `${t('statsShareStreakLabel')} ${streakText}`,
  ];

  return {
    eyebrow: t('statsShareEyebrow30d'),
    heroLabel: useMasteredAsHero
      ? t('statsShareHeroMastered')
      : t('statsShareHeroTotalReviews'),
    heroValue: heroVal,
    stampTop: t('statsShareStreakLabel'),
    stampBottom: streakText,
    polaroidStamp: heroVal,
    detailLines,
    polaroidSummary: `${t('statsShareStreakLabel')} ${streakText} · ${t('statsShareHeroMastered')} ${mb.mature.toLocaleString()} · ${t('statsShareRetentionLabel')} ${retentionValue}`,
    scopeTitle,
    showScopeSubtitle,
    dateStamp,
  };
}

interface TightBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

const tightBoundsCache = new WeakMap<HTMLImageElement, TightBounds>();
const paperTileCache = new Map<string, HTMLCanvasElement>();

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 37,
      parseInt(clean[1] + clean[1], 16) || 43,
      parseInt(clean[2] + clean[2], 16) || 61,
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 37,
      parseInt(clean.slice(2, 4), 16) || 43,
      parseInt(clean.slice(4, 6), 16) || 61,
    ];
  }
  return [37, 43, 61];
}

/**
 * Generates a high-frequency tactile cotton/washi paper tooth tile (160x160)
 * with subtle organic fiber grain and faint laid-paper horizontal lines.
 */
function getPaperTextureTile(kind: 'washi-light' | 'washi-dark' | 'desk-light' | 'desk-dark'): HTMLCanvasElement {
  const cached = paperTileCache.get(kind);
  if (cached) return cached;

  const size = 160;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext('2d');
  if (!tctx) return tile;

  const imgData = tctx.createImageData(size, size);
  const d = imgData.data;
  const isDark = kind.endsWith('dark');
  const isDesk = kind.startsWith('desk');
  let seed = isDesk ? 918273 : 372819;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let y = 0; y < size; y += 1) {
    // Subtle laid-paper horizontal rib every 6px
    const rib = !isDesk && y % 6 === 0 ? 1 : 0;
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const n = (rand() + rand() - 1.0); // triangular distribution centered at 0
      if (isDark) {
        const bright = n > 0;
        d[idx] = bright ? 255 : 0;
        d[idx + 1] = bright ? 250 : 0;
        d[idx + 2] = bright ? 242 : 0;
        d[idx + 3] = Math.round(Math.abs(n) * (isDesk ? 11 : 13) + rib * 4);
      } else {
        const warmSpeck = n < 0;
        d[idx] = warmSpeck ? 105 : 255;
        d[idx + 1] = warmSpeck ? 86 : 252;
        d[idx + 2] = warmSpeck ? 62 : 244;
        d[idx + 3] = Math.round(Math.abs(n) * (isDesk ? 16 : 18) + rib * 5);
      }
    }
  }
  tctx.putImageData(imgData, 0, 0);

  // Add a few ultra-delicate natural cotton paper micro-fibers on washi tiles
  if (!isDesk) {
    tctx.strokeStyle = isDark ? 'rgba(255,255,255,0.025)' : 'rgba(130,108,82,0.045)';
    tctx.lineWidth = 0.8;
    for (let i = 0; i < 16; i += 1) {
      const fx = rand() * size;
      const fy = rand() * size;
      const len = 6 + rand() * 14;
      const ang = rand() * Math.PI;
      tctx.beginPath();
      tctx.moveTo(fx, fy);
      tctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
      tctx.stroke();
    }
  }

  paperTileCache.set(kind, tile);
  return tile;
}

function overlayPaperTexture(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  kind: 'washi-light' | 'washi-dark' | 'desk-light' | 'desk-dark'
) {
  const tile = getPaperTextureTile(kind);
  const pattern = ctx.createPattern(tile, 'repeat');
  if (!pattern) return;
  ctx.save();
  ctx.fillStyle = pattern;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function getTightAlphaBounds(img: HTMLImageElement): TightBounds {
  const cached = tightBoundsCache.get(img);
  if (cached) return cached;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const fallback: TightBounds = { x: 0, y: 0, w, h };
  if (w <= 0 || h <= 0) return fallback;
  try {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cctx = c.getContext('2d');
    if (!cctx) return fallback;
    cctx.drawImage(img, 0, 0);
    const data = cctx.getImageData(0, 0, w, h).data;
    let minX = w;
    let minY = h;
    let maxX = -1;
    let maxY = -1;
    for (let py = 0; py < h; py += 1) {
      const rowOff = py * w * 4;
      for (let px = 0; px < w; px += 1) {
        if (data[rowOff + px * 4 + 3] > 12) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
    }
    if (maxX >= minX && maxY >= minY) {
      const bounds: TightBounds = {
        x: minX,
        y: minY,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
      };
      tightBoundsCache.set(img, bounds);
      return bounds;
    }
  } catch {
    // fallback
  }
  return fallback;
}

/** Ticket outer silhouette with crisp semicircular tear notches on left & right edges */
function traceTicketPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  notchY: number,
  notchR: number
) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, notchY - notchR);
  ctx.arc(x + w, notchY, notchR, -Math.PI / 2, Math.PI / 2, true);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, notchY + notchR);
  ctx.arc(x, notchY, notchR, Math.PI / 2, -Math.PI / 2, true);
  ctx.closePath();
}

/** Photographic studio desk backdrop with smooth window sunlight & subtle vignette */
function drawDeskBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  isDark: boolean
) {
  const grad = ctx.createLinearGradient(0, 0, W, H);
  if (isDark) {
    grad.addColorStop(0, '#1D2028');
    grad.addColorStop(0.5, '#15171D');
    grad.addColorStop(1, '#0E0F14');
  } else {
    grad.addColorStop(0, '#EDE8DF');
    grad.addColorStop(0.55, '#DFD8CC');
    grad.addColorStop(1, '#CFC6B8');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Soft, diffused diagonal sunlight bands (smooth gradients, never hard edges)
  ctx.save();
  const sun = ctx.createLinearGradient(W * 0.05, 0, W * 0.95, H * 0.85);
  if (isDark) {
    sun.addColorStop(0, 'rgba(255, 250, 240, 0.035)');
    sun.addColorStop(0.32, 'rgba(0, 0, 0, 0.06)');
    sun.addColorStop(0.52, 'rgba(255, 250, 240, 0.025)');
    sun.addColorStop(0.75, 'rgba(0, 0, 0, 0.14)');
    sun.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
  } else {
    sun.addColorStop(0, 'rgba(255, 253, 248, 0.34)');
    sun.addColorStop(0.28, 'rgba(90, 74, 54, 0.05)');
    sun.addColorStop(0.48, 'rgba(255, 252, 244, 0.22)');
    sun.addColorStop(0.72, 'rgba(72, 58, 42, 0.09)');
    sun.addColorStop(1, 'rgba(58, 46, 32, 0.14)');
  }
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  overlayPaperTexture(ctx, 0, 0, W, H, isDark ? 'desk-dark' : 'desk-light');
}

/**
 * Draws the official monochrome Coco illustration at full poster resolution
 * using smoothstep alpha-contour sharpening (SDF-like vector edge reconstruction),
 * eliminating raster upscaling blur while staying 100% faithful to Coco's design.
 */
function drawCrispTintedCoco(opts: {
  ctx: CanvasRenderingContext2D;
  img: HTMLImageElement;
  centerX: number;
  centerY: number;
  maxW: number;
  maxH: number;
  inkColor: string;
  alpha: number;
}) {
  const { ctx, img, centerX, centerY, maxW, maxH, inkColor, alpha } = opts;
  if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
  const b = getTightAlphaBounds(img);
  const aspect = b.w / b.h;
  let drawW = Math.round(maxW);
  let drawH = Math.round(drawW / aspect);
  if (drawH > maxH) {
    drawH = Math.round(maxH);
    drawW = Math.round(drawH * aspect);
  }
  if (drawW <= 0 || drawH <= 0) return;

  const off = document.createElement('canvas');
  off.width = drawW;
  off.height = drawH;
  const octx = off.getContext('2d');
  if (!octx) return;

  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, drawW, drawH);

  // Smoothstep alpha reconstruction turns soft upscaled ink edges into crisp print-grade lines
  try {
    const [ir, ig, ib] = parseHexToRgb(inkColor);
    const imgData = octx.getImageData(0, 0, drawW, drawH);
    const d = imgData.data;
    const low = 0.34;
    const high = 0.62;
    const invSpan = 1 / (high - low);
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      if (a <= low) {
        d[i + 3] = 0;
        continue;
      }
      const t = a >= high ? 1 : (a - low) * invSpan;
      const crisp = t * t * (3 - 2 * t);
      d[i] = ir;
      d[i + 1] = ig;
      d[i + 2] = ib;
      d[i + 3] = Math.round(crisp * 255);
    }
    octx.putImageData(imgData, 0, 0);
  } catch {
    octx.globalCompositeOperation = 'source-in';
    octx.fillStyle = inkColor;
    octx.fillRect(0, 0, drawW, drawH);
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(off, Math.round(centerX - drawW / 2), Math.round(centerY - drawH / 2), drawW, drawH);
  ctx.restore();
}

/** Authentic slightly-distressed wooden rubber-stamp postmark */
function drawCircularStamp(opts: {
  ctx: CanvasRenderingContext2D;
  cx: number;
  cy: number;
  radius: number;
  angleRad: number;
  topText?: string;
  mainText: string;
  strokeOuter: string;
  strokeInner: string;
  textColor: string;
  fontSerif: string;
}) {
  const {
    ctx,
    cx,
    cy,
    radius,
    angleRad,
    topText,
    mainText,
    strokeOuter,
    strokeInner,
    textColor,
    fontSerif,
  } = opts;
  const pad = 16;
  const box = (radius + pad) * 2;
  const off = document.createElement('canvas');
  off.width = box;
  off.height = box;
  const sctx = off.getContext('2d');
  if (!sctx) return;

  const mid = box / 2;
  sctx.save();
  sctx.translate(mid, mid);

  // Outer rubber-stamp ring
  sctx.beginPath();
  sctx.arc(0, 0, radius, 0, Math.PI * 2);
  sctx.lineWidth = 6.5;
  sctx.strokeStyle = strokeOuter;
  sctx.stroke();

  // Inner concentric ring
  sctx.beginPath();
  sctx.arc(0, 0, radius - 11, 0, Math.PI * 2);
  sctx.lineWidth = 2;
  sctx.strokeStyle = strokeInner;
  sctx.stroke();

  sctx.textAlign = 'center';
  sctx.textBaseline = 'middle';
  sctx.fillStyle = textColor;
  const maxStampTextW = (radius - 14) * 1.65;

  if (topText) {
    sctx.font = `600 ${Math.round(radius * 0.28)}px ${fontSerif}`;
    sctx.fillText(topText, 0, -radius * 0.27, maxStampTextW);
    sctx.font = `700 ${Math.round(radius * 0.43)}px ${fontSerif}`;
    sctx.fillText(mainText, 0, radius * 0.22, maxStampTextW);
  } else {
    sctx.font = `700 ${Math.round(radius * 0.35)}px ${fontSerif}`;
    sctx.fillText(mainText, 0, 2, maxStampTextW);
  }

  // Subtle deterministic rubber-stamp ink-dryness speckles so it feels physically stamped
  sctx.globalCompositeOperation = 'destination-out';
  let seed = 7331;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  sctx.fillStyle = 'rgba(0,0,0,0.45)';
  for (let i = 0; i < 180; i += 1) {
    const a = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * (radius + 4);
    const sz = 1 + rand() * 2.4;
    sctx.fillRect(Math.cos(a) * dist, Math.sin(a) * dist, sz, sz);
  }
  sctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angleRad);
  ctx.drawImage(off, -mid, -mid);
  ctx.restore();
}

function drawCircularAvatar(opts: {
  ctx: CanvasRenderingContext2D;
  x: number;
  y: number;
  size: number;
  avatarImg: HTMLImageElement | null;
  displayName: string;
  brandHex: string;
  borderCol: string;
  fontSans: string;
}) {
  const { ctx, x, y, size, avatarImg, displayName, brandHex, borderCol, fontSans } = opts;
  const cx = x + size / 2;
  const cy = y + size / 2;
  const r = size / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  if (avatarImg && avatarImg.complete && avatarImg.naturalWidth > 0) {
    const sw = avatarImg.naturalWidth;
    const sh = avatarImg.naturalHeight;
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2;
    const sy = (sh - side) / 2;
    ctx.drawImage(avatarImg, sx, sy, side, side, x, y, size, size);
  } else {
    ctx.fillStyle = brandHex;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(size * 0.44)}px ${fontSans}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getAvatarInitial(displayName), cx, cy + 1);
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = borderCol;
  ctx.stroke();
  ctx.restore();
}

export function fitCanvasText(ctx: { measureText: (s: string) => { width: number } }, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  const chars = Array.from(text);
  while (chars.length > 3 && ctx.measureText(`${chars.join('')}…`).width > maxW) {
    chars.pop();
  }
  return `${chars.join('')}…`;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  return fitCanvasText(ctx, text, maxW);
}

function renderTicketCanvas(opts: {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  isTall: boolean;
  isDark: boolean;
  isRtl: boolean;
  scale: ReturnType<typeof getAccentScale>;
  metrics: ShareCardMetrics;
  quote: string;
  showProfile: boolean;
  userDisplayName: string;
  avatarImg: HTMLImageElement | null;
  cocoImg: HTMLImageElement | null;
}) {
  const {
    ctx,
    W,
    H,
    isTall,
    isDark,
    isRtl,
    scale,
    metrics,
    quote,
    showProfile,
    userDisplayName,
    avatarImg,
    cocoImg,
  } = opts;

  const fontSans =
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Inter", system-ui, sans-serif';
  const fontSerif =
    '"Songti SC", "STSong", "Noto Serif CJK SC", "Hiragino Mincho ProN", Georgia, serif';
  const fontMono =
    '"SF Mono", "JetBrains Mono", ui-monospace, Menlo, monospace';

  drawDeskBackdrop(ctx, W, H, isDark);

  const marginX = isTall ? 84 : 92;
  const marginY = isTall ? 88 : 58;
  const tx = marginX;
  const ty = marginY;
  const tw = W - marginX * 2;
  const th = H - marginY * 2;
  const notchY = ty + Math.round(th * (isTall ? 0.65 : 0.615));
  const notchR = 26;

  const paperTop = isDark ? '#232630' : '#FCF8F0';
  const paperBot = isDark ? '#1B1D25' : '#F4EEE1';
  const inkPrimary = isDark ? '#F0F2F8' : '#242B3D';
  const inkSecondary = isDark ? '#B2B8C8' : '#4E5566';
  const hairline = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(36,43,61,0.30)';
  const cocoInk = isDark ? scale.brandText : '#283352';

  // Pass 1: Wide ambient lift shadow
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(42, 34, 24, 0.20)';
  ctx.shadowBlur = 52;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 24;
  traceTicketPath(ctx, tx, ty, tw, th, notchY, notchR);
  ctx.fillStyle = paperTop;
  ctx.fill();
  ctx.restore();

  // Pass 2: Tight contact shadow + subtle warm vertical paper gradient
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(42, 34, 24, 0.16)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 5;
  traceTicketPath(ctx, tx, ty, tw, th, notchY, notchR);
  const paperGrad = ctx.createLinearGradient(tx, ty, tx, ty + th);
  paperGrad.addColorStop(0, paperTop);
  paperGrad.addColorStop(1, paperBot);
  ctx.fillStyle = paperGrad;
  ctx.fill();
  ctx.restore();

  // Clip inside ticket for tactile washi paper tooth & artwork
  ctx.save();
  if ('direction' in ctx) {
    ctx.direction = isRtl ? 'rtl' : 'ltr';
  }
  traceTicketPath(ctx, tx, ty, tw, th, notchY, notchR);
  ctx.clip();
  overlayPaperTexture(ctx, tx, ty, tw, th, isDark ? 'washi-dark' : 'washi-light');

  // Delicate top-edge paper thickness highlight
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, ty + 1);
  ctx.lineTo(tx + tw, ty + 1);
  ctx.stroke();

  const padX = 58;
  const innerX = tx + padX;
  const innerW = tw - padX * 2;
  const startX = isRtl ? innerX + innerW : innerX;
  const endX = isRtl ? innerX : innerX + innerW;
  const startAlign: CanvasTextAlign = isRtl ? 'right' : 'left';
  const endAlign: CanvasTextAlign = isRtl ? 'left' : 'right';

  // 1. Bold Vintage Ticket Header
  const headY = ty + (isTall ? 46 : 34);
  ctx.fillStyle = inkPrimary;
  ctx.font = `600 28px ${fontMono}`;
  ctx.textAlign = startAlign;
  ctx.textBaseline = 'top';
  ctx.fillText('ANKI STUDIO', startX, headY);

  ctx.textAlign = endAlign;
  ctx.fillText(metrics.dateStamp, endX, headY);
  ctx.textAlign = startAlign;

  const topRuleY = headY + 46;
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, topRuleY);
  ctx.lineTo(innerX + innerW, topRuleY);
  ctx.stroke();

  if (metrics.showScopeSubtitle) {
    ctx.fillStyle = inkSecondary;
    ctx.font = `500 22px ${fontSans}`;
    ctx.textAlign = startAlign;
    ctx.fillText(fitText(ctx, metrics.scopeTitle, innerW - 240), startX, topRuleY + 18);
  }

  // 2. Crisp Vector-Grade Coco Celebration Illustration
  const stageTop = topRuleY + 28;
  const stageBottom = notchY - 28;
  const stageH = stageBottom - stageTop;
  if (cocoImg) {
    drawCrispTintedCoco({
      ctx,
      img: cocoImg,
      centerX: tx + tw / 2,
      centerY: stageTop + stageH * 0.51,
      maxW: innerW * 0.78,
      maxH: stageH * 0.88,
      inkColor: cocoInk,
      alpha: isDark ? 0.94 : 0.92,
    });
  }

  // 3. Vintage Distressed Circular Postmark Stamp overlapping top-end edge
  const stampR = isTall ? 106 : 84;
  drawCircularStamp({
    ctx,
    cx: isRtl ? tx + stampR * 0.78 : tx + tw - stampR * 0.78,
    cy: topRuleY + stampR * 0.78,
    radius: stampR,
    angleRad: isRtl ? -0.22 : 0.22,
    topText: metrics.stampTop,
    mainText: metrics.stampBottom,
    strokeOuter: isDark ? 'rgba(226, 152, 114, 0.78)' : 'rgba(176, 98, 62, 0.72)',
    strokeInner: isDark ? 'rgba(148, 170, 226, 0.58)' : 'rgba(54, 68, 108, 0.54)',
    textColor: isDark ? '#EDBEA0' : '#8A4B30',
    fontSerif,
  });

  // 4. Dashed Tear Perforation Line
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.24)' : 'rgba(62, 54, 44, 0.34)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([12, 12]);
  ctx.beginPath();
  ctx.moveTo(tx + notchR + 12, notchY);
  ctx.lineTo(tx + tw - notchR - 12, notchY);
  ctx.stroke();
  ctx.restore();

  // 5. Lower Ticket Stub: Bold Editorial Print Typography
  const stubTop = notchY + (isTall ? 46 : 30);
  const footRuleY = ty + th - (isTall ? 114 : 88);
  const stubH = footRuleY - stubTop;
  const splitX = isRtl
    ? innerX + Math.round(innerW * 0.46)
    : innerX + Math.round(innerW * 0.54);
  const heroMaxW = isRtl
    ? innerX + innerW - splitX - 24
    : splitX - innerX - 24;

  ctx.fillStyle = inkPrimary;
  ctx.font = `600 ${isTall ? 30 : 25}px ${fontSans}`;
  ctx.textAlign = startAlign;
  ctx.textBaseline = 'top';
  ctx.fillText(fitText(ctx, metrics.heroLabel, heroMaxW), startX, stubTop + 6);

  ctx.fillStyle = inkPrimary;
  ctx.font = `700 ${isTall ? 118 : 92}px ${fontSerif}`;
  ctx.fillText(
    fitText(ctx, metrics.heroValue, heroMaxW),
    startX,
    stubTop + (isTall ? 52 : 40)
  );

  ctx.strokeStyle = hairline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(splitX, stubTop + 6);
  ctx.lineTo(splitX, footRuleY - 30);
  ctx.stroke();

  const detailX = isRtl ? splitX - 34 : splitX + 34;
  const detailMaxW = isRtl ? detailX - innerX : innerX + innerW - detailX;
  const lineStep = Math.min(58, Math.floor((stubH - 22) / 3));
  ctx.fillStyle = inkPrimary;
  ctx.font = `500 ${isTall ? 31 : 25}px ${fontSans}`;
  ctx.textAlign = startAlign;
  metrics.detailLines.slice(0, 3).forEach((line, idx) => {
    ctx.fillText(fitText(ctx, line, detailMaxW), detailX, stubTop + 8 + idx * lineStep);
  });

  // 6. Footer Rule + Avatar/Name & Randomized Persistence Quote
  ctx.strokeStyle = hairline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(innerX, footRuleY);
  ctx.lineTo(innerX + innerW, footRuleY);
  ctx.stroke();

  const footCenterY = footRuleY + (ty + th - footRuleY) / 2;
  let quoteMaxW = innerW;
  if (showProfile) {
    const avSize = isTall ? 60 : 48;
    const avX = isRtl ? innerX + innerW - avSize : innerX;
    drawCircularAvatar({
      ctx,
      x: avX,
      y: Math.round(footCenterY - avSize / 2),
      size: avSize,
      avatarImg,
      displayName: userDisplayName,
      brandHex: scale.brand,
      borderCol: hairline,
      fontSans,
    });
    ctx.fillStyle = inkPrimary;
    ctx.font = `600 ${isTall ? 32 : 26}px ${fontSerif}`;
    ctx.textAlign = startAlign;
    ctx.textBaseline = 'middle';
    const safeName = fitText(ctx, userDisplayName, 210);
    const nameX = isRtl ? innerX + innerW - avSize - 16 : innerX + avSize + 16;
    ctx.fillText(safeName, nameX, footCenterY + 1);
    const leftUsed = avSize + 16 + ctx.measureText(safeName).width + 24;
    quoteMaxW = Math.max(220, innerW - leftUsed);
  }

  ctx.fillStyle = inkSecondary;
  ctx.font = `500 ${isTall ? 25 : 22}px ${fontSerif}`;
  ctx.textAlign = showProfile ? endAlign : 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    fitText(ctx, quote, quoteMaxW),
    showProfile ? endX : tx + tw / 2,
    footCenterY + 1
  );
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  ctx.restore();
}

function renderPolaroidCanvas(opts: {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  isTall: boolean;
  isDark: boolean;
  isRtl: boolean;
  lang: ResolvedLanguage;
  scale: ReturnType<typeof getAccentScale>;
  metrics: ShareCardMetrics;
  quote: string;
  showProfile: boolean;
  userDisplayName: string;
  avatarImg: HTMLImageElement | null;
  cocoImg: HTMLImageElement | null;
}) {
  const {
    ctx,
    W,
    H,
    isTall,
    isDark,
    isRtl,
    lang,
    scale,
    metrics,
    quote,
    showProfile,
    userDisplayName,
    avatarImg,
    cocoImg,
  } = opts;

  const fontSans =
    '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Inter", system-ui, sans-serif';
  const fontSerif =
    '"Songti SC", "STSong", "Noto Serif CJK SC", "Hiragino Mincho ProN", Georgia, serif';
  const fontMono =
    '"SF Mono", "JetBrains Mono", ui-monospace, Menlo, monospace';

  drawDeskBackdrop(ctx, W, H, isDark);

  const marginX = isTall ? 84 : 92;
  const marginY = isTall ? 92 : 56;
  const px = marginX;
  const py = marginY;
  const pw = W - marginX * 2;
  const ph = H - marginY * 2;

  const frameTop = isDark ? '#262934' : '#FDFCF9';
  const frameBot = isDark ? '#1E2029' : '#F6F3EC';
  const photoBg = isDark ? '#161922' : '#E3EAE5';
  const photoBorder = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(36,43,61,0.14)';
  const inkPrimary = isDark ? '#F0F2F8' : '#232836';
  const inkSecondary = isDark ? '#B2B8C8' : '#555C6B';
  const inkMuted = isDark ? '#838A9C' : '#85827C';
  const cocoInk = isDark ? scale.brandText : '#252F4C';

  // Pass 1: Wide ambient lift shadow
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.58)' : 'rgba(42, 34, 24, 0.22)';
  ctx.shadowBlur = 54;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = frameTop;
  ctx.fillRect(px, py, pw, ph);
  ctx.restore();

  // Pass 2: Tight contact shadow + subtle matte Polaroid paper gradient
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.44)' : 'rgba(42, 34, 24, 0.16)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 5;
  const frameGrad = ctx.createLinearGradient(px, py, px, py + ph);
  frameGrad.addColorStop(0, frameTop);
  frameGrad.addColorStop(1, frameBot);
  ctx.fillStyle = frameGrad;
  ctx.fillRect(px, py, pw, ph);
  ctx.restore();

  // Subtle matte paper tooth on the Polaroid border
  overlayPaperTexture(ctx, px, py, pw, ph, isDark ? 'washi-dark' : 'washi-light');

  // Top edge specular highlight
  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px, py + 1);
  ctx.lineTo(px + pw, py + 1);
  ctx.stroke();

  // Inner Photo Window
  const borderPad = isTall ? 46 : 36;
  const bottomAreaH = isTall ? 310 : 226;
  const photoX = px + borderPad;
  const photoY = py + borderPad;
  const photoW = pw - borderPad * 2;
  const photoH = ph - borderPad - bottomAreaH;

  ctx.save();
  ctx.fillStyle = photoBg;
  ctx.fillRect(photoX, photoY, photoW, photoH);
  // Subtle theme wash + soft warm radial glow behind Coco
  ctx.fillStyle = scale.brandSoft;
  ctx.globalAlpha = isDark ? 0.14 : 0.28;
  ctx.fillRect(photoX, photoY, photoW, photoH);

  const glow = ctx.createRadialGradient(
    photoX + photoW * 0.5,
    photoY + photoH * 0.52,
    photoW * 0.08,
    photoX + photoW * 0.5,
    photoY + photoH * 0.52,
    photoW * 0.62
  );
  glow.addColorStop(0, isDark ? 'rgba(255,255,255,0.05)' : 'rgba(255,253,246,0.55)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = glow;
  ctx.fillRect(photoX, photoY, photoW, photoH);
  ctx.restore();

  // Clip inside photo window
  ctx.save();
  ctx.beginPath();
  ctx.rect(photoX, photoY, photoW, photoH);
  ctx.clip();
  overlayPaperTexture(ctx, photoX, photoY, photoW, photoH, isDark ? 'washi-dark' : 'washi-light');

  // Crisp Vector-Grade Coco Smiling with Warm Tea
  if (cocoImg) {
    drawCrispTintedCoco({
      ctx,
      img: cocoImg,
      centerX: photoX + photoW / 2,
      centerY: photoY + photoH * 0.56,
      maxW: photoW * 0.86,
      maxH: photoH * 0.68,
      inkColor: cocoInk,
      alpha: isDark ? 0.94 : 0.92,
    });
  }

  // Distressed Circular Ink Stamp in Top-End of Photo Window
  const stampR = isTall ? 88 : 72;
  drawCircularStamp({
    ctx,
    cx: isRtl ? photoX + stampR * 1.24 : photoX + photoW - stampR * 1.24,
    cy: photoY + stampR * 1.18,
    radius: stampR,
    angleRad: isRtl ? -0.2 : 0.2,
    topText: metrics.heroLabel,
    mainText: metrics.polaroidStamp,
    strokeOuter: isDark ? 'rgba(164, 182, 234, 0.72)' : 'rgba(38, 48, 82, 0.64)',
    strokeInner: isDark ? 'rgba(164, 182, 234, 0.48)' : 'rgba(38, 48, 82, 0.42)',
    textColor: cocoInk,
    fontSerif,
  });

  // Recessed inset shadow along top & left of photo window for authentic Polaroid depth
  const topInset = ctx.createLinearGradient(photoX, photoY, photoX, photoY + 16);
  topInset.addColorStop(0, isDark ? 'rgba(0,0,0,0.34)' : 'rgba(32,38,48,0.11)');
  topInset.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topInset;
  ctx.fillRect(photoX, photoY, photoW, 16);

  const leftInset = ctx.createLinearGradient(photoX, photoY, photoX + 12, photoY);
  leftInset.addColorStop(0, isDark ? 'rgba(0,0,0,0.24)' : 'rgba(32,38,48,0.08)');
  leftInset.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftInset;
  ctx.fillRect(photoX, photoY, 12, photoH);

  ctx.restore();

  // Hairline border around photo window
  ctx.strokeStyle = photoBorder;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(photoX, photoY, photoW, photoH);

  // Polaroid Wide Bottom Margin (Generous Journal Typography)
  ctx.save();
  if ('direction' in ctx) {
    ctx.direction = isRtl ? 'rtl' : 'ltr';
  }
  const botX = photoX;
  const botW = photoW;
  const startX = isRtl ? botX + botW : botX;
  const endX = isRtl ? botX : botX + botW;
  const startAlign: CanvasTextAlign = isRtl ? 'right' : 'left';
  const endAlign: CanvasTextAlign = isRtl ? 'left' : 'right';
  let curY = photoY + photoH + (isTall ? 36 : 24);

  if (showProfile) {
    const avSize = isTall ? 70 : 56;
    drawCircularAvatar({
      ctx,
      x: isRtl ? botX + botW - avSize : botX,
      y: curY,
      size: avSize,
      avatarImg,
      displayName: userDisplayName,
      brandHex: scale.brand,
      borderCol: photoBorder,
      fontSans,
    });
    const textX = isRtl ? botX + botW - avSize - 20 : botX + avSize + 20;
    const availRowW = botW - avSize - 20;
    let scopeWidthUsed = 0;

    if (metrics.showScopeSubtitle) {
      ctx.textAlign = endAlign;
      ctx.textBaseline = 'top';
      ctx.fillStyle = inkMuted;
      ctx.font = `500 ${isTall ? 22 : 19}px ${fontSans}`;
      const scopeMaxW = Math.min(240, Math.round(availRowW * 0.4));
      const scopeFit = fitText(ctx, metrics.scopeTitle, scopeMaxW);
      scopeWidthUsed = ctx.measureText(scopeFit).width + 20;
      ctx.fillText(scopeFit, endX, curY + 12);
    }

    ctx.fillStyle = inkPrimary;
    ctx.font = `600 ${isTall ? 34 : 28}px ${fontSerif}`;
    ctx.textAlign = startAlign;
    ctx.textBaseline = 'top';
    const nameMaxW = Math.max(120, availRowW - scopeWidthUsed);
    ctx.fillText(fitText(ctx, userDisplayName, nameMaxW), textX, curY + 2);

    ctx.fillStyle = inkMuted;
    ctx.font = `500 ${isTall ? 23 : 19}px ${fontMono}`;
    ctx.fillText(metrics.dateStamp, textX, curY + (isTall ? 44 : 35));

    curY += avSize + (isTall ? 30 : 20);
  } else {
    ctx.fillStyle = inkPrimary;
    ctx.font = `600 ${isTall ? 32 : 26}px ${fontSerif}`;
    ctx.textAlign = startAlign;
    ctx.textBaseline = 'top';
    ctx.fillText(fitText(ctx, metrics.scopeTitle, botW - 200), startX, curY);

    ctx.textAlign = endAlign;
    ctx.fillStyle = inkMuted;
    ctx.font = `500 ${isTall ? 23 : 19}px ${fontMono}`;
    ctx.fillText(metrics.dateStamp, endX, curY + 4);
    ctx.textAlign = startAlign;

    curY += isTall ? 56 : 42;
  }

  // Row 2: Crisp Single-Line Stat Summary
  ctx.fillStyle = inkPrimary;
  ctx.font = `500 ${isTall ? 30 : 25}px ${fontSans}`;
  ctx.textAlign = startAlign;
  ctx.fillText(fitText(ctx, metrics.polaroidSummary, botW), startX, curY);

  // Row 3: Randomized Persistence Quote (start) + Discreet Anki Studio imprint (end)
  const bottomLineY = py + ph - (isTall ? 44 : 32);
  ctx.fillStyle = inkSecondary;
  ctx.font = `500 ${isTall ? 24 : 21}px ${fontSerif}`;
  ctx.textAlign = startAlign;
  ctx.textBaseline = 'bottom';
  ctx.fillText(fitText(ctx, formatPolaroidQuote(quote, lang), botW - 190), startX, bottomLineY);

  ctx.fillStyle = inkMuted;
  ctx.font = `500 20px ${fontMono}`;
  ctx.textAlign = endAlign;
  ctx.fillText('Anki Studio', endX, bottomLineY);
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
}

export interface StatsShareCardModalProps {
  open: boolean;
  onClose: () => void;
  stats: AdvancedStatsData;
  deckLabel: string;
  isSingleDeck: boolean;
  streakDays: number;
  totalYearReviews: number;
  userDisplayName: string;
  customAvatar: CustomAvatarConfig;
  accentColor: AccentColor;
  resolvedTheme: 'light' | 'dark';
  resolvedLang: ResolvedLanguage;
  onNotify: (msg: string) => void;
}

export const StatsShareCardModal: React.FC<StatsShareCardModalProps> = ({
  open,
  onClose,
  stats,
  deckLabel,
  isSingleDeck,
  streakDays,
  totalYearReviews,
  userDisplayName,
  customAvatar,
  accentColor,
  resolvedTheme,
  resolvedLang,
  onNotify,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cocoCelebrationRef = useRef<HTMLImageElement | null>(null);
  const cocoTeaRef = useRef<HTMLImageElement | null>(null);
  const avatarImgRef = useRef<HTMLImageElement | null>(null);

  const [assetsTick, setAssetsTick] = useState(0);
  const [cardStyle, setCardStyle] = useState<ShareCardStyle>('ticket');
  const [ratio, setRatio] = useState<ShareCardRatio>('3:4');
  const [mode, setMode] = useState<ShareCardMode>('milestone');
  const [showProfile, setShowProfile] = useState(true);
  const [hideDeckName, setHideDeckName] = useState(false);
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);
  const [canvasReady, setCanvasReady] = useState(false);
  const canvasReadyRef = useRef(false);
  const [localToast, setLocalToast] = useState<string | null>(null);
  const localToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRtl = isRtlLanguage(resolvedLang);

  const showDialogToast = useCallback(
    (msg: string) => {
      if (localToastTimerRef.current !== null) {
        clearTimeout(localToastTimerRef.current);
      }
      setLocalToast(msg);
      localToastTimerRef.current = setTimeout(() => {
        setLocalToast(null);
        localToastTimerRef.current = null;
      }, 2600);
      onNotify(msg);
    },
    [onNotify]
  );

  useEffect(() => {
    if (!open) {
      if (localToastTimerRef.current !== null) {
        clearTimeout(localToastTimerRef.current);
        localToastTimerRef.current = null;
      }
      setLocalToast(null);
      canvasReadyRef.current = false;
      setCanvasReady(false);
    }
    return () => {
      if (localToastTimerRef.current !== null) {
        clearTimeout(localToastTimerRef.current);
        localToastTimerRef.current = null;
      }
    };
  }, [open]);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(resolvedLang, key, params),
    [resolvedLang]
  );

  const quotes = useMemo(() => getQuotesForLang(resolvedLang), [resolvedLang]);

  useEffect(() => {
    if (!open || quotes.length === 0) return;
    setQuoteIdx(Math.floor(Math.random() * quotes.length));
  }, [open, quotes.length]);

  const shuffleQuote = useCallback(() => {
    if (quotes.length <= 1) return;
    setQuoteIdx((prev) => {
      let next = Math.floor(Math.random() * quotes.length);
      if (next === prev) next = (prev + 1) % quotes.length;
      return next;
    });
  }, [quotes.length]);

  useEffect(() => {
    if (!open || typeof Image === 'undefined') return;
    let cancelled = false;
    const loadAsset = (
      ref: React.MutableRefObject<HTMLImageElement | null>,
      prodSrc: string,
      devSrc: string
    ) => {
      if (ref.current && ref.current.complete && ref.current.naturalWidth > 0) return;
      const img = new Image();
      let triedFallback = false;
      img.onload = () => {
        if (cancelled) return;
        ref.current = img;
        setAssetsTick((n) => n + 1);
      };
      img.onerror = () => {
        if (cancelled) return;
        if (!triedFallback) {
          triedFallback = true;
          img.src = devSrc;
        }
      };
      img.src = prodSrc;
    };

    loadAsset(
      cocoCelebrationRef,
      './assets/celebration-unified-2x.png',
      '/src/assets/illustrations/celebration/celebration-unified-2x.png'
    );
    loadAsset(
      cocoTeaRef,
      './assets/greeting-done-unified-2x.png',
      '/src/assets/illustrations/greeting/greeting-done-unified-2x.png'
    );
    return () => {
      cancelled = true;
    };
  }, [open]);

  const normalizedAvatar = useMemo(
    () => normalizeCustomAvatarConfig(customAvatar),
    [customAvatar]
  );
  useEffect(() => {
    if (!open || typeof Image === 'undefined') return;
    let cancelled = false;
    if (normalizedAvatar.kind !== 'image' || !normalizedAvatar.dataUrl) {
      avatarImgRef.current = null;
      setAssetsTick((n) => n + 1);
      return;
    }
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      avatarImgRef.current = img;
      setAssetsTick((n) => n + 1);
    };
    img.onerror = () => {
      if (cancelled) return;
      avatarImgRef.current = null;
      setAssetsTick((n) => n + 1);
    };
    img.src = normalizedAvatar.dataUrl;
    return () => {
      cancelled = true;
    };
  }, [open, normalizedAvatar]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  const metrics = useMemo(
    () =>
      buildShareCardMetrics({
        stats,
        mode,
        deckLabel,
        isSingleDeck,
        hideDeckName,
        streakDays,
        totalYearReviews,
        t,
      }),
    [stats, mode, deckLabel, isSingleDeck, hideDeckName, streakDays, totalYearReviews, t]
  );

  const currentQuote = quotes[quoteIdx % Math.max(1, quotes.length)] || '';

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    let cancelled = false;
    let raf1 = 0;
    let raf2 = 0;

    const performDraw = () => {
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const W = 1080;
      const H = ratio === '3:4' ? 1440 : 1080;
      if (canvas.width !== W || canvas.height !== H) {
        canvas.width = W;
        canvas.height = H;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const isDark = resolvedTheme === 'dark';
      const isTall = ratio === '3:4';
      const scale = getAccentScale(accentColor, resolvedTheme);

      if (cardStyle === 'ticket') {
        renderTicketCanvas({
          ctx,
          W,
          H,
          isTall,
          isDark,
          isRtl,
          scale,
          metrics,
          quote: currentQuote,
          showProfile,
          userDisplayName,
          avatarImg: avatarImgRef.current,
          cocoImg: cocoCelebrationRef.current,
        });
      } else {
        renderPolaroidCanvas({
          ctx,
          W,
          H,
          isTall,
          isDark,
          isRtl,
          lang: resolvedLang,
          scale,
          metrics,
          quote: currentQuote,
          showProfile,
          userDisplayName,
          avatarImg: avatarImgRef.current,
          cocoImg: cocoTeaRef.current,
        });
      }
      if (!canvasReadyRef.current) {
        canvasReadyRef.current = true;
        setCanvasReady(true);
      }
    };

    // Defer heavy 1080x1440 Canvas drawing past the dialog's first paint (double-rAF on open)
    // so clicking "Share Achievement" opens instantaneously with a smooth loading state instead of freezing.
    if (typeof requestAnimationFrame === 'function') {
      if (!canvasReadyRef.current) {
        raf1 = requestAnimationFrame(() => {
          raf2 = requestAnimationFrame(performDraw);
        });
      } else {
        raf1 = requestAnimationFrame(performDraw);
      }
    } else {
      performDraw();
    }

    return () => {
      cancelled = true;
      if (typeof cancelAnimationFrame === 'function') {
        if (raf1) cancelAnimationFrame(raf1);
        if (raf2) cancelAnimationFrame(raf2);
      }
    };
  }, [
    open,
    cardStyle,
    ratio,
    metrics,
    currentQuote,
    showProfile,
    userDisplayName,
    assetsTick,
    accentColor,
    resolvedTheme,
    isRtl,
    resolvedLang,
  ]);

  const handleDownload = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    const filename = `anki-studio-${cardStyle}-${metrics.dateStamp.replace(/\./g, '')}.png`;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      if (isAnkiNativeEnv()) {
        const res = await callAnki<{ saved?: boolean; canceled?: boolean; unsupported?: boolean }>(
          'save_share_card_png',
          { dataUrl, filename, language: resolvedLang }
        );
        if (res?.saved) {
          showDialogToast(t('statsShareSavedToast'));
          return;
        }
        if (res?.canceled) {
          return;
        }
        if (!res?.unsupported) {
          showDialogToast(t('operationFailedToast'));
          return;
        }
      }
      // Standalone browser fallback (or unsupported Qt host)
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showDialogToast(t('statsShareSavedToast'));
    } catch {
      showDialogToast(t('operationFailedToast'));
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }, [cardStyle, metrics.dateStamp, resolvedLang, showDialogToast, t]);

  const handleCopyImage = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || exportingRef.current) return;
    exportingRef.current = true;
    setExporting(true);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      if (isAnkiNativeEnv()) {
        const nativeRes = await callAnki<{ copied?: boolean }>(
          'copy_image_to_clipboard',
          { dataUrl }
        );
        if (nativeRes?.copied) {
          showDialogToast(t('statsShareCopiedToast'));
          return;
        }
      }
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (
        blob &&
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard?.write
      ) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showDialogToast(t('statsShareCopiedToast'));
      } else {
        showDialogToast(t('operationFailedToast'));
      }
    } catch {
      showDialogToast(t('operationFailedToast'));
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  }, [showDialogToast, t]);

  const handleRequestClose = useCallback(() => {
    if (exportingRef.current) return;
    onClose();
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      closedby={exporting ? 'none' : 'any'}
      onCancel={(e) => {
        e.preventDefault();
        handleRequestClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          handleRequestClose();
        }
      }}
      aria-labelledby="stats-share-dialog-title"
      className="stats-share-dialog modal-contain-scroll relative w-[min(92vw,760px)] max-h-[88vh] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)] p-0 overflow-hidden"
    >
      {localToast && (
        <div
          role="status"
          aria-live="polite"
          className="absolute top-3.5 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-full border border-white/10 bg-[#1D1D1F] dark:bg-[#22232B] text-white shadow-xl text-[12px] font-medium flex items-center gap-2 pointer-events-none select-none"
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: 'var(--brand)' }}
            aria-hidden="true"
          />
          <span>{localToast}</span>
        </div>
      )}
      <div className="flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--border-subtle)] shrink-0">
          <h2
            id="stats-share-dialog-title"
            className="text-[14.5px] font-semibold tracking-tight text-[var(--text-primary)]"
          >
            {t('statsShareModalTitle')}
          </h2>
          <Tooltip variant="compact" content={t('close')} shortcut="Esc" side="bottom">
            <button
              type="button"
              disabled={exporting}
              onClick={handleRequestClose}
              aria-label={t('close')}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-1"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </Tooltip>
        </div>

        {/* Studio Split Body: Left Preview Stage + Right Clean Controls Rail */}
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_248px] flex-1 min-h-0 overflow-y-auto modal-contain-scroll">
          {/* Left: Live 2x Canvas Preview Stage */}
          <div className="flex items-center justify-center p-5 sm:p-6 bg-[var(--bg-subtle)]/65 sm:border-e border-b sm:border-b-0 border-[var(--border-subtle)]">
            <div
              className="relative flex items-center justify-center max-h-[64vh] max-w-full"
              style={{
                aspectRatio: ratio === '3:4' ? '3 / 4' : '1 / 1',
                height: 'min(64vh, 460px)',
              }}
            >
              <canvas
                ref={canvasRef}
                className={`rounded-xl shadow-lg w-full h-full object-contain transition-opacity duration-200 ${
                  canvasReady ? 'opacity-100' : 'opacity-0'
                }`}
              />
              <div
                role="status"
                aria-live="polite"
                aria-busy={!canvasReady}
                data-share-canvas-loading={canvasReady ? 'false' : 'true'}
                className={`absolute inset-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-lg flex flex-col items-center justify-center gap-2.5 transition-opacity duration-200 ${
                  canvasReady ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-5 h-5 rounded-full border-2 border-[var(--brand)]/20 border-t-[var(--brand)] motion-safe:animate-spin"
                />
                <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                  {t('statsShareRenderingLabel')}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Inspector Controls & Export Actions */}
          <div className="flex flex-col justify-between gap-5 p-5">
            <div className="space-y-4">
              {/* Card Style Toggle: Bookstore Ticket vs Polaroid */}
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                  {t('statsShareStyleLabel')}
                </div>
                <div className="stats-share-segmented" role="group">
                  {(['ticket', 'polaroid'] as ShareCardStyle[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={cardStyle === s}
                      onClick={() => setCardStyle(s)}
                      className="stats-share-seg-btn"
                      data-active={cardStyle === s ? 'true' : 'false'}
                    >
                      {s === 'ticket'
                        ? t('statsShareStyleTicket')
                        : t('statsShareStylePolaroid')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mode Toggle: Milestone vs Weekly */}
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                  {metrics.eyebrow}
                </div>
                <div className="stats-share-segmented" role="group">
                  {(['milestone', 'weekly'] as ShareCardMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => setMode(m)}
                      className="stats-share-seg-btn"
                      data-active={mode === m ? 'true' : 'false'}
                    >
                      {m === 'milestone'
                        ? t('statsShareModeMilestone')
                        : t('statsShareModeWeekly')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Aspect Ratio Toggle */}
              <div className="space-y-1.5">
                <div className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                  3:4 / 1:1
                </div>
                <div className="stats-share-segmented" role="group">
                  {(['3:4', '1:1'] as ShareCardRatio[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={ratio === r}
                      onClick={() => setRatio(r)}
                      className="stats-share-seg-btn tabular-nums"
                      data-active={ratio === r ? 'true' : 'false'}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quote Shuffle Row */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                  {t('statsShareQuoteLabel')}
                </span>
                <button
                  type="button"
                  onClick={shuffleQuote}
                  className="btn-ghost !h-7 !px-2.5 !text-[11.5px] text-[var(--brand-text)] cursor-pointer"
                >
                  {t('statsShareShuffleQuote')}
                </button>
              </div>

              {/* Privacy Switches */}
              <div className="space-y-3 pt-1 border-t border-[var(--border-subtle)]">
                <label className="flex items-center justify-between gap-3 pt-2 cursor-pointer select-none">
                  <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                    {t('statsShareShowProfile')}
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    data-switch-fallback="true"
                    checked={showProfile}
                    onChange={(e) => setShowProfile(e.target.checked)}
                    className="anki-switch anki-switch-sm shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                  <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                    {t('statsShareHideDeck')}
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    data-switch-fallback="true"
                    checked={hideDeckName}
                    onChange={(e) => setHideDeckName(e.target.checked)}
                    className="anki-switch anki-switch-sm shrink-0"
                  />
                </label>
              </div>
            </div>

            {/* Export CTA Stack */}
            <div className="flex flex-col gap-2 pt-4 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                disabled={exporting || !canvasReady}
                onClick={() => void handleCopyImage()}
                className="btn-primary w-full !h-9 !rounded-xl !text-[12.5px] cursor-pointer"
              >
                {t('statsShareCopyBtn')}
              </button>
              <button
                type="button"
                disabled={exporting || !canvasReady}
                onClick={() => void handleDownload()}
                className="btn-secondary w-full !h-9 !rounded-xl !text-[12.5px] cursor-pointer"
              >
                {t('statsShareDownloadBtn')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
};
