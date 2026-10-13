// Settings / i18n / a11y boards A-01 .. A-05 (mock solvarium-ui-mock-settings-i18n-a11y): the pure logic behind each.
//   A-01  default contrast to AA, the IDE colour themes (every one AA on what it really applies), the contrast choice
// Usage: node scripts/test-uia.mjs   (npm run test:uia)
import fs from 'node:fs';
import '../src/i18n/ws/register.js';
import * as AY from '../src/workspace/logic/a11y.js';
import * as TH from '../src/workspace/logic/themes.js';
import { appearanceCss, contrastCss } from '../src/workspace/logic/appearance.js';
import uia from '../src/i18n/ws/uia.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => { const s = JSON.stringify(a) === JSON.stringify(b); ok(s, m + (s ? '' : '  [got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ']')); };
const near = (a, b, tol, m) => { const s = Math.abs(a - b) <= tol; ok(s, m + (s ? '' : '  [got ' + a + ', want ' + b + ' +/- ' + tol + ']')); };
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const g = (o) => (k, d) => (k in o ? o[k] : d);
const none = g({});
const rootOf = () => /:root \{([^}]*)\}/.exec(read('../src/styles.css'))[1];
const tok = (root, k) => new RegExp('--' + k + ': (#[0-9A-Fa-f]{6})').exec(root)[1];

// ---------------------------------------------------------------- A-01
await t('A-01 the shipped default meets AA 4.5:1 on all text pairs', () => {
  const root = rootOf();
  eq([tok(root, 'muted'), tok(root, 'dim'), tok(root, 'accent'), tok(root, 'accent-ink')].map(s => s.toUpperCase()), ['#746D54', '#746D5B', '#0A7473', '#0A7473'], 'the stylesheet carries the AA tokens');
  const rows = AY.contrastRows({}), by = Object.fromEntries(rows.map(r => [r.id, r])), text = rows.filter(r => r.kind === 'text');
  ok(text.length >= 8, text.length + ' text pairs');
  ok(text.every(r => r.pass.light && r.pass.dark), 'every text pair passes in the light and in the dark theme');
  near(by.muted.light, 4.55, 0.01, 'muted on card 4.55');
  near(by.dim.light, 4.81, 0.01, 'dim on panel 4.81');
});
await t('A-01 the original palette stays one click away and shows what failed', () => {
  const rows = AY.contrastRows({}), by = Object.fromEntries(rows.map(r => [r.id, r]));
  eq(by.muted.orig, 3.39, 'original muted on card 3.39');
  eq(by.dim.orig, 2.21, 'original dim on panel 2.21');
  ok(rows.filter(r => r.kind === 'text' && !r.origPass).length >= 4, 'several text pairs fail in the original palette');
  const og = AY.contrastRows({ over: AY.ORIGINAL_OVER });
  ok(og.some(r => r.kind === 'text' && !r.pass.light), 'with the override the main columns show the original failures');
  ok(/--muted: #8A8264 !important/i.test(AY.originalCss()) && /--accent: #0EA5A4 !important/i.test(AY.originalCss()), 'originalCss restores muted and accent');
  eq(AY.aaOverrides(), {}, 'the shipped tokens need no override');
});
await t('A-01 status colours (ok / warning / error text) pass 4.5:1 on panel, card and card 2', () => {
  const root = rootOf(), bad = [];
  for (const k of ['ok-ink', 'warn-ink', 'bad-ink']) for (const b of ['panel', 'card', 'card-2']) if (AY.ratio(tok(root, k), tok(root, b)) < 4.5) bad.push(k + ' on ' + b);
  eq(bad, [], 'no failing status pair');
  ok(/\.gtop, \.pop[^{]*\{ --accent: #0EA5A4/.test(read('../src/styles.css')), 'the dark chrome keeps the bright brand teal');
});
await t('A-01 the colour themes: the sixteen of the IDE list, each AA on what it really applies', () => {
  eq(TH.NAMED.map(x => x.name), ['IDE Dark', 'IDE Light', 'IDE Night', 'Abyss', 'Kimbie Dark', 'Monokai', 'Monokai Dimmed', 'Quiet Light', 'Red', 'Solarized Dark', 'Solarized Light', 'Tomorrow Night Blue', 'Dark Modern', 'Light Modern', 'High Contrast Dark', 'High Contrast Light'], 'the list, in order');
  eq(new Set(TH.NAMED_IDS).size, 16, 'ids are unique');
  for (const th of TH.NAMED) {
    const rows = TH.auditTheme(th.id), bad = rows.filter(r => !r.pass).map(r => r.id + ' ' + r.ratio);
    eq(bad, [], th.name + ': ' + rows.length + ' pairs pass, lowest text ' + Math.min(...rows.filter(r => r.kind === 'text').map(r => r.ratio)) + ' (needs ' + (th.hc ? 7 : 4.5) + ')');
  }
  ok(TH.NAMED.filter(x => x.hc).every(x => TH.auditTheme(x.id).some(r => r.id === 'border' && r.pass)), 'the high-contrast themes also check the border at 3:1');
  eq(TH.NAMED.filter(x => x.dark).map(x => x.id), ['ide-dark', 'ide-night', 'abyss', 'kimbie-dark', 'monokai', 'monokai-dimmed', 'red', 'solarized-dark', 'tomorrow-night-blue', 'dark-modern', 'hc-dark'], 'which themes are dark');
  ok(TH.NAMED.every(x => TH.themePasses(x.id)), 'themePasses agrees');
});
await t('A-01 a dark theme is the filter applied to a preimage: applied == shown, and the CSS says so', () => {
  for (const th of TH.NAMED) {
    const a = TH.applied(th.id), off = ['panel', 'card', 'card-2', 'text'].filter(k => AY.rgb(a[k]).some((c, i) => Math.abs(c - AY.rgb(th.shown[k])[i]) > 30));
    eq(off, [], th.name + ': the surfaces and the text come out within 30 of (a saturated background such as Red loses some colour in the filter) the intended colours (the audit scores the applied ones)');
    const css = TH.themeCssNamed(th.id);
    ok(th.dark ? /html \{ filter: invert\(1\) hue-rotate\(180deg\)/.test(css) && css.includes('.gtop') : !/html \{ filter/.test(css) && /^:root \{/.test(css), th.name + (th.dark ? ': root filter and counter-filtered chrome' : ': variables only, no root filter'));
  }
  eq(TH.isDarkTheme('monokai'), true, 'monokai is dark'); eq(TH.isDarkTheme('system', true), true, 'system follows the OS'); eq(TH.isDarkTheme('light'), false, 'light is not');
  eq(TH.themeCssNamed('nope'), '', 'an unknown id adds nothing');
});
await t('A-01 the page css: a named theme replaces the contrast choice; the original palette and the system option are rules', () => {
  eq(appearanceCss(none, none, none), '', 'nothing stored = no css (AA is the stylesheet)');
  ok(/--muted: #8A8264 !important/i.test(appearanceCss(none, g({ aa: false }), none)), 'aa = false: the original palette');
  ok(/--muted: #8A8264 !important/i.test(appearanceCss(none, g({ contrast: 'original' }), none)), 'contrast = original: the same');
  eq(appearanceCss(none, g({ contrast: 'aa', aa: false }), none), '', 'contrast = aa wins over the older aa switch');
  ok(contrastCss('system', true).startsWith('@media not (prefers-contrast: more)'), 'system: the original palette only while the OS does not ask for more contrast');
  const mono = appearanceCss(none, g({ theme: 'monokai', aa: false }), none);
  ok(/invert/.test(mono) && !/--muted: #8A8264/i.test(mono), 'a named theme: its own tokens and filter, no original-palette override');
  ok(/--panel: #FFFFFF/i.test(appearanceCss(none, g({ theme: 'ide-light' }), none)), 'a light theme: one :root rule');
  eq(AY.DEFAULTS.aa, true, 'the window default is AA');
});
await t('A-01 strings: every ws.uia.a1_* key the windows use exists in en and id', () => {
  const src = read('../src/workspace/windows/F56Themes.jsx') + read('../src/workspace/windows/F56Window.jsx');
  const keys = new Set([...src.matchAll(/ws\.uia\.(a1_[a-z0-9_]+)/g)].map(m => m[1]));
  for (const th of TH.NAMED) { keys.add('a1_kind_' + (th.kind.startsWith('hc') ? 'hc' : th.kind)); for (const r of TH.auditTheme(th.id)) keys.add('a1_pair_' + r.id); }
  for (const a of ['original', 'aa', 'system']) { keys.add('a1_opt_' + a); keys.add('a1_opt_' + a + '_sub'); }
  for (const s of ['aa', 'orig', 'sys']) keys.add('a1_status_' + s);
  for (const k of [...keys]) if (k.endsWith('_')) keys.delete(k);   // a prefix of a built key, covered by the loops above
  const miss = [...keys].filter(k => !uia.en['ws.uia.' + k] || !uia.id['ws.uia.' + k]);
  eq(miss, [], 'no missing string (' + keys.size + ' keys)');
});

console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
