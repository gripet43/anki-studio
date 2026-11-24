// ============================================================================
// Anki Studio — Pure Offline LaTeX / MathJax Formula, Furigana & Rich HTML Renderer
// Converts \( ... \), \[ ... \], $$ ... $$, $ ... $, [latex]...[/latex],
// [$]...[/$], Cloze {{c1::...}}, and Japanese Furigana 漢字[かな] into clean,
// styled HTML without external CDNs.
// Bug #13 Fix: Escapes `<` and `>` inside LaTeX expressions BEFORE injecting HTML
// tags so inequalities like `\( a < b \)` never truncate DOM nodes!
// ============================================================================

const GREEK_AND_SYMBOLS: Record<string, string> = {
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\delta': 'δ',
  '\\epsilon': 'ε',
  '\\varepsilon': 'ε',
  '\\zeta': 'ζ',
  '\\eta': 'η',
  '\\theta': 'θ',
  '\\iota': 'ι',
  '\\kappa': 'κ',
  '\\lambda': 'λ',
  '\\mu': 'μ',
  '\\nu': 'ν',
  '\\xi': 'ξ',
  '\\pi': 'π',
  '\\rho': 'ρ',
  '\\sigma': 'σ',
  '\\tau': 'τ',
  '\\upsilon': 'υ',
  '\\phi': 'φ',
  '\\varphi': 'φ',
  '\\chi': 'χ',
  '\\psi': 'ψ',
  '\\omega': 'ω',
  '\\Gamma': 'Γ',
  '\\Delta': 'Δ',
  '\\Theta': 'Θ',
  '\\Lambda': 'Λ',
  '\\Xi': 'Ξ',
  '\\Pi': 'Π',
  '\\Sigma': 'Σ',
  '\\Phi': 'Φ',
  '\\Psi': 'Ψ',
  '\\Omega': 'Ω',
  '\\times': '×',
  '\\div': '÷',
  '\\cdot': '·',
  '\\pm': '±',
  '\\mp': '∓',
  '\\le': '≤',
  '\\leq': '≤',
  '\\ge': '≥',
  '\\geq': '≥',
  '\\ne': '≠',
  '\\neq': '≠',
  '\\approx': '≈',
  '\\equiv': '≡',
  '\\sim': '∼',
  '\\propto': '∝',
  '\\infty': '∞',
  '\\partial': '∂',
  '\\nabla': '∇',
  '\\forall': '∀',
  '\\exists': '∃',
  '\\in': '∈',
  '\\notin': '∉',
  '\\subset': '⊂',
  '\\subseteq': '⊆',
  '\\cup': '∪',
  '\\cap': '∩',
  '\\emptyset': '∅',
  '\\to': '→',
  '\\rightarrow': '→',
  '\\leftarrow': '←',
  '\\leftrightarrow': '↔',
  '\\Rightarrow': '⇒',
  '\\Leftarrow': '⇐',
  '\\Leftrightarrow': '⇔',
  '\\sum': '∑',
  '\\prod': '∏',
  '\\int': '∫',
  '\\oint': '∮',
  '\\therefore': '∴',
  '\\because': '∵',
  '\\angle': '∠',
  '\\perp': '⊥',
  '\\parallel': '∥',
  '\\ldots': '…',
  '\\cdots': '⋯',
};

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
  'use',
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

function isSafeClientCardUrl(rawVal: string): boolean {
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
  return false;
}

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseAndSanitizeHtmlAttrs(rawAttrs: string): string {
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
    if (CLIENT_URL_ATTRS.has(lowerName) && !isSafeClientCardUrl(rawVal)) continue;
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
    const safeAttrs = parseAndSanitizeHtmlAttrs(rawAttrs);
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

function formatLatexExpression(
  expr: string,
  isDisplayMode: boolean,
  styleMode: 'tailwind' | 'sandbox' = 'tailwind'
): string {
  // Bug #13 Fix: Escape raw `<` and `>` first so `a < b` or `x > 0` is never parsed as an HTML tag
  let s = decodeMathEntities(expr)
    .trim()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const isSandbox = styleMode === 'sandbox';

  // Remove \left and \right sizing commands
  s = s.replace(/\\left\b/g, '').replace(/\\right\b/g, '');

  // LaTeX 函数名是正体（\sin(x) 里的 sin 不该跟着变量一起斜体）
  s = s.replace(
    /\\(sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|lg|exp|lim|max|min|det|gcd)\b/g,
    isSandbox ? '<span class="anki-math-fn">$1</span>' : '<span class="not-italic">$1</span>'
  );

  // \text{...} or \mathrm{...}
  s = s.replace(
    /\\(?:text|mathrm|mathbf|mathit)\{([^{}]*)\}/g,
    isSandbox
      ? '<span class="anki-math-text">$1</span>'
      : '<span class="font-sans not-italic">$1</span>'
  );

  // \frac{a}{b} (support nested up to 2 levels)
  const fracRegex = /\\frac\{([^{}]*)\}\{([^{}]*)\}/g;
  const fracTpl = isSandbox
    ? '<span class="anki-math-frac"><span class="anki-math-frac-num">$1</span><span class="anki-math-frac-den">$2</span></span>'
    : '<span class="inline-flex flex-col items-center align-middle mx-1 text-[0.9em] leading-tight">' +
      '<span class="border-b border-current px-1 pb-0.5">$1</span>' +
      '<span class="px-1 pt-0.5">$2</span>' +
      '</span>';
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(fracRegex, fracTpl);
  }

  // \sqrt[n]{x} and \sqrt{x}
  s = s.replace(
    /\\sqrt\[([^\]]+)\]\{([^{}]*)\}/g,
    isSandbox
      ? '<span class="anki-math-sqrt"><sup class="anki-math-sqrt-idx">$1</sup>√<span class="anki-math-sqrt-rad">$2</span></span>'
      : '<span class="inline-flex items-baseline"><sup class="text-[0.7em] mr-0.5">$1</sup>√<span class="border-t border-current px-0.5">$2</span></span>'
  );
  s = s.replace(
    /\\sqrt\{([^{}]*)\}/g,
    isSandbox
      ? '<span class="anki-math-sqrt">√<span class="anki-math-sqrt-rad">$1</span></span>'
      : '<span class="inline-flex items-baseline">√<span class="border-t border-current px-0.5">$1</span></span>'
  );

  // Superscripts and subscripts: ^{...}, _{...}, ^x, _x
  const supCls = isSandbox ? 'anki-math-sup' : 'text-[0.75em] leading-none ml-0.5';
  const subCls = isSandbox ? 'anki-math-sub' : 'text-[0.75em] leading-none ml-0.5';
  const supShortCls = isSandbox ? 'anki-math-sup' : 'text-[0.75em] leading-none';
  const subShortCls = isSandbox ? 'anki-math-sub' : 'text-[0.75em] leading-none';
  s = s.replace(/\^\{([^{}]+)\}/g, `<sup class="${supCls}">$1</sup>`);
  s = s.replace(/_\{([^{}]+)\}/g, `<sub class="${subCls}">$1</sub>`);
  s = s.replace(/\^([A-Za-z0-9+\-=])/g, `<sup class="${supShortCls}">$1</sup>`);
  s = s.replace(/_([A-Za-z0-9+\-=])/g, `<sub class="${subShortCls}">$1</sub>`);

  // Replace known LaTeX Greek letters and math operators
  for (const [cmd, sym] of Object.entries(GREEK_AND_SYMBOLS)) {
    const escaped = cmd.replace(/\\/g, '\\\\');
    s = s.replace(new RegExp(`${escaped}(?![A-Za-z])`, 'g'), sym);
  }

  // Clean remaining formatting commands like \, \; \quad \qquad
  s = s.replace(/\\(?:quad|qquad|,|;|!|:)/g, ' ');

  const wrapperClass = isSandbox
    ? isDisplayMode
      ? 'anki-math-display'
      : 'anki-math-inline'
    : isDisplayMode
    ? 'my-2.5 py-2 px-3.5 rounded-xl bg-[var(--brand-soft)] border border-[var(--brand-border)] block text-center font-serif italic text-[1.08em] tracking-wide'
    : 'px-1.5 py-0.5 mx-0.5 rounded bg-[var(--brand-soft)] text-[var(--brand-text)] font-serif italic text-[1.02em] inline-block align-baseline';

  return `<span class="${wrapperClass}">${s}</span>`;
}

const SANDBOX_PROTECTED_BLOCK_RE =
  /<(script|style|textarea|pre|code)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

/**
 * Renders LaTeX / MathJax expressions inside sandboxed iframe card HTML while
 * strictly preserving `<script>`, `<style>`, `<pre>`, `<code>`, and `<textarea>`
 * blocks verbatim and emitting self-contained `.anki-math-*` semantic classes.
 */
export function renderLatexInSandboxHtml(rawHtml: string | undefined | null): string {
  if (!rawHtml) return '';
  let html = String(rawHtml);
  if (!html.includes('\\') && !html.includes('$') && !html.includes('[')) {
    return html;
  }

  const protectedBlocks: string[] = [];
  html = html.replace(SANDBOX_PROTECTED_BLOCK_RE, (match) => {
    const idx = protectedBlocks.push(match) - 1;
    return `\uE000ANKI_SB_BLOCK_${idx}\uE001`;
  });

  // 1. Display math
  html = html.replace(/\\\[([\s\S]*?)\\\]/g, (_, expr) =>
    formatLatexExpression(expr, true, 'sandbox')
  );
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) =>
    formatLatexExpression(expr, true, 'sandbox')
  );
  html = html.replace(/\[latex\]([\s\S]*?)\[\/latex\]/gi, (_, expr) =>
    formatLatexExpression(expr, true, 'sandbox')
  );
  html = html.replace(/\[\$\$\]([\s\S]*?)\[\/\$\$\]/g, (_, expr) =>
    formatLatexExpression(expr, true, 'sandbox')
  );

  // 2. Inline math
  html = html.replace(/\\\(([\s\S]*?)\\\)/g, (_, expr) =>
    formatLatexExpression(expr, false, 'sandbox')
  );
  html = html.replace(/\[\$\]([\s\S]*?)\[\/\$\]/g, (_, expr) =>
    formatLatexExpression(expr, false, 'sandbox')
  );
  html = html.replace(/\$([^\n$<>]+?)\$/g, (match, expr) => {
    const trimmed = String(expr).trim();
    if (!trimmed || /^\d+(\.\d+)?$/.test(trimmed)) return match;
    return formatLatexExpression(expr, false, 'sandbox');
  });

  if (protectedBlocks.length > 0) {
    html = html.replace(/\uE000ANKI_SB_BLOCK_(\d+)\uE001/g, (_, idxStr: string) => {
      return protectedBlocks[Number(idxStr)] ?? '';
    });
  }

  return html;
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

  // 1. Display math: \[ ... \] or $$ ... $$ or [latex] ... [/latex] or [$$] ... [/$$]
  html = html.replace(/\\\[([\s\S]*?)\\\]/g, (_, expr) => formatLatexExpression(expr, true));
  html = html.replace(/\$\$([\s\S]*?)\$\$/g, (_, expr) => formatLatexExpression(expr, true));
  html = html.replace(/\[latex\]([\s\S]*?)\[\/latex\]/gi, (_, expr) => formatLatexExpression(expr, true));
  html = html.replace(/\[\$\$\]([\s\S]*?)\[\/\$\$\]/g, (_, expr) => formatLatexExpression(expr, true));

  // 2. Inline math: \( ... \) or [$] ... [/$] or $ ... $ (single line, non-currency)
  html = html.replace(/\\\(([\s\S]*?)\\\)/g, (_, expr) => formatLatexExpression(expr, false));
  html = html.replace(/\[\$\]([\s\S]*?)\[\/\$\]/g, (_, expr) => formatLatexExpression(expr, false));
  html = html.replace(/\$([^\n$]+?)\$/g, (match, expr) => {
    if (/^\d+(\.\d+)?$/.test(expr.trim())) return match;
    return formatLatexExpression(expr, false);
  });

  // 3. Newline preservation: convert \n to <br/> for plain text / simple fields,
  //    but never inside `.anki-native-card` template HTML where newlines are template indentation.
  if (html.includes('\n') && !html.includes('anki-native-card')) {
    html = html.replace(/(<br\s*\/?>)\s*\r?\n/gi, '$1');
    html = html.replace(/\r\n|\r|\n/g, '<br/>');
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

  // Strip `<style>` blocks and oversized inline font-size / width / background styles
  // on non-Image-Occlusion elements so 100px/48px/28px deck templates never burst out of
  // compact LibraryView cards or table rows.
  let sanitized = rendered.replace(EMBEDDED_STYLE_TAG_RE, '');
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
    if (previewHtmlCache.size >= PREVIEW_HTML_CACHE_MAX) {
      const firstKey = previewHtmlCache.keys().next().value;
      if (firstKey !== undefined) previewHtmlCache.delete(firstKey);
    }
    previewHtmlCache.set(cacheKey, sanitized);
    return sanitized;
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

  if (previewHtmlCache.size >= PREVIEW_HTML_CACHE_MAX) {
    const firstKey = previewHtmlCache.keys().next().value;
    if (firstKey !== undefined) previewHtmlCache.delete(firstKey);
  }
  previewHtmlCache.set(cacheKey, normalized);
  return normalized;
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

/** Returns true only when card preview markup includes substantive visual media rather than small UI icons. */
export function hasSubstantiveMediaPreview(html: string | undefined | null): boolean {
  if (!html) return false;
  if (SUBSTANTIVE_NON_IMG_MEDIA_RE.test(html)) return true;
  IMG_OR_SVG_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = IMG_OR_SVG_TAG_RE.exec(html)) !== null) {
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
