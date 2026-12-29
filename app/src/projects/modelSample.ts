// Model tab sample (owner, 2026-11-05): one self-made building behind every Model tab screen, no client data, no dependency.
//   the three files in public/uploads/demo-files/model/ (demoFiles.js MODEL_SAMPLES) are written by scripts/gen-model-sample.mjs from the texts below
//   elements()                  [IFC class, name, centre x, centre y, base z, size x, size y, size z] of the building, in file order
//   modelIfc() -> { text, guids }   IFC4 STEP text; guids[i] = the GlobalId of elements()[i]
//   recipesCsv(), boqCsv()      the ALICE Recipe Matrix (one recipe per IFC class) and the bill of quantities (Building / Level zones)
//   buildModelDemo() -> project the "Model demo building" catalog project: the schedule built from the recipes over the IFC elements (ALICE
//                               IFC baseline), the BoQ scope and zone sets with Level relations (ext.F186), and the BIM workspace model reference
//                               and element links (ext.F187), so every Model tab screen opens with the same building and nothing is re-entered.
import { csvRows, parseRecipeMatrix, recipeProject } from '../analysis/alice/recipeMatrix.ts';
import { ifcElements } from '../analysis/alice/ifcModel.ts';
import { readIfc } from '../workspace/logic/ifcBind.js';
import { guessMapping, scopeFromRows, zoneSetsFrom, createRelations } from '../analysis/gen/boq.ts';
import { MODEL_SAMPLES as MODEL_FILES } from './demoFiles.ts';

export type ModelElementTuple = [string, string, number, number, number, number, number, number];

export interface ModelIfcOutput {
  text: string;
  guids: string[];
}

export const MODEL_DEMO_NAME = 'Model demo building';

const STOREY = 3.2, COLS: readonly [number, number][] = [[0, 0], [6, 0], [0, 4], [6, 4]];
export function elements(): ModelElementTuple[] {
  const out: ModelElementTuple[] = COLS.map(([x, y], i) => ['IFCFOOTING', 'Footing F' + (i + 1), x, y, -0.5, 1, 1, 0.5]);
  for (const s of [0, 1]) {
    const z = s * STOREY, L = 'L' + (s + 1);
    COLS.forEach(([x, y], i) => out.push(['IFCCOLUMN', `Column ${L}-C${i + 1}`, x, y, z, 0.3, 0.3, 3]));
    out.push(['IFCBEAM', `Beam ${L}-B1`, 3, 0, z + 2.6, 5.7, 0.3, 0.4], ['IFCBEAM', `Beam ${L}-B2`, 3, 4, z + 2.6, 5.7, 0.3, 0.4],
      ['IFCBEAM', `Beam ${L}-B3`, 0, 2, z + 2.6, 0.3, 3.7, 0.4], ['IFCBEAM', `Beam ${L}-B4`, 6, 2, z + 2.6, 0.3, 3.7, 0.4]);
    out.push(['IFCWALL', `Wall ${L}-W1`, 3, 0, z, 5.7, 0.2, 2.6], ['IFCWALL', `Wall ${L}-W2`, 3, 4, z, 5.7, 0.2, 2.6]);
    if (s === 0) out.push(['IFCDOOR', 'Door L1-D1', 3, 0, 0, 0.9, 0.25, 2.1]);
    out.push(['IFCWINDOW', `Window ${L}-N1`, 1.6, 4, z + 0.9, 1.2, 0.25, 1.2], ['IFCWINDOW', `Window ${L}-N2`, 4.4, 4, z + 0.9, 1.2, 0.25, 1.2]);
    out.push(['IFCSLAB', `Slab ${L}`, 3, 2, z + 3, 6.3, 4.3, 0.2]);
  }
  return out;
}

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
const guid = (n: number): string => { let s = ''; for (let k = n; s.length < 21; k = Math.floor(k / 64)) s = B64[k % 64] + s; return '0' + s; }; // stable, unique per entity number
const num = (v: number): string => (Number.isInteger(v) ? v + '.' : String(v));

export function modelIfc(): ModelIfcOutput {
  const L: string[] = [], guids: string[] = [], byStorey: [string[], string[]] = [[], []];
  L.push('#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#2=IFCUNITASSIGNMENT((#1));', '#3=IFCCARTESIANPOINT((0.,0.,0.));', '#4=IFCDIRECTION((0.,0.,1.));',
    '#5=IFCDIRECTION((1.,0.,0.));', '#6=IFCAXIS2PLACEMENT3D(#3,#4,#5);', "#7=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);",
    `#10=IFCPROJECT('${guid(10)}',$,'${MODEL_DEMO_NAME}',$,$,$,$,(#7),#2);`, '#11=IFCLOCALPLACEMENT($,#6);',
    `#12=IFCSITE('${guid(12)}',$,'Site',$,$,#11,$,$,.ELEMENT.,$,$,$,$,$);`, '#13=IFCLOCALPLACEMENT(#11,#6);',
    `#14=IFCBUILDING('${guid(14)}',$,'Building A',$,$,#13,$,$,.ELEMENT.,$,$,$);`, '#15=IFCLOCALPLACEMENT(#13,#6);',
    `#16=IFCBUILDINGSTOREY('${guid(16)}',$,'Level 1',$,$,#15,$,$,.ELEMENT.,0.);`,
    `#17=IFCBUILDINGSTOREY('${guid(17)}',$,'Level 2',$,$,#15,$,$,.ELEMENT.,${num(STOREY)});`,
    `#20=IFCRELAGGREGATES('${guid(20)}',$,$,$,#10,(#12));`, `#21=IFCRELAGGREGATES('${guid(21)}',$,$,$,#12,(#14));`,
    `#22=IFCRELAGGREGATES('${guid(22)}',$,$,$,#14,(#16,#17));`);
  let n = 100;
  for (const [cls, name, x, y, z, dx, dy, dz] of elements()) {
    const p = n; n += 8;
    // placement at the element's base centre (absolute; both storeys sit on the building origin), a centred rectangle extruded up by dz
    L.push(`#${p}=IFCCARTESIANPOINT((${num(x)},${num(y)},${num(z)}));`, `#${p + 1}=IFCAXIS2PLACEMENT3D(#${p},#4,#5);`, `#${p + 2}=IFCLOCALPLACEMENT(#15,#${p + 1});`,
      `#${p + 3}=IFCRECTANGLEPROFILEDEF(.AREA.,$,#${p + 7},${num(dx)},${num(dy)});`, `#${p + 4}=IFCEXTRUDEDAREASOLID(#${p + 3},#6,#4,${num(dz)});`,
      `#${p + 5}=IFCSHAPEREPRESENTATION(#7,'Body','SweptSolid',(#${p + 4}));`, `#${p + 6}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${p + 5}));`, `#${p + 7}=IFCAXIS2PLACEMENT2D(#3,$);`);
    L.push(`#${n}=${cls}('${guid(n)}',$,'${name}',$,$,#${p + 2},#${p + 6},$,.NOTDEFINED.);`);
    guids.push(guid(n)); byStorey[z >= STOREY - 0.01 ? 1 : 0].push('#' + n); n++;
  }
  L.push(`#${n}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(n)}',$,$,$,(${byStorey[0].join(',')}),#16);`,
    `#${n + 1}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(n + 1)}',$,$,$,(${byStorey[1].join(',')}),#17);`);
  const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('Solvarium Model tab sample, synthetic'),'2;1');",
    `FILE_NAME('${MODEL_FILES.ifc}','2026-11-05T00:00:00',('Solvarium'),('Solvarium'),'','gen-model-sample.mjs','');`, "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    ...L, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  return { text, guids };
}

const csv = (rows: (string | number)[][]): string => rows.map(r => r.map(c => (/[",\n]/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : c)).join(',')).join('\r\n') + '\r\n';

// one recipe per IFC class (the IFC baseline maps IfcFooting -> Footing, ...); durations in hours, the column one from the element height
export function recipesCsv(): string {
  const H = ['Unique recipe identifier', 'Recipe Name', 'Recipe Type', 'Number', 'Operation name', 'Precedence', 'External links', 'Subcontractor', 'Crew Type',
    'Min. Crews Required', 'Max. Crews Required', 'Equipment type', 'Qty. Equipment Required', 'Crane type', 'Material', 'Action', 'Qty. Material Required', 'Production rate', 'ALICE duration (hours)'];
  const op = (uid: number, recipe: string, nr: number, name: string, prec: string, crew: string, max: number, equip: string, dur: string): (string | number)[] => [uid, recipe, 'Construction', nr, name, prec, '', 'Demo Builders', crew, 1, max, equip, equip ? 1 : '', '', '', '', '', '', dur];
  return csv([H,
    op(1, 'Footing', 1, 'Excavate', '^FS', 'Groundworks Crew', 2, 'Excavator', '4'), op(1, 'Footing', 2, 'Rebar and formwork', '1FS', 'Formwork Crew', 2, '', '8'),
    op(1, 'Footing', 3, 'Pour concrete', '2FS,$FS', 'Concrete Crew', 1, 'Concrete Pump', '4'),
    op(2, 'Column', 1, 'Rebar cage', '^FS', 'Steel Crew', 2, '', '4*el.$.Height/3'), op(2, 'Column', 2, 'Formwork', '1FS', 'Formwork Crew', 2, '', '4'),
    op(2, 'Column', 3, 'Pour and cure', '2FS,$FS', 'Concrete Crew', 1, 'Concrete Pump', '8'),
    op(3, 'Beam', 1, 'Formwork and rebar', '^FS', 'Formwork Crew', 2, '', '6'), op(3, 'Beam', 2, 'Pour', '1FS,$FS', 'Concrete Crew', 1, 'Concrete Pump', '4'),
    op(4, 'Slab', 1, 'Deck formwork', '^FS', 'Formwork Crew', 2, '', '8'), op(4, 'Slab', 2, 'Rebar', '1FS', 'Steel Crew', 2, '', '8'),
    op(4, 'Slab', 3, 'Pour slab', '2FS,$FS', 'Concrete Crew', 1, 'Concrete Pump', '8'),
    op(5, 'Wall', 1, 'Blockwork', '^FS,$FS', 'Masonry Crew', 2, '', '16'),
    op(6, 'Door', 1, 'Install door', '^FS,$FS', 'Joinery Crew', 1, '', '4'),
    op(7, 'Window', 1, 'Install window', '^FS,$FS', 'Joinery Crew', 1, '', '4')]);
}

const RATE: Record<string, number> = { IFCFOOTING: 180, IFCCOLUMN: 210, IFCBEAM: 200, IFCSLAB: 190, IFCWALL: 45, IFCDOOR: 350, IFCWINDOW: 280 };
const CODE: Record<string, string> = { IFCFOOTING: '03.10', IFCCOLUMN: '03.20', IFCBEAM: '03.30', IFCSLAB: '03.40', IFCWALL: '04.10', IFCDOOR: '08.10', IFCWINDOW: '08.20' };
const DESC: Record<string, string> = { IFCFOOTING: 'Concrete pad footings', IFCCOLUMN: 'Concrete columns', IFCBEAM: 'Concrete beams', IFCSLAB: 'Concrete floor slab', IFCWALL: 'Blockwork walls', IFCDOOR: 'Doors', IFCWINDOW: 'Windows' };
const UNIT: Record<string, string> = { IFCWALL: 'm2', IFCDOOR: 'nr', IFCWINDOW: 'nr' };
const LEVEL_NO: Record<string, number> = { Foundation: 0, 'Level 1': 1, 'Level 2': 2 };

// one row per class and level, quantities from the same element list (m3 concrete, m2 wall face, nr doors / windows)
export function boqCsv(): string {
  const rows: (string | number)[][] = [['Item Code', 'Description', 'Qty', 'Unit', 'Unit Rate', 'Building', 'Level']];
  const sum = new Map<string, number>();
  for (const [cls, , , , z, dx, dy, dz] of elements()) {
    const level = z < 0 ? 'Foundation' : z >= STOREY - 0.01 ? 'Level 2' : 'Level 1', k = cls + '|' + level;
    const q = UNIT[cls] === 'nr' ? 1 : UNIT[cls] === 'm2' ? Math.max(dx, dy) * dz : dx * dy * dz;
    sum.set(k, (sum.get(k) || 0) + q);
  }
  for (const [k, q] of sum) { const [cls, level] = k.split('|'); rows.push([CODE[cls] + '.' + LEVEL_NO[level], DESC[cls], +q.toFixed(2), UNIT[cls] || 'm3', RATE[cls], 'Building A', level]); }
  return csv(rows);
}

export function buildModelDemo(): Record<string, any> {
  const model = parseRecipeMatrix(csvRows(new TextEncoder().encode(recipesCsv())), []);
  const { text, guids } = modelIfc(), read = readIfc(text);
  const map = Object.fromEntries(model.recipes.map((r: Record<string, any>) => ['Ifc' + r.name, r.name]));
  const els: Record<string, any>[] = ifcElements(read, map).elements; // in file order, so els[i] is elements()[i] (test:demo-files checks it)
  if (els.length !== guids.length) throw new Error('model sample: ' + els.length + ' elements for ' + guids.length + ' GlobalIds');
  const project: Record<string, any> = recipeProject(model, { elements: els, name: MODEL_DEMO_NAME } as any).project;
  // BIM links: each element to its last operation, so in 4D the element is done when its work is done
  const last = new Map<string, Record<string, any>>();
  for (const a of project.activities) { const al = a.alice; if (al && al.num != null && !(last.has(al.element) && last.get(al.element)!.alice.num > al.num)) last.set(al.element, a); }
  const links = Object.fromEntries(els.map((e, i) => [guids[i], last.get(e.id) && last.get(e.id)!.id]).filter(([, a]) => a));
  // BoQ to zones, as its Save stores it, with the Level zones related Foundation -> Level 1 -> Level 2
  const rows = csvRows(new TextEncoder().encode(boqCsv())).filter((r: unknown[]) => r.some(c => String(c ?? '').trim() !== ''));
  const mapping = guessMapping(rows[0]), sc = scopeFromRows(rows, mapping);
  const zoneSets = zoneSetsFrom(sc.scope, mapping, rows[0]).map((z: Record<string, any>) => (z.items.length > 1 ? createRelations(z).zoneSet || z : z));
  project.ext = { ...(project.ext || {}),
    F186: { boq: { file: MODEL_FILES.boq, sheet: 'CSV', rows: rows.length }, mapping, scope: sc.scope, costItems: sc.costItems, zoneSets },
    F187: { name: MODEL_DEMO_NAME, sample: MODEL_FILES.ifc, links } };
  project.note = 'Synthetic. A two-storey frame (31 IFC elements) scheduled from seven ALICE recipes; the same building feeds Recipes, BoQ to zones and the BIM workspace, which opens the model by itself.';
  return project;
}
