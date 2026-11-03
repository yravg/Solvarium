// ALICE Recipe Matrix (G1 + G6 + G4, docs/roadmap/alice-parity.md): parse the Recipes + Resource pool sheets (all three header versions),
// build an engine project (one element per recipe, or the elements given, with their supports), export back, and modes for Min..Max crews.
// The ALICE sample books stay outside the repo: ALICE_RECIPE_DIR points at them, the real-file checks SKIP without it. Usage: npm run test:alice
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import * as E from '../src/engine/engine.js';
import { parseRecipeMatrix, recipeProject, exportRecipeMatrix, parsePrecedence, isRecipeMatrix } from '../src/analysis/alice/recipeMatrix.js';
import { csvRows } from '../src/analysis/alice/recipeMatrix.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };

// precedence grammar (header comment of the template + every sample cell)
const pp = parsePrecedence('3FS,2FS+4,^SS,$FS+2,4FaS');
ok(JSON.stringify(pp.links) === JSON.stringify([{ ref: 3, type: 'FS', lagH: 0 }, { ref: 2, type: 'FS', lagH: 4 }, { ref: '^', type: 'SS', lagH: 0 }, { ref: '$', type: 'FS', lagH: 2 }, { ref: 4, type: 'FaS', lagH: 0 }]) && !pp.errors.length, 'precedence: numbers, ^, $, lags in hours, exact-tie types');
ok(parsePrecedence('2XY').errors.length === 1 && parsePrecedence('').links.length === 0, 'bad link reported, empty cell = no link');
ok(JSON.stringify(parsePrecedence('15.1FS,4.5FS+8', true).links) === JSON.stringify([{ uid: 15, ref: 1, type: 'FS', lagH: 0 }, { uid: 4, ref: 5, type: 'FS', lagH: 8 }]), 'external links uid.number');

// synthetic matrix, newest (19-column) header with the sample books' stray spaces
const H = ['Unique recipe identifier', 'Recipe Name', 'Recipe Type', 'Number', 'Operation name', 'Precedence', 'External links', 'Subcontractor ', 'Crew Type ', 'Min. Crews Required', 'Max. Crews Required', 'Equipment type', 'Qty.  Equipment Required', 'Crane type', 'Material', 'Action', 'Qty.  Material Required', 'Production rate', 'ALICE duration (hours) '];
const R = (...c) => c;
const recipes = [H,
  R(1, 'Pile cap', 'CONSTRUCTION', 1, 'Excavate', '^FS', '', 'GW Co', 'Dig Crew', 1, 1, 'Excavator', '1', '', '', '', '', '', '2*8'),
  R(1, 'Pile cap', 'CONSTRUCTION', 2, 'Formwork', '1FS', '', 'GW Co', 'Carpenter Crew', 1, 2, '', '', '', 'Shutters', 'Requires', '1', '', '16/num_crews'),
  R(1, 'Pile cap', 'CONSTRUCTION', 3, 'Pour', '2FS+8', '', 'GW Co', 'Concrete Crew', 1, 1, 'Concrete Pump', 'num_crews', 'Crane A;Crane B', 'Concrete', 'Requires', 'el.volume', 'Concrete pour', 'el.volume/pr.concrete_pour'),
  R(1, 'Pile cap', 'CONSTRUCTION', 4, 'Strip', '3FaS,$FS', '', 'GW Co', 'Carpenter Crew', 1, 1, '', '', '', 'Shutters', 'Supplies', '1', '', '8'),
  R(2, 'Column', 'CONSTRUCTION', 1, 'Erect column', '^FS,$FS', '1.4FS', '', 'Steel Crew', 1, 1, '', '', '', '', '', '', '', '1*8'),
];
const pool = [['Subcontractor', 'Trade', 'Crew', 'Qty. Available', '$/ hour', '#people/crew', 'Equipment', 'Qty. Available', '$/ hour', 'Cranes', 'Radius (ft)', 'Move time (hrs)', 'Qty. Available', '$/ hour', 'Material', 'Type', 'Qty. Available', '$/ unit', 'Production rate', 'Qty/hr'],
  ['GW Co', 'Groundworks', 'Dig Crew', 2, 100, 4, 'Excavator', 2, 50, 'Crane A', 30, 0, 1, 80, 'Shutters', 'REUSABLE', 3, 0, 'Concrete pour', 4],
  ['GW Co', 'Groundworks', 'Carpenter Crew', 3, 90, 4, 'Concrete Pump', 1, 70, 'Crane B', 40, 2, 1, 80, 'Concrete', 'CONSUMABLE', '', 120, '', ''],
  ['', '', 'Concrete Crew', '', 120, 6, '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
  ['', '', 'Steel Crew', 1, 150, 4, '', '', '', '', '', '', '', '', '', '', '', '', '', '']];
ok(isRecipeMatrix(recipes[0]) && !isRecipeMatrix(['Task', 'Start', 'End']), 'header sniffing');
const m = parseRecipeMatrix(recipes, pool);
ok(m.recipes.length === 2 && m.recipes[0].ops.length === 4 && m.recipes[0].type === 'Construction', 'recipes grouped by identifier, type normalised');
const pour = m.recipes[0].ops[2];
ok(pour.equipment.length === 1 && pour.equipment[0].qty === 'num_crews' && pour.cranes.join() === 'Crane A,Crane B' && pour.materials[0].action === 'Requires' && pour.rates[0] === 'Concrete pour', 'equipment, crane list, material action, rates');
ok(m.pool.crews.length === 4 && m.pool.crews[2].qty === null && m.pool.cranes[1].radiusFt === 40 && m.pool.materials[0].type === 'Reusable' && m.pool.rates['concrete_pour'] === 4, 'resource pool: four side-by-side tables, blank qty = unlimited, rate key as pr.<name>');
ok(m.warnings.length === 0, 'no warnings on a clean book: ' + m.warnings.join(' | '));

const { project, meta } = recipeProject(m, { elements: [{ id: 'PC1', recipe: 1, props: { volume: 16 } }, { id: 'PC2', recipe: 1, props: { volume: 32 }, supports: ['PC1'] }, { id: 'C1', recipe: 2, supports: ['PC2'] }], hoursPerDay: 8 });
const A = id => project.activities.find(a => a.id === id);
ok(E.solveCPM(project).ok, 'the built project solves');
ok(A('PC1.1').dur === 2 && A('PC1.2').dur === 2 && A('PC1.3').dur === 1 && A('PC2.3').dur === 1 && A('PC1.^').dur === 0, 'durations from hours: 2*8 = 2 d, 16/1 crew = 2 d, 16/4 = 4 h = 1 d, 32/4 = 8 h = 1 d; element node = milestone');
ok(A('PC1.3').preds.some(l => l.id === 'PC1.2' && l.type === 'FS' && l.lag === 1), 'lag 8 h = 1 working day');
ok(A('PC1.4').preds.some(l => l.id === 'PC1.3' && l.type === 'FS' && l.exact), 'FaS -> FS flagged exact');
ok(A('PC2.^').preds.some(l => l.id === 'PC1.4') && A('PC2.1').preds.some(l => l.id === 'PC2.^'), 'support: $ ops of PC1 -> previous-element node of PC2 -> its ^ ops');
ok(A('C1.1').preds.some(l => l.id === 'PC2.4' || l.id === 'PC1.4') && A('C1.1').preds.some(l => l.id === 'C1.^'), 'external link 1.4FS + support');
ok(A('PC1.1').req['dig_crew'] === 1 && A('PC1.1').req['excavator'] === 1 && A('PC1.3').req['crane_a'] === 1, 'crew, equipment and (first) crane demands');
const dig = project.resources.find(r => r.id === 'dig_crew'), conc = project.resources.find(r => r.id === 'concrete_crew');
ok(dig.cap === 2 && dig.rate === 800 && dig.kind === 'crew' && conc.cap >= 1, 'pool qty -> capacity, $/h x hours/day -> day rate, blank qty -> enough for the demand');
const modes = project.ext.OPT.cfg.modes['PC1.2'];
ok(modes && modes.length === 2 && modes[1].dur === 1 && modes[1].req['carpenter_crew'] === 2, 'Min..Max crews -> modes (2 crews: 16/2 h = 1 d)');
ok(A('PC1.3').alice.materials[0].name === 'Concrete' && A('PC1.3').alice.cranes.length === 2, 'material and crane list kept on the activity');
ok(!E.findCycle(project.activities), 'no loop');

const out = exportRecipeMatrix(m);
const m2 = parseRecipeMatrix(out.recipes, out.pool);
ok(JSON.stringify(m2.recipes) === JSON.stringify(m.recipes) && JSON.stringify(m2.pool) === JSON.stringify(m.pool), 'export -> import round trip identical');
ok(out.recipes[0].length === 19, 'export uses the newest 19-column header');

// older 17-column header (Jun/Nov 2020, no identifier, no external links) parses by name
const old = [['Recipe Name', 'Recipe Type', 'Number', 'Operation name', 'Precedence', 'Subcontractor', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'Equipment type', 'Qty. Equipment Required', 'Crane type', 'Material', 'Action', 'Qty. Material Required', 'Production rate', 'ALICE duration (hours)'],
  ['Slab', 'Construction', 1, 'Pour', '^FS,$FS', '', 'Concrete Crew', 1, 1, '', '', '', '', '', '', '', '8']];
const mo = parseRecipeMatrix(old, []);
ok(mo.recipes.length === 1 && mo.recipes[0].uid === 1 && mo.recipes[0].ops[0].duration === '8', '17-column header: identifiers assigned in order');
const bad = parseRecipeMatrix([H, R(1, 'X', 'CONSTRUCTION', 1, 'A', '9FS', '', '', 'C', 1, 1, '', '', '', '', '', '', '', 'el.nope/2')], []);
ok(bad.warnings.some(w => /9FS/.test(w)), 'link to a missing number is a warning, not a crash');
const bp = recipeProject(bad, {});
ok(bp.meta.warnings.some(w => /DURATION ERROR/.test(w)) && bp.project.activities.find(a => a.id === 'X.1').dur === 1, 'unknown formula variable -> DURATION ERROR warning, 1 day placeholder');

// routing: a recipe matrix CSV / XLSX opens through the one reader dispatch (readSchedule)
const { readSchedule } = await import('../src/io/readSchedule.js');
const { writeXlsx } = await import('../src/analysis/quality/xlsx.js');
const csvText = recipes.map(r => r.map(c => /[",]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c).join(',')).join('\n');
const viaCsv = readSchedule(new TextEncoder().encode(csvText).buffer, 'matrix.csv');
ok(viaCsv.layout === 'recipes' && viaCsv.project.activities.some(a => a.id === 'Pile_cap.3'), 'CSV recipe matrix opens as a project (layout recipes)');
const book = writeXlsx([{ name: 'Recipes', rows: recipes }, { name: 'Resource pool', rows: pool }]);
const viaXlsx = readSchedule(book.buffer.slice(book.byteOffset, book.byteOffset + book.byteLength), 'matrix.xlsx');
ok(viaXlsx.layout === 'recipes' && viaXlsx.project.resources.find(r => r.id === 'dig_crew').cap === 2, 'XLSX with Recipes + Resource pool sheets: pool read');

// real ALICE sample books (outside the repo)
const dir = process.env.ALICE_RECIPE_DIR;
if (!dir || !existsSync(dir)) console.log('  SKIP real sample books (set ALICE_RECIPE_DIR)');
else for (const f of readdirSync(dir).filter(f => /recipe.*\.csv$/i.test(f) && !/ResourcePool/i.test(f))) {
  const rows = csvRows(readFileSync(join(dir, f)));
  const poolF = f.replace(/_Recipes\.csv$/i, '_ResourcePool.csv');
  const prow = existsSync(join(dir, poolF)) && poolF !== f ? csvRows(readFileSync(join(dir, poolF))) : [];
  const mm = parseRecipeMatrix(rows, prow), pr = recipeProject(mm, {});
  const opRows = rows.slice(1).filter(r => r.some(c => c !== '' && c != null)).length;
  ok(mm.recipes.reduce((s, r) => s + r.ops.length, 0) === opRows, f + ': every operation row read (' + opRows + ')');
  ok(E.solveCPM(pr.project).ok && !E.findCycle(pr.project.activities), f + ': project solves, ' + pr.project.activities.length + ' activities, ' + mm.warnings.length + ' parse warnings');
  const back = exportRecipeMatrix(mm), again = parseRecipeMatrix(back.recipes, back.pool);
  ok(JSON.stringify(again.recipes) === JSON.stringify(mm.recipes), f + ': round trip identical');
}

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
