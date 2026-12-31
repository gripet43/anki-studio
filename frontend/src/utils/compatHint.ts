// ============================================================================
// Pure SSR-safe helper to detect Track A rendering issues and suggest
// enabling Sandbox Compatibility Mode for the current note type / globally.
// ============================================================================

import type { ReviewCardItem } from '../bridge/pycmd';

export type CompatIssueReason =
  | 'script'
  | 'interactive'
  | 'empty_render'
  | 'broken_media'
  | 'raw_template';

const MEDIA_TAG_RE = /<(?:img|svg|canvas|video|audio|math|iframe|object)\b|anki-io-wrap/i;
const RAW_TEMPLATE_LEAK_RE = /(?:\{\{(?!c\d+::)[^}]{1,40}\}\}|&lt;script\b)/i;

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasVisibleContentOrMedia(html: string | undefined | null, fallbackText?: string | null): boolean {
  const rawHtml = String(html || '');
  if (MEDIA_TAG_RE.test(rawHtml)) return true;
  if (stripHtmlTags(rawHtml).length > 0) return true;
  return String(fallbackText || '').trim().length > 0;
}

export function detectTrackACardIssue(
  card: Pick<
    ReviewCardItem,
    | 'compatSuggested'
    | 'compatSuggestReason'
    | 'frontHtml'
    | 'backHtml'
    | 'front'
    | 'meaning'
    | 'sandboxFrontHtml'
    | 'sandboxBackHtml'
    | 'mcq'
  >,
  opts: { isFlipped: boolean; runtimeBrokenMedia?: boolean }
): CompatIssueReason | null {
  if (!card || card.mcq) return null;
  const hasSandboxHtml = Boolean(
    String(card.sandboxFrontHtml || '').trim() || String(card.sandboxBackHtml || '').trim()
  );
  if (!hasSandboxHtml) return null;

  if (card.compatSuggested) {
    return card.compatSuggestReason || 'script';
  }
  if (opts.runtimeBrokenMedia) {
    return 'broken_media';
  }

  const frontHtml = String(card.frontHtml || '');
  const backHtml = String(card.backHtml || '');
  if (RAW_TEMPLATE_LEAK_RE.test(frontHtml) || (opts.isFlipped && RAW_TEMPLATE_LEAK_RE.test(backHtml))) {
    return 'raw_template';
  }

  if (
    opts.isFlipped &&
    !hasVisibleContentOrMedia(backHtml, card.meaning) &&
    hasVisibleContentOrMedia(card.sandboxBackHtml)
  ) {
    return 'empty_render';
  }

  return null;
}
