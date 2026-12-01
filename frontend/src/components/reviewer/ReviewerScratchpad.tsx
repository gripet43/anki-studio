import React, { useCallback, useEffect, useRef } from 'react';
import { Tooltip } from '../common/Tooltip';
import { usePresence } from '../../hooks/usePresence';
import type { TranslationKey } from '../../i18n/translations';

export type ScratchpadTool = 'pen' | 'highlighter' | 'eraser';
export type ScratchpadColorId = 'ink' | 'brand' | 'danger' | 'amber';
export type ScratchpadSizeId = 'sm' | 'md' | 'lg';

export interface ScratchpadPoint {
  x: number;
  y: number;
}

export interface ScratchpadStroke {
  id: number;
  tool: 'pen' | 'highlighter';
  colorId: ScratchpadColorId;
  sizeId: ScratchpadSizeId;
  points: ScratchpadPoint[];
}

export const SCRATCHPAD_COLORS: readonly ScratchpadColorId[] = [
  'ink',
  'brand',
  'danger',
  'amber',
] as const;

export const SCRATCHPAD_SIZES: readonly ScratchpadSizeId[] = [
  'sm',
  'md',
  'lg',
] as const;

export interface ScratchpadPrefs {
  tool: 'pen' | 'highlighter';
  colorId: ScratchpadColorId;
  sizeId: ScratchpadSizeId;
}

const SCRATCHPAD_PREFS_STORAGE_KEY = 'anki_studio_scratchpad_prefs_v1';

const DEFAULT_SCRATCHPAD_PREFS: ScratchpadPrefs = {
  tool: 'pen',
  colorId: 'ink',
  sizeId: 'md',
};

export function normalizeScratchpadPrefs(raw: unknown): ScratchpadPrefs {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SCRATCHPAD_PREFS };
  const obj = raw as Record<string, unknown>;
  const tool = obj.tool === 'highlighter' ? 'highlighter' : 'pen';
  const colorId = (SCRATCHPAD_COLORS as readonly string[]).includes(String(obj.colorId))
    ? (obj.colorId as ScratchpadColorId)
    : DEFAULT_SCRATCHPAD_PREFS.colorId;
  const sizeId = (SCRATCHPAD_SIZES as readonly string[]).includes(String(obj.sizeId))
    ? (obj.sizeId as ScratchpadSizeId)
    : DEFAULT_SCRATCHPAD_PREFS.sizeId;
  return { tool, colorId, sizeId };
}

export function loadScratchpadPrefs(): ScratchpadPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_SCRATCHPAD_PREFS };
  try {
    const stored = window.localStorage?.getItem(SCRATCHPAD_PREFS_STORAGE_KEY);
    if (!stored) return { ...DEFAULT_SCRATCHPAD_PREFS };
    return normalizeScratchpadPrefs(JSON.parse(stored));
  } catch {
    return { ...DEFAULT_SCRATCHPAD_PREFS };
  }
}

export function saveScratchpadPrefs(prefs: ScratchpadPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(
      SCRATCHPAD_PREFS_STORAGE_KEY,
      JSON.stringify(normalizeScratchpadPrefs(prefs))
    );
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

/** Distinct freehand scribble glyph so Scratchpad never looks like the Edit Card pencil icon. */
export const ScratchpadIcon: React.FC<{ className?: string }> = ({
  className = 'w-3.5 h-3.5 shrink-0',
}) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3.5 16.5c2.2-6.8 5.2-11.5 7.4-11.5 2.4 0 .4 11 3.1 11 2.2 0 4.2-4.8 6.5-8.5" />
    <path d="M4 20h16" opacity="0.4" />
  </svg>
);

const PEN_WIDTH_MAP: Record<ScratchpadSizeId, number> = {
  sm: 2,
  md: 3.5,
  lg: 6,
};

const HIGHLIGHTER_WIDTH_MAP: Record<ScratchpadSizeId, number> = {
  sm: 12,
  md: 18,
  lg: 26,
};

export function resolveScratchpadStrokeColor(
  colorId: ScratchpadColorId,
  isDark: boolean,
  brandHex: string
): string {
  switch (colorId) {
    case 'brand':
      return brandHex || (isDark ? '#3E8AD9' : '#3076C3');
    case 'danger':
      return isDark ? '#F06A76' : '#D44854';
    case 'amber':
      return isDark ? '#F0A854' : '#D9821E';
    case 'ink':
    default:
      return isDark ? '#F2F3F7' : '#1D1D1F';
  }
}

export function resolveScratchpadStrokeWidth(
  tool: 'pen' | 'highlighter',
  sizeId: ScratchpadSizeId
): number {
  return tool === 'highlighter'
    ? HIGHLIGHTER_WIDTH_MAP[sizeId]
    : PEN_WIDTH_MAP[sizeId];
}

function distToSegmentSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return wx * wx + wy * wy;
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) {
    const dx = px - bx;
    const dy = py - by;
    return dx * dx + dy * dy;
  }
  const t = c1 / c2;
  const projX = ax + t * vx;
  const projY = ay + t * vy;
  const dx = px - projX;
  const dy = py - projY;
  return dx * dx + dy * dy;
}

/** Object-level eraser hit test: returns true if (x, y) intersects any segment of `stroke`. */
export function hitTestScratchpadStroke(
  stroke: ScratchpadStroke,
  x: number,
  y: number,
  eraserRadius = 14
): boolean {
  const pts = stroke.points;
  if (!pts.length) return false;
  const halfStroke = resolveScratchpadStrokeWidth(stroke.tool, stroke.sizeId) * 0.5;
  const threshold = eraserRadius + halfStroke;
  const threshSq = threshold * threshold;
  if (pts.length === 1) {
    const dx = x - pts[0].x;
    const dy = y - pts[0].y;
    return dx * dx + dy * dy <= threshSq;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (distToSegmentSq(x, y, pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y) <= threshSq) {
      return true;
    }
  }
  return false;
}

function drawSingleStroke(
  ctx: CanvasRenderingContext2D,
  stroke: ScratchpadStroke,
  isDark: boolean,
  brandHex: string
) {
  const pts = stroke.points;
  if (!pts.length) return;
  const width = resolveScratchpadStrokeWidth(stroke.tool, stroke.sizeId);
  const color = resolveScratchpadStrokeColor(stroke.colorId, isDark, brandHex);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = stroke.tool === 'highlighter' ? (isDark ? 0.36 : 0.3) : 0.94;

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, width * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) * 0.5;
      const midY = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
  ctx.restore();
}

export interface ScratchpadToolbarProps {
  tool: ScratchpadTool;
  colorId: ScratchpadColorId;
  sizeId: ScratchpadSizeId;
  canUndo: boolean;
  canRedo: boolean;
  hasStrokes: boolean;
  isDark: boolean;
  brandHex: string;
  compact?: boolean;
  onSelectTool: (tool: ScratchpadTool) => void;
  onSelectColor: (colorId: ScratchpadColorId) => void;
  onSelectSize: (sizeId: ScratchpadSizeId) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onClose: () => void;
  t: (key: TranslationKey) => string;
}

export const ScratchpadToolbar: React.FC<ScratchpadToolbarProps> = ({
  tool,
  colorId,
  sizeId,
  canUndo,
  canRedo,
  hasStrokes,
  isDark,
  brandHex,
  compact = false,
  onSelectTool,
  onSelectColor,
  onSelectSize,
  onUndo,
  onRedo,
  onClear,
  onClose,
  t,
}) => {
  const stopDrag = (e: React.MouseEvent) => e.stopPropagation();
  const dividerCls = `w-px h-4 shrink-0 ${isDark ? 'bg-white/10' : 'bg-[var(--border-subtle)]'}`;
  const btnBase =
    'reviewer-toolbar-btn w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer transition-colors';
  const btnIdle = isDark
    ? 'border-transparent text-[var(--text-secondary)] hover:text-white hover:bg-white/[0.06]'
    : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]';
  const btnActive =
    'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand-text)]';
  const btnDisabled = 'opacity-35 cursor-not-allowed';

  const colorLabelKey: Record<ScratchpadColorId, TranslationKey> = {
    ink: 'scratchpadColorInk',
    brand: 'scratchpadColorBrand',
    danger: 'scratchpadColorDanger',
    amber: 'scratchpadColorAmber',
  };

  const sizeLabelKey: Record<ScratchpadSizeId, TranslationKey> = {
    sm: 'scratchpadSizeSm',
    md: 'scratchpadSizeMd',
    lg: 'scratchpadSizeLg',
  };

  const sizeDotPx: Record<ScratchpadSizeId, number> = {
    sm: 4,
    md: 7,
    lg: 10,
  };

  return (
    <div
      role="toolbar"
      aria-label={t('scratchpadTitle')}
      onMouseDown={stopDrag}
      className={`scratchpad-toolbar flex items-center gap-1.5 ${
        compact ? 'px-2.5 py-1.5 rounded-full border shadow-sm bg-[var(--bg-card)] border-[var(--border-subtle)]' : ''
      }`}
    >
      {/* Tools: Pen / Highlighter / Object Eraser */}
      <div className="flex items-center gap-0.5">
        <Tooltip variant="compact" content={t('scratchpadToolPen')} side="bottom">
          <button
            type="button"
            onMouseDown={stopDrag}
            onClick={() => onSelectTool('pen')}
            aria-label={t('scratchpadToolPen')}
            aria-pressed={tool === 'pen'}
            className={`${btnBase} ${tool === 'pen' ? btnActive : btnIdle}`}
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
            </svg>
          </button>
        </Tooltip>

        <Tooltip variant="compact" content={t('scratchpadToolHighlighter')} side="bottom">
          <button
            type="button"
            onMouseDown={stopDrag}
            onClick={() => onSelectTool('highlighter')}
            aria-label={t('scratchpadToolHighlighter')}
            aria-pressed={tool === 'highlighter'}
            className={`${btnBase} ${tool === 'highlighter' ? btnActive : btnIdle}`}
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 11-6 6v3h9l3-3" />
              <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
            </svg>
          </button>
        </Tooltip>

        <Tooltip variant="compact" content={t('scratchpadToolEraser')} side="bottom">
          <button
            type="button"
            onMouseDown={stopDrag}
            onClick={() => onSelectTool('eraser')}
            aria-label={t('scratchpadToolEraser')}
            aria-pressed={tool === 'eraser'}
            className={`${btnBase} ${tool === 'eraser' ? btnActive : btnIdle}`}
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" />
              <path d="M22 21H7" />
              <path d="m5 11 9 9" />
            </svg>
          </button>
        </Tooltip>
      </div>

      <span className={dividerCls} aria-hidden="true" />

      {/* 4 High-Contrast Ink Colors */}
      <div className="flex items-center gap-1" role="group" aria-label={t('scratchpadColorsLabel')}>
        {SCRATCHPAD_COLORS.map((cid) => {
          const swatch = resolveScratchpadStrokeColor(cid, isDark, brandHex);
          const selected = colorId === cid && tool !== 'eraser';
          return (
            <Tooltip key={cid} variant="compact" content={t(colorLabelKey[cid])} side="bottom">
              <button
                type="button"
                onMouseDown={stopDrag}
                onClick={() => {
                  onSelectColor(cid);
                  if (tool === 'eraser') onSelectTool('pen');
                }}
                aria-label={t(colorLabelKey[cid])}
                aria-pressed={selected}
                className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  selected
                    ? 'ring-2 ring-[var(--brand)] ring-offset-1 ring-offset-[var(--bg-card)]'
                    : 'hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full border border-black/15 dark:border-white/20"
                  style={{ backgroundColor: swatch }}
                  aria-hidden="true"
                />
              </button>
            </Tooltip>
          );
        })}
      </div>

      <span className={dividerCls} aria-hidden="true" />

      {/* 3 Stroke Widths */}
      <div className="flex items-center gap-0.5" role="group" aria-label={t('scratchpadSizesLabel')}>
        {SCRATCHPAD_SIZES.map((sid) => {
          const selected = sizeId === sid;
          const px = sizeDotPx[sid];
          return (
            <Tooltip key={sid} variant="compact" content={t(sizeLabelKey[sid])} side="bottom">
              <button
                type="button"
                onMouseDown={stopDrag}
                onClick={() => onSelectSize(sid)}
                aria-label={t(sizeLabelKey[sid])}
                aria-pressed={selected}
                className={`${btnBase} ${selected ? btnActive : btnIdle}`}
              >
                <span
                  className="rounded-full bg-current"
                  style={{ width: `${px}px`, height: `${px}px` }}
                  aria-hidden="true"
                />
              </button>
            </Tooltip>
          );
        })}
      </div>

      <span className={dividerCls} aria-hidden="true" />

      {/* Undo / Redo / Clear */}
      <div className="flex items-center gap-0.5">
        <Tooltip variant="compact" content={t('scratchpadUndo')} shortcut="Cmd Z" side="bottom">
          <button
            type="button"
            disabled={!canUndo}
            onMouseDown={stopDrag}
            onClick={onUndo}
            aria-label={t('scratchpadUndo')}
            className={`${btnBase} ${btnIdle} ${!canUndo ? btnDisabled : ''}`}
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 14 4 9l5-5" />
              <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />
            </svg>
          </button>
        </Tooltip>

        <Tooltip variant="compact" content={t('scratchpadRedo')} shortcut="Cmd Shift Z" side="bottom">
          <button
            type="button"
            disabled={!canRedo}
            onMouseDown={stopDrag}
            onClick={onRedo}
            aria-label={t('scratchpadRedo')}
            className={`${btnBase} ${btnIdle} ${!canRedo ? btnDisabled : ''}`}
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m15 14 5-5-5-5" />
              <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" />
            </svg>
          </button>
        </Tooltip>

        <Tooltip variant="compact" content={t('scratchpadClear')} side="bottom">
          <button
            type="button"
            disabled={!hasStrokes}
            onMouseDown={stopDrag}
            onClick={onClear}
            aria-label={t('scratchpadClear')}
            className={`${btnBase} ${btnIdle} ${!hasStrokes ? btnDisabled : ''}`}
          >
            <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            </svg>
          </button>
        </Tooltip>
      </div>

      {/* Done / Exit Scratchpad */}
      <Tooltip variant="compact" content={t('scratchpadDone')} shortcut="Esc" side="bottom">
        <button
          type="button"
          onMouseDown={stopDrag}
          onClick={onClose}
          style={{ backgroundColor: brandHex }}
          className="reviewer-toolbar-btn h-7 px-3 ms-1 rounded-lg text-[12px] font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer shrink-0"
        >
          {t('scratchpadDone')}
        </button>
      </Tooltip>
    </div>
  );
};

export interface ReviewerScratchpadOverlayProps {
  open: boolean;
  strokes: ScratchpadStroke[];
  tool: ScratchpadTool;
  colorId: ScratchpadColorId;
  sizeId: ScratchpadSizeId;
  isDark: boolean;
  brandHex: string;
  showInlineToolbar?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onCommitStroke: (stroke: ScratchpadStroke) => void;
  onEraseStrokeIds: (ids: number[]) => void;
  onSelectTool: (tool: ScratchpadTool) => void;
  onSelectColor: (colorId: ScratchpadColorId) => void;
  onSelectSize: (sizeId: ScratchpadSizeId) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onClose: () => void;
  t: (key: TranslationKey) => string;
}

export const ReviewerScratchpadOverlay: React.FC<ReviewerScratchpadOverlayProps> = ({
  open,
  strokes,
  tool,
  colorId,
  sizeId,
  isDark,
  brandHex,
  showInlineToolbar = false,
  canUndo,
  canRedo,
  scrollContainerRef,
  onCommitStroke,
  onEraseStrokeIds,
  onSelectTool,
  onSelectColor,
  onSelectSize,
  onUndo,
  onRedo,
  onClear,
  onClose,
  t,
}) => {
  const presence = usePresence(open, 120);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<ScratchpadStroke | null>(null);
  const isPointerDownRef = useRef(false);
  const erasedIdsRef = useRef<Set<number>>(new Set());
  const lastEraserPtRef = useRef<ScratchpadPoint | null>(null);
  const lastDprRef = useRef<number>(1);
  const nextStrokeIdRef = useRef(1);

  const syncCanvasDimensions = useCallback((): boolean => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return false;
    const rect = host.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    const changed =
      canvas.width !== targetW || canvas.height !== targetH || lastDprRef.current !== dpr;
    lastDprRef.current = dpr;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    }
    return changed;
  }, []);

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    if (lastDprRef.current !== dpr) {
      syncCanvasDimensions();
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    for (const s of strokes) {
      if (erasedIdsRef.current.has(s.id)) continue;
      drawSingleStroke(ctx, s, isDark, brandHex);
    }
    if (activeStrokeRef.current) {
      drawSingleStroke(ctx, activeStrokeRef.current, isDark, brandHex);
    }
  }, [strokes, isDark, brandHex, syncCanvasDimensions]);

  const syncCanvasSize = useCallback(() => {
    syncCanvasDimensions();
    redrawAll();
  }, [syncCanvasDimensions, redrawAll]);

  useEffect(() => {
    if (!open) {
      isPointerDownRef.current = false;
      activeStrokeRef.current = null;
      lastEraserPtRef.current = null;
      erasedIdsRef.current.clear();
    }
  }, [open]);

  useEffect(() => {
    if (!presence.mounted) return;
    syncCanvasSize();
    const host = hostRef.current;
    const onWinResize = () => syncCanvasSize();
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', onWinResize);
    }
    if (!host || typeof ResizeObserver === 'undefined') {
      return () => {
        if (typeof window !== 'undefined') {
          window.removeEventListener('resize', onWinResize);
        }
      };
    }
    const ro = new ResizeObserver(() => {
      syncCanvasSize();
    });
    ro.observe(host);
    return () => {
      ro.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', onWinResize);
      }
    };
  }, [presence.mounted, syncCanvasSize]);

  useEffect(() => {
    if (!presence.mounted) return;
    redrawAll();
  }, [presence.mounted, redrawAll]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): ScratchpadPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    isPointerDownRef.current = true;
    const pt = getLocalPoint(e);

    if (tool === 'eraser') {
      erasedIdsRef.current.clear();
      lastEraserPtRef.current = pt;
      let hitAny = false;
      for (const s of strokes) {
        if (hitTestScratchpadStroke(s, pt.x, pt.y)) {
          erasedIdsRef.current.add(s.id);
          hitAny = true;
        }
      }
      if (hitAny) redrawAll();
      return;
    }

    activeStrokeRef.current = {
      id: nextStrokeIdRef.current++,
      tool,
      colorId,
      sizeId,
      points: [pt],
    };
    redrawAll();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current) return;
    e.preventDefault();
    const pt = getLocalPoint(e);

    if (tool === 'eraser') {
      const prevPt = lastEraserPtRef.current ?? pt;
      const dist = Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y);
      const steps = Math.max(1, Math.ceil(dist / 8));
      let hitNew = false;
      for (let step = 1; step <= steps; step++) {
        const ratio = step / steps;
        const sx = prevPt.x + (pt.x - prevPt.x) * ratio;
        const sy = prevPt.y + (pt.y - prevPt.y) * ratio;
        for (const s of strokes) {
          if (!erasedIdsRef.current.has(s.id) && hitTestScratchpadStroke(s, sx, sy)) {
            erasedIdsRef.current.add(s.id);
            hitNew = true;
          }
        }
      }
      lastEraserPtRef.current = pt;
      if (hitNew) redrawAll();
      return;
    }

    const active = activeStrokeRef.current;
    if (!active) return;
    const prev = active.points[active.points.length - 1];
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    if (dx * dx + dy * dy < 2.25) return;
    active.points.push(pt);
    redrawAll();
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (tool === 'eraser') {
      lastEraserPtRef.current = null;
      const removed = Array.from(erasedIdsRef.current);
      erasedIdsRef.current.clear();
      if (removed.length > 0) {
        onEraseStrokeIds(removed);
      }
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (finished && finished.points.length > 0) {
      onCommitStroke(finished);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const scroller = scrollContainerRef?.current;
    if (!scroller) return;
    if (e.deltaY !== 0) {
      const normalizedDeltaY =
        e.deltaMode === 1
          ? e.deltaY * 16
          : e.deltaMode === 2
          ? e.deltaY * (scroller.clientHeight || 400)
          : e.deltaY;
      scroller.scrollTop += normalizedDeltaY;
    }
  };

  if (!presence.mounted) return null;

  return (
    <div
      ref={hostRef}
      data-state={presence.state}
      data-scratchpad-tool={tool}
      onWheel={handleWheel}
      className="reviewer-scratchpad-overlay absolute inset-0 z-35 select-none overflow-hidden"
      aria-label={t('scratchpadCanvasAria')}
    >
      {/* Subtle 4-sided drafting frame clearly delineating the full writable canvas */}
      <div
        className="absolute inset-2 rounded-xl border-[1.5px] border-dashed pointer-events-none"
        style={{ borderColor: brandHex, opacity: isDark ? 0.42 : 0.34 }}
        aria-hidden="true"
      />

      {/* Side-dock fallback compact pen toolbar (standard mode renders toolbar inside <header>) */}
      {showInlineToolbar && (
        <div className="absolute top-3 inset-x-0 z-10 flex justify-center pointer-events-none px-4">
          <div className="pointer-events-auto">
            <ScratchpadToolbar
              tool={tool}
              colorId={colorId}
              sizeId={sizeId}
              canUndo={canUndo}
              canRedo={canRedo}
              hasStrokes={strokes.length > 0}
              isDark={isDark}
              brandHex={brandHex}
              compact
              onSelectTool={onSelectTool}
              onSelectColor={onSelectColor}
              onSelectSize={onSelectSize}
              onUndo={onUndo}
              onRedo={onRedo}
              onClear={onClear}
              onClose={onClose}
              t={t}
            />
          </div>
        </div>
      )}

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onLostPointerCapture={finishPointer}
        className={`block w-full h-full touch-none ${
          tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'
        }`}
      />
    </div>
  );
};
