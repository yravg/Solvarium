// P6BP-010 inner splitters and P6BP-152 WBS band totals. No browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bandTree } from '../src/analysis/gantt/groupSort.js';
import { groupKeyOf } from '../src/analysis/gantt/filters.js';
import { createPanels } from '../src/workspace/logic/panels.js';
import * as S from '../src/workspace/p6bp/split.js';
import * as L from '../src/workspace/p6bp/layouts.js';
import strings from '../src/i18n/ws/p6bpfix2.json' with { type: 'json' };

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const ok = (c, m) => { assert.ok(c, m); n++; };

eq(Object.keys(strings.en).sort(), Object.keys(strings.id).sort(), 'English and Indonesian share the splitter keys');

eq(S.clampSplit(5), 20, 'a ratio below 20 clamps to 20');
eq(S.clampSplit(99), 80, 'a ratio above 80 clamps to 80');
eq(S.clampSplit('nope', 32), 32, 'a bad ratio falls back');
eq(S.stepSplit(50, 'ArrowRight'), 52, 'ArrowRight steps the pane up by 2');
eq(S.stepSplit(50, 'ArrowLeft'), 48, 'ArrowLeft steps the pane down by 2');
eq(S.stepSplit(50, 'ArrowUp'), 52, 'ArrowUp steps the pane up by 2');
eq(S.stepSplit(50, 'ArrowDown'), 48, 'ArrowDown steps the pane down by 2');
eq(S.stepSplit(20, 'ArrowLeft'), 20, 'a step at the low edge stays clamped');
eq(S.stepSplit(79, 'ArrowRight'), 80, 'a step at the high edge stays clamped');
eq(S.stepSplit(50, 'Enter'), null, 'other keys do not move the splitter');
eq(S.dragSplit(50, 0, 200), 25, 'a drag is a percent of the host');
eq(S.dragSplit(10, 0, 100), 20, 'a drag clamps to the low edge');
eq(S.dragSplit(10, 0, 0), null, 'a drag on an empty host does nothing');

const bag = {};
const mem = { getItem: (k) => bag[k] || null, setItem: (k, v) => { bag[k] = v; } };
const P = createPanels(mem, 'fix2');
eq(S.readSplit(P, 'notebook'), 32, 'a fresh user gets the notebook default');
eq(S.writeSplit(P, 'notebook', 101), 80, 'the store clamps the saved ratio');
eq(S.writeSplit(P, 'feedback', 44.2), 44, 'the store keeps a rounded ratio');
const again = createPanels(mem, 'fix2');
eq(S.readSplit(again, 'notebook'), 80, 'the ratio survives a reload for that user');
eq(S.readSplit(again, 'feedback'), 44, 'each tab keeps its own ratio');
eq(S.readSplit(createPanels(mem, 'other'), 'notebook'), 32, 'another user keeps the default');

const project = {
  resources: [{ id: 'R1', name: 'Crew', rate: 10, type: 'labor' }, { id: 'M1', name: 'Cement', type: 'mat' }],
  activities: [
    { id: 'A', name: 'Dig', dur: 5, remain: 2, wbs: 'Phase / Earth', status: 'Active', asg: [{ rsrc: 'R1', role: 'OP', cost: 80, actual: 8 }, { rsrc: 'M1', cost: 20, actual: 3, type: 'mat' }] },
    { id: 'B', name: 'Pour', dur: 4, remain: 4, wbs: 'Phase / Earth', status: 'Active', asg: [{ rsrc: 'R1', role: 'OP', cost: 40, actual: 1 }] },
    { id: 'C', name: 'Cure', dur: 3, remain: 3, wbs: 'Phase / Finish', status: 'Active', cost: 25, actQty: { R1: 6 } },
  ],
};
const gs = { structure: 'wbs', groupHideEmpty: true };
const { nodes } = bandTree(project, project.activities, gs, (a) => groupKeyOf('wbs', a), null);
const chart = L.presetById('p6-gantt').columns;
const sch = L.presetById('p6-schedule').columns;
const at = (cols, key) => cols.findIndex((c) => c.key === key);
const phase = L.rollCells(project, nodes.get('Phase').all, chart, { name: 'Phase' });
const earth = L.rollCells(project, nodes.get('Phase / Earth').all, chart, { name: 'Earth' });
eq(phase[at(chart, 'budgCost')], '165', 'the parent WBS band sums budgeted cost');
eq(phase[at(chart, 'actLabor')], '15', 'the parent WBS band sums labor units');
eq(earth[at(chart, 'budgCost')], '140', 'the child band sums only its own activities');
eq(earth[at(chart, 'actLabor')], '9', 'the child band skips the material actual');
eq(L.rollCells(project, nodes.get('Phase').all, sch)[at(sch, 'remain')], '9', 'remaining duration, marked sum, rolls up the band');
eq(phase[at(chart, 'roles')], '', 'a text column is not summed');
ok(chart.filter((c) => c.sum).every((c) => phase[at(chart, c.key)] !== ''), 'every sum column on the Gantt Chart band has a total');

const here = new URL('.', import.meta.url);
const src = (f) => readFileSync(new URL(f, here), 'utf8');
const grip = src('../src/workspace/p6bp/PaneSplit.jsx');
ok(grip.includes('role="separator"') && grip.includes('aria-valuenow') && grip.includes('stepSplit'), 'the grip is a separator, exposes its value, and moves with the arrow keys');
for (const [file, id, tid] of [
  ['Relationships.jsx', 'relationships', 'p6bp-rel-split'],
  ['Notebook.jsx', 'notebook', 'p6bp-note-split'],
  ['Steps.jsx', 'steps', 'p6bp-step-split'],
  ['Feedback.jsx', 'feedback', 'p6bp-fb-split'],
  ['Discussion.jsx', 'discussion', 'p6bp-disc-split'],
]) {
  const body = src('../src/workspace/p6bp/' + file);
  ok(body.includes('PaneSplit') && (body.includes("'" + id + "'") || body.includes('"' + id + '"')), file + ' mounts the inner splitter');
  ok(body.includes(tid), file + ' names its splitter');
}
ok(/rollCells\(p, node\.all,/.test(src('../src/state/ganttView.js')), 'a Gantt band sums every activity under that WBS node');

console.log('test-p6bp-fix2: ' + n + ' checks');
