// 2D-Modeling grid diagram (help wave C), from the Spider help topics 2D-Modeling and 2D-Modeling settings. Hand-computed on a chain of 5-day works on a 7-day calendar,
// day 0 = 2024-07-15: a1 (section A, floor 1) [0,5), a2 (B,1) [5,10), a3 (A,2) [10,15), a4 (B,2) [15,20), a5 (no fields) [20,25), a6 (A,1) [25,30).
// Usage: node scripts/test-model2d.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as M from '../src/workspace/logic/model2d.js';
import * as U from '../src/workspace/logic/userFields.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ✓ ' + m); };
const H = 200, cal = E.makeCalendar('c7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H);
const ids = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
const mkp = () => ({ name: 't', defaultCal: 'c7', calendars: { c7: cal }, resources: [], H, activities: ids.map((id, i) => ({ id, name: id, dur: 5, preds: i === 0 ? [] : [{ id: ids[i - 1], type: 'FS', lag: 0 }], req: {} })) });
let p = mkp();
p = U.saveField(p, { code: 'SEC', name: 'Section', type: 'text' });
p = U.saveField(p, { code: 'FLR', name: 'Floor', type: 'number' });
const put = (id, sec, flr) => { if (sec) p = U.setUserValue(p, id, 'SEC', sec); if (flr) p = U.setUserValue(p, id, 'FLR', flr); };
put('a1', 'A', 1); put('a2', 'B', 1); put('a3', 'A', 2); put('a4', 'B', 2); put('a6', 'A', 1);
const cpm = E.solveCPM(p), table = U.computeTable(p, {});
const value = (id, code) => { const v = (table.values.get(id) || {})[code]; return v === undefined ? (table.std.get(id) || {})[code] : v; };
const span = (id) => [cpm.ES[id], cpm.EF[id]];
const DAY0 = Date.UTC(2024, 6, 15), ctx = { day0: DAY0, dd: 0, end: cpm.makespan };
const st = (g, x, y) => { const c = g.cells.find(q => q.x === x && q.y === y); return c ? c.state : null; };
const base = { fx: 'SEC', fy: 'FLR' };

console.log('spans');
eq(ids.map(span), [[0, 5], [5, 10], [10, 15], [15, 20], [20, 25], [25, 30]], 'the chain: 5-day works back to back');

console.log('axes');
let g = M.build(p, value, span, { ...base }, ctx);
eq(g.xs, ['A', 'B'], 'columns = the values of the first field, ascending');
eq(g.ys, ['1', '2'], 'rows = the values of the second field, ascending');
eq(g.cells.length, 4, 'four cells; a5 has no section or floor and is skipped (Skip blank values)');
eq(g.cells.find(c => c.x === 'A' && c.y === '1').ids, ['a1', 'a6'], 'a cell lists every activity that carries both values');
eq(M.build(p, value, span, { ...base, sortX: 'desc', sortY: 'desc' }, ctx).xs, ['B', 'A'], 'Field sort order Descending: columns');
eq(M.build(p, value, span, { ...base, sortY: 'desc' }, ctx).ys, ['2', '1'], 'Field sort order Descending: rows');
g = M.build(p, value, span, { ...base, skipBlank: false }, ctx);
eq([g.xs, g.ys], [['', 'A', 'B'], ['', '1', '2']], 'Skip blank values off: the blank column and row appear');
eq(M.build(p, value, span, { ...base, skipBlank: false, from: '2024-07-20', to: '2024-07-24' }, ctx).cells.find(c => c.x === '' && c.y === '').state, 'bg', 'the blank cell (a5 at [20,25)) lies after the period 5..9: Background');
eq(M.build(p, value, span, { ...base, useDelim: true, delim: 'B' }, ctx).xs, ['A', null, 'B'], 'Use Delimiters: an empty column before section B');
eq(M.build(p, value, span, { ...base, useDelim: false, delim: 'B' }, ctx).xs, ['A', 'B'], 'delimiter off: no empty column');
{
  const q = mkp(); let pp = U.saveField(q, { code: 'N', name: 'N', type: 'number' }); pp = U.saveField(pp, { code: 'M', name: 'M', type: 'number' });
  for (const [id, a] of [['a1', 10], ['a2', 9], ['a3', 2]]) { pp = U.setUserValue(pp, id, 'N', a); pp = U.setUserValue(pp, id, 'M', 1); }
  const tb = U.computeTable(pp, {});
  eq(M.build(pp, (id, c) => (tb.values.get(id) || {})[c], span, { fx: 'N', fy: 'M' }, ctx).xs, ['2', '9', '10'], 'numeric values sort as numbers, not as text');
}

console.log('colours: Performed earlier / during period / Background');
// period 20-Jul .. 24-Jul = days 5..9 inclusive -> [5, 10)
const P1 = { ...base, from: '2024-07-20', to: '2024-07-24' }, four = (g) => [st(g, 'A', '1'), st(g, 'B', '1'), st(g, 'A', '2'), st(g, 'B', '2')];
eq(four(M.build(p, value, span, P1, ctx)), ['earlier', 'during', 'bg', 'bg'], 'period [5,10): a2 during; a1 [0,5) ended before it = earlier (a6 ahead stays Background, earlier wins in the cell); a3, a4 later = Background');
eq(four(M.build(p, value, span, base, ctx)), ['during', 'during', 'during', 'during'], 'no period: the whole project, every cell during');
eq(four(M.build(p, value, span, { ...base, from: '2024-07-27' }, ctx)), ['during', 'earlier', 'during', 'during'], 'from day 12 to the end [12,30): a1, a2 earlier; a3 [10,15), a4, a6 during (during beats earlier in A1)');
eq(four(M.build(p, value, span, { ...P1, show: 'start' }, ctx)), ['earlier', 'during', 'bg', 'bg'], 'Show "Start": the moment of From (day 5): a1 completed, a2 under way');
eq(four(M.build(p, value, span, { ...base, show: 'datadate' }, { ...ctx, dd: 12 })), ['earlier', 'earlier', 'during', 'bg'], 'Show "Project data date" (day 12): a1, a2 completed, a3 [10,15) under way, a4 not started');
{ const ms = (id) => (id === 'a3' ? [10, 10] : span(id)); // a milestone is during on its own day, earlier after it
  eq(st(M.build(p, value, ms, { ...base, show: 'datadate' }, { ...ctx, dd: 10 }), 'A', '2'), 'during', 'a milestone on the data date is during');
  eq(st(M.build(p, value, ms, { ...base, show: 'datadate' }, { ...ctx, dd: 11 }), 'A', '2'), 'earlier', 'a milestone before the data date is earlier'); }

console.log('settings');
eq(M.normalize({ show: 'x', step: 0, colors: { earlier: 'red', during: '#112233' } }), { ...M.DEFAULTS(), step: 7, colors: { earlier: M.DEFAULTS().colors.earlier, during: '#112233', bg: M.DEFAULTS().colors.bg } }, 'an unknown Show, a zero step and a bad colour fall back to the defaults');
eq(M.build(p, value, span, { fx: 'SEC' }, ctx).cells, [], 'one field only: no grid (at least two user fields are needed)');
console.log(n + ' passed, 0 failed');
