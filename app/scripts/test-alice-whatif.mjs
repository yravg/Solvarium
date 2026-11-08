// ALICE What If (G25) and solution card (G12), docs/roadmap/alice-parity.md: a scenario changes crews / equipment counts (LABOR, EQUIPMENT),
// reusable material stock (MATERIALS) and production rates (RATES, the schedule is rebuilt from the recipes), or saturates every resource;
// each is scored as working days + cost, and compared with the base (deltas as on the card: "+$53m, -32 days"). Usage: npm run test:alice
import { parseRecipeMatrix, recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { evaluate, whatIf, compare } from '../src/analysis/alice/whatIf.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
const rows = [H, ['Slab', 1, 'Form', '^FS', 'Carpenters', 1, 1, '16'], ['Slab', 2, 'Pour', '1FS,$FS', 'Concrete Crew', 1, 1, 'el.$.Volume/pr.pour_rate']];
const pool = [['Crew', 'Qty. Available', '$/ hour', 'Production Rate', 'Qty/hr'], ['Carpenters', 1, 50, 'Pour rate', 10], ['Concrete Crew', 1, 80, '', '']];
const model = parseRecipeMatrix(rows, pool);
const els = ['A', 'B', 'C', 'D'].map(id => ({ id, recipe: 1, props: { Volume: 160 } }));
const { project } = recipeProject(model, { elements: els, hoursPerDay: 8 });
const dur = (p, id) => p.activities.find(a => a.id === id).dur;

const base = evaluate(project);
ok(base.ok && base.finish > 0 && base.cost > 0, `base: ${base.finish} wd, cost ${base.cost}`);
const two = whatIf(project, { caps: { carpenters: 2, concrete_crew: 2 } });
ok(two.ok && two.finish < base.finish, `two crews each finish sooner: ${two.finish} < ${base.finish}`);
ok(project.resources.find(r => r.id === 'carpenters').cap === 1, 'the base project is not changed');
const fast = whatIf(project, { rates: { 'Pour rate': 20 } });
ok(fast.ok && dur(fast.project, 'A.2') < dur(project, 'A.2'), `a faster pour rate rebuilds the pour shorter: ${dur(project, 'A.2')} -> ${fast.project && dur(fast.project, 'A.2')}`);
ok(fast.finish < base.finish, `faster pour finishes sooner: ${fast.finish} < ${base.finish}`);
const sat = whatIf(project, { saturate: true });
ok(sat.ok && sat.project.resources.every(r => r.cap >= 4) && sat.finish <= two.finish, `saturate: no crew waits, finish ${sat.finish}`);
const c = compare(base, two);
ok(c.days === two.finish - base.finish && Math.abs(c.cost - (two.cost - base.cost)) < 1e-6, `deltas: ${c.days} days, cost ${c.cost}`);
ok(whatIf(project, { caps: { nope: 3 } }).warnings.some(w => /nope/.test(w)), 'an unknown resource is warned, not silently dropped');
ok(whatIf(project, { caps: { carpenters: 0 } }).warnings.some(w => /carpenters/.test(w)), 'a count below 1 is refused with a warning');
const demand = (id) => project.activities.reduce((s, a) => s + ((a.req || {})[id] || 0), 0);
const ids = project.resources.map(r => r.id), lock = ids[0], capOf = (p, id) => p.resources.find(r => r.id === id).cap;
const held = whatIf(project, { saturate: true, locked: [lock] });
ok(held.ok && capOf(held.project, lock) === capOf(project, lock), 'a locked resource keeps its cap');
ok(ids.filter(id => id !== lock).every(id => capOf(held.project, id) === Math.max(capOf(project, id), demand(id))), 'the other resources rise to total demand');
ok(whatIf(project, { saturate: true, locked: ['ghost'] }).warnings.some(w => /no resource ghost/.test(w)), 'a locked id that is not a resource warns');
const all = whatIf(project, { saturate: true, locked: ids });
ok(all.ok && all.finish === base.finish && ids.every(id => capOf(all.project, id) === capOf(project, id)), 'all locked equals the base finish (' + base.finish + ')');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
