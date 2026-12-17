// FEAT-09 distribution curves (workspace/logic/curves.js) in the cost spread (workspace/logic/costModel.js): uniform leaves every number as it
// was, front / back / bell move cost and hours inside the activity's days with the same total, and engine levelling never reads a curve.
// Usage: npm run test:curves
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as K from '../src/workspace/logic/curves.js';
import ws from '../src/i18n/ws/pl4g.json' with { type: 'json' };

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m, tol = 1e-6) => { assert.ok(Math.abs(a - b) <= tol, m + ' expected ' + b + ' got ' + a); n++; };
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// weights
eq(K.curveWeights('uniform', 4), [1, 1, 1, 1], 'uniform = even');
eq(K.curveWeights(undefined, 3), [1, 1, 1], 'no curve = even');
for (const c of ['front', 'back', 'bell']) near(sum(K.curveWeights(c, 7)), 7, c + ' weights keep the total');
const fr = K.curveWeights('front', 5), bk = K.curveWeights('back', 5), bl = K.curveWeights('bell', 5);
ok(fr[0] > fr[4] && bk[4] > bk[0], 'front-loaded starts high, back-loaded ends high');
ok(bl[2] > bl[0] && bl[2] > bl[4] && Math.abs(bl[0] - bl[4]) < 1e-9, 'bell peaks in the middle, symmetric');
eq(K.curveWeights('front', 1), [1], 'a one-day activity takes it all on its day');
const custom = Array.from({ length: 21 }, (_, i) => (i < 10 ? 0 : 1));
const cw = K.curveWeights(custom, 4); ok(cw[0] === 0 && cw[3] > 0 && Math.abs(sum(cw) - 4) < 1e-9, '21 custom points (P6 RSRCCURVDATA shape) are honoured');
ok(!K.validCurve([1, 2, 3]) && !K.validCurve('steep') && K.validCurve('bell') && K.validCurve(custom), 'only known names or 21 non-negative points');

// setCurve on the project
const p0 = E.buildConstruction(), a = p0.activities.find(x => x.dur >= 5 && Object.keys(x.req || {}).length);
const set = K.setCurve(p0, a.id, 'front');
ok(set.ok && set.project.activities.find(x => x.id === a.id).curve === 'front' && !p0.activities.find(x => x.id === a.id).curve, 'setCurve returns an edited copy');
ok(!('curve' in K.setCurve(set.project, a.id, 'uniform').project.activities.find(x => x.id === a.id)), 'uniform removes the field');
eq(K.setCurve(p0, 'nope', 'bell').ok, false, 'unknown activity refused');

// cost spread: rate card line of that activity
const rated = { ...p0, resources: p0.resources.map(r => ({ ...r, rate: 100 })) };
const lineOf = (proj) => { const cpm = E.solveCPM(proj), calc = C.calcModel(C.seedModel(proj), makeCtx(proj, cpm, '2024-07-15')); return { calc, lines: calc.lines.filter(l => l.act === a.id && l.kind === 'assignment') }; };
const u = lineOf(rated), f = lineOf(K.setCurve(rated, a.id, 'front').project), b = lineOf(K.setCurve(rated, a.id, 'back').project);
near(f.calc.total.total, u.calc.total.total, 'project total unchanged by a curve', 1e-6);
near(sum(f.lines.map(l => l.total)), sum(u.lines.map(l => l.total)), 'activity total unchanged', 1e-6);
const first = (r) => r.lines[0].daily[0][1], last = (r) => r.lines[0].daily.at(-1)[1];
near(first(u), last(u), 'uniform: same cost each day');
ok(first(f) > first(u) && last(f) < last(u), 'front-loaded: more on the first day, less on the last');
ok(first(b) < first(u) && last(b) > last(u), 'back-loaded: the other way');
near(sum(f.lines[0].daily.map(d => d[1])), sum(u.lines[0].daily.map(d => d[1])), 'time-phased series keeps its sum');
// an activity cost entry follows the curve too
{ const m0 = C.addComponent(C.seedModel(rated), { code: 'LS', basis: 'fixed' }).model, comp = m0.components.find(c => c.code === 'LS').id;
  const m = C.addEntry(m0, { comp, kind: 'activity', obj: a.id, fix: 1000 }).model;
  const run = (proj) => C.calcModel(m, makeCtx(proj, E.solveCPM(proj), '2024-07-15')).lines.find(l => l.entry && l.act === a.id);
  const lu = run(rated), lb = run(K.setCurve(rated, a.id, 'bell').project);
  near(lb.total, lu.total, 'a lump sum on the activity keeps its total'); ok(lb.daily[Math.floor(lb.daily.length / 2)][1] > lu.daily[Math.floor(lu.daily.length / 2)][1], 'and is heavier mid-activity on a bell'); }

// engine untouched: levelling reads no curve
const curved = K.setCurve(rated, a.id, 'bell').project;
eq(E.airl(curved, E.makeOrder(curved, 'LST')).makespan, E.airl(rated, E.makeOrder(rated, 'LST')).makespan, 'levelling result unchanged by a curve');
ok(!readFileSync(new URL('../src/engine/engine.js', import.meta.url), 'utf8').includes('.curve'), 'engine.js never reads a curve');
{ const S = await import('../src/projects/store.js'); eq(S.reviveProject(E, S.serializeProject(curved)).activities.find(x => x.id === a.id).curve, 'bell', 'the curve is saved with the version'); }

// UI + strings
const insp = readFileSync(new URL('../src/workspace/shell/InspectorBody.jsx', import.meta.url), 'utf8');
ok(insp.includes('data-testid="insp-curve"') && insp.includes('setCurve(p, id, e.target.value)'), 'the inspector Resources tab sets the curve through one commit');
for (const k of ['curve', 'curve_uniform', 'curve_front', 'curve_back', 'curve_bell', 'curve_custom']) ok(ws.en['ws.insp.' + k] && ws.id['ws.insp.' + k], k + ' in EN and ID');
console.log('curves: ' + n + ' checks passed');
