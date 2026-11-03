// ALICE baseline from a BIM model (G15, docs/roadmap/alice-parity.md; ETH talk: the mesh analyzer derives L / W / H per element): IFC elements
// read by the existing IFC reader (workspace/logic/ifcBind.js) become recipe elements, a recipe per IFC class, size props from the element box,
// a level per base height, supports from what each element stands on. Usage: npm run test:alice
import { readIfc } from '../src/workspace/logic/ifcBind.js';
import { parseRecipeMatrix, recipeProject } from '../src/analysis/alice/recipeMatrix.js';
import { ifcElements } from '../src/analysis/alice/ifcModel.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const step = (rows) => "ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + rows.join('\n') + "\nENDSEC;\nEND-ISO-10303-21;";
let id = 100;
const box = (cls, name, [x, y, z], [dx, dy, dz]) => { const p = id++, b = id++, r = id++, s = id++, e = id++;
  return [`#${p}=IFCCARTESIANPOINT((${x},${y},${z}));`, `#${b}=IFCBOUNDINGBOX(#${p},${dx},${dy},${dz});`, `#${r}=IFCSHAPEREPRESENTATION($,'Body','BoundingBox',(#${b}));`,
    `#${s}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${r}));`, `#${e}=${cls}('g${e}',$,'${name}',$,$,#12,#${s},$);`]; };
const text = step(["#10=IFCCARTESIANPOINT((0.,0.,0.));", "#11=IFCAXIS2PLACEMENT3D(#10,$,$);", "#12=IFCLOCALPLACEMENT($,#11);",
  ...box('IFCCOLUMN', 'Column C1', [0, 0, 0], [0.5, 0.5, 3]), ...box('IFCCOLUMN', 'Column C2', [8, 0, 0], [0.5, 0.5, 3]),
  ...box('IFCSLAB', 'Slab L1', [0, 0, 3], [10, 6, 0.3]), ...box('IFCCOLUMN', 'Column C3', [0, 0, 3.3], [0.5, 0.5, 3]), ...box('IFCWALL', 'Wall W1', [20, 0, 0], [4, 0.2, 3])]);
const read = readIfc(text);

const H = ['Recipe Name', 'Number', 'Operation name', 'Precedence', 'Crew Type', 'Min. Crews Required', 'Max. Crews Required', 'ALICE duration (hours)'];
const model = parseRecipeMatrix([H, ['Column', 1, 'Erect', '^FS,$FS', 'Steel Crew', 1, 1, '8*el.$.Height/3'], ['Slab', 1, 'Pour', '^FS,$FS', 'Concrete Crew', 1, 1, 'el.$.Volume']], []);
// readIfc groups cut trailing instance numbers (Column C1 -> Column C), so ids are the group name with a running suffix
const r = ifcElements(read, { IfcColumn: 'Column', IfcSlab: 'Slab' });
const E = (k) => r.elements.find(e => e.id === k);
ok(r.elements.length === 4 && r.unmapped.includes('IfcWall'), '4 mapped elements, the wall class reported unmapped: ' + r.elements.map(e => e.id).join(' '));
ok(E('Column_C') && Math.abs(E('Column_C').props.Height - 3) < 1e-6 && Math.abs(E('Slab_L').props.Length - 10) < 1e-6 && Math.abs(E('Slab_L').props.Width - 6) < 1e-6 && Math.abs(E('Slab_L').props.Volume - 18) < 1e-6, 'size props from the box: column H 3, slab 10 x 6, volume 18');
ok(E('Column_C').props.Level === 1 && E('Slab_L').props.Level === 2 && E('Column_C_3').props.Level === 3, 'levels by base height');
ok(E('Slab_L').supports.sort().join() === 'Column_C,Column_C_2' && E('Column_C_3').supports.join() === 'Slab_L' && E('Column_C').supports.length === 0, 'supports: the slab stands on both columns, the upper column on the slab');
const p = recipeProject(model, { elements: r.elements }).project;
const preds = p.activities.find(a => a.id === 'Column_C_3.^').preds.map(l => l.id);
ok(preds.includes('Slab_L.1') && p.activities.find(a => a.id === 'Slab_L.1').dur === 3, 'the baseline builds: upper column after the slab, slab pour 18 h = 3 days');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
