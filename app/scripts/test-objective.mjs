// OPT-004 objective builder + OPT-001 strict mode (src/analysis/optimize/objective.js)
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { buildObjective, optimizeObjective, normalizeSpec, mobilisation } from '../src/analysis/optimize/objective.js';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const j = E.buildFromSMText(readFileSync(new URL('../public/uploads/j30.sm/j301_1.sm', import.meta.url), 'utf8'), 'j301_1');
const c = E.buildConstruction();

// default spec = plain makespan: same score as the res makespan, never worse than the best one-shot rule
const o = buildObjective({});
const r0 = E.airl(j, E.makeOrder(j, 'LST'));
ok(o.score(j, r0) === r0.makespan, 'default spec scores the makespan');
ok(normalizeSpec({ makespan: -3, cost: 'x' }).makespan === 0 && normalizeSpec({ cost: 'x' }).cost === 0, 'normalize clamps negatives and junk');
const a = optimizeObjective(j, {}, { seed: 5, iters: 200 }), b = optimizeObjective(j, {}, { seed: 5, iters: 200 });
ok(a.ok && a.res.makespan === b.res.makespan && a.tried === b.tried, 'deterministic for a seed');
const best5 = Math.min(...['LST', 'LFT', 'SLK', 'ES', 'MTS'].map(r => E.airl(j, E.makeOrder(j, r)).makespan));
ok(a.res.makespan <= best5, `search ${a.res.makespan} <= best rule ${best5}`);
ok(a.res.makespan >= E.solveCPM(j).makespan, 'never below the critical path');

// strict: audited, carries the proof, same optimum on a clean project
const s = optimizeObjective(j, {}, { seed: 5, iters: 200, strict: true });
ok(s.ok && s.audit.ok && s.strict && s.strict.checkedLinks > 0 && s.strict.checkedResDays > 0 && !s.strict.fallback, 'strict returns a passed audit with its counts');
ok(s.res.makespan === a.res.makespan, 'strict equals normal on a project where every plan audits clean');
ok(optimizeObjective(j, {}, { seed: 5, iters: 20 }).strict === null, 'normal mode carries no strict block');

// weights change the choice: milestone penalty pulls a chosen activity earlier
const ids = c.activities.filter(x => x.dur > 0).map(x => x.id);
const base = optimizeObjective(c, {}, { seed: 3, iters: 300 });
const tgt = ids[Math.floor(ids.length / 2)], f0 = base.res.F[tgt];
const m = optimizeObjective(c, { makespan: 1, milestones: [{ id: tgt, target: Math.max(0, f0 - 10), late: 50 }] }, { seed: 3, iters: 300 });
ok(m.ok && m.res.F[tgt] <= f0, `milestone term does not push ${tgt} later (${f0} -> ${m.res.F[tgt]})`);
ok(m.terms.msDetail.length === 1 && m.terms.milestones >= 0, 'milestone detail reported');
const bonus = buildObjective({ makespan: 0, milestones: [{ id: tgt, target: 1000, early: -2 }] });
ok(bonus.score(c, base.res) < 0, 'early bonus (negative early) lowers the score');
const costRun = optimizeObjective(c, { makespan: 0, cost: 1 }, { seed: 3, iters: 200, strict: true });
ok(costRun.ok && costRun.terms.cost <= buildObjective({ cost: 1 }).terms(c, base.res).cost + 1e-6, 'cost objective is not worse on cost than the time plan');
ok(Number.isFinite(costRun.terms.late), 'late term finite');

// mobilisation (PlanLab: a crew that leaves site and comes back costs a mobilisation each time): bursts of use of a resource, split by more than `gap` idle days
const mp = { resources: [{ id: 'X' }, { id: 'Y' }, { id: 'Z' }] };
const mr = { ok: true, makespan: 8, F: {}, usage: { X: { 0: 1, 1: 1, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 1, 8: 1 }, Y: { 0: 2, 1: 2, 2: 2, 3: 0, 4: 0, 5: 2 }, Z: {} } };
ok(mobilisation(mp, mr, 3).events === 3 && mobilisation(mp, mr, 3).byRes.X === 2 && mobilisation(mp, mr, 3).byRes.Y === 1 && mobilisation(mp, mr, 3).byRes.Z === 0, 'X leaves for 5 idle days (> 3) and returns: 2 mobilisations; Y gaps 2 days: 1; unused Z: 0');
ok(mobilisation(mp, mr, 5).events === 2 && mobilisation(mp, mr, 1).byRes.Y === 2, 'the gap decides: 5 idle days are not above 5; 2 idle days are above 1');
ok(mobilisation(mp, mr).events === mobilisation(mp, mr, 5).events, 'default gap is 5 idle days');
ok(buildObjective({ makespan: 0, mobil: 100, mobilGap: 3 }).score(mp, mr) === 300 && buildObjective({ makespan: 0, mobil: 100, mobilGap: 3 }).terms(mp, mr).mobil === 3, 'objective: weight x events');
ok(buildObjective({ makespan: 1 }).score(mp, mr) === 8 && buildObjective({}).terms(mp, mr).mobil === 0, 'mobil weight 0 (the default): score unchanged');
ok(normalizeSpec({ mobil: -5, mobilGap: -2 }).mobil === 0 && normalizeSpec({ mobilGap: 'x' }).mobilGap === 5 && normalizeSpec({ mobilGap: 2.6 }).mobilGap === 3, 'normalize: weight >= 0, gap a whole number >= 0, default 5');
const mt = optimizeObjective(c, { makespan: 1, mobil: 3 }, { seed: 3, iters: 120 });
ok(mt.ok && Number.isFinite(mt.terms.mobil) && mt.terms.mobil === mobilisation(c, mt.res, 5).events, 'search with a mobilisation weight reports the events of its plan');

// engine untouched: the clash check baseline still holds on this instance
const bl = JSON.parse(readFileSync(new URL('../../docs/references/airl-baseline.json', import.meta.url), 'utf8'));
ok(JSON.stringify(['LST', 'LFT', 'SLK', 'ES', 'MTS'].map(r => E.airl(j, E.makeOrder(j, r)).makespan)) === JSON.stringify(bl.psplib.j301_1), 'AIRL baseline unchanged by the builder');
console.log(`objective: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
