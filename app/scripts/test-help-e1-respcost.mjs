// Help wave E1 (resource cost periods, help idh_respercost, audit 127-129 / resource period): a cost period gives the resource another cost per day from its Start
// to its Finish (inclusive), repeats weekly / monthly / yearly, and counts only while "Use in calculations" is on. Hand-computed on the construction demo:
// a period at twice the resource's day rate doubles the resource cost of exactly the days it covers; a period of the same rate, a period switched off,
// a period outside the activity and a resource without periods change nothing.
// Usage: node scripts/test-help-e1-respcost.mjs   (npm run test:help-e1-respcost)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { makeCtx, dayToIso } from '../src/workspace/logic/ctx.js';
import * as C from '../src/workspace/logic/costModel.js';
import * as PK from '../src/workspace/logic/propsKit.js';
import * as PE from '../src/workspace/logic/periods.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m, tol = 1e-6) => { assert.ok(Math.abs(a - b) <= tol, m + ' expected ' + b + ' got ' + a); n++; };
const START = '2024-07-15';
const calc = (proj) => C.calcModel(C.seedModel(proj), makeCtx(proj, E.solveCPM(proj), START));
const p0 = E.buildConstruction();
const a = p0.activities.find(x => x.dur >= 3 && Object.keys(x.req || {}).length), rid = Object.keys(a.req)[0], rate = p0.resources.find(r => r.id === rid).rate;
ok(rate > 0, 'fixture: a resource with a day rate');
const base = calc(p0);
const resLine = (c, act = a.id) => c.lines.find(l => l.obj === act + '|' + rid && l.comp === 'RES');
const days = resLine(base).daily.map(d => d[0]);
ok(days.length >= 3, 'fixture: the activity runs on 3 or more days');
const iso = (t) => dayToIso(START, t);
const withAvail = (p, list) => ({ ...p, ext: { ...(p.ext || {}), F57: { ...((p.ext || {}).F57 || {}), avail: { ...((((p.ext || {}).F57) || {}).avail || {}), [rid]: list } } } });
const per = (o = {}) => ({ id: 'p1', start: iso(days[0]), finish: iso(days[0]), qty: String(p0.resources.find(r => r.id === rid).cap), cost: String(2 * rate), repeat: 'none', ...o });

// one day at double cost: only that day doubles
const c1 = calc(withAvail(p0, [per()])), d0 = resLine(base).daily, d1 = resLine(c1).daily;
near(d1[0][1], 2 * d0[0][1], 'the covered day costs double');
for (let k = 1; k < d0.length; k++) near(d1[k][1], d0[k][1], 'day ' + k + ' outside the period is unchanged');
near(c1.total.total - base.total.total, d0[0][1], 'the project total moves by the one day only');

// the whole stretch, and a longer period over the activity
const all = calc(withAvail(p0, [per({ finish: iso(days[days.length - 1]) })]));
near(resLine(all).plan, 2 * resLine(base).plan, 'a period over the whole activity doubles its resource cost');
// the same rate or a period outside the activity changes nothing
near(calc(withAvail(p0, [per({ cost: String(rate) })])).total.total, base.total.total, 'a period at the base rate changes nothing');
near(calc(withAvail(p0, [per({ start: '2030-01-01', finish: '2030-01-05' })])).total.total, base.total.total, 'a period outside the plan changes nothing');
near(calc(withAvail(p0, [per({ cost: '' })])).total.total, base.total.total, 'a period without a cost keeps the base');
// repeat weekly: the same weekday of the next week is covered too
const w = calc(withAvail(p0, [per({ repeat: 'weekly' })])), wd = resLine(w).daily;
days.forEach((t, k) => { const covered = PE.periodCovers(per({ repeat: 'weekly' }), PE.parseDay(iso(t))) != null; near(wd[k][1], covered ? 2 * d0[k][1] : d0[k][1], 'weekly repeat, day ' + k); });
// Use in calculations off (F104 resource period, key RES|period id) -> the period is ignored; on again -> counted
const off = PK.setProps(withAvail(p0, [per()]), 'resPeriod', [rid + '|p1'], { use: false });
ok(!off.error, 'setProps use ' + off.error);
near(calc(off.project).total.total, base.total.total, 'a period switched off in its properties is ignored');
// the period's cost components in its properties replace the single cost: 3 components of 10 / 20 / 30 per day
const comps = PK.setProps(withAvail(p0, [per({ cost: '' })]), 'resPeriod', [rid + '|p1'], { comps: [{ comp: 'RES', value: 10 }, { comp: 'X', value: 20 }, { comp: 'Y', value: 30 }] });
ok(!comps.error, 'setProps comps');
const cp = resLine(calc(comps.project)).daily;
near(cp[0][1] / d0[0][1], 60 / rate, 'the day costs the sum of the period components (60 per day)');
// the assignment rows (Gantt, F17, reports) price the same way when given the plan: S / F by activity id, day0 in ms
const RM = await import('../src/workspace/logic/resModel.js');
const sol = E.solveCPM(p0), day0 = Date.UTC(2024, 6, 15), plan = { S: sol.S, F: sol.F, day0 };
const rowOf = (p, o) => RM.readAssignments(p, o).rows.find(r => r.act === a.id && r.code === rid);
const s0 = Math.floor(sol.S[a.id]), e0 = Math.ceil(sol.F[a.id]);
const dbl = withAvail(p0, [per({ start: iso(s0), finish: iso(s0) })]);
near(rowOf(dbl, { plan }).cost / rowOf(p0, { plan }).cost, 1 + 1 / (e0 - s0), 'one doubled day of ' + (e0 - s0) + ' raises the assignment cost by 1 / ' + (e0 - s0));
near(rowOf(dbl).cost, rowOf(p0).cost, 'without a plan the base day rate applies');
near(rowOf(withAvail(p0, [per({ start: iso(s0), finish: iso(e0), cost: String(3 * rate) })]), { plan }).cost / rowOf(p0, { plan }).cost, 3, 'a period over the whole activity at three times the rate: 3 x');
console.log('help-e1-respcost: ' + n + ' checks passed');
