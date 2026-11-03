// ALICE manage update (G27, docs/roadmap/alice-parity.md; ETH talk 35:35): after progress, only the work left is re-planned. Completed and
// started operations keep their actual dates and the data date through a rebuild from the recipes, a What If scenario and the strategy
// generator; nothing new starts before the data date. Usage: npm run test:alice
import { parseRecipeMatrix, recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { rebuild, updateOp } from '../src/analysis/alice/recipeEdit.js';
import { whatIf } from '../src/analysis/alice/whatIf.js';
import { generateStrategies } from '../src/workspace/logic/generate.js';
import { airl, makeOrder } from '../src/engine/engine.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
const rows = [H, ['Slab', 1, 'Form', '^FS', 'Carpenters', 1, 2, '16/num_crews'], ['Slab', 2, 'Pour', '1FS,$FS', 'Concrete Crew', 1, 1, '16']];
const model = parseRecipeMatrix(rows, [['Crew', 'Qty. Available', '$/ hour'], ['Carpenters', 1, 50], ['Concrete Crew', 1, 80]]);
const built = recipeProject(model, { elements: ['A', 'B', 'C'].map(id => ({ id, recipe: 1 })) }).project;
// progress at day 5: A done (form 0-2, pour 2-4), B form started day 4 with 1 day left
const progress = { 'A.^': { status: 'Complete', actStart: 0, actFinish: 0 }, 'A.1': { status: 'Complete', actStart: 0, actFinish: 2 }, 'A.2': { status: 'Complete', actStart: 2, actFinish: 4 }, 'B.^': { status: 'Complete', actStart: 4, actFinish: 4 }, 'B.1': { status: 'Active', actStart: 4, remain: 1 } };
const project = { ...built, dataDate: 5, activities: built.activities.map(a => (progress[a.id] ? { ...a, ...progress[a.id] } : a)) };
const kept = (p) => Object.entries(progress).every(([id, f]) => { const a = p.activities.find(x => x.id === id); return a && Object.entries(f).every(([k, v]) => a[k] === v); }) && p.dataDate === 5;
const honoured = (p) => { const res = airl(p, makeOrder(p, 'LST')); return res.ok && res.F['A.2'] === 4 && p.activities.filter(a => !a.status).every(a => res.S[a.id] >= 5); };

ok(honoured(project), 'the progressed schedule itself: actuals fixed, remaining work from the data date');
const re = rebuild(project, updateOp(model, 1, 2, { duration: '24' })).project;
ok(kept(re), 'a rebuild from edited recipes keeps status, actual dates, remaining days and the data date');
ok(honoured(re) && re.activities.find(a => a.id === 'C.2').dur === 3, 'and re-plans only the work left (C pour now 3 days)');
const w = whatIf(project, { caps: { carpenters: 2 } });
ok(w.ok && kept(w.project) && honoured(w.project), 'a What If keeps the progress');
const g = generateStrategies(project, { budgetMs: 1500, maxStrategies: 4 });
ok(g.strategies.length > 0 && g.strategies.every(s => honoured(s.project)), `generated strategies (${g.strategies.length}) never move done work or start before the data date`);

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
