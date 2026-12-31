import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { callAnki, isAnkiNativeEnv, type SandboxFontSpec } from '../../bridge/pycmd';
import { appActions, getAppState } from '../../stores/useAppStore';
import { KATEX_SANDBOX_LAYOUT_CSS } from '../../utils/katexSandboxCss';
import { renderLatexForSandboxWithMeta, renderLatexInSandboxHtml } from '../../utils/mathRenderer';
import { getSandboxPlayAudioFile } from '../../utils/reviewAudio';

let cachedSandboxKatexFontCss: string | null = null;
let katexFontCssPromise: Promise<string> | null = null;

interface CachedSandboxFontBinary {
  bytes: Uint8Array;
  mime: string;
}

const MAX_CACHED_SANDBOX_FONTS = 12;
const MAX_CACHED_SANDBOX_FONT_TOTAL_BYTES = 96 * 1024 * 1024;
const cachedSandboxFontBytes = new Map<string, CachedSandboxFontBinary>();
const pendingSandboxFontPromises = new Map<string, Promise<CachedSandboxFontBinary | null>>();

function decodeBase64ToUint8Array(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function cacheSandboxFontBinary(file: string, entry: CachedSandboxFontBinary): void {
  if (cachedSandboxFontBytes.has(file)) {
    cachedSandboxFontBytes.delete(file);
  }
  cachedSandboxFontBytes.set(file, entry);
  let totalBytes = 0;
  for (const val of cachedSandboxFontBytes.values()) {
    totalBytes += val.bytes.byteLength;
  }
  while (
    cachedSandboxFontBytes.size > MAX_CACHED_SANDBOX_FONTS ||
    (totalBytes > MAX_CACHED_SANDBOX_FONT_TOTAL_BYTES && cachedSandboxFontBytes.size > 1)
  ) {
    const oldestKey = cachedSandboxFontBytes.keys().next().value;
    if (!oldestKey) break;
    const evicted = cachedSandboxFontBytes.get(oldestKey);
    cachedSandboxFontBytes.delete(oldestKey);
    if (evicted) totalBytes -= evicted.bytes.byteLength;
  }
}

async function loadSandboxFontBinary(file: string): Promise<CachedSandboxFontBinary | null> {
  const cleanFile = String(file || '').trim();
  if (!cleanFile) return null;
  const cached = cachedSandboxFontBytes.get(cleanFile);
  if (cached) {
    // Refresh LRU order
    cachedSandboxFontBytes.delete(cleanFile);
    cachedSandboxFontBytes.set(cleanFile, cached);
    return cached;
  }
  if (!isAnkiNativeEnv()) return null;
  const existing = pendingSandboxFontPromises.get(cleanFile);
  if (existing) return existing;
  const req = callAnki<{ ok?: boolean; mime?: string; base64?: string }>('get_sandbox_font_data', {
    file: cleanFile,
  })
    .then((res) => {
      pendingSandboxFontPromises.delete(cleanFile);
      if (!res?.ok || !res.base64) return null;
      const entry: CachedSandboxFontBinary = {
        bytes: decodeBase64ToUint8Array(res.base64),
        mime: String(res.mime || 'font/ttf'),
      };
      cacheSandboxFontBinary(cleanFile, entry);
      return entry;
    })
    .catch(() => {
      pendingSandboxFontPromises.delete(cleanFile);
      return null;
    });
  pendingSandboxFontPromises.set(cleanFile, req);
  return req;
}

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

export function prefetchSandboxKatexFontCss(): void {
  if (cachedSandboxKatexFontCss !== null || !isAnkiNativeEnv()) return;
  void loadSandboxKatexFontCss();
}

export function prefetchSandboxFonts(fonts?: SandboxFontSpec[]): void {
  if (!Array.isArray(fonts) || fonts.length === 0 || !isAnkiNativeEnv()) return;
  const uniqueFiles = Array.from(
    new Set(
      fonts
        .map((f) => String(f?.file || '').trim())
        .filter((f) => Boolean(f) && !cachedSandboxFontBytes.has(f))
    )
  );
  for (const file of uniqueFiles) {
    void loadSandboxFontBinary(file);
  }
}

export function computeSandboxBodyClass(
  cardOrd: number | undefined,
  isDark: boolean,
  platform?: 'mac' | 'win' | 'linux'
): string {
  const safeCardOrd =
    typeof cardOrd === 'number' && Number.isFinite(cardOrd) && cardOrd >= 1
      ? Math.floor(cardOrd)
      : 1;
  const themeClass = isDark ? 'nightMode night_mode' : '';
  const platformClass =
    platform === 'mac'
      ? 'isMac'
      : platform === 'win'
      ? 'isWin'
      : platform === 'linux'
      ? 'isLin'
      : '';
  return ['card', `card${safeCardOrd}`, themeClass, platformClass].filter(Boolean).join(' ');
}

export function computeSandboxClozeFallbackCss(cssText: string): string {
  const strippedCss = (cssText || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const templateDefinesClozeStyle = /(?:^|[^a-zA-Z0-9_-])\.cloze(?![a-zA-Z0-9_-])/.test(strippedCss);
  const needsDarkClozeRescue =
    templateDefinesClozeStyle &&
    !/\.night(?:Mode|_mode)[^{]*\.cloze(?![a-zA-Z0-9_-])/i.test(strippedCss) &&
    /\.cloze\s*\{[^}]*(?:^|[;\s])color\s*:\s*(?:blue|black|#000(?:000)?|#0000ff|#00f)\b/i.test(
      strippedCss
    );
  return templateDefinesClozeStyle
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
}

export function hasTypeAnsInput(html: string | null | undefined): boolean {
  if (!html) return false;
  return /<input\b[^>]*\bid\s*=\s*["']typeans["']/i.test(html);
}

interface SandboxCardFrameProps {
  cardId: string;
  cardOrd?: number;
  frontHtml: string;
  backHtml: string;
  cssText: string;
  headHtml?: string;
  sandboxFonts?: SandboxFontSpec[];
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
  typographyCss?: string;
  platform?: 'mac' | 'win' | 'linux';
  dir?: 'ltr' | 'rtl';
  variant?: 'review' | 'preview';
  minHeightPx?: number;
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
  frameId?: string;
  platform?: 'mac' | 'win' | 'linux';
  dir?: 'ltr' | 'rtl';
  variant?: 'review' | 'preview';
  needsMathJaxFallback?: boolean;
  typographyCss?: string;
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
  frameId = '',
  platform,
  dir,
  variant = 'review',
  needsMathJaxFallback = false,
  typographyCss = '',
}: BuildSandboxSrcDocParams): string {
  const safeVhPx =
    typeof initialVhPx === 'number' && Number.isFinite(initialVhPx) && initialVhPx > 0
      ? Math.round(initialVhPx * 100) / 100
      : 5.4;
  const bodyClass = computeSandboxBodyClass(cardOrd, isDark, platform);
  const textColor = isDark ? '#EFEFF5' : '#1D1D1F';
  const normalizedBase = normalizeSandboxHttpBaseUrl(mediaHttpBaseUrl);
  const safePreloadScripts = sanitizeSandboxPreloadScripts(preloadScripts);
  const stabilizedCssText = stabilizeSandboxViewportUnits(cssText || '');
  const stabilizedHeadHtml = stabilizeSandboxInlineStyles(headHtml || '');
  const renderedInit = renderLatexForSandboxWithMeta(
    initialBody,
    Boolean(normalizedBase || needsMathJaxFallback)
  );
  const stabilizedInitialBody = stabilizeSandboxInlineStyles(renderedInit.html);
  const initialNeedsMathJax = Boolean(needsMathJaxFallback || renderedInit.needsMathJaxFallback);
  const strippedCss = (cssText || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const hasPrefersDarkScheme = /prefers-color-scheme\s*:\s*dark/i.test(strippedCss);
  const htmlClassAttr = isDark ? ' class="night-mode nightMode night_mode"' : '';
  const htmlThemeAttr = ` data-bs-theme="${isDark ? 'dark' : 'light'}"`;
  const htmlDirAttr = dir === 'rtl' || dir === 'ltr' ? ` dir="${dir}"` : '';
  const clozeFallbackCss = computeSandboxClozeFallbackCss(cssText || '');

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
// 拦截动态创建的相对路径媒体与脚本（如 Enhanced Cloze 加载 _jquery.min.js、脚本模板切换 img.src/fetch/XHR），
// 并补上本地 HTTP 媒体基址；刻意不注入 base 标签，避免破坏 href="#" 锚点与内联 SVG url(#id) 引用。
(function () {
  var base = ${JSON.stringify(normalizedBase)};
  function resolveRelUrl(val) {
    if (typeof val !== 'string') return val;
    var s = val.trim();
    if (!s || /^(?:https?:|\\/\\/|data:|blob:|file:|about:|#|\\/)/i.test(s)) return val;
    return base + s.replace(/^\\.\\//, '');
  }
  function resolveRelSrcset(val) {
    if (typeof val !== 'string' || !val.trim()) return val;
    return val.replace(/(^|,)\\s*([^\\s,]+)([^,]*)/g, function(full, sep, urlPart, tail) {
      if (!urlPart) return full;
      return (sep || '') + resolveRelUrl(urlPart) + (tail || '');
    });
  }
  var protos = [];
  if (typeof HTMLScriptElement !== 'undefined') protos.push(HTMLScriptElement.prototype);
  if (typeof HTMLImageElement !== 'undefined') protos.push(HTMLImageElement.prototype);
  if (typeof HTMLMediaElement !== 'undefined') protos.push(HTMLMediaElement.prototype);
  if (typeof HTMLSourceElement !== 'undefined') protos.push(HTMLSourceElement.prototype);
  if (typeof HTMLTrackElement !== 'undefined') protos.push(HTMLTrackElement.prototype);
  protos.forEach(function(proto) {
    try {
      var desc = Object.getOwnPropertyDescriptor(proto, 'src');
      if (desc && typeof desc.set === 'function') {
        Object.defineProperty(proto, 'src', {
          configurable: true,
          enumerable: desc.enumerable,
          get: desc.get,
          set: function (v) { return desc.set.call(this, resolveRelUrl(v)); }
        });
      }
    } catch (e) {}
  });
  try {
    if (typeof Element !== 'undefined') {
      var origElSetAttr = Element.prototype.setAttribute;
      if (typeof origElSetAttr === 'function') {
        Element.prototype.setAttribute = function (name, value) {
          if (typeof name === 'string') {
            var ln = name.toLowerCase();
            if (ln === 'src' || ln === 'poster' || ln === 'data') {
              return origElSetAttr.call(this, name, resolveRelUrl(String(value)));
            }
            if (ln === 'srcset') {
              return origElSetAttr.call(this, name, resolveRelSrcset(String(value)));
            }
          }
          return origElSetAttr.call(this, name, value);
        };
      }
    }
  } catch (e) {}
  try {
    if (typeof window.fetch === 'function') {
      var origFetch = window.fetch.bind(window);
      window.fetch = function (input, init) {
        if (typeof input === 'string') {
          return origFetch(resolveRelUrl(input), init);
        }
        return origFetch(input, init);
      };
    }
  } catch (e) {}
  try {
    if (typeof XMLHttpRequest !== 'undefined' && XMLHttpRequest.prototype) {
      var origXhrOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, url) {
        var args = Array.prototype.slice.call(arguments);
        if (typeof url === 'string') {
          args[1] = resolveRelUrl(url);
        }
        return origXhrOpen.apply(this, args);
      };
    }
  } catch (e) {}
  var mjLoadState = 'idle';
  window.__ankiEnsureMathJax = function(qaRoot) {
    if (window.MathJax && typeof window.MathJax.typesetPromise === 'function') {
      try {
        window.MathJax.typesetPromise(qaRoot ? [qaRoot] : undefined).catch(function() {});
      } catch (e) {}
      return;
    }
    if (mjLoadState !== 'idle') return;
    mjLoadState = 'loading';
    try {
      var cfgScript = document.createElement('script');
      cfgScript.defer = true;
      cfgScript.src = base + '_anki/js/mathjax.js';
      cfgScript.onload = function() {
        var coreScript = document.createElement('script');
        coreScript.defer = true;
        coreScript.src = base + '_anki/js/vendor/mathjax/tex-chtml-full.js';
        coreScript.onload = function() {
          mjLoadState = 'ready';
          if (window.MathJax && typeof window.MathJax.typesetPromise === 'function') {
            var q = document.getElementById('qa');
            window.MathJax.typesetPromise(q ? [q] : undefined).catch(function() {});
          }
        };
        document.head.appendChild(coreScript);
      };
      document.head.appendChild(cfgScript);
    } catch (e) {}
  };
})();
</script>`
    : '';

  const preloadScriptTags = safePreloadScripts
    .map((src) => `<script src="${escapeHtmlAttr(src)}"></script>`)
    .join('\n');
  const nightModeFallbackRule = hasPrefersDarkScheme
    ? `:where(.card.nightMode, .card.night_mode) {
    background: transparent;
    color: #EFEFF5;
  }`
    : `.card.nightMode,
  .card.night_mode {
    background: transparent;
    color: #EFEFF5;
  }`;

  return `<!DOCTYPE html>
<html${htmlClassAttr}${htmlThemeAttr}${htmlDirAttr}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="${isDark ? 'dark' : 'light'}" />
<style>
  :root {
    color-scheme: ${isDark ? 'dark' : 'light'};
    --anki-studio-vh: ${safeVhPx}px;
    --canvas: ${isDark ? '#2c2c2c' : '#ffffff'};
    --fg: ${textColor};
    --border: ${isDark ? '#444444' : '#cccccc'};
    --flag-1: #ff7b7b;
    --flag-2: #ffb347;
    --flag-3: #83d475;
    --flag-4: #70a9ff;
    --flag-5: #f17ea1;
    --flag-6: #56c2d6;
    --flag-7: #b185db;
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
    height: auto !important;
    min-height: 0 !important;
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
  ${nightModeFallbackRule}
  #qa {
    zoom: ${initialZoom};
  }
  #typeans {
    width: 100%;
    max-width: 100%;
    box-sizing: border-box;
    padding: 7px 11px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: ${isDark ? 'rgba(255,255,255,0.06)' : '#ffffff'};
    color: var(--fg);
    font-size: 0.95em;
    font-family: inherit;
    outline: none;
  }
  #typeans:focus {
    border-color: #3b82f6;
    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
  }
  .typeGood { background-color: ${isDark ? 'rgba(34,197,94,0.28)' : '#aaffaa'}; }
  .typeBad { background-color: ${isDark ? 'rgba(239,68,68,0.28)' : '#ffaaaa'}; }
  .typeMissed { background-color: ${isDark ? 'rgba(148,163,184,0.25)' : '#cccccc'}; }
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
<style id="anki-cloze-css">${clozeFallbackCss}</style>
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
  var activeCardId = ${JSON.stringify(cardId)};
  var FRAME_ID = ${JSON.stringify(frameId)};
  var IS_PREVIEW = ${variant === 'preview' ? 'true' : 'false'};
  var INITIAL_NEEDS_MJ = ${initialNeedsMathJax ? 'true' : 'false'};
  window.onUpdateHook = window.onUpdateHook || [];
  window.onShownHook = window.onShownHook || [];
  window.qFade = typeof window.qFade === 'number' ? window.qFade : 0;
  window.pycmd = function(cmd) {
    try {
      parent.postMessage({
        type: 'anki-sandbox-pycmd',
        cardId: activeCardId,
        frameId: FRAME_ID,
        cmd: String(cmd || '')
      }, '*');
    } catch (e) {}
  };
  window.ankiPlatform = 'desktop';
  window._typeAnsPress = function(evt) {
    if (evt && (evt.key === 'Enter' || evt.keyCode === 13)) {
      try { evt.preventDefault(); } catch (e) {}
      var inp = document.getElementById('typeans');
      parent.postMessage({
        type: 'anki-sandbox-typeans-submit',
        cardId: activeCardId,
        frameId: FRAME_ID,
        value: inp && typeof inp.value === 'string' ? inp.value : ''
      }, '*');
    }
  };
  var pendingMediaResolvers = Object.create(null);
  var pendingMediaSeq = 0;
  window.ankiReadSandboxMedia = function(relPath, cb) {
    var reqId = 'rm-' + (++pendingMediaSeq);
    if (typeof cb === 'function') pendingMediaResolvers[reqId] = cb;
    try {
      parent.postMessage({
        type: 'anki-sandbox-read-media',
        cardId: activeCardId,
        frameId: FRAME_ID,
        reqId: reqId,
        relPath: String(relPath || '')
      }, '*');
    } catch (e) {}
  };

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
    if (!window.anki.setupImageCloze) {
      window.anki.setupImageCloze = setupImageOcclusion;
    }
  })();

  function runAnkiLifecycleHooks(qaEl) {
    if (Array.isArray(window.onUpdateHook)) {
      window.onUpdateHook.forEach(function(fn) {
        if (typeof fn === 'function') {
          try { fn(); } catch (e) {}
        }
      });
    }
    if (window.MathJax && typeof window.MathJax.typesetPromise === 'function' && qaEl) {
      try {
        window.MathJax.typesetPromise([qaEl]).catch(function() {});
      } catch (e) {}
    }
    if (Array.isArray(window.onShownHook)) {
      window.onShownHook.forEach(function(fn) {
        if (typeof fn === 'function') {
          try { fn(); } catch (e) {}
        }
      });
    }
  }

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
  var recentHeights = [];
  var oscillationLockH = 0;
  function reportHeight(source) {
    var src = typeof source === 'string' ? source : 'other';
    var qa = document.getElementById('qa');
    var body = document.body;
    var docEl = document.documentElement;
    if (!body || !docEl) return;
    if (src === 'init' || src === 'card' || src === 'flip' || src === 'scale' || src === 'vh') {
      roGrowthStreak = 0;
      roGrowthLocked = false;
      recentHeights = [];
      oscillationLockH = 0;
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

    if (src === 'resize-observer' || src === 'mutation') {
      if (roGrowthLocked && clamped > lastReportedHeight) {
        return;
      }
      if (oscillationLockH > 0 && Math.abs(clamped - oscillationLockH) <= 48) {
        if (Math.abs(lastReportedHeight - oscillationLockH) >= 1) {
          clamped = oscillationLockH;
        } else {
          return;
        }
      }
    }

    if (src === 'resize-observer') {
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
      var emitTs = Date.now();
      if ((src === 'resize-observer' || src === 'mutation') && lastReportedHeight > 0) {
        if (recentHeights.length === 0) {
          recentHeights.push({ h: lastReportedHeight, ts: lastReportTs || emitTs });
        }
        var windowEntries = recentHeights.filter(function(entry) {
          return emitTs - entry.ts <= 600;
        });
        if (windowEntries.length === 0) {
          windowEntries.push({
            h: lastReportedHeight,
            ts: emitTs,
          });
        }
        windowEntries.push({ h: clamped, ts: emitTs });
        recentHeights = windowEntries.slice(-8);
        if (recentHeights.length >= 4) {
          var reversals = 0;
          var prevDir = 0;
          for (var ri = 1; ri < recentHeights.length; ri++) {
            var delta = recentHeights[ri].h - recentHeights[ri - 1].h;
            var dirSign = delta > 0 ? 1 : delta < 0 ? -1 : 0;
            if (dirSign !== 0) {
              if (prevDir !== 0 && dirSign !== prevDir) {
                reversals += 1;
              }
              prevDir = dirSign;
            }
          }
          if (reversals >= 3) {
            oscillationLockH = Math.max(lastReportedHeight, clamped);
            clamped = oscillationLockH;
            if (Math.abs(clamped - lastReportedHeight) < 2) {
              return;
            }
          }
        }
      }
      lastReportedHeight = clamped;
      lastReportTs = emitTs;
      parent.postMessage({
        type: 'anki-sandbox-height',
        cardId: activeCardId,
        frameId: FRAME_ID,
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

  function stopEmbeddedMedia(root) {
    if (!root) return;
    Array.prototype.slice.call(root.querySelectorAll('audio, video')).forEach(function(el) {
      try {
        el.pause();
        el.removeAttribute('src');
        if (typeof el.load === 'function') el.load();
      } catch (e) {}
    });
  }

  var sandboxIsFlipped = ${initialIsFlipped ? 'true' : 'false'};

  function focusTypeAnsInput() {
    if (IS_PREVIEW || sandboxIsFlipped) return;
    var ta = document.getElementById('typeans');
    if (!ta || ta.tagName !== 'INPUT' || ta.disabled || ta.readOnly) return;
    try {
      ta.focus({ preventScroll: true });
    } catch (e) {
      try { ta.focus(); } catch (e2) {}
    }
  }

  window.addEventListener('message', function(ev) {
    var data = ev.data;
    if (!data) return;
    if (FRAME_ID && data.frameId && data.frameId !== FRAME_ID) return;
    if (data.type === 'anki-sandbox-card') {
      if (!data.cardId) return;
      if (data.prevCardId !== undefined && data.prevCardId !== activeCardId) return;
      activeCardId = String(data.cardId);
      sandboxIsFlipped = Boolean(data.isFlipped);
      roGrowthStreak = 0;
      roGrowthLocked = false;
      recentHeights = [];
      oscillationLockH = 0;
      lastReportedHeight = 0;
      var qaCard = document.getElementById('qa');
      if (!qaCard) return;
      stopEmbeddedMedia(qaCard);
      if (typeof data.bodyClass === 'string' && document.body) {
        document.body.className = data.bodyClass;
      }
      if (typeof data.cssText === 'string') {
        var modelCssEl = document.getElementById('anki-model-css');
        if (modelCssEl && modelCssEl.textContent !== data.cssText) {
          modelCssEl.textContent = data.cssText;
        }
      }
      if (typeof data.clozeFallbackCss === 'string') {
        var clozeCssEl = document.getElementById('anki-cloze-css');
        if (clozeCssEl && clozeCssEl.textContent !== data.clozeFallbackCss) {
          clozeCssEl.textContent = data.clozeFallbackCss;
        }
      }
      if (typeof data.scale === 'number') {
        qaCard.style.zoom = String(data.scale || 1);
      }
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
      window.onUpdateHook = [];
      window.onShownHook = [];
      if (window.gData && typeof window.gData === 'object') {
        window.gData.clickedValues = [];
        window.gData.clickNum = 0;
        window.gData.options = [];
        window.gData.correctanswer = [];
        window.gData.list = '';
      }
      qaCard.innerHTML = data.html || '';
      runScriptsIn(qaCard);
      bindMediaLoadEvents(qaCard);
      if (data.needsMathJaxFallback && typeof window.__ankiEnsureMathJax === 'function') {
        window.__ankiEnsureMathJax(qaCard);
      }
      runAnkiLifecycleHooks(qaCard);
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(function() {
          focusTypeAnsInput();
          reportHeight('card');
          setTimeout(function() {
            focusTypeAnsInput();
            reportHeight('card');
          }, 60);
        });
      } else {
        focusTypeAnsInput();
        reportHeight('card');
      }
      return;
    }
    if (data.cardId !== activeCardId) return;
    if (data.type === 'anki-sandbox-focus-typeans') {
      focusTypeAnsInput();
      return;
    }
    if (data.type === 'anki-sandbox-read-media-result') {
      var cb = data.reqId ? pendingMediaResolvers[data.reqId] : null;
      if (data.reqId) delete pendingMediaResolvers[data.reqId];
      if (typeof cb === 'function') {
        try { cb(data.ok ? data : null); } catch (e) {}
      }
      return;
    }
    if (data.type === 'anki-sandbox-typeans-result') {
      var qaTa = document.getElementById('qa');
      if (qaTa && typeof data.html === 'string') {
        var existingTa = document.getElementById('typeans');
        if (existingTa) {
          existingTa.outerHTML = data.html;
        }
        requestAnimationFrame(function() {
          reportHeight('typeans');
        });
      }
      return;
    }
    if (data.type === 'anki-sandbox-vh') {
      var vhNum = Number(data.vhPx);
      if (vhNum > 0 && isFinite(vhNum) && document.documentElement && document.documentElement.style) {
        document.documentElement.style.setProperty('--anki-studio-vh', vhNum + 'px');
        requestAnimationFrame(function() { reportHeight('vh'); });
      }
      return;
    }
    if (data.type === 'anki-sandbox-custom-fonts' && Array.isArray(data.fonts)) {
      if (typeof FontFace === 'function' && document.fonts && typeof document.fonts.add === 'function') {
        if (!window.__ankiLoadedCustomFonts) {
          window.__ankiLoadedCustomFonts = Object.create(null);
        }
        var loadedFontsMap = window.__ankiLoadedCustomFonts;
        var pendingAdds = [];
        data.fonts.forEach(function(item) {
          if (!item || !item.family || !item.bytes) return;
          var fontKey = [
            item.family,
            item.file || '',
            item.style || '',
            item.weight || '',
            item.unicodeRange || ''
          ].join('|');
          if (loadedFontsMap[fontKey]) return;
          loadedFontsMap[fontKey] = true;
          var descriptors = {};
          if (item.style) descriptors.style = String(item.style);
          if (item.weight) descriptors.weight = String(item.weight);
          if (item.stretch) descriptors.stretch = String(item.stretch);
          if (item.unicodeRange) descriptors.unicodeRange = String(item.unicodeRange);
          try {
            var face = new FontFace(String(item.family), item.bytes, descriptors);
            pendingAdds.push(
              face.load().then(function(loadedFace) {
                document.fonts.add(loadedFace);
              }).catch(function() {
                delete loadedFontsMap[fontKey];
              })
            );
          } catch (e) {
            delete loadedFontsMap[fontKey];
          }
        });
        if (pendingAdds.length > 0) {
          Promise.all(pendingAdds).then(function() {
            reportHeight('fonts');
            setTimeout(function() { reportHeight('fonts'); }, 40);
          });
        }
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
    if (data.type === 'anki-sandbox-typography') {
      var typoEl = document.getElementById('anki-sandbox-typography-override');
      if (!typoEl) {
        typoEl = document.createElement('style');
        typoEl.id = 'anki-sandbox-typography-override';
        document.head.appendChild(typoEl);
      }
      typoEl.textContent = String(data.css || '');
      requestAnimationFrame(function() {
        reportHeight('typography');
        setTimeout(function() { reportHeight('typography'); }, 60);
      });
      return;
    }
    if (data.type !== 'anki-sandbox-flip') return;
    sandboxIsFlipped = Boolean(data.isFlipped);
    var qa = document.getElementById('qa');
    if (!qa) return;
    stopEmbeddedMedia(qa);
    qa.innerHTML = data.html || '';
    runScriptsIn(qa);
    bindMediaLoadEvents(qa);
    if (data.needsMathJaxFallback && typeof window.__ankiEnsureMathJax === 'function') {
      window.__ankiEnsureMathJax(qa);
    }
    runAnkiLifecycleHooks(qa);
    if (sandboxIsFlipped && !IS_PREVIEW) {
      var ansEl = document.getElementById('answer');
      if (ansEl && typeof ansEl.scrollIntoView === 'function') {
        requestAnimationFrame(function() {
          try { ansEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {}
        });
      }
    }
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
    if (IS_PREVIEW) return;
    if (e.ctrlKey || e.metaKey) {
      parent.postMessage({
        type: 'anki-sandbox-pinch',
        cardId: activeCardId,
        frameId: FRAME_ID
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
      cardId: activeCardId,
      frameId: FRAME_ID,
      deltaX: Number(e.deltaX || 0),
      deltaY: Number(e.deltaY || 0),
      deltaMode: Number(e.deltaMode || 0),
      hasInnerHScroll: innerHScroll,
      hasInnerVScroll: innerVScroll
    }, '*');
  }, { passive: false });

  function handleSandboxKeydown(e) {
    if (e.defaultPrevented || IS_PREVIEW) {
      return;
    }
    var t = e.target;
    if (t && t.id === 'typeans' && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      parent.postMessage({
        type: 'anki-sandbox-typeans-submit',
        cardId: activeCardId,
        frameId: FRAME_ID,
        value: typeof t.value === 'string' ? t.value : ''
      }, '*');
      return;
    }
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
      (!e.metaKey && !e.ctrlKey && !e.altKey && (
        k.toLowerCase() === 's' ||
        k.toLowerCase() === 'i' ||
        k.toLowerCase() === 'o' ||
        k === '-' ||
        k === '=' ||
        k === '@' ||
        k === '!'
      )) ||
      ((e.metaKey || e.ctrlKey) && (
        (!e.shiftKey && !e.altKey && k.toLowerCase() === 'd') ||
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
        cardId: activeCardId,
        frameId: FRAME_ID,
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
    if (!IS_PREVIEW) {
      window.addEventListener('keydown', handleSandboxKeydown);
    }
    var qa = document.getElementById('qa');
    bindMediaLoadEvents(qa);
    if (INITIAL_NEEDS_MJ && typeof window.__ankiEnsureMathJax === 'function') {
      window.__ankiEnsureMathJax(qa);
    }
    runAnkiLifecycleHooks(qa);
    document.addEventListener('input', function(ev) {
      var target = ev.target;
      if (target && target.id === 'typeans') {
        parent.postMessage({
          type: 'anki-sandbox-typeans-change',
          cardId: activeCardId,
          frameId: FRAME_ID,
          value: typeof target.value === 'string' ? target.value : ''
        }, '*');
      }
    });
    if (typeof ResizeObserver !== 'undefined' && qa) {
      var ro = new ResizeObserver(function() {
        reportHeight('resize-observer');
      });
      ro.observe(qa);
      ro.observe(document.body);
    }
    if (typeof MutationObserver !== 'undefined' && qa) {
      var moRafPending = false;
      var mo = new MutationObserver(function() {
        if (typeof requestAnimationFrame === 'function') {
          if (moRafPending) return;
          moRafPending = true;
          requestAnimationFrame(function() {
            moRafPending = false;
            reportHeight('mutation');
          });
        } else {
          reportHeight('mutation');
        }
      });
      mo.observe(qa, { childList: true, subtree: true, attributes: true });
    }
    document.addEventListener('click', function(e) {
      var clickedEl = e.target;
      var interactiveAncestor = null;
      var inIoContainer = false;
      var playBtn = null;
      var anchorEl = null;
      var walk = clickedEl;
      while (walk && walk.nodeType === 1) {
        if (walk.id === 'image-occlusion-container') {
          inIoContainer = true;
        }
        if (!playBtn && walk.getAttribute && walk.getAttribute('data-anki-play')) {
          playBtn = walk;
        }
        var walkTag = walk.tagName;
        if (!anchorEl && walkTag === 'A') {
          anchorEl = walk;
        }
        if (walkTag === 'A' || walkTag === 'BUTTON' || (walk.hasAttribute && walk.hasAttribute('onclick'))) {
          interactiveAncestor = walk;
          break;
        }
        walk = walk.parentElement;
      }
      if (playBtn) {
        e.preventDefault();
        window.pycmd('play:' + playBtn.getAttribute('data-anki-play'));
        return;
      }
      if (anchorEl) {
        var rawHref = (anchorEl.getAttribute('href') || '').trim();
        if (rawHref.startsWith('#')) {
          e.preventDefault();
          var targetId = rawHref.slice(1);
          if (targetId) {
            var hashTarget = document.getElementById(targetId) || document.querySelector('[name="' + (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(targetId) : targetId.replace(/"/g, '')) + '"]');
            if (hashTarget && typeof hashTarget.scrollIntoView === 'function') {
              hashTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
          }
          return;
        }
        if (/^(?:javascript|vbscript|data|file|anki|about|blob|chrome|edge|ms-msdt|shell|cmd|powershell|search-ms):/i.test(rawHref)) {
          e.preventDefault();
          return;
        }
        if (/^[a-z][a-z0-9+.-]{1,31}:/i.test(rawHref)) {
          e.preventDefault();
          parent.postMessage({
            type: 'anki-sandbox-open-url',
            cardId: activeCardId,
            frameId: FRAME_ID,
            url: rawHref
          }, '*');
          return;
        }
      }
      if (clickedEl && clickedEl.tagName === 'IMG' && !interactiveAncestor && !(inIoContainer && !sandboxIsFlipped)) {
        var imgSrc = clickedEl.currentSrc || clickedEl.src || '';
        if (imgSrc) {
          e.preventDefault();
          parent.postMessage({
            type: 'anki-sandbox-img-zoom',
            cardId: activeCardId,
            frameId: FRAME_ID,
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
    focusTypeAnsInput();
    setTimeout(function() {
      focusTypeAnsInput();
      reportHeight('init');
    }, 80);
    setTimeout(function() { reportHeight('init'); }, 250);
  });
})();
</script>
${stabilizedHeadHtml ? `${stabilizedHeadHtml}\n` : ''}<style id="anki-sandbox-typography-override">${typographyCss || ''}</style>
</head>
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
  sandboxFonts,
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
  typographyCss = '',
  platform,
  dir,
  variant = 'review',
  minHeightPx = 280,
  onImageZoom,
}) => {
  const frameInstanceId = useId();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [frameHeight, setFrameHeight] = useState<number>(minHeightPx);
  const [heightTransitionEnabled, setHeightTransitionEnabled] = useState<boolean>(true);
  const currentSideHtml = isFlipped ? backHtml : frontHtml;
  const latestCardIdRef = useRef<string>(cardId);
  const latestCardOrdRef = useRef<number | undefined>(cardOrd);
  const latestCssTextRef = useRef<string>(cssText);
  const latestMediaBaseRef = useRef<string | undefined>(mediaHttpBaseUrl);
  const latestSideHtmlRef = useRef<string>(currentSideHtml);
  const latestScaleRef = useRef<number>(contentScale);
  const latestTypographyCssRef = useRef<string>(typographyCss);
  const latestFlippedRef = useRef<boolean>(isFlipped);
  const latestActionPropsRef = useRef({
    variant,
    audioFiles,
    frontAudioFiles,
    backAudioFiles,
    sandboxQuestionAudioFiles,
    sandboxAnswerAudioFiles,
    onImageZoom,
  });
  const typedAnswerRef = useRef<string>('');
  const verifiedOriginRef = useRef<{ isSameOrigin?: (other: unknown) => boolean } | null>(null);
  const awaitingInitialHeightRef = useRef<boolean>(false);
  const initialHeightFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  latestCardIdRef.current = cardId;
  latestCardOrdRef.current = cardOrd;
  latestCssTextRef.current = cssText;
  latestMediaBaseRef.current = mediaHttpBaseUrl;
  latestSideHtmlRef.current = currentSideHtml;
  latestScaleRef.current = contentScale;
  latestTypographyCssRef.current = typographyCss;
  latestFlippedRef.current = isFlipped;
  latestActionPropsRef.current = {
    variant,
    audioFiles,
    frontAudioFiles,
    backAudioFiles,
    sandboxQuestionAudioFiles,
    sandboxAnswerAudioFiles,
    onImageZoom,
  };

  // Snapshot the card/side/scale baked into the most recently generated srcDoc (or warm card swap)
  // so `onLoad` / effects only replay messages when state drifted while loading or advancing cards.
  const bakedCardIdRef = useRef<string>(cardId);
  const bakedCardOrdRef = useRef<number | undefined>(cardOrd);
  const bakedCssTextRef = useRef<string>(cssText);
  const bakedSideHtmlRef = useRef<string>(currentSideHtml);
  const bakedFlippedRef = useRef<boolean>(isFlipped);
  const bakedScaleRef = useRef<number>(contentScale);
  const bakedTypographyCssRef = useRef<string>(typographyCss);
  const bakedKatexFontsRef = useRef<string>(cachedSandboxKatexFontCss || '');
  const iframeLoadedRef = useRef<boolean>(false);
  const sentCustomFontKeysRef = useRef<Set<string>>(new Set());

  const canReuseWarmIframe =
    !String(headHtml || '').trim() && (!preloadScripts || preloadScripts.length === 0);
  const docIdentityKey = canReuseWarmIframe ? 'warm' : cardId;
  const preloadKey = (preloadScripts || []).join('\u0000');
  const sandboxFontsKey = (sandboxFonts || [])
    .map((f) => `${f.family}|${f.file}|${f.style || ''}|${f.weight || ''}`)
    .join('\u0000');

  const frontRenderMeta = useMemo(
    () => renderLatexForSandboxWithMeta(frontHtml, Boolean(mediaHttpBaseUrl)),
    [frontHtml, mediaHttpBaseUrl]
  );
  const backRenderMeta = useMemo(
    () => renderLatexForSandboxWithMeta(backHtml, Boolean(mediaHttpBaseUrl)),
    [backHtml, mediaHttpBaseUrl]
  );
  const hasRenderedMath =
    frontRenderMeta.html.includes('anki-math-') || backRenderMeta.html.includes('anki-math-');
  const needsMathJaxFallback =
    frontRenderMeta.needsMathJaxFallback || backRenderMeta.needsMathJaxFallback;

  const srcDocHtml = useMemo(() => {
    bakedCardIdRef.current = latestCardIdRef.current;
    bakedCardOrdRef.current = latestCardOrdRef.current;
    bakedCssTextRef.current = latestCssTextRef.current;
    bakedSideHtmlRef.current = latestSideHtmlRef.current;
    bakedFlippedRef.current = latestFlippedRef.current;
    bakedScaleRef.current = latestScaleRef.current;
    bakedTypographyCssRef.current = latestTypographyCssRef.current;
    bakedKatexFontsRef.current = cachedSandboxKatexFontCss || '';
    verifiedOriginRef.current = null;
    return buildSandboxSrcDoc({
      cardId: latestCardIdRef.current,
      cardOrd: latestCardOrdRef.current,
      initialBody: latestSideHtmlRef.current || '',
      cssText: latestCssTextRef.current,
      headHtml,
      isDark,
      initialZoom: latestScaleRef.current || 1,
      initialIsFlipped: latestFlippedRef.current,
      initialVhPx: computeSandboxVhPx(),
      mediaHttpBaseUrl,
      preloadScripts,
      katexFontCss: bakedKatexFontsRef.current,
      frameId: frameInstanceId,
      platform,
      dir,
      variant,
      needsMathJaxFallback,
      typographyCss: latestTypographyCssRef.current,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    docIdentityKey,
    isDark,
    mediaHttpBaseUrl,
    preloadKey,
    headHtml,
    platform,
    dir,
    variant,
    frameInstanceId,
  ]);

  // Smooth height preservation & typed answer reset when advancing to a different card
  const lastSrcDocRef = useRef<string>(srcDocHtml);

  useEffect(() => {
    typedAnswerRef.current = '';
    const isWarmHandoff =
      canReuseWarmIframe && iframeLoadedRef.current && lastSrcDocRef.current === srcDocHtml;
    if (!isWarmHandoff) {
      setFrameHeight((prev) => Math.max(minHeightPx, Math.min(prev, 560)));
    }
    awaitingInitialHeightRef.current = true;
    setHeightTransitionEnabled(isWarmHandoff);
    if (initialHeightFallbackTimerRef.current) {
      clearTimeout(initialHeightFallbackTimerRef.current);
    }
    initialHeightFallbackTimerRef.current = setTimeout(() => {
      initialHeightFallbackTimerRef.current = null;
      if (!awaitingInitialHeightRef.current) return;
      awaitingInitialHeightRef.current = false;
      setFrameHeight(minHeightPx);
      setHeightTransitionEnabled(true);
    }, 220);
    return () => {
      if (initialHeightFallbackTimerRef.current) {
        clearTimeout(initialHeightFallbackTimerRef.current);
        initialHeightFallbackTimerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, minHeightPx]);

  // Reset iframe load & custom-font sent trackers whenever srcDocHtml rebuilds a new iframe document
  useEffect(() => {
    lastSrcDocRef.current = srcDocHtml;
    iframeLoadedRef.current = false;
    sentCustomFontKeysRef.current = new Set();
  }, [srcDocHtml]);

  // Warm in-place card handoff when reusing the mounted iframe across card advances
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || !iframeLoadedRef.current) return;
    if (
      bakedCardIdRef.current === cardId &&
      bakedCardOrdRef.current === cardOrd &&
      bakedCssTextRef.current === cssText
    ) {
      return;
    }
    const prevCardId = bakedCardIdRef.current;
    bakedCardIdRef.current = cardId;
    bakedCardOrdRef.current = cardOrd;
    bakedCssTextRef.current = cssText;
    bakedFlippedRef.current = isFlipped;
    bakedSideHtmlRef.current = currentSideHtml;
    bakedScaleRef.current = contentScale;
    const nextRendered = renderLatexForSandboxWithMeta(
      currentSideHtml,
      Boolean(mediaHttpBaseUrl)
    );
    win.postMessage(
      {
        type: 'anki-sandbox-card',
        prevCardId,
        cardId,
        frameId: frameInstanceId,
        isFlipped,
        scale: contentScale,
        bodyClass: computeSandboxBodyClass(cardOrd, isDark, platform),
        cssText: stabilizeSandboxViewportUnits(cssText || ''),
        clozeFallbackCss: computeSandboxClozeFallbackCss(cssText || ''),
        needsMathJaxFallback: nextRendered.needsMathJaxFallback,
        html: stabilizeSandboxInlineStyles(nextRendered.html),
      },
      '*'
    );
    if (variant === 'review' && !isFlipped && hasTypeAnsInput(currentSideHtml)) {
      const live = getAppState();
      const blocked =
        live.inlineEditing ||
        live.scratchpadOpen ||
        live.cmdKOpen ||
        live.settingsOpen ||
        live.quickAddOpen ||
        live.quickGuideOpen ||
        Boolean(live.editingCardData);
      if (!blocked) {
        try {
          win.focus();
        } catch {
          // Ignore focus errors in restricted hosts
        }
        win.postMessage(
          {
            type: 'anki-sandbox-focus-typeans',
            cardId,
            frameId: frameInstanceId,
          },
          '*'
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, cardOrd, cssText, srcDocHtml]);

  const postCachedCustomFonts = (win: Window) => {
    if (!Array.isArray(sandboxFonts) || sandboxFonts.length === 0) return;
    const readyPayload: Array<{
      family: string;
      file: string;
      bytes: Uint8Array;
      style?: string;
      weight?: string;
      stretch?: string;
      unicodeRange?: string;
    }> = [];
    for (const spec of sandboxFonts) {
      if (!spec?.family || !spec?.file) continue;
      const key = `${spec.family}|${spec.file}|${spec.style || ''}|${spec.weight || ''}|${spec.unicodeRange || ''}`;
      if (sentCustomFontKeysRef.current.has(key)) continue;
      const bin = cachedSandboxFontBytes.get(spec.file);
      if (!bin) continue;
      sentCustomFontKeysRef.current.add(key);
      readyPayload.push({
        family: spec.family,
        file: spec.file,
        bytes: bin.bytes,
        ...(spec.style ? { style: spec.style } : {}),
        ...(spec.weight ? { weight: spec.weight } : {}),
        ...(spec.stretch ? { stretch: spec.stretch } : {}),
        ...(spec.unicodeRange ? { unicodeRange: spec.unicodeRange } : {}),
      });
    }
    if (readyPayload.length > 0) {
      win.postMessage(
        {
          type: 'anki-sandbox-custom-fonts',
          cardId: latestCardIdRef.current,
          frameId: frameInstanceId,
          fonts: readyPayload,
        },
        '*'
      );
    }
  };

  // Keep --anki-studio-vh synchronized with the outer Anki window height (never the iframe's own height)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncVh = () => {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(
        { type: 'anki-sandbox-vh', cardId, frameId: frameInstanceId, vhPx: computeSandboxVhPx() },
        '*'
      );
    };
    window.addEventListener('resize', syncVh);
    return () => window.removeEventListener('resize', syncVh);
  }, [cardId, frameInstanceId]);

  const sendCompareTypedAnswer = (typed: string) => {
    if (!isAnkiNativeEnv() || !typed) return;
    const expMatch = backHtml.match(/data-typeans-expected="([^"]*)"/i);
    const combMatch = backHtml.match(/data-typeans-combining="([01])"/i);
    const decodedExpected = expMatch
      ? expMatch[1]
          .replace(/&quot;/g, '"')
          .replace(/&#x27;|&#39;/g, "'")
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&amp;/g, '&')
      : undefined;
    void callAnki<{ html?: string }>('compare_typed_answer', {
      cardId,
      typed,
      ...(decodedExpected !== undefined ? { expected: decodedExpected } : {}),
      ...(combMatch ? { combining: combMatch[1] === '1' } : {}),
    }).then((res) => {
      const win = iframeRef.current?.contentWindow;
      if (!win || !res?.html) return;
      win.postMessage(
        {
          type: 'anki-sandbox-typeans-result',
          cardId,
          frameId: frameInstanceId,
          html: res.html,
        },
        '*'
      );
    });
  };

  const handleIframeLoad = () => {
    iframeLoadedRef.current = true;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    let sentCardSwap = false;
    if (
      latestCardIdRef.current !== bakedCardIdRef.current ||
      latestCardOrdRef.current !== bakedCardOrdRef.current ||
      latestCssTextRef.current !== bakedCssTextRef.current
    ) {
      sentCardSwap = true;
      const prevCardId = bakedCardIdRef.current;
      bakedCardIdRef.current = latestCardIdRef.current;
      bakedCardOrdRef.current = latestCardOrdRef.current;
      bakedCssTextRef.current = latestCssTextRef.current;
      bakedFlippedRef.current = latestFlippedRef.current;
      bakedSideHtmlRef.current = latestSideHtmlRef.current;
      bakedScaleRef.current = latestScaleRef.current;
      const cardRendered = renderLatexForSandboxWithMeta(
        latestSideHtmlRef.current,
        Boolean(latestMediaBaseRef.current)
      );
      win.postMessage(
        {
          type: 'anki-sandbox-card',
          prevCardId,
          cardId: latestCardIdRef.current,
          frameId: frameInstanceId,
          isFlipped: latestFlippedRef.current,
          scale: latestScaleRef.current,
          bodyClass: computeSandboxBodyClass(latestCardOrdRef.current, isDark, platform),
          cssText: stabilizeSandboxViewportUnits(latestCssTextRef.current || ''),
          clozeFallbackCss: computeSandboxClozeFallbackCss(latestCssTextRef.current || ''),
          needsMathJaxFallback: cardRendered.needsMathJaxFallback,
          html: stabilizeSandboxInlineStyles(cardRendered.html),
        },
        '*'
      );
      if (latestFlippedRef.current && typedAnswerRef.current) {
        sendCompareTypedAnswer(typedAnswerRef.current);
      }
    }
    if (
      latestActionPropsRef.current.variant === 'review' &&
      !latestFlippedRef.current &&
      hasTypeAnsInput(latestSideHtmlRef.current)
    ) {
      const live = getAppState();
      const blocked =
        live.inlineEditing ||
        live.scratchpadOpen ||
        live.cmdKOpen ||
        live.settingsOpen ||
        live.quickAddOpen ||
        live.quickGuideOpen ||
        Boolean(live.editingCardData);
      if (!blocked) {
        try {
          win.focus();
        } catch {
          // Ignore focus errors in restricted hosts
        }
        win.postMessage(
          {
            type: 'anki-sandbox-focus-typeans',
            cardId: latestCardIdRef.current,
            frameId: frameInstanceId,
          },
          '*'
        );
      }
    }
    postCachedCustomFonts(win);
    if (cachedSandboxKatexFontCss && bakedKatexFontsRef.current !== cachedSandboxKatexFontCss) {
      bakedKatexFontsRef.current = cachedSandboxKatexFontCss;
      win.postMessage(
        {
          type: 'anki-sandbox-katex-fonts',
          cardId: latestCardIdRef.current,
          frameId: frameInstanceId,
          css: cachedSandboxKatexFontCss,
        },
        '*'
      );
    }
    if (sentCardSwap) {
      return;
    }
    if (
      latestFlippedRef.current !== bakedFlippedRef.current ||
      latestSideHtmlRef.current !== bakedSideHtmlRef.current
    ) {
      bakedFlippedRef.current = latestFlippedRef.current;
      bakedSideHtmlRef.current = latestSideHtmlRef.current;
      const flippedRendered = renderLatexForSandboxWithMeta(
        latestSideHtmlRef.current,
        Boolean(latestMediaBaseRef.current)
      );
      win.postMessage(
        {
          type: 'anki-sandbox-flip',
          cardId: latestCardIdRef.current,
          frameId: frameInstanceId,
          isFlipped: latestFlippedRef.current,
          needsMathJaxFallback: flippedRendered.needsMathJaxFallback,
          html: stabilizeSandboxInlineStyles(flippedRendered.html),
        },
        '*'
      );
      if (latestFlippedRef.current && typedAnswerRef.current) {
        sendCompareTypedAnswer(typedAnswerRef.current);
      }
    }
    if (latestScaleRef.current !== bakedScaleRef.current) {
      bakedScaleRef.current = latestScaleRef.current;
      win.postMessage(
        {
          type: 'anki-sandbox-scale',
          cardId: latestCardIdRef.current,
          frameId: frameInstanceId,
          scale: latestScaleRef.current,
        },
        '*'
      );
    }
    if (latestTypographyCssRef.current !== bakedTypographyCssRef.current) {
      bakedTypographyCssRef.current = latestTypographyCssRef.current;
      win.postMessage(
        {
          type: 'anki-sandbox-typography',
          cardId: latestCardIdRef.current,
          frameId: frameInstanceId,
          css: latestTypographyCssRef.current,
        },
        '*'
      );
    }
  };

  // Swap #qa in-place on flip without reloading the iframe (prevents white flash!)
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (bakedCardIdRef.current !== cardId) {
      return;
    }
    if (isFlipped === bakedFlippedRef.current && currentSideHtml === bakedSideHtmlRef.current) {
      return;
    }
    bakedFlippedRef.current = isFlipped;
    bakedSideHtmlRef.current = currentSideHtml;
    const flippedRendered = renderLatexForSandboxWithMeta(
      currentSideHtml,
      Boolean(mediaHttpBaseUrl)
    );
    win.postMessage(
      {
        type: 'anki-sandbox-flip',
        cardId,
        frameId: frameInstanceId,
        isFlipped,
        needsMathJaxFallback: flippedRendered.needsMathJaxFallback,
        html: stabilizeSandboxInlineStyles(flippedRendered.html),
      },
      '*'
    );
    if (isFlipped && typedAnswerRef.current) {
      sendCompareTypedAnswer(typedAnswerRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, isFlipped, currentSideHtml, mediaHttpBaseUrl, frameInstanceId]);

  // Update internal #qa scale live without reloading the iframe
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (bakedCardIdRef.current !== cardId) {
      return;
    }
    if (contentScale === bakedScaleRef.current) {
      return;
    }
    bakedScaleRef.current = contentScale;
    win.postMessage(
      {
        type: 'anki-sandbox-scale',
        cardId,
        frameId: frameInstanceId,
        scale: contentScale,
      },
      '*'
    );
  }, [cardId, contentScale, frameInstanceId]);

  // Update internal typography override CSS live without reloading the iframe
  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    if (bakedCardIdRef.current !== cardId) {
      return;
    }
    if (typographyCss === bakedTypographyCssRef.current) {
      return;
    }
    bakedTypographyCssRef.current = typographyCss;
    win.postMessage(
      {
        type: 'anki-sandbox-typography',
        cardId,
        frameId: frameInstanceId,
        css: typographyCss,
      },
      '*'
    );
  }, [cardId, typographyCss, frameInstanceId]);

  // Listen for height updates, pycmd whitelist commands, image zoom, typed answers, and shortcuts
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (iframeWin && ev.source !== iframeWin) return;
      const OriginCtor = (globalThis as { Origin?: { from?: (v: unknown) => { isSameOrigin?: (other: unknown) => boolean } } }).Origin;
      if (OriginCtor && typeof OriginCtor.from === 'function') {
        try {
          const msgOrigin = OriginCtor.from(ev);
          if (verifiedOriginRef.current && typeof verifiedOriginRef.current.isSameOrigin === 'function') {
            if (!verifiedOriginRef.current.isSameOrigin(msgOrigin)) return;
          } else {
            verifiedOriginRef.current = msgOrigin;
          }
        } catch {
          // Non-standard synthetic MessageEvent in unit tests without origin slot
        }
      }
      const data = ev.data;
      const activeCardId = latestCardIdRef.current;
      if (!data || data.cardId !== activeCardId) return;
      if (data.frameId && data.frameId !== frameInstanceId) return;
      const actionProps = latestActionPropsRef.current;

      if (data.type === 'anki-sandbox-height' && typeof data.height === 'number') {
        setFrameHeight(Math.max(120, Math.min(4200, Math.round(data.height))));
        if (awaitingInitialHeightRef.current) {
          awaitingInitialHeightRef.current = false;
          if (initialHeightFallbackTimerRef.current) {
            clearTimeout(initialHeightFallbackTimerRef.current);
            initialHeightFallbackTimerRef.current = null;
          }
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => setHeightTransitionEnabled(true));
          } else {
            setTimeout(() => setHeightTransitionEnabled(true), 16);
          }
        }
      } else if (data.type === 'anki-sandbox-img-zoom' && data.src) {
        actionProps.onImageZoom?.({ src: String(data.src), alt: data.alt ? String(data.alt) : undefined });
      } else if (data.type === 'anki-sandbox-open-url' && data.url) {
        if (isAnkiNativeEnv()) {
          void callAnki('open_external_url', { url: String(data.url) });
        }
      } else if (data.type === 'anki-sandbox-read-media' && data.relPath) {
        if (isAnkiNativeEnv()) {
          void callAnki<{ ok?: boolean; base64?: string; text?: string; mime?: string }>(
            'read_sandbox_media',
            {
              path: String(data.relPath),
            }
          ).then((res) => {
            const win = iframeRef.current?.contentWindow;
            if (!win) return;
            win.postMessage(
              {
                type: 'anki-sandbox-read-media-result',
                cardId: activeCardId,
                frameId: frameInstanceId,
                reqId: data.reqId,
                ok: Boolean(res?.ok),
                base64: res?.base64,
                text: res?.text,
                mime: res?.mime,
              },
              '*'
            );
          });
        }
      } else if (data.type === 'anki-sandbox-typeans-change') {
        typedAnswerRef.current = typeof data.value === 'string' ? data.value : '';
      } else if (data.type === 'anki-sandbox-typeans-submit') {
        typedAnswerRef.current = typeof data.value === 'string' ? data.value : '';
        if (actionProps.variant !== 'preview') {
          appActions.flipCard();
        }
      } else if (data.type === 'anki-sandbox-pycmd') {
        if (actionProps.variant === 'preview') return;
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
              audioFiles: actionProps.audioFiles,
              frontAudioFiles: actionProps.frontAudioFiles,
              backAudioFiles: actionProps.backAudioFiles,
              sandboxQuestionAudioFiles: actionProps.sandboxQuestionAudioFiles,
              sandboxAnswerAudioFiles: actionProps.sandboxAnswerAudioFiles,
            },
            sidePart,
            idx
          );
          appActions.playAudio(targetAudio);
        }
      } else if (data.type === 'anki-sandbox-key' && actionProps.variant !== 'preview') {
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
      } else if (data.type === 'anki-sandbox-pinch' && actionProps.variant !== 'preview') {
        window.dispatchEvent(
          new CustomEvent('anki:sandbox-pinch', {
            detail: { cardId: data.cardId },
          })
        );
      } else if (data.type === 'anki-sandbox-wheel' && actionProps.variant !== 'preview') {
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
  }, [frameInstanceId]);

  useEffect(() => {
    if (!hasRenderedMath || !isAnkiNativeEnv()) return;
    let cancelled = false;
    const injectFonts = (css: string) => {
      if (cancelled || !css) return;
      const win = iframeRef.current?.contentWindow;
      if (!win || bakedKatexFontsRef.current === css) return;
      bakedKatexFontsRef.current = css;
      win.postMessage(
        { type: 'anki-sandbox-katex-fonts', cardId, frameId: frameInstanceId, css },
        '*'
      );
    };
    if (cachedSandboxKatexFontCss) {
      injectFonts(cachedSandboxKatexFontCss);
      return;
    }
    void loadSandboxKatexFontCss().then(injectFonts);
    return () => {
      cancelled = true;
    };
  }, [cardId, frameInstanceId, hasRenderedMath]);

  useEffect(() => {
    if (!sandboxFonts || sandboxFonts.length === 0 || !isAnkiNativeEnv()) return;
    let cancelled = false;
    if (iframeLoadedRef.current) {
      const initialWin = iframeRef.current?.contentWindow;
      if (initialWin) {
        postCachedCustomFonts(initialWin);
      }
    }
    const uniqueFiles = Array.from(
      new Set(
        sandboxFonts
          .map((f) => String(f?.file || '').trim())
          .filter((f) => Boolean(f) && !cachedSandboxFontBytes.has(f))
      )
    );
    if (uniqueFiles.length === 0) return;
    void Promise.all(uniqueFiles.map((file) => loadSandboxFontBinary(file))).then(() => {
      if (cancelled || !iframeLoadedRef.current) return;
      const win = iframeRef.current?.contentWindow;
      if (win) {
        postCachedCustomFonts(win);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId, frameInstanceId, sandboxFontsKey]);

  return (
    <iframe
      ref={iframeRef}
      title={`card-sandbox-${cardId}`}
      sandbox="allow-scripts"
      srcDoc={srcDocHtml}
      onLoad={handleIframeLoad}
      style={{ height: `${frameHeight}px` }}
      className={`w-full border-0 bg-transparent rounded-xl block ${
        heightTransitionEnabled ? 'transition-[height] duration-150' : ''
      }`}
    />
  );
};
