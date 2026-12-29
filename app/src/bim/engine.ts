// IFC / BIM 3D engine adapter (docs/roadmap/ifc-bim-3d.md, step 2). The only file that imports upstream CadCraft cc-ifc.
import { IFC_SCHEMAS, schemaSupported } from '../workspace/logic/ifcBind.ts';

export interface IfcLicenceInfo {
  readonly licence: string;
  readonly notice: string;
}

export interface IfcApiLike {
  OpenModel: (data: Uint8Array, opts: { COORDINATE_TO_ORIGIN: boolean }) => number;
  GetModelSchema: (id: number) => string;
  CloseModel: (id: number) => void;
  file: (id: number) => IfcFileLike;
  properties: { getSpatialStructure: (id: number) => Promise<IfcSpatialRawNode | null> };
  GetLine: (id: number, sid: number, flat: boolean) => Record<string, unknown>;
  StreamAllMeshes: (id: number, cb: (fm: IfcFlatMeshLike) => void) => void;
  GetGeometry: (id: number, geoId: number) => { GetVertexData: () => Float32Array; GetIndexData: () => Uint32Array };
}

export interface IfcFileLike {
  type: (id: number) => string;
  schema: { pretty: (up: string) => string };
  attr: (id: number, name: string) => unknown;
  inverse: (rel: string, attr: string) => Map<number, number[]>;
  ofType: (typeName: string) => number[];
}

export interface IfcSpatialRawNode {
  expressID: number;
  children: IfcSpatialRawNode[];
}

export interface IfcFlatMeshLike {
  expressID: number;
  geometries: Array<{
    geometryExpressID: number;
    flatTransformation: ArrayLike<number>;
    color?: { x: number; y: number; z: number; w?: number };
  }>;
}

export interface IfcOpenModel {
  api: IfcApiLike;
  id: number;
  schema: string;
  close: () => void;
}

export interface IfcSpatialNode {
  id: number;
  type: string;
  name: unknown;
  guid: unknown;
  children: IfcSpatialNode[];
}

export interface IfcElementIndexRow {
  id: number;
  cls: string;
  name: unknown;
  guid: unknown;
  family: string;
  systems: Array<{ id: number; name: string }>;
}

export interface IfcUnitScales {
  Length: number | null;
  Area: number | null;
  Volume: number | null;
  Weight: number | null;
}

export interface IfcFindQuery {
  cls?: string;
  field?: 'Name' | 'GlobalId' | 'Family' | 'Property';
  prop?: string;
  op?: 'contains' | 'equals' | 'starts' | 'exists';
  value?: unknown;
}

export interface IfcPropertyItem {
  name: unknown;
  value: unknown;
  kind?: string;
}

export interface IfcPropertySet {
  name: unknown;
  props: IfcPropertyItem[];
}

export interface IfcElementProperties {
  attributes: { Class: string; Name: unknown; GlobalId: unknown };
  psets: IfcPropertySet[];
  qsets: IfcPropertySet[];
}

export interface IfcMeshPart {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  matrix: number[];
  color: { x: number; y: number; z: number; w: number };
}

export interface IfcElementMesh {
  id: number;
  parts: IfcMeshPart[];
}

const engines = new Map<string, Promise<IfcApiLike>>();
export const LICENCE: IfcLicenceInfo = Object.freeze({ licence: '/cadcraft/LICENSE', notice: '/cadcraft/NOTICE' });

export function loadEngine(base = '/cadcraft/'): Promise<IfcApiLike> {
  if (!engines.has(base)) {
    const root = typeof location === 'undefined' ? base : new URL(base, location.href).href;
    const p: Promise<IfcApiLike> = (async () => {
      try {
        const [W, man] = await Promise.all([
          import(/* @vite-ignore */ root + 'ifc/api.js'),
          import(/* @vite-ignore */ root + 'manifold-3d/manifold.js').catch(() => null),
        ]);
        let manifold: unknown = false;
        try { if (man) { const m = await man.default(); m.setup?.(); manifold = m; } } catch { manifold = false; }
        return await new W.IfcAPI().Init({ manifold }) as IfcApiLike;
      } catch (e) {
        engines.delete(base);
        const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e);
        throw Object.assign(new Error('IFC engine did not load: ' + msg), { code: 'engine' });
      }
    })();
    engines.set(base, p);
  }
  return engines.get(base)!;
}

export function headerSchema(bytes: Uint8Array): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 20000));
  return (head.match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i) || [])[1] || '';
}

export function checkSchema(bytes: Uint8Array): string {
  const schema = headerSchema(bytes);
  if (!schemaSupported(schema)) throw Object.assign(new Error('unsupported schema ' + schema + ' (supported: ' + IFC_SCHEMAS.join(', ') + ')'), { code: 'schema', schema });
  return schema;
}

export function openModel(api: IfcApiLike, bytes: Uint8Array | ArrayBuffer): IfcOpenModel {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  checkSchema(data);
  const id = api.OpenModel(data, { COORDINATE_TO_ORIGIN: true });
  if (id < 0) throw Object.assign(new Error('the IFC file could not be read'), { code: 'broken' });
  return { api, id, schema: api.GetModelSchema(id), close: () => api.CloseModel(id) };
}

const val = (v: unknown): unknown => (v && typeof v === 'object' && 'value' in v ? val((v as { value: unknown }).value) : v ?? null);

export async function spatialTree({ api, id }: IfcOpenModel): Promise<IfcSpatialNode | null> {
  const f = api.file(id);
  const node = (n: IfcSpatialRawNode): IfcSpatialNode => {
    const up = f.type(n.expressID);
    return { id: n.expressID, type: f.schema.pretty(up) || up, name: val(f.attr(n.expressID, 'Name')), guid: val(f.attr(n.expressID, 'GlobalId')), children: n.children.map(node) };
  };
  const root = await api.properties.getSpatialStructure(id);
  return root ? node(root) : null;
}

export function elementIndex({ api, id }: IfcOpenModel, ids: number[]): IfcElementIndexRow[] {
  const f = api.file(id), byType = f.inverse('IFCRELDEFINESBYTYPE', 'RelatedObjects'), groups = f.inverse('IFCRELASSIGNSTOGROUP', 'RelatedObjects');
  const ref = (r: number, a: string): number | undefined => { const x = f.attr(r, a) as { ref?: number } | null | undefined; return x?.ref; };
  return ids.map(el => {
    const up = f.type(el), t = (byType.get(el) || []).map(r => ref(r, 'RelatingType')).find((x): x is number => Boolean(x));
    const systems = (groups.get(el) || [])
      .map(r => ref(r, 'RelatingGroup'))
      .filter((g): g is number => Boolean(g) && /SYSTEM$/.test(f.type(g!) || ''))
      .map(g => ({ id: g, name: String(val(f.attr(g, 'Name')) || f.schema.pretty(f.type(g))) }));
    return {
      id: el,
      cls: f.schema.pretty(up) || up,
      name: val(f.attr(el, 'Name')),
      guid: val(f.attr(el, 'GlobalId')),
      family: String(val(t ? f.attr(t, 'Name') : null) || val(f.attr(el, 'ObjectType')) || ''),
      systems,
    };
  });
}

const QTY = /^(Length|Area|Volume|Count|Weight|Time)Value$/;
const PREFIX: Record<string, number> = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9 };
const en = (v: unknown): string => String(v && typeof v === 'object' && 'enum' in v ? (v as { enum: unknown }).enum : val(v) ?? '');
const UNIT_KIND: Record<string, [keyof IfcUnitScales, number]> = { LENGTHUNIT: ['Length', 1], AREAUNIT: ['Area', 2], VOLUMEUNIT: ['Volume', 3], MASSUNIT: ['Weight', 1] };

export function unitScales({ api, id }: IfcOpenModel): IfcUnitScales {
  const f = api.file(id), out: IfcUnitScales = { Length: 1, Area: 1, Volume: 1, Weight: 1 };
  const proj = f.ofType('IFCPROJECT')[0];
  const ua = proj ? (f.attr(proj, 'UnitsInContext') as { ref?: number } | null | undefined) : null;
  const list = ((ua && ua.ref && f.attr(ua.ref, 'Units')) || []) as Array<{ ref?: number } | null>;
  for (const u of list) {
    const uid = u && u.ref;
    if (!uid) continue;
    const kind = UNIT_KIND[en(f.attr(uid, 'UnitType'))];
    if (!kind) continue;
    if (f.type(uid) !== 'IFCSIUNIT') { out[kind[0]] = null; continue; }
    const pre = en(f.attr(uid, 'Prefix')), base = en(f.attr(uid, 'Name')) === 'GRAM' ? 1e-3 : 1;
    out[kind[0]] = base * (pre && PREFIX[pre] ? PREFIX[pre] ** kind[1] : 1);
  }
  return out;
}

export function findElements(model: IfcOpenModel, ids: number[], q: IfcFindQuery): number[] {
  const f = model.api.file(model.id), want = String(q.value ?? '').trim().toLowerCase(), prop = String(q.prop || '').trim().toLowerCase();
  const test = (x: unknown): boolean => {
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

export function propValues(model: IfcOpenModel, ids: number[], prop: string): Record<number, unknown> {
  const want = String(prop || '').trim().toLowerCase(), out: Record<number, unknown> = {};
  if (!want) return out;
  for (const el of ids) {
    const p = properties(model, el), hit = [...p.psets, ...p.qsets].flatMap(x => x.props).find(x => String(x.name).toLowerCase() === want);
    if (hit && hit.value != null && hit.value !== '') out[el] = hit.value;
  }
  return out;
}

export function properties({ api, id }: IfcOpenModel, el: number): IfcElementProperties {
  const f = api.file(id), up = f.type(el);
  const attributes = { Class: f.schema.pretty(up) || up, Name: val(f.attr(el, 'Name')), GlobalId: val(f.attr(el, 'GlobalId')) };
  const psets: IfcPropertySet[] = [], qsets: IfcPropertySet[] = [];
  for (const r of f.inverse('IFCRELDEFINESBYPROPERTIES', 'RelatedObjects').get(el) || []) {
    const def = f.attr(r, 'RelatingPropertyDefinition') as { ref?: number } | null | undefined, sid = def && def.ref;
    if (!sid) continue;
    const line = api.GetLine(id, sid, true), name = val(line.Name);
    if (f.type(sid) === 'IFCPROPERTYSET') {
      const hasProps = (line.HasProperties || []) as Array<{ Name?: unknown; NominalValue?: unknown }>;
      psets.push({ name, props: hasProps.map(p => ({ name: val(p.Name), value: val(p.NominalValue) })) });
    } else if (f.type(sid) === 'IFCELEMENTQUANTITY') {
      const quants = (line.Quantities || []) as Array<Record<string, unknown>>;
      qsets.push({
        name,
        props: quants.map(q => {
          const k = Object.keys(q).find(x => QTY.test(x));
          return { name: val(q.Name), value: k ? val(q[k]) : null, kind: k ? k.replace(/Value$/, '') : '' };
        }),
      });
    }
  }
  return { attributes, psets, qsets };
}

export function meshes({ api, id }: IfcOpenModel): IfcElementMesh[] {
  const out: IfcElementMesh[] = [];
  api.StreamAllMeshes(id, (fm) => {
    const parts: IfcMeshPart[] = [];
    for (const g of fm.geometries) {
      const geo = api.GetGeometry(id, g.geometryExpressID), v = geo.GetVertexData(), idx = geo.GetIndexData();
      const positions = new Float32Array(v.length / 2), normals = new Float32Array(v.length / 2);
      for (let i = 0, j = 0; i < v.length; i += 6, j += 3) { positions.set(v.subarray(i, i + 3), j); normals.set(v.subarray(i + 3, i + 6), j); }
      const c = g.color || { x: 0, y: 0, z: 0, w: 1 };
      parts.push({ positions, normals, indices: new Uint32Array(idx), matrix: Array.from(g.flatTransformation), color: { x: c.x, y: c.y, z: c.z, w: c.w ?? 1 } });
    }
    out.push({ id: fm.expressID, parts });
  });
  return out;
}
