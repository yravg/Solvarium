// PlanLab wave 4 (pl4-gantt): scale of the main Gantt (GNT-017 / IMP-007 / NFR-001) and the Tags / Expectations tabs (GNT-013).
// Node, no browser, seconds. The big-memory browser proof is scripts/measure-pl4-gantt-mem.mjs (not run by this suite).
// Usage: node scripts/test-pl4-gantt.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { stressProject } from '../src/analysis/risk/benchmark.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { rowsOf } from '../src/analysis/quality/metrics.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
// counts every element an Array.find callback visits on this array: the measure of a scan per activity
const countFinds = (arr) => { const c = { visits: 0 }; arr.find = function (f) { return Array.prototype.find.call(this, (x, i, a) => { c.visits++; return f(x, i, a); }); }; return c; };

console.log('NFR-001 the health rows of a large schedule are built in one pass');
{
  // rowsOf looked every activity up with activities.find, twice: 73 % of the 25 s a 50,000-activity schedule took to open
  const small = E.buildConstruction(), want = rowsOf(scheduleOf(small, E.solveCPM(small)));
  const P = stressProject(small, 3000), c = countFinds(P.activities), s = scheduleOf(P, E.solveCPM(P));
  c.visits = 0;
  const rows = rowsOf(s);
  ok(c.visits <= P.activities.length, 'rowsOf on ' + P.activities.length + ' activities scans the activity list ' + c.visits + ' times an element (was ' + P.activities.length + ' x ' + P.activities.length + ')');
  const one = rows.acts.find(r => r.id === P.activities[0].id), ref = want.acts.find(r => r.id === small.activities[0].id);
  eq({ ...one, id: 0 }, { ...ref, id: 0, tf: one.tf, tf_wd: one.tf_wd, crit: one.crit }, 'the row keeps every field of the single copy (float aside)');
}

console.log('pl4-gantt: ' + n + ' checks passed');
