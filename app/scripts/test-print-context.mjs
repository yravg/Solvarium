import assert from 'node:assert/strict';
import { datasets, solveCPM } from '../src/engine/engine.js';
import { freeFloats } from '../src/analysis/gantt/layers.js';
import { printContext } from '../src/analysis/printLab/context.js';

const project = datasets.construction();
const cpm = solveCPM(project), startISO = '2024-07-15';
assert.ok(cpm.ok);
const input = { project, cpm, startISO, name: 'Construction', version: 'Rev B', cards: [{ name: 'Plan' }] };
const before = structuredClone(input);
const ctx = printContext(input);
assert.deepEqual(input, before);
for (const key of Object.keys(input)) assert.equal(ctx[key], input[key]);
assert.equal(ctx.dataDate, startISO);
const keys = ctx.columns.map(c => c.key);
assert.equal(new Set(keys).size, keys.length);
for (const key of 'id name dur start finish tf ff pct status wbs calendar preds succs'.split(' ')) assert.ok(keys.includes(key), key);
for (const c of ctx.columns) assert.ok(c.label && c.group && Number.isFinite(c.width) && c.width > 0);
assert.equal(ctx.rows.length, project.activities.length);
const ff = freeFloats(project, cpm);
const iso = d => new Date(Date.UTC(2024, 6, 15 + d)).toISOString().slice(0, 10);
for (const [i, row] of ctx.rows.entries()) {
  const a = project.activities[i], id = a.id;
  assert.equal(row.activity, a);
  assert.equal(row.id, id);
  assert.equal(row.name, a.name);
  assert.equal(row.critical, cpm.critical.has(id));
  assert.equal(row.milestone, a.dur === 0);
  assert.equal(row.start, id === 'A30' ? '2024-11-20' : iso(cpm.S[id]));
  assert.equal(row.finish, id === 'A1' ? startISO : iso(cpm.F[id] - 1));
  assert.equal(row.tf, cpm.TF[id]);
  assert.equal(row.ff, ff[id]);
  assert.equal(row.baseStart, '');
  assert.equal(row.baseFinish, '');
  assert.deepEqual(Object.keys(row.values).sort(), [...keys].sort());
  for (const k of keys) assert.equal(typeof row.values[k], 'string', k);
}
const v = ctx.rows[2].values;
assert.equal(v.preds, 'A2 FS');
assert.equal(v.succs, 'A4 FS, A5 FS');
assert.equal(v.resources, 'Laborers, Excavators');
assert.equal(v.units, 'LAB: 4, EXC: 1');
assert.equal(v.cost, '8880');
assert.equal(v.calendar, '5-day week');
const baseline = { project, cpm, startISO: '2024-07-08' };
const compared = printContext({ ...input, baseline });
for (const r of compared.rows) {
  assert.equal(r.values.startVar, '7');
  assert.equal(r.values.finishVar, '7');
}
assert.equal(compared.rows.at(-1).baseFinish, '2024-11-13');
const rich = datasets.construction();
rich.dataDate = 4;
Object.assign(rich.activities[2], { blStart: 0, blFinish: 4, actCost: 75, phys: 30, vol: { plan: 50, done: 15, unit: 'm' },
  cstr: { type: 'FNLT', day: 9 }, cstr2: { type: 'SNET', day: 0 }, asg: [{ rsrc: 'LAB', actual: 24 }], _private: 'OMIT' });
rich.ext = {
  F16: { userFields: [{ label: 'Area' }, { label: 'Private key' }], values: { A3: { Area: 'North', 'Private key': 'OMIT' } },
    codeTypes: [{ name: 'Region' }, { name: 'Owner', private: true }], codes: { A3: { Region: 'West', Owner: 'OMIT' } } },
  F49: { fields: [{ code: 'Zone', name: 'Zone', type: 'text' }, { code: 'Flag', name: 'Flag', type: 'note' },
    { code: 'Double', name: 'Double duration', type: 'number', byFormula: true, formula: 'Duration * 2' }], values: { A3: { Zone: 'B', Flag: 'OMIT' } } },
  private: { detail: 'OMIT' },
};
const enriched = { project: rich, cpm: solveCPM(rich), startISO };
const snapshot = structuredClone(enriched);
const print = printContext(enriched);
assert.deepEqual(enriched, snapshot);
assert.equal(print.dataDate, '2024-07-19');
assert.deepEqual(print.cards, []);
assert.equal(print.name, rich.name);
const a3 = print.rows[2].values;
assert.deepEqual([a3.baseStart, a3.baseFinish, a3.constraintDate, a3.constraintDate2], [startISO, '2024-07-18', '2024-07-23', startISO]);
assert.deepEqual([a3.qty, a3.unit, a3.doneQty, a3.remainQty, a3.pct, a3.actualCost, a3.actualUnits], ['50','m','15','35','30%','75','24']);
assert.deepEqual([a3['uf.Zone'], a3['uf.Double'], a3['udf.Area'], a3['code.Region']], ['B','12','North','West']);
assert.doesNotMatch(JSON.stringify([print.columns, print.rows.map(r => r.values)]), /OMIT|Private key|code\.Owner|uf\.Flag/);
const saved = { ...project, ext: { F209: { slots: { project: 'one' }, list: [{ id: 'one', activities: [{ id: 'A3', start: 1, finish: 7 }] }] } } };
assert.equal(printContext({ ...input, project: saved }).rows[2].baseFinish, '2024-07-21');
const sparse = printContext({ ...input, cpm: { S: cpm.S, F: cpm.F } });
assert.equal(sparse.rows[0].tf, null);
assert.equal(sparse.rows[0].ff, null);
assert.equal(sparse.rows[0].values.tf, '');
console.log(`Print context: ${ctx.rows.length} activities, ${print.columns.length} columns, dates, logic, costs, baselines, custom fields and privacy passed.`);
