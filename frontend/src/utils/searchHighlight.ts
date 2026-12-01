// ============================================================================
// Anki Studio — Safe HTML & Plain-Text Search Keyword Highlighter
// Highlights Card Library search keywords across Gallery & Table previews
// without corrupting HTML attributes, entities, KaTeX math, SVG, or <rt> ruby.
// ============================================================================

const MAX_HIGHLIGHT_TERMS = 12;

/** Anki metadata search prefixes whose values should not be highlighted in card text. */
const ANKI_META_SEARCH_PREFIX_RE =
  /^(?:deck|tag|is|flag|prop|rated|added|edited|introduced|note|card|cid|nid|did|mid|re):/i;

/** Field-scoped prefixes like `front:apple` or `back:"hello world"` where the value IS card text. */
const FIELD_SCOPED_PREFIX_RE = /^[a-zA-Z_][a-zA-Z0-9_-]*:(.*)$/;

const BOOLEAN_OPERATORS = new Set(['or', 'and']);

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripWrappingParensAndWildcards(token: string): string {
  let s = token.trim();
  while (s.startsWith('(')) s = s.slice(1);
  while (s.endsWith(')')) s = s.slice(0, -1);
  // Strip Anki wildcards `*` and `_` only at token edges so literal underscores inside words stay intact
  s = s.replace(/^\*+|\*+$/g, '').trim();
  return s;
}

/**
 * Extracts normalized, deduplicated highlight terms from a Card Library search query.
 * Respects quoted phrases, skips negated terms (`-foo`), boolean operators (`OR`/`AND`),
 * and Anki metadata prefixes (`deck:`, `tag:`, `is:`, `flag:`, etc.).
 * Returns terms sorted longest-first so longer matches win over prefixes.
 */
export function extractSearchHighlightTerms(rawQuery: string | undefined | null): string[] {
  if (!rawQuery) return [];
  const trimmed = rawQuery.trim();
  if (!trimmed) return [];

  const tokens: Array<{ value: string; quoted: boolean; negated: boolean }> = [];
  const len = trimmed.length;
  let i = 0;

  while (i < len) {
    while (i < len && /\s/.test(trimmed[i])) i++;
    if (i >= len) break;

    let negated = false;
    if (trimmed[i] === '-') {
      negated = true;
      i++;
      if (i >= len || /\s/.test(trimmed[i])) continue;
    }

    if (trimmed[i] === '"') {
      i++;
      const start = i;
      while (i < len && trimmed[i] !== '"') i++;
      const phrase = trimmed.slice(start, i).trim();
      if (i < len && trimmed[i] === '"') i++;
      if (phrase) {
        tokens.push({ value: phrase, quoted: true, negated });
      }
      continue;
    }

    const start = i;
    let inQuote = false;
    while (i < len) {
      const ch = trimmed[i];
      if (ch === '"') {
        inQuote = !inQuote;
        i++;
        continue;
      }
      if (!inQuote && /\s/.test(ch)) break;
      i++;
    }
    const rawTok = trimmed.slice(start, i);
    if (rawTok) {
      tokens.push({ value: rawTok, quoted: false, negated });
    }
  }

  const seenLower = new Set<string>();
  const terms: string[] = [];

  for (const tok of tokens) {
    if (tok.negated) continue;
    let candidate = tok.value;

    if (!tok.quoted) {
      let unwrapped = candidate.trim();
      while (unwrapped.startsWith('(')) unwrapped = unwrapped.slice(1);
      while (unwrapped.endsWith(')')) unwrapped = unwrapped.slice(0, -1);
      unwrapped = unwrapped.trim();
      if (!unwrapped || unwrapped.startsWith('-')) continue;
      if (BOOLEAN_OPERATORS.has(unwrapped.toLowerCase())) continue;
      if (ANKI_META_SEARCH_PREFIX_RE.test(unwrapped)) continue;
      const fieldMatch = FIELD_SCOPED_PREFIX_RE.exec(unwrapped);
      if (fieldMatch) {
        candidate = fieldMatch[1].replace(/^"|"$/g, '').trim();
      } else {
        candidate = stripWrappingParensAndWildcards(unwrapped);
      }
    } else {
      candidate = candidate.trim();
    }

    if (!candidate) continue;
    const lower = candidate.toLowerCase();
    if (seenLower.has(lower)) continue;
    seenLower.add(lower);
    terms.push(candidate);
    if (terms.length >= MAX_HIGHLIGHT_TERMS) break;
  }

  // Match longest terms first so `category` wins over `cat`
  terms.sort((a, b) => b.length - a.length);
  return terms;
}

function buildTermsRegExp(terms: readonly string[]): RegExp | null {
  if (terms.length === 0) return null;
  const pattern = terms.map(escapeRegExp).join('|');
  return new RegExp(pattern, 'gi');
}

const HTML_ENTITY_RE = /(&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#x[0-9a-fA-F]+);)/g;

/**
 * Highlights matches inside a single plain text chunk (already outside HTML tags),
 * splitting around HTML character entities (`&amp;`, `&nbsp;`, `&#39;`, etc.) so
 * entity names are never partially wrapped in `<mark>`.
 */
function highlightTextChunkPreservingEntities(text: string, re: RegExp): string {
  if (!text) return text;
  if (!text.includes('&')) {
    re.lastIndex = 0;
    return text.replace(re, '<mark class="library-search-mark">$&</mark>');
  }
  const parts = text.split(HTML_ENTITY_RE);
  for (let idx = 0; idx < parts.length; idx++) {
    // Odd indices are matched HTML entities — leave untouched
    if (idx % 2 === 1 || !parts[idx]) continue;
    re.lastIndex = 0;
    parts[idx] = parts[idx].replace(re, '<mark class="library-search-mark">$&</mark>');
  }
  return parts.join('');
}

/** Tags whose text descendants must never be highlighted (code/math/ruby annotations/existing marks). */
const SKIP_SUBTREE_TAGS = new Set(['script', 'style', 'svg', 'math', 'rt', 'rp', 'mark']);

const PROTECTED_SPAN_CLASS_RE =
  /\bclass\s*=\s*(?:"[^"]*\b(?:anki-math-(?:inline|display)|katex|anki-io-rect(?:-resolved)?)\b[^"]*"|'[^']*\b(?:anki-math-(?:inline|display)|katex|anki-io-rect(?:-resolved)?)\b[^']*')/i;

/**
 * Safely wraps search keyword matches in `<mark class="library-search-mark">`
 * inside pre-sanitized card preview HTML.
 * Never mutates HTML tag names, attributes, entities, KaTeX math blocks, SVG,
 * `<style>`, `<rt>` furigana readings, or existing `<mark>` elements.
 */
export function highlightHtmlSearchTerms(
  html: string | undefined | null,
  queryOrTerms: string | readonly string[]
): string {
  if (!html) return '';
  const terms =
    typeof queryOrTerms === 'string'
      ? extractSearchHighlightTerms(queryOrTerms)
      : queryOrTerms;
  const re = buildTermsRegExp(terms);
  if (!re) return html;

  const out: string[] = [];
  const skipStack: string[] = [];
  const len = html.length;
  let i = 0;

  while (i < len) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      const tail = html.slice(i);
      out.push(skipStack.length === 0 ? highlightTextChunkPreservingEntities(tail, re) : tail);
      break;
    }

    if (lt > i) {
      const chunk = html.slice(i, lt);
      out.push(skipStack.length === 0 ? highlightTextChunkPreservingEntities(chunk, re) : chunk);
    }

    // HTML comments `<!-- ... -->`
    if (html.startsWith('<!--', lt)) {
      const endComment = html.indexOf('-->', lt + 4);
      const next = endComment >= 0 ? endComment + 3 : len;
      out.push(html.slice(lt, next));
      i = next;
      continue;
    }

    const nextChar = html[lt + 1];
    // Literal `<` not starting a tag (e.g. `a < b`)
    if (!nextChar || !/[A-Za-z/!?]/.test(nextChar)) {
      out.push('<');
      i = lt + 1;
      continue;
    }

    // Scan to closing `>`, respecting quoted attribute values
    let j = lt + 1;
    let quote: string | null = null;
    while (j < len) {
      const ch = html[j];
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
      out.push(html.slice(lt));
      break;
    }

    const fullTag = html.slice(lt, j + 1);
    out.push(fullTag);
    i = j + 1;

    const inner = html.slice(lt + 1, j);
    if (inner.startsWith('!') || inner.startsWith('?')) continue;

    const isEnd = inner.startsWith('/');
    const body = isEnd ? inner.slice(1).trim() : inner;
    const tagMatch = /^([A-Za-z][A-Za-z0-9:-]*)/.exec(body);
    if (!tagMatch) continue;
    const tagLower = tagMatch[1].toLowerCase();

    if (isEnd) {
      if (tagLower === 'ruby') {
        while (
          skipStack.length > 0 &&
          (skipStack[skipStack.length - 1] === 'rt' || skipStack[skipStack.length - 1] === 'rp')
        ) {
          skipStack.pop();
        }
      } else if (skipStack.length > 0 && skipStack[skipStack.length - 1] === tagLower) {
        skipStack.pop();
      }
      continue;
    }

    const isSelfClosing = /\/\s*$/.test(body);
    if (isSelfClosing) continue;

    if (skipStack.length > 0) {
      const top = skipStack[skipStack.length - 1];
      // HTML5 auto-closes `<rt>`/`<rp>` when a sibling ruby annotation tag starts
      if ((top === 'rt' || top === 'rp') && (tagLower === 'rt' || tagLower === 'rp' || tagLower === 'rb' || tagLower === 'rtc')) {
        skipStack.pop();
      } else {
        if (top === tagLower) {
          skipStack.push(tagLower);
        }
        continue;
      }
    }

    if (SKIP_SUBTREE_TAGS.has(tagLower)) {
      skipStack.push(tagLower);
    } else if (tagLower === 'span' && PROTECTED_SPAN_CLASS_RE.test(body)) {
      skipStack.push('span');
    }
  }

  return out.join('');
}

export interface TextHighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Splits a plain string (such as a deck name or tag) into matched/unmatched segments
 * for safe React rendering without `dangerouslySetInnerHTML`.
 */
export function highlightPlainTextSegments(
  text: string,
  terms: readonly string[]
): TextHighlightSegment[] {
  if (!text) return [];
  const re = buildTermsRegExp(terms);
  if (!re) return [{ text, match: false }];

  const segments: TextHighlightSegment[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  re.lastIndex = 0;

  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (m.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, m.index), match: false });
    }
    segments.push({ text: m[0], match: true });
    lastIndex = m.index + m[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), match: false });
  }

  return segments.length > 0 ? segments : [{ text, match: false }];
}
