import React, { useEffect, useMemo, useRef, useState } from 'react';
import { callAnki, isAnkiNativeEnv } from '../../bridge/pycmd';
import { appActions } from '../../stores/useAppStore';
import { KATEX_SANDBOX_LAYOUT_CSS } from '../../utils/katexSandboxCss';
import { renderLatexInSandboxHtml } from '../../utils/mathRenderer';
import { getSandboxPlayAudioFile } from '../../utils/reviewAudio';

let cachedSandboxKatexFontCss: string | null = null;
let katexFontCssPromise: Promise<string> | null = null;

async function loadSandboxKatexFontCss(): Promise<string> {
  if (cachedSandboxKatexFontCss !== null) return cachedSandboxKatexFontCss;
  if (!isAnkiNativeEnv()) return '';
  if (!katexFontCssPromise) {
    katexFontCssPromise = callAnki<{ css?: string }>('get_katex_font_css')
      .then((res) => {
        const css = String(res?.css || '');
        if (css) cachedSandboxKatexFontCss = css;
        katexFontCssPromise = null;
        return css;
      })
      .catch(() => {
        katexFontCssPromise = null;
        return '';
      });
  }
  return katexFontCssPromise;
}

interface SandboxCardFrameProps {
  cardId: string;
  cardOrd?: number;
  frontHtml: string;
  backHtml: string;
  cssText: string;
  headHtml?: string;
  mediaHttpBaseUrl?: string;
  preloadScripts?: string[];
  isFlipped: boolean;
  isDark: boolean;
  audioFiles?: string[];
  frontAudioFiles?: string[];
  backAudioFiles?: string[];
  sandboxQuestionAudioFiles?: string[];
  sandboxAnswerAudioFiles?: string[];
  contentScale?: number;
  onImageZoom?: (target: { src: string; alt?: string }) => void;
}

export function normalizeSandboxHttpBaseUrl(raw?: string): string {
  const clean = String(raw || '').trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return '';
  return clean.endsWith('/') ? clean : `${clean}/`;
}

export function sanitizeSandboxPreloadScripts(urls?: string[]): string[] {
  if (!Array.isArray(urls) || urls.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of urls) {
    const clean = String(item || '').trim();
    if (!clean || !/^https?:\/\//i.test(clean)) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const CSS_TOKEN_OR_VH_RE =
  /\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|url\(\s*(?:[^)"']|\\[\s\S])*\s*\)|(?<![a-zA-Z0-9_-])(-?(?:\d+(?:\.\d+)?|\.\d+))(?:d|s|l)?vh(?![a-zA-Z0-9_-])/gi;

/**
 * Rewrites CSS viewport-height units (`vh`/`dvh`/`svh`/`lvh`) into a fixed parent-derived
 * CSS variable (`--anki-studio-vh`) so templates with `min-height: 100vh` cannot create an
 * auto-resize feedback loop inside the height-synced sandbox iframe.
 */
export function stabilizeSandboxViewportUnits(cssText: string): string {
  if (!cssText || !/vh/i.test(cssText)) return cssText || '';
  return cssText.replace(CSS_TOKEN_OR_VH_RE, (match, num?: string) => {
    if (num === undefined) return match;
    return `calc(${num} * var(--anki-studio-vh, 5.4px))`;
  });
}

/**
 * Applies `stabilizeSandboxViewportUnits` to `<style>` blocks and inline `style="..."`
 * attributes inside card HTML while leaving `<script>` code untouched.
 */
export function stabilizeSandboxInlineStyles(html: string): string {
  if (!html || !/vh/i.test(html)) return html || '';
  const parts = html.split(/(<script\b[^>]*>[\s\S]*?<\/script>)/gi);
  for (let i = 0; i < parts.length; i += 2) {
    let chunk = parts[i];
    if (!chunk || !/vh/i.test(chunk)) continue;
    chunk = chunk.replace(
      /(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi,
      (_m, open: string, body: string, close: string) =>
        `${open}${stabilizeSandboxViewportUnits(body)}${close}`
    );
    chunk = chunk.replace(
      /(<[a-zA-Z][^>]*?\bstyle\s*=\s*)(["'])([\s\S]*?)\2/gi,
      (_m, prefix: string, quote: string, val: string) =>
        `${prefix}${quote}${stabilizeSandboxViewportUnits(val)}${quote}`
    );
    parts[i] = chunk;
  }
  return parts.join('');
}

/** Derives 1vh (in px) from the outer Anki window height rather than the iframe's own height. */
export function computeSandboxVhPx(viewportHeight?: number): number {
  const vh =
    typeof viewportHeight === 'number' && Number.isFinite(viewportHeight) && viewportHeight > 0
      ? viewportHeight
      : typeof window !== 'undefined' && Number.isFinite(window.innerHeight) && window.innerHeight > 0
      ? window.innerHeight
      : 780;
  const stageH = Math.max(360, Math.min(760, vh - 240));
  return Math.round((stageH / 100) * 100) / 100;
}

export interface BuildSandboxSrcDocParams {
  cardId: string;
  cardOrd?: number;
  initialBody: string;
  cssText: string;
  headHtml?: string;
  isDark: boolean;
  initialZoom: number;
  initialIsFlipped?: boolean;
  initialVhPx?: number;
  mediaHttpBaseUrl?: string;
  preloadScripts?: string[];
  katexFontCss?: string;
}

export function buildSandboxSrcDoc({
  cardId,
  cardOrd,
  initialBody,
  cssText,
  headHtml,
  isDark,
  initialZoom,
  initialIsFlipped = false,
  initialVhPx,
  mediaHttpBaseUrl,
  preloadScripts,
  katexFontCss,
}: BuildSandboxSrcDocParams): string {
  const safeCardOrd =
    typeof cardOrd === 'number' && Number.isFinite(cardOrd) && cardOrd >= 1
      ? Math.floor(cardOrd)
      : 1;
  const safeVhPx =
    typeof initialVhPx === 'number' && Number.isFinite(initialVhPx) && initialVhPx > 0
      ? Math.round(initialVhPx * 100) / 100
      : 5.4;
  const themeClass = isDark ? 'nightMode night_mode' : '';
  const bodyClass = [`card`, `card${safeCardOrd}`, themeClass].filter(Boolean).join(' ');
  const textColor = isDark ? '#EFEFF5' : '#1D1D1F';
  const normalizedBase = normalizeSandboxHttpBaseUrl(mediaHttpBaseUrl);
  const safePreloadScripts = sanitizeSandboxPreloadScripts(preloadScripts);
  const stabilizedCssText = stabilizeSandboxViewportUnits(cssText || '');
  const stabilizedHeadHtml = stabilizeSandboxInlineStyles(headHtml || '');
  const stabilizedInitialBody = stabilizeSandboxInlineStyles(
    renderLatexInSandboxHtml(initialBody)
  );
  const strippedCss = (cssText || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const templateDefinesClozeStyle = /(?:^|[^a-zA-Z0-9_-])\.cloze(?![a-zA-Z0-9_-])/.test(strippedCss);
  const needsDarkClozeRescue =
    templateDefinesClozeStyle &&
    !/\.night(?:Mode|_mode)[^{]*\.cloze(?![a-zA-Z0-9_-])/i.test(strippedCss) &&
    /\.cloze\s*\{[^}]*(?:^|[;\s])color\s*:\s*(?:blue|black|#000(?:000)?|#0000ff|#00f)\b/i.test(
      strippedCss
    );
  const clozeFallbackCss = templateDefinesClozeStyle
    ? `:where(.cloze) {
    font-weight: 600;
  }${
    needsDarkClozeRescue
      ? `
  .nightMode .cloze,
  .night_mode .cloze {
    color: #98CCFD;
  }`
      : ''
  }`
    : `:where(.cloze) {
    font-weight: 600;
    color: #235F9F;
    background: #D9E8F6;
    padding: 1px 6px;
    border-radius: 5px;
  }
  :where(.cloze[data-cloze]) {
    border: 1px solid #B0D0EF;
  }
  :where(.cloze:not([data-cloze])) {
    color: #2F9461;
    background: #EAF6F0;
  }
  :where(.nightMode .cloze, .night_mode .cloze) {
    color: #98CCFD;
    background: rgba(62, 138, 217, 0.24);
  }
  :where(.nightMode .cloze[data-cloze], .night_mode .cloze[data-cloze]) {
    border-color: rgba(152, 204, 253, 0.38);
  }
  :where(.nightMode .cloze:not([data-cloze]), .night_mode .cloze:not([data-cloze])) {
    color: #3FAE78;
    background: rgba(63, 174, 120, 0.16);
  }`;

  const storageShimTag = `<script>
// 沙盒 iframe 处于隔离源，直接读写 window.localStorage / sessionStorage 会抛 SecurityError。
// 在保持隔离边界不变的前提下提供内存级 Storage 垫片（支持 Object.keys 与属性访问），
// 让依赖存储的第三方模板（如 Cloze Overlapping 随机顺序、JLPT、Persistence 等）正常执行并在正反面间保持状态。
(function () {
  function createMemoryStorage() {
    var store = Object.create(null);
    var methods = {
      getItem: function (key) {
        var k = String(key);
        return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null;
      },
      setItem: function (key, value) {
        store[String(key)] = String(value);
      },
      removeItem: function (key) {
        delete store[String(key)];
      },
      clear: function () {
        Object.keys(store).forEach(function (k) {
          delete store[k];
        });
      },
      key: function (index) {
        var keys = Object.keys(store);
        var i = Number(index);
        return i >= 0 && i < keys.length ? keys[i] : null;
      }
    };
    if (typeof Proxy === 'function') {
      return new Proxy({}, {
        get: function (_target, prop) {
          if (prop === 'length') return Object.keys(store).length;
          if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(methods, prop)) {
            return methods[prop];
          }
          if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(store, prop)) {
            return store[prop];
          }
          return undefined;
        },
        set: function (_target, prop, value) {
          if (typeof prop === 'string' && prop !== 'length' && !Object.prototype.hasOwnProperty.call(methods, prop)) {
            store[prop] = String(value);
            return true;
          }
          return false;
        },
        deleteProperty: function (_target, prop) {
          if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(store, prop)) {
            delete store[prop];
          }
          return true;
        },
        has: function (_target, prop) {
          return (
            prop === 'length' ||
            (typeof prop === 'string' &&
              (Object.prototype.hasOwnProperty.call(methods, prop) ||
                Object.prototype.hasOwnProperty.call(store, prop)))
          );
        },
        ownKeys: function () {
          return Object.keys(store);
        },
        getOwnPropertyDescriptor: function (_target, prop) {
          if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(store, prop)) {
            return { enumerable: true, configurable: true, writable: true, value: store[prop] };
          }
          return undefined;
        }
      });
    }
    Object.defineProperty(methods, 'length', {
      enumerable: false,
      get: function () {
        return Object.keys(store).length;
      }
    });
    return methods;
  }
  ['localStorage', 'sessionStorage'].forEach(function (propName) {
    try {
      var nativeStore = window[propName];
      if (nativeStore) {
        nativeStore.setItem('__anki_studio_storage_probe__', '1');
        nativeStore.removeItem('__anki_studio_storage_probe__');
        return;
      }
    } catch (e) {}
    try {
      var memStore = createMemoryStorage();
      Object.defineProperty(window, propName, {
        configurable: true,
        enumerable: true,
        get: function () {
          return memStore;
        }
      });
    } catch (e) {}
  });
})();
</script>`;

  const relativeScriptResolverTag = normalizedBase
    ? `<script>
// 仅拦截 <script> 的相对路径赋值并补上本地 HTTP 媒体基址（如 Enhanced Cloze 动态加载 _jquery.min.js），
// 刻意不注入 base 标签，避免破坏页面内的 href="#" 锚点与内联 SVG url(#id) 引用。
(function () {
  var base = ${JSON.stringify(normalizedBase)};
  function resolveRelScript(val) {
    if (typeof val !== 'string') return val;
    var s = val.trim();
    if (!s || /^(?:https?:|\/\/|data:|blob:|file:|\/)/i.test(s)) return val;
    return base + s.replace(/^\.\//, '');
  }
  try {
    var desc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
    if (desc && typeof desc.set === 'function') {
      Object.defineProperty(HTMLScriptElement.prototype, 'src', {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set: function (v) { return desc.set.call(this, resolveRelScript(v)); }
      });
    }
  } catch (e) {}
  try {
    var origSetAttr = HTMLScriptElement.prototype.setAttribute;
    if (typeof origSetAttr === 'function') {
      HTMLScriptElement.prototype.setAttribute = function (name, value) {
        if (typeof name === 'string' && name.toLowerCase() === 'src') {
          return origSetAttr.call(this, name, resolveRelScript(String(value)));
        }
        return origSetAttr.call(this, name, value);
      };
    }
  } catch (e) {}
})();
</script>`
    : '';

  const preloadScriptTags = safePreloadScripts
    .map((src) => `<script src="${escapeHtmlAttr(src)}"></script>`)
    .join('\n');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root {
    --anki-studio-vh: ${safeVhPx}px;
  }
  html {
    margin: 0;
    padding: 0;
    height: auto !important;
    min-height: 0 !important;
    background: transparent;
    overflow-x: hidden;
    overflow-y: hidden;
    overscroll-behavior-x: none;
  }
  body {
    margin: 0;
    padding: 0;
    background: transparent;
    color: ${textColor};
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", "WenQuanYi Micro Hei", sans-serif;
    overscroll-behavior-x: none;
  }
  .card {
    background: transparent;
    box-sizing: border-box;
    max-width: 100%;
    overflow-wrap: break-word;
  }
  .card.nightMode,
  .card.night_mode {
    background: transparent;
    color: #EFEFF5;
  }
  #qa {
    zoom: ${initialZoom};
  }
  img {
    max-width: 100%;
    height: auto;
    cursor: zoom-in;
  }
  a img, button img, [onclick] img {
    cursor: pointer;
  }
  #image-occlusion-container {
    position: relative;
    display: inline-block;
    margin: 0 auto;
    max-width: 100%;
    line-height: 0;
  }
  #image-occlusion-container img {
    display: block;
    max-width: 100%;
    height: auto;
  }
  #image-occlusion-canvas {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
  ${clozeFallbackCss}
  .cloze-inactive {
    font-weight: inherit;
    color: inherit;
  }
  .anki-math-inline {
    display: inline;
    color: inherit;
    background: transparent;
    padding: 0;
    border: 0;
    vertical-align: baseline;
  }
  .anki-math-inline .katex {
    font-size: 1.08em;
  }
  .anki-math-display {
    display: block;
    margin: 0.75em 0;
    text-align: center;
    color: inherit;
    background: transparent;
    border: 0;
    padding: 0;
    overflow-x: auto;
    overflow-y: hidden;
    max-width: 100%;
  }
  .anki-math-display .katex-display {
    margin: 0;
  }
  .anki-math-display .katex {
    font-size: 1.08em;
  }
  .anki-math-error {
    color: #c43643;
  }
  .nightMode .katex-error,
  .night_mode .katex-error {
    color: #f27782 !important;
  }
</style>
<style id="anki-katex-fonts">${katexFontCss || ''}</style>
<style id="anki-katex-layout">${KATEX_SANDBOX_LAYOUT_CSS}</style>
<style id="anki-model-css">
${stabilizedCssText}
</style>
${storageShimTag}
${relativeScriptResolverTag}
${preloadScriptTags}
<script>
// 部分中文选择题/刷题模板（如「选择题模板（单选多选自动匹配）」）依赖作者配套
// 插件注入的全局状态 gData；缺失时模板脚本会直接抛 ReferenceError，选项列表与
// 判分全部失效。这里在沙盒里预置一个中性兼容对象，让这类模板可以独立运行。
(function () {
  if (typeof window.gData === 'undefined') {
    window.gData = {
      clickedValues: [],
      correct: 0,
      total: 0,
      sum: 0,
      score: 0,
      clickNum: 0,
      options: [],
      correctanswer: [],
      list: '',
    };
  }
})();
</script>
<script>
(function() {
  window.pycmd = function(cmd) {
    try {
      parent.postMessage({
        type: 'anki-sandbox-pycmd',
        cardId: ${JSON.stringify(cardId)},
        cmd: String(cmd || '')
      }, '*');
    } catch (e) {}
  };
  window.ankiPlatform = 'desktop';

  // Anki 原生「图片遮盖（Image Occlusion）」模板会调用 anki.imageOcclusion.setup()，
  // 缺失时会在 #err 报错「加载图片遮盖时候出错」且不绘制任何遮罩。
  // 这里在沙盒中提供与 Anki 26 reviewer.js 同口径的轻量 canvas 垫片，
  // 覆盖 rect / ellipse / polygon / text、CSS 变量配色与 #toggle / M 键切换遮罩。
  (function () {
    var ioMasksHidden = false;
    var ioLastOpts = null;
    var ioKeyBound = false;
    var ioResizeObserver = null;

    function parseBorderSpec(raw, fallbackWidth, fallbackColor) {
      var parts = String(raw || '').trim().split(/\\s+/).filter(Boolean);
      var w = parts.length > 0 ? parseFloat(parts[0]) : NaN;
      var c = parts.length > 1 ? parts.slice(1).join(' ') : '';
      return {
        width: isNaN(w) ? fallbackWidth : w,
        color: c || fallbackColor
      };
    }

    function readIoProperties(canvas) {
      var fallback = {
        activeShapeColor: '#ff8e8e',
        inActiveShapeColor: '#ffeba2',
        highlightShapeColor: '#ff8e8e00',
        activeBorder: { width: 1, color: '#212121' },
        inActiveBorder: { width: 1, color: '#212121' },
        highlightShapeBorder: { width: 1, color: '#ff8e8e' }
      };
      if (!canvas) return fallback;
      try {
        var cs = window.getComputedStyle(canvas);
        var activeColor = (cs.getPropertyValue('--active-shape-color') || '').trim();
        var inactiveColor = (cs.getPropertyValue('--inactive-shape-color') || '').trim();
        var highlightColor = (cs.getPropertyValue('--highlight-shape-color') || '').trim();
        return {
          activeShapeColor: activeColor || fallback.activeShapeColor,
          inActiveShapeColor: inactiveColor || fallback.inActiveShapeColor,
          highlightShapeColor: highlightColor || fallback.highlightShapeColor,
          activeBorder: parseBorderSpec(cs.getPropertyValue('--active-shape-border'), 1, '#212121'),
          inActiveBorder: parseBorderSpec(cs.getPropertyValue('--inactive-shape-border'), 1, '#212121'),
          highlightShapeBorder: parseBorderSpec(cs.getPropertyValue('--highlight-shape-border'), 1, '#ff8e8e')
        };
      } catch (e) {
        return fallback;
      }
    }

    function parseIoShape(el) {
      if (!el || !el.dataset) return null;
      var kind = String(el.dataset.shape || '').toLowerCase();
      if (kind !== 'rect' && kind !== 'ellipse' && kind !== 'polygon' && kind !== 'text') {
        return null;
      }
      var left = parseFloat(el.dataset.left);
      var top = parseFloat(el.dataset.top);
      var angle = parseFloat(el.dataset.angle);
      var base = {
        kind: kind,
        occludeInactive: el.dataset.occludeinactive === '1',
        ordinal: parseInt(el.dataset.ordinal || '1', 10) || 1,
        left: isNaN(left) ? 0 : left,
        top: isNaN(top) ? 0 : top,
        angle: isNaN(angle) ? 0 : angle,
        fill: el.dataset.fill || ''
      };
      if (kind === 'rect') {
        base.width = parseFloat(el.dataset.width) || 0;
        base.height = parseFloat(el.dataset.height) || 0;
        return base.width > 0 && base.height > 0 ? base : null;
      }
      if (kind === 'ellipse') {
        base.rx = parseFloat(el.dataset.rx) || 0;
        base.ry = parseFloat(el.dataset.ry) || 0;
        return base.rx > 0 && base.ry > 0 ? base : null;
      }
      if (kind === 'polygon') {
        var pts = String(el.dataset.points || '')
          .trim()
          .split(/\\s+/)
          .map(function (pair) {
            var seg = pair.split(',');
            return { x: parseFloat(seg[0]), y: parseFloat(seg[1]) };
          })
          .filter(function (pt) {
            return !isNaN(pt.x) && !isNaN(pt.y);
          });
        if (pts.length < 3) return null;
        base.points = pts;
        return base;
      }
      base.text = String(el.dataset.text || '');
      base.scaleX = parseFloat(el.dataset.scale) || 1;
      base.scaleY = base.scaleX;
      base.fontSize = parseFloat(el.dataset.fontSize) || 0;
      return base;
    }

    function collectIoShapes(selector) {
      var nodes = Array.prototype.slice.call(document.querySelectorAll(selector));
      var out = [];
      for (var i = 0; i < nodes.length; i++) {
        var parsed = parseIoShape(nodes[i]);
        if (parsed) out.push(parsed);
      }
      return out;
    }

    function drawIoShape(params) {
      var ctx = params.context;
      var size = params.size;
      var shape = params.shape;
      var fill = params.fill;
      var stroke = params.stroke;
      var strokeWidth = params.strokeWidth || 0;
      if (!ctx || !size || !shape) return;
      var left = shape.left * size.width;
      var top = shape.top * size.height;
      var rad = (shape.angle || 0) * Math.PI / 180;
      ctx.save();
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = strokeWidth;
      if (shape.kind === 'rect') {
        var w = shape.width * size.width;
        var h = shape.height * size.height;
        if (rad) {
          ctx.translate(left, top);
          ctx.rotate(rad);
          ctx.translate(-left, -top);
        }
        ctx.fillRect(left, top, w, h);
        if (strokeWidth > 0) ctx.strokeRect(left, top, w, h);
      } else if (shape.kind === 'ellipse') {
        var rx = shape.rx * size.width;
        var ry = shape.ry * size.height;
        if (rad) {
          ctx.translate(left, top);
          ctx.rotate(rad);
          ctx.translate(-left, -top);
        }
        ctx.beginPath();
        ctx.ellipse(left + rx, top + ry, rx, ry, 0, 0, Math.PI * 2, false);
        ctx.closePath();
        ctx.fill();
        if (strokeWidth > 0) ctx.stroke();
      } else if (shape.kind === 'polygon' && shape.points && shape.points.length >= 3) {
        var minX = shape.points[0].x * size.width;
        var minY = shape.points[0].y * size.height;
        for (var p = 1; p < shape.points.length; p++) {
          var sx = shape.points[p].x * size.width;
          var sy = shape.points[p].y * size.height;
          if (sx < minX) minX = sx;
          if (sy < minY) minY = sy;
        }
        ctx.translate(left - minX, top - minY);
        ctx.beginPath();
        ctx.moveTo(shape.points[0].x * size.width, shape.points[0].y * size.height);
        for (var q = 1; q < shape.points.length; q++) {
          ctx.lineTo(shape.points[q].x * size.width, shape.points[q].y * size.height);
        }
        ctx.closePath();
        ctx.fill();
        if (strokeWidth > 0) ctx.stroke();
      } else if (shape.kind === 'text' && shape.text) {
        var fontPx = shape.fontSize ? shape.fontSize * size.height : 16;
        ctx.font = fontPx + 'px sans-serif';
        ctx.textBaseline = 'top';
        ctx.scale(shape.scaleX || 1, shape.scaleY || 1);
        var tx = left / (shape.scaleX || 1);
        var ty = top / (shape.scaleY || 1);
        if (rad) {
          ctx.translate(tx, ty);
          ctx.rotate(rad);
          ctx.translate(-tx, -ty);
        }
        var lines = shape.text.split('\\n');
        var lineH = fontPx * 1.3;
        var maxW = 0;
        for (var li = 0; li < lines.length; li++) {
          var mW = ctx.measureText(lines[li]).width;
          if (mW > maxW) maxW = mW;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(tx, ty, maxW + 6, lines.length * lineH + 4);
        ctx.fillStyle = shape.fill || '#000000';
        for (var lj = 0; lj < lines.length; lj++) {
          ctx.fillText(lines[lj], tx + 3, ty + 2 + lj * lineH);
        }
      }
      ctx.restore();
    }

    function renderIoCanvas(opts) {
      var canvas = document.getElementById('image-occlusion-canvas');
      var container = document.getElementById('image-occlusion-container');
      var img = container ? container.querySelector('img') : null;
      if (!canvas || !container || !img) return;
      var cssW = Math.round(img.clientWidth || canvas.clientWidth || img.naturalWidth || 0);
      var cssH = Math.round(img.clientHeight || canvas.clientHeight || img.naturalHeight || 0);
      if (cssW <= 0 || cssH <= 0) return;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var targetW = Math.max(1, Math.round(cssW * dpr));
      var targetH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      var filterFn = function (shape) {
        return ioMasksHidden ? shape.kind === 'text' : true;
      };
      var activeShapes = collectIoShapes('.cloze').filter(filterFn);
      var inactiveShapes = collectIoShapes('.cloze-inactive').filter(filterFn);
      var highlightShapes = collectIoShapes('.cloze-highlight').filter(filterFn);
      var props = readIoProperties(canvas);
      if (opts && typeof opts.onWillDrawShapes === 'function') {
        try {
          var patched = opts.onWillDrawShapes(
            { activeShapes: activeShapes, inactiveShapes: inactiveShapes, highlightShapes: highlightShapes, properties: props },
            ctx
          );
          if (patched) {
            activeShapes = patched.activeShapes || activeShapes;
            inactiveShapes = patched.inactiveShapes || inactiveShapes;
            highlightShapes = patched.highlightShapes || highlightShapes;
            props = patched.properties || props;
          }
        } catch (e) {}
      }
      var drawSize = { width: cssW, height: cssH };
      for (var i = 0; i < activeShapes.length; i++) {
        drawIoShape({
          context: ctx,
          size: drawSize,
          shape: activeShapes[i],
          fill: props.activeShapeColor,
          stroke: props.activeBorder.color,
          strokeWidth: props.activeBorder.width
        });
      }
      for (var j = 0; j < inactiveShapes.length; j++) {
        if (!inactiveShapes[j].occludeInactive) continue;
        drawIoShape({
          context: ctx,
          size: drawSize,
          shape: inactiveShapes[j],
          fill: inactiveShapes[j].fill || props.inActiveShapeColor,
          stroke: props.inActiveBorder.color,
          strokeWidth: props.inActiveBorder.width
        });
      }
      for (var k = 0; k < highlightShapes.length; k++) {
        drawIoShape({
          context: ctx,
          size: drawSize,
          shape: highlightShapes[k],
          fill: props.highlightShapeColor,
          stroke: props.highlightShapeBorder.color,
          strokeWidth: props.highlightShapeBorder.width
        });
      }
      if (opts && typeof opts.onDidDrawShapes === 'function') {
        try {
          opts.onDidDrawShapes(
            { activeShapes: activeShapes, inactiveShapes: inactiveShapes, highlightShapes: highlightShapes, properties: props },
            ctx
          );
        } catch (e) {}
      }
      reportHeight();
    }

    function toggleIoMasks() {
      ioMasksHidden = !ioMasksHidden;
      renderIoCanvas(ioLastOpts);
    }

    function setupImageOcclusion(opts) {
      ioMasksHidden = false;
      ioLastOpts = opts || null;
      var errEl = document.getElementById('err');
      if (errEl) errEl.innerHTML = '';

      var toggleBtn = document.getElementById('toggle');
      if (toggleBtn) {
        if (document.querySelector('[data-occludeinactive="1"]')) {
          toggleBtn.style.display = '';
          if (!toggleBtn.getAttribute('data-anki-io-bound')) {
            toggleBtn.setAttribute('data-anki-io-bound', '1');
            toggleBtn.addEventListener('click', toggleIoMasks);
          }
        } else {
          toggleBtn.style.display = 'none';
        }
      }
      if (!ioKeyBound) {
        ioKeyBound = true;
        window.addEventListener('keydown', function (ev) {
          var btn = document.getElementById('toggle');
          if (btn && btn.style.display !== 'none' && ev.key === 'M') {
            toggleIoMasks();
          }
        });
      }

      var container = document.getElementById('image-occlusion-container');
      var img = container ? container.querySelector('img') : null;
      if (!img) return;

      var drawNow = function () {
        requestAnimationFrame(function () {
          renderIoCanvas(ioLastOpts);
        });
      };

      if (typeof ResizeObserver !== 'undefined') {
        try {
          if (ioResizeObserver) ioResizeObserver.disconnect();
          ioResizeObserver = new ResizeObserver(function () {
            renderIoCanvas(ioLastOpts);
          });
          ioResizeObserver.observe(img);
        } catch (e) {}
      }

      if (img.complete && img.naturalWidth > 0) {
        drawNow();
      } else {
        img.addEventListener('load', drawNow, { once: true });
        img.addEventListener('error', drawNow, { once: true });
      }
    }

    if (!window.anki || typeof window.anki !== 'object') {
      window.anki = {};
    }
    if (!window.anki.imageOcclusion) {
      window.anki.imageOcclusion = {
        setup: setupImageOcclusion,
        drawShape: drawIoShape
      };
    }
  })();

  function runScriptsIn(container) {
    if (!container) return;
    var scripts = Array.prototype.slice.call(container.querySelectorAll('script'));
    scripts.forEach(function(oldScript) {
      var newScript = document.createElement('script');
      newScript.async = false;
      Array.prototype.slice.call(oldScript.attributes).forEach(function(attr) {
        newScript.setAttribute(attr.name, attr.value);
      });
      newScript.textContent = oldScript.textContent;
      if (oldScript.parentNode) {
        oldScript.parentNode.replaceChild(newScript, oldScript);
      }
    });
  }

  var lastReportedHeight = 0;
  var lastReportTs = 0;
  var roGrowthStreak = 0;
  var roGrowthLocked = false;
  function reportHeight(source) {
    var src = typeof source === 'string' ? source : 'other';
    var qa = document.getElementById('qa');
    var body = document.body;
    var docEl = document.documentElement;
    if (!body || !docEl) return;
    if (src !== 'resize-observer') {
      roGrowthStreak = 0;
      roGrowthLocked = false;
    }
    var bodyMarginY = 0;
    var bodyPadBorderY = 0;
    try {
      var bodyCs = window.getComputedStyle(body);
      bodyMarginY =
        Math.max(0, parseFloat(bodyCs.marginTop) || 0) +
        Math.max(0, parseFloat(bodyCs.marginBottom) || 0);
      bodyPadBorderY =
        Math.max(0, parseFloat(bodyCs.paddingTop) || 0) +
        Math.max(0, parseFloat(bodyCs.paddingBottom) || 0) +
        Math.max(0, parseFloat(bodyCs.borderTopWidth) || 0) +
        Math.max(0, parseFloat(bodyCs.borderBottomWidth) || 0);
    } catch (e) {}
    var qaH = 0;
    if (qa) {
      var rect = qa.getBoundingClientRect ? qa.getBoundingClientRect() : null;
      qaH = Math.max(
        qa.scrollHeight || 0,
        qa.offsetHeight || 0,
        rect && rect.height ? rect.height : 0
      );
    }
    var contentH = qa
      ? Math.max(qaH + bodyMarginY + bodyPadBorderY, (body.scrollHeight || 0) + bodyMarginY)
      : Math.max((body.scrollHeight || 0) + bodyMarginY, (body.offsetHeight || 0) + bodyMarginY);
    var winH = (typeof window !== 'undefined' && Number(window.innerHeight)) || 0;
    var fitsViewportCleanly =
      winH > 0 &&
      Math.abs(contentH - winH) <= 2 &&
      (docEl.scrollHeight || 0) <= winH + 1;
    var targetH = fitsViewportCleanly ? winH : Math.ceil(contentH + 4);
    var clamped = Math.max(120, Math.min(4200, targetH));

    if (src === 'resize-observer') {
      if (roGrowthLocked && clamped > lastReportedHeight) {
        return;
      }
      var nowTs = Date.now();
      if (
        lastReportedHeight > 0 &&
        clamped > lastReportedHeight + 1 &&
        winH > 0 &&
        Math.abs(winH - lastReportedHeight) <= 12 &&
        nowTs - lastReportTs < 500
      ) {
        roGrowthStreak += 1;
        if (roGrowthStreak >= 3) {
          roGrowthLocked = true;
          return;
        }
      } else if (clamped <= lastReportedHeight) {
        roGrowthStreak = 0;
      }
    }

    if (Math.abs(clamped - lastReportedHeight) >= 2) {
      lastReportedHeight = clamped;
      lastReportTs = Date.now();
      parent.postMessage({
        type: 'anki-sandbox-height',
        cardId: ${JSON.stringify(cardId)},
        height: clamped
      }, '*');
    }
  }

  function bindMediaLoadEvents(root) {
    if (!root) return;
    Array.prototype.slice.call(root.querySelectorAll('img')).forEach(function(img) {
      if (!img.complete) {
        img.addEventListener('load', function() { reportHeight('media'); }, { once: true });
        img.addEventListener('error', function() { reportHeight('media'); }, { once: true });
      }
    });
  }

  var sandboxIsFlipped = ${initialIsFlipped ? 'true' : 'false'};

  window.addEventListener('message', function(ev) {
    var data = ev.data;
    if (!data || data.cardId !== ${JSON.stringify(cardId)}) return;
    if (data.type === 'anki-sandbox-vh') {
      var vhNum = Number(data.vhPx);
      if (vhNum > 0 && isFinite(vhNum) && document.documentElement && document.documentElement.style) {
        document.documentElement.style.setProperty('--anki-studio-vh', vhNum + 'px');
        requestAnimationFrame(function() { reportHeight('vh'); });
      }
      return;
    }
    if (data.type === 'anki-sandbox-katex-fonts') {
      var fontsEl = document.getElementById('anki-katex-fonts');
      if (fontsEl && typeof data.css === 'string' && fontsEl.textContent !== data.css) {
        fontsEl.textContent = data.css;
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(function() {
            reportHeight('fonts');
            setTimeout(function() { reportHeight('fonts'); }, 40);
          }).catch(function() {});
        } else {
          requestAnimationFrame(function() { reportHeight('fonts'); });
        }
      }
      return;
    }
    if (data.type === 'anki-sandbox-scale') {
      var qaEl = document.getElementById('qa');
      if (qaEl) {
        qaEl.style.zoom = String(data.scale || 1);
        requestAnimationFrame(function() {
          reportHeight('scale');
          setTimeout(function() { reportHeight('scale'); }, 60);
        });
      }
      return;
    }
    if (data.type !== 'anki-sandbox-flip') return;
    sandboxIsFlipped = Boolean(data.isFlipped);
    var qa = document.getElementById('qa');
    if (!qa) return;
    qa.innerHTML = data.html || '';
    runScriptsIn(qa);
    bindMediaLoadEvents(qa);
    requestAnimationFrame(function() {
      reportHeight('flip');
      setTimeout(function() { reportHeight('flip'); }, 60);
    });
  });

  function hasInnerHorizontalScroller(target, rawDeltaX) {
    var node = target && target.nodeType === 1 ? target : (target && target.parentElement ? target.parentElement : null);
    while (node && node !== document.documentElement) {
      if (node.scrollWidth > node.clientWidth + 1) {
        var ov = '';
        try {
          ov = window.getComputedStyle(node).overflowX || '';
        } catch (err) {}
        if (ov === 'auto' || ov === 'scroll' || ov === 'overlay') {
          var maxLeft = node.scrollWidth - node.clientWidth;
          if (rawDeltaX > 0 && node.scrollLeft < maxLeft - 1) return true;
          if (rawDeltaX < 0 && node.scrollLeft > 1) return true;
          if (node.scrollLeft > 1 && node.scrollLeft < maxLeft - 1) return true;
        }
      }
      node = node.parentElement;
    }
    return false;
  }

  function hasInnerVerticalScroller(target, rawDeltaY) {
    var node = target && target.nodeType === 1 ? target : (target && target.parentElement ? target.parentElement : null);
    while (node && node !== document.documentElement) {
      if (node.scrollHeight > node.clientHeight + 1) {
        var ov = '';
        try {
          ov = window.getComputedStyle(node).overflowY || '';
        } catch (err) {}
        if (ov === 'auto' || ov === 'scroll' || ov === 'overlay') {
          var maxTop = node.scrollHeight - node.clientHeight;
          if (rawDeltaY > 0 && node.scrollTop < maxTop - 1) return true;
          if (rawDeltaY < 0 && node.scrollTop > 1) return true;
          if (node.scrollTop > 1 && node.scrollTop < maxTop - 1) return true;
        }
      }
      node = node.parentElement;
    }
    var se = document.scrollingElement || document.documentElement;
    if (se && se.scrollHeight > se.clientHeight + 1 && se.scrollTop > 1) {
      return true;
    }
    return false;
  }

  var horizPreventUntil = 0;

  window.addEventListener('wheel', function(e) {
    if (e.ctrlKey || e.metaKey) {
      parent.postMessage({
        type: 'anki-sandbox-pinch',
        cardId: ${JSON.stringify(cardId)}
      }, '*');
      return;
    }
    if (e.deltaMode !== 0) return;
    var t = e.target;
    var isTyping = Boolean(
      t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
    );
    if (isTyping) return;
    var now = Date.now();
    var absX = Math.abs(e.deltaX || 0);
    var absY = Math.abs(e.deltaY || 0);
    var dy = e.deltaY || 0;
    var innerHScroll = absX >= 0.01 ? hasInnerHorizontalScroller(t, e.deltaX || 0) : false;
    var innerVScroll = absY >= 0.01 ? hasInnerVerticalScroller(t, dy) : false;
    var strongHoriz = !innerHScroll && absX > absY * 1.35 && absX >= 0.8;
    if (strongHoriz) {
      horizPreventUntil = now + 220;
      e.preventDefault();
    } else if (!innerHScroll && now < horizPreventUntil && absX >= 0.25 && absX >= absY * 0.45) {
      horizPreventUntil = now + 180;
      e.preventDefault();
    } else if (absY > absX * 1.35 && absY >= 4) {
      horizPreventUntil = 0;
    }
    parent.postMessage({
      type: 'anki-sandbox-wheel',
      cardId: ${JSON.stringify(cardId)},
      deltaX: Number(e.deltaX || 0),
      deltaY: Number(e.deltaY || 0),
      deltaMode: Number(e.deltaMode || 0),
      hasInnerHScroll: innerHScroll,
      hasInnerVScroll: innerVScroll
    }, '*');
  }, { passive: false });

  function handleSandboxKeydown(e) {
    if (e.defaultPrevented) {
      return;
    }
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
      return;
    }
    var k = e.key;
    var c = e.code || '';
    var isRatingDigit =
      sandboxIsFlipped &&
      !e.metaKey &&
      !e.ctrlKey &&
      (k === '1' || k === '2' || k === '3' || k === '4');
    if (
      k === ' ' ||
      k === 'Enter' ||
      k === 'Escape' ||
      k === 'Tab' ||
      isRatingDigit ||
      k.toLowerCase() === 'r' ||
      k.toLowerCase() === 'e' ||
      (!e.metaKey && !e.ctrlKey && !e.altKey && k.toLowerCase() === 's') ||
      ((e.metaKey || e.ctrlKey) && (
        k.toLowerCase() === 'z' ||
        k.toLowerCase() === 'i' ||
        /^[0-7]$/.test(k) ||
        k === '=' ||
        k === '+' ||
        k === '-' ||
        k === '_' ||
        k === ')' ||
        c === 'Digit0'
      ))
    ) {
      e.preventDefault();
      parent.postMessage({
        type: 'anki-sandbox-key',
        cardId: ${JSON.stringify(cardId)},
        key: k,
        code: c,
        altKey: Boolean(e.altKey),
        metaKey: Boolean(e.metaKey),
        ctrlKey: Boolean(e.ctrlKey),
        shiftKey: Boolean(e.shiftKey)
      }, '*');
    }
  }

  document.addEventListener('DOMContentLoaded', function() {
    window.addEventListener('keydown', handleSandboxKeydown);
    var qa = document.getElementById('qa');
    bindMediaLoadEvents(qa);
    if (typeof ResizeObserver !== 'undefined' && qa) {
      var ro = new ResizeObserver(function() {
        reportHeight('resize-observer');
      });
      ro.observe(qa);
      ro.observe(document.body);
    }
    if (typeof MutationObserver !== 'undefined' && qa) {
      var mo = new MutationObserver(function() {
        reportHeight('mutation');
      });
      mo.observe(qa, { childList: true, subtree: true, attributes: true });
    }
    document.addEventListener('click', function(e) {
      var clickedEl = e.target;
      var interactiveAncestor = null;
      var inIoContainer = false;
      var walk = clickedEl;
      while (walk && walk.nodeType === 1) {
        if (walk.id === 'image-occlusion-container') {
          inIoContainer = true;
        }
        var walkTag = walk.tagName;
        if (walkTag === 'A' || walkTag === 'BUTTON' || (walk.hasAttribute && walk.hasAttribute('onclick'))) {
          interactiveAncestor = walk;
          break;
        }
        walk = walk.parentElement;
      }
      if (clickedEl && clickedEl.tagName === 'IMG' && !interactiveAncestor && !(inIoContainer && !sandboxIsFlipped)) {
        var imgSrc = clickedEl.currentSrc || clickedEl.src || '';
        if (imgSrc) {
          e.preventDefault();
          parent.postMessage({
            type: 'anki-sandbox-img-zoom',
            cardId: ${JSON.stringify(cardId)},
            src: imgSrc,
            alt: clickedEl.alt || ''
          }, '*');
          return;
        }
      }
      setTimeout(function() { reportHeight('click'); }, 30);
      setTimeout(function() { reportHeight('click'); }, 150);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function() { reportHeight('fonts'); }).catch(function() {});
    }
    reportHeight('init');
    setTimeout(function() { reportHeight('init'); }, 80);
    setTimeout(function() { reportHeight('init'); }, 250);
  });
})();
</script>
${stabilizedHeadHtml ? `${stabilizedHeadHtml}\n` : ''}</head>
<body class="${bodyClass}">
  <div id="qa">${stabilizedInitialBody}</div>
</body>
</html>`;
}

export const SandboxCardFrame: React.FC<SandboxCardFrameProps> = ({
  cardId,
  cardOrd,
  frontHtml,
  backHtml,
  cssText,
  headHtml,
  mediaHttpBaseUrl,
  preloadScripts,
  isFlipped,
  isDark,
  audioFiles,
  frontAudioFiles,
  backAudioFiles,
  sandboxQuestionAudioFiles,
  sandboxAnswerAudioFiles,
  contentScale = 1,
  onImageZoom,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [frameHeight, setFrameHeight] = useState<number>(280);
  const currentSideHtml = isFlipped ? backHtml : frontHtml;
  const latestSideHtmlRef = useRef<string>(currentSideHtml);
  const latestScaleRef = useRef<number>(contentScale);
  const latestFlippedRef = useRef<boolean>(isFlipped);
  latestSideHtmlRef.current = currentSideHtml;
  latestScaleRef.current = contentScale;
  latestFlippedRef.current = isFlipped;

  // Snapshot the side/scale baked into the most recently generated srcDoc so `onLoad`
  // only replays a flip/scale message when state drifted while the iframe was still loading
  // (preventing double script execution on normal initial loads while catching early flips).
  const bakedSideHtmlRef = useRef<string>(currentSideHtml);
  const bakedFlippedRef = useRef<boolean>(isFlipped);
  const bakedScaleRef = useRef<number>(contentScale);
  const bakedKatexFontsRef = useRef<string>(cachedSandboxKatexFontCss || '');

  const preloadKey = (preloadScripts || []).join('\u0000');

  const hasRenderedMath = useMemo(
    () =>
      renderLatexInSandboxHtml(frontHtml).includes('anki-math-') ||
      renderLatexInSandboxHtml(backHtml).includes('anki-math-'),
    [frontHtml, backHtml]
  );

  const srcDocHtml = useMemo(() => {
    bakedSideHtmlRef.current = latestSideHtmlRef.current;
    bakedFlippedRef.current = latestFlippedRef.current;
    bakedScaleRef.current = latestScaleRef.current;
    bakedKatexFontsRef.current = cachedSandboxKatexFontCss || '';
    return buildSandboxSrcDoc({
      cardId,
      cardOrd,
      initialBody: latestSideHtmlRef.current || '',
      cssText,
      headHtml,
      isDark,
      initialZoom: latestScaleRef.current || 1,
      initialIsFlipped: latestFlippedRef.current,
      initialVhPx: computeSandboxVhPx(),
      mediaHttpBaseUrl,
      preloadScripts,
      katexFontCss: bakedKatexFontsRef.current,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, cardOrd, cssText, headHtml, isDark, mediaHttpBaseUrl, preloadKey]);

  // Reset iframe height cleanly when advancing to a different card so a tall card never stretches the next one
  useEffect(() => {
    setFrameHeight(280);
  }, [cardId]);

  // Keep --anki-studio-vh synchronized with the outer Anki window height (never the iframe's own height)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncVh = () => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage({ type: 'anki-sandbox-vh', cardId, vhPx: computeSandboxVhPx() }, '*');
    };
    window.addEventListener('resize', syncVh);
    return () => window.removeEventListener('resize', syncVh);
  }, [cardId]);

  const handleIframeLoad = () => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (cachedSandboxKatexFontCss && bakedKatexFontsRef.current !== cachedSandboxKatexFontCss) {
      bakedKatexFontsRef.current = cachedSandboxKatexFontCss;
      win.postMessage(
        {
          type: 'anki-sandbox-katex-fonts',
          cardId,
          css: cachedSandboxKatexFontCss,
        },
        '*'
      );
    }
    if (
      latestFlippedRef.current !== bakedFlippedRef.current ||
      latestSideHtmlRef.current !== bakedSideHtmlRef.current
    ) {
      bakedFlippedRef.current = latestFlippedRef.current;
      bakedSideHtmlRef.current = latestSideHtmlRef.current;
      win.postMessage(
        {
          type: 'anki-sandbox-flip',
          cardId,
          isFlipped: latestFlippedRef.current,
          html: stabilizeSandboxInlineStyles(renderLatexInSandboxHtml(latestSideHtmlRef.current)),
        },
        '*'
      );
    }
    if (latestScaleRef.current !== bakedScaleRef.current) {
      bakedScaleRef.current = latestScaleRef.current;
      win.postMessage(
        {
          type: 'anki-sandbox-scale',
          cardId,
          scale: latestScaleRef.current,
        },
        '*'
      );
    }
  };

  // Swap #qa in-place on flip without reloading the iframe (prevents white flash!)
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (isFlipped === bakedFlippedRef.current && currentSideHtml === bakedSideHtmlRef.current) {
      return;
    }
    bakedFlippedRef.current = isFlipped;
    bakedSideHtmlRef.current = currentSideHtml;
    win.postMessage(
      {
        type: 'anki-sandbox-flip',
        cardId,
        isFlipped,
        html: stabilizeSandboxInlineStyles(renderLatexInSandboxHtml(currentSideHtml)),
      },
      '*'
    );
  }, [cardId, isFlipped, currentSideHtml]);

  // Update internal #qa scale live without reloading the iframe
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (contentScale === bakedScaleRef.current) {
      return;
    }
    bakedScaleRef.current = contentScale;
    win.postMessage(
      {
        type: 'anki-sandbox-scale',
        cardId,
        scale: contentScale,
      },
      '*'
    );
  }, [cardId, contentScale]);

  // Listen for height updates, pycmd whitelist commands, image zoom, and forwarded keyboard shortcuts
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || data.cardId !== cardId) return;

      if (data.type === 'anki-sandbox-height' && typeof data.height === 'number') {
        setFrameHeight(Math.max(120, Math.min(4200, Math.round(data.height))));
      } else if (data.type === 'anki-sandbox-img-zoom' && data.src) {
        onImageZoom?.({ src: String(data.src), alt: data.alt ? String(data.alt) : undefined });
      } else if (data.type === 'anki-sandbox-pycmd') {
        const cmd = String(data.cmd || '').trim();
        if (cmd === 'ans' || cmd === 'flip') {
          appActions.flipCard();
        } else if (cmd.startsWith('ease') && /^[1-4]$/.test(cmd.slice(4))) {
          const easeNum = parseInt(cmd.slice(4), 10) as 1 | 2 | 3 | 4;
          appActions.answerCurrentCard(easeNum);
        } else if (cmd.startsWith('play:')) {
          const parts = cmd.split(':');
          const sidePart = parts[1] || 'a';
          const idx = parseInt(parts[2] || '0', 10) || 0;
          const targetAudio = getSandboxPlayAudioFile(
            {
              audioFiles,
              frontAudioFiles,
              backAudioFiles,
              sandboxQuestionAudioFiles,
              sandboxAnswerAudioFiles,
            },
            sidePart,
            idx
          );
          appActions.playAudio(targetAudio);
        }
      } else if (data.type === 'anki-sandbox-key') {
        const synthetic = new KeyboardEvent('keydown', {
          key: data.key,
          code: data.code || '',
          altKey: Boolean(data.altKey),
          metaKey: Boolean(data.metaKey),
          ctrlKey: Boolean(data.ctrlKey),
          shiftKey: Boolean(data.shiftKey),
          bubbles: true,
          cancelable: true,
        });
        window.dispatchEvent(synthetic);
      } else if (data.type === 'anki-sandbox-pinch') {
        window.dispatchEvent(
          new CustomEvent('anki:sandbox-pinch', {
            detail: { cardId: data.cardId },
          })
        );
      } else if (data.type === 'anki-sandbox-wheel') {
        window.dispatchEvent(
          new CustomEvent('anki:sandbox-wheel', {
            detail: {
              cardId: data.cardId,
              deltaX: Number(data.deltaX || 0),
              deltaY: Number(data.deltaY || 0),
              deltaMode: Number(data.deltaMode || 0),
              hasInnerHScroll: Boolean(data.hasInnerHScroll),
              hasInnerVScroll: Boolean(data.hasInnerVScroll),
            },
          })
        );
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [
    cardId,
    audioFiles,
    frontAudioFiles,
    backAudioFiles,
    sandboxQuestionAudioFiles,
    sandboxAnswerAudioFiles,
    onImageZoom,
  ]);

  useEffect(() => {
    if (!hasRenderedMath || !isAnkiNativeEnv()) return;
    let cancelled = false;
    const injectFonts = (css: string) => {
      if (cancelled || !css) return;
      const win = iframeRef.current?.contentWindow;
      if (!win || bakedKatexFontsRef.current === css) return;
      bakedKatexFontsRef.current = css;
      win.postMessage({ type: 'anki-sandbox-katex-fonts', cardId, css }, '*');
    };
    if (cachedSandboxKatexFontCss) {
      injectFonts(cachedSandboxKatexFontCss);
      return;
    }
    void loadSandboxKatexFontCss().then(injectFonts);
    return () => {
      cancelled = true;
    };
  }, [cardId, hasRenderedMath]);

  return (
    <iframe
      ref={iframeRef}
      key={cardId}
      title={`card-sandbox-${cardId}`}
      sandbox="allow-scripts"
      srcDoc={srcDocHtml}
      onLoad={handleIframeLoad}
      style={{ height: `${frameHeight}px` }}
      className="w-full border-0 bg-transparent rounded-xl transition-[height] duration-150 block"
    />
  );
};
