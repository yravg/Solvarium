// IFC / BIM 3D engine adapter (docs/roadmap/ifc-bim-3d.md, step 2). The only file that imports upstream: the pinned CadCraft
// cc-ifc engine (Apache-2.0) that scripts/build-cadcraft.mjs puts at /cadcraft/ (loaded on demand, never bundled).
//   loadEngine(base = '/cadcraft/')  -> IfcAPI (cached per base); failure throws { code: 'engine' } so callers keep the F12 box view
//   openModel(api, bytes)            -> { api, id, schema, close() }; throws { code: 'schema' } (readIfc's message) or { code: 'broken' }
//   spatialTree(model)               -> Promise of { id, type, name, guid, children } from the project down
//   properties(model, id)            -> { attributes: { Class, Name, GlobalId }, psets: [{ name, props: [{ name, value }] }], qsets: [same] }
//   meshes(model)                    -> [{ id, parts: [{ positions, normals, indices, matrix, color }] }] (metres, Y up, column-major matrix)
// Geometry is never stored: callers keep links (GlobalIds), not meshes.
import { IFC_SCHEMAS, schemaSupported } from '../workspace/logic/ifcBind.js';

const engines = new Map();
/** The engine's Apache-2.0 licence and NOTICE, shown with every screen that uses it. */
export const LICENCE = Object.freeze({ licence: '/cadcraft/LICENSE', notice: '/cadcraft/NOTICE' });

export function loadEngine(base = '/cadcraft/') {
  if (!engines.has(base)) {
    // a full URL: Vite dev rewrites a root-relative import() with ?import and refuses files in public/
    const root = typeof location === 'undefined' ? base : new URL(base, location.href).href;
    const p = (async () => {
      try {
        const [W, man] = await Promise.all([import(/* @vite-ignore */ root + 'ifc/api.js'), import(/* @vite-ignore */ root + 'manifold-3d/manifold.js').catch(() => null)]);
        let manifold = false; // false: the engine opens without booleans (openings not cut) when manifold-3d does not start
        try { if (man) { manifold = await man.default(); manifold.setup?.(); } } catch { manifold = false; }
        return await new W.IfcAPI().Init({ manifold });
      } catch (e) {
        engines.delete(base);
        throw Object.assign(new Error('IFC engine did not load: ' + (e && e.message || e)), { code: 'engine' });
      }
    })();
    engines.set(base, p);
  }
  return engines.get(base);
}

/** FILE_SCHEMA name from the first 20 000 bytes of a STEP file ('' when none). */
export function headerSchema(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 20000));
  return (head.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i) || [])[1] || '';
}

/** The same gate and message as readIfc: upstream would guess IFC4 for an unknown schema. */
export function checkSchema(bytes) {
  const schema = headerSchema(bytes);
  if (!schemaSupported(schema)) throw Object.assign(new Error('unsupported schema ' + schema + ' (supported: ' + IFC_SCHEMAS.join(', ') + ')'), { code: 'schema', schema });
  return schema;
}

export function openModel(api, bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  checkSchema(data);
  const id = api.OpenModel(data, { COORDINATE_TO_ORIGIN: true });
  if (id < 0) throw Object.assign(new Error('the IFC file could not be read'), { code: 'broken' });
  return { api, id, schema: api.GetModelSchema(id), close: () => api.CloseModel(id) };
}

const val = (v) => (v && typeof v === 'object' && 'value' in v ? val(v.value) : v ?? null);

export async function spatialTree({ api, id }) {
  const f = api.file(id);
  const node = (n) => {
    const up = f.type(n.expressID);
    return { id: n.expressID, type: f.schema.pretty(up) || up, name: val(f.attr(n.expressID, 'Name')), guid: val(f.attr(n.expressID, 'GlobalId')), children: n.children.map(node) };
  };
  const root = await api.properties.getSpatialStructure(id);
  return root && node(root);
}

/** Building Explorer rows: class, family (the type object's name, else ObjectType, else ''), and the IfcSystem-like groups that hold it. */
export function elementIndex({ api, id }, ids) {
  const f = api.file(id), byType = f.inverse('IFCRELDEFINESBYTYPE', 'RelatedObjects'), groups = f.inverse('IFCRELASSIGNSTOGROUP', 'RelatedObjects');
  const ref = (r, a) => { const x = f.attr(r, a); return x && x.ref; };
  return ids.map(el => {
    const up = f.type(el), t = (byType.get(el) || []).map(r => ref(r, 'RelatingType')).find(Boolean);
    const systems = (groups.get(el) || []).map(r => ref(r, 'RelatingGroup')).filter(g => g && /SYSTEM$/.test(f.type(g) || ''))
      .map(g => ({ id: g, name: val(f.attr(g, 'Name')) || f.schema.pretty(f.type(g)) }));
    return { id: el, cls: f.schema.pretty(up) || up, name: val(f.attr(el, 'Name')), family: val(t ? f.attr(t, 'Name') : null) || val(f.attr(el, 'ObjectType')) || '', systems };
  });
}

const QTY = /^(Length|Area|Volume|Count|Weight|Time)Value$/;

export function properties({ api, id }, el) {
  const f = api.file(id), up = f.type(el);
  const attributes = { Class: f.schema.pretty(up) || up, Name: val(f.attr(el, 'Name')), GlobalId: val(f.attr(el, 'GlobalId')) };
  const psets = [], qsets = [];
  for (const r of f.inverse('IFCRELDEFINESBYPROPERTIES', 'RelatedObjects').get(el) || []) {
    const def = f.attr(r, 'RelatingPropertyDefinition'), sid = def && def.ref;
    if (!sid) continue;
    const line = api.GetLine(id, sid, true), name = val(line.Name);
    if (f.type(sid) === 'IFCPROPERTYSET') psets.push({ name, props: (line.HasProperties || []).map(p => ({ name: val(p.Name), value: val(p.NominalValue) })) });
    else if (f.type(sid) === 'IFCELEMENTQUANTITY') qsets.push({ name, props: (line.Quantities || []).map(q => ({ name: val(q.Name), value: val(q[Object.keys(q).find(k => QTY.test(k))]) })) });
  }
  return { attributes, psets, qsets };
}

export function meshes({ api, id }) {
  const out = [];
  api.StreamAllMeshes(id, (fm) => {
    const parts = [];
    for (const g of fm.geometries) {
      const geo = api.GetGeometry(id, g.geometryExpressID), v = geo.GetVertexData(), idx = geo.GetIndexData();
      const positions = new Float32Array(v.length / 2), normals = new Float32Array(v.length / 2);
      for (let i = 0, j = 0; i < v.length; i += 6, j += 3) { positions.set(v.subarray(i, i + 3), j); normals.set(v.subarray(i + 3, i + 6), j); }
      // own copies and plain values: ifc.worker.js transfers these buffers, and a view of the wasm heap must never be detached
      const c = g.color || {};
      parts.push({ positions, normals, indices: new Uint32Array(idx), matrix: Array.from(g.flatTransformation), color: { x: c.x, y: c.y, z: c.z, w: c.w ?? 1 } });
    }
    out.push({ id: fm.expressID, parts });
  });
  return out;
}
