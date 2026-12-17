// Stakeholder matrix (TAM, PRD 18.3 / AT-W02): the Interest x Authority grid, the class of every cell, the users placed in it.
// The class rule must equal the nested-if formula of the F49 worked example for all 25 cells. Synthetic users only.
//
// Usage: node scripts/test-stakeholder-matrix.mjs
import assert from 'node:assert/strict';
import '../src/i18n/ws/register.js';
import * as M from '../src/workspace/logic/stakeholderMatrix.js';
import * as U from '../src/workspace/logic/userFields.js';
import c01 from '../src/i18n/ws/c01.json' with { type: 'json' };
import c10 from '../src/i18n/ws/c10.json' with { type: 'json' };
import * as TU from '../src/workspace/logic/tutorials.js';
import * as AC from '../src/workspace/logic/acceptance.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

eq(M.LEVELS, ['30', '10', '05', '03', '01'], 'five levels, high to low');
eq([M.classOf(300), M.classOf(900), M.classOf(100), M.classOf(99), M.classOf(299), M.classOf(899)], [2, 3, 4, 1, 4, 2], 'class edges: 300 S, 900 C, 100 I, 99 M');
const g = M.matrixGrid();
eq([g.length, g.every(r => r.cells.length === 5)], [5, true], '5 x 5 grid');
const cell = (i, a) => g.find(r => r.interest === i).cells.find(c => c.authority === a);
eq([cell('10', '30').score, M.CLASS_LETTER[cell('10', '30').cls]], [300, 'S'], '10 x 30 = 300 class S (AT-W02)');
eq([cell('30', '30').score, M.CLASS_LETTER[cell('30', '30').cls]], [900, 'C'], '30 x 30 = 900 class C (AT-W02)');
eq([cell('01', '01').score, cell('01', '01').cls], [1, 1], '1 x 1 = 1, class M');

// same rule as the user-field formula: build the 25 users, compute COD_US060 with the formula, compare with classOf
{
  const levels = M.LEVELS, rows = []; levels.forEach(i => levels.forEach(a => rows.push(['I' + i + 'A' + a, 'u', i, a])));
  let p = { name: 'TAM', resources: [], calendars: {}, activities: rows.map(([id]) => ({ id, name: id, dur: 0, preds: [], req: {} })), ext: {} };
  for (const f of M.TAM_FIELDS) p = U.saveField(p, f);
  for (const [id, , i, a] of rows) p = U.setUserValue(p, id, 'COD_US030', i), p = U.setUserValue(p, id, 'COD_US040', a);
  const t = U.computeTable(p, {});
  ok(rows.every(([id, , i, a]) => t.values.get(id).COD_US060 === M.classOf(+i * +a)), 'classOf equals the formula in all 25 cells');
}

// users placed in cells; a value outside the levels is reported, not dropped
const placed = M.place(M.TAM_ROWS);
eq(placed.cells['10|30'], ['U1'], 'Sponsor sits at interest 10, authority 30');
eq(placed.cells['30|30'], ['U2'], 'Site manager at 30 x 30');
eq(placed.cells['05|03'], ['U3'], 'Consent officer at 05 x 03');
eq(placed.cells['10|10'], ['U4'], 'Package lead at 10 x 10');
eq(placed.outside, [], 'all placed');
const odd = M.place([['X1', 'x', '07', '30'], ['X2', 'y', '10', '30'], ['X3', 'z', '10', '30']]);
eq([odd.outside, odd.cells['10|30']], [['X1'], ['X2', 'X3']], 'a level off the scale is listed as outside; two users share a cell');
eq(M.classCounts(M.TAM_ROWS), { 1: 1, 2: 1, 3: 1, 4: 1 }, 'one user per class in the worked example');

eq(M.rowsFromValues([{ id: 'A', name: 'a' }, { id: 'B', name: 'b' }, { id: 'C', name: 'c' }], { A: { COD_US030: '10', COD_US040: '30' }, B: { COD_US030: '10' } }), [['A', 'a', '10', '30']], 'only activities with both values are stakeholders');
eq(M.rowsFromValues(null, null), [], 'no project, no rows');

// acceptance row AT-W02 runs on the matrix now (no fixture needed)
const r = (await AC.runAll({ readText: async () => null }, { ids: ['AT-W02'] }))[0];
eq([r.status], ['pass'], 'AT-W02 passes: ' + r.detail);

// workflow guide: the matrix step exists, TAM no longer partial
const tam = TU.WORKFLOWS.find(w => w.id === 'tam');
eq([tam.steps.map(s => s.key), tam.steps.find(s => s.key === 'matrix').win, tam.partial], [['ufields', 'signals', 'tamfilter', 'matrix'], 'F49', undefined], 'tam guide: matrix step opens F49, no partial');

// i18n EN + ID for every key the screen uses
for (const k of ['mx_title', 'mx_sub', 'mx_axis_i', 'mx_axis_a', 'mx_legend', 'mx_cls_1', 'mx_cls_2', 'mx_cls_3', 'mx_cls_4', 'mx_outside', 'mx_counts', 'mx_empty', 'tab_matrix']) {
  ok(c01.en['ws.f49.' + k] && c01.id['ws.f49.' + k] && c01.en['ws.f49.' + k] !== c01.id['ws.f49.' + k], 'EN + ID for ws.f49.' + k);
}
ok(c10.en['ws.f42.ws_matrix'] && c10.id['ws.f42.ws_matrix'], 'EN + ID for the guide step');
console.log(`stakeholder matrix: ${n} checks passed`);
