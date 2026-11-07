// P6 activity-table layouts (wave W7): Classic WBS, Gantt Chart, Classic Schedule.
// No browser. Usage: node scripts/test-p6bp-7.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as L from '../src/workspace/p6bp/layouts.js';
import { layoutPatch } from '../src/workspace/logic/layoutPresets.js';
import { bandColor, P6_PASTEL, P6_BANDS } from '../src/analysis/gantt/groupSort.js';
import { OPEN_FILTERS, normalizeSettings, DEFAULT_SETTINGS } from '../src/analysis/gantt/settings.js';
import { filterActivities } from '../src/analysis/gantt/filters.js';
import { P6_DEFAULT } from '../src/workspace/p6bp/tabs.js';
import strings from '../src/i18n/ws/p6bp7.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = fileURLToPath(new URL('.', import.meta.url));

eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian have the same ws.p6bp7 keys');
ok(OPEN_FILTERS.includes('normal'), 'the filter list includes Normal');
eq(L.SKIPPED.map(s => s.id), ['P6BP-162', 'P6BP-172'], 'the date grid and the 18 px row are skipped');

const wbs = L.presetById('p6-wbs'), chart = L.presetById('p6-gantt'), sch = L.presetById('p6-schedule');
eq(wbs.columns.map(c => [c.key, c.w]), [['id', 91], ['name', 178], ['sd', 78], ['fd', 67]], 'Classic WBS columns and widths');
eq(chart.columns.map(c => c.key), ['id', 'name', 'budgCost', 'actLabor', 'sd', 'fd', 'roles', 'resources'], 'Gantt Chart columns');
eq(sch.columns.map(c => [c.key, c.w]), [['id', 131], ['name', 143], ['dur', 90], ['remain', 90], ['schedPct', 110], ['sd', 65], ['fd', 62], ['tf', 60]], 'Classic Schedule columns and widths');

eq([wbs.gantt.structure, wbs.gantt.sortKey, wbs.gantt.bandColors, wbs.gantt.bandPalette], ['wbs', 'id', true, 'pastel'], 'Classic WBS groups by WBS, sorts by id, pastel bands');
eq([chart.gantt.structure, chart.gantt.sortKey, sch.gantt.structure, sch.gantt.sortKey], ['wbs', 'id', 'wbs', 'id'], 'every preset groups by WBS sorted by Activity ID');
eq(sch.gantt.bandColors, true, 'Classic Schedule turns band colours on');
eq(sch.gantt.bandPalette, 'p6', 'Classic Schedule uses the existing palette');
eq(P6_PASTEL.map(p => p[0]), ['#D0FFD0', '#D0FFFF', '#D0D0FF', '#FFD0FF', '#FFFFD0'], 'pastel palette next to the existing one');
eq(bandColor(1, { bandColors: true, bandPalette: 'pastel' }).bg, '#D0FFD0', 'pastel band at level 1');
eq(bandColor(2, { bandColors: true }).bg, P6_BANDS[1][0], 'the existing palette stays the default');
eq(bandColor(1, { bandColors: false, bandPalette: 'pastel' }), null, 'bands stay off until the preset turns them on');

eq(layoutPatch('p6-wbs').bottom, { open: false }, 'Classic WBS hides the bottom panel');
eq(layoutPatch('p6-gantt').bottom.tab, 'resources', 'Gantt Chart opens Activity Details on Resources');
eq(layoutPatch('p6-gantt').bottom.panel, 'p6', 'Gantt Chart selects Activity Details');
eq(layoutPatch('p6-schedule').bottom.panel, 'p6', 'Classic Schedule selects Activity Details');
eq(layoutPatch('p6-gantt').bottom.open, true, 'Gantt Chart opens the dock');
eq(layoutPatch('p6-schedule').bottom.display, P6_DEFAULT, 'Classic Schedule applies the five P6 default tabs');
eq(layoutPatch('p6-schedule').bottom.tab, 'general', 'Classic Schedule opens on General');
eq(layoutPatch('today').bottom, { open: true, tab: 'pred', max: false }, 'Today is unchanged');
eq(layoutPatch('nope'), null, 'an unknown layout still does nothing');

const project = {
  resources: [{ id: 'R1', name: 'Crew', rate: 10, type: 'labor' }, { id: 'M1', name: 'Cement', type: 'mat' }],
  activities: [
    { id: 'B', name: 'Pour', dur: 4, remain: 4, wbs: 'W', status: 'Active', asg: [{ rsrc: 'R1', role: 'OP', cost: 40, actual: 1 }] },
    { id: 'A', name: 'Dig', dur: 5, remain: 2, wbs: 'W', status: 'Active', p6: { target: 5, remain: 2 }, asg: [{ rsrc: 'R1', role: 'OP', cost: 80, actual: 8 }, { rsrc: 'M1', role: '', cost: 20, actual: 3, type: 'mat' }] },
  ],
};
const a = project.activities[1];
eq(L.remainOf(a), 2, 'Remaining Duration reads a.remain');
eq(L.schedulePct(a), 60, 'Schedule % Complete comes from the progress helper');
eq(L.schedulePct({ dur: 4, remain: 1, status: 'Active' }), 75, 'the helper uses a.remain when the activity has no P6 bag');
eq(L.budgetedCost(project, a), 100, 'Budgeted Total Cost sums assignment cost');
eq(L.actualLabor(project, a), 8, 'Actual Labor Units skip the material row');
eq(L.rolesOf(a), 'OP', 'Roles come from the assignment rows');
eq(L.resourcesOf(project, a), 'Crew, Cement', 'Resources come from the assignment rows');
const rolled = L.rollCells(project, project.activities, chart.columns, { name: 'W' });
eq(rolled[chart.columns.findIndex(c => c.key === 'budgCost')], '140', 'the band sums budgeted cost');
eq(rolled[chart.columns.findIndex(c => c.key === 'actLabor')], '9', 'the band sums labor units');

const start = { gantt: { sortKey: null, bandColors: false, openFilter: 'none', structure: 'wbs', colW: { id: 40 } }, bottom: { open: true, tab: 'report', display: ['preds'] } };
const applied = L.applyPreset('p6-schedule', start);
eq(applied.gantt.layCols, sch.columns.map(c => c.key), 'apply sets the column list');
eq(applied.gantt.colW.id, 131, 'apply sets the widths');
eq(applied.gantt.bandColors, true, 'apply turns the existing band colours on');
const back = L.restorePreset(applied);
eq(back.gantt.colW, { id: 40 }, 'restore puts the previous widths back');
eq(back.gantt.layCols, [], 'restore clears the column list');
eq(back.bottom, { open: true, tab: 'report', max: false, display: ['preds'] }, 'restore puts the dock back');
eq(L.applyPreset('missing', start), null, 'an unknown preset does nothing');

const norm = normalizeSettings({ layCols: ['id', 'nope', 'remain'], openFilter: 'normal', bandPalette: 'pastel', colW: { id: 91 } });
eq(norm.layCols, ['id', 'remain'], 'settings keep only columns the table can fill');
eq(norm.openFilter, 'normal', 'Normal survives normalize');
eq(norm.bandPalette, 'pastel', 'the pastel palette survives normalize');
eq(DEFAULT_SETTINGS.layCols, [], 'the default table is unchanged');
const kept = filterActivities(project, {}, { openFilter: 'normal', filterRes: '', selMode: 'all' }, new Set());
eq(kept.map(x => x.id), ['B', 'A'], 'Normal keeps every activity');

const view = readFileSync(here + '../src/state/ganttView.js', 'utf8');
const tab = readFileSync(here + '../src/views/GanttTab.jsx', 'utf8');
ok(view.includes('layCellsOf') && view.includes('gtLayOn'), 'the Gantt view fills the preset columns');
ok(tab.includes('gtLayOn'), 'the Gantt table paints the preset columns');

console.log('test-p6bp-7: ' + n + ' checks');
console.log('skipped P6BP-162 (no remaining-labor date grid) and P6BP-172 (density is not a pixel)');
