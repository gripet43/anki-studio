import assert from 'node:assert/strict';
import vm from 'node:vm';
import { section, test } from '../harness';
import {
  renderLatexForSandboxWithMeta,
  renderLatexInSandboxHtml,
  renderMathAndRichHtml,
} from '../../../frontend/src/utils/mathRenderer';
import {
  buildSandboxSrcDoc,
  computeSandboxVhPx,
  hasTypeAnsInput,
  normalizeSandboxHttpBaseUrl,
  sanitizeSandboxPreloadScripts,
  stabilizeSandboxInlineStyles,
  stabilizeSandboxViewportUnits,
} from '../../../frontend/src/components/reviewer/SandboxCardFrame';
import { parseBootNightParam } from '../../../frontend/src/utils/themeTokens';

section('SandboxCardFrame — relative script resolution & on-demand preload');

test('normalizeSandboxHttpBaseUrl accepts http(s) and rejects non-http schemes', () => {
  assert.equal(normalizeSandboxHttpBaseUrl('http://localhost:5000'), 'http://localhost:5000/');
  assert.equal(normalizeSandboxHttpBaseUrl('http://localhost:5000/'), 'http://localhost:5000/');
  assert.equal(normalizeSandboxHttpBaseUrl('https://localhost:8443'), 'https://localhost:8443/');
  assert.equal(normalizeSandboxHttpBaseUrl('file:///Users/a/media/'), '');
  assert.equal(normalizeSandboxHttpBaseUrl('data:text/plain,1'), '');
  assert.equal(normalizeSandboxHttpBaseUrl(''), '');
});

test('sanitizeSandboxPreloadScripts filters non-http schemes and deduplicates', () => {
  assert.deepEqual(
    sanitizeSandboxPreloadScripts([
      'http://localhost:5000/_jquery.min.js',
      'http://localhost:5000/_jquery.min.js',
      'file:///local/_jquery.min.js',
      'data:text/plain,1',
      'https://localhost:5000/_extra.js',
    ]),
    ['http://localhost:5000/_jquery.min.js', 'https://localhost:5000/_extra.js']
  );
});

test('buildSandboxSrcDoc never emits <base> tag so #hash links and SVG url(#id) stay intact', () => {
  const doc = buildSandboxSrcDoc({
    cardId: 'ec-1',
    initialBody: '<a href="#top">top</a><svg><rect fill="url(#g1)"/></svg>',
    cssText: '',
    isDark: false,
    initialZoom: 1,
    mediaHttpBaseUrl: 'http://localhost:5000/',
    preloadScripts: ['http://localhost:5000/_jquery.min.js'],
  });
  assert.equal(/<base\b/i.test(doc), false, 'must not inject <base href>');
  assert.ok(
    doc.includes('<script src="http://localhost:5000/_jquery.min.js"></script>'),
    'should include preloaded _jquery.min.js in <head>'
  );
  assert.ok(
    doc.indexOf('http://localhost:5000/_jquery.min.js') < doc.indexOf('<div id="qa">'),
    'preload script must appear before #qa body scripts'
  );
  assert.ok(
    doc.includes('HTMLScriptElement.prototype'),
    'should inject dynamic relative script src resolver when mediaHttpBaseUrl is set'
  );
});

test('buildSandboxSrcDoc omits resolver and preload tags when not needed', () => {
  const doc = buildSandboxSrcDoc({
    cardId: 'plain-1',
    initialBody: '<div>hello</div>',
    cssText: '',
    isDark: true,
    initialZoom: 1,
  });
  assert.equal(doc.includes('HTMLScriptElement.prototype'), false);
  assert.equal(doc.includes('_jquery.min.js'), false);
});

test('buildSandboxSrcDoc renders KaTeX formulas without highlight boxes or CORS font requests, while preserving <script> and <code> verbatim', () => {
  const doc = buildSandboxSrcDoc({
    cardId: 'math-1',
    initialBody:
      '<div>Formula: \\( X \\subset \\mathbb R^n \\) and $$\\frac{1}{2}$$</div>' +
      '<script>var a = $("#qa"); var b = $("#x"); var r = /\\(test\\)/;</script>' +
      '<code>$not_math$</code>',
    cssText: '',
    isDark: false,
    initialZoom: 1,
  });
  assert.ok(doc.includes('.anki-math-inline'), 'must include inline math CSS in sandbox');
  assert.ok(doc.includes('.anki-math-display'), 'must include display math CSS in sandbox');
  assert.ok(doc.includes('<style id="anki-katex-layout">'), 'must embed KaTeX layout CSS in sandbox');
  assert.ok(doc.includes('<style id="anki-katex-fonts"></style>'), 'must expose on-demand font style tag');
  assert.ok(doc.includes("data.type === 'anki-sandbox-katex-fonts'"), 'must wire live KaTeX font injection handler');
  assert.equal(doc.includes('#ECF3FA'), false, 'must not force blue highlight box on math formulas');
  assert.equal(/url\((?:fonts|katex)\//i.test(doc), false, 'must never emit doomed relative font URLs in opaque srcDoc');
  assert.ok(doc.includes('<span class="anki-math-inline"><span class="katex">'), 'inline LaTeX should render via KaTeX');
  assert.ok(doc.includes('class="anki-math-display"><span class="katex-display">'), 'display math should render via KaTeX');
  assert.ok(doc.includes('mfrac'), 'display \\frac should render as KaTeX fraction');
  assert.equal(/katex-error/i.test(doc.slice(doc.indexOf('<body'))), false, 'valid KaTeX should have zero errors');
  assert.ok(
    doc.includes('<script>var a = $("#qa"); var b = $("#x"); var r = /\\(test\\)/;</script>'),
    '<script> contents with $ and \\( must never be corrupted'
  );
  assert.ok(doc.includes('<code>$not_math$</code>'), '<code> blocks must not be rewritten as math');

  const docWithFonts = buildSandboxSrcDoc({
    cardId: 'math-2',
    initialBody: '<div>\\(x\\)</div>',
    cssText: '',
    isDark: true,
    initialZoom: 1,
    katexFontCss: '@font-face{font-family:KaTeX_Main;src:url(data:font/woff2;base64,AAA) format("woff2")}',
  });
  assert.ok(
    docWithFonts.includes('<style id="anki-katex-fonts">@font-face{font-family:KaTeX_Main;'),
    'cached base64 WOFF2 font rules should bake into <style id="anki-katex-fonts">'
  );
});

test('buildSandboxSrcDoc attaches native Anki cardN body class (defaulting to card1)', () => {
  const docDefault = buildSandboxSrcDoc({
    cardId: 'ord-default',
    initialBody: '<div>q</div>',
    cssText: '',
    isDark: false,
    initialZoom: 1,
  });
  assert.ok(docDefault.includes('<body class="card card1">'), 'defaults to card1 in light mode');

  const docOrd4Dark = buildSandboxSrcDoc({
    cardId: 'ord-4',
    cardOrd: 4,
    initialBody: '<div>q</div>',
    cssText: '',
    isDark: true,
    initialZoom: 1,
  });
  assert.ok(
    docOrd4Dark.includes('<body class="card card4 nightMode night_mode">'),
    'must include card4 and nightMode classes on body'
  );

  const docInvalid = buildSandboxSrcDoc({
    cardId: 'ord-zero',
    cardOrd: 0,
    initialBody: '<div>q</div>',
    cssText: '',
    isDark: false,
    initialZoom: 1,
  });
  assert.ok(docInvalid.includes('<body class="card card1">'), 'clamps invalid cardOrd < 1 to card1');
});

test('buildSandboxSrcDoc respects template canvas background and custom .cloze CSS without clashing', () => {
  const darkTemplateCss = `
    .card { color: white; background-color: #2c2c2c; margin: 20px; }
    .cloze { font-weight: normal; }
    .cloze:not(.answerCard) { color: MediumSeaGreen; }
  `;
  const docDarkTpl = buildSandboxSrcDoc({
    cardId: 'co-1',
    cardOrd: 1,
    initialBody: '<div id="cloze-js-rendered"></div>',
    cssText: darkTemplateCss,
    isDark: false,
    initialZoom: 1,
  });
  assert.equal(
    docDarkTpl.includes('background: transparent !important'),
    false,
    'must never force background: transparent !important over template canvas'
  );
  assert.equal(
    docDarkTpl.includes('background: #EAF6F0'),
    false,
    'must not inject fallback .cloze pill when template defines its own .cloze style'
  );
  assert.equal(
    docDarkTpl.includes('.nightMode .cloze,'),
    false,
    'must not override custom MediumSeaGreen .cloze with blue dark-mode rescue'
  );
  assert.ok(docDarkTpl.includes('.card.nightMode,'), 'must include native-style .card.nightMode dark fallback');

  const plainClozeCss = '.card { color: black; background-color: white; } .cloze { color: blue; }';
  const docPlainCloze = buildSandboxSrcDoc({
    cardId: 'plain-cloze-1',
    initialBody: '<span class="cloze">[...]</span>',
    cssText: plainClozeCss,
    isDark: true,
    initialZoom: 1,
  });
  assert.ok(
    docPlainCloze.includes('.nightMode .cloze,'),
    'default blue .cloze without .nightMode rule should receive dark-mode contrast rescue'
  );

  const noClozeCssDoc = buildSandboxSrcDoc({
    cardId: 'no-cloze-css',
    initialBody: '<span class="cloze">[...]</span>',
    cssText: '#card-body { font-size: 16px; }',
    isDark: false,
    initialZoom: 1,
  });
  assert.ok(
    noClozeCssDoc.includes('background: #EAF6F0'),
    'templates without .cloze rules should still get default Studio cloze pill styling'
  );
});

test('buildSandboxSrcDoc installs an in-memory localStorage/sessionStorage shim supporting Object.keys', () => {
  const doc = buildSandboxSrcDoc({
    cardId: 'storage-1',
    initialBody: '<div>hello</div>',
    cssText: '',
    isDark: false,
    initialZoom: 1,
  });
  const shimMatch = doc.match(
    /<script>\n\/\/ 沙盒 iframe 处于隔离源[\s\S]*?<\/script>/
  );
  assert.ok(shimMatch, 'must inject storage shim script in <head>');
  assert.ok(
    doc.indexOf(shimMatch[0]) < doc.indexOf('<div id="qa">'),
    'storage shim must execute before #qa card scripts'
  );

  const shimJs = shimMatch[0].replace(/^<script>|<\/script>$/g, '');
  const fakeWindow: Record<string, unknown> = {};
  for (const prop of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(fakeWindow, prop, {
      configurable: true,
      enumerable: true,
      get() {
        throw new Error(`SecurityError: Failed to read '${prop}' from opaque origin`);
      },
    });
  }
  const ctx = vm.createContext({ window: fakeWindow, Object, Proxy, Number, String });
  vm.runInContext(shimJs, ctx);

  const ls = fakeWindow.localStorage as Storage & Record<string, string>;
  const ss = fakeWindow.sessionStorage as Storage & Record<string, string>;
  assert.equal(ls.length, 0);
  assert.equal(ls.getItem('groups'), null);

  ls.setItem('groups', JSON.stringify(['A', 'B']));
  ls.setItem('icons_shown', 'true');
  assert.equal(ls.getItem('groups'), '["A","B"]');
  assert.equal(ls.length, 2);
  assert.deepEqual(Object.keys(ls).sort(), ['groups', 'icons_shown']);
  assert.equal(ls.key(0), 'groups');

  ls.customProp = 'hello';
  assert.equal(ls.getItem('customProp'), 'hello');
  delete ls.customProp;
  assert.equal(ls.getItem('customProp'), null);

  ls.removeItem('icons_shown');
  assert.deepEqual(Object.keys(ls), ['groups']);
  ls.clear();
  assert.equal(ls.length, 0);

  ss.setItem('k', 'v');
  assert.equal(ss.getItem('k'), 'v');
});

test('buildSandboxSrcDoc forwards inner vertical scroller detection and sticky horizontal preventDefault', () => {
  const doc = buildSandboxSrcDoc({
    cardId: 'scroll-1',
    initialBody: '<div style="overflow-y:auto;height:80px">scroll</div>',
    cssText: '',
    isDark: false,
    initialZoom: 1,
  });
  assert.ok(
    doc.includes('function hasInnerVerticalScroller(target, rawDeltaY)'),
    'sandbox iframe script must detect nested vertical scrollers'
  );
  assert.ok(
    doc.includes('hasInnerVScroll: innerVScroll'),
    'sandbox wheel message must forward hasInnerVScroll flag'
  );
  assert.ok(
    doc.includes('horizPreventUntil'),
    'sandbox wheel handler must guard mid-swipe wobble with sticky horizPreventUntil'
  );
});

test('buildSandboxSrcDoc provides anki.imageOcclusion shim supporting rect/ellipse/polygon and toggle', () => {
  const doc = buildSandboxSrcDoc({
    cardId: 'io-sandbox-1',
    initialBody:
      '<div style="display:none">' +
      '<div class="cloze" data-ordinal="1" data-shape="rect" data-left=".0000" data-top="0.3297" data-width=".0339" data-height="0.3028" data-occludeInactive="1"></div>' +
      '<div class="cloze-inactive" data-ordinal="2" data-shape="ellipse" data-left="0.2" data-top="0.2" data-rx="0.1" data-ry="0.05" data-occludeInactive="1"></div>' +
      '<div class="cloze-highlight" data-ordinal="1" data-shape="polygon" data-left="0.5" data-top="0.5" data-points="0.1,0.1 0.3,0.1 0.2,0.3" data-occludeInactive="1"></div>' +
      '</div>' +
      '<div id="err"></div>' +
      '<div id="image-occlusion-container"><img src="http://127.0.0.1:8975/test.jpg"><canvas id="image-occlusion-canvas"></canvas></div>' +
      '<div><button id="toggle">切换遮罩</button></div>',
    cssText:
      '#image-occlusion-canvas { --active-shape-color: #ff8e8e; --inactive-shape-color: #ffeba2; --active-shape-border: 1px #212121; }',
    isDark: false,
    initialZoom: 1,
  });

  assert.ok(doc.includes('#image-occlusion-container'), 'sandbox must include IO container layout CSS');
  assert.ok(doc.includes('#image-occlusion-canvas'), 'sandbox must include IO canvas overlay CSS');
  assert.ok(doc.includes('window.anki.imageOcclusion'), 'sandbox must expose window.anki.imageOcclusion shim');

  // Extract and execute the main runtime script in node:vm to guard against syntax/escape regressions
  const scripts = Array.from(doc.matchAll(/<script>([\s\S]*?)<\/script>/g)).map((m) => m[1]);
  const mainScript = scripts.find((s) => s.includes('window.anki.imageOcclusion'));
  assert.ok(mainScript, 'must find main sandbox runtime script containing imageOcclusion shim');

  const drawCalls: Array<{ op: string; args: unknown[]; fillStyle?: string; strokeStyle?: string }> = [];
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textBaseline: '',
    setTransform: () => {},
    clearRect: (...args: unknown[]) => drawCalls.push({ op: 'clearRect', args }),
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    fillRect: (...args: unknown[]) =>
      drawCalls.push({ op: 'fillRect', args, fillStyle: fakeCtx.fillStyle }),
    strokeRect: (...args: unknown[]) =>
      drawCalls.push({ op: 'strokeRect', args, strokeStyle: fakeCtx.strokeStyle }),
    beginPath: () => {},
    ellipse: (...args: unknown[]) => drawCalls.push({ op: 'ellipse', args }),
    moveTo: () => {},
    lineTo: (...args: unknown[]) => drawCalls.push({ op: 'lineTo', args }),
    closePath: () => {},
    fill: () => drawCalls.push({ op: 'fill', args: [], fillStyle: fakeCtx.fillStyle }),
    stroke: () => drawCalls.push({ op: 'stroke', args: [], strokeStyle: fakeCtx.strokeStyle }),
    measureText: () => ({ width: 20 }),
    fillText: () => {},
  };

  const fakeImg = {
    complete: true,
    naturalWidth: 1000,
    naturalHeight: 500,
    clientWidth: 1000,
    clientHeight: 500,
    addEventListener: () => {},
  };
  const fakeCanvas = {
    width: 0,
    height: 0,
    clientWidth: 1000,
    clientHeight: 500,
    getContext: () => fakeCtx,
  };
  const toggleListeners: Array<() => void> = [];
  const toggleAttrs: Record<string, string> = {};
  const fakeToggle = {
    style: { display: '' },
    getAttribute: (k: string) => toggleAttrs[k] || null,
    setAttribute: (k: string, v: string) => {
      toggleAttrs[k] = v;
    },
    addEventListener: (ev: string, fn: () => void) => {
      if (ev === 'click') toggleListeners.push(fn);
    },
  };
  const fakeErr = { innerHTML: 'stale error' };
  const shapeNodes: Record<string, Array<{ dataset: Record<string, string> }>> = {
    '.cloze': [
      {
        dataset: {
          ordinal: '1',
          shape: 'rect',
          left: '.0000',
          top: '0.3297',
          width: '.0339',
          height: '0.3028',
          occludeinactive: '1',
        },
      },
    ],
    '.cloze-inactive': [
      {
        dataset: {
          ordinal: '2',
          shape: 'ellipse',
          left: '0.2',
          top: '0.2',
          rx: '0.1',
          ry: '0.05',
          occludeinactive: '1',
        },
      },
    ],
    '.cloze-highlight': [
      {
        dataset: {
          ordinal: '1',
          shape: 'polygon',
          left: '0.5',
          top: '0.5',
          points: '0.1,0.1 0.3,0.1 0.2,0.3',
          occludeinactive: '1',
        },
      },
    ],
  };

  const fakeWindow: Record<string, unknown> = {
    devicePixelRatio: 1,
    addEventListener: () => {},
    getComputedStyle: () => ({
      getPropertyValue: (prop: string) => {
        const map: Record<string, string> = {
          '--active-shape-color': '#ff8e8e',
          '--inactive-shape-color': '#ffeba2',
          '--highlight-shape-color': '#ff8e8e00',
          '--active-shape-border': '1px #212121',
          '--inactive-shape-border': '1px #212121',
          '--highlight-shape-border': '1px #ff8e8e',
        };
        return map[prop] || '';
      },
    }),
  };
  const fakeDocument = {
    body: { scrollHeight: 500, offsetHeight: 500 },
    documentElement: { scrollHeight: 500 },
    getElementById: (id: string) => {
      if (id === 'image-occlusion-canvas') return fakeCanvas;
      if (id === 'image-occlusion-container') return { querySelector: () => fakeImg };
      if (id === 'toggle') return fakeToggle;
      if (id === 'err') return fakeErr;
      if (id === 'qa') return { scrollHeight: 500, offsetHeight: 500, style: {}, getBoundingClientRect: () => ({ height: 500 }) };
      return null;
    },
    querySelector: (sel: string) => (sel === '[data-occludeinactive="1"]' ? shapeNodes['.cloze'][0] : null),
    querySelectorAll: (sel: string) => shapeNodes[sel] || [],
    addEventListener: () => {},
  };

  const ctx = vm.createContext({
    window: fakeWindow,
    document: fakeDocument,
    parent: { postMessage: () => {} },
    requestAnimationFrame: (fn: () => void) => fn(),
    setTimeout: () => 0,
    Array,
    Object,
    String,
    Number,
    Math,
    Boolean,
    Date,
    RegExp,
    parseFloat,
    parseInt,
    isNaN,
  });
  vm.runInContext(mainScript, ctx);

  const ankiObj = fakeWindow.anki as { imageOcclusion: { setup: () => void } };
  assert.ok(ankiObj && ankiObj.imageOcclusion && typeof ankiObj.imageOcclusion.setup === 'function');
  ankiObj.imageOcclusion.setup();

  assert.equal(fakeErr.innerHTML, '', 'setup() must clear any #err content');
  assert.equal(fakeCanvas.width, 1000);
  assert.equal(fakeCanvas.height, 500);
  const fillRect = drawCalls.find((c) => c.op === 'fillRect');
  assert.ok(fillRect, 'must draw active rect mask');
  assert.equal(fillRect.fillStyle, '#ff8e8e');
  assert.equal(Number((fillRect.args[0] as number).toFixed(2)), 0);
  assert.equal(Number((fillRect.args[1] as number).toFixed(2)), 164.85);
  assert.equal(Number((fillRect.args[2] as number).toFixed(2)), 33.9);
  assert.equal(Number((fillRect.args[3] as number).toFixed(2)), 151.4);
  assert.ok(drawCalls.some((c) => c.op === 'ellipse'), 'must draw inactive ellipse mask');
  assert.ok(drawCalls.some((c) => c.op === 'lineTo'), 'must draw highlight polygon mask');

  // Clicking #toggle hides masks and clears canvas; clicking again restores masks
  assert.equal(toggleListeners.length, 1);
  drawCalls.length = 0;
  toggleListeners[0]();
  assert.ok(drawCalls.some((c) => c.op === 'clearRect'));
  assert.equal(drawCalls.some((c) => c.op === 'fillRect'), false, 'toggle off must hide rect masks');

  drawCalls.length = 0;
  toggleListeners[0]();
  assert.ok(drawCalls.some((c) => c.op === 'fillRect'), 'toggle back on must redraw rect masks');
});

test('buildSandboxSrcDoc injects CSS-extracted headHtml in <head> before #qa body scripts (GitHub #3)', () => {
  const headScript =
    "<script>window.CryptoJS = { decrypt: function () { return 'decrypted question'; } };</script>";
  const bodyHtml =
    '<div id="q"></div><script>document.getElementById("q").textContent = window.CryptoJS.decrypt();</script>';
  const doc = buildSandboxSrcDoc({
    cardId: 'enc-1',
    initialBody: bodyHtml,
    cssText: '.card { font-family: sans-serif; }',
    headHtml: headScript,
    isDark: false,
    initialZoom: 1,
  });

  const headCloseIdx = doc.indexOf('</head>');
  const qaIdx = doc.indexOf('<div id="qa">');
  const cryptoIdx = doc.indexOf('window.CryptoJS');
  assert.ok(cryptoIdx > 0, 'headHtml script must be present in srcDoc');
  assert.ok(cryptoIdx < headCloseIdx, 'headHtml script must be injected inside <head>');
  assert.ok(headCloseIdx < qaIdx, '<head> must close before #qa body');
  assert.ok(doc.includes('newScript.async = false;'), 'flip script runner must preserve DOM execution order');

  // Execute head script then body script in a VM sandbox to verify CryptoJS is defined before body executes
  const qEl = { textContent: '' };
  const fakeWindow: Record<string, unknown> = {};
  const ctx = vm.createContext({
    window: fakeWindow,
    document: {
      getElementById: (id: string) => (id === 'q' ? qEl : null),
    },
  });
  const headMatch = headScript.match(/<script>([\s\S]*?)<\/script>/);
  const bodyMatch = bodyHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(headMatch && bodyMatch);
  vm.runInContext(headMatch[1], ctx);
  vm.runInContext(bodyMatch[1], ctx);
  assert.equal(qEl.textContent, 'decrypted question');
});

test('stabilizeSandboxViewportUnits and stabilizeSandboxInlineStyles decouple vh units safely (GitHub #9)', () => {
  const rawCss = `
    /* 100vh inside comment must remain untouched */
    .card { min-height: 100vh; height: 100dvh; max-height: calc(100svh - 40px); padding-top: .5lvh; margin-top: -2.5vh; }
    .h-100vh { --my-100vh: 10px; content: "100vh"; background: url(bg100vh.png); width: 80vw; }
  `;
  const outCss = stabilizeSandboxViewportUnits(rawCss);
  assert.ok(outCss.includes('min-height: calc(100 * var(--anki-studio-vh, 5.4px))'));
  assert.ok(outCss.includes('height: calc(100 * var(--anki-studio-vh, 5.4px))'));
  assert.ok(outCss.includes('max-height: calc(calc(100 * var(--anki-studio-vh, 5.4px)) - 40px)'));
  assert.ok(outCss.includes('padding-top: calc(.5 * var(--anki-studio-vh, 5.4px))'));
  assert.ok(outCss.includes('margin-top: calc(-2.5 * var(--anki-studio-vh, 5.4px))'));
  assert.ok(outCss.includes('/* 100vh inside comment must remain untouched */'));
  assert.ok(outCss.includes('.h-100vh'));
  assert.ok(outCss.includes('--my-100vh: 10px'));
  assert.ok(outCss.includes('content: "100vh"'));
  assert.ok(outCss.includes('url(bg100vh.png)'));
  assert.ok(outCss.includes('width: 80vw'));

  const rawHtml =
    '<style>.wrap { min-height: 100vh; }</style>' +
    '<div style="height: 95vh; display: flex">訓</div>' +
    '<script>var x = "<div style=\\"height: 100vh\\"></div>";</script>';
  const outHtml = stabilizeSandboxInlineStyles(rawHtml);
  assert.ok(outHtml.includes('.wrap { min-height: calc(100 * var(--anki-studio-vh, 5.4px)); }'));
  assert.ok(outHtml.includes('style="height: calc(95 * var(--anki-studio-vh, 5.4px)); display: flex"'));
  assert.ok(
    outHtml.includes('<script>var x = "<div style=\\"height: 100vh\\"></div>";</script>'),
    'inline <script> strings must not be modified'
  );

  assert.equal(computeSandboxVhPx(1034), 7.6);
  assert.equal(computeSandboxVhPx(780), 5.4);
  assert.equal(computeSandboxVhPx(400), 3.6);
});

test('buildSandboxSrcDoc breaks ResizeObserver feedback loops and respects unflipped/handled 1-4 shortcuts (GitHub #9)', () => {
  const docFront = buildSandboxSrcDoc({
    cardId: 'gh9-front',
    initialBody: '<div>訓</div>',
    cssText: '.card { min-height: 100vh; }',
    isDark: false,
    initialZoom: 1,
    initialIsFlipped: false,
    initialVhPx: 6,
  });
  assert.ok(docFront.includes('--anki-studio-vh: 6px;'));
  assert.ok(docFront.includes('height: auto !important;'));
  assert.ok(docFront.includes('min-height: calc(100 * var(--anki-studio-vh, 5.4px));'));

  const scripts = Array.from(docFront.matchAll(/<script>([\s\S]*?)<\/script>/g)).map((m) => m[1]);
  const mainScript = scripts.find((s) => s.includes('function reportHeight('));
  assert.ok(mainScript, 'must find main sandbox runtime script');

  const posted: Array<Record<string, unknown>> = [];
  const winListeners: Record<string, Array<(ev: any) => void>> = {};
  const docListeners: Record<string, Array<(ev: any) => void>> = {};
  let roCallback: (() => void) | null = null;
  let simInnerHeight = 280;

  const fakeWindow: Record<string, unknown> = {
    get innerHeight() {
      return simInnerHeight;
    },
    addEventListener: (ev: string, fn: (e: any) => void) => {
      (winListeners[ev] ||= []).push(fn);
    },
    getComputedStyle: () => ({
      marginTop: '0px',
      marginBottom: '0px',
      paddingTop: '0px',
      paddingBottom: '0px',
      borderTopWidth: '0px',
      borderBottomWidth: '0px',
    }),
  };

  // Simulate pathological JS-set min-height: 100vh + 40px extra padding so contentH = winH + 40 every tick
  const fakeQa = {
    style: {},
    get scrollHeight() {
      return simInnerHeight + 40;
    },
    get offsetHeight() {
      return simInnerHeight + 40;
    },
    getBoundingClientRect: () => ({ height: simInnerHeight + 40 }),
    querySelectorAll: () => [],
  };
  const fakeBody = {
    get scrollHeight() {
      return simInnerHeight + 40;
    },
    get offsetHeight() {
      return simInnerHeight + 40;
    },
  };
  const fakeDoc = {
    body: fakeBody,
    documentElement: {
      style: { setProperty: () => {} },
      get scrollHeight() {
        return simInnerHeight + 40;
      },
    },
    getElementById: (id: string) => (id === 'qa' ? fakeQa : null),
    addEventListener: (ev: string, fn: (e: any) => void) => {
      (docListeners[ev] ||= []).push(fn);
    },
  };

  class FakeResizeObserver {
    constructor(cb: () => void) {
      roCallback = cb;
    }
    observe() {}
  }

  const ctx = vm.createContext({
    window: fakeWindow,
    document: fakeDoc,
    ResizeObserver: FakeResizeObserver,
    parent: {
      postMessage: (msg: Record<string, unknown>) => {
        posted.push(msg);
        if (msg.type === 'anki-sandbox-height' && typeof msg.height === 'number') {
          simInnerHeight = msg.height;
        }
      },
    },
    requestAnimationFrame: (fn: () => void) => fn(),
    setTimeout: () => 0,
    Array,
    Object,
    String,
    Number,
    Math,
    Boolean,
    Date,
    RegExp,
    parseFloat,
    parseInt,
    isNaN,
    isFinite,
  });

  vm.runInContext(mainScript, ctx);
  for (const fn of docListeners['DOMContentLoaded'] || []) fn({});
  assert.ok(roCallback, 'ResizeObserver should be attached');

  // Fire 12 ResizeObserver feedback ticks — circuit breaker must halt growth well before 4200px
  for (let i = 0; i < 12; i += 1) {
    roCallback!();
  }
  const heightPosts = posted.filter((m) => m.type === 'anki-sandbox-height');
  assert.ok(heightPosts.length <= 4, `expected growth loop to stop quickly, got ${heightPosts.length} updates`);
  assert.ok(simInnerHeight < 600, `expected bounded height < 600px, got ${simInnerHeight}px`);

  // Verify unflipped front does NOT intercept or preventDefault keys '1'..'4'
  const keyListeners = winListeners['keydown'] || [];
  assert.equal(keyListeners.length, 1);
  let prevented = false;
  const frontDigitEv = {
    key: '1',
    code: 'Digit1',
    defaultPrevented: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    target: { tagName: 'BODY' },
    preventDefault: () => {
      prevented = true;
    },
  };
  keyListeners[0](frontDigitEv);
  assert.equal(prevented, false, 'front side must not steal digit 1 from card template');
  assert.equal(posted.filter((m) => m.type === 'anki-sandbox-key').length, 0);

  // Flip via postMessage -> back side respects defaultPrevented, forwards unhandled '1'
  for (const fn of winListeners['message'] || []) {
    fn({ data: { type: 'anki-sandbox-flip', cardId: 'gh9-front', isFlipped: true, html: '<div>back</div>' } });
  }
  const alreadyHandledEv = {
    key: '1',
    code: 'Digit1',
    defaultPrevented: true,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    target: { tagName: 'BODY' },
    preventDefault: () => {
      prevented = true;
    },
  };
  keyListeners[0](alreadyHandledEv);
  assert.equal(posted.filter((m) => m.type === 'anki-sandbox-key').length, 0, 'must not override defaultPrevented card shortcuts');

  const unhandledBackDigitEv = {
    key: '1',
    code: 'Digit1',
    defaultPrevented: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    target: { tagName: 'BODY' },
    preventDefault: () => {
      prevented = true;
    },
  };
  keyListeners[0](unhandledBackDigitEv);
  assert.equal(prevented, true);
  assert.equal(posted.filter((m) => m.type === 'anki-sandbox-key').length, 1);
});

section('SandboxCardFrame — native Anki fidelity (mhchem, macros, MathJax fallback, platform, hooks, preview)');

test('renderLatexInSandboxHtml supports mhchem chemistry and shared per-render TeX macros', () => {
  const chem = renderLatexInSandboxHtml(String.raw`\(\ce{H2SO4 + 2NaOH -> Na2SO4 + 2H2O}\)`);
  assert.ok(chem.includes('class="katex"'), 'mhchem \\ce formula must render via KaTeX');
  assert.equal(/katex-error|anki-math-error/i.test(chem), false, 'mhchem must render without error');

  const macroHtml = renderLatexInSandboxHtml(
    String.raw`\(\newcommand{\Rvec}[1]{\mathbf{#1}}\) and then \(\Rvec{v} \in \mathbb{R}\)`
  );
  assert.ok(macroHtml.includes('class="katex"'), 'macro consumer formula must render via KaTeX');
  assert.equal(/katex-error|anki-math-error/i.test(macroHtml), false, 'cross-expression macro must resolve cleanly');
});

test('renderLatexForSandboxWithMeta flags unsupported MathJax environments and injects local MathJax loader when mediaHttpBaseUrl is present', () => {
  const fallbackRes = renderLatexForSandboxWithMeta(
    String.raw`\(\begin{tikzcd} A \arrow[r] & B \end{tikzcd}\)`,
    true
  );
  assert.equal(fallbackRes.needsMathJaxFallback, true);
  assert.ok(
    fallbackRes.html.includes(String.raw`\begin{tikzcd}`),
    'unsupported expression must remain intact in delimiter form for MathJax typesetting'
  );

  const doc = buildSandboxSrcDoc({
    cardId: 'mj-fallback-1',
    initialBody: String.raw`\(\begin{tikzcd} A \arrow[r] & B \end{tikzcd}\)`,
    cssText: '',
    isDark: false,
    initialZoom: 1,
    mediaHttpBaseUrl: 'http://127.0.0.1:51234/',
  });
  assert.ok(doc.includes('_anki/js/mathjax.js'), 'must configure local Anki MathJax loader');
  assert.ok(doc.includes('_anki/js/vendor/mathjax/tex-chtml-full.js'), 'must reference local MathJax bundle');
  assert.ok(doc.includes('var INITIAL_NEEDS_MJ = true;'), 'must activate MathJax autoload flag');
});

test('buildSandboxSrcDoc attaches native platform class only when given, yields dark fallback on prefers-color-scheme, installs lifecycle hooks, and respects variant preview', () => {
  const docMac = buildSandboxSrcDoc({
    cardId: 'plat-1',
    cardOrd: 2,
    initialBody: '<div>front</div>',
    cssText: '@media (prefers-color-scheme: dark) { .card { background: #101010; } }',
    isDark: true,
    initialZoom: 1,
    platform: 'mac',
    dir: 'rtl',
    variant: 'preview',
    frameId: 'frame-preview-1',
  });
  assert.ok(docMac.includes('<html class="night-mode nightMode night_mode" data-bs-theme="dark" dir="rtl">'));
  assert.ok(docMac.includes('<body class="card card2 nightMode night_mode isMac">'));
  assert.ok(docMac.includes(':where(.card.nightMode, .card.night_mode)'));
  assert.ok(docMac.includes('window.onUpdateHook = window.onUpdateHook || [];'));
  assert.ok(docMac.includes('window.onShownHook = window.onShownHook || [];'));
  assert.ok(docMac.includes('window.anki.setupImageCloze = setupImageOcclusion;'));
  assert.ok(docMac.includes('var IS_PREVIEW = true;'));
  assert.ok(docMac.includes("data.type === 'anki-sandbox-custom-fonts'"), 'must wire binary FontFace custom font loader');
  assert.ok(docMac.includes('new FontFace('), 'must construct FontFace for cached custom deck fonts');
});

test('renderLatexForSandboxWithMeta and renderMathAndRichHtml preserve HTML tag attributes containing $ or \\(...\\)', () => {
  const raw =
    '<img alt="price $5 to $10" src="a.png"> \\(x+1\\) <div data-raw="\\(y\\)" title="$not_math$">$z$</div>';

  const sandboxRes = renderLatexForSandboxWithMeta(raw, false);
  assert.ok(sandboxRes.html.includes('alt="price $5 to $10"'), 'img alt must stay intact in sandbox HTML');
  assert.ok(sandboxRes.html.includes('data-raw="\\(y\\)"'), 'data-raw attribute must stay intact');
  assert.ok(sandboxRes.html.includes('title="$not_math$"'), 'title attribute must stay intact');
  assert.ok(sandboxRes.html.includes('class="katex"'), 'visible math expressions must still render');

  const richRes = renderMathAndRichHtml(raw, false);
  assert.ok(richRes.includes('alt="price $5 to $10"'), 'img alt must stay intact in rich HTML');
  assert.ok(richRes.includes('data-raw="\\(y\\)"'), 'data-raw attribute must stay intact in rich HTML');
  assert.ok(richRes.includes('title="$not_math$"'), 'title attribute must stay intact in rich HTML');
  assert.ok(richRes.includes('class="katex"'), 'visible math expressions must still render in rich HTML');
});

test('buildSandboxSrcDoc supports warm in-place anki-sandbox-card transitions, enforces body auto-height, and circuit-breaks A<->B height ping-pong', () => {
  const doc = buildSandboxSrcDoc({
    cardId: 'warm-card-1',
    cardOrd: 1,
    initialBody: '<div id="c1">Card 1</div>',
    cssText: '.card { color: black; }',
    isDark: false,
    initialZoom: 1,
    frameId: 'warm-frame-1',
  });

  assert.match(
    doc,
    /body\s*\{[^}]*height:\s*auto\s*!important;[^}]*min-height:\s*0\s*!important;/s,
    'body style must reset height and min-height so 100% template rules cannot create a feedback loop'
  );
  assert.ok(doc.includes('<style id="anki-cloze-css">'), 'cloze fallback stylesheet must have an updatable id');

  const scripts = Array.from(doc.matchAll(/<script>([\s\S]*?)<\/script>/g)).map((m) => m[1]);
  const mainScript = scripts.find((s) => s.includes('function reportHeight('));
  assert.ok(mainScript, 'must find main sandbox runtime script');

  const posted: Array<Record<string, unknown>> = [];
  const winListeners: Record<string, Array<(ev: any) => void>> = {};
  const docListeners: Record<string, Array<(ev: any) => void>> = {};
  let roCallback: (() => void) | null = null;
  let simInnerHeight = 400;
  let simQaHeight = 396;
  let simNow = 1000;

  const modelCssEl = { textContent: '.card { color: black; }' };
  const clozeCssEl = { textContent: '' };
  const qaEl = {
    innerHTML: '<div id="c1">Card 1</div>',
    style: { zoom: '1' },
    get scrollHeight() {
      return simQaHeight;
    },
    get offsetHeight() {
      return simQaHeight;
    },
    getBoundingClientRect: () => ({ height: simQaHeight }),
    querySelectorAll: () => [],
  };
  const bodyEl = {
    className: 'card card1',
    scrollTop: 12,
    get scrollHeight() {
      return simQaHeight;
    },
    get offsetHeight() {
      return simQaHeight;
    },
    querySelectorAll: () => [],
  };
  const docEl = {
    scrollTop: 8,
    style: { setProperty: () => {} },
    get scrollHeight() {
      return simQaHeight;
    },
  };

  class FakeDate {
    static now() {
      return simNow;
    }
  }

  const ctx = vm.createContext({
    window: {
      get innerHeight() {
        return simInnerHeight;
      },
      addEventListener: (ev: string, fn: (e: any) => void) => {
        (winListeners[ev] = winListeners[ev] || []).push(fn);
      },
      getComputedStyle: () => ({
        marginTop: '0',
        marginBottom: '0',
        paddingTop: '0',
        paddingBottom: '0',
        borderTopWidth: '0',
        borderBottomWidth: '0',
      }),
    },
    document: {
      body: bodyEl,
      documentElement: docEl,
      getElementById: (id: string) => {
        if (id === 'qa') return qaEl;
        if (id === 'anki-model-css') return modelCssEl;
        if (id === 'anki-cloze-css') return clozeCssEl;
        return null;
      },
      addEventListener: (ev: string, fn: (e: any) => void) => {
        (docListeners[ev] = docListeners[ev] || []).push(fn);
      },
      querySelectorAll: () => [],
    },
    ResizeObserver: class {
      constructor(cb: () => void) {
        roCallback = cb;
      }
      observe() {}
    },
    parent: {
      postMessage: (msg: Record<string, unknown>) => {
        posted.push(msg);
      },
    },
    setTimeout: () => 0,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Date: FakeDate,
    parseFloat,
    isFinite,
  });

  vm.runInContext(mainScript, ctx);
  (docListeners.DOMContentLoaded || []).forEach((fn) => fn({}));
  assert.ok(roCallback, 'ResizeObserver must register callback');

  // Step 1: Verify A <-> B ping-pong oscillation locks to max(A, B) after 3 reversals within 600ms
  posted.length = 0;
  simNow = 2000;
  simQaHeight = 414; // +18 -> 418
  roCallback!();
  simNow = 2020;
  simQaHeight = 396; // -18 -> 400 (reversal 1)
  roCallback!();
  simNow = 2040;
  simQaHeight = 414; // +18 -> 418 (reversal 2)
  roCallback!();
  simNow = 2060;
  simQaHeight = 396; // -18 -> would be 400 (reversal 3 -> circuit-broken, stays 418!)
  roCallback!();
  simNow = 2080;
  simQaHeight = 414;
  roCallback!();
  simNow = 2100;
  simQaHeight = 396;
  roCallback!();

  assert.deepEqual(
    posted.map((m) => m.height),
    [418, 400, 418],
    'A <-> B height ping-pong must lock at max height 418 after 3 reversals'
  );

  // Step 2: Verify warm anki-sandbox-card resets lock and updates activeCardId, CSS, bodyClass, and #qa in-place
  posted.length = 0;
  simQaHeight = 310;
  (winListeners.message || []).forEach((fn) =>
    fn({
      data: {
        type: 'anki-sandbox-card',
        prevCardId: 'warm-card-1',
        cardId: 'warm-card-2',
        frameId: 'warm-frame-1',
        isFlipped: false,
        scale: 1.15,
        bodyClass: 'card card2 nightMode night_mode',
        cssText: '.card { color: white; }',
        clozeFallbackCss: '.cloze { font-weight: 700; }',
        html: '<div id="c2">Card 2</div>',
      },
    })
  );

  assert.equal(qaEl.innerHTML, '<div id="c2">Card 2</div>');
  assert.equal(bodyEl.className, 'card card2 nightMode night_mode');
  assert.equal(modelCssEl.textContent, '.card { color: white; }');
  assert.equal(clozeCssEl.textContent, '.cloze { font-weight: 700; }');
  assert.equal(qaEl.style.zoom, '1.15');
  assert.equal(bodyEl.scrollTop, 0);
  assert.equal(docEl.scrollTop, 0);
  assert.ok(
    posted.some((m) => m.type === 'anki-sandbox-height' && m.cardId === 'warm-card-2' && m.height === 314),
    'warm card handoff must emit new height tagged with new cardId'
  );
});

test('buildSandboxSrcDoc declares matching color-scheme meta and :root property to prevent opaque white iframe backdrop (GitHub #16)', () => {
  const darkDoc = buildSandboxSrcDoc({
    cardId: 'cs-dark',
    initialBody: '<div>Question</div>',
    cssText: '.card { font-size: 20px; }',
    isDark: true,
    initialZoom: 1,
  });
  assert.ok(
    darkDoc.includes('<meta name="color-scheme" content="dark" />'),
    'dark sandbox iframe must declare <meta name="color-scheme" content="dark" />'
  );
  assert.match(
    darkDoc,
    /:root\s*\{[^}]*color-scheme:\s*dark;/s,
    'dark sandbox iframe :root must declare color-scheme: dark'
  );

  const lightDoc = buildSandboxSrcDoc({
    cardId: 'cs-light',
    initialBody: '<div>Question</div>',
    cssText: '.card { font-size: 20px; }',
    isDark: false,
    initialZoom: 1,
  });
  assert.ok(
    lightDoc.includes('<meta name="color-scheme" content="light" />'),
    'light sandbox iframe must declare <meta name="color-scheme" content="light" />'
  );
  assert.match(
    lightDoc,
    /:root\s*\{[^}]*color-scheme:\s*light;/s,
    'light sandbox iframe :root must declare color-scheme: light'
  );
});

test('parseBootNightParam extracts initial host night state from boot URL query (GitHub #15)', () => {
  assert.equal(parseBootNightParam('?accent=indigo&theme=auto&night=1'), true);
  assert.equal(parseBootNightParam('?accent=indigo&theme=auto&night=0'), false);
  assert.equal(parseBootNightParam('?night=1'), true);
  assert.equal(parseBootNightParam('?accent=indigo&theme=auto'), null);
  assert.equal(parseBootNightParam(''), null);
});

test('type-in-the-answer (#typeans) detection and review auto-focus hook (GitHub #18)', () => {
  assert.equal(hasTypeAnsInput('<div>Q</div><input id="typeans" type="text">'), true);
  assert.equal(hasTypeAnsInput("<input type='text' id='typeans' />"), true);
  assert.equal(hasTypeAnsInput('<div>No input here</div>'), false);
  assert.equal(hasTypeAnsInput('<code id="typeans">not an input</code>'), false);
  assert.equal(hasTypeAnsInput(''), false);

  const reviewDoc = buildSandboxSrcDoc({
    cardId: 'typeans-1',
    initialBody: '<div>Spell it</div><input id="typeans" type="text" />',
    cssText: '.card {}',
    isDark: false,
    initialZoom: 1,
    initialIsFlipped: false,
    isPreview: false,
  });
  assert.ok(
    reviewDoc.includes('function focusTypeAnsInput()'),
    'sandbox iframe must include focusTypeAnsInput helper'
  );
  assert.ok(
    reviewDoc.includes("data.type === 'anki-sandbox-focus-typeans'"),
    'sandbox iframe must handle anki-sandbox-focus-typeans message from parent'
  );
});
