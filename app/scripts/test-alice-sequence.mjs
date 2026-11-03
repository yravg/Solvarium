// ALICE supports as a kept sequence (G16, docs/roadmap/alice-parity.md; Recipes video, ETH talk 31:28): the planner fixes an order between
// elements (A before B before C); it is hard logic, so every search (strategy generator, adjacency fronts, What If) keeps it while it varies
// the rest, and the best order of any search replays identically through plain airl(project, order). Usage: npm run test:alice
import { parseRecipeMatrix, recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { setSequences, rebuild } from '../src/analysis/alice/recipeEdit.js';
import { solveAdjacency } from '../src/analysis/alice/adjacency.js';
import { whatIf } from '../src/analysis/alice/whatIf.js';
import { generateStrategies } from '../src/workspace/logic/generate.js';
import { airl, makeOrder } from '../src/engine/engine.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
const model = parseRecipeMatrix([H, ['Slab', 1, 'Form', '^FS', 'Carpenters', 1, 2, '16/num_crews'], ['Slab', 2, 'Pour', '1FS,$FS', 'Concrete Crew', 1, 1, '8']],
  [['Crew', 'Qty. Available', '$/ hour'], ['Carpenters', 2, 50], ['Concrete Crew', 2, 80]]);
const base = recipeProject(model, { elements: ['A', 'B', 'C', 'D'].map(id => ({ id, recipe: 1 })) }).project;
const firstStart = (p, res, el) => Math.min(...p.activities.filter(a => a.alice && a.alice.element === el && a.alice.num).map(a => res.S[a.id]));
const lastFinish = (p, res, el) => Math.max(...p.activities.filter(a => a.alice && a.alice.element === el && a.alice.num).map(a => res.F[a.id]));
const kept = (p, res) => lastFinish(p, res, 'C') <= firstStart(p, res, 'A') && lastFinish(p, res, 'A') <= firstStart(p, res, 'B');

const free = airl(base, makeOrder(base, 'LST'));
ok(free.ok && !kept(base, free), 'without a sequence the plan runs elements side by side');
const s = setSequences(base, [['C', 'A', 'B']]);
ok(s.ok && s.project.alice.sequences.length === 1 && base.alice.sequences === undefined, 'the sequence C > A > B is stored on a copy');
const res = airl(s.project, makeOrder(s.project, 'LST'));
ok(res.ok && kept(s.project, res), 'the plan keeps C before A before B');
ok(s.project.alice.elements.every(e => !(e.supports || []).length), 'the elements keep their own supports; the sequence is applied on top, so it can be removed');
const rb = rebuild(s.project, model).project;
ok(kept(rb, airl(rb, makeOrder(rb, 'LST'))), 'a rebuild from the recipes keeps the sequence');
const off = setSequences(s.project, []);
ok(off.ok && !kept(off.project, airl(off.project, makeOrder(off.project, 'LST'))), 'removing it frees the order again');

const g = generateStrategies(s.project, { budgetMs: 1500, maxStrategies: 4 });
ok(g.strategies.length > 0 && g.strategies.every(x => { const r = airl(x.project, x.order); return r.ok && r.makespanWd === x.finish && kept(x.project, r); }), `generated strategies (${g.strategies.length}) keep the sequence and replay identically through airl`);
const adj = solveAdjacency(s.project, [{ name: 'g', elements: ['A', 'B', 'C', 'D'], links: [['C', 'A'], ['A', 'B'], ['C', 'D']], starts: ['C'] }], { tries: 20 });
ok(adj.ok && kept(adj.project, airl(adj.project, adj.order)) && airl(adj.project, adj.order).makespanWd === adj.finish, 'adjacency fronts keep it and replay identically');
ok(!solveAdjacency(s.project, [{ name: 'g', elements: ['A', 'B', 'C', 'D'], links: [['A', 'B'], ['B', 'C'], ['C', 'D']], starts: ['C'] }], { tries: 20 }).ok, 'fronts that would open B before A contradict the sequence and are refused, not broken');
const w = whatIf(s.project, { saturate: true });
ok(w.ok && kept(w.project, w.res), 'a What If keeps it');

ok(!setSequences(base, [['A', 'X']]).ok && /X/.test(setSequences(base, [['A', 'X']]).error), 'an unknown element is refused, named');
ok(!setSequences(base, [['A', 'B', 'A']]).ok, 'an element twice in one sequence is refused');
ok(!setSequences(base, [['A', 'B'], ['B', 'A']]).ok, 'sequences that loop are refused');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
