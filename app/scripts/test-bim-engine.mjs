// IFC / BIM 3D step 2 (docs/roadmap/ifc-bim-3d.md): the engine adapter src/bim/engine.js on the pinned CadCraft engine.
// Synthetic models only, built here: a one-storey frame (site, building, storey, wall with an extruded body, a property set and
// a quantity set) in IFC2X3, IFC4 and IFC4X3. Needs app/public/cadcraft (node scripts/build-cadcraft.mjs); SKIPs without it.
// Run: node scripts/test-bim-engine.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as E from '../src/bim/engine.ts';
import { APP, OUT } from './build-cadcraft.mjs';
import { frame } from './lib/ifc-frame.mjs';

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
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : /\.(js|jsx|mjs|ts|tsx)$/.test(e.name) ? [join(d, e.name)] : []);
  const users = walk(join(APP, 'src')).filter(f => /cadcraft\//.test(readFileSync(f, 'utf8')));
  eq(users.map(f => f.slice(APP.length + 1).replace(/\\/g, '/')), ['src/bim/engine.ts'], 'no other src file names the engine output');
}

console.log('production: the engine runs in its own worker, with its own policy (owner, 2026-11-04: engine in a worker)');
{
  const S = await import('../../deploy/serve.mjs');
  const page = S.contentSecurityPolicy('');
  const pageScript = page.split(';').map(s => s.trim()).find(s => s.startsWith('script-src ')) || '';
  ok(!/'unsafe-inline'|'unsafe-eval'/.test(pageScript), 'the app page keeps its strict script-src policy (no unsafe-inline or unsafe-eval)');
  ok(S.cspFor('/assets/ifc.worker-AbC_12.js', '.js', page) === S.IFC_WORKER_CSP, 'the IFC worker gets its own policy');
  ok(/script-src 'self' 'wasm-unsafe-eval'/.test(S.IFC_WORKER_CSP) && /connect-src 'self'/.test(S.IFC_WORKER_CSP) && /default-src 'none'/.test(S.IFC_WORKER_CSP) && !/https?:|\*|unsafe-eval'(?!.)|'unsafe-inline'/.test(S.IFC_WORKER_CSP.replace("'wasm-unsafe-eval'", '')), 'worker: wasm and this origin only, nothing from elsewhere');
  ok(S.cspFor('/assets/ifc.worker-x.js.map', '.map', page) === null && S.cspFor('/assets/other.worker-x.js', '.js', page) === null, 'only that worker gets it');
  const src = (f) => readFileSync(join(APP, f), 'utf8');
  ok(/new Worker\(new URL\('\.\/ifc\.worker\.ts', import\.meta\.url\), \{ type: 'module' \}\)/.test(src('src/bim/ifcClient.ts')), 'the page opens models through src/bim/ifc.worker.ts');
  ok(!/bim\/engine\.(js|ts)/.test(src('src/workspace/windows/F187Window.tsx')), 'the window does not load the engine on the page');
  const dep = readFileSync(join(APP, '..', 'deploy', 'deploy.sh'), 'utf8');
  ok(/cadcraft_output\(\)/.test(dep) && /app\/public\/cadcraft/.test(dep) && /cadcraft\.build\.json/.test(dep) && /^\s*cadcraft_output$/m.test(dep), 'deploy.sh copies the stamped engine output into the build, like GridCraft');
}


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
  eq(p.qsets, [{ name: 'Qto_WallBaseQuantities', props: [{ name: 'Length', value: 4, kind: 'Length' }, { name: 'NetVolume', value: 2.4, kind: 'Volume' }] }], 'quantity set with the kind of each quantity');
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
  // the worker transfers these buffers to the page: each must own its buffer (never a view of the wasm heap) and clone plainly
  ok(meshes.every(e => e.parts.every(q => [q.positions, q.normals, q.indices].every(a => a.byteOffset === 0 && a.buffer.byteLength === a.byteLength))), 'every array owns its buffer (safe to transfer)');
  ok(Array.isArray(part.matrix) && Object.keys(part.color).join() === 'x,y,z,w' && structuredClone(meshes)[0].parts[0].indices.length === part.indices.length, 'plain matrix and colour: the meshes clone to a worker message');
  m.close();
}

console.log('element index for the Building Explorer: class, family (type), systems');
for (const schema of ['IFC2X3', 'IFC4', 'IFC4X3']) {
  const m = E.openModel(eng, enc(frame(schema, { more: true })));
  const ids = E.meshes(m).map(x => x.id).sort((a, b) => a - b);
  eq(ids, [40, 45], schema + ': both walls have geometry');
  eq(E.elementIndex(m, ids), [
    { id: 40, cls: 'IfcWall', name: 'Wall A', guid: '2O2Fr$t4X7Zf8NOew3FLOH', family: 'Basic Wall 200', systems: [{ id: 62, name: 'Partition system' }] },
    { id: 45, cls: 'IfcWall', name: 'Wall B', guid: '3P2Fr$t4X7Zf8NOew3FLOH', family: 'Basic Wall 200', systems: [] },
  ], schema + ': class, GlobalId (links key), family from the wall type, the system that holds Wall A');
  const t = await E.spatialTree(m);
  eq(t.children[0].children[0].children[0].children.map(c => c.id), [40, 45], schema + ': both walls on Level 1');
  m.close();
}
{
  const m = E.openModel(eng, enc(frame('IFC4')));
  eq(E.elementIndex(m, [40]), [{ id: 40, cls: 'IfcWall', name: 'Wall A', guid: '2O2Fr$t4X7Zf8NOew3FLOH', family: '', systems: [] }], 'no type and no system: empty family, no systems');
  m.close();
}

console.log('Find Elements and the project units');
{
  const m = E.openModel(eng, enc(frame('IFC4', { more: true })));
  const ids = [40, 45], find = (q) => E.findElements(m, ids, { op: 'contains', value: '', ...q });
  eq(find({ field: 'Name', value: 'wall b' }), [45], 'Name contains, any case');
  eq(find({ field: 'Name', op: 'equals', value: 'Wall A' }), [40], 'Name equals');
  eq(find({ field: 'GlobalId', op: 'starts', value: '3P2F' }), [45], 'GlobalId starts with');
  eq(find({ field: 'Family', value: '200' }), [40, 45], 'Family contains');
  eq(find({ field: 'Property', prop: 'FireRating', op: 'equals', value: 'rei60' }), [40], 'property value');
  eq(find({ field: 'Property', prop: 'NetVolume', op: 'exists' }), [40], 'Has property (a quantity counts)');
  eq(find({ field: 'Name', value: 'wall', cls: 'IfcSlab' }), [], 'category filter');
  eq(E.unitScales(m), { Length: 1, Area: 1, Volume: 1, Weight: 1 }, 'SI metres: factor 1');
  m.close();
  const mm = E.openModel(eng, enc(frame('IFC4').replace("#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);", "#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);")));
  ok(Math.abs(E.unitScales(mm).Length - 0.001) < 1e-12, 'millimetres: length factor 0.001');
  mm.close();
}

console.log('a broken file is a broken error');
{
  const e = (() => { try { E.openModel(eng, enc("ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCWALL(")); return null; } catch (x) { return x; } })();
  ok(!e || e.code === 'broken', 'truncated data opens partially or fails with code broken');
  const z = (() => { try { E.openModel(eng, new Uint8Array([0, 1, 2])); } catch (x) { return x; } })();
  ok(z && z.code === 'schema', 'bytes that are not STEP are refused by the schema gate');
}

console.log(`\ntest-bim-engine: ${n} checks passed`);
