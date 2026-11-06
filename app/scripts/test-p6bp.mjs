// P6 Activity Details frame (wave W1): tab registry, stored-id aliases, customize and column-chooser logic, Prev/Next and the WBS lock.
// No browser. Usage: node scripts/test-p6bp.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from '../src/workspace/logic/panels.js';
import * as I from '../src/workspace/logic/inspector.js';
import * as T from '../src/workspace/p6bp/tabs.js';
import * as C from '../src/workspace/p6bp/customize.js';
import * as K from '../src/workspace/p6bp/columns.js';
import strings from '../src/i18n/ws/p6bp.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const ORDER = ['general', 'status', 'resources', 'preds', 'succs', 'codes', 'discussion', 'expenses', 'feedback', 'notebook', 'relationships', 'risks', 'steps', 'summary', 'udf', 'wpdocs', 'tasks', 'cmdocs'];

eq(T.ACTIVITY.map(t => t.id), ORDER, 'eighteen tabs in the P6 Customize order');
eq(T.ACTIVITY.filter(t => t.hidden).map(t => t.id), ['tasks', 'cmdocs'], 'Tasks and Contract Management Docs are off by default');
ok(T.ACTIVITY.every(t => t.icon && t.id), 'each tab has an icon');
eq(T.dockStrip(T.DEFAULT_DISPLAY), P.BOTTOM_TABS, 'the untouched dock still lists the twelve shell tabs, histogram last among the old set');

eq([T.canonTab('pred'), T.canonTab('succ'), T.canonTab('assign'), T.canonTab('general'), T.canonTab('status'), T.canonTab('resources')],
  ['preds', 'succs', 'resources', 'general', 'status', 'histogram'], 'stored ids: pred/succ/assign/general/status map forward, resources is the histogram');
eq(P.sanitize({ bottom: { tab: 'assign', open: true } }).bottom.tab, 'assign', 'a stored assign opens the activity Resources tab (the shell id the body already paints)');
eq(T.canonTab(P.sanitize({ bottom: { tab: 'assign' } }).bottom.tab), 'resources', 'that shell id is the P6 Resources tab');
eq(P.sanitize({ bottom: { tab: 'preds' } }).bottom.tab, 'pred', 'the new predecessors id is accepted and opens the existing body');
eq(P.sanitize({ bottom: { tab: 'succs' } }).bottom.tab, 'succ', 'the new successors id is accepted');
eq(P.sanitize({ bottom: { tab: 'histogram' } }).bottom.tab, 'resources', 'histogram is the internal id; the shell still calls the tab resources');
eq(P.sanitize({ bottom: { tab: 'resources' } }).bottom.tab, 'resources', 'an old stored resources tab still opens the histogram');
eq(T.canonTab(P.sanitize({ bottom: { tab: 'resources' } }).bottom.tab), 'histogram', 'and that shell id means the histogram, not the activity Resources tab');
const fresh = P.sanitize(null).bottom;
eq([fresh.open, fresh.tab], [false, 'report'], 'first open is unchanged: closed, on Report');
eq(fresh.display, T.DEFAULT_DISPLAY, 'the display list starts as the five tabs the dock already shows, in that order');
eq(T.DEFAULT_DISPLAY, ['preds', 'succs', 'resources', 'general', 'status'], 'not the P6 default; that set is the Customize Default button');

const ids = T.ACTIVITY.map(t => t.id);
let v = C.viewOf(ids, ['general'], 'general');
v = C.moveTabs(v, ['codes'], 'display');
eq(v.display, ['general', 'codes'], 'moving a tab with > puts it at the end of Display Tabs');
eq(v.available.includes('codes'), false, 'and takes it out of Available');
v = C.moveTabs(v, ['codes'], 'available');
eq(v.display, ['general'], 'moving it back with < restores Available order (registry order)');
eq(v.available, ids.filter(id => id !== 'general'), 'Available is the registry minus Display');
v = C.moveAllTabs(C.viewOf(ids, ['general'], 'general'), 'display');
eq(v.display, ids, '>> moves every available tab, registry order kept');
eq(v.available, [], 'Available is empty after >>');
v = C.moveAllTabs(v, 'available');
eq([v.display, v.available], [[], ids], '<< clears Display and puts every tab back in Available');
v = C.reorderTabs(C.viewOf(ids, ['general', 'status', 'resources'], 'status'), 'resources', -1);
eq(v.display, ['general', 'resources', 'status'], 'up moves a Display tab earlier');
v = C.reorderTabs(v, 'general', -1);
eq(v.display[0], 'general', 'up on the first tab does nothing');
eq(C.applyTabs(v), { display: v.display, active: 'status' }, 'Apply returns the display order and the active tab');
const cleared = C.applyTabs(C.viewOf(ids, ['general'], 'codes'));
eq(cleared.active, 'general', 'an active tab that is not displayed falls back to the first displayed tab');
const dft = C.defaultTabs(ids);
eq([dft.display, dft.active], [['general', 'status', 'resources', 'preds', 'succs'], 'general'], 'Default is the P6 five, opening on General');
ok(!T.ACTIVITY.find(t => t.id === 'tasks').hidden === false && dft.display.includes('tasks') === false, 'Tasks stays out of the P6 default');

let cols = K.colView(K.PRED_CATALOGUE, K.PRED_DEFAULT);
eq(cols.selected, ['actId', 'actName', 'relType', 'lag', 'status', 'primary'], 'Predecessors starts on the six P6 columns');
ok(cols.available.length >= 1, 'the placeholder catalogue has at least one column that is not selected');
const extra = cols.available[0];
cols = K.moveCols(cols, [extra], 'selected');
eq(cols.selected[cols.selected.length - 1], extra, '> appends the chosen column');
cols = K.reorderCols(cols, extra, -1);
eq(cols.selected[cols.selected.length - 2], extra, 'up moves a selected column');
eq(K.groupsOf(K.PRED_CATALOGUE).map(g => g.group), ['general', 'link', 'status', 'resource'], 'Available Options keep catalogue group order');
eq(K.applyCols(cols), cols.selected, 'Apply returns the selected fields');
eq(K.defaultCols(K.PRED_DEFAULT), K.PRED_DEFAULT.slice(), 'Default restores the P6 predecessor columns');
eq(K.moveAllCols(K.colView(K.PRED_CATALOGUE, []), 'selected').selected, K.PRED_CATALOGUE.map(c => c.field), '>> selects every catalogue field, catalogue order');

const rows = [{ id: 'W', isGroup: true }, { aid: 'A', isAct: true }, { aid: 'B', isAct: true }, { isAsg: true, id: 'PIL', parentId: 'B' }, { aid: 'C', isAct: true, wbs: false }];
eq([T.neighborActivity(rows, 'B', -1), T.neighborActivity(rows, 'B', 1), T.neighborActivity(rows, 'A', -1), T.neighborActivity(rows, 'C', 1)], ['A', 'C', null, null], 'Prev / Next walks activities in visible order and skips a WBS band and an assignment row');
const proj = { activities: [{ id: 'A', name: 'A' }], code: 'PRJ', name: 'Long name' };
eq([T.headerLocked(proj, []), T.headerLocked(proj, ['A', 'B']), T.headerLocked(proj, ['W']), T.headerLocked(proj, ['A'])], [true, true, true, false], 'no selection, several rows, or a WBS band locks the header; one activity does not');
eq(T.projectShort(proj), 'PRJ', 'the Project box is the project short name');
eq(T.menuFor('pred').columns && T.menuFor('succ').columns && T.menuFor('assign').columns && !T.menuFor('general').columns && !T.menuFor('report').columns, true, 'Customize Columns is on the grid tabs only');

const src = { activities: [{ id: 'A', name: 'Old', preds: [] }, { id: 'B', name: 'B', preds: [{ id: 'A', type: 'FS', lag: 1 }] }], ext: { F49: { values: { A: { u: 1 } } } } };
const renamed = I.editActivity(src, 'A', 'id', 'A2');
ok(renamed.ok && !renamed.same && renamed.project.activities[0].id === 'A2' && renamed.project.activities[1].preds[0].id === 'A2' && renamed.project.ext.F49.values.A2.u === 1 && renamed.project.ext.F49.values.A == null && src.activities[0].id === 'A' && src.ext.F49.values.A.u === 1, 'an activity id rename keeps the link and the user-field value');
eq(I.editActivity(proj, 'A', 'name', '  ').error, 'name', 'an empty name is refused');
eq(I.editActivity({ activities: [{ id: 'A', name: 'A', preds: [] }, { id: 'B', name: 'B', preds: [] }] }, 'A', 'id', 'B').error, 'id_dup', 'a duplicate activity id is refused');

eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian have the same ws.p6bp keys');
for (const id of ORDER) ok(strings.en['ws.p6bp.tab.' + id] && strings.id['ws.p6bp.tab.' + id], 'caption ws.p6bp.tab.' + id);
const dir = fileURLToPath(new URL('../src/workspace/p6bp/', import.meta.url));
const used = new Set();
for (const f of readdirSync(dir)) if (f.endsWith('.jsx') || f.endsWith('.js')) for (const m of readFileSync(dir + f, 'utf8').matchAll(/['"]ws\.p6bp\.[a-z0-9_.]+['"]/g)) {
  const k = m[0].slice(1, -1);
  if (!k.endsWith('.') && !k.endsWith('_')) used.add(k);
}
const missing = [...used].filter(k => !strings.en[k] || !strings.id[k]);
eq(missing, [], 'every ws.p6bp key used under p6bp/ exists in en and id');
ok([...used].some(k => k.startsWith('ws.p6bp.tab.')), 'the tab captions are among the keys the panel uses');

console.log('test-p6bp: ' + n + ' checks');
