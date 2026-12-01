// Reviewer full-stage scratchpad unit & SSR render tests
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { test, section, ok, equal } from '../harness';
import {
  ReviewerScratchpadOverlay,
  ScratchpadIcon,
  ScratchpadToolbar,
  hitTestScratchpadStroke,
  normalizeScratchpadPrefs,
  resolveScratchpadStrokeColor,
  resolveScratchpadStrokeWidth,
  type ScratchpadStroke,
} from '../../../frontend/src/components/reviewer/ReviewerScratchpad';
import { translate } from '../../../frontend/src/i18n/translations';

section('reviewerScratchpad · geometry, colors, persistence & SSR');

test('normalizeScratchpadPrefs validates persisted tool/color/size and falls back safely', () => {
  const valid = normalizeScratchpadPrefs({ tool: 'highlighter', colorId: 'danger', sizeId: 'lg' });
  equal(valid.tool, 'highlighter');
  equal(valid.colorId, 'danger');
  equal(valid.sizeId, 'lg');

  const fallback = normalizeScratchpadPrefs({ tool: 'eraser', colorId: 'invalid', sizeId: 'xl' });
  equal(fallback.tool, 'pen');
  equal(fallback.colorId, 'ink');
  equal(fallback.sizeId, 'md');
});

test('hitTestScratchpadStroke accurately detects object-level eraser hits and misses', () => {
  const stroke: ScratchpadStroke = {
    id: 1,
    tool: 'pen',
    colorId: 'ink',
    sizeId: 'md',
    points: [
      { x: 10, y: 10 },
      { x: 110, y: 10 },
    ],
  };
  ok(hitTestScratchpadStroke(stroke, 60, 12, 14), 'point near segment center should hit');
  ok(hitTestScratchpadStroke(stroke, 10, 20, 14), 'point near endpoint within radius should hit');
  equal(hitTestScratchpadStroke(stroke, 60, 50, 14), false, 'point far from segment should miss');
});

test('resolveScratchpadStrokeColor and width adapt to theme and tool', () => {
  equal(resolveScratchpadStrokeColor('ink', false, '#3076C3'), '#1D1D1F');
  equal(resolveScratchpadStrokeColor('ink', true, '#3E8AD9'), '#F2F3F7');
  equal(resolveScratchpadStrokeColor('brand', false, '#247A4F'), '#247A4F');
  ok(
    resolveScratchpadStrokeWidth('highlighter', 'md') > resolveScratchpadStrokeWidth('pen', 'md'),
    'highlighter width must exceed pen width'
  );
  ok(renderToStaticMarkup(<ScratchpadIcon />).includes('<svg'), 'ScratchpadIcon renders SVG');
});

test('ScratchpadToolbar and ReviewerScratchpadOverlay render cleanly in SSR without native title=', () => {
  const t = (key: Parameters<typeof translate>[1]) => translate('zh-CN', key);
  const noop = () => {};
  const toolbarHtml = renderToStaticMarkup(
    <ScratchpadToolbar
      tool="pen"
      colorId="ink"
      sizeId="md"
      canUndo={true}
      canRedo={false}
      hasStrokes={true}
      isDark={false}
      brandHex="#3076C3"
      onSelectTool={noop}
      onSelectColor={noop}
      onSelectSize={noop}
      onUndo={noop}
      onRedo={noop}
      onClear={noop}
      onClose={noop}
      t={t}
    />
  );
  ok(toolbarHtml.includes('role="toolbar"'), 'toolbar role present');
  ok(toolbarHtml.includes('aria-pressed="true"'), 'active tool/color/size marked aria-pressed');
  ok(!/\stitle=/.test(toolbarHtml), 'no native title= attribute allowed');

  const overlayHtml = renderToStaticMarkup(
    <ReviewerScratchpadOverlay
      open={true}
      strokes={[]}
      tool="highlighter"
      colorId="brand"
      sizeId="lg"
      isDark={false}
      brandHex="#3076C3"
      showInlineToolbar={true}
      canUndo={false}
      canRedo={false}
      onCommitStroke={noop}
      onEraseStrokeIds={noop}
      onSelectTool={noop}
      onSelectColor={noop}
      onSelectSize={noop}
      onUndo={noop}
      onRedo={noop}
      onClear={noop}
      onClose={noop}
      t={t}
    />
  );
  ok(overlayHtml.includes('reviewer-scratchpad-overlay'), 'overlay class rendered');
  ok(overlayHtml.includes('data-scratchpad-tool="highlighter"'), 'active tool data attribute rendered');
  ok(overlayHtml.includes('<canvas'), 'canvas mounted when open');
});
