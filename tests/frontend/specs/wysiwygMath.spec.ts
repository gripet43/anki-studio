// ============================================================================
// WYSIWYG bold + math split repair (GitHub #5-2)
// ============================================================================

import { section, test, equal, ok } from '../harness';
import { repairSplitHtmlInsideMath } from '../../../frontend/src/utils/wysiwygField';

section('wysiwyg · bold-math HTML corruption repair');

test('collapses Blink bold-split spans inside \\(...\\) without losing backslashes or outer <strong>', () => {
  const dirty =
    '<strong>Satz 4.1 (Brouwerscher Fixpunktsatz, \\(</strong><span style="font-weight: bolder;">\\mathbb R^n</span><strong>\\))</strong>';
  equal(
    repairSplitHtmlInsideMath(dirty),
    '<strong>Satz 4.1 (Brouwerscher Fixpunktsatz, \\(\\mathbb R^n\\))</strong>'
  );
});

test('collapses bold-split spans inside <b>...</b> and trailing bold spans outside closing tags', () => {
  const dirtyB =
    '<b>Def: \\(</b><span style="font-weight: bold;">\\Phi:X\\to X</span><b>\\)</b>';
  equal(repairSplitHtmlInsideMath(dirtyB), '<b>Def: \\(\\Phi:X\\to X\\)</b>');

  const dirtyTrailing =
    '<strong>Header (</strong><span style="font-weight: 700;">\\(X\\subset\\mathbb R^n\\)</span>';
  equal(
    repairSplitHtmlInsideMath(dirtyTrailing),
    '<strong>Header (\\(X\\subset\\mathbb R^n\\)</strong>'
  );
});

test('strips residual inline formatting tags stuck inside math delimiters while preserving math and backslashes', () => {
  const dirtyMixed =
    '<strong>Title \\(<span style="font-weight: bolder; color: red;">\\frac{x}{n}</span>\\)</strong>';
  const repaired = repairSplitHtmlInsideMath(dirtyMixed);
  equal(repaired, '<strong>Title \\(\\frac{x}{n}\\)</strong>');
  ok(repaired.includes('\\frac{x}{n}'), 'TeX backslashes must stay intact');
});
