// test:motion: the shared enter animations (src/motion.css, a CSS port of animate-ui's Radix / Base UI motion).
// Static checks only: the same CSS runs in Chrome / Edge (web), WebView2 (Windows) and WKWebView (macOS).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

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

ok('selectors use :where() so any existing class animation keeps winning', () => {
  const sels = [...body.matchAll(/([^{}@]+)\{[^{}]*animation:/g)].map(m => m[1].trim());
  assert.ok(sels.length >= 5, 'expected the dialog, overlay, popover, menu and tooltip rules');
  for (const s of sels) {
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

console.log(n + ' motion checks passed');
