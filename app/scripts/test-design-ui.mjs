// Shared B1 pieces (src/design/ui, DESIGN.md "Shared pieces"): each renders with its labels, states and disabled, and raw selects in src/views may only shrink.
//   node scripts/test-design-ui.mjs   (npm run test:design-ui)
import { build } from 'esbuild';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const here = dirname(fileURLToPath(import.meta.url)), src = join(here, '../src');
const tmp = mkdtempSync(join(here, '../node_modules/.sm-design-ui-'));
process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
const out = join(tmp, 'ui.mjs');
await build({ stdin: { contents: `export * from './src/design/ui/index.jsx'; export { default as WsEmpty } from './src/workspace/EmptyState.jsx'; export { SegmentedNav, TabsNav, tagOptions } from './src/design/ui/segmented.jsx'; export { default as React } from 'react'; export { renderToStaticMarkup } from 'react-dom/server';`, resolveDir: join(here, '..'), loader: 'js' }, bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', logLevel: 'error', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const UI = await import(pathToFileURL(out).href);
const { React, renderToStaticMarkup, nextItem } = UI;
const h = (name, props, ...kids) => renderToStaticMarkup(React.createElement(UI[name] || name, props, ...kids));
const has = (html, ...bits) => bits.every(b => html.includes(b));
const count = (html, re) => (html.match(re) || []).length;

console.log('controls');
{
  const s = h('Select', { 'aria-label': 'Sort', value: 'b', onChange() {}, options: ['a', { value: 'b', label: 'Bee' }, { value: 'c', label: 'Sea', disabled: true }], 'data-testid': 'home-sort' });
  ok(s.startsWith('<select') && has(s, 'class="ui-select"', 'aria-label="Sort"', 'data-testid="home-sort"'), 'Select is a native select that keeps its label and testid');
  ok(has(s, '<option value="a">a</option>', '<option value="b" selected="">Bee</option>', '<option value="c" disabled="">Sea</option>'), 'Select options: strings, objects, value, disabled');
  ok(has(h('Select', { disabled: true, quiet: true, 'aria-label': 'x' }, React.createElement('option', null, 'kept')), 'ui-select quiet', 'disabled=""', 'kept'), 'Select: quiet, disabled, children');
  ok(has(h('Input', { 'aria-label': 'n', invalid: true, defaultValue: 'v' }), 'type="text"', 'class="ui-input"', 'aria-invalid="true"', 'value="v"'), 'Input: default type, invalid');
  ok(!h('Input', { 'aria-label': 'n', type: 'number' }).includes('aria-invalid'), 'Input: valid carries no aria-invalid');
  const f = h('Field', { label: 'Owner', hint: 'Who', error: 'Required' }, React.createElement('input'));
  ok(f.startsWith('<label') && has(f, 'Owner', 'Who', 'role="alert"', 'Required', '<input'), 'Field wraps the control in its label, with hint and error');

  const items = [{ value: 'd', label: 'Day', testid: 'seg-d' }, { value: 'w', label: 'Week', disabled: true }, { value: 'm', label: 'Month' }];
  const g = h('SegmentedNav', { label: 'Range', items, value: 'm', onChange() {} });
  ok(has(g, 'class="ui-seg seg"', 'ui-seg__opt', 'role="radiogroup"', 'aria-label="Range"', 'data-active="true"', 'aria-checked="true"'), 'Segmented is the real B1 SegmentedControl, still .seg, as a radio group');
  // the piece takes no test ids, tagOptions sets them on the DOM
  const attrs = {}, opt = (i) => ({ setAttribute: (k, v) => { attrs[i + k] = v; }, removeAttribute: (k) => { delete attrs[i + k]; } });
  attrs['1title'] = 'stale';
  const root = { ...opt('r'), querySelectorAll: () => [opt(0), opt(1)] };
  UI.tagOptions({ querySelector: () => root }, [{ testid: 'seg-d', title: 'Why' }, {}], 'seg');
  ok(attrs['rdata-testid'] === 'seg' && attrs['0data-testid'] === 'seg-d' && attrs['0title'] === 'Why' && !('1title' in attrs), 'test ids and titles reach the options, a stale title goes');
  ok(count(g, /tabindex="0"/g) === 1 && count(g, /disabled=""/g) === 1, 'Segmented: one tab stop, disabled item');
  ok(!/<style/.test(g), 'Segmented: the piece mounts no style element per control (segmented.css loads once)');
  ok(count(h('SegmentedNav', { label: 'Range', items, value: 'zzz', onChange() {} }), /tabindex="0"/g) === 1, 'Segmented: a value outside the list still leaves one tab stop');
  ok(count(h('SegmentedNav', { label: 'Range', items, value: 'd', disabled: true, onChange() {} }), /disabled=""/g) === 3, 'Segmented: whole group disabled');
  const t = h('TabsNav', { label: 'Sheets', items: [{ value: 'a', label: 'Activities', count: 12 }, { value: 'b', label: 'Resources', disabled: true }], value: 'a', onChange() {}, testid: 'tabs' });
  ok(has(t, 'class="ui-tabs"', 'role="tablist"', 'aria-label="Sheets"', 'role="tab"', 'data-variant="underline"', 'aria-selected="true"', 'aria-selected="false"', 'ui-seg__count', '>12<', 'data-testid="tabs"', 'disabled=""'), 'Tabs: the real piece, underline, tablist, selected, count, disabled');
  const c = h('FilterChips', { label: 'Filter', items: [{ value: 'x', label: 'All', count: 3 }, { value: 'y', label: 'Open' }], selected: ['x'], onToggle() {} });
  ok(has(c, 'role="toolbar"', 'aria-label="Filter"', 'aria-pressed="true"', 'aria-pressed="false"', '<small>3</small>'), 'FilterChips: pressed state and count');
  ok(nextItem('ArrowRight', items, 'd').value === 'm', 'arrow skips a disabled item');
  ok(nextItem('ArrowRight', items, 'm').value === 'd' && nextItem('ArrowLeft', items, 'd').value === 'm', 'arrows wrap');
  ok(nextItem('ArrowLeft', items, 'd', true).value === 'm' && nextItem('ArrowRight', items, 'm', true).value === 'd', 'left and right swap in right-to-left text');
  ok(nextItem('Home', items, 'm').value === 'd' && nextItem('End', items, 'd').value === 'm', 'Home and End');
  ok(nextItem('a', items, 'd') === null && nextItem('ArrowRight', [{ value: 1, disabled: true }], 1) === null, 'other keys and an all-disabled list do nothing');
}

console.log('data');
{
  const tbl = h('Table', { label: 'Activities', dense: true, testid: 't' }, React.createElement('tbody'));
  ok(has(tbl, 'class="ui-table-wrap"', 'tabindex="0"', 'role="region"', 'aria-label="Activities"', 'data-testid="t"', 'class="ui-table dense"'), 'Table: labelled scroll region reachable by keyboard, dense');
  ok(has(h('Table', { label: 'S', sheet: true }), 'ui-table sheet'), 'Table: sheet');
  const th = (p) => h('Th', p, 'Name');
  ok(has(th({ num: true }), 'scope="col"', 'class="num"') && !th({}).includes('aria-sort'), 'Th: scope, number column, no sort by default');
  ok(has(th({ onSort() {} }), 'aria-sort="none"', '<button', 'ui-th-sort') && has(th({ sort: 'asc', onSort() {} }), 'aria-sort="ascending"') && has(th({ sort: 'desc', onSort() {} }), 'aria-sort="descending"'), 'Th: sort states');
  const row = (open) => h('table', null, React.createElement('tbody', null, React.createElement(UI.ExpandRow, { open, onToggle() {}, label: 'Details', cols: 3, panel: 'Panel text', testid: 'r' }, React.createElement('td', null, 'cell'))));
  ok(has(row(true), 'aria-expanded="true"', 'aria-label="Details"', 'colSpan="3"', 'Panel text', 'data-testid="r"', 'cell'), 'ExpandRow open shows the panel row');
  ok(has(row(false), 'aria-expanded="false"', 'cell') && !row(false).includes('Panel text'), 'ExpandRow closed hides it');
  const k = h('KpiTile', { label: 'Finish', value: '20-Nov-24', unit: 'wd', note: 'margin', tone: 'bad', hero: true, signal: 'G', testid: 'k' });
  ok(k.startsWith('<div') && has(k, 'ui-kpi hero', 'Finish', '20-Nov-24', '<small>wd</small>', 'margin', 'ui-kpi-v bad', 'data-testid="k"', 'G'), 'KpiTile: label, value, unit, note, tone, hero, signal');
  ok(h('KpiTile', { label: 'L', value: 1, onClick() {} }).startsWith('<button type="button"'), 'KpiTile with onClick is a button');
  ok(has(h('KpiTile', { label: 'L', value: 0 }), '>0<'), 'KpiTile shows a zero');
  ok(has(h('KpiBand', { cols: 5, label: 'Key figures' }), 'class="ui-kpis"', '--kpi-cols:5', 'aria-label="Key figures"'), 'KpiBand sets its columns');
  ok(has(h('StatusPill', { tone: 'warn', title: 'Why' }, 'Near'), 'ui-pill warn', 'title="Why"', 'ui-dot', 'Near'), 'StatusPill: tone, title, dot');
  ok(!h('StatusPill', { dot: false }, 'x').includes('ui-dot') && has(h('StatusPill', {}, 'x'), 'class="ui-pill"'), 'StatusPill: no dot, neutral');
  const m = (p) => h('Meter', { label: 'Float', ...p });
  ok(has(m({ value: 40 }), 'role="meter"', 'aria-valuenow="40"', 'aria-valuemax="100"', 'aria-label="Float"', 'width:40%'), 'Meter: value');
  ok(has(m({ value: 150 }), 'width:100%') && has(m({ value: -1 }), 'width:0%') && has(m({ value: NaN }), 'width:0%') && has(m({ value: 1, max: 0 }), 'width:0%'), 'Meter clamps bad values');
  ok(has(m({ value: 1, max: 4, tone: 'warn' }), 'width:25%', 'ui-meter warn'), 'Meter: max and tone');
}

console.log('surfaces');
{
  const s = h('Section', { title: 'Critical', meta: '15 rows', actions: 'Act', pad: true, testid: 's' }, 'Body');
  ok(s.startsWith('<section') && has(s, 'aria-labelledby=', 'Critical', '15 rows', 'Act', 'ui-section-body pad', 'Body', 'data-testid="s"'), 'Section: title labels it, meta, actions, padded body');
  ok(!h('Section', {}, 'x').includes('ui-section-head'), 'Section with no heading drops the head row');
  const fo = (p) => h('Fold', { title: 'Templates', meta: 'as proposals', actions: 'Act', testid: 'f', ...p }, 'Body');
  ok(has(fo({}), 'aria-expanded="true"', 'Templates', 'as proposals', 'Act', 'Body', 'data-testid="f"') && !fo({}).includes('hidden=""'), 'Fold: open by default');
  ok(has(fo({ defaultOpen: false }), 'aria-expanded="false"', 'hidden=""', 'Body') && has(fo({ defaultOpen: false, open: true }), 'aria-expanded="true"'), 'Fold closed keeps its body mounted; a page can hold it open');
  const e = h('EmptyState', { title: 'No saved projects', body: 'Import one', testid: 'none' }, 'Act');
  ok(has(e, 'role="status"', 'No saved projects', 'Import one', 'data-testid="none"', 'Act'), 'EmptyState: title, body, action');
  const w = renderToStaticMarkup(React.createElement(UI.WsEmpty, { kind: 'x', title: 'T', body: 'B', actions: [{ id: 'go', label: 'Go', onClick() {} }] }));
  ok(has(w, 'class="empty ui-empty"', 'data-testid="es-x"', 'data-testid="es-x-go"', 'class="btn sm"'), 'the workspace empty state is the same piece, its testids stay');
  ok(has(h('SourceNote', { title: 'Source', testid: 'n' }, 'Local set'), 'ui-source', 'Source', 'Local set', 'data-testid="n"'), 'SourceNote');
  const sk = h('Skeleton', { lines: 2, label: 'Loading' });
  ok(has(sk, 'role="status"', 'aria-label="Loading"') && count(sk, /<i/g) === 2, 'Skeleton: labelled, line count');
  const nav = h('SideNav', { label: 'Sections', value: 'a', onChange() {}, items: [{ heading: 'Group' }, { value: 'a', label: 'One', testid: 'n-a' }, { value: 'b', label: 'Two', disabled: true, icon: 'I' }] });
  ok(has(nav, '<nav', 'aria-label="Sections"', 'Group', 'aria-current="true"', 'data-testid="n-a"', 'disabled=""', 'I'), 'SideNav: groups, current, disabled, icon');
  const st = h('Stepper', { label: 'Steps', value: 'b', onChange() {}, steps: [{ value: 'a', label: 'Pick' }, { value: 'b', label: 'Run' }, { value: 'c', label: 'Read', disabled: true }] });
  ok(has(st, '<ol', 'aria-label="Steps"', 'aria-current="step"', 'class="on"', 'disabled=""') && count(st, /<li/g) === 3, 'Stepper: current step, disabled');
}

console.log('one look');
{
  const css = readFileSync(join(src, 'design/ui/ui.css'), 'utf8'), code = readFileSync(join(src, 'design/ui/index.jsx'), 'utf8');
  const missing = [...new Set(code.match(/\bui-[a-z]+(?:-[a-z]+)*/g))].filter(c => !css.includes('.' + c));
  ok(!missing.length, 'every class the pieces use has a rule' + (missing.length ? ': ' + missing.join(' ') : ''));
  ok(/import '\.\/design\/ui\/ui\.css'/.test(readFileSync(join(src, 'main.jsx'), 'utf8')), 'main.jsx loads ui.css');
}

// Raw selects in src/views: pages use <Select>. The baseline only falls; lower it when a page moves over.
const MAX_RAW_SELECTS = 35; // 35 on 2026-11-20: Settings accounts/AI/provider pages and the skill lab keep the Orca mock s-sl/lq-sl look (12.5px), which ui-select overrides
console.log('raw selects');
{
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : /\.jsx?$/.test(e.name) ? [join(d, e.name)] : []);
  const n = walk(join(src, 'views')).reduce((s, f) => s + count(readFileSync(f, 'utf8'), /<select\b/g), 0);
  ok(n <= MAX_RAW_SELECTS, `raw <select> in src/views ${n}, allowed ${MAX_RAW_SELECTS}` + (n > MAX_RAW_SELECTS ? ': use Select from src/design/ui' : ''));
  if (n < MAX_RAW_SELECTS) console.log(`  lower MAX_RAW_SELECTS to ${n}`);
}
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
