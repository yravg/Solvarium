// Spatial edits (IFC / BIM 3D stage B2, board BM18; matrix BIM-173), pure: Edit Spatial Structure (storeys of a building: rename, add,
// remove an empty one, reorder lowest first), Move to Building / Storey, Move Above / Below Storey. The edits are project data
// (ext.F187.spatial), never written into the IFC file:
//   { layout: { buildingGuid: [{ guid, name }] },  moves: { elementGuid: storeyGuid } }
// applySpatial(tree, edits) gives the tree every pane reads (Building Explorer, Level Map, Selection Info, levels for rules and
// breakdowns). No element is ever dropped: a move to a storey that no longer exists is ignored, and a storey left out of a layout
// stays while it still holds anything. New storeys get a guid "new-<n>" and a negative id (no clash with IFC express ids).

export const MAX_STOREYS = 200, MAX_MOVES = 200000;
export const isStorey = (n) => /storey/i.test((n && n.type) || '');
export const isBuilding = (n) => /^IfcBuilding$/i.test((n && n.type) || '');
const str = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v : null);

/** a stored edit set, checked field by field (trust boundary: the project file) */
export function cleanSpatial(x) {
  const out = { layout: {}, moves: {} };
  if (!x || typeof x !== 'object') return out;
  for (const [b, list] of Object.entries(x.layout && typeof x.layout === 'object' ? x.layout : {})) {
    if (!str(b, 64) || !Array.isArray(list)) continue;
    const seen = new Set(), l = [];
    for (const e of list.slice(0, MAX_STOREYS)) {
      const g = e && str(e.guid, 64); if (!g || seen.has(g)) continue;
      seen.add(g); l.push({ guid: g, name: String(e.name == null ? '' : e.name).trim().slice(0, 120) || g });
    }
    out.layout[b] = l;
  }
  for (const [el, st] of Object.entries(x.moves && typeof x.moves === 'object' ? x.moves : {}).slice(0, MAX_MOVES)) if (str(el, 64) && str(st, 64)) out.moves[el] = st;
  return out;
}
export const spatialOf = (project) => cleanSpatial(project && project.ext && project.ext.F187 && project.ext.F187.spatial);
const empty = (e) => !e || (!Object.keys(e.layout).length && !Object.keys(e.moves).length);

export function applySpatial(tree, edits) {
  if (!tree || empty(edits)) return tree;
  let neg = 0;
  const lay = (n) => {
    const kids = (n.children || []).map(lay), L = isBuilding(n) && n.guid && edits.layout[n.guid];
    if (!L) return { ...n, children: kids };
    const have = new Map(kids.filter(isStorey).map(c => [c.guid, c])), used = new Set();
    const ordered = L.map(e => { const o = have.get(e.guid); if (o) { used.add(e.guid); return { ...o, name: e.name }; } return { id: -(++neg), type: 'IfcBuildingStorey', name: e.name, guid: e.guid, children: [] }; });
    return { ...n, children: [...ordered, ...kids.filter(c => !isStorey(c) || (!used.has(c.guid) && (c.children || []).length))] };
  };
  const t = lay(tree), storeys = new Map();
  const find = (n) => { if (isStorey(n) && n.guid) storeys.set(n.guid, n); (n.children || []).forEach(find); };
  find(t);
  const moved = [];
  const strip = (n) => ({ ...n, children: (n.children || []).filter(c => { const to = c.guid && !isStorey(c) && !isBuilding(c) && storeys.get(edits.moves[c.guid]); if (to) moved.push([to.guid, c]); return !to; }).map(strip) });
  const s = strip(t);
  storeys.clear(); find(s);
  for (const [g, node] of moved) storeys.get(g).children.push(strip(node));
  return s;
}

/** next free guid for a new storey: new-1, new-2, ... over every layout */
export const nextStoreyGuid = (edits) => 'new-' + (Object.values(edits.layout).flat().reduce((m, e) => Math.max(m, /^new-(\d+)$/.test(e.guid) ? Number(e.guid.slice(4)) : 0), 0) + 1);
export const setLayout = (edits, buildingGuid, storeys) => cleanSpatial({ ...edits, layout: { ...edits.layout, [buildingGuid]: storeys } });
export const moveTo = (edits, elementGuids, storeyGuid) => cleanSpatial({ ...edits, moves: { ...edits.moves, ...Object.fromEntries(elementGuids.map(g => [g, storeyGuid])) } });

/** Move Above / Below Storey: each element to the next storey up (dir +1) or down (-1) in its building, lowest first.
 *  buildings = panes.js storeysOf(effective tree, index); guidOf = element id -> GlobalId */
export function stepStorey(buildings, ids, guidOf, dir) {
  const at = new Map();
  for (const b of buildings) b.storeys.forEach((s, i) => s.ids.forEach(id => at.set(id, [b, i])));
  const moves = {}; let stuck = 0;
  for (const id of ids) {
    const p = at.get(id), g = guidOf(id), t = p ? p[0].storeys[p[1] + dir] : null;
    if (!t || !g || !t.guid) { stuck++; continue; }
    moves[g] = t.guid;
  }
  return { moves, moved: Object.keys(moves).length, stuck };
}
