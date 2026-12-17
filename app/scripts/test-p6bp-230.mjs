// P6BP-230 / 231 / 305: Open Layout dialog rules and the 31 generated P6 Global layouts. Node only, no browser, no corpus.
import { readFileSync } from 'node:fs';
import { P6_GLOBAL } from '../src/workspace/p6bp/p6Layouts.generated.js';
import { PRESETS, p6LayoutPatch } from '../src/workspace/p6bp/layouts.js';
import { layoutGroups, canDelete, openStep, visibleIds, moveSel, groupOf } from '../src/workspace/p6bp/openLayout.js';
import { layoutPatch, LAYOUTS } from '../src/workspace/logic/layoutPresets.js';
import { PROMPTS } from '../src/workspace/p6bp/prompts.js';
import pack from '../src/i18n/ws/p6bp230.json' with { type: 'json' };

let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL ' + m); } else console.log('ok   ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' · got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));

console.log('— generated Global layouts (P6BP-231) —');
eq(P6_GLOBAL.length, 31, '31 Global entries');
ok(new Set(P6_GLOBAL.map(e => e.name.toLowerCase())).size === 31 && new Set(P6_GLOBAL.map(e => e.id)).size === 31, 'names and ids are unique');
const KEYS = new Set(['id', 'name', 'gantt', 'bottom']);
const GK = new Set(['layCols', 'colW', 'structure', 'wbs', 'sortKey', 'sortDir', 'groupTotals', 'groupShow', 'bandColors', 'bandPalette', 'rowH', 'view', 'layoutId', 'barColors', 'timescale', 'showCompared', 'showMilestones', 'showGroupBars']);
const BK = new Set(['open', 'panel', 'tab', 'max', 'display']);
ok(P6_GLOBAL.every(e => Object.keys(e).every(k => KEYS.has(k)) && Object.keys(e.gantt).every(k => GK.has(k)) && Object.keys(e.bottom).every(k => BK.has(k))), 'only layout settings, no raw payload');
ok(P6_GLOBAL.every(e => e.gantt.layCols.length && e.gantt.layCols.every(k => e.gantt.colW[k] > 0) && e.gantt.layoutId === e.id), 'every entry has columns with widths');
ok(!/view_name|ORIONVDBENGINE|\(\(|\bpairs\b/.test(readFileSync(new URL('../src/workspace/p6bp/p6Layouts.generated.js', import.meta.url), 'utf8')), 'no .plf text in the generated file');

const face = (p) => {
  const g = p.gantt, b = p.bottom || {};
  return { columns: g.layCols, widths: g.layCols.map(k => g.colW[k]), structure: g.structure, wbs: g.wbs, sortKey: g.sortKey, sortDir: g.sortDir,
    groupTotals: g.groupTotals, groupShow: g.groupShow, bandColors: g.bandColors, bandPalette: g.bandPalette, rowH: g.rowH,
    barColors: g.barColors || null, timescale: g.timescale || null, showCompared: g.showCompared, showMilestones: g.showMilestones, showGroupBars: g.showGroupBars,
    bottomOpen: !!b.open, bottomTab: b.open ? b.tab : null };
};
const SAME = { 'p6-schedule': 'Classic Schedule Layout', 'p6-gantt': 'Gantt Chart', 'p6-wbs': 'Classis WBS Layout' };
for (const p of PRESETS) {
  const g = P6_GLOBAL.find(e => e.name === SAME[p.id]);
  ok(!!g, p.id + ' has a generated entry');
  if (g) eq(face(p6LayoutPatch(g.id)), face(p6LayoutPatch(p.id)), p.id + ' equals its generated entry');
}
const gc = P6_GLOBAL.find(e => e.name === 'Gantt Chart');
const pg = layoutPatch(gc.id);
ok(pg && pg.tab === 'gantt' && pg.gantt.layoutId === gc.id && pg.bottom.open && pg.bottom.panel === 'p6', 'layoutPatch resolves a Global id to a full shell patch');
pg.gantt.layCols.push('x');
ok(!layoutPatch(gc.id).gantt.layCols.includes('x'), 'the patch is a copy, the shipped list stays');

console.log('— groups (P6BP-230, by app of origin) —');
const custom = [{ id: 'c1', name: 'My piling look' }, { id: 'c2', name: 'Weekly review' }];
const presets = LAYOUTS.map(p => ({ id: p.id, name: p.id }));
let gs = layoutGroups({ custom, presets });
eq(gs.map(g => g.id), ['solv', 'spider', 'p6', 'user'], 'no project layouts: Solvarium, Spider Project (empty), Primavera P6, User');
eq(gs.map(g => g.items.length), [LAYOUTS.length, 0, 31, 2], 'group sizes');
ok(['today', 'planner', 'reviewer', 'presenting'].every(id => gs[0].items.some(i => i.id === id)), 'Solvarium holds Today, Planner, Reviewer, Presenting');
eq(gs[2].items.slice(0, 2).map(i => i.name), ['Activities/Activity Usage Spreadsheet', 'Baseline vs. Current'], 'Primavera P6 is in P6 order');
gs = layoutGroups({ custom, presets, spider: [{ code: '010', name: 'Gantt' }], project: [{ id: 'pr1', name: 'Lookahead' }] });
eq(gs.map(g => g.id), ['solv', 'spider', 'p6', 'user', 'project'], 'project layouts add the Project group last');
eq(gs[1].items, [{ id: 'm:010', name: 'Gantt' }], 'a Spider Mode of the file is listed as m:<code>');
eq([groupOf(gs, 'c2'), groupOf(gs, 'pr1'), groupOf(gs, gc.id), groupOf(gs, 'today'), groupOf(gs, 'm:010'), groupOf(gs, 'zz')], ['user', 'project', 'p6', 'solv', 'spider', ''], 'groupOf finds the group');

console.log('— delete —');
eq(['solv', 'spider', 'p6', 'user', 'project', ''].map(canDelete), [false, false, false, true, true, false], 'Delete only on User and Project layouts');
ok(PROMPTS['layout.delete'] && PROMPTS['layout.delete'].def === 'no', 'Delete asks the P6BP-200 way, default No');

console.log('— Open vs Apply, save prompt (P6BP-305) —');
eq(openStep('open', false), { prompt: false, apply: true, save: false, close: true }, 'Open on a clean layout applies and closes');
eq(openStep('apply', false), { prompt: false, apply: true, save: false, close: false }, 'Apply applies and stays open');
eq(openStep('cancel', true), { prompt: false, apply: false, save: false, close: true }, 'Cancel closes and applies nothing');
eq(openStep('open', true).prompt, true, 'unsaved changes: Open asks first');
eq(openStep('apply', true).prompt, true, 'unsaved changes: Apply asks first');
eq(openStep('open', true, 'cancel'), { prompt: false, apply: false, save: false, close: false }, 'prompt Cancel keeps the layout and the dialog');
eq(openStep('open', true, 'no'), { prompt: false, apply: true, save: false, close: true }, 'prompt No drops the changes and opens');
eq(openStep('apply', true, 'yes'), { prompt: false, apply: true, save: true, close: false }, 'prompt Yes saves then applies');

console.log('— keyboard —');
const ids = visibleIds(gs, { p6: true, solv: true, spider: true });
eq(ids, ['c1', 'c2', 'pr1'], 'a folded group is skipped');
eq([moveSel(ids, 'c1', 'ArrowDown'), moveSel(ids, 'pr1', 'ArrowDown'), moveSel(ids, 'c1', 'ArrowUp'), moveSel(ids, 'c2', 'Home'), moveSel(ids, 'c1', 'End'), moveSel(ids, '', 'ArrowDown'), moveSel([], 'x', 'ArrowDown')],
  ['c2', 'pr1', 'c1', 'c1', 'pr1', 'c1', 'x'], 'arrows, Home, End stay inside the list');

console.log('— UI source —');
const src = readFileSync(new URL('../src/workspace/p6bp/OpenLayout.jsx', import.meta.url), 'utf8');
const menu = readFileSync(new URL('../src/workspace/shell/LayoutPresets.jsx', import.meta.url), 'utf8');
ok(['ol-open', 'ol-cancel', 'ol-apply', 'ol-delete', 'ol-import', 'ol-export', 'ol-help'].every(t => src.includes("'" + t + "'") || src.includes('"' + t + '"')), 'the seven buttons are there');
ok(src.includes('onDoubleClick') && src.includes("'Enter'") && src.includes('useDialog') && src.includes('role="listbox"') && src.includes('<Confirm'), 'double-click, Enter, focus trap, listbox, P6BP-200 confirm');
ok(menu.includes('hdr-layout-open-dlg') && menu.includes('<OpenLayout'), 'the layout menu opens the dialog');
ok(Object.keys(pack.en).join() === Object.keys(pack.id).join(), 'strings in en and id');

console.log(n + ' checks, ' + bad + ' failed');
if (bad) process.exit(1);
