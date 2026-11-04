// IFC / BIM 3D step 2 (docs/roadmap/ifc-bim-3d.md): the engine adapter src/bim/engine.js on the pinned CadCraft engine.
// Synthetic models only, built here: a one-storey frame (site, building, storey, wall with an extruded body, a property set and
// a quantity set) in IFC2X3, IFC4 and IFC4X3. Needs app/public/cadcraft (node scripts/build-cadcraft.mjs); SKIPs without it.
// Run: node scripts/test-bim-engine.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as E from '../src/bim/engine.js';
import { APP, OUT } from './build-cadcraft.mjs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const enc = (s) => new TextEncoder().encode(s);

console.log('schema gate before the engine: today\'s message');
for (const s of ['IFC2X3', 'IFC4', 'IFC4_ADD2_TC1', 'IFC4X3', 'IFC4X3_ADD2']) eq(E.headerSchema(enc(`ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('${s}'));`)), s, s + ' read from the header');
for (const bad of ['IFC4X1', 'IFC2X_PLATFORM', '']) {
  const e = (() => { try { E.checkSchema(enc(`ISO-10303-21;\nFILE_SCHEMA(('${bad}'));`)); } catch (x) { return x; } })();
  ok(e && e.code === 'schema' && e.message === 'unsupported schema ' + bad + ' (supported: IFC2X3, IFC4, IFC4X3)', (bad || 'no schema') + ' is refused like readIfc');
}

console.log('only engine.js imports upstream');
{
  const { readdirSync } = await import('node:fs');
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : /\.(js|jsx|mjs)$/.test(e.name) ? [join(d, e.name)] : []);
  const users = walk(join(APP, 'src')).filter(f => /cadcraft\//.test(readFileSync(f, 'utf8')));
  eq(users.map(f => f.slice(APP.length + 1).replace(/\\/g, '/')), ['src/bim/engine.js'], 'no other src file names the engine output');
}

const frame = (schema) => {
  const two = schema === 'IFC2X3';
  const wall = two ? "#40=IFCWALL('2O2Fr$t4X7Zf8NOew3FLOH',$,'Wall A',$,$,#31,#36,$);" : "#40=IFCWALL('2O2Fr$t4X7Zf8NOew3FLOH',$,'Wall A',$,$,#31,#36,$,.STANDARD.);";
  const qlen = two ? "#52=IFCQUANTITYLENGTH('Length',$,$,4.);" : "#52=IFCQUANTITYLENGTH('Length',$,$,4.,$);";
  return ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION(('synthetic'),'2;1');", "FILE_NAME('frame.ifc','2026-11-04T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${schema}'));`, "ENDSEC;", "DATA;",
    "#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);", "#2=IFCUNITASSIGNMENT((#1));",
    "#3=IFCCARTESIANPOINT((0.,0.,0.));", "#4=IFCDIRECTION((0.,0.,1.));", "#5=IFCDIRECTION((1.,0.,0.));", "#6=IFCAXIS2PLACEMENT3D(#3,#4,#5);",
    "#7=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);",
    "#10=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'Synthetic project',$,$,$,$,(#7),#2);",
    "#11=IFCLOCALPLACEMENT($,#6);", "#12=IFCSITE('1cwlDi_hLEvPsClAelBNnz',$,'Site',$,$,#11,$,$,.ELEMENT.,$,$,$,$,$);",
    "#13=IFCLOCALPLACEMENT(#11,#6);", "#14=IFCBUILDING('2FCZDorxHDT8NI01kdXi8P',$,'Building',$,$,#13,$,$,.ELEMENT.,$,$,$);",
    "#15=IFCLOCALPLACEMENT(#13,#6);", "#16=IFCBUILDINGSTOREY('0w984V0GL6yR4z75YWgVfX',$,'Level 1',$,$,#15,$,$,.ELEMENT.,0.);",
    "#20=IFCRELAGGREGATES('3MkZ1lJ$H0Ix5AjMZT5Hta',$,$,$,#10,(#12));", "#21=IFCRELAGGREGATES('0aVlhH2Yf2hP3S7I8D3Hya',$,$,$,#12,(#14));", "#22=IFCRELAGGREGATES('1aVlhH2Yf2hP3S7I8D3Hyb',$,$,$,#14,(#16));",
    "#31=IFCLOCALPLACEMENT(#15,#6);",
    "#32=IFCAXIS2PLACEMENT2D(#33,$);", "#33=IFCCARTESIANPOINT((2.,0.1));", "#34=IFCRECTANGLEPROFILEDEF(.AREA.,$,#32,4.,0.2);",
    "#35=IFCEXTRUDEDAREASOLID(#34,#6,#4,3.);", "#37=IFCSHAPEREPRESENTATION(#7,'Body','SweptSolid',(#35));", "#36=IFCPRODUCTDEFINITIONSHAPE($,$,(#37));",
    wall, "#41=IFCRELCONTAINEDINSPATIALSTRUCTURE('2aVlhH2Yf2hP3S7I8D3Hyc',$,$,$,(#40),#16);",
    "#50=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('REI60'),$);", "#51=IFCPROPERTYSET('3aVlhH2Yf2hP3S7I8D3Hyd',$,'Pset_WallCommon',$,(#50));",
    qlen, "#53=IFCQUANTITYVOLUME('NetVolume',$,$,2.4);", "#54=IFCELEMENTQUANTITY('1bVlhH2Yf2hP3S7I8D3Hye',$,'Qto_WallBaseQuantities',$,$,(#52,#53));",
    "#55=IFCRELDEFINESBYPROPERTIES('0bVlhH2Yf2hP3S7I8D3Hyf',$,$,$,(#40),#51);", "#56=IFCRELDEFINESBYPROPERTIES('2bVlhH2Yf2hP3S7I8D3Hyg',$,$,$,(#40),#54);",
    "ENDSEC;", "END-ISO-10303-21;"].join('\n');
};

if (!existsSync(join(OUT, 'ifc', 'api.js'))) {
  console.log('SKIP  no app/public/cadcraft output (node scripts/build-cadcraft.mjs)');
  console.log(`\ntest-bim-engine: ${n} checks passed`);
  process.exit(0);
}

console.log('the engine loads; a bad base fails with code engine');
const base = pathToFileURL(OUT).href + '/';
const eng = await E.loadEngine(base);
ok(eng && typeof eng.OpenModel === 'function', 'IfcAPI from /cadcraft/ifc/api.js');
ok(eng === await E.loadEngine(base), 'loaded once per base');
ok(eng.booleans === true, 'manifold-3d initialised (openings and booleans on)');
const bad = await E.loadEngine(base + 'missing/').catch(e => e);
ok(bad instanceof Error && bad.code === 'engine', 'a missing engine is an engine error, not a crash');

for (const schema of ['IFC2X3', 'IFC4', 'IFC4X3']) {
  console.log(schema + ': tree, properties, meshes');
  const m = E.openModel(eng, enc(frame(schema)));
  eq(m.schema, schema, 'schema');
  const t = await E.spatialTree(m);
  const path = []; for (let x = t; x; x = x.children[0]) path.push([x.type, x.name]);
  eq(path, [['IfcProject', 'Synthetic project'], ['IfcSite', 'Site'], ['IfcBuilding', 'Building'], ['IfcBuildingStorey', 'Level 1'], ['IfcWall', 'Wall A']], 'project > site > building > storey > wall');
  const w = t.children[0].children[0].children[0].children[0];
  eq(w.guid, '2O2Fr$t4X7Zf8NOew3FLOH', 'element GlobalId');
  const p = E.properties(m, w.id);
  eq(p.attributes, { Class: 'IfcWall', Name: 'Wall A', GlobalId: '2O2Fr$t4X7Zf8NOew3FLOH' }, 'attributes');
  eq(p.psets, [{ name: 'Pset_WallCommon', props: [{ name: 'FireRating', value: 'REI60' }] }], 'property set');
  eq(p.qsets, [{ name: 'Qto_WallBaseQuantities', props: [{ name: 'Length', value: 4 }, { name: 'NetVolume', value: 2.4 }] }], 'quantity set');
  const meshes = E.meshes(m);
  eq(meshes.map(x => x.id), [w.id], 'one element with geometry');
  const part = meshes[0].parts[0];
  ok(part.positions.length > 0 && part.positions.length % 3 === 0 && part.indices.length % 3 === 0 && part.matrix.length === 16, 'triangles, positions and a 4x4 matrix');
  const xs = [], ys = [], zs = [];
  for (let i = 0; i < part.positions.length; i += 3) {
    const [x, y, z] = [0, 1, 2].map(k => part.positions[i + k]), M = part.matrix;
    xs.push(M[0] * x + M[4] * y + M[8] * z + M[12]); ys.push(M[1] * x + M[5] * y + M[9] * z + M[13]); zs.push(M[2] * x + M[6] * y + M[10] * z + M[14]);
  }
  const span = (a) => Math.round((Math.max(...a) - Math.min(...a)) * 1000) / 1000;
  eq([span(xs), span(ys), span(zs)], [4, 3, 0.2], 'the wall body is 4 m long, 3 m high (Y up), 0.2 m thick');
  m.close();
}

console.log('a broken file is a broken error');
{
  const e = (() => { try { E.openModel(eng, enc("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCWALL(")); return null; } catch (x) { return x; } })();
  ok(!e || e.code === 'broken', 'truncated data opens partially or fails with code broken');
  const z = (() => { try { E.openModel(eng, new Uint8Array([0, 1, 2])); } catch (x) { return x; } })();
  ok(z && z.code === 'schema', 'bytes that are not STEP are refused by the schema gate');
}

console.log(`\ntest-bim-engine: ${n} checks passed`);
