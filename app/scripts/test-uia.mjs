// Settings / i18n / a11y boards A-01 .. A-05 (mock solvarium-ui-mock-settings-i18n-a11y): the pure logic behind each.
//   A-01  default contrast to AA, the IDE colour themes (every one AA on what it really applies), the contrast choice
//   A-02  screen-reader names, ARIA indexes and cursor keys of the F09 grid
//   A-03  Review translations in F50: placeholders, decisions, batch accept, sign-off, export
//   A-04  F4 import from text, the Alt+X option, the three sheet rows
// Usage: node scripts/test-uia.mjs   (npm run test:uia)
import fs from 'node:fs';
import '../src/i18n/ws/register.js';
import * as AY from '../src/workspace/logic/a11y.js';
import * as TH from '../src/workspace/logic/themes.js';
import { appearanceCss, contrastCss } from '../src/workspace/logic/appearance.js';
import uia from '../src/i18n/ws/uia.json' with { type: 'json' };
import * as GA from '../src/workspace/logic/gridA11y.js';
import * as TR from '../src/workspace/logic/transReview.js';
import * as L from '../src/workspace/logic/locale.js';
import * as I from '../src/i18n/index.js';
await I.loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
import '../src/i18n/ws/w3reg.js'; // the w3 strings are a lazy table: register them like the app does
import * as E from '../src/engine/engine.js';
import * as C from '../src/workspace/logic/commands.js';
import * as K from '../src/workspace/logic/keys.js';
import * as IT from '../src/workspace/logic/importLines.js';
import * as AD from '../src/workspace/logic/apiDoc.js';
import * as HA from '../src/workspace/logic/hostedApi.js';
import * as CR from '../src/workspace/logic/cmdRegistry.js';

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
  eq([tok(root, 'muted'), tok(root, 'dim'), tok(root, 'accent'), tok(root, 'accent-ink')].map(s => s.toUpperCase()), ['#636363', '#6B6B6B', '#0A7473', '#0A7473'], 'the stylesheet carries the AA tokens');
  const rows = AY.contrastRows({}), by = Object.fromEntries(rows.map(r => [r.id, r])), text = rows.filter(r => r.kind === 'text');
  ok(text.length >= 8, text.length + ' text pairs');
  ok(text.every(r => r.pass.light && r.pass.dark), 'every text pair passes in the light and in the dark theme');
  near(by.muted.light, 5.51, 0.01, 'muted on card 5.51');
  near(by.dim.light, 5.02, 0.01, 'dim on panel 5.02');
});
await t('A-01 the original palette stays one click away and shows what failed', () => {
  const rows = AY.contrastRows({}), by = Object.fromEntries(rows.map(r => [r.id, r]));
  eq(by.muted.orig, 3.53, 'original muted on card 3.53');
  eq(by.dim.orig, 2.22, 'original dim on panel 2.22');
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
  ok(/\.gtop, \.pop[^{]*\{ --ink: var\(--surface\)/.test(read('../src/styles.css')), 'the chrome is the light B1 band');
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
await t('A-01 the chrome (header, tabs, status bar) is AA on what it really shows in every named theme', () => {
  for (const th of TH.NAMED) {
    const a = TH.applied(th.id), bad = [['on-ink', 'ink'], ['on-ink-2', 'ink-2'], ['ink-ok', 'ink'], ['ink-warn', 'ink'], ['ink-muted', 'ink']].filter(([f, b]) => AY.ratio(a[f], a[b]) < 4.5).map(p => p.join(' on '));
    eq(bad, [], th.name + ': chrome text pairs');
  }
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
await t('A-01 audit: the old AA switch column, the now / proposed counts, the custom-colour checks', () => {
  const rows = AY.contrastRows({}), by = Object.fromEntries(rows.map(r => [r.id, r]));
  // what today's switch gives on the original palette: muted and dim fixed, critical text (accent) and the button text on the accent fill are not
  eq(['muted', 'mutedPanel', 'dim'].map(k => by[k].swPass), [true, true, true], 'the old switch fixes muted and dim');
  eq(['critical', 'onAccent'].map(k => by[k].swPass), [false, false], 'the old switch does not fix critical text or the button text');
  eq(['critical', 'onAccent'].map(k => by[k].sw), [2.85, 3.03], 'and the numbers are the board ones');
  const s = AY.textSummary();
  eq([s.m, s.nowLight, s.nowDark, s.proposed], [8, 3, 7, 8], 'now: light 3 of 8, dark 7 of 8; proposed: 8 of 8');
  // custom colour: a user colour under 3:1 on the panel names the fix, a default one is not a "custom colour"
  const pal = { baseline: '#C9B98A', critical: '#D9482B', normal: '#2F5347' }, src = { baseline: 'user', critical: 'default', normal: 'project' };
  const table = AY.contrastRows({ palette: pal }), ch = AY.colourChecks(table, pal, src);
  eq(ch.map(c => c.key), ['baseline'], 'only the user / project colour that fails 3:1 is listed (default colours are not)');
  eq([ch[0].hex, ch[0].ratio, ch[0].need], ['#C9B98A', 1.83, 3], 'Baseline bar #C9B98A is 1.83:1 on the panel, needs 3:1');
  ok(/^#[0-9A-F]{6}$/.test(ch[0].fix) && AY.ratio(ch[0].fix, AY.TOKENS.panel) >= 3 && ch[0].fixRatio >= 3, 'the nearest passing colour passes: ' + ch[0].fix + ' ' + ch[0].fixRatio);
  eq(AY.colourChecks(AY.contrastRows({}), {}, {}), [], 'nothing custom, nothing listed');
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
    [/moveCursor\(k, cur/, 'cursor keys from the pure helper'], [/k === 'ContextMenu'/, 'the Menu key opens the column menu'], [/k === 'F10' && e\.shiftKey/, 'Shift+F10 opens it too'], [/a2_editing/, 'the editor is named'], [/role="status" data-testid="f09-msg"/, 'messages are a live region']]) ok(re.test(src), m);
  ok(/F6/.test(uia.en['ws.uia.a2_grid_desc']) && /F6/.test(uia.id['ws.uia.a2_grid_desc']), 'the description names F6 as the way out, in en and id');
  const keys = [...src.matchAll(/ws\.uia\.(a2_[a-z0-9_]+)/g)].map(m => m[1]), used = new Set([...keys, ...[...src.matchAll(/U\('(a2_[a-z0-9_]+)'/g)].map(m => m[1])]);
  for (const k of ['a2_unit_wd', 'a2_unit_d', 'a2_unit_h', 'a2_row_of', 'a2_col_of', 'a2_sorted_asc', 'a2_sorted_desc', 'a2_editable', 'a2_calculated', 'a2_readonly', 'a2_critical', 'a2_empty_value']) used.add(k);
  eq([...used].filter(k => !uia.en['ws.uia.' + k] || !uia.id['ws.uia.' + k]), [], 'every a2 string exists in en and id (' + used.size + ')');
});

// ---------------------------------------------------------------- A-03
await t('A-03 review translations: placeholders, decisions, sign-off, export', async () => {
  eq(TR.slots('{done} / {total} keys {done}'), ['{done}', '{total}'], 'slots: the {name} parts, unique and sorted');
  ok(TR.checkText('Save {n} rows', 'Guardar {n} filas').ok, 'matching slots pass');
  eq(TR.checkText('{done} / {total} keys', '{hecho} / {total} claves').missing, ['{done}'], 'a missing slot is named');
  eq(TR.checkText('{done} / {total} keys', '{hecho} / {total} claves').extra, ['{hecho}'], 'an extra slot is named');
  ok(!TR.checkText('Close', '   ').ok && TR.checkText('Close', '   ').empty, 'an empty text fails');
  ok(TR.checkText('Resource constrained options', 'Opciones de planificacion con restriccion de recursos').long, 'over 130 % of the English length warns');
  ok(!TR.checkText('Tile', 'Mosaico en cascada').long, 'a short source (under 12 characters) never warns on length');
  ok(TR.checkText('Resource constrained options', 'Opciones de planificacion con restriccion de recursos').ok, 'the length warning does not block Accept');
  eq(TR.reviewLocales().map(l => l.code), ['zh-CN', 'ja', 'hi', 'es', 'ar', 'fr', 'bn', 'pt', 'ru', 'ur'], 'the ten draft locales, not en and id');

  // the shipped draft tables
  await Promise.all(TR.reviewLocales().map(l => I.loadTable(l.code)));
  const first = TR.reviewRows('es', I.TABLES, {});
  ok(first.length > 200 && first.every(r => r.key.startsWith('ws.') && r.src !== ''), 'es: ' + first.length + ' ws.* keys, each with its English source');
  ok(TR.reviewLocales().every(l => TR.reviewRows(l.code, I.TABLES, {}).length === first.length), 'every draft locale has the same ' + first.length + ' keys');
  ok(first.every(r => r.state === 'draft') && TR.tally(first).draft === first.length, 'no decision: every string is Draft');
  eq(TR.reviewRows('xx', I.TABLES, {}), null, 'a locale whose table is not loaded has no rows');

  // synthetic locale
  const tb = { en: { 'ws.a.x': 'Save {n} rows', 'ws.a.y': 'Close', 'ws.b.z': 'A very long English text here', 'ws.b.w': 'Right {n}', 'shell.q': 'Q' }, xx: { 'ws.a.x': 'Guardar {n} filas', 'ws.a.y': 'Cerrar', 'ws.b.z': 'Texto', 'ws.b.w': 'Wrong {k}', 'shell.q': 'Q' } };
  const rows = (d) => TR.reviewRows('xx', tb, d);
  eq(rows({}).map(r => r.key), ['ws.a.x', 'ws.a.y', 'ws.b.w', 'ws.b.z'], 'only ws.* keys, sorted; shell.* is out of scope');
  const bad = rows({}).find(r => r.key === 'ws.b.w');
  ok(!bad.check.ok, 'a machine text with the wrong slot is an error row');
  const d0 = {};
  eq(TR.decide(d0, bad, 'accept'), d0, 'Accept is refused while the placeholder is wrong');
  eq(TR.decide(d0, bad, 'edit', 'Mal {k}'), d0, 'an edit that keeps the wrong slot is refused');
  eq(TR.decide(d0, bad, 'edit', 'Bien {n}')['ws.b.w'], { s: 'edited', text: 'Bien {n}', was: 'Wrong {k}' }, 'a valid edit is stored with the machine text it replaced');
  const d1 = TR.decide(d0, rows({}).find(r => r.key === 'ws.a.y'), 'accept');
  eq(d1, { 'ws.a.y': { s: 'accepted' } }, 'Accept stores accepted');
  eq(TR.decide(d1, rows(d1).find(r => r.key === 'ws.a.y'), 'edit', 'Cerrar')['ws.a.y'], { s: 'accepted' }, 'an edit back to the machine text is an acceptance');
  eq(TR.decide(d1, rows(d1).find(r => r.key === 'ws.a.y'), 'undo'), {}, 'Undo removes the decision');
  eq(TR.decide(d0, rows({})[0], 'flag', ' too long ')['ws.a.x'], { s: 'flagged', note: 'too long' }, 'Flag keeps a trimmed note');
  eq(d0, {}, 'decide never changes the decisions it was given');

  // batch
  const b = TR.acceptMany({}, rows({}));
  eq([b.accepted, b.skipped], [3, 1], 'Accept selected: 3 accepted, the placeholder error skipped');
  ok(rows(b.decisions).find(r => r.key === 'ws.b.w').state === 'draft', 'the skipped string is still Draft');

  // tally, filters, sign-off
  const d2 = { 'ws.a.x': { s: 'accepted' }, 'ws.a.y': { s: 'edited', text: 'Cierra', was: 'Cerrar' }, 'ws.b.z': { s: 'flagged', note: 'n' } };
  const r2 = rows(d2), n2 = TR.tally(r2);
  eq([n2.accepted, n2.edited, n2.draft, n2.flagged, n2.total, n2.done, n2.left], [1, 1, 1, 1, 4, 2, 2], 'tally counts accepted / edited / draft / flagged');
  eq(r2.find(r => r.key === 'ws.a.y').text, 'Cierra', 'an edited row shows the edit');
  eq(TR.filterRows(r2, { view: 'open' }).map(r => r.state), ['draft', 'flagged'], 'Draft and flagged view');
  eq(TR.filterRows(r2, { view: 'edited' }).map(r => r.key), ['ws.a.y'], 'Edited view');
  eq(TR.filterRows(r2, { view: 'all' }).length, 4, 'All view');
  eq(TR.filterRows(r2, { view: 'all', group: 'ws.b' }).map(r => r.key), ['ws.b.w', 'ws.b.z'], 'group filter');
  eq(TR.filterRows(r2, { view: 'all', q: 'CIERRA' }).map(r => r.key), ['ws.a.y'], 'search is case-free and reads the edited text');
  eq(TR.groupsOf(r2), ['ws.a', 'ws.b'], 'groups');
  const so = TR.signOff(r2);
  ok(!so.ok && so.left === 2 && so.draft === 1 && so.flagged === 1, 'sign-off refused with 1 Draft and 1 Flagged left');
  const full = { 'ws.a.x': { s: 'accepted' }, 'ws.a.y': { s: 'accepted' }, 'ws.b.z': { s: 'accepted' }, 'ws.b.w': { s: 'edited', text: 'Bien {n}', was: 'Wrong {k}' } };
  ok(TR.signOff(rows(full)).ok, 'sign-off allowed when none is Draft or Flagged (edited counts as reviewed)');
  ok(!TR.signOff([]).ok, 'an empty locale cannot be signed off');
  eq(TR.signedCodes(tb, { xx: full }, ['xx']), ['xx'], 'a locale marked reviewed stays reviewed while the review is complete');
  const undone = { ...full }; delete undone['ws.a.y'];
  eq(TR.signedCodes(tb, { xx: undone }, ['xx']), [], 'an undo after the mark reopens the review');
  eq(TR.signedCodes(tb, {}, ['yy']), [], 'a locale without a table is not signed');

  // export
  const ex = TR.exportDecisions('xx', rows(d2), false);
  eq([ex.format, ex.version, ex.locale, ex.scope, ex.reviewed], ['schedmate-translation-review', 1, 'xx', 'ws.*', false], 'export header');
  eq(ex.decisions, { 'ws.a.x': { status: 'accepted' }, 'ws.a.y': { status: 'edited', text: 'Cierra', was: 'Cerrar' }, 'ws.b.z': { status: 'flagged', note: 'n' } }, 'export holds only the decided keys, edits with their text');
  eq(ex.counts, { accepted: 1, edited: 1, draft: 1, flagged: 1, total: 4 }, 'export counts');
  eq(JSON.parse(JSON.stringify(ex)), ex, 'export survives JSON');
  eq(TR.exportDecisions('xx', rows(full), true).reviewed, true, 'the reviewed flag is exported');

  // Languages tab chip
  const base = L.coverageRows(I.TABLES);
  ok(base.find(r => r.code === 'es').reviewed === false && base.find(r => r.code === 'id').reviewed, 'the constant: id reviewed, es a draft');
  const cs = L.coverageRows(I.TABLES, ['es']);
  ok(cs.find(r => r.code === 'es').reviewed && !cs.find(r => r.code === 'fr').reviewed && cs.find(r => r.code === 'en').reviewed, 'a signed-off locale reads reviewed in the Languages tab, the others do not change');
  ok(I.REVIEWED.join() === 'en,id', 'the shipped REVIEWED constant is not touched');
});

await t('A-03 the tab is wired and its strings exist in en and id', () => {
  const win = read('../src/workspace/windows/F50Window.jsx'), rev = read('../src/workspace/windows/F50Review.jsx');
  for (const [re, m] of [[/<Tabs tabs=/, 'F50 has tabs'], [/F50Review/, 'the review tab is mounted'], [/usePref\(api, 'F50', 'review'/, 'decisions are a per-user pref'], [/signedCodes\(TABLES, review, signed\)/, 'the Languages chip follows the sign-off']]) ok(re.test(win), m);
  for (const [re, m] of [[/aria-live="polite"/, 'the batch result is a live region'], [/aria-describedby="f50r-reason"/, 'the Mark button names its reason'], [/dir=\{dir\}/, 'the translation cell carries the locale direction'], [/ws\.bar\.viewer_ro/, 'the viewer reason is the existing string'], [/disabled=\{ro/, 'the viewer cannot decide'], [/c4-skel/, 'the loading state draws skeleton bars'], [/aria-invalid/, 'an invalid edit marks the field']]) ok(re.test(rev), m);
  const used = new Set([...rev.matchAll(/ws\.uia\.(a3_[a-z0-9_]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('_')));
  for (const s of ['draft', 'accepted', 'edited', 'flagged', 'error']) used.add('a3_st_' + s);
  used.add('a3_tab_lang'); used.add('a3_tab'); used.add('a3_tab_date'); used.add('a3_new');
  eq([...used].filter(k => !uia.en['ws.uia.' + k] || !uia.id['ws.uia.' + k]), [], 'every a3 string used exists in en and id (' + used.size + ')');
  const a3 = Object.keys(uia.en).filter(k => k.startsWith('ws.uia.a3_'));
  eq(a3.filter(k => TR.slots(uia.en[k]).join() !== TR.slots(uia.id[k]).join()), [], 'en and id carry the same {slots} (' + a3.length + ' strings)');
});

await t('A-03 CSV round trip for offline review: export, edit, import, status of each locale', () => {
  const tables = { en: { 'ws.a.x': 'Hello {n}', 'ws.a.y': '=Sum, "q"\nline', 'ws.a.z': 'Zed' }, es: { 'ws.a.x': 'Hola {n}', 'ws.a.y': '=Suma, "c"\nlinea', 'ws.a.z': 'Zed' } };
  const rows = TR.reviewRows('es', tables, {}), csv = TR.reviewCsv('es', rows);
  ok(csv.startsWith('\uFEFFlocale,key,english,text,status,note\r\n'), 'the CSV opens in Excel as UTF-8 (BOM) with the six columns');
  ok(/"'=Sum/.test(csv) && !/"=Sum/.test(csv), 'a text that starts with = is guarded against spreadsheet formulas');
  eq(TR.parseCsv(csv)[2].slice(2, 4), ['=Sum, "q"\nline', '=Suma, "c"\nlinea'], 'commas, quotes and line breaks in a cell survive the round trip, the guard is removed');
  eq(TR.parseCsv(TR.toCsv([['k', "'=x", "'plain", '=y']]))[0], ['k', "'=x", "'plain", '=y'], 'a text that already starts with an apostrophe before = survives the guard');
  const same = TR.applyReviewCsv('es', rows, {}, csv);
  eq([same.applied, same.skipped.length, Object.keys(same.decisions).length], [3, 0, 0], 'an untouched export imports as no decisions (all still Draft)');
  const edited = csv.replace('Hola {n},draft', 'Hola {n},accepted').replace('Zed,Zed,draft', 'Zed,Zeta,edited').replace('linea",draft,', 'linea",flagged,Check this');
  const r = TR.applyReviewCsv('es', rows, {}, edited);
  eq(r.decisions, { 'ws.a.x': { s: 'accepted' }, 'ws.a.y': { s: 'flagged', note: 'Check this' }, 'ws.a.z': { s: 'edited', text: 'Zeta', was: 'Zed' } }, 'accepted, edited and flagged rows become decisions');
  const bad = TR.applyReviewCsv('es', rows, {}, 'locale,key,text,status\nes,ws.a.x,Hola,edited\nfr,ws.a.x,Hi,accepted\nes,nope,x,accepted\nes,ws.a.z,x,bogus');
  eq(bad.skipped.map(k => k.reason), ['slots', 'locale', 'key', 'status'], 'a broken placeholder, another locale, an unknown key and a bad status are skipped with their reason');
  eq(bad.skipped[0].line, 2, 'the skipped row names its line');
  eq(TR.applyReviewCsv('es', rows, {}, 'a,b\n1,2').error, 'columns', 'a file without the key and status columns is refused');
  eq(TR.applyReviewCsv('es', rows, { 'ws.a.x': { s: 'accepted' } }, 'key,status\nws.a.x,draft').decisions, {}, 'draft in the file reopens a decision');
  const done = { 'ws.a.x': { s: 'accepted' }, 'ws.a.y': { s: 'accepted' }, 'ws.a.z': { s: 'accepted' } };
  const st = TR.parseCsv(TR.statusCsv(tables, { es: done }, ['es']));
  eq(st[0], ['locale', 'name', 'status', 'accepted', 'edited', 'draft', 'flagged', 'total'], 'the status file has one header');
  const es = st.find(x => x[0] === 'es');
  eq(es && [es[2], es[3], es[7]], ['reviewed', '3', '3'], 'a finished, signed locale reads reviewed with its counts');
  ok(st.filter(x => x[0] !== 'locale' && x[0] !== 'es').every(x => x[2] === 'draft'), 'every other draft locale reads draft');
  const on = TR.applyStatusCsv(tables, { es: done }, [], 'locale,status\nes,reviewed\nfr,reviewed\nxx,draft\nes,maybe');
  eq([on.signed, on.applied, on.skipped.map(k => k.reason)], [['es'], 1, ['open', 'locale', 'status']], 'reviewed holds only for a finished review; an open one, an unknown locale and a bad status are skipped');
  eq(TR.applyStatusCsv(tables, { es: done }, ['es'], 'locale,status\nes,draft').signed, [], 'draft in the status file reopens the locale');
  eq(TR.applyStatusCsv(tables, {}, [], 'x\ny').error, 'columns', 'a file without locale and status is refused');
});

// ---------------------------------------------------------------- A-04
await t('A-04 import from text (F4): lines, separators, checks, one copy of the project', () => {
  const p0 = E.buildConstruction(), n0 = p0.activities.length, ctx = { E };
  eq(IT.splitLines('a\tb\tc\r\n\r\n1\t2\t3\n', 'tab').map(l => [l.line, l.cells]), [[1, ['a', 'b', 'c']], [3, ['1', '2', '3']]], 'blank lines are dropped, the line number is the line of the pasted text');
  eq(IT.splitLines('ID;Name;Dur\nA;b;3', 'semicolon', true).map(l => l.cells), [['A', 'b', '3']], 'the header line is skipped');
  eq(IT.splitLines('x, y ,3', 'comma')[0].cells, ['x', 'y', '3'], 'cells are trimmed');
  eq(IT.splitLines('', 'tab'), [], 'nothing pasted, no lines');

  const txt = '1.7.1\tAbutment A backfill\t6\n1.7.2\tAbutment B backfill\t6\n1.8.1\tSurfacing\tx\n';
  const r = IT.parseImport(p0, txt, { ctx });
  eq([r.ready, r.total, r.rows.map(x => x.ok)], [2, 3, [true, true, false]], 'two of three lines are ready');
  ok(/whole number of working days/.test(r.rows[2].error), 'a bad duration says why, with the same words as a typed cell: ' + r.rows[2].error);
  eq(p0.activities.length, n0, 'the project that was checked is not changed');
  eq(r.project.activities.slice(n0).map(a => [a.id, a.name, a.dur, a.preds.length]), [['1.7.1', 'Abutment A backfill', 6, 0], ['1.7.2', 'Abutment B backfill', 6, 0]], 'only the ready lines are added, at the end, without links');
  ok(E.solveCPM(r.project).ok !== false, 'the project with the new activities still solves');

  const d = IT.parseImport(p0, p0.activities[0].id + '\tDup\t2\nZ1\tOne\t1\nZ1\tTwo\t2\n\tNo id\t1\nZ2\t\t3\nZ3\tDefault duration\t\n', { ctx });
  eq(d.rows.map(x => x.ok), [false, true, false, false, false, true], 'existing id, repeated id, empty id and empty name are refused; an empty duration is allowed');
  eq(d.rows.map(x => x.error).filter(Boolean), ['ID already exists in the project', 'ID repeats line 2', 'ID is empty', 'A name is required'], 'each refusal has its own reason');
  eq(d.project.activities.find(a => a.id === 'Z3').dur, 5, 'an empty duration takes the project default (5 days)');
  eq(IT.parseImport({ ...p0, defaultDur: 7 }, 'Q1\tN\t\n', { ctx }).project.activities.pop().dur, 7, 'the project default duration is used when it is set');
  const big = IT.parseImport(p0, Array.from({ length: IT.MAX_LINES + 1 }, (_, i) => 'B' + i + '\tn\t1').join('\n'), { ctx });
  ok(big.tooMany && big.ready === 0 && big.rows.length === 0 && big.project.activities.length === n0, 'more than ' + IT.MAX_LINES + ' lines: nothing is read');
  const sc = IT.parseImport(p0, 'ID;Name;Dur\nS1;Semi;4', { sep: 'semicolon', header: true, ctx });
  eq([sc.ready, sc.project.activities.pop().dur], [1, 4], 'semicolon separator with a header line');
  const t0 = Date.now();
  ok(IT.parseImport(p0, Array.from({ length: 240 }, (_, i) => 'P' + i + '\tAct ' + i + '\t' + (i % 9)).join('\n'), { ctx }).ready === 240 && Date.now() - t0 < 5000, '240 lines are read in ' + (Date.now() - t0) + ' ms');
});

await t('A-04 the hotkey sheet: F4 built, Alt+X an owner option, Shift+Alt+1 stays not applicable', () => {
  const cmds = C.buildCommands({ app: {}, features: [], views: [], role: 'planner' }), byId = new Map(cmds.map(c => [c.id, c]));
  const row = (km, n) => C.sheetRows(cmds, km).find(r => r.n === n);
  ok(byId.get('import-text').run && byId.get('import-text').keys.join() === 'F4' && !byId.get('import-text').reason, 'F4 is the import-text command with a handler');
  ok(K.canon('F4') === 'F4' && !K.isBrowserKey('F4') && !K.isShellKey('F4') && !K.isBrowserKey('Alt+X') && !K.isShellKey('Alt+X'), 'F4 and Alt+X are neither browser nor shell keys (ASSUMED check in the mock)');
  eq([row(null, 5).status, row(null, 5).ours], ['built', 'F4'], 'row 5: built, bound to F4');
  eq([row(null, 48).status, row(null, 38).status], ['na', 'na'], 'Alt+X and Shift+Alt+1 are not applicable by default');
  eq([K.formatCombo('Alt+Shift+1'), K.formatCombo('Ctrl+Alt+Shift+Q'), K.formatCombo('Alt+Shift+1', 'mac')], ['Shift+Alt+1', 'Ctrl+Shift+Alt+Q', 'Shift+Opt+1'], 'A-04: the shift key shows before alt, as Spider writes Shift+Alt+1');
  ok(row(null, 48).reason && row(null, 38).reason, 'both keep a reason');
  const cov = C.coverage(cmds);
  eq(cov.unavailable, 2, 'two commands are not available (exit, level for selected phases)');
  eq(K.duplicateBindings(cmds, null).map(x => x.combo), [], 'no default key is bound twice with F4 added');

  const km = K.createKeymap(null);
  eq(C.closeBinding(cmds, km, {}), { on: false, conflict: null }, 'Alt+X is free by default, the option is off');
  eq(row(km, 48).status, 'na', 'while off the row stays not applicable');
  km.set('close-project', ['Alt+X']);
  eq(C.closeBinding(cmds, km, {}).on, true, 'bound: the option is on');
  const alt = row(km, 48);
  eq([alt.status, alt.alt, alt.reason === uia.en['ws.uia.a4_alt_x']], ['alt', 'Alt+X', true], 'bound: row 48 becomes an Alternative with the Alt+X key and its reason');
  ok(!K.duplicateBindings(cmds, km).length, 'the binding creates no duplicate');
  km.reset('close-project');
  eq(row(km, 48).status, 'na', 'Reset puts the row back to not applicable');
  eq(row(km, 38).status, 'na', 'Shift+Alt+1 is not touched by any option');

  eq(C.closeBinding(cmds, km, { id: 'Alt+X' }).conflict, { kind: 'lang', label: 'Bahasa Indonesia' }, 'an F50 language key on Alt+X blocks the binding and names the language');
  eq(C.closeBinding(cmds, km, { es: 'alt + x' }).conflict.label, 'Español', 'the F50 key is read the way F50 reads it');
  eq(C.closeBinding(cmds, km, { id: 'Alt+Shift+I' }).conflict, null, 'another F50 key does not block');
  const k2 = K.createKeymap(null); k2.set('undo', ['Alt+X']);
  eq(C.closeBinding(cmds, k2, {}).conflict, { kind: 'cmd', label: byId.get('undo').label }, 'a user key on another command blocks and names it');
  const k3 = K.createKeymap(null); k3.set('close-project', ['Alt+X']);
  eq(C.closeBinding(cmds, k3, { id: 'Alt+X' }).on, true, 'an existing binding reads as on');
  ok(byId.get('close-project').run && byId.get('close-project').keys.length === 0 && !byId.get('close-project').reason, 'Close project is a command with no default key');
  let closed = 0; byId.get('close-project').run({ wsCloseProject: () => { closed++; } });
  eq(closed, 1, 'Close project calls the app close (it asks to save first)');
  let opened = null; byId.get('import-text').run({ wsOpen: (id, props) => { opened = [id, props]; } });
  eq(opened, ['F16', { textOpen: true }], 'F4 opens the F16 Import from text dialog (I-03)');
  ok(C.stateOf(byId.get('import-text'), { project: null }).reason && C.stateOf(byId.get('import-text'), { project: {} }).ok, 'F4 needs a project; a viewer is not refused (Import is what is off)');
});

await t('A-04 hotkey scheme: Solvarium (default, today) / Spider; keys remappable, conflicts found', () => {
  const cmds = C.buildCommands({ app: {}, features: [], views: [], role: 'planner' }), byId = new Map(cmds.map(c => [c.id, c]));
  const row = (km, n) => C.sheetRows(cmds, km).find(r => r.n === n);
  const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  const km = K.createKeymap(store(), 'u');
  eq([km.scheme(), K.HOTKEY_SCHEMES], ['solvarium', ['solvarium', 'spider']], 'default scheme is Solvarium');
  eq([K.effectiveKeys(byId.get('close-project'), km), K.effectiveKeys(byId.get('wbs-level-sel-1'), km)], [[], []], 'Solvarium: Close project and the level-for-phase commands have no key (today)');
  eq(C.coverage(cmds).unavailable, 2, 'Solvarium: coverage unchanged (2 not available)');
  const base = JSON.stringify(C.sheetRows(cmds, km));
  km.setScheme('bogus'); eq(km.scheme(), 'solvarium', 'an unknown scheme is refused');
  km.setScheme('spider');
  eq(km.scheme(), 'spider', 'switch to Spider');
  eq(K.effectiveKeys(byId.get('close-project'), km), ['Alt+X'], 'Spider: Alt+X is Close project');
  eq([1, 5, 9].map(n => K.effectiveKeys(byId.get('wbs-level-sel-' + n), km)), [['Alt+Shift+1'], ['Alt+Shift+5'], ['Alt+Shift+9']], 'Spider: Shift+Alt+N is level N for the selected phase');
  eq([row(km, 48).status, row(km, 48).alt, row(km, 38).status, row(km, 38).cmds.length, row(km, 38).ours.includes('1')], ['alt', 'Alt+X', 'built', 9, true], 'Spider: row 48 an alternative, row 38 built with its nine commands');
  eq(K.duplicateBindings(cmds, km).map(x => x.combo), [], 'Spider: no duplicate default binding');
  eq(K.bindingIndex(cmds, km).get('Alt+Shift+1').map(c => c.id), ['wbs-level-sel-1'], 'Spider: the key reaches exactly one command (the not-available placeholder holds none)');
  eq(C.closeBinding(cmds, km, {}).on, true, 'Spider: the Alt+X option reads as on');
  eq(K.conflictsFor('Alt+X', 'undo', cmds, km).commands.map(c => c.id), ['close-project'], 'Spider: binding Alt+X elsewhere reports the conflict');
  km.set('wbs-level-sel-1', ['Ctrl+Alt+Shift+Q']);
  eq([K.effectiveKeys(byId.get('wbs-level-sel-1'), km), row(km, 38).ours.includes('Q')], [['Ctrl+Alt+Shift+Q'], true], 'a remap wins over the scheme key');
  km.set('close-project', []);
  eq([K.effectiveKeys(byId.get('close-project'), km), row(km, 48).status, C.closeBinding(cmds, km, {}).on], [[], 'na', false], 'clearing the key wins over the scheme key');
  km.reset('close-project'); eq(K.effectiveKeys(byId.get('close-project'), km), ['Alt+X'], 'Reset brings the scheme default back');
  const run = []; byId.get('wbs-level-sel-3').run({ setState() {}, gtCollapseCmd: (c) => run.push(c) });
  eq(run, [{ level: 3, selected: true }], 'the command is the F39 per-phase level command');
  const saved = JSON.parse(km.exportJson()); eq(saved.scheme, 'spider', 'the export carries the scheme');
  const st = store(), a = K.createKeymap(st, 'u'); a.setScheme('spider');
  eq(K.createKeymap(st, 'u').scheme(), 'spider', 'the scheme survives a reload');
  const b = K.createKeymap(store(), 'u'); b.importJson(km.exportJson()); eq(b.scheme(), 'spider', 'import restores the scheme');
  km.setScheme('solvarium'); km.reset();
  eq(JSON.stringify(C.sheetRows(cmds, km)), base, 'back to Solvarium: the sheet is byte-identical to the default');
  eq(JSON.parse(km.exportJson()).scheme, undefined, 'the default export carries no scheme key');
  b.importJson(km.exportJson()); eq(b.scheme(), 'solvarium', 'importing a Solvarium export puts a Spider keymap back to Solvarium');
  ok(byId.get('wbs-level-sel-3').onlyTab === 'gantt', 'the per-phase level keys work on the Gantt only (the dispatcher leaves Shift+Alt+1..7 to the header groups elsewhere)');
});

await t('A-04 the dialog and the sheet are wired and their strings exist in en and id', () => {
  const win = read('../src/workspace/windows/F13Window.jsx'), txt = read('../src/workspace/windows/F13Text.jsx'), f28 = read('../src/workspace/windows/F28Window.jsx');
  for (const [re, m] of [[/F13Text/, 'F13 mounts the text tab'], [/\['text', api\.t\('ws\.uia\.a4_tab'\)\]/, 'F13 lists the tab'], [/tab === 'text'/, 'F13 renders it']]) ok(re.test(win), m);
  for (const [re, m] of [[/api\.commit\(res\.project/, 'import is one commit, one undo step'], [/api\.role\(\) === 'viewer'/, 'a viewer cannot import'], [/role="alert"/, 'refused lines are an alert'], [/role="status"/, 'the ready count is a live status'], [/aria-describedby=\{why/, 'the Import button names its reason'], [/aria-hidden="true">✕/, 'the icon is hidden from the reader, the reason is text']]) ok(re.test(txt), m);
  for (const [re, m] of [[/closeBinding\(cmds, km, f50\)/, 'the option reads the F50 language keys'], [/km\.set\('close-project', \[CLOSE_KEY\]\)/, 'Bind writes a keymap binding'], [/disabled=\{!!cf\}/, 'Bind is off while a key conflict exists'], [/role="alert" id="f28-x-why"/, 'the conflict is an alert']]) ok(re.test(f28), m);
  const used = new Set([...(txt.matchAll(/'(a4_[a-z0-9_]+)'/g)), ...f28.matchAll(/ws.uia.(a4_[a-z0-9_]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('_')));
  used.add('a4_tab'); // used by F13Window
  for (const k of ['a4_sep_tab', 'a4_sep_semicolon', 'a4_sep_comma', 'a4_cf_lang', 'a4_cf_shell', 'a4_cf_browser', 'a4_cf_cmd', 'a4_alt_x', 'a4_scheme_solvarium', 'a4_scheme_spider', 'a4_pal_note', 'a4_pal_open', 'a4_map_note', 'a4_map_open']) used.add(k); // the F28 Launch tabs build these keys
  eq([...used].filter(k => !uia.en['ws.uia.' + k] || !uia.id['ws.uia.' + k]), [], 'every a4 string used exists in en and id (' + used.size + ')');
  const a4 = Object.keys(uia.en).filter(k => k.startsWith('ws.uia.a4_'));
  eq(a4.filter(k => TR.slots(uia.en[k]).join() !== TR.slots(uia.id[k]).join()), [], 'en and id carry the same {slots} (' + a4.length + ' strings)');
  eq(a4.filter(k => !used.has(k.slice('ws.uia.'.length))), [], 'no a4 string is unused');
});

// ---------------------------------------------------------------- A-05
await t('A-05 Help menu entries and the Help pages data', async () => {
  const { loadFeatures } = await import('./lib-workspace.mjs');
  const MB = await import('../src/workspace/logic/menuBar.js');
  const HP = await import('../src/workspace/logic/helpPages.js');
  const feats = new Map((await loadFeatures()).map(x => [x.d.id, x.d]));
  const mk = (reg, role = 'viewer') => ({ t: I.tr, features: reg, nameOf: id => (reg.get(id) || {}).name || id, role, canUndo: false, canRedo: false, windows: [], panels: {}, tab: 'gantt' });
  const help = (reg, role) => MB.buildMenuBar(mk(reg, role)).find(g => g.id === 'help').items;
  const items = help(feats);
  eq(items.map(i => i.key).slice(0, 8), ['hp:howto', 'hp:learn', 'hp:glossary', 'help', 'hk', 'hp:api', 'hp:news', 'hp:support'], 'How-to Center, Practice Lessons, Planner Glossary, Help, then the four entries, in order');
  eq(items.map(i => i.label).slice(4, 8), ['Hotkeys', 'API description', "What's new", 'Support'], 'the four labels');
  eq(items.slice(8).map(i => i.act.id), ['F102', 'F174', 'F27', 'F38', 'F42', 'F28', 'F29'], "the What's new tour (F102, w7-tour), Community (F174, COM-002) and the five entries that were there, in order");
  eq(items.find(i => i.key === 'hk').act, { do: 'open', id: 'F28', props: { tab: 'keys' } }, 'Hotkeys opens F28 on its Hotkeys tab');
  eq(['api', 'news', 'support'].map(p => items.find(i => i.key === 'hp:' + p).act), ['api', 'news', 'support'].map(page => ({ do: 'open', id: 'F92', props: { page } })), 'the other three open F92 on their page');
  ok(items.slice(0, 8).every(i => !i.disabled), 'Help is open to the viewer role: no entry is off');
  I.setLocale('id'); eq(help(feats).map(i => i.label).slice(4, 8), ['Pintasan', 'Deskripsi API', 'Yang baru', 'Dukungan'], 'the labels follow the language'); I.setLocale('en');
  const noF30 = new Map([...feats].filter(([k]) => k !== 'F30')), api = help(noF30).find(i => i.key === 'hp:api');
  ok(api.disabled && /not available/i.test(api.reason) && !help(noF30).find(i => i.key === 'hp:news').disabled, 'API description is off with a reason when F30 is not registered; the others stay on');
  const noF92 = help(new Map([...feats].filter(([k]) => k !== 'F92')));
  ok(['hp:api', 'hp:news', 'hp:support'].every(k => noF92.find(i => i.key === k).disabled), 'without the Help pages window the three entries are off with a reason');
  ok(noF92.find(i => i.key === 'hk') && !noF92.find(i => i.key === 'hk').disabled, 'Hotkeys does not need it');

  const f92 = feats.get('F92');
  ok(f92 && f92.category === 'help' && f92.minRole === 'viewer', 'F92 is registered in the help category, open to the viewer');
  eq(HP.PAGES, ['hotkeys', 'api', 'news', 'support'], 'four pages'); eq([HP.pageOf('news'), HP.pageOf('zzz'), HP.pageOf(undefined)], ['news', 'hotkeys', 'hotkeys'], 'an unknown page falls back to Hotkeys');
  const cmds = C.buildCommands({ app: {}, features: [], views: [], role: 'planner' }), byId = new Map(cmds.map(c => [c.id, c]));
  for (const r of HP.HOTKEYS) r.cmds.forEach((c, i) => ok(((byId.get(c) || { keys: [] }).keys).some(x => K.sameCombo(x, r.keys[i])), 'short list: ' + r.keys[i] + ' is a default key of ' + c));
  ok(/k === 'y'/.test(read('../src/state/history.js')), 'short list: Ctrl+Y (redo) is handled by the history keydown');
  eq(HP.apiRows(id => id !== 'F70').map(r => [r.win, r.ok]), [['F30', true], ['F70', false], ['F38', true]], 'API rows: each links to its window and goes off when it is missing');
  eq(HP.apiRows(() => true)[2].props, { section: 'schema' }, 'the schema row opens the Documentation hub on the schema');
  eq(HP.topSection(read('../../CHANGELOG.md')), 'Unreleased', 'the highlights read the first changelog section');
  eq([HP.highlightsFor('Unreleased').length, HP.highlightsFor('9.9').length, HP.topSection('')], [3, 0, ''], 'three highlights now; a section with none shows the empty state');
  const d = HP.diagnostics({ version: '1.2', locale: 'en', project: 'Bridge', activities: 36, mode: 'single file' });
  eq([d.proj, d.short], ['Bridge, 36 activities', 'version 1.2, locale en, project Bridge'], 'diagnostics: project line and the hand-copy text');
  ok(d.text.split('\n').length === 4 && /project Bridge, 36 activities/.test(d.text), 'the clipboard text has four lines');
  ok(/project none open/.test(HP.diagnostics({ version: '1', locale: 'en', project: '', activities: 0, mode: 'x' }).text), 'no project: the line says so');
  eq([HP.modeOf('file:'), HP.modeOf('https:')], ['single', 'web'], 'a file page is the single-file build');
  eq([HP.supportLink('', 'x'), /^mailto:a@b\.co\?subject=.*&body=x%0Ay$/.test(HP.supportLink('a@b.co', 'x\ny'))], [null, true], 'Contact support stays off until an address is set (none is built in)');
  eq(['a@b.co', 'first.last+tag@mail.example.com'].map(HP.validAddress), [true, true], 'a plain address is valid');
  eq(['', 'a', 'a@b', 'a@b.c', 'a b@c.de', 'a@b.com?bcc=x@y.zz', 'a@b.com&cc=x', '<a@b.com>', 'a@@b.com', 'a'.repeat(250) + '@b.com', null, 5].map(HP.validAddress), Array(12).fill(false), 'anything that could add a header or is not an address is refused');
  eq(HP.supportLink('a@b.com?bcc=x@y.zz', 'x'), null, 'a link is never built from an address that fails the check');
  eq(HP.SUPPORT_PREF, 'support', 'the address lives in the F29 pref "support"');
});

await t('A-05 the window is wired and its strings exist in en and id', () => {
  const win = read('../src/workspace/windows/F92Window.jsx'), f28 = read('../src/workspace/windows/F28Window.jsx'), menu = read('../src/workspace/logic/menuBar.js');
  for (const [re, m] of [[/role="alert"/, 'a blocked clipboard is an alert'], [/role="status"/, 'a copy is announced'], [/aria-describedby="f92-contact-why"/, 'the off Contact button names its reason'], [/copyText\(d\.text\)/, 'the copy goes to the clipboard only'], [/wsOpen\('F28', \{ tab: 'keys' \}\)/, 'the short list links to F28'], [/useEffect\(\(\) => \{ setPage\(want\)/, 'opening again from the menu changes the page']]) ok(re.test(win), m);
  ok((win.match(/fetch\(/g) || []).length === 1 && /fetch\('\/api\/openapi\.json'\)/.test(win) && !/XMLHttpRequest|sendBeacon|method:|body:/.test(win), 'nothing is sent from the page: the one request is a plain GET of /api/openapi.json, behind the toggle');
  ok(/usePref\(api, 'F92', 'live', false\)/.test(win) && /if \(!live\) \{ setEps\(built\)/.test(win), 'the live read is a toggle, off by default');
  ok(/useEffect\(\(\) => \{ if \(wantTab\) setTab\(wantTab\)/.test(f28), 'F28 follows the tab it is asked for while open');
  ok(/'F92'/.test(menu), 'the menu opens F92');
  ok(/data-testid="f92-api-loading"/.test(win) && /w3-skel/.test(win) && /setLoading\(true\)/.test(win), 'the live read shows the loading strip with two skeleton bars');
  const used = new Set();
  for (const m of win.matchAll(/ws\.uia\.(a5_[a-z0-9_]+)'/g)) used.add(m[1]);
  for (const m of read('../src/workspace/windows/F29Window.jsx').matchAll(/ws\.uia\.(a5_[a-z0-9_]+)'/g)) used.add(m[1]);   // the support address setting lives in F29 > About
  for (const k of ['a5_api_src_built', 'a5_api_src_live', 'a5_api_src_failed', 'a5_api_st_implemented', 'a5_api_st_stub', 'a5_api_st_unsupported', 'a5_su_saved', 'a5_su_cleared', 'a5_su_bad']) used.add(k);   // built from a variable
  for (const k of ['a5_hk_cpm', 'a5_hk_rsc', 'a5_hk_costs', 'a5_hk_undo', 'a5_hk_next', 'a5_hk_palette', 'a5_api_cli_s', 'a5_api_cli_f', 'a5_api_cmd_s', 'a5_api_cmd_f', 'a5_api_schema_s', 'a5_api_schema_f', 'a5_mode_single', 'a5_mode_web', 'a5_wn_window_t', 'a5_wn_window_d', 'a5_wn_print_t', 'a5_wn_print_d', 'a5_wn_hotkeys_t', 'a5_wn_hotkeys_d']) used.add(k);
  eq([...used].filter(k => !k.endsWith('_')).filter(k => !uia.en['ws.uia.' + k] || !uia.id['ws.uia.' + k]), [], 'every a5 string used exists in en and id (' + used.size + ')');
  const a5 = Object.keys(uia.en).filter(k => k.startsWith('ws.uia.a5_'));
  eq(a5.filter(k => TR.slots(uia.en[k]).join() !== TR.slots(uia.id[k]).join()), [], 'en and id carry the same {slots} (' + a5.length + ' strings)');
  eq(a5.filter(k => !used.has(k.slice('ws.uia.'.length))), [], 'no a5 string is unused');
  eq(['ws.uiam.hotkeys', 'ws.uiam.api', 'ws.uiam.news', 'ws.uiam.support'].filter(k => I.tr(k) === k), [], 'the four menu labels resolve in the bundled shell table');
});

await t('A-05 the API description is generated from the OpenAPI document and the command registry', () => {
  const doc = HA.openApi(HA.ROUTES, { version: '1' }), eps = AD.endpointsOf(doc), cmds = CR.registry();
  eq(eps.length, HA.ROUTES.length, 'one endpoint per route of the API (' + eps.length + ')');
  eq(eps.map(e => e.method + ' ' + e.path.replace(/\{(\w+)\}/g, ':$1')).sort(), HA.ROUTES.map(r => r.method + ' ' + r.path).sort(), 'every route is listed once, with its own method and path');
  const sorted = eps.map(e => e.path); eq(sorted, [...sorted].sort(), 'endpoints are in path order');
  const r0 = HA.ROUTES.find(r => r.path === '/api/auth/login'), e0 = eps.find(e => e.path === '/api/auth/login');
  eq([e0.method, e0.summary, e0.tag, e0.auth, e0.codes], [r0.method, r0.summary, r0.tag, r0.auth, r0.codes.map(String)], 'summary, group, access and status codes come through');
  eq([AD.endpointsOf(null), AD.endpointsOf({}), AD.endpointsOf({ paths: 5 }), AD.endpointsOf({ paths: { '/x': null, '/y': { get: 3 } } })], [[], [], [], []], 'anything that is not an OpenAPI paths object gives an empty list, not an error');
  eq(AD.filterEndpoints(eps, { tag: 'auth' }).every(e => e.tag === 'auth') && AD.filterEndpoints(eps, { q: 'LOGIN' }).length >= 1, true, 'filters: by group and by text (case-free)');
  eq(AD.tagsOf(eps).join(), [...new Set(HA.ROUTES.map(r => r.tag))].sort().join(), 'the groups are those of the routes');
  const g = AD.commandGroups(cmds);
  eq(g.reduce((a, x) => a + x.n, 0), cmds.length, 'the command groups add up to the whole registry (' + cmds.length + ' commands in ' + g.length + ' groups)');
  ok(g.every(x => x.implemented <= x.n && x.label), 'each group has a label and a count of the commands that run');
  const one = AD.filterCommands(cmds, { q: 'projcalcsched' });
  ok(one.length >= 1 && one.every(c => /PROJCALCSCHED/.test(c.name + c.signature)), 'command search by name');
  eq(AD.filterCommands(cmds, { group: g[0].id }).length, g[0].n, 'command filter by group');
  const md = AD.apiMarkdown(eps, cmds, { title: 'T', source: 'S' });
  ok(md.startsWith('# T\n\nS\n') && md.includes('## HTTP endpoints (' + eps.length + ')') && md.includes('## Script commands (' + cmds.length + ')') && md.includes('`/api/auth/login`'), 'the Markdown carries both lists with their counts');
  eq(md.split('\n').filter(l => /^\| (`|[A-Z]+ \|)/.test(l)).length, eps.length + cmds.length, 'one table row per endpoint and per command');
  ok(!/\n\| [^|]*\n[^|]/.test(AD.apiMarkdown([{ method: 'GET', path: '/a', summary: 'x | y\nz', tag: '', auth: '', role: '', codes: [] }], [])), 'a pipe or a line break in a cell does not break the table');
});

// ---------------------------------------------------------------- fin-a11y A-01 residue
await t('A-01 the Gantt table text colours: every legacy hex reads AA on the table fill and on the selected row, in any theme (a token)', () => {
  const light = tok(rootOf(), 'card-2'), panel = tok(rootOf(), 'panel');
  const legacy = ['#8A8264', '#9A9A92', '#B3A88C', '#D9482B', '#B4451F'];
  ok(typeof AY.aaInk === 'function', 'aaInk exists');
  for (const c of legacy) {
    const out = AY.aaInk(c), m = /^var\(--([a-z-]+)\)$/.exec(out);
    ok(!!m, c + ' -> ' + out + ' (a theme token, not a hex)');
    if (m) ok(AY.ratio(tok(rootOf(), m[1]), panel) >= 4.5 && AY.ratio(tok(rootOf(), m[1]), light) >= 4.5, c + ' -> ' + m[1] + ' is AA on panel and on the selected row');
  }
  eq(AY.aaInk('#3E4B41'), '#3E4B41', 'a colour that already passes is kept'); eq(AY.aaInk(undefined), undefined, 'undefined stays');
  const gt = read('../src/views/GanttTab.jsx');
  eq(['r.changeColor', 'r.idColor', 'r.nameColor', 'r.tfColor', 'cell ? cell.color', 'cell && cell.color'].filter(f => !gt.includes('aaInk(' + f)), [], 'the Gantt table cells route their text colour through aaInk');
});

console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
