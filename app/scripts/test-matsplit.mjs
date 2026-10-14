// Material Gantt Actual / Remaining on Spider's own rule (owner, 14 Oct): per activity and material the file keeps Fact (actual) and Plan (remaining),
// Total = Plan + Fact. Hand numbers on synthetic data: importer keeps the pairs, 'spider' mode splits by Fact share (the 1km road Trench Excavation
// shape: Plan 8415, Fact 1657.5, Total 10072.5), 'date' mode is the old data-date split, a pair without a row falls back to the date split.
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';
import * as M from '../src/workspace/logic/materials.js';
import { materialGantt } from '../src/analysis/gantt/expandRows.js';
import { spiderModelExt } from '../src/io/spiderModel.js';

let n = 0; const near = (a, b, m) => { assert.ok(Math.abs(a - b) < 1e-6, m + ' expected ' + b + ' got ' + a); n++; };
const p = E.buildConstruction(), cpm = E.solveCPM(p); p.dataDate = 10;
const ctx = makeCtx(p, cpm, '2024-07-15');
let model = M.emptyMaterials(), r = M.addMaterial(model, { code: 'M1', name: 'Fuel', unit: 'l', price: 2 }); model = r.model; const id = r.id;
for (const [obj, qty] of [['A3', 100], ['A4', 40]]) { r = M.addEntry(model, { mat: id, kind: 'activity', obj, mode: 'fixed', qty, timing: 'start' }); assert.ok(r.ok, r.error); model = r.model; }
const kid = (g, a) => g.mats[0].kids.find(k => k.code === a);

let g = materialGantt(model, ctx);
near(kid(g, 'A3').cons.a, 100, 'no Spider split: A3 starts before the data date, all actual'); near(kid(g, 'A4').cons.r, 40, 'no Spider split: A4 all remaining');

model = { ...model, spiderSplit: { ['A3|' + id]: { fact: 25, plan: 75 }, ['A4|' + id]: { fact: 0, plan: 40 } } };
g = materialGantt(model, ctx);
near(kid(g, 'A3').cons.a, 25, 'A3 actual = the file Fact'); near(kid(g, 'A3').cons.r, 75, 'A3 remaining = the file Plan'); near(kid(g, 'A3').cost.r, 150, 'A3 remaining cost = Plan 75 x 2');
near(kid(g, 'A4').cons.r, 40, 'plan-only pair stays remaining');
near(g.mats[0].row.cons.a, 25, 'parent adds up'); near(g.mats[0].row.cons.r, 115, 'parent remaining'); near(g.root.cost.r, 230, 'root cost');
g = materialGantt(model, ctx, 'date');
near(kid(g, 'A3').cons.a, 100, "mode 'date' keeps the data-date split");
g = materialGantt({ ...model, spiderSplit: { ['A3|' + id]: { fact: 0, plan: 0 } } }, ctx);
near(kid(g, 'A3').cons.a, 100, 'a pair with neither Fact nor Plan falls back to the date split');

// importer: Fact / Plan of activitiesMaterials kept per activity and material
const sp = { activities: [{ Code: 'trn', Name: 'Trench', Calen: 'c' }], resources: [], materials: [{ Code: 'Fuel', Name: 'Fuel', Unit: 'l' }],
  activitiesMaterials: [{ OperCode: 'trn', MatCode: 'Fuel', Plan: '8415', Fact: '1657.5', Total: '10072.5' }, { OperCode: 'trn', MatCode: 'Nope', Plan: '1' }] };
const ext = spiderModelExt(sp, { activities: [{ id: 'trn' }], resources: [] });
const sps = ext.ext && ext.ext.F59 && ext.ext.F59.spiderSplit;
assert.deepEqual(sps, { 'trn|sp_Fuel': { fact: 1657.5, plan: 8415 } }); n++;
console.log('matsplit: ' + n + ' checks passed');
