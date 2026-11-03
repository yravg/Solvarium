// ALICE recipe editing (docs/roadmap/alice-parity.md G2, G3, G22, G23): recipe status (Incomplete / N Warnings), Copy, Delete, operation edits,
// selective import (new recipes added, existing updated by name, pool entries overridden), a recipe library across projects, the layered
// graph of a recipe (Previous Elements -> operations -> Next Elements), and rebuilding the schedule from the edited model. Usage: npm run test:alice
import { parseRecipeMatrix, recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { recipeStatus, copyRecipe, deleteRecipe, updateOp, mergeRecipes, recipeGraph, libraryAdd, fromLibrary, rebuild } from '../src/analysis/alice/recipeEdit.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

const H = ['Recipe Name', 'Recipe Type', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
const rows = [H,
  ['Footing', 'Construction', 1, 'Excavate', '^FS', 'Dig Crew', 1, 1, '16'],
  ['Footing', 'Construction', 2, 'Pour', '1FS', 'Concrete Crew', 1, 2, '16/num_crews'],
  ['Footing', 'Construction', 3, 'Cure', '2FaS,$FS', '', 1, 1, '48'],
  ['Column', 'Construction', 1, 'Erect', '^FS,$FS', 'Steel Crew', 1, 1, ''],
  ['Crane', 'Temporary', 1, 'Erect crane', '^FS,$FS', 'Crane Crew', 1, 1, 'el.$.Height/2']];
const m = parseRecipeMatrix(rows, []);

const st = Object.fromEntries(m.recipes.map(r => [r.name, recipeStatus(r)]));
ok(st.Footing.state === 'warning' && st.Footing.warnings.some(w => /FaS/.test(w)), 'exact-tie link -> Warning (as ALICE)');
ok(st.Column.state === 'incomplete' && st.Column.warnings.some(w => /duration/i.test(w)), 'missing duration -> Incomplete');
ok(st.Crane.state === 'ok', 'a formula over element properties is fine until it meets an element');

const c = copyRecipe(m, 1);
ok(c.recipes.length === 4 && c.recipes[3].name === 'Footing (copy)' && c.recipes[3].uid === 4 && c.recipes[3].ops.length === 3 && m.recipes.length === 3, 'Copy: new identifier and name, model untouched');
ok(c.recipes[3].ops[0] !== m.recipes[0].ops[0], 'Copy is deep');
const d = deleteRecipe(m, 2);
ok(d.model.recipes.length === 2 && d.model.recipes.every(r => r.uid !== 2), 'Delete');
const withExt = { ...m, recipes: m.recipes.map(r => r.uid === 3 ? { ...r, ops: r.ops.map(o => ({ ...o, external: '1.3FS' })) } : r) };
ok(deleteRecipe(withExt, 1).warnings.some(w => /Crane/.test(w)), 'Delete warns when another recipe links to it');
const u = updateOp(m, 2, 1, { duration: '8', crew: 'Steel Crew' });
ok(u.recipes[1].ops[0].duration === '8' && recipeStatus(u.recipes[1]).state === 'ok' && m.recipes[1].ops[0].duration === '', 'edit an operation: Column becomes complete');

const incoming = parseRecipeMatrix([H, ['Column', 'Construction', 1, 'Erect', '^FS,$FS', 'Steel Crew', 1, 1, '24'], ['Beam', 'Construction', 1, 'Lift', '^FS,$FS', 'Steel Crew', 1, 1, '8']],
  [['Crew', 'Qty. Available', '$/ hour'], ['Steel Crew', 4, 99]]);
const mg = mergeRecipes(m, incoming, ['Column', 'Beam']);
ok(mg.recipes.length === 4 && mg.recipes.find(r => r.name === 'Column').ops[0].duration === '24' && mg.recipes.find(r => r.name === 'Column').uid === 2, 'existing recipe updated by name, identifier kept');
ok(mg.recipes.find(r => r.name === 'Beam').uid === 4 && mg.pool.crews.find(x => x.name === 'Steel Crew').qty === 4, 'new recipe appended; pool entry overridden by the new data');
ok(mergeRecipes(m, incoming, ['Beam']).recipes.find(r => r.name === 'Column').ops[0].duration === '', 'only the selected recipes are taken');

const lib = libraryAdd(libraryAdd([], m.recipes[0]), { ...m.recipes[0], ops: [] });
ok(lib.length === 1 && lib[0].ops.length === 0, 'library keeps one recipe per name, the latest wins');
const fl = fromLibrary(m, libraryAdd([], m.recipes[0]), 'Footing');
ok(fl.recipes.length === 4 && fl.recipes[3].name === 'Footing (2)', 'taking a library recipe into a project that has the name: renamed, not overwritten');

const g = recipeGraph(m.recipes[0]);
ok(JSON.stringify(g.nodes.map(x => [x.id, x.layer])) === JSON.stringify([['^', 0], [1, 1], [2, 2], [3, 3], ['$', 4]]), 'graph layers: Previous Elements, ops in order, Next Elements');
ok(g.edges.some(e => e.from === 2 && e.to === 3 && e.label === 'FaS 0') && g.edges.some(e => e.from === 3 && e.to === '$'), 'edge labels type + lag, $ link to Next Elements');

const built = recipeProject(m, { elements: [{ id: 'F1', recipe: 1 }, { id: 'F2', recipe: 1, supports: ['F1'] }] });
ok(built.project.alice.model && built.project.alice.elements.length === 2, 'the project keeps its recipe model and elements');
const re = rebuild({ ...built.project, alice: { ...built.project.alice, adjacency: [{ name: 'g', elements: ['F1', 'F2'], links: [['F1', 'F2']], starts: ['F1'] }] } }, u);
ok(re.project.activities.find(a => a.id === 'F2.^').preds.length > 0 && re.project.alice.adjacency.length === 1 && re.project.alice.model === u, 'rebuild from the edited model keeps elements, supports and adjacency groups');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
