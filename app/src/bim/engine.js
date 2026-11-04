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
    return { id: el, cls: f.schema.pretty(up) || up, name: val(f.attr(el, 'Name')), guid: val(f.attr(el, 'GlobalId')), family: val(t ? f.attr(t, 'Name') : null) || val(f.attr(el, 'ObjectType')) || '', systems };
  });
}

const QTY = /^(Length|Area|Volume|Count|Weight|Time)Value$/;
const PREFIX = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9 };
const en = (v) => (v && typeof v === 'object' && 'enum' in v ? v.enum : val(v)); // enumerations come back as { enum }
const UNIT_KIND = { LENGTHUNIT: ['Length', 1], AREAUNIT: ['Area', 2], VOLUMEUNIT: ['Volume', 3], MASSUNIT: ['Weight', 1] };

/** SI factor of the project's quantity units: { Length, Area, Volume, Weight } (value * factor = metres, m², m³, kg); null for a unit that is not
 *  an SI unit. shortcut: IfcConversionBasedUnit (feet, inches) gives null and the pane shows the file value with "file units"; read its
 *  ConversionFactor when an imperial model needs it. */
export function unitScales({ api, id }) {
  const f = api.file(id), out = { Length: 1, Area: 1, Volume: 1, Weight: 1 };
  const proj = f.ofType('IFCPROJECT')[0], ua = proj && f.attr(proj, 'UnitsInContext'), list = (ua && ua.ref && f.attr(ua.ref, 'Units')) || [];
  for (const u of list) {
    const uid = u && u.ref;
    if (!uid) continue;
    const kind = UNIT_KIND[en(f.attr(uid, 'UnitType'))];
    if (!kind) continue;
    if (f.type(uid) !== 'IFCSIUNIT') { out[kind[0]] = null; continue; }
    const pre = en(f.attr(uid, 'Prefix')), base = en(f.attr(uid, 'Name')) === 'GRAM' ? 1e-3 : 1;
    out[kind[0]] = base * (pre ? PREFIX[pre] ** kind[1] : 1);
  }
  return out;
}

/** Find Elements (BIM-133): ids among `ids` that match q = { cls, field: 'Name' | 'GlobalId' | 'Family' | 'Property', prop, op: 'contains' |
 *  'equals' | 'starts' | 'exists', value }. Property: any property or quantity of that name (exists = the element has it). */
export function findElements(model, ids, q) {
  const f = model.api.file(model.id), want = String(q.value ?? '').trim().toLowerCase(), prop = String(q.prop || '').trim().toLowerCase();
  const test = (x) => {
    if (q.op === 'exists') return x != null && x !== '';
    const s = String(x ?? '').toLowerCase();
    return q.op === 'equals' ? s === want : q.op === 'starts' ? s.startsWith(want) : s.includes(want);
  };
  return elementIndex(model, ids).filter(e => {
    if (q.cls && e.cls !== q.cls) return false;
    if (q.field === 'Name') return test(e.name);
    if (q.field === 'GlobalId') return test(val(f.attr(e.id, 'GlobalId')));
    if (q.field === 'Family') return test(e.family);
    const p = properties(model, e.id), hit = [...p.psets, ...p.qsets].flatMap(s => s.props).filter(x => String(x.name).toLowerCase() === prop);
    return q.op === 'exists' ? hit.length > 0 : hit.some(x => test(x.value));
  }).map(e => e.id);
}

/** Custom Breakdowns (BIM-140): { [id]: value } of the first property or quantity named prop (any case) on each of ids; missing ones are left out. */
export function propValues(model, ids, prop) {
  const want = String(prop || '').trim().toLowerCase(), out = {};
  if (!want) return out;
  for (const el of ids) {
    const p = properties(model, el), hit = [...p.psets, ...p.qsets].flatMap(x => x.props).find(x => String(x.name).toLowerCase() === want);
    if (hit && hit.value != null && hit.value !== '') out[el] = hit.value;
  }
  return out;
}

export function properties({ api, id }, el) {
  const f = api.file(id), up = f.type(el);
  const attributes = { Class: f.schema.pretty(up) || up, Name: val(f.attr(el, 'Name')), GlobalId: val(f.attr(el, 'GlobalId')) };
  const psets = [], qsets = [];
  for (const r of f.inverse('IFCRELDEFINESBYPROPERTIES', 'RelatedObjects').get(el) || []) {
    const def = f.attr(r, 'RelatingPropertyDefinition'), sid = def && def.ref;
    if (!sid) continue;
    const line = api.GetLine(id, sid, true), name = val(line.Name);
    if (f.type(sid) === 'IFCPROPERTYSET') psets.push({ name, props: (line.HasProperties || []).map(p => ({ name: val(p.Name), value: val(p.NominalValue) })) });
    else if (f.type(sid) === 'IFCELEMENTQUANTITY') qsets.push({ name, props: (line.Quantities || []).map(q => { const k = Object.keys(q).find(x => QTY.test(x)); return { name: val(q.Name), value: val(q[k]), kind: k ? k.replace(/Value$/, '') : '' }; }) });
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
