// ============================================================================
// Math rendering in card HTML (KaTeX offline engine + GitHub #5 regressions)
// 卡包常把 LaTeX 直接写进字段（PCSI 法语数学卡组用 `[$]&nbsp;sin(\frac{\pi}{2}-t)[/$]`，
// 德国数学卡组用 `\(\mathbb Q=\bigcup_n\{\frac xn\mid x\in\mathbb Z\}\)` 等）。
// 这里守住：实体不泄露出字面量、函数名与黑板体正确排版、原始 < > 不被当标签、
// 编辑器分裂出的 HTML 样式碎片不会在公式内原样印出、KaTeX 样式/SVG 在预览中安全保真。
// ============================================================================

import { section, test, ok, equal, doesNotMatch } from '../harness';
import {
  renderMathAndRichHtml,
  formatCardPreviewHtml,
  hasSubstantiveMediaPreview,
} from '../../../frontend/src/utils/mathRenderer';

function extractKatexHtmlPortion(rendered: string): string {
  return rendered.replace(/<span class="katex-mathml">[\s\S]*?<\/span>/g, '');
}

section('math renderer · entities');

test('&nbsp; inside a math expression never leaks as literal text', () => {
  const out = renderMathAndRichHtml('[$]&nbsp;sin(\\frac{\\pi}{2} - t )[/$]');
  doesNotMatch(out, /&nbsp;/i, '公式里不应出现字面量 &nbsp;');
  doesNotMatch(out, /&amp;nbsp;/i, '公式里不应出现被转义两次的 &amp;nbsp;');
  doesNotMatch(out, /katex-error/i, 'KaTeX 不应报错');
  ok(out.includes('class="katex"'), '应通过 KaTeX 渲染');
  ok(out.includes('mfrac'), '\\frac 应渲染为 KaTeX 分数结构');
  ok(out.includes('π') || out.includes('𝜋'), '\\pi 应渲染为圆周率符号');
  ok(out.includes('sin'), '函数名应保留');
});

test('&amp; is decoded once and re-escaped safely without KaTeX parse errors', () => {
  const out = renderMathAndRichHtml('[$]A &amp; B[/$]');
  doesNotMatch(out, /&amp;amp;/i, '不应出现双重转义 &amp;amp;');
  doesNotMatch(out, /katex-error/i, '非环境中的裸 &amp; 应自动转义为 \\& 并正常渲染');
  ok(out.includes('&amp;'), '输出应包含安全的 &amp; 实体');
  ok(out.includes('class="katex"'));
});

section('math renderer · operators & advanced LaTeX (GitHub #5)');

test('LaTeX function names render upright via KaTeX', () => {
  const out = renderMathAndRichHtml('[$]\\sin(x) + \\cos(y)[/$]');
  const katexHtml = extractKatexHtmlPortion(out);
  doesNotMatch(out, /katex-error/i);
  ok(katexHtml.includes('<span class="mop">sin</span>'), '\\sin 应由 KaTeX 渲染为正体 mop');
  ok(katexHtml.includes('<span class="mop">cos</span>'), '\\cos 应由 KaTeX 渲染为正体 mop');
});

test('\\left / \\right sizing commands render cleanly without raw commands in visual HTML', () => {
  const out = renderMathAndRichHtml('[$]\\left( x \\right)[/$]');
  const katexHtml = extractKatexHtmlPortion(out);
  doesNotMatch(katexHtml, /\\left|\\right/);
  ok(katexHtml.includes('x'));
});

test('renders Issue #5 German math formulas (\\mathbb, \\frac xn, \\bigcup, \\{ \\}, \\mid, \\dots, aligned, \\mathcal, \\operatorname) with no colored pill box', () => {
  const formulas = [
    '\\(X\\subset\\mathbb R^n\\)',
    '\\(\\Phi:X\\to X\\)',
    '\\(\\mathbb Q=\\bigcup_n\\{\\frac xn\\mid x\\in\\mathbb Z\\}\\)',
    '\\(M^{(n)}=M\\times\\dots\\times M\\)',
    '\\(\\operatorname{rank}(A) + \\mathcal{F}\\)',
    '\\[\\begin{aligned}f(x) &= x^2 \\\\ g(x) &= \\frac{x}{2}\\end{aligned}\\]',
  ];

  for (const raw of formulas) {
    const out = renderMathAndRichHtml(raw);
    const katexHtml = extractKatexHtmlPortion(out);
    ok(out.includes('class="katex"'), `公式应由 KaTeX 渲染: ${raw}`);
    doesNotMatch(out, /katex-error/i, `公式不应触发 KaTeX 解析错误: ${raw}`);
    doesNotMatch(katexHtml, /\\(?:mathbb|bigcup|frac|mid|dots|operatorname|mathcal|begin)/, `可视化 DOM 中不应残留未解析 LaTeX 命令: ${raw}`);
    doesNotMatch(out, /bg-\[var\(--brand-soft\)\]/, '不应强行套用主题粉/彩色底框');
  }

  const multilineOut = renderMathAndRichHtml(
    'Line 1\n\\[\\begin{aligned}a &= 1 \\\\ b &= 2\\end{aligned}\\]\nLine 2'
  );
  ok(multilineOut.includes('Line 1<br/>'), '公式外换行应保留 <br/>');
  ok(multilineOut.includes('<br/>Line 2'), '公式后换行应保留 <br/>');
  const mathMatch = multilineOut.match(/<span class="anki-math-display">[\s\S]*<\/span>/);
  ok(mathMatch && !mathMatch[0].includes('<br/>'), 'KaTeX 公式内部与 MathML 注解绝不能被插入 <br/>');
});

test('strips accidental Blink bold/span tags inside math delimiters without breaking KaTeX', () => {
  const corrupted =
    '<strong>Satz 4.1 (Brouwer, \\(</strong><span style="font-weight: bolder;">\\mathbb R^n</span><strong>\\))</strong>';
  const out = renderMathAndRichHtml(corrupted);
  const katexHtml = extractKatexHtmlPortion(out);
  doesNotMatch(out, /katex-error/i, '清理碎片标签后 KaTeX 应无报错');
  doesNotMatch(katexHtml, /font-weight|&lt;\/strong&gt;|&lt;span/, '视觉区绝不能把 HTML 碎片当文字印出');
  ok(out.includes('class="katex"'));
});

test('formatCardPreviewHtml preserves KaTeX styles and hasSubstantiveMediaPreview ignores KaTeX SVG', () => {
  const sqrtPreview = formatCardPreviewHtml('Let $y = \\sqrt{x^2 + 1}$ be continuous.');
  ok(sqrtPreview.includes('class="katex"'), '卡片库预览应保留完整 KaTeX 输出');
  ok(sqrtPreview.includes('style="'), '卡片库预览不能剥离 KaTeX 所需的内联定位 style');
  equal(
    hasSubstantiveMediaPreview(sqrtPreview),
    false,
    '纯数学公式中的 KaTeX <svg> 根号不应把文本数学卡误判为大图媒体卡'
  );
});

section('math renderer · raw angle brackets');

test('raw < and > inside math are escaped instead of becoming tags', () => {
  const out = renderMathAndRichHtml('[$]a < b > c[/$]');
  ok(out.includes('&lt;') && out.includes('&gt;'));
  doesNotMatch(out, /<b>/);
});

section('math renderer · cloze ordinal pills');

test('multi-cloze question and answer render active pills and plain inactive clozes', () => {
  const src = '54353453453哈哈哈哈哈哈 {{c1::哈哈}} 哈哈低调{{c2::低调}}';
  const q1 = renderMathAndRichHtml(src, true, 1);
  ok(q1.includes('class="anki-cloze-question">[...]</span>'));
  ok(q1.includes('class="cloze-inactive" data-ordinal="2">低调</span>'));
  doesNotMatch(q1, /\{\{c\d+::/);

  const a1 = renderMathAndRichHtml(src, false, 1);
  ok(a1.includes('class="anki-cloze-answer">哈哈</span>'));
  ok(a1.includes('class="cloze-inactive" data-ordinal="2">低调</span>'));

  const q2 = renderMathAndRichHtml(src, true, 2);
  ok(q2.includes('class="cloze-inactive" data-ordinal="1">哈哈</span>'));
  ok(q2.includes('class="anki-cloze-question">[...]</span>'));
});

section('math renderer · substantive media preview');

test('tiny attribute-sized icons and inline UI badges do not classify text cards as media cards', () => {
  equal(
    hasSubstantiveMediaPreview(
      '<table width="100%"><tr><td>Word List 1</td><td><img src="0-books.png" width="15px"><a href="eudic://dict//sweat">Eudic</a></td></tr></table><div>sweat</div>'
    ),
    false,
    'TOEFL 绿宝书 15px 词典图标不应被判为大图媒体卡'
  );
  equal(
    hasSubstantiveMediaPreview('<img src="badge.png" style="width:16px;height:16px"> <span>note</span>'),
    false,
    '内联样式小于等于 36px 的图标不应被判为媒体卡'
  );
  equal(
    hasSubstantiveMediaPreview('<svg width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/></svg><span>ok</span>'),
    false,
    '小型内联 SVG 图标不应被判为媒体卡'
  );
});

test('real images, image occlusion, and mixed icon + photo cards still detect substantive media', () => {
  equal(
    hasSubstantiveMediaPreview('<div>Anatomy <img src="diagram.png"></div>'),
    true,
    '未限定小尺寸的图片应保留媒体卡识别'
  );
  equal(
    hasSubstantiveMediaPreview('<div>Chart <img src="chart.png" width="240"></div>'),
    true,
    '显式大尺寸图片（width="240"）应识别为媒体卡'
  );
  equal(
    hasSubstantiveMediaPreview('<div class="anki-io-wrap"><img src="io.png" width="18"></div>'),
    true,
    'Image Occlusion 容器应始终识别为媒体卡'
  );
  equal(
    hasSubstantiveMediaPreview('<div><img src="0-books.png" width="15px"> Eudic <img src="photo.jpg"></div>'),
    true,
    '同时包含小图标与正文配图时仍应识别为媒体卡'
  );
});
