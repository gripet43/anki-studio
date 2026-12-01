import assert from 'node:assert/strict';
import { section, test } from '../harness';
import {
  extractSearchHighlightTerms,
  highlightHtmlSearchTerms,
  highlightPlainTextSegments,
} from '../../../frontend/src/utils/searchHighlight';

section('Card Library search keyword highlight');

test('extractSearchHighlightTerms parses multi-word, quoted phrases, and skips Anki operators/negations', () => {
  assert.deepEqual(extractSearchHighlightTerms(''), []);
  assert.deepEqual(extractSearchHighlightTerms('   '), []);
  assert.deepEqual(
    extractSearchHighlightTerms('cat category -dog deck:English tag:vocab is:due OR "active recall"'),
    ['active recall', 'category', 'cat']
  );
  assert.deepEqual(
    extractSearchHighlightTerms('front:photosynthesis -is:suspended flag:1'),
    ['photosynthesis']
  );
  assert.deepEqual(extractSearchHighlightTerms('*记忆* (遗忘曲线)'), ['遗忘曲线', '记忆']);
  assert.deepEqual(
    extractSearchHighlightTerms('(deck:English) (-dog) (OR) alpha'),
    ['alpha']
  );
});

test('highlightHtmlSearchTerms highlights case-insensitively across English and CJK text', () => {
  const res = highlightHtmlSearchTerms('<div>Active Recall 记忆曲线</div>', 'recall 记忆');
  assert.equal(
    res,
    '<div>Active <mark class="library-search-mark">Recall</mark> <mark class="library-search-mark">记忆</mark>曲线</div>'
  );
});

test('highlightHtmlSearchTerms never corrupts HTML attributes, tag names, or HTML entities', () => {
  const html =
    '<div class="apple-box"><img src="apple.png" alt="apple" /><span>Eat apple &amp; banana&nbsp;pie</span></div>';
  const res = highlightHtmlSearchTerms(html, 'apple amp nbsp img');
  assert.ok(res.includes('<div class="apple-box">'));
  assert.ok(res.includes('<img src="apple.png" alt="apple" />'));
  assert.ok(res.includes('&amp;'));
  assert.ok(res.includes('&nbsp;'));
  assert.ok(res.includes('Eat <mark class="library-search-mark">apple</mark> &amp; banana&nbsp;pie'));
});

test('highlightHtmlSearchTerms skips KaTeX math blocks, ruby <rt>, and existing <mark> tags', () => {
  const html =
    '<p>公式 <span class="anki-math-inline"><span class="katex"><span>x</span></span></span> 与 <ruby>漢字<rt>かんじ</rt></ruby> 和 x 轴</p>';
  const res = highlightHtmlSearchTerms(html, 'x かん');
  // KaTeX inner `x` and `<rt>かんじ</rt>` must stay untouched; plain `x` outside math is highlighted
  assert.ok(res.includes('<span class="anki-math-inline"><span class="katex"><span>x</span></span></span>'));
  assert.ok(res.includes('<rt>かんじ</rt>'));
  assert.ok(res.includes('和 <mark class="library-search-mark">x</mark> 轴'));

  // Unclosed <rt> inside </ruby> must not suppress highlighting for text that follows </ruby>
  const unclosedRuby = '<p><ruby>漢字<rt>かんじ</ruby> x 轴</p>';
  const resRuby = highlightHtmlSearchTerms(unclosedRuby, 'x かん');
  assert.ok(resRuby.includes('<rt>かんじ</ruby>'));
  assert.ok(resRuby.includes('<mark class="library-search-mark">x</mark> 轴'));

  const alreadyMarked = '<p><mark>hello</mark> hello</p>';
  assert.equal(
    highlightHtmlSearchTerms(alreadyMarked, 'hello'),
    '<p><mark>hello</mark> <mark class="library-search-mark">hello</mark></p>'
  );
});

test('highlightPlainTextSegments splits plain text cleanly for React rendering', () => {
  assert.deepEqual(highlightPlainTextSegments('英语::核心词汇', ['核心']), [
    { text: '英语::', match: false },
    { text: '核心', match: true },
    { text: '词汇', match: false },
  ]);
  assert.deepEqual(highlightPlainTextSegments('no match', ['xyz']), [
    { text: 'no match', match: false },
  ]);
});
