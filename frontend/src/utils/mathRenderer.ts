// ============================================================================
// Anki Studio — Pure Offline KaTeX Formula, Furigana & Rich HTML Renderer
// Converts \( ... \), \[ ... \], $$ ... $$, $ ... $, [latex]...[/latex],
// [$]...[/$], [$$]...[/$$], Cloze {{c1::...}}, and Japanese Furigana 漢字[かな]
// into clean, styled HTML without external CDNs.
// ============================================================================

import katex from 'katex';
import 'katex/contrib/mhchem';

const CLOZE_PREVIEW_RE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;
const FURIGANA_BRACKET_RE =
  / ?([0-9\u4e00-\u9fff\u3400-\u4dbf々〆ヵヶ\u3040-\u309f\u30a0-\u30ff]+)\[([\u3040-\u309f\u30a0-\u30ffー～〜・、，\s]+)\]/g;
const MDX_INDEX_MARKER_RE = /`\d+`/g;
const EMBEDDED_SCRIPT_RE = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
const EMBEDDED_STYLE_TAG_RE = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;

const CLIENT_DROP_CONTENT_TAGS = new Set([
  'script',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'noscript',
  'template',
  'noframes',
  'noembed',
  'foreignobject',
  'textarea',
  'animate',
  'animatetransform',
  'animatemotion',
  'set',
  'handler',
  'listener',
]);
const CLIENT_DROP_TAG_ONLY = new Set(['meta', 'link', 'base', 'form']);
const CLIENT_VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);
const CLIENT_URL_ATTRS = new Set([
  'href',
  'xlink:href',
  'src',
  'action',
  'data',
  'poster',
  'background',
]);
const CLIENT_BLOCKED_ATTRS = new Set(['srcdoc', 'formaction', 'dynsrc', 'lowsrc', 'ping']);
const CLIENT_SAFE_DATA_IMG_RE =
  /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp|avif)(?:;[a-z0-9=_-]+)*,/i;
const CLIENT_UNSAFE_STYLE_RE =
  /(?:expression\s*\(|javascript\s*:|vbscript\s*:|@import\b|behavior\s*:|-moz-binding\s*:|url\s*\(\s*["']?\s*(?:javascript|vbscript|data\s*:\s*(?:text\/html|image\/svg|application\/)))/i;

const CLIENT_BLOCKED_URI_SCHEMES = new Set([
  'javascript',
  'vbscript',
  'data',
  'file',
  'anki',
  'about',
  'blob',
  'chrome',
  'edge',
  'ms-msdt',
  'shell',
  'cmd',
  'powershell',
  'search-ms',
]);
const CLIENT_VALID_CUSTOM_SCHEME_RE = /^[a-z][a-z0-9+.-]{1,31}$/;

function isSafeClientCardUrl(rawVal: string, attrLower?: string): boolean {
  if (!rawVal) return true;
  const decoded = decodeMathEntities(rawVal);
  const cleaned = decoded.replace(/[\x00-\x20\x7f]+/g, '');
  if (!cleaned) return true;
  const lower = cleaned.toLowerCase();
  if (lower.startsWith('#') || lower.startsWith('/')) return true;
  const colonIdx = lower.indexOf(':');
  if (colonIdx < 0) return true;
  for (const sep of ['/', '?', '#']) {
    const sepIdx = lower.indexOf(sep);
    if (sepIdx >= 0 && sepIdx < colonIdx) return true;
  }
  const scheme = lower.slice(0, colonIdx);
  if (
    scheme === 'http' ||
    scheme === 'https' ||
    scheme === 'file' ||
    scheme === 'mailto' ||
    scheme === 'tel'
  ) {
    return true;
  }
  if (scheme === 'data') {
    return CLIENT_SAFE_DATA_IMG_RE.test(cleaned);
  }
  // Allow safe third-party desktop app deep-links (e.g. obsidian://, zotero://, notion://, eudic://)
  // exclusively on anchor href attributes; backend open_external_url enforces the final allowlist.
  if (
    attrLower === 'href' &&
    CLIENT_VALID_CUSTOM_SCHEME_RE.test(scheme) &&
    !CLIENT_BLOCKED_URI_SCHEMES.has(scheme)
  ) {
    return true;
  }
  return false;
}

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseAndSanitizeHtmlAttrs(rawAttrs: string, tagLower?: string): string {
  const out: string[] = [];
  const len = rawAttrs.length;
  let i = 0;
  while (i < len) {
    while (i < len && /[\s/]/.test(rawAttrs[i])) i++;
    if (i >= len) break;
    const nameStart = i;
    while (i < len && !/[\s=/>"'<]/.test(rawAttrs[i])) i++;
    const attrName = rawAttrs.slice(nameStart, i);
    if (!attrName) {
      i++;
      continue;
    }
    const lowerName = attrName.toLowerCase();
    while (i < len && /\s/.test(rawAttrs[i])) i++;
    let hasValue = false;
    let rawVal = '';
    if (i < len && rawAttrs[i] === '=') {
      hasValue = true;
      i++;
      while (i < len && /\s/.test(rawAttrs[i])) i++;
      if (i < len && (rawAttrs[i] === '"' || rawAttrs[i] === "'")) {
        const quote = rawAttrs[i++];
        const valStart = i;
        while (i < len && rawAttrs[i] !== quote) i++;
        rawVal = rawAttrs.slice(valStart, i);
        if (i < len && rawAttrs[i] === quote) i++;
      } else {
        const valStart = i;
        while (i < len && !/[\s>]/.test(rawAttrs[i])) i++;
        rawVal = rawAttrs.slice(valStart, i);
      }
    }
    if (!/^[a-z_:][a-z0-9_.:-]*$/i.test(lowerName)) continue;
    if (lowerName.startsWith('on') || CLIENT_BLOCKED_ATTRS.has(lowerName)) continue;
    if (!hasValue) {
      out.push(` ${lowerName}`);
      continue;
    }
    if (tagLower === 'use' && (lowerName === 'href' || lowerName === 'xlink:href')) {
      const cleanedUseRef = decodeMathEntities(rawVal).replace(/[\x00-\x20\x7f]+/g, '');
      if (!cleanedUseRef.startsWith('#')) continue;
    } else if (CLIENT_URL_ATTRS.has(lowerName) && !isSafeClientCardUrl(rawVal, lowerName)) {
      continue;
    }
    if (lowerName === 'style') {
      const deobf = decodeMathEntities(rawVal)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\\/g, '');
      if (CLIENT_UNSAFE_STYLE_RE.test(deobf)) continue;
    }
    out.push(` ${lowerName}="${escapeHtmlAttr(decodeMathEntities(rawVal))}"`);
  }
  return out.join('');
}

/**
 * Quote-aware, SSR-safe HTML sanitizer for Track A card HTML rendered via `dangerouslySetInnerHTML`.
 * Blocks active elements (`<script>`, `<iframe>`, `<object>`, SVG animation/use), `on*` handlers
 * (including slash-separated HTML5 attributes and `>` inside quoted attrs), and unsafe URI schemes.
 */
export function sanitizeClientCardHtml(rawHtml: string): string {
  if (!rawHtml || !rawHtml.includes('<')) return rawHtml;
  const out: string[] = [];
  const dropStack: string[] = [];
  const len = rawHtml.length;
  let i = 0;

  while (i < len) {
    const lt = rawHtml.indexOf('<', i);
    if (lt < 0) {
      if (dropStack.length === 0) out.push(rawHtml.slice(i));
      break;
    }
    if (lt > i && dropStack.length === 0) {
      out.push(rawHtml.slice(i, lt));
    }

    // HTML comments `<!-- ... -->`
    if (rawHtml.startsWith('<!--', lt)) {
      const endComment = rawHtml.indexOf('-->', lt + 4);
      i = endComment >= 0 ? endComment + 3 : len;
      continue;
    }

    const nextChar = rawHtml[lt + 1];
    // Preserve raw math inequalities like `a < b` or `x < 5`
    if (!nextChar || !/[A-Za-z/!?]/.test(nextChar)) {
      if (dropStack.length === 0) out.push('<');
      i = lt + 1;
      continue;
    }

    // Scan to matching '>' respecting quoted attribute values
    let j = lt + 1;
    let quote: string | null = null;
    while (j < len) {
      const ch = rawHtml[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j++;
    }
    if (j >= len) {
      // Unclosed tag at EOF: drop safely
      break;
    }

    const inner = rawHtml.slice(lt + 1, j);
    i = j + 1;

    if (inner.startsWith('!') || inner.startsWith('?')) {
      continue;
    }

    const isEnd = inner.startsWith('/');
    const body = isEnd ? inner.slice(1).trim() : inner;
    const tagMatch = /^([A-Za-z][A-Za-z0-9:-]*)/.exec(body);
    if (!tagMatch) {
      if (dropStack.length === 0) out.push(rawHtml.slice(lt, j + 1));
      continue;
    }
    const tagLower = tagMatch[1].toLowerCase();

    if (isEnd) {
      if (dropStack.length > 0) {
        if (dropStack[dropStack.length - 1] === tagLower) dropStack.pop();
        continue;
      }
      if (
        CLIENT_DROP_CONTENT_TAGS.has(tagLower) ||
        CLIENT_DROP_TAG_ONLY.has(tagLower) ||
        CLIENT_VOID_TAGS.has(tagLower)
      ) {
        continue;
      }
      out.push(`</${tagLower}>`);
      continue;
    }

    const isSelfClosing = /\/\s*$/.test(body);
    const isVoid = CLIENT_VOID_TAGS.has(tagLower);
    if (dropStack.length > 0) {
      if (!isSelfClosing && !isVoid && dropStack[dropStack.length - 1] === tagLower) {
        dropStack.push(tagLower);
      }
      continue;
    }

    if (CLIENT_DROP_CONTENT_TAGS.has(tagLower)) {
      if (!isSelfClosing && !isVoid) {
        dropStack.push(tagLower);
      }
      continue;
    }
    if (CLIENT_DROP_TAG_ONLY.has(tagLower)) {
      continue;
    }

    let rawAttrs = body.slice(tagMatch[1].length);
    if (isSelfClosing) {
      rawAttrs = rawAttrs.replace(/\/\s*$/, '');
    }
    const safeAttrs = parseAndSanitizeHtmlAttrs(rawAttrs, tagLower);
    out.push(`<${tagLower}${safeAttrs}${isSelfClosing ? ' /' : ''}>`);
  }

  return out.join('');
}

/**
 * 数学表达式来自卡包字段，里面可能带 HTML 实体（PCSI 这类法语卡组用
 * `[$]&nbsp;sin(...)[/$]` 手写公式占位）。如果先转义 `&` 再处理，`&nbsp;`
 * 会变成字面量 `&amp;nbsp;` 直接显示在公式里。所以先解码实体，再统一转义。
 */
function decodeMathEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)));
}

/**
 * Strips accidental inline HTML formatting tags injected by Chromium `contentEditable`
 * (e.g. `</strong><span style="font-weight: bolder;">...</span><strong>` inside `\(...\)`)
 * while strictly preserving real LaTeX inequalities like `a < b > c` or unpaired `a<b>c`.
 */
export function stripAccidentalMathHtmlTags(raw: string): string {
  if (!raw || !raw.includes('<')) return raw;
  let s = raw.replace(/<br\s*\/?>/gi, ' ');

  // Unwrap explicitly paired single-letter formatting tags (`<b>x</b>`, `<i>x</i>`, etc.)
  for (let pass = 0; pass < 3; pass++) {
    const next = s.replace(/<(b|i|u|s)(?:\s+[^>]*)?>([\s\S]*?)<\/\1\s*>/gi, '$2');
    if (next === s) break;
    s = next;
  }

  // Strip multi-letter inline/block HTML formatting tags & attribute-bearing tags
  s = s.replace(/<\/?(?:strong|span|font|mark|em|del|ins|small|big|code|div|p)\b[^>]*>/gi, '');
  s = s.replace(/<(?:b|i|u|s)\s+[^>]*>/gi, '');

  // If a closing single-letter formatting tag (`</b>`, etc.) is present, HTML formatting
  // spilled across delimiters — strip both closing and matching opening single-letter tags.
  for (const tag of ['b', 'i', 'u', 's'] as const) {
    if (new RegExp(`</${tag}\\s*>`, 'i').test(s)) {
      s = s.replace(new RegExp(`</?${tag}(?:\\s+[^>]*)?>`, 'gi'), '');
    }
  }

  return s;
}

function escapeBareAmpersandsForKatex(tex: string): string {
  let out = '';
  for (let i = 0; i < tex.length; i++) {
    if (tex[i] === '&') {
      let backslashes = 0;
      for (let k = i - 1; k >= 0 && tex[k] === '\\'; k--) {
        backslashes++;
      }
      if (backslashes % 2 === 0) {
        out += '\\&';
        continue;
      }
    }
    out += tex[i];
  }
  return out;
}

const KATEX_RENDER_BASE_OPTIONS = {
  strict: false,
  trust: false,
  output: 'htmlAndMathml' as const,
};

function renderWithKatex(
  tex: string,
  displayMode: boolean,
  macros?: Record<string, string>,
  throwOnAllErrors = false
): string {
  const opts = {
    ...KATEX_RENDER_BASE_OPTIONS,
    displayMode,
    ...(macros ? { macros } : {}),
  };
  if (!/\\begin\s*\{/.test(tex) && /(^|[^\\])&/.test(tex)) {
    try {
      return katex.renderToString(tex, { ...opts, throwOnError: true });
    } catch {
      if (throwOnAllErrors) {
        return katex.renderToString(escapeBareAmpersandsForKatex(tex), {
          ...opts,
          throwOnError: true,
        });
      }
      return katex.renderToString(escapeBareAmpersandsForKatex(tex), {
        ...opts,
        throwOnError: false,
      });
    }
  }
  return katex.renderToString(tex, { ...opts, throwOnError: throwOnAllErrors });
}

function escapePlainMathFallback(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formatLatexExpression(
  expr: string,
  isDisplayMode: boolean,
  _styleMode: 'tailwind' | 'sandbox' = 'tailwind',
  macros?: Record<string, string>,
  onUnsupportedMacro?: () => void
): string | null {
  const cleaned = decodeMathEntities(stripAccidentalMathHtmlTags(expr)).trim();
  if (!cleaned) return '';

  const wrapperClass = isDisplayMode ? 'anki-math-display' : 'anki-math-inline';
  if (_styleMode === 'sandbox' && onUnsupportedMacro) {
    try {
      const rendered = renderWithKatex(cleaned, isDisplayMode, macros, true);
      return `<span class="${wrapperClass}">${rendered}</span>`;
    } catch {
      onUnsupportedMacro();
      return null;
    }
  }
  try {
    const rendered = renderWithKatex(cleaned, isDisplayMode, macros, false);
    return `<span class="${wrapperClass}">${rendered}</span>`;
  } catch {
    return `<span class="${wrapperClass} anki-math-error">${escapePlainMathFallback(cleaned)}</span>`;
  }
}

const ANKI_MATH_SPAN_START_RE =
  /<span\b[^>]*\bclass\s*=\s*["'][^"']*\b(?:anki-math-(?:inline|display)|katex)\b[^"']*["'][^>]*>/gi;

function findBalancedSpanEnd(html: string, contentStart: number): number {
  let depth = 1;
  const tagRe = /<(\/?span)(?=[\s/>])([^>]*)>/gi;
  tagRe.lastIndex = contentStart;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    const isClose = m[1].startsWith('/');
    const isSelfClosing = !isClose && /\/\s*$/.test(m[2] || '');
    if (isClose) {
      depth--;
      if (depth === 0) {
        return m.index + m[0].length;
      }
    } else if (!isSelfClosing) {
      depth++;
    }
  }
  return -1;
}

function maskAnkiMathSpans(html: string): { masked: string; blocks: string[] } {
  if (!html || (!html.includes('anki-math-') && !html.includes('katex'))) {
    return { masked: html, blocks: [] };
  }
  const blocks: string[] = [];
  const parts: string[] = [];
  let cursor = 0;
  ANKI_MATH_SPAN_START_RE.lastIndex = 0;
  let startMatch: RegExpExecArray | null;
  while ((startMatch = ANKI_MATH_SPAN_START_RE.exec(html)) !== null) {
    const matchStart = startMatch.index;
    if (matchStart < cursor) continue;
    const contentStart = matchStart + startMatch[0].length;
    const blockEnd = findBalancedSpanEnd(html, contentStart);
    if (blockEnd < 0) continue;
    parts.push(html.slice(cursor, matchStart));
    const idx = blocks.push(html.slice(matchStart, blockEnd)) - 1;
    parts.push(`\uE000ANKI_PREV_MATH_${idx}\uE001`);
    cursor = blockEnd;
    ANKI_MATH_SPAN_START_RE.lastIndex = blockEnd;
  }
  if (blocks.length === 0) {
    return { masked: html, blocks: [] };
  }
  parts.push(html.slice(cursor));
  return { masked: parts.join(''), blocks };
}

function restoreMaskedAnkiMathSpans(html: string, blocks: string[]): string {
  if (blocks.length === 0) return html;
  return html.replace(
    /\uE000ANKI_PREV_MATH_(\d+)\uE001/g,
    (_, idxStr: string) => blocks[Number(idxStr)] ?? ''
  );
}

const SANDBOX_PROTECTED_BLOCK_RE =
  /<(script|style|textarea|pre|code)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

const HTML_TAG_OR_COMMENT_RE = /<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>/g;
const MATH_DELIMITER_CHAR_RE = /[$\\\[]/;

function maskHtmlTagsWithMathDelimiters(
  html: string,
  placeholderPrefix: string
): { masked: string; tags: string[] } {
  const tags: string[] = [];
  const masked = html.replace(HTML_TAG_OR_COMMENT_RE, (match) => {
    if (!match.startsWith('<!--') && !MATH_DELIMITER_CHAR_RE.test(match)) {
      return match;
    }
    const idx = tags.push(match) - 1;
    return `\uE000${placeholderPrefix}_${idx}\uE001`;
  });
  return { masked, tags };
}

function restoreMaskedHtmlTags(
  html: string,
  placeholderPrefix: string,
  tags: string[]
): string {
  if (tags.length === 0) return html;
  const re = new RegExp(`\\uE000${placeholderPrefix}_(\\d+)\\uE001`, 'g');
  return html.replace(re, (_, idxStr: string) => tags[Number(idxStr)] ?? '');
}

export interface SandboxLatexRenderResult {
  html: string;
  needsMathJaxFallback: boolean;
}

/**
 * Renders LaTeX / MathJax expressions inside sandboxed iframe card HTML while
 * strictly preserving `<script>`, `<style>`, `<pre>`, `<code>`, `<textarea>`,
 * and HTML tag attributes containing math delimiters verbatim, emitting
 * self-contained `.anki-math-*` KaTeX containers.
 */
export function renderLatexForSandboxWithMeta(
  rawHtml: string | undefined | null,
  allowMathJaxFallback = false
): SandboxLatexRenderResult {
  if (!rawHtml) return { html: '', needsMathJaxFallback: false };
  let html = String(rawHtml);
  if (!html.includes('\\') && !html.includes('$') && !html.includes('[')) {
    return { html, needsMathJaxFallback: false };
  }

  const protectedBlocks: string[] = [];
  html = html.replace(SANDBOX_PROTECTED_BLOCK_RE, (match) => {
    const idx = protectedBlocks.push(match) - 1;
    return `\uE000ANKI_SB_BLOCK_${idx}\uE001`;
  });

  const { masked: tagMaskedHtml, tags: protectedTags } = maskHtmlTagsWithMathDelimiters(
    html,
    'ANKI_SB_TAG'
  );
  html = tagMaskedHtml;

  const macros: Record<string, string> = {};
  let needsMathJaxFallback = false;
  const onUnsupported = allowMathJaxFallback
    ? () => {
        needsMathJaxFallback = true;
      }
    : undefined;

  const mathBlocks: string[] = [];
  const stashMathOrKeep = (originalMatch: string, expr: string, isDisplayMode: boolean): string => {
    const rendered = formatLatexExpression(expr, isDisplayMode, 'sandbox', macros, onUnsupported);
    if (rendered === null) return originalMatch;
    if (!rendered) return '';
    const idx = mathBlocks.push(rendered) - 1;
    return `\uE000ANKI_SB_MATH_${idx}\uE001`;
  };

  // 1. Display math
  html = html.replace(/\\\[([\s\S]*?)\\\]/g, (m, expr) => stashMathOrKeep(m, expr, true));
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (m, expr) => stashMathOrKeep(m, expr, true));
  html = html.replace(/\[latex\]([\s\S]*?)\[\/latex\]/gi, (m, expr) =>
    stashMathOrKeep(m, expr, true)
  );
  html = html.replace(/\[\$\$\]([\s\S]*?)\[\/\$\$\]/g, (m, expr) =>
    stashMathOrKeep(m, expr, true)
  );

  // 2. Inline math
  html = html.replace(/\\\(([\s\S]*?)\\\)/g, (m, expr) => stashMathOrKeep(m, expr, false));
  html = html.replace(/\[\$\]([\s\S]*?)\[\/\$\]/g, (m, expr) => stashMathOrKeep(m, expr, false));
  html = html.replace(/\$([^\n$<>\uE000\uE001]+?)\$/g, (match, expr) => {
    const trimmed = String(expr).trim();
    if (!trimmed || /^\d+(\.\d+)?$/.test(trimmed)) return match;
    return stashMathOrKeep(match, expr, false);
  });

  if (mathBlocks.length > 0) {
    html = html.replace(/\uE000ANKI_SB_MATH_(\d+)\uE001/g, (_, idxStr: string) => {
      return mathBlocks[Number(idxStr)] ?? '';
    });
  }

  html = restoreMaskedHtmlTags(html, 'ANKI_SB_TAG', protectedTags);

  if (protectedBlocks.length > 0) {
    html = html.replace(/\uE000ANKI_SB_BLOCK_(\d+)\uE001/g, (_, idxStr: string) => {
      return protectedBlocks[Number(idxStr)] ?? '';
    });
  }

  return { html, needsMathJaxFallback };
}

export function renderLatexInSandboxHtml(rawHtml: string | undefined | null): string {
  return renderLatexForSandboxWithMeta(rawHtml, false).html;
}

/**
 * Restores the cloze placeholder Anki rendered inside `.anki-io-rect` back to
 * its raw `{{cN::label}}` form.
 *
 * Why this exists: card library / reviewer surfaces receive `backHtml` produced
 * by `card.render_output()`, where `{{c1::label}}` has already been rewritten
 * into `<span class="cloze" data-ordinal="1">label</span>` (or `cloze-inactive`
 * for non-target ordinals). The occlusion regex below only understands the raw
 * form, so without this pass the mask keeps its absolute positioning but loses
 * its background/border — leaving the bare label text (`c1`, `c2`, …) floating
 * over the image. Only spans already sitting inside `.anki-io-rect` are touched,
 * so ordinary cloze cards are unaffected.
 */
export function restoreRenderedIoRects(rawHtml: string | undefined | null): string {
  if (!rawHtml) return '';
  const html = String(rawHtml);
  if (!html.includes('anki-io-rect') || !html.includes('cloze')) return html;

  const renderedRectRe =
    /(<span\b[^>]*\bclass\s*=\s*["'][^"']*\banki-io-rect\b[^"']*["'][^>]*)>\s*<span\b([^>]*)>([\s\S]*?)<\/span>\s*(<\/span>)/gi;
  const ordinalRe = /data-(?:ordinal|io-rect)\s*=\s*["'](\d+)["']/i;

  return html.replace(
    renderedRectRe,
    (_full: string, outerOpen: string, innerAttrs: string, label: string, outerClose: string) => {
      if (!innerAttrs || !/cloze/i.test(innerAttrs)) return _full;
      const ordMatch = ordinalRe.exec(innerAttrs) || ordinalRe.exec(outerOpen);
      const num = ordMatch ? ordMatch[1] : '1';
      return `${outerOpen}{{c${num}::${label}}}${outerClose}`;
    }
  );
}

export function renderMathAndRichHtml(
  rawHtml: string | undefined | null,
  maskClozeAsQuestion = false,
  activeClozeOrd?: number
): string {
  if (!rawHtml) return '';
  let html = String(rawHtml);
  const targetOrdStr = activeClozeOrd !== undefined ? String(activeClozeOrd) : '1';

  // Strip raw <script> blocks and MDX dictionary index markers (`1`爱`4`);
  // extract scoped `.anki-native-card` <style> blocks BEFORE running Furigana/LaTeX/newline
  // replacements so `\n -> <br/>` never corrupts CSS rules inside `<style>...</style>`!
  html = html.replace(EMBEDDED_SCRIPT_RE, '');
  html = html.replace(MDX_INDEX_MARKER_RE, '');
  const preservedStyleBlocks: string[] = [];
  html = html.replace(EMBEDDED_STYLE_TAG_RE, (fullMatch, cssContent: string) => {
    if (cssContent && cssContent.includes('.anki-native-card')) {
      preservedStyleBlocks.push(fullMatch);
    }
    return '';
  });
  html = sanitizeClientCardHtml(html);

  // Convert Japanese Furigana bracket syntax ` 漢字[かな]` into `<ruby>漢字<rt>かな</rt></ruby>`
  if (html.includes('[') && html.includes(']')) {
    html = html.replace(FURIGANA_BRACKET_RE, '<ruby>$1<rt>$2</rt></ruby>');
  }

  // Format Image Occlusion rectangles (<span class="anki-io-rect" ...>{{c1::...}}</span>)
  if (html.includes('anki-io-rect')) {
    html = restoreRenderedIoRects(html);
    const ioRegex =
      /<span\b([^>]*?\bclass\s*=\s*["'][^"']*\banki-io-rect\b[^"']*["'][^>]*)>\s*\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}\s*<\/span>/gi;
    const styleAttrRegex = /\bstyle\s*=\s*(["'])(.*?)\1/i;
    const ioMode = html.includes('data-io-mode="hide-one"') ? 'hide-one' : 'hide-all';

    html = html.replace(ioRegex, (_, attrsStr: string, cNum: string) => {
      const styleMatch = styleAttrRegex.exec(attrsStr || '');
      const posStyle = styleMatch ? styleMatch[2].trim().replace(/;$/, '') : 'position:absolute';
      if (maskClozeAsQuestion) {
        if (cNum === targetOrdStr) {
          return `<span class="anki-io-rect-resolved anki-io-target" data-io-rect="${cNum}" style="${posStyle};background:#F59E0B;border:2px solid #FFFFFF;box-shadow:0 4px 14px rgba(245,158,11,0.45);border-radius:6px;display:flex;align-items:center;justify-content:center;color:#FFFFFF;font-size:11px;font-weight:800;line-height:1;user-select:none;z-index:3;">? #${cNum}</span>`;
        }
        if (ioMode === 'hide-all') {
          return `<span class="anki-io-rect-resolved anki-io-masked" data-io-rect="${cNum}" style="${posStyle};background:#334155;border:1.5px solid rgba(255,255,255,0.65);border-radius:6px;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,0.78);font-size:10px;font-weight:700;line-height:1;user-select:none;z-index:2;">#${cNum}</span>`;
        }
        return `<span class="anki-io-rect-resolved anki-io-hidden" data-io-rect="${cNum}" style="${posStyle};opacity:0;pointer-events:none;"></span>`;
      }
      if (activeClozeOrd !== undefined && cNum !== targetOrdStr) {
        if (ioMode === 'hide-all') {
          return `<span class="anki-io-rect-resolved anki-io-masked" data-io-rect="${cNum}" style="${posStyle};background:rgba(51,65,85,0.55);border:1.5px solid rgba(255,255,255,0.5);border-radius:6px;display:flex;align-items:center;justify-content:center;color:rgba(255,255,255,0.75);font-size:10px;font-weight:700;line-height:1;user-select:none;z-index:2;">#${cNum}</span>`;
        }
        return `<span class="anki-io-rect-resolved anki-io-hidden" data-io-rect="${cNum}" style="${posStyle};opacity:0;pointer-events:none;"></span>`;
      }
      return `<span class="anki-io-rect-resolved anki-io-revealed" data-io-rect="${cNum}" style="${posStyle};background:rgba(16,185,129,0.16);border:2px solid #10B981;border-radius:6px;pointer-events:none;z-index:3;"><span style="position:absolute;top:-1px;left:-1px;background:#10B981;color:#FFFFFF;font-size:9px;font-weight:700;padding:1px 4px;border-radius:4px 0 4px 0;line-height:1.1;">#${cNum}</span></span>`;
    });
  }

  // Format raw {{c1::answer::hint}} Cloze syntax (e.g., in QuickAdd live preview or table view)
  if (CLOZE_PREVIEW_RE.test(html)) {
    html = html.replace(CLOZE_PREVIEW_RE, (_, cNum: string, cAns: string, cHint?: string) => {
      const isTargetOrd = activeClozeOrd === undefined || cNum === targetOrdStr;
      if (maskClozeAsQuestion) {
        if (!isTargetOrd) {
          return `<span class="cloze-inactive" data-ordinal="${cNum}">${cAns}</span>`;
        }
        const label = cHint ? cHint : '...';
        return `<span class="anki-cloze-question">[${label}]</span>`;
      }
      if (!isTargetOrd) {
        return `<span class="cloze-inactive" data-ordinal="${cNum}">${cAns}</span>`;
      }
      return `<span class="anki-cloze-answer">${cAns}</span>`;
    });
  }

  // Protect rendered KaTeX HTML from `\n -> <br/>` conversion below, and mask HTML tag attributes with math delimiters
  const richMacros: Record<string, string> = {};
  const { masked: richTagMaskedHtml, tags: protectedRichTags } =
    maskHtmlTagsWithMathDelimiters(html, 'ANKI_RICH_TAG');
  html = richTagMaskedHtml;
  const mathBlocks: string[] = [];
  const stashMath = (rendered: string | null): string => {
    if (!rendered) return '';
    const idx = mathBlocks.push(rendered) - 1;
    return `\uE000ANKI_MATH_${idx}\uE001`;
  };

  // 1. Display math: \[ ... \] or $$ ... $$ or [latex] ... [/latex] or [$$] ... [/$$]
  html = html.replace(/\\\[([\s\S]*?)\\\]/g, (_, expr) =>
    stashMath(formatLatexExpression(expr, true, 'tailwind', richMacros))
  );
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) =>
    stashMath(formatLatexExpression(expr, true, 'tailwind', richMacros))
  );
  html = html.replace(/\[latex\]([\s\S]*?)\[\/latex\]/gi, (_, expr) =>
    stashMath(formatLatexExpression(expr, true, 'tailwind', richMacros))
  );
  html = html.replace(/\[\$\$\]([\s\S]*?)\[\/\$\$\]/g, (_, expr) =>
    stashMath(formatLatexExpression(expr, true, 'tailwind', richMacros))
  );

  // 2. Inline math: \( ... \) or [$] ... [/$] or $ ... $ (single line, non-currency)
  html = html.replace(/\\\(([\s\S]*?)\\\)/g, (_, expr) =>
    stashMath(formatLatexExpression(expr, false, 'tailwind', richMacros))
  );
  html = html.replace(/\[\$\]([\s\S]*?)\[\/\$\]/g, (_, expr) =>
    stashMath(formatLatexExpression(expr, false, 'tailwind', richMacros))
  );
  html = html.replace(/\$([^\n$\uE000\uE001]+?)\$/g, (match, expr) => {
    const trimmed = String(expr).trim();
    if (!trimmed || /^\d+(\.\d+)?$/.test(trimmed)) return match;
    return stashMath(formatLatexExpression(expr, false, 'tailwind', richMacros));
  });

  html = restoreMaskedHtmlTags(html, 'ANKI_RICH_TAG', protectedRichTags);

  // 3. Newline preservation: convert \n to <br/> for plain text / simple fields,
  //    but never inside `.anki-native-card` template HTML or stashed KaTeX markup.
  if (html.includes('\n') && !html.includes('anki-native-card')) {
    html = html.replace(/(<br\s*\/?>)\s*\r?\n/gi, '$1');
    html = html.replace(/\r\n|\r|\n/g, '<br/>');
  }

  if (mathBlocks.length > 0) {
    html = html.replace(/\uE000ANKI_MATH_(\d+)\uE001/g, (_, idxStr: string) => {
      return mathBlocks[Number(idxStr)] ?? '';
    });
  }

  return preservedStyleBlocks.length > 0 ? `${preservedStyleBlocks.join('')}${html}` : html;
}

const PREVIEW_HTML_CACHE_MAX = 500;
const previewHtmlCache = new Map<string, string>();

/**
 * Formats rich card HTML for library preview surfaces by resolving media/math/cloze
 * and normalizing multi-block HTML boundaries so multi-paragraph cards clamp cleanly
 * without overflowing or vertically slicing glyphs inside `-webkit-line-clamp`.
 */
export function formatCardPreviewHtml(
  rawHtml: string | undefined | null,
  options: { singleLine?: boolean; maskClozeAsQuestion?: boolean } = {}
): string {
  if (!rawHtml) return '';
  const cacheKey = `${options.singleLine ? '1' : '0'}:${options.maskClozeAsQuestion ? '1' : '0'}:${rawHtml}`;
  const cached = previewHtmlCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }

  const rendered = renderMathAndRichHtml(rawHtml, options.maskClozeAsQuestion ?? false);
  if (!rendered) return '';

  // Mask rendered KaTeX blocks BEFORE stripping inline CSS styles or checking for `<svg>` media:
  // KaTeX depends on inline positioning styles (`.pstrut`, `.vlist`) and stretchy `<svg>` shapes.
  const { masked: mathMaskedRendered, blocks: previewMathBlocks } = maskAnkiMathSpans(rendered);

  // Strip `<style>` blocks and oversized inline font-size / width / background styles
  // on non-Image-Occlusion elements so 100px/48px/28px deck templates never burst out of
  // compact LibraryView cards or table rows.
  let sanitized = mathMaskedRendered.replace(EMBEDDED_STYLE_TAG_RE, '');
  if (!sanitized.includes('anki-io-wrap')) {
    sanitized = sanitized
      .replace(/<\/?center\b[^>]*>/gi, '')
      .replace(
        /(<(?!span\b[^>]*\banki-io-rect)[^>]+?)\sstyle\s*=\s*(["'])([\s\S]*?)\2/gi,
        (fullMatch, tagPrefix: string, quote: string, styleBody: string) => {
          const cleanedStyle = styleBody
            .replace(
              /\b(?:font-size|line-height|width|min-width|max-width|height|min-height|margin|padding|background|background-color)\s*:[^;]+;?/gi,
              ''
            )
            .trim();
          return cleanedStyle ? `${tagPrefix} style=${quote}${cleanedStyle}${quote}` : tagPrefix;
        }
      );
  }

  // Keep rich media, Image Occlusion wrappers, and tables intact in card boxes
  if (!options.singleLine && /<(?:img|table|svg|canvas|video|audio)\b|anki-io-wrap/i.test(sanitized)) {
    const finalRich = restoreMaskedAnkiMathSpans(sanitized, previewMathBlocks);
    if (previewHtmlCache.size >= PREVIEW_HTML_CACHE_MAX) {
      const firstKey = previewHtmlCache.keys().next().value;
      if (firstKey !== undefined) previewHtmlCache.delete(firstKey);
    }
    previewHtmlCache.set(cacheKey, finalRich);
    return finalRich;
  }

  let normalized = sanitized
    .replace(/<(p|div|li|blockquote|h[1-6])\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/\1>/gi, '<br/>')
    .replace(/<\/?(?:ul|ol)\b[^>]*>/gi, '<br/>')
    .replace(/<li\b[^>]*>/gi, '<br/>• ')
    .replace(/(<\/(?:p|div|li|blockquote|pre|section|article|h[1-6])>)/gi, '$1<br/>')
    .replace(/([^\s>])(<(?:p|div|blockquote|pre|section|article|h[1-6])\b[^>]*>)/gi, '$1<br/>$2')
    .replace(/<hr\b[^>]*>/gi, '<br/>')
    .replace(
      /<br\/>\s*((?:<\/(?:p|div|li|blockquote|pre|section|article|h[1-6])>\s*)+)<br\/>/gi,
      '$1<br/>'
    )
    .replace(/(?:<br\s*\/?>\s*){2,}/gi, '<br/>')
    .replace(/^(?:\s|<br\s*\/?>)+/gi, '')
    .replace(/(?:\s|<br\s*\/?>)+$/gi, '');

  if (options.singleLine) {
    normalized = normalized.replace(/<br\s*\/?>/gi, ' ').replace(/\s{2,}/g, ' ').trim();
  }

  const finalNormalized = restoreMaskedAnkiMathSpans(normalized, previewMathBlocks);
  if (previewHtmlCache.size >= PREVIEW_HTML_CACHE_MAX) {
    const firstKey = previewHtmlCache.keys().next().value;
    if (firstKey !== undefined) previewHtmlCache.delete(firstKey);
  }
  previewHtmlCache.set(cacheKey, finalNormalized);
  return finalNormalized;
}

const ICON_DIMENSION_LIMIT_PX = 36;
const SUBSTANTIVE_NON_IMG_MEDIA_RE = /<(video|canvas|iframe)\b|anki-io-wrap|background-image/i;
const IMG_OR_SVG_TAG_RE = /<(img|svg)\b([^>]*)>/gi;

function parseCssPxDimension(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  const m = trimmed.match(/^(\d+(?:\.\d+)?)(?:px)?$/);
  return m ? Number(m[1]) : null;
}

function isSmallInlineIconTag(attrs: string): boolean {
  const attrWidth = attrs.match(/\bwidth\s*=\s*(?:["']([^"']+)["']|([^\s>]+))/i);
  const attrHeight = attrs.match(/\bheight\s*=\s*(?:["']([^"']+)["']|([^\s>]+))/i);
  const styleMatch = attrs.match(/\bstyle\s*=\s*(["'])([\s\S]*?)\1/i);
  const styleBody = styleMatch?.[2] || '';
  const styleW = styleBody.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i)?.[1];
  const styleH = styleBody.match(/(?:^|;)\s*height\s*:\s*([^;]+)/i)?.[1];

  const w = parseCssPxDimension(attrWidth?.[1] ?? attrWidth?.[2]) ?? parseCssPxDimension(styleW);
  const h = parseCssPxDimension(attrHeight?.[1] ?? attrHeight?.[2]) ?? parseCssPxDimension(styleH);
  if (w !== null && w > 0 && w <= ICON_DIMENSION_LIMIT_PX && (h === null || h <= ICON_DIMENSION_LIMIT_PX)) {
    return true;
  }
  if (h !== null && h > 0 && h <= ICON_DIMENSION_LIMIT_PX && (w === null || w <= ICON_DIMENSION_LIMIT_PX)) {
    return true;
  }
  return false;
}

/** Returns true only when card preview markup includes substantive visual media rather than small UI icons or KaTeX SVG paths. */
export function hasSubstantiveMediaPreview(html: string | undefined | null): boolean {
  if (!html) return false;
  const { masked } = maskAnkiMathSpans(html);
  if (SUBSTANTIVE_NON_IMG_MEDIA_RE.test(masked)) return true;
  IMG_OR_SVG_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = IMG_OR_SVG_TAG_RE.exec(masked)) !== null) {
    if (!isSmallInlineIconTag(match[2] || '')) {
      return true;
    }
  }
  return false;
}

/**
 * Deterministic low-saturation SaaS palette color assignment based on deck ID or deck name hash (#6).
 */
const SAAS_DECK_PALETTE = [
  '#5B5BD6', // Indigo
  '#2F9461', // Sage Emerald
  '#2B7ABF', // Nordic Ocean
  '#C27429', // Warm Ochre
  '#C44D6C', // Dusty Rose
  '#23868C', // Fjord Teal
  '#7A50B6', // Twilight Iris
  '#475569', // Graphite Slate
];

export function getDeckColorByHash(identifier: string | undefined | null): string {
  if (!identifier) return SAAS_DECK_PALETTE[0];
  let hash = 0;
  const str = String(identifier);
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return SAAS_DECK_PALETTE[hash % SAAS_DECK_PALETTE.length];
}
