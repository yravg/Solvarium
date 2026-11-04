// DFS step 1: the dashboard style table (src/dashboard/styles.js), the page / tile / template style fields, the dense floors (DFS-023)
// and the token check of Chart.jsx and board.css (DFS-021). Node, no browser.
// Usage: node scripts/test-dash-styles.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import * as S from '../src/dashboard/styles.js';
import * as D from '../src/dashboard/pageDetails.js';
import { normalizeDescription } from '../src/dashboard/describe.js';
import { boardsOf } from '../src/dashboard/board.js';
import { TEMPLATES, saveAsTemplate, exportTemplateFile, importTemplateFile, applyTemplate } from '../src/dashboard/templates.js';
import { sharePost } from '../src/dashboard/addins.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const UIUX = S.STYLE_IDS.filter(id => id !== 'classic');
const LOOKS = S.STYLE_IDS.flatMap(name => S.SKINS.flatMap(([skin]) => ['light', 'dark'].map(mode => ({ name, skin, mode }))));

const colour = S.colourOf, contrast = S.contrastOf; // the CSS colour resolver lives in styles.js (the renderer uses it too)

console.log('token table');
{
  eq(S.STYLE_IDS, ['classic', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6'], 'Classic plus the 12 uiux styles, in the uiux order');
  eq(S.SKINS.map(s => s[0]), ['sol', 'buds', 'tide', 'neutral', 'blu'], 'the Solvarium skin plus the 4 uiux skins');
  const keys = Object.keys(S.tokensOf(S.DEFAULT_STYLE)).sort();
  for (const k of ['--font', '--mono', '--line', '--line-strong', '--accent', '--ink', '--ink-dim', '--surface', '--canvas', '--row', '--gap', '--hd-h', '--pad', '--r', '--sh', '--lw', '--tick', '--c1', '--c8', '--mo-d'])
    ok(keys.includes(k), 'the table names ' + k);
  for (const L of LOOKS) {
    const t = S.tokensOf(L);
    ok(Object.keys(t).sort().join() === keys.join(), L.name + '/' + L.skin + '/' + L.mode + ': the same complete token set');
    ok(Object.values(t).every(v => typeof v === 'string' && v && !/undefined/.test(v)), L.name + '/' + L.skin + '/' + L.mode + ': no empty value');
    for (const k of ['--accent', '--surface', '--canvas', '--ink', '--ink-dim', '--line', '--c1', '--c2', '--c3', '--c4', '--c5', '--c6', '--c7', '--c8', '--band', '--g-c', '--tick-c']) colour(t[k], t); // every colour resolves
  }
  ok(S.tokensOf({ name: 'A1', mode: 'dark' })['--surface'] !== S.tokensOf({ name: 'A1' })['--surface'], 'dark has its own surface');
  ok(S.tokensOf({ name: 'A1', skin: 'buds' })['--accent'] === '#0E7A47', 'the buds skin accent (uiux brand.css)');
  ok(S.tokensOf({ name: 'A4' })['--font'] === 'var(--mono)', 'Console draws in the mono font');
  ok(S.tokensOf({ name: 'A3' })['--num-f'] === 'var(--serif)', 'Editorial numbers are serif');
  ok(S.tokensOf({ name: 'A2' })['--sh'] === 'none' && S.tokensOf({ name: 'A2' })['--fs'] === '13px', 'DFS-020: Ledger is 13 px with no shadow');
}

console.log('Classic (sol, light) is today');
{
  const t = S.tokensOf(S.DEFAULT_STYLE);
  eq(S.DEFAULT_STYLE, { name: 'classic', skin: 'sol', mode: 'light' }, 'the default look (lead decision, PRD 9 Q1 open)');
  eq([t['--accent'], t['--line'], t['--line-strong'], t['--surface'], t['--ink'], t['--muted']], ['#0A7473', '#EBEBEB', '#D4D4D4', '#fff', '#171717', '#636363'], 'today\'s page colours (styles.css :root, board.css)');
  eq([t['--c1'], t['--c2'], t['--c3'], t['--c4'], t['--c5'], t['--c6'], t['--c7'], t['--c8']], ['#0A7473', '#7FB9B7', '#1E3A8A', '#D97706', '#7C3AED', '#A3A3A3', '#16A34A', '#B4793A'], 'today\'s chart palette (Chart.jsx PAL)');
  eq([t['--g-c'], t['--tick-c'], t['--ch-ink'], t['--band'], t['--sd']], ['#E5E5E5', '#737373', '#262626', '#C9E2E0', '#DC2626'], 'today\'s chart ink (Chart.jsx C)');
  eq([t['--row'], t['--gap'], t['--hd-h'], t['--pad'], t['--r'], t['--bd'], t['--sh']], ['52px', '8px', '30px', '8px 10px', '6px', '1px solid var(--line-strong)', 'none'], 'today\'s density (board.css)');
  eq([t['--tick'], t['--tick-x'], t['--lg'], t['--bar-fs'], t['--bar-vfs'], t['--gauge-fs'], t['--lw']], ['9.5px', '8.5px', '9px', '10px', '9.5px', '17px', '2px'], 'today\'s chart text sizes and line width');
  eq(S.densityOf(S.DEFAULT_STYLE), { row: 52, gap: 8 }, 'the grid pitch stays 60 px');
}

console.log('normalizeStyle');
{
  eq(S.normalizeStyle(null), S.DEFAULT_STYLE, 'nothing -> the default');
  eq(S.normalizeStyle({ name: 'C3', skin: 'pink', mode: 'dim' }), S.DEFAULT_STYLE, 'unknown name, skin and mode fall back to Classic / Solvarium / light');
  eq(S.normalizeStyle({ name: 'B6', skin: 'tide', mode: 'dark', extra: 1 }), { name: 'B6', skin: 'tide', mode: 'dark' }, 'known values kept, extra keys dropped');
  eq(S.normalizeStyle('A2'), S.DEFAULT_STYLE, 'a bare string is not a look');
  eq(S.styleLabel('A2'), 'A2 Ledger', 'label'); eq(S.styleLabel('classic'), 'Classic', 'Classic label');
}

console.log('DFS-023 floors: text >= 11 px in the 12 uiux styles, contrast >= 4.5 : 1 in every look');
{
  const SIZES = ['--fs', '--hd-fs', '--num', '--lab', '--tbl-fs', '--xs', '--xxs', '--tick', '--tick-x', '--lg', '--bar-fs', '--bar-vfs', '--gauge-fs'];
  for (const L of LOOKS.filter(l => l.name !== 'classic')) {
    const t = S.tokensOf(L), small = SIZES.filter(k => !(parseFloat(t[k]) >= 11));
    ok(!small.length, L.name + '/' + L.skin + '/' + L.mode + ': no text under 11 px' + (small.length ? ' (' + small.map(k => k + ' ' + t[k]).join(', ') + ')' : ''));
  }
  const TEXT = [['--ink', '--surface'], ['--ink-dim', '--surface'], ['--tick-c', '--surface'], ['--ch-ink', '--surface'], ['--ink', '--canvas'], ['--ink-dim', '--canvas'],
    ['--ok-ink', '--surface'], ['--warn-ink', '--surface'], ['--danger-ink', '--surface'], ['--danger-ink', '--danger-soft'], ['--on-accent', '--accent'], ['--ink', '--sel'], ['--ink-2', '--track'], ['--tick-c', '--plot-bg'], ['--ink-dim', '--kbg']];
  let worst = 99;
  for (const L of LOOKS) {
    const t = S.tokensOf(L);
    for (const [fg, bg] of TEXT) { const c = contrast(t[fg], t[bg] === 'transparent' ? t['--surface'] : t[bg], t); worst = Math.min(worst, c); ok(c >= 4.5, L.name + '/' + L.skin + '/' + L.mode + ': ' + fg + ' on ' + bg + ' ' + c.toFixed(2) + ' : 1'); }
  }
  console.log('  lowest text contrast over ' + LOOKS.length + ' looks: ' + worst.toFixed(2) + ' : 1');
}

console.log('DFS-023 dense: tiles fully visible on a 1528 px screen (page body 652 px high, canvas F10), Executive summary repeated down the page');
{
  const exec = TEMPLATES.find(t => t.id === 'tpl-exec'), BODY = 652;
  const rows = Math.max(...exec.widgets.map(w => w.layout.y + w.layout.h));
  const visible = (look) => { const { row, gap } = S.densityOf(look), P = row + gap; let k = 0;
    for (let c = 0; c < 10; c++) for (const w of exec.widgets) if ((c * rows + w.layout.y + w.layout.h) * P - gap <= BODY) k++;
    return k; };
  const today = visible(S.DEFAULT_STYLE);
  for (const name of ['A2', 'B2']) { const d = visible({ name }); ok(d >= 1.5 * today, name + ' Ledger: ' + d + ' tiles vs ' + today + ' today = ' + (d / today).toFixed(2) + 'x (>= 1.5x)'); }
  eq(today, 8, 'today 8 tiles of the Executive summary fit (canvas F10 Before)');
}

console.log('style on tiles, pages and templates (DFS-020, DFS-024)');
{
  const d = (o) => normalizeDescription({ v: 1, id: 'a', form: 'histogram', query: { source: 'float' }, options: o });
  eq(d({ style: 'A4' }).value.options.style, 'A4', 'a tile override keeps a known style');
  ok(!('style' in d({ style: 'C3' }).value.options), 'an unknown tile style is dropped (the tile follows the page)');
  ok(!('style' in d({}).value.options), 'no override: follows the page');
  const W = { v: 1, id: 'w', form: 'kpi', query: { source: 'float' }, options: {}, layout: { x: 0, y: 0, w: 6, h: 2 } };
  const pg = (style) => boardsOf({ boards: { pages: [{ id: 'B1', title: 'X', widgets: [W], ...(style !== undefined ? { style } : {}) }] } }).pages[0];
  eq(pg({ name: 'A2', skin: 'blu', mode: 'dark' }).style, { name: 'A2', skin: 'blu', mode: 'dark' }, 'a stored page keeps its style');
  eq(pg({ name: 'C3' }).style, S.DEFAULT_STYLE, 'an unknown page style falls back to Classic');
  ok(!('style' in pg()), 'a page without a style keeps none (draws Classic)');

  const page = { id: 'B1', title: 'X', filters: { period: 'week' }, widgets: [{ ...W, options: { style: 'B6' } }], style: { name: 'A2', skin: 'tide', mode: 'dark' } };
  const t = saveAsTemplate(page, { name: 'Dense' });
  eq(t.style, page.style, 'Save as template keeps the page style');
  eq(t.widgets[0].options.style, 'B6', 'and the tile override');
  const back = importTemplateFile(exportTemplateFile(t));
  ok(back.ok, 'the template file reads back'); eq(back.value.style, page.style, 'the file keeps the style');
  eq(applyTemplate(back.value, { tasks: [] }, { es: [], ef: [] }).page.style, page.style, 'applying it on another project gives the same style');
  const bad = importTemplateFile(JSON.stringify({ ...JSON.parse(exportTemplateFile(t)), style: { name: 'C3', skin: 'tide' } }));
  eq(bad.value.style, { name: 'classic', skin: 'tide', mode: 'light' }, 'an imported unknown style falls back to Classic, the known skin kept');
  ok(!('style' in saveAsTemplate({ ...page, style: undefined }, { name: 'p' })), 'a page without a style makes a template without one');
  const sp = sharePost(page, { name: 'Dense', consent: true });
  ok(sp.ok && JSON.parse(sp.post.attachment.data).style.name === 'A2', 'the Showcase post carries the style name');
  ok(sp.post.attachment.style === 'A2 Ledger', 'and names it on the attachment');
}

console.log('DFS-021: Chart.jsx and board.css read variables');
{
  const chart = src('../src/dashboard/Chart.jsx');
  const lines = (re) => chart.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => re.test(l)).map(([i]) => i);
  eq(lines(/#[0-9a-fA-F]{3,8}\b/), [], 'no hex colour in Chart.jsx (lines listed)');
  eq(lines(/font-?size\s*[=:]\s*["'{]?\s*[\d.]/i), [], 'no fixed font size in Chart.jsx');
  eq(lines(/stroke-?width\s*[=:]\s*["'{]?\s*[\d.]/i), [], 'no fixed stroke width in Chart.jsx');
  eq(lines(/\brx\s*=\s*["'{]?\s*[\d.]/), [], 'no fixed corner radius in Chart.jsx');
  eq(lines(/\b(fill|stroke)\s*=\s*["'](?!none|transparent)[a-z#]/i), [], 'no fixed fill / stroke colour attribute in Chart.jsx');
  // DFS-030: the form drawings (src/dashboard/forms/*) follow the same rules
  for (const f of readdirSync(new URL('../src/dashboard/forms/', import.meta.url)).filter(x => /\.(jsx?|css)$/.test(x))) {
    const t = src('../src/dashboard/forms/' + f).split('\n'), at = (re) => t.map((l, i) => [i + 1, l]).filter(([, l]) => re.test(l)).map(([i]) => i);
    eq(at(/#[0-9a-fA-F]{3,8}\b/), [], 'no hex colour in forms/' + f);
    if (f.endsWith('.css')) { eq(at(/font-size:\s*[\d.]+px/), [], 'forms/' + f + ': every font size reads a token (an 11 px floor only inside max())'); continue; }
    eq(at(/font-?size\s*[=:]\s*["'{]?\s*[\d.]/i), [], 'no fixed font size in forms/' + f);
    eq(at(/stroke-?width\s*[=:]\s*["'{]?\s*[\d.]/i), [], 'no fixed stroke width in forms/' + f);
    eq(at(/\brx\s*=\s*["'{]?\s*[\d.]/), [], 'no fixed corner radius in forms/' + f);
    eq(at(/\b(fill|stroke)\s*=\s*["'](?!none|transparent)[a-z#]/i), [], 'no fixed fill / stroke colour attribute in forms/' + f);
  }
  // board.css: every tile, chart, KPI, stepper, table, editor, export and gallery rule reads tokens; hex stays only in today's gallery badges and
  // thumbnails for Classic on the Solvarium skin in light (Classic unchanged), the Present overlay (always dark), the viewer lock bar and the More popover
  const CLASSIC_TODAY = '.dshb[data-dstyle=classic][data-dskin=sol][data-dmode=light]';
  const css = src('../src/dashboard/board.css').split('\n'), keep = /dshb-present|dshb-pband|dshb-lock|dsh-more-pop \{/;
  const hex = css.map((l, i) => [i + 1, l]).filter(([, l]) => /#[0-9a-fA-F]{3,8}\b/.test(l) && !keep.test(l) && !l.startsWith(CLASSIC_TODAY)).map(([i]) => i);
  eq(hex, [], 'board.css: no hex outside the Classic-today gallery colours, Present and the lock bar (lines listed)');
  ok(css.filter(l => l.startsWith(CLASSIC_TODAY)).every(l => /\.srcb|\.mk/.test(l)), 'the Classic-today block holds only the gallery badges and thumbnails');
  ok(/\.dshb \.srcb \{[^}]*color-mix\(in srgb, var\(--src\)/.test(css.join('\n')) && /\.dshb-empty \.mk \{[^}]*var\(--accent\)/.test(css.join('\n')), 'every other look: badges and thumbnails mix the page tokens (style and mode)');
  ok(/grid-auto-rows:\s*var\(--row\)/.test(css.join('\n')) && /gap:\s*var\(--gap\)/.test(css.join('\n')), 'the grid pitch comes from the style');
  ok(/@media \(prefers-reduced-motion: no-preference\)[^\n]*--mo-d/.test(css.join('\n')), 'style transitions only without Reduce Motion');
}

console.log('page details (canvas F08): directions, the Console command line, the Poster headline, the Editorial findings');
{
  eq(S.STYLE_IDS.map(S.directionOf), [null, null, 'ledger', 'editorial', 'console', 'tactile', 'poster', null, 'ledger', 'editorial', 'console', 'tactile', 'poster'], 'one direction per style, A and B alike');
  eq(S.STYLE_IDS.filter(S.groupB), ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'], 'group B = the affectUI layout');
  const O = { wbs: ['Groundworks & foundations', 'Superstructure'], phase: ['Build'], responsible: [{ value: 'r1', label: 'Site team' }] };
  eq(D.parseCommand('filter wbs=ground period=Month', O), { kind: 'filter', patch: { wbs: 'Groundworks & foundations', period: 'month' } }, 'filter: a prefix names the option, any case');
  eq(D.parseCommand('filter resp="site team" phase=all', O), { kind: 'filter', patch: { responsible: 'r1', phase: 'All' } }, 'filter: a quoted label, resp = responsible, All');
  eq(D.parseCommand('filter clear', O).patch, { wbs: 'All', phase: 'All', responsible: 'All' }, 'filter clear');
  eq(D.parseCommand('filter colour=red', O), { kind: 'error', key: 'cmd_bad_field', slots: { f: 'colour' } }, 'an unknown field is named');
  eq(D.parseCommand('filter wbs=roof', O), { kind: 'error', key: 'cmd_bad_value', slots: { f: 'wbs', v: 'roof' } }, 'an unknown value is named');
  eq(D.parseCommand('style b6 dark tide', O), { kind: 'style', patch: { name: 'B6', mode: 'dark', skin: 'tide' } }, 'style: name, mode and skin in one line');
  eq(D.parseCommand('style C3', O), { kind: 'error', key: 'cmd_bad_style', slots: { v: 'C3' } }, 'style: an unknown style is refused, nothing changes');
  eq(D.parseCommand('export PNG', O), { kind: 'export', fmt: 'png' }, 'export png');
  eq(D.parseCommand('export gif', O).key, 'cmd_export_use', 'export: only the five formats');
  eq([D.parseCommand('help').kind, D.parseCommand(' ').kind, D.parseCommand('edit').kind, D.parseCommand('rm -rf /').key], ['help', 'none', 'edit', 'cmd_unknown'], 'help, empty, edit, unknown');
  ok(D.parseCommand('x'.repeat(5000)).slots.c.length <= 24, 'a long line is cut, never echoed whole');
  eq(D.filterCommand({ wbs: 'All', phase: 'All', responsible: 'All', period: 'week' }), 'filter wbs=All phase=All resp=All period=week', 'the placeholder is the current filter');
  const order = [{ id: 'k', form: 'kpi', title: 'KPIs', options: { thresholds: [{ at: 0.95, below: 'amber' }] } }, { id: 'n', form: 'notes', title: 'Notes', options: {} }, { id: 'h', form: 'ranked', title: 'Float', options: {} }, { id: 's', form: 'banana', title: 'Banana', options: {} }];
  const res = { k: { series: [{ name: 'CPI', pts: [{ t: 0, v: 1.02 }] }, { name: 'SPI', pts: [{ t: 0, v: 0.94 }] }] }, n: { series: [], text: 'Finish holds at 20-Nov. Piling is late.' },
    h: { series: [{ name: 'd', pts: [{ t: 0, v: 3, label: 'Envelope' }, { t: 1, v: 9, label: 'Groundworks' }] }] }, s: { series: [{ name: 'Early', pts: [{ t: 0, v: 5 }, { t: 1, v: 241 }] }, { name: 'Late', pts: [{ t: 1, v: 200 }] }] } };
  const hl = D.headlineOf(order, res);
  ok(hl.name === 'SPI' && hl.v === 0.94 && hl.rag === 'amber', 'Poster hero: the KPI that needs attention (SPI amber), not the first (' + JSON.stringify({ n: hl.name, v: hl.v }) + ')');
  eq(D.headlineOf(order.slice(1), res), null, 'no KPI tile: no hero');
  eq(D.findingsOf(order, res).map(f => [f.label, f.v ?? f.text]), [['SPI', 0.94], ['Notes', 'Finish holds at 20-Nov.'], ['Float: Groundworks', 9], ['Banana · Early', 241]], 'Editorial findings: one per tile in reading order (the KPI tile: its value that needs attention)');
  eq(D.findingsOf(order, res, 2).length, 2, 'at most max findings');
  eq([1, 4, 5, 9, 14].map(D.roman), ['i', 'iv', 'v', 'ix', 'xiv'], 'roman numerals');
  eq([D.slugOf('Executive project summary'), D.slugOf(''), D.slugOf('Überblick 2')], ['executive', 'page', 'berblick'], 'Console path: the first word');
}

console.log('DFS step 1 notice: an unknown style is named, the page falls back to Classic');
{
  eq([S.unknownStyle({ name: 'C3' }), S.unknownStyle({ name: 'A2' }), S.unknownStyle(null), S.unknownStyle({ name: '<b>x</b>' })], ['C3', null, null, 'bxb'], 'unknownStyle: the asked name, cleaned');
  const W = { v: 1, id: 'w', form: 'kpi', query: { source: 'float' }, options: {}, layout: { x: 0, y: 0, w: 6, h: 2 } };
  const pg = (p) => boardsOf({ boards: { pages: [{ id: 'P', title: 'X', widgets: [W], ...p }] } }).pages[0];
  const u = pg({ style: { name: 'B7', skin: 'tide' } });
  eq([u.style, u.styleWas], [{ name: 'classic', skin: 'tide', mode: 'light' }, 'B7'], 'a stored page with an unknown style: Classic, and the name it asked for');
  eq(pg(u).styleWas, 'B7', 'saved again (still Classic), the notice stays');
  ok(!('styleWas' in pg({ ...u, style: { name: 'A2' } })), 'a picked style ends the notice');
  ok(!('styleWas' in pg({ style: { name: 'A2' } })), 'a known style has no notice');
  const t = importTemplateFile(JSON.stringify({ kind: 'solvarium.dashboard-template', v: 1, name: 'T', widgets: [W], style: { name: 'B7' } }));
  ok(t.ok && t.value.styleWas === 'B7' && t.value.style.name === 'classic', 'an imported template names its unknown style');
  eq(applyTemplate(t.value, { tasks: [] }, { es: [], ef: [] }).page.styleWas, 'B7', 'and the page made from it carries the notice');
}

console.log('style fonts: loaded only when a look draws with them (no font request for Classic)');
{
  eq(Object.keys(S.WEB_FONTS), ['Plus Jakarta Sans'], 'the self-hosted face the uiux skins need');
  ok(Object.values(S.WEB_FONTS).every(f => existsSync(new URL('../public/fonts/' + f.file, import.meta.url))), 'every face is a file in public/fonts');
  for (const L of LOOKS) {
    const want = L.name !== 'classic' && ['buds', 'tide'].includes(L.skin) && !['A4', 'B4'].includes(L.name) ? ['Plus Jakarta Sans'] : [];
    eq(S.fontsOf(L), want, L.name + '/' + L.skin + '/' + L.mode + ': fonts ' + (want.join() || 'none'));
  }
}

console.log('readable colours: a fixed series colour (query, template, user) that fails 3 : 1 on the tile draws as the nearest palette token');
{
  const src2 = src('../src/dashboard/query.js') + src('../src/analysis/gantt/resource.js'), fixed = [...new Set(src2.match(/'#[0-9A-Fa-f]{6}'/g).map(x => x.slice(1, -1)))];
  for (const tp of TEMPLATES) for (const w of tp.widgets) { const o = w.options || {}; Object.values(o.colors || {}).forEach(c => fixed.push(c)); Object.values((w.format && w.format.series) || {}).forEach(s => s.color && fixed.push(s.color)); }
  ok(fixed.includes('#171717'), 'the cost curve colour of the Gantt panel (#171717, the dark-mode Early line) is in the set (' + fixed.length + ' colours)');
  ok(fixed.every(c => S.readableColour(c, S.DEFAULT_STYLE) === c), 'Classic today (Solvarium, light): every colour as stored, unchanged');
  for (const L of S.STYLE_IDS.flatMap(name => ['light', 'dark'].map(mode => ({ name, skin: 'sol', mode }))).filter(L => !(L.name === 'classic' && L.mode === 'light'))) {
    const t = S.tokensOf(L), bad = fixed.filter(c => contrast(S.readableColour(c, L), '--surface', t) < 3);
    ok(!bad.length, L.name + '/' + L.mode + ': every fixed series colour reads at 3 : 1 on the tile' + (bad.length ? ' (' + bad.join(', ') + ')' : ''));
    ok(fixed.filter(c => contrast(c, '--surface', t) >= 3).every(c => S.readableColour(c, L) === c), L.name + '/' + L.mode + ': a colour that reads is kept as stored');
  }
  eq(S.readableColour('#171717', { name: 'A4', mode: 'dark' }).slice(0, 7), 'var(--c', 'dark: the near-black cost line becomes a palette token');
  ok(/^var\(--c[1-8]\)$/.test(S.readableColour('#FFFFFF', { name: 'A1' })), 'light: a white pick becomes a palette token');
  eq(S.readableColour('var(--c3)', { name: 'A1', mode: 'dark' }), 'var(--c3)', 'a token is the style already: kept');
  eq(S.readableColour('#171717', { name: 'A1', mode: 'dark' }, '#FFFFFF'), '#171717', 'a light tile background (Format tile) keeps the dark line');
}

console.log('\n' + n + ' checks passed');
