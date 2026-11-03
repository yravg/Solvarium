// ALICE operation settings (docs/roadmap/alice-parity.md): G9 "Operation Continuity" (not split across working periods; warned when longer
// than one working period of its calendar: the 10 h pour on 8 h days), G19 calendar override per operation (Default / Night Shift / Overtime,
// the crew keeps its own calendar elsewhere), G14 overtime as a lever for one crew. Usage: npm run test:alice
import { parseRecipeMatrix, recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { continuityCheck, setContinuity, setOperationCalendar, overtimeFor, WORKWEEKS } from '../src/analysis/alice/operations.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
const rows = [H, ['Slab', 1, 'Install rebar', '^FS', 'Rebar Crew', 1, 1, '32'], ['Slab', 2, 'Pour concrete', '1FS,$FS', 'Concrete Crew', 1, 1, '10'], ['Wall', 1, 'Pour wall', '^FS,$FS', 'Concrete Crew', 1, 1, '16']];
const { project } = recipeProject(parseRecipeMatrix(rows, []), { hoursPerDay: 8 });
const A = (p, id) => p.activities.find(a => a.id === id);

ok(A(project, 'Slab.2').dur === 2 && continuityCheck(project).length === 0, '10 h pour on 8 h days: 2 days, no warning while not continuous');
const c = setContinuity(project, 'Slab.2', true);
ok(A(c, 'Slab.2').intr.continuous === true && A(project, 'Slab.2').intr == null, 'continuity sets the engine flag (F69) on a copy');
const w = continuityCheck(c);
ok(w.length === 1 && w[0].id === 'Slab.2' && /10.*8/.test(w[0].message), 'continuous 10 h op on 8 h days is warned: ' + (w[0] && w[0].message));
const ot = setOperationCalendar(c, 'Slab.2', 'Overtime Calendar');
ok(WORKWEEKS['Overtime Calendar'] >= 10 && A(ot, 'Slab.2').dur === 1 && continuityCheck(ot).length === 0, 'Overtime Calendar on that op: fits in one day, warning gone');
ok(A(ot, 'Wall.1').dur === 2 && A(ot, 'Wall.1').alice.calendar == null, 'the same crew elsewhere keeps its own calendar');
ok(setOperationCalendar(c, 'Slab.2', 'Nope') === null, 'unknown calendar refused');
const crewOt = overtimeFor(project, 'concrete_crew');
ok(A(crewOt.project, 'Slab.2').dur === 1 && A(crewOt.project, 'Wall.1').dur === 2 && A(crewOt.project, 'Slab.1').dur === 4 && crewOt.changed.length === 2, 'overtime for the concrete crew: its ops on the overtime calendar, rebar crew unchanged');
ok(crewOt.premiumHours > 0, 'overtime hours counted for the premium: ' + crewOt.premiumHours);

const m2 = parseRecipeMatrix(rows, []);
m2.recipes[0].ops[1].continuous = true; m2.recipes[0].ops[1].calendar = 'Overtime Calendar';
const p2 = recipeProject(m2, { hoursPerDay: 8 }).project;
ok(A(p2, 'Slab.2').dur === 1 && A(p2, 'Slab.2').intr.continuous && A(p2, 'Slab.2').alice.calendar === 'Overtime Calendar' && continuityCheck(p2).length === 0, 'continuity and calendar set on the recipe operation survive a rebuild');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
