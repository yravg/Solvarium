// Help wave E1 (cost): fixed cost of assignments (help idh_fixasscost, audit 271) read by the cost calculation. Hand-computed:
// the fixed cost is the cost of the resource's work on the activity "regardless of its duration and volume" and of the number of units, so
// 500 on A|r|R1 adds exactly 500 to the fixed component whatever the duration or the units; nothing else moves.
// Usage: node scripts/test-help-e1-cost.mjs   (npm run test:help-e1-cost)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { makeCtx } from '../src/workspace/logic/ctx.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as PK from '../src/workspace/logic/propsKit.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m, tol = 1e-6) => { assert.ok(Math.abs(a - b) <= tol, m + ' expected ' + b + ' got ' + a); n++; };
const calc = (proj) => C.calcModel(C.seedModel(proj), makeCtx(proj, E.solveCPM(proj), '2024-07-15'));

const p0 = E.buildConstruction();
const a = p0.activities.find(x => x.dur >= 3 && Object.keys(x.req || {}).length), rid = Object.keys(a.req)[0], key = a.id + '|r|' + rid;
const base = calc(p0);
const set = (p, v, k = key) => { const r = PK.setProps(p, 'asg', [k], { fixedCost: v }); assert.ok(!r.error, 'setProps ' + r.error); return r.project; };

const p1 = set(p0, 500), c1 = calc(p1);
near(c1.components.FX.total - base.components.FX.total, 500, 'fixed cost of the assignment lands in the fixed component');
near(c1.total.total - base.total.total, 500, 'and in the project total, nothing else');
near(c1.byActivity[a.id].total - base.byActivity[a.id].total, 500, 'on its own activity');
ok(c1.lines.some(l => l.kind === 'assignment' && l.obj === key.replace('|r|', '|') && l.comp === 'FX'), 'booked as an assignment line');
near(c1.lines.filter(l => l.comp === 'FX' && l.obj === key.replace('|r|', '|')).reduce((s, l) => s + l.daily.reduce((t, d) => t + d[1], 0), 0), 500, 'the time-phased profile adds up to it');

// regardless of duration and of the number of units
const p2 = set({ ...p1, activities: p1.activities.map(x => (x.id === a.id ? { ...x, dur: x.dur + 2, req: { ...x.req, [rid]: x.req[rid] + 1 } } : x)) }, 500);
const b2 = calc({ ...p0, activities: p0.activities.map(x => (x.id === a.id ? { ...x, dur: x.dur + 2, req: { ...x.req, [rid]: x.req[rid] + 1 } } : x)) }), c2 = calc(p2);
near(c2.components.FX.total - b2.components.FX.total, 500, 'still 500 with a longer duration and one more unit');

// zero / cleared / unknown keys add nothing; a group sets every key
near(calc(set(p1, 0)).total.total, base.total.total, 'fixed cost 0 adds nothing');
near(calc(set(p0, 40, 'NOPE|r|R9')).total.total, base.total.total, 'a key of no activity adds nothing');
const b = p0.activities.find(x => x.id !== a.id && Object.keys(x.req || {}).length), kb = b.id + '|r|' + Object.keys(b.req)[0];
const pg = PK.setProps(p0, 'asg', [key, kb], { fixedCost: 100 }).project;
near(calc(pg).total.total - base.total.total, 200, 'a group of assignments carries 100 each');

// the label: the schema now says the calculation reads it
eq(PK.fieldInfo('asg', 'fixedCost').calc, true, 'schema marks fixed cost as used in calculation');
// no fixed component: not booked, reported
const noFx = { ...C.seedModel(p1), components: C.seedModel(p1).components.filter(c => c.id !== 'FX') };
ok(C.calcModel(noFx, makeCtx(p1, E.solveCPM(p1), '2024-07-15')).issues.some(i => /fixed cost/i.test(i.text)), 'without a fixed component it is reported, not lost silently');
console.log('help-e1-cost: ' + n + ' checks passed');
