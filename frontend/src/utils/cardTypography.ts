/**
 * Cross-platform card typography helpers aligned with @studiocards/core.
 * Shared across ReviewerView, ZenReviewView, SandboxCardFrame, and McqReviewCard.
 */

export type ReviewFontFamily = 'default' | 'sans' | 'serif' | 'mono';
export type ReviewLineHeight = 'compact' | 'normal' | 'relaxed';
export type ReviewTextAlign = 'auto' | 'left' | 'center';

export const VALID_REVIEW_FONT_FAMILIES: readonly ReviewFontFamily[] = [
  'default',
  'sans',
  'serif',
  'mono',
];

export const VALID_REVIEW_LINE_HEIGHTS: readonly ReviewLineHeight[] = [
  'compact',
  'normal',
  'relaxed',
];

export const VALID_REVIEW_TEXT_ALIGNS: readonly ReviewTextAlign[] = [
  'auto',
  'left',
  'center',
];

export function resolveReviewFontFamilyCss(family: ReviewFontFamily): string | undefined {
  switch (family) {
    case 'sans':
      return '-apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans CJK SC", "Helvetica Neue", sans-serif';
    case 'serif':
      return '"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", Georgia, "Times New Roman", serif';
    case 'mono':
      return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Noto Sans Mono CJK SC", monospace';
    case 'default':
    default:
      return undefined;
  }
}

export function resolveReviewLineHeightValue(lh: ReviewLineHeight): number {
  switch (lh) {
    case 'compact':
      return 1.45;
    case 'relaxed':
      return 1.98;
    case 'normal':
    default:
      return 1.72;
  }
}

export function buildReviewTypographyOverrideCss(params: {
  scopeSelector: string;
  fontFamily?: string;
  lineHeight?: number;
  textAlign?: ReviewTextAlign;
}): string {
  const { scopeSelector, fontFamily, lineHeight, textAlign } = params;
  const rules: string[] = [];

  if (fontFamily && fontFamily.trim()) {
    const safeFamily = fontFamily.replace(/[{};<>]/g, '').trim();
    if (safeFamily) {
      rules.push(
        `${scopeSelector}, ${scopeSelector} *:not(code):not(pre):not(kbd):not(samp):not(.katex):not(.katex *):not(.MathJax):not(.MathJax *) { font-family: ${safeFamily} !important; }`
      );
    }
  }

  if (typeof lineHeight === 'number' && Number.isFinite(lineHeight) && lineHeight > 0.8) {
    rules.push(
      `${scopeSelector}, ${scopeSelector} p, ${scopeSelector} div, ${scopeSelector} li, ${scopeSelector} span, ${scopeSelector} td, ${scopeSelector} th, ${scopeSelector} blockquote { line-height: ${lineHeight} !important; }`
    );
  }

  if (textAlign === 'left' || textAlign === 'center') {
    rules.push(
      `${scopeSelector}, ${scopeSelector} p, ${scopeSelector} div, ${scopeSelector} section, ${scopeSelector} article, ${scopeSelector} h1, ${scopeSelector} h2, ${scopeSelector} h3, ${scopeSelector} h4 { text-align: ${textAlign} !important; }`
    );
  }

  return rules.join('\n');
}
