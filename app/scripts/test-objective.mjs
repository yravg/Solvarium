// OPT-004 objective builder + OPT-001 strict mode (src/analysis/optimize/objective.js)
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { buildObjective, optimizeObjective, normalizeSpec } from '../src/analysis/optimize/objective.js';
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

// engine untouched: the clash check baseline still holds on this instance
const bl = JSON.parse(readFileSync(new URL('../../docs/references/airl-baseline.json', import.meta.url), 'utf8'));
ok(JSON.stringify(['LST', 'LFT', 'SLK', 'ES', 'MTS'].map(r => E.airl(j, E.makeOrder(j, r)).makespan)) === JSON.stringify(bl.psplib.j301_1), 'AIRL baseline unchanged by the builder');
console.log(`objective: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
