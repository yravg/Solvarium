// Model tab samples (scripts/gen-model-sample.mjs): the committed files equal what the generator writes, and each opens through the reader its
// screen uses: the IFC in the ALICE / 4D reader, the recipe matrix as an ALICE schedule, the IFC baseline built from both, the BoQ as scope + zones.
// Runs inside npm run test:demo-files. Usage: node scripts/test-model-samples.mjs
import { readFileSync } from 'node:fs';
import { DIR, FILES, ifcText, recipesCsv, boqCsv, elements } from './gen-model-sample.mjs';
import { MODEL_SAMPLES } from '../src/projects/demoFiles.js';
import { readIfc } from '../src/workspace/logic/ifcBind.js';
import { ifcElements } from '../src/analysis/alice/ifcModel.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { boqRows, guessMapping, scopeFromRows, zoneSetsFrom } from '../src/analysis/gen/boq.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const file = (k) => readFileSync(DIR + FILES[k]);

ok(JSON.stringify(MODEL_SAMPLES) === JSON.stringify(FILES), 'the app lists the generated file names');
ok(file('ifc').toString() === ifcText() && file('recipes').toString() === recipesCsv() && file('boq').toString() === boqCsv(), 'committed samples equal the generator output (rerun gen-model-sample.mjs)');

const read = readIfc(file('ifc').toString());
const n = elements().length, classes = read.groups.map(g => g.cls);
ok(read.schema === 'IFC4' && read.total === n && read.boxes.length === n && !read.noGeometry, 'IFC: ' + n + ' elements, each with a box: ' + read.total + ' / ' + read.boxes.length);
ok(['IfcFooting', 'IfcColumn', 'IfcBeam', 'IfcSlab', 'IfcWall', 'IfcDoor', 'IfcWindow'].every(c => classes.includes(c)), 'IFC: footings, columns, beams, slabs, walls, door, windows');

const b = file('recipes'), r = await readSchedule(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), FILES.recipes, {});
const names = r.project.alice ? r.project.alice.model.recipes.map(x => x.name) : [];
ok(r.project.alice && names.join() === 'Footing,Column,Beam,Slab,Wall,Door,Window' && r.project.activities.length > 0, 'recipe matrix opens as an ALICE schedule: ' + names.join(', '));

const map = Object.fromEntries(names.map(x => ['Ifc' + x, x]));
const e = ifcElements(read, map), p = recipeProject(r.project.alice.model, { elements: e.elements }).project;
const col2 = e.elements.find(x => x.recipe === 'Column' && x.props.Level > 2);
ok(e.elements.length === n && !e.unmapped.length && p.activities.length > n, 'IFC baseline: every element mapped, ' + p.activities.length + ' activities');
ok(col2 && col2.supports.length > 0, 'IFC baseline: an upper column stands on the slab below (supports found)');

const q = boqRows(file('boq')), m = guessMapping(q.rows[0]), s = scopeFromRows(q.rows, m), z = zoneSetsFrom(s.scope, m, q.rows[0]);
ok(q.ok && !s.errors.length && s.scope.length === q.rows.length - 1, 'BoQ: ' + s.scope.length + ' scope items, no errors');
ok(z.map(x => x.name + ':' + x.items.length).join() === 'Building:1,Level:3', 'BoQ: zone sets Building (1) and Level (3): ' + z.map(x => x.name + ':' + x.items.length).join());

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
