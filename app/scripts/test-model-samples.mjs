// Model tab samples (src/projects/modelSample.js, files written by scripts/gen-model-sample.mjs): the committed files equal the generator, each opens
// through the reader its screen uses, and the "Model demo building" catalog project carries all of it: the ALICE schedule over the IFC elements,
// the BoQ scope and related zone sets (ext.F186), and the BIM model reference with one link per element (ext.F187), surviving a save and reload.
// Runs inside npm run test:demo-files. Usage: node scripts/test-model-samples.mjs
import { readFileSync } from 'node:fs';
import { DIR } from './gen-model-sample.mjs';
import { modelIfc, recipesCsv, boqCsv, elements, buildModelDemo, MODEL_DEMO_NAME } from '../src/projects/modelSample.js';
import { MODEL_SAMPLES as FILES } from '../src/projects/demoFiles.js';
import { CATALOG, serializeProject } from '../src/projects/store.js';
import { readIfc } from '../src/workspace/logic/ifcBind.js';
import { ifcElements } from '../src/analysis/alice/ifcModel.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { boqRows, guessMapping, scopeFromRows, zoneSetsFrom } from '../src/analysis/gen/boq.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const file = (k) => readFileSync(DIR + FILES[k]);
const n = elements().length;

ok(file('ifc').toString() === modelIfc().text && file('recipes').toString() === recipesCsv() && file('boq').toString() === boqCsv(), 'committed samples equal the generator output (rerun gen-model-sample.mjs)');

const read = readIfc(file('ifc').toString()), classes = read.groups.map(g => g.cls);
ok(read.schema === 'IFC4' && read.total === n && read.boxes.length === n && !read.noGeometry, 'IFC: ' + n + ' elements, each with a box: ' + read.total + ' / ' + read.boxes.length);
ok(['IfcFooting', 'IfcColumn', 'IfcBeam', 'IfcSlab', 'IfcWall', 'IfcDoor', 'IfcWindow'].every(c => classes.includes(c)), 'IFC: footings, columns, beams, slabs, walls, door, windows');

const b = file('recipes'), r = await readSchedule(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), FILES.recipes, {});
const names = r.project.alice ? r.project.alice.model.recipes.map(x => x.name) : [];
ok(r.project.alice && names.join() === 'Footing,Column,Beam,Slab,Wall,Door,Window' && r.project.activities.length > 0, 'recipe matrix opens as an ALICE schedule: ' + names.join(', '));

const e = ifcElements(read, Object.fromEntries(names.map(x => ['Ifc' + x, x]))), p = recipeProject(r.project.alice.model, { elements: e.elements }).project;
ok(e.elements.length === n && !e.unmapped.length && p.activities.length > n, 'IFC baseline: every element mapped, ' + p.activities.length + ' activities');
ok(e.elements.every((x, i) => Math.abs(x.props.Height - elements()[i][7]) < 1e-9 && x.recipe.toUpperCase() === elements()[i][0].slice(3)), 'IFC baseline elements come in file order (element i = generator element i, so GlobalId i links it)');
const col2 = e.elements.find(x => x.recipe === 'Column' && x.props.Level > 2);
ok(col2 && col2.supports.length > 0, 'IFC baseline: an upper column stands on the slab below (supports found)');

const q = boqRows(file('boq')), m = guessMapping(q.rows[0]), s = scopeFromRows(q.rows, m), z = zoneSetsFrom(s.scope, m, q.rows[0]);
ok(q.ok && !s.errors.length && s.scope.length === q.rows.length - 1, 'BoQ: ' + s.scope.length + ' scope items, no errors');
ok(z.map(x => x.name + ':' + x.items.length).join() === 'Building:1,Level:3', 'BoQ: zone sets Building (1) and Level (3)');

// the demo project: one catalog entry, everything on the project, nothing lost through a save
const entry = CATALOG.find(c => c.key === 'sample-model');
ok(entry && entry.shelf === 'demos' && entry.model && entry.name === MODEL_DEMO_NAME, 'catalog: "' + MODEL_DEMO_NAME + '" on the Demos shelf');
const demo = JSON.parse(serializeProject(buildModelDemo()));
const acts = new Set(demo.activities.map(a => a.id)), { guids } = modelIfc(), F186 = demo.ext && demo.ext.F186, F187 = demo.ext && demo.ext.F187;
ok(demo.alice && demo.alice.model.recipes.length === 7 && demo.alice.elements.length === n && demo.activities.length === p.activities.length, 'demo: the ALICE schedule over all ' + n + ' elements (' + demo.activities.length + ' activities)');
ok(F187 && F187.sample === FILES.ifc && Object.keys(F187.links).length === n && guids.every(g => acts.has(F187.links[g])), 'demo: BIM model reference and every element linked to an activity of the schedule');
ok(F187 && demo.activities.find(a => a.id === F187.links[guids[0]]).name.includes('Pour concrete'), 'demo: an element links to its last operation (footing -> Pour concrete)');
ok(F186 && F186.scope.length === s.scope.length && F186.zoneSets.length === 2 && F186.zoneSets[1].links.length === 2, 'demo: BoQ scope (' + (F186 && F186.scope.length) + ' items) and zone sets, Level related Foundation > Level 1 > Level 2');

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
