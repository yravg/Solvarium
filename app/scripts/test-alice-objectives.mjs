// ALICE ranked objectives (G10, docs/roadmap/alice-parity.md; "Optimization Objectives" page): objectives are ticked and dragged into an order,
// compared one after the other (lexicographic), not summed. spec.rank holds the order; the weighted spec without rank is unchanged. Usage: npm run test:alice
import * as E from '../src/engine/engine.js';
import { optimizeObjective, buildObjective, ALICE_PRESETS, compareScores } from '../src/analysis/optimize/objective.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const p = E.buildConstruction();
p.resources = p.resources.map(r => ({ ...r, rate: 100 }));

ok(compareScores([1, 5], [2, 0]) < 0 && compareScores([2, 0], [2, 1]) < 0 && compareScores(3, 4) < 0 && compareScores([1, 1], [1, 1]) === 0, 'lexicographic compare; plain numbers still compare');
const o = buildObjective({ rank: ['makespan', 'crews', 'idle'] });
const res = E.airl(p, E.makeOrder(p, 'LST')), sc = o.score(p, res), t = o.terms(p, res);
ok(Array.isArray(sc) && sc.length === 3 && sc[0] === t.makespan && sc[1] === t.crews && sc[2] === t.idle, 'ranked score = the terms in rank order');
ok(t.crews === p.resources.reduce((s, r) => s + Math.max(...res.usage[r.id]), 0), 'crews = sum of peak units per resource (number of crews needed)');
ok(t.compact > 0 && Number.isFinite(t.compact), 'compactness by WBS group: sum of group spans');

const base = optimizeObjective(p, { makespan: 1 }, { seed: 3, iters: 120 });
const ranked = optimizeObjective(p, { rank: ['makespan', 'idle'] }, { seed: 3, iters: 120 });
ok(ranked.ok && ranked.terms.makespan <= base.baseline.score, 'ranked: first key never worse than the best rule plan');
ok(ranked.terms.makespan === base.terms.makespan || ranked.terms.makespan < base.terms.makespan, 'ranked makespan-first finishes no later than makespan-only');
const idleFirst = optimizeObjective(p, { rank: ['idle', 'makespan'] }, { seed: 3, iters: 120 });
ok(idleFirst.terms.idle <= ranked.terms.idle, 'idle first gives no more idle than makespan first: ' + idleFirst.terms.idle + ' <= ' + ranked.terms.idle);

ok(Array.isArray(ALICE_PRESETS['ALICE Default']) && ALICE_PRESETS['ALICE Default'][0] === 'late', 'preset ALICE Default starts with constraint tardiness');
const pre = buildObjective({ preset: 'ALICE Default' });
ok(JSON.stringify(pre.spec.rank) === JSON.stringify(ALICE_PRESETS['ALICE Default']), 'preset expands into rank');
ok(buildObjective({ rank: ['makespan', 'nonsense'] }).spec.rank.join() === 'makespan', 'unknown rank keys dropped');

const t0 = Date.now(), quick = optimizeObjective(p, { rank: ['makespan'] }, { seed: 3, iters: 100000, budgetMs: 150 });
ok(quick.ok && Date.now() - t0 < 2000 && quick.tried < 100000, 'max run time (budgetMs) stops the search: ' + quick.tried + ' tries');
const again = optimizeObjective(p, { rank: ['makespan', 'idle'] }, { seed: 3, iters: 120 });
ok(JSON.stringify(again.order) === JSON.stringify(ranked.order), 'deterministic for a seed');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
