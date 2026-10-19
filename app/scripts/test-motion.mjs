// test:motion: the shared animations (src/motion.css + src/util/motion.js, a port of animate-ui's Radix / Base UI motion).
// Static CSS checks (the same CSS runs in Chrome / Edge, WebView2 on Windows and WKWebView on macOS) and the pure helpers;
// the DOM behaviour (exit copies, tab ink) is test:motion-ui.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { exitKind, inkBox } from '../src/util/motion.js';

const css = readFileSync(new URL('../src/motion.css', import.meta.url), 'utf8');
const main = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log('ok', name); };

ok('main.jsx loads motion.css after styles.css', () => {
  const a = main.indexOf("import './styles.css'"), b = main.indexOf("import './motion.css'");
  assert.ok(a >= 0 && b > a);
});

const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
ok('every rule sits inside the no-preference media query (reduced motion = no animation)', () => {
  const start = body.indexOf('@media (prefers-reduced-motion: no-preference)');
  assert.ok(start >= 0);
  assert.equal(body.slice(0, start).trim(), '');
  let depth = 0, end = -1;
  for (let i = body.indexOf('{', start); i < body.length; i++) {
    if (body[i] === '{') depth++;
    else if (body[i] === '}' && --depth === 0) { end = i; break; }
  }
  assert.equal(body.slice(end + 1).trim(), '');
});

ok('enter selectors use :where() so any existing class animation keeps winning; exit selectors outrank it', () => {
  const sels = [...body.matchAll(/([^{}@]+)\{[^{}]*animation:/g)].map(m => m[1].trim());
  assert.ok(sels.length >= 5, 'expected the dialog, overlay, popover, menu and tooltip rules');
  for (const s of sels) {
    if (s.startsWith(':root [data-mo-exit')) { assert.doesNotMatch(s, /!important/); continue; }
    assert.match(s, /^:where\(/, s);
    let depth = 0;
    for (const ch of s) { if (ch === '(') depth++; else if (ch === ')') depth--; else if (ch === ',') assert.ok(depth > 0, 'top-level comma in ' + s); }
  }
});

ok('keyframes never set transform (dialogs centred with transform stay put)', () => {
  const frames = [...body.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g)];
  assert.ok(frames.length >= 4);
  for (const [, name, k] of frames) {
    assert.match(name, /^mo-/);
    assert.doesNotMatch(k, /(^|[;{\s])transform\s*:/, name);
  }
});

ok('no easing that older WKWebView rejects (linear() needs Safari 17.2)', () => {
  assert.doesNotMatch(body, /linear\(/);
  assert.doesNotMatch(body, /@starting-style/);
});

ok('durations stay short (Playwright and keyboard users never wait)', () => {
  for (const [, v, u] of body.matchAll(/(\d*\.?\d+)(ms|s)\b/g)) assert.ok((u === 's' ? v * 1000 : +v) <= 400, v + u);
});

ok('no !important (the Appearance motion switch must still stop every animation)', () => assert.doesNotMatch(body, /!important/));

ok('exitKind: which removed layer gets which exit', () => {
  assert.equal(exitKind('dialog', true), 'dialog');
  assert.equal(exitKind('alertdialog', false), 'dialog');
  assert.equal(exitKind('dialog', false), 'pop');
  assert.equal(exitKind('menu'), 'menu');
  assert.equal(exitKind('tooltip'), 'tip');
  assert.equal(exitKind(null, false, 'dialog', true), 'overlay');
  assert.equal(exitKind(null, false, 'alertdialog', false), 'overlay');
  assert.equal(exitKind(null, false, 'dialog', false), null, 'a wrapper around a non-modal popover is page content');
  assert.equal(exitKind(null, false, null, false), null);
  assert.equal(exitKind('tabpanel'), null);
  assert.equal(exitKind('listbox'), null);
});

ok('inkBox: underline under the tab, inside the scrolled tablist', () => {
  assert.deepEqual(inkBox({ left: 130, bottom: 60, width: 80 }, { left: 100, top: 30 }), { x: 30, y: 28, w: 80 });
  assert.deepEqual(inkBox({ left: 130, bottom: 60, width: 80 }, { left: 100, top: 30 }, 50, 0, 1, 1), { x: 79, y: 27, w: 80 });
});

console.log(n + ' motion checks passed');
