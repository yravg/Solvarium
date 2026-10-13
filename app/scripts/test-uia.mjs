// Settings / i18n / a11y boards A-01 .. A-05 (mock solvarium-ui-mock-settings-i18n-a11y): the pure logic behind each.
//   A-01  default contrast to AA, the IDE colour themes (every one AA on what it really applies), the contrast choice
//   A-02  screen-reader names, ARIA indexes and cursor keys of the F09 grid
// Usage: node scripts/test-uia.mjs   (npm run test:uia)
import fs from 'node:fs';
import '../src/i18n/ws/register.js';
import * as AY from '../src/workspace/logic/a11y.js';
import * as TH from '../src/workspace/logic/themes.js';
import { appearanceCss, contrastCss } from '../src/workspace/logic/appearance.js';
import uia from '../src/i18n/ws/uia.js';
import * as GA from '../src/workspace/logic/gridA11y.js';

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

// ---------------------------------------------------------------- A-02
const en = (k, v) => String(uia.en[k] || k).replace(/\{(\w+)\}/g, (_, n) => (v && v[n] != null ? v[n] : '{' + n + '}'));
await t('A-02 cell names follow the pattern of the mock, word for word', () => {
  const base = { field: 'Duration', text: '8', unit: 'wd', row: '1.2.1 Excavate pile caps', r: 2, n: 36, editable: true, ro: false, critical: true };
  eq(GA.cellName(en, base), 'Duration, 8 working days, 1.2.1 Excavate pile caps, row 3 of 36, editable, critical', 'editable value');
  eq(GA.cellName(en, { ...base, field: 'Total float', text: '0', unit: 'd', editable: false }), 'Total float, 0 days, 1.2.1 Excavate pile caps, row 3 of 36, calculated, critical', 'calculated value');
  eq(GA.cellName(en, { ...base, critical: false, ro: true }), 'Duration, 8 working days, 1.2.1 Excavate pile caps, row 3 of 36, read only', 'viewer: read only, not critical');
  eq(GA.cellName(en, { ...base, text: '', unit: undefined, critical: false }), 'Duration, empty, 1.2.1 Excavate pile caps, row 3 of 36, editable', 'an empty value is announced as empty');
  eq(GA.cellName(en, { ...base, text: '12', unit: 'h' }).split(',')[1], ' 12 hours', 'hours');
});
await t('A-02 column headers: position counts the gutter, sort is spoken and mapped to aria-sort', () => {
  eq(GA.headerName(en, { name: 'Start', c: 3, cols: 7, dir: 'asc' }), 'Start, column 5 of 8, sorted ascending', 'Start, column 5 of 8, sorted ascending');
  eq(GA.headerName(en, { name: 'Finish', c: 4, cols: 7 }), 'Finish, column 6 of 8', 'unsorted: no sort words');
  eq(GA.headerName(en, { name: 'Dur', c: 2, cols: 7, dir: 'desc' }), 'Dur, column 4 of 8, sorted descending', 'descending');
  eq([GA.ariaSort('asc'), GA.ariaSort('desc'), GA.ariaSort(undefined)], ['ascending', 'descending', 'none'], 'aria-sort values');
  eq([GA.rowIndex(0), GA.colIndex(0), GA.rowCount(36), GA.colCount(7)], [2, 2, 37, 8], 'the header is row 1 and the gutter column 1');
  eq([GA.rowLabel({ id: '1.2.1', name: 'Excavate pile caps' }), GA.rowLabel({ id: 'A1', name: 'A1' }), GA.rowLabel({ id: 'X' })], ['1.2.1 Excavate pile caps', 'A1', 'X'], 'row label: id and name, once when equal');
  eq([GA.isRowHeaderKey('id'), GA.isRowHeaderKey('name'), GA.isRowHeaderKey('dur')], [true, true, false], 'ID and Name are the row headers');
});
await t('A-02 the keys of the mock: every one moves the cursor where it says', () => {
  const size = { rows: 36, cols: 7, page: 10 }, at = (key, r, c, ctl, sh) => GA.moveCursor(key, { r, c }, size, ctl, sh);
  eq(at('ArrowDown', 5, 2), { r: 6, c: 2 }, 'down'); eq(at('ArrowUp', 5, 2), { r: 4, c: 2 }, 'up'); eq(at('ArrowRight', 5, 2), { r: 5, c: 3 }, 'right'); eq(at('ArrowLeft', 5, 2), { r: 5, c: 1 }, 'left');
  eq(at('Home', 5, 4), { r: 5, c: 0 }, 'Home: first cell in the row'); eq(at('End', 5, 1), { r: 5, c: 6 }, 'End: last cell in the row');
  eq(at('Home', 5, 4, true), { r: 0, c: 0 }, 'Ctrl+Home: first cell in the grid'); eq(at('End', 5, 1, true), { r: 35, c: 6 }, 'Ctrl+End: last cell in the grid');
  eq(at('PageDown', 5, 2), { r: 14, c: 2 }, 'PageDown: one screen less one row, so the last row stays in view'); eq(at('PageUp', 20, 2), { r: 11, c: 2 }, 'PageUp');
  eq(at('PageDown', 30, 2), { r: 35, c: 2 }, 'PageDown stops at the last row'); eq(at('PageUp', 3, 2), { r: 0, c: 2 }, 'PageUp stops at the first row');
  eq(at('ArrowUp', 0, 0), { r: 0, c: 0 }, 'edges: no wrap'); eq(at('ArrowRight', 35, 6), { r: 35, c: 6 }, 'edges: no wrap (right)');
  eq(at('Tab', 5, 2), { r: 5, c: 3 }, 'Tab: next cell (ASSUMED: stays in the grid, F6 leaves)'); eq(at('Tab', 5, 2, false, true), { r: 5, c: 1 }, 'Shift+Tab: previous cell'); eq(at('Tab', 35, 6), { r: 35, c: 6 }, 'Tab stops at the last cell');
  eq(at('a', 1, 1), null, 'a letter is not a cursor key');
  eq(GA.moveCursor('PageDown', { r: 0, c: 0 }, { rows: 3, cols: 2, page: 1 }), { r: 1, c: 0 }, 'a one-row screen still moves one row');
  eq(GA.moveCursor('ArrowDown', { r: 0, c: 0 }, { rows: 0, cols: 0, page: 1 }), { r: 0, c: 0 }, 'an empty grid keeps the cursor at 0,0');
});
await t('A-02 F09Window wiring: grid roles, indexes, names, roving tabindex, the new keys, the way out', () => {
  const src = read('../src/workspace/windows/F09Window.jsx');
  for (const [re, m] of [[/role="grid"/, 'table role=grid'], [/aria-rowcount=\{rowCount\(rows\.length\)\}/, 'aria-rowcount from the helper'], [/aria-colcount=\{colCount\(cols\.length\)\}/, 'aria-colcount from the helper'], [/aria-rowindex=\{rowIndex\(ri\)\}/, 'absolute aria-rowindex'],
    [/aria-colindex=\{colIndex\(i\)\}/, 'absolute aria-colindex'], [/aria-sort=\{ariaSort/, 'aria-sort'], [/aria-selected=\{sel\.ids\.includes/, 'aria-selected on rows'], [/aria-expanded=\{!x\.closed\}/, 'aria-expanded on group rows'],
    [/aria-label=\{cellName\(/, 'a name per cell'], [/'rowheader'/, 'ID and Name are row headers'], [/tabIndex=\{isCur \? 0 : -1\}/, 'roving tabindex'], [/aria-busy=/, 'aria-busy'], [/aria-describedby=\{descId\}/, 'description names F6'],
    [/moveCursor\(k, cur/, 'cursor keys from the pure helper'], [/k === 'ContextMenu'/, 'the Menu key opens the column menu'], [/a2_editing/, 'the editor is named'], [/role="status" data-testid="f09-msg"/, 'messages are a live region']]) ok(re.test(src), m);
  ok(/F6/.test(uia.en['ws.uia.a2_grid_desc']) && /F6/.test(uia.id['ws.uia.a2_grid_desc']), 'the description names F6 as the way out, in en and id');
  const keys = [...src.matchAll(/ws\.uia\.(a2_[a-z0-9_]+)/g)].map(m => m[1]), used = new Set([...keys, ...[...src.matchAll(/U\('(a2_[a-z0-9_]+)'/g)].map(m => m[1])]);
  for (const k of ['a2_unit_wd', 'a2_unit_d', 'a2_unit_h', 'a2_row_of', 'a2_col_of', 'a2_sorted_asc', 'a2_sorted_desc', 'a2_editable', 'a2_calculated', 'a2_readonly', 'a2_critical', 'a2_empty_value']) used.add(k);
  eq([...used].filter(k => !uia.en['ws.uia.' + k] || !uia.id['ws.uia.' + k]), [], 'every a2 string exists in en and id (' + used.size + ')');
});

console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
