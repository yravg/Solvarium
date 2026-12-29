// I-09 IFC 4D binding, the part that needs no 3D engine: read the element list of an IFC file (STEP text), group the elements, bind each group to an
// activity, and say for a date which groups are done, in progress or not started. Nothing here draws and nothing changes the schedule. The 3D viewer
// (F12Ifc3d.jsx, camera maths in ifcView.js) draws the element boxes that readIfc extracts below.
//   readIfc(text)                     -> { schema, total, groups: [{ key, name, cls, n }], skipped, boxes: [{ k, o, u, v, w }], truncated, noGeometry }
//                                        boxes = one parallelepiped per element (corner o + edge vectors u, v, w, file units; never persisted); schemaSupported() gates the read
//   autoBind(groups, activities)      -> { [groupKey]: activityId }   by words of the group name and the class
//   bindRows(groups, bind, activities)-> [{ ...group, activity, state: 'bound' | 'unbound' | 'stale' }] and counts
//   stateAt(activity, cpm, day)       -> 'done' | 'progress' | 'notstarted'
// ASSUMED (Spider's IFC 4D layout and an IFC reader are not documented or chosen): STEP text (.ifc) only, no IFCZIP / ifcXML; an element is an entity of a
// building-element class whose 3rd attribute is its name; a group is class + name with trailing instance numbers cut; a bound activity is done at its finish.
// ASSUMED (extents, no Spider evidence): supported schemas are IFC2X3, IFC4 and IFC4X3 with their addenda (IFC4X1 / IFC4X2 / IFC2X_PLATFORM are refused); an element box comes from its
// ObjectPlacement chain (IfcLocalPlacement / IfcAxis2Placement3D) and the first Body item that is an IfcExtrudedAreaSolid over an IfcRectangleProfileDef or IfcCircleProfileDef (the circle gives its square bounding box), or an IfcBoundingBox; any other
// geometry (breps, swept discs, mapped items, linear placements) gives no box and is counted in `noGeometry`; at most MAX_BOXES boxes are kept.
export const MAX_BYTES = 100 * 1024 * 1024;   // ASSUMED ceiling: a 48 MB bridge model must load; the read is one pass over the text on this computer
/** '48 MB' / '812 KB' for the reading line */
export const fmtSize = (n?: any) => (n >= 1048576 ? Math.round(n / 1048576) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
/** the text of a File / Blob, read in chunks so `onPct(0..100)` can drive a progress bar; falls back to .text() without stream() */
export async function readTextProgress(file?: any, onPct?: any) {
  if (!file.stream) { const s = await file.text(); onPct(100); return s; }
  const rd = file.stream().getReader(), dec = new TextDecoder(); let out = '', got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; got += value.length; out += dec.decode(value, { stream: true }); onPct(Math.min(100, Math.round(got * 100 / Math.max(1, file.size)))); }
  return out + dec.decode();
}
export const MAX_BOXES = 4000;
export const IFC_SCHEMAS = ['IFC2X3', 'IFC4', 'IFC4X3'];
/** a FILE_SCHEMA name of the support list, with or without an addendum suffix (IFC4_ADD2_TC1, IFC4X3_ADD2) */
export const schemaSupported = (s?: any) => /^IFC(?:2X3|4X3|4)(?:_[A-Z0-9_]+)?$/i.test(String(s || ''));
const GEOM = new Set(['IFCCARTESIANPOINT', 'IFCDIRECTION', 'IFCAXIS2PLACEMENT3D', 'IFCAXIS2PLACEMENT2D', 'IFCLOCALPLACEMENT', 'IFCPRODUCTDEFINITIONSHAPE', 'IFCSHAPEREPRESENTATION', 'IFCEXTRUDEDAREASOLID', 'IFCRECTANGLEPROFILEDEF', 'IFCRECTANGLEHOLLOWPROFILEDEF', 'IFCCIRCLEPROFILEDEF', 'IFCCIRCLEHOLLOWPROFILEDEF', 'IFCBOUNDINGBOX']);
const ELEMENT = /^IFC(?:BUILDINGELEMENTPROXY|WALL|WALLSTANDARDCASE|COLUMN|COLUMNSTANDARDCASE|BEAM|BEAMSTANDARDCASE|SLAB|SLABSTANDARDCASE|FOOTING|PILE|MEMBER|MEMBERSTANDARDCASE|PLATE|PLATESTANDARDCASE|ROOF|STAIR|STAIRFLIGHT|RAMP|RAMPFLIGHT|DOOR|WINDOW|CURTAINWALL|COVERING|RAILING|BUILDINGELEMENTPART|REINFORCINGBAR|REINFORCINGMESH|PIPESEGMENT|DUCTSEGMENT|CABLECARRIERSEGMENT|FURNISHINGELEMENT|CIVILELEMENT|GEOGRAPHICELEMENT|EARTHWORKSELEMENT|PAVEMENT|KERB|RAIL|TRACK|BEARING|SIGN|SIGNAL|DEEPFOUNDATION|BUILTELEMENT)$/;
export const classLabel = (cls?: any) => { const s = String(cls || '').replace(/^IFC/i, ''); return 'Ifc' + s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); };

// the first `n` top-level attributes of one STEP entity, from just after its '(': a string as text, anything else (#ref, $, *, a list) as null.
// -> { out, end }: `end` is where the scan stopped, so the caller resumes there (an unclosed list on every line would otherwise be re-read to the end of the file
// once per entity); a single entity is read for at most SCAN characters.
const SCAN = 100000;
function attrs(t?: any, i?: any, n?: any) {
  const out: any[] = [], stop = Math.min(t.length, i + SCAN); let depth = 0;
  while (i < stop && out.length < n) {
    const c = t[i];
    if (c === "'") {
      let s = ''; i++;
      while (i < t.length) { if (t[i] === "'") { if (t[i + 1] === "'") { s += "'"; i += 2; continue; } break; } s += t[i++]; }
      i++; if (!depth) out.push(s);
    } else if (c === '(') { depth++; i++; }
    else if (c === ')') { if (!depth) break; i++; if (!--depth) out.push(null); }
    else if (c === ',' || /\s/.test(c)) i++;
    else { while (i < t.length && !/[,()'\s]/.test(t[i])) i++; if (!depth) out.push(null); }
  }
  return { out, end: i };
}
const groupName = (name?: any) => String(name || '').replace(/[\s:#_-]*\d+$/, '').replace(/[\s:#_-]*\d+$/, '').trim();
/** the group key of an element (class without StandardCase + name without its trailing number); BIM links (bim/links.js) read these binds through it */
export const groupKey = (cls?: any, name?: any) => classLabel(String(cls || '').toUpperCase().replace(/STANDARDCASE$/, '')) + '|' + (groupName(name) || '(no name)');

export function readIfc(text?: any) {
  const src = String(text || '');
  if (src.length > MAX_BYTES) throw new Error('too large');
  if (!/^\s*ISO-10303-21/.test(src.slice(0, 200)) || !/FILE_SCHEMA\s*\(\s*\(\s*'IFC/i.test(src.slice(0, 20000))) throw new Error('not an IFC STEP file');
  const schema = (src.slice(0, 20000).match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i) || [])[1] || '';
  if (!schemaSupported(schema)) throw Object.assign(new Error('unsupported schema ' + schema + ' (supported: ' + IFC_SCHEMAS.join(', ') + ')'), { code: 'schema', schema });
  const groups = new Map<any, any>(), idx = new Map<any, any>(), els: any[] = []; let total = 0, skipped = 0;
  const re = /#(\d+)\s*=\s*(IFC[A-Z0-9]+)\s*\(/g; let m: any;
  while ((m = re.exec(src))) {
    if (GEOM.has(m[2])) { idx.set(+m[1], re.lastIndex); continue; }
    if (!ELEMENT.test(m[2])) continue;
    const at = re.lastIndex, { out: a, end } = attrs(src, at, 3);   // GlobalId, OwnerHistory, Name
    re.lastIndex = Math.max(re.lastIndex, end);
    if (a.length < 3) { skipped++; continue; }
    const cls = classLabel(m[2].replace(/STANDARDCASE$/, '')), name = groupName(a[2]) || '(no name)', key = cls + '|' + name;
    const g = groups.get(key) || { key, name, cls, n: 0 }; g.n++; groups.set(key, g); total++;
    if (els.length < MAX_BOXES) els.push({ k: key, at });
    if (groups.size > 5000) throw new Error('too many element groups');
  }
  const { boxes, noGeometry } = extents(src, idx, els);
  return { schema, total, groups: [...groups.values()].sort((x?: any, y?: any) => x.cls.localeCompare(y.cls) || x.name.localeCompare(y.name)), skipped, boxes, truncated: total > els.length, noGeometry };
}

// ---------------------------------------------------------------- element extents (I-09 3D viewer)
// top-level attributes of one entity as raw tokens ('#12', '$', '(#20)', "'Body'", '4.'); `s` starts just after the entity's '('
function splitArgs(s?: any) {
  const out: any[] = []; let d = 0, q = false, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "'") q = false; continue; }
    if (c === "'") q = true;
    else if (c === '(') d++;
    else if (c === ')') { if (!d) { out.push(s.slice(from, i).trim()); return out; } d--; }
    else if (c === ',' && !d) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  out.push(s.slice(from).trim()); return out;
}
const refOf = (t?: any) => { const m = /^#(\d+)$/.exec(t || ''); return m ? +m[1] : 0; };
const refsOf = (t?: any) => (String(t || '').match(/#\d+/g) || []).map((x?: any) => +x.slice(1));
const numsOf = (t?: any) => { const v = String(t || '').replace(/[()]/g, '').split(',').map(Number); return [v[0] || 0, v[1] || 0, v[2] || 0]; };
const dot = (a?: any, b?: any) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v?: any) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a?: any, b?: any) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const r3 = (x?: any) => Math.round(x * 1000) / 1000 + 0;
// a frame is { p, X, Y, Z }: its origin and axes. apply() takes a vector of the frame to its parent; compose() puts a child frame into its parent's.
const apply = (f?: any, v?: any) => [0, 1, 2].map((i?: any) => f.X[i] * v[0] + f.Y[i] * v[1] + f.Z[i] * v[2]);
const compose = (f?: any, c?: any) => { const o = apply(f, c.p); return { p: [f.p[0] + o[0], f.p[1] + o[1], f.p[2] + o[2]], X: apply(f, c.X), Y: apply(f, c.Y), Z: apply(f, c.Z) }; };
const IDENT = { p: [0, 0, 0], X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };

function extents(src?: any, idx?: any, els?: any): any {
  let noSemi = Infinity;   // once a ';' is missing after position i it is missing after every later one: no rescan per entity
  const ent = (id?: any) => {
    const at = idx.get(id); if (at == null) return null;
    let j = at >= noSemi ? -1 : src.indexOf(';', at);
    if (j < 0) { noSemi = Math.min(noSemi, at); j = src.length; }
    return { t: src.slice(src.lastIndexOf('=', at) + 1, at - 1).trim(), a: splitArgs(src.slice(at, Math.min(j, at + 20000))) };
  };
  const point = (id?: any) => { const e = ent(id); return e && e.t === 'IFCCARTESIANPOINT' ? numsOf(e.a[0]) : null; };
  const dir = (id?: any) => { const e = ent(id); return e && e.t === 'IFCDIRECTION' ? numsOf(e.a[0]) : null; };
  const axis3 = (id?: any) => {   // IfcAxis2Placement3D(Location, Axis, RefDirection); Axis and RefDirection default to Z and X
    const e = ent(id); if (!e || e.t !== 'IFCAXIS2PLACEMENT3D') return null;
    const Z = unit(dir(refOf(e.a[1])) || [0, 0, 1]), x = dir(refOf(e.a[2])) || [1, 0, 0], d = dot(x, Z);
    const X = unit([x[0] - d * Z[0], x[1] - d * Z[1], x[2] - d * Z[2]]);
    return { p: point(refOf(e.a[0])) || [0, 0, 0], X, Y: cross(Z, X), Z };
  };
  const placed = (id?: any, depth = 0) => {   // IfcLocalPlacement(PlacementRelTo, RelativePlacement) as a frame in the world; null for any other placement
    const e = depth < 32 ? ent(id) : null; if (!e || e.t !== 'IFCLOCALPLACEMENT') return null;
    const own = axis3(refOf(e.a[1])), up = refOf(e.a[0]); if (!own) return null;
    if (!up) return own;
    const parent: any = placed(up, depth + 1); return parent ? compose(parent, own) : null;
  };
  const body = (shapeId?: any, world?: any) => {   // the first extruded rectangle or circle, or bounding box, among the element's representations -> [o, u, v, w] in the world
    const pds = ent(shapeId); if (!pds || pds.t !== 'IFCPRODUCTDEFINITIONSHAPE') return null;
    for (const rid of refsOf(pds.a[2])) {
      const rep = ent(rid); if (!rep || rep.t !== 'IFCSHAPEREPRESENTATION') continue;
      for (const iid of refsOf(rep.a[3])) {
        const it = ent(iid); if (!it) continue;
        if (it.t === 'IFCBOUNDINGBOX') {
          const c = point(refOf(it.a[0])), [x, y, z] = [1, 2, 3].map((i?: any) => Number(it.a[i]) || 0); if (!c) continue;
          return [apply(world, c).map((v?: any, i?: any) => v + world.p[i]), apply(world, [x, 0, 0]), apply(world, [0, y, 0]), apply(world, [0, 0, z])];
        }
        if (it.t !== 'IFCEXTRUDEDAREASOLID') continue;
        const prof = ent(refOf(it.a[0])), pos = axis3(refOf(it.a[1])) || IDENT, d = dir(refOf(it.a[2])) || [0, 0, 1], depth = Number(it.a[3]) || 0;
        if (!prof || !/^IFC(?:RECTANGLE|CIRCLE)(HOLLOW)?PROFILEDEF$/.test(prof.t)) continue;
        const round = /CIRCLE/.test(prof.t), px = (Number(prof.a[3]) || 0) * (round ? 2 : 1), py = round ? px : Number(prof.a[4]) || 0, p2 = ent(refOf(prof.a[2])), c = (p2 && p2.t === 'IFCAXIS2PLACEMENT2D' && point(refOf(p2.a[0]))) || [0, 0, 0];
        const F = compose(world, pos);
        return [apply(F, [c[0] - px / 2, c[1] - py / 2, 0]).map((v?: any, i?: any) => v + F.p[i]), apply(F, [px, 0, 0]), apply(F, [0, py, 0]), apply(F, [d[0] * depth, d[1] * depth, d[2] * depth])];
      }
    }
    return null;
  };
  const boxes: any[] = []; let noGeometry = 0;
  for (const el of els) {
    const a = splitArgs(src.slice(el.at, el.at + 4000)), world = placed(refOf(a[5])), b = world && body(refOf(a[6]), world);   // ObjectPlacement, Representation
    if (b) boxes.push({ k: el.k, o: b[0].map(r3), u: b[1].map(r3), v: b[2].map(r3), w: b[3].map(r3) }); else noGeometry++;
  }
  return { boxes, noGeometry };
}

// ---------------------------------------------------------------- binding
const words = (s?: any) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((w?: any) => w.length >= 3).map((w?: any) => w.replace(/(?<!s)s$/, ''));
/** group -> activity by shared words: a group takes the activity that holds at least half of its words and holds the most; a tie binds nothing */
export function autoBind(groups?: any, activities?: any) {
  const act = activities.filter((a?: any) => a.dur > 0 || a.dur === 0).map((a?: any) => ({ id: a.id, w: new Set(words(a.name + ' ' + a.id)) })), out: Record<string, any> = {};
  for (const g of groups) {
    const gw = [...new Set(words(g.name + ' ' + g.cls.slice(3)))], need = Math.max(1, Math.ceil(gw.length / 2));
    let best = 0, who: any = null, tie = false;
    for (const a of act) { const s = gw.filter((w?: any) => a.w.has(w)).length; if (s > best) { best = s; who = a.id; tie = false; } else if (s === best && s > 0) tie = true; }
    if (who && best >= need && !tie) out[g.key] = who;
  }
  return out;
}
export function bindRows(groups?: any, bind?: any, activities?: any) {
  const by = new Map(activities.map((a?: any) => [a.id, a])), b = bind || {};
  const rows = groups.map((g?: any) => { const a = b[g.key] ? by.get(b[g.key]) : null; return { ...g, activity: b[g.key] || '', state: !b[g.key] ? 'unbound' : a ? 'bound' : 'stale' }; });
  const sum = (st?: any) => rows.filter((r?: any) => r.state === st).reduce((s?: any, r?: any) => s + r.n, 0);
  return { rows, bound: sum('bound'), unbound: sum('unbound') + sum('stale'), total: rows.reduce((s?: any, r?: any) => s + r.n, 0) };
}

// ---------------------------------------------------------------- 4D
/** the schedule dates only: the activity as the CPM places it (S start index, F exclusive finish index); a milestone is done on its day */
export function stateAt(activity?: any, cpm?: any, day?: any) {
  if (!activity || !cpm || !cpm.S || cpm.S[activity.id] == null) return 'notstarted';
  const s = cpm.S[activity.id], f = cpm.F[activity.id] == null ? s : cpm.F[activity.id];
  if (activity.dur === 0 || f <= s) return day >= s ? 'done' : 'notstarted';
  return day >= f ? 'done' : day >= s ? 'progress' : 'notstarted';
}
export function fourD(rows?: any, activities?: any, cpm?: any, day?: any) {
  const by = new Map(activities.map((a?: any) => [a.id, a])), out = { done: 0, progress: 0, notstarted: 0, unbound: 0 };
  const list = rows.map((r?: any) => { const st = r.state === 'bound' ? stateAt(by.get(r.activity), cpm, day) : 'unbound'; out[st] += r.n; return { key: r.key, name: r.name, cls: r.cls, n: r.n, activity: r.activity, st }; });
  return { list, counts: out };
}
