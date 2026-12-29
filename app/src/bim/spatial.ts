// Spatial edits (IFC / BIM 3D stage B2, board BM18; matrix BIM-173), pure.

export const MAX_STOREYS = 200;
export const MAX_MOVES = 200000;

export interface SpatialTreeNode {
  id: number;
  type?: string;
  name?: string;
  guid?: string;
  children?: SpatialTreeNode[];
}

export interface StoreyLayoutEntry {
  guid: string;
  name: string;
}

export interface SpatialEdits {
  layout: Record<string, StoreyLayoutEntry[]>;
  moves: Record<string, string>;
}

export interface BuildingRef {
  storeys: Array<{ guid?: string; ids: number[] }>;
}

export const isStorey = (n: { type?: string } | null | undefined): boolean => /storey/i.test((n && n.type) || '');
export const isBuilding = (n: { type?: string } | null | undefined): boolean => /^IfcBuilding$/i.test((n && n.type) || '');
const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() && v.length <= max ? v : null);

export function cleanSpatial(x: unknown): SpatialEdits {
  const out: SpatialEdits = { layout: {}, moves: {} };
  if (!x || typeof x !== 'object') return out;
  const o = x as Record<string, unknown>;
  for (const [b, list] of Object.entries(o.layout && typeof o.layout === 'object' ? (o.layout as Record<string, unknown>) : {})) {
    if (!str(b, 64) || !Array.isArray(list)) continue;
    const seen = new Set<string>(), l: StoreyLayoutEntry[] = [];
    for (const e of (list as Array<Record<string, unknown>>).slice(0, MAX_STOREYS)) {
      const g = e && str(e.guid, 64);
      if (!g || seen.has(g)) continue;
      seen.add(g);
      l.push({ guid: g, name: String(e.name == null ? '' : e.name).trim().slice(0, 120) || g });
    }
    out.layout[b] = l;
  }
  for (const [el, st] of Object.entries(o.moves && typeof o.moves === 'object' ? (o.moves as Record<string, unknown>) : {}).slice(0, MAX_MOVES)) {
    const k = str(el, 64), v = str(st, 64);
    if (k && v) out.moves[k] = v;
  }
  return out;
}

export const spatialOf = (project: { ext?: { F187?: { spatial?: unknown } } } | null | undefined): SpatialEdits =>
  cleanSpatial(project && project.ext && project.ext.F187 && project.ext.F187.spatial);
const empty = (e: SpatialEdits | null | undefined): boolean => !e || (!Object.keys(e.layout).length && !Object.keys(e.moves).length);

export function applySpatial(tree: SpatialTreeNode | null | undefined, edits: SpatialEdits | null | undefined): SpatialTreeNode | null | undefined {
  if (!tree || empty(edits)) return tree;
  const ed = edits!;
  let neg = 0;
  const lay = (n: SpatialTreeNode): SpatialTreeNode => {
    const kids = (n.children || []).map(lay);
    const L = isBuilding(n) && n.guid ? ed.layout[n.guid] : undefined;
    if (!L) return { ...n, children: kids };
    const have = new Map(kids.filter(isStorey).map((c) => [c.guid, c])), used = new Set<string>();
    const ordered: SpatialTreeNode[] = L.map((e) => {
      const o = have.get(e.guid);
      if (o) { used.add(e.guid); return { ...o, name: e.name }; }
      return { id: -(++neg), type: 'IfcBuildingStorey', name: e.name, guid: e.guid, children: [] };
    });
    return { ...n, children: [...ordered, ...kids.filter((c) => !isStorey(c) || (!used.has(c.guid || '') && (c.children || []).length > 0))] };
  };
  const t = lay(tree), storeys = new Map<string, SpatialTreeNode>();
  const find = (n: SpatialTreeNode): void => { if (isStorey(n) && n.guid) storeys.set(n.guid, n); (n.children || []).forEach(find); };
  find(t);
  const moved: Array<[string, SpatialTreeNode]> = [];
  const strip = (n: SpatialTreeNode): SpatialTreeNode => ({
    ...n,
    children: (n.children || []).filter((c) => {
      const to = c.guid && !isStorey(c) && !isBuilding(c) ? storeys.get(ed.moves[c.guid]) : undefined;
      if (to && to.guid) moved.push([to.guid, c]);
      return !to;
    }).map(strip),
  });
  const s = strip(t);
  storeys.clear();
  find(s);
  for (const [g, node] of moved) {
    const target = storeys.get(g);
    if (target) {
      if (!target.children) target.children = [];
      target.children.push(strip(node));
    }
  }
  return s;
}

export const nextStoreyGuid = (edits: { layout: Record<string, any> }): string =>
  'new-' + (Object.values(edits.layout).flat().reduce((m, e: any) => Math.max(m, /^new-(\d+)$/.test(e.guid) ? Number(e.guid.slice(4)) : 0), 0) + 1);
export const setLayout = (edits: SpatialEdits, buildingGuid: string, storeys: StoreyLayoutEntry[]): SpatialEdits =>
  cleanSpatial({ ...edits, layout: { ...edits.layout, [buildingGuid]: storeys } });
export const moveTo = (edits: SpatialEdits, elementGuids: string[], storeyGuid: string): SpatialEdits =>
  cleanSpatial({ ...edits, moves: { ...edits.moves, ...Object.fromEntries(elementGuids.map((g) => [g, storeyGuid])) } });

export function stepStorey(
  buildings: BuildingRef[],
  ids: Iterable<number>,
  guidOf: (id: number) => string | undefined,
  dir: 1 | -1 | number,
): { moves: Record<string, string>; moved: number; stuck: number } {
  const at = new Map<number, [BuildingRef, number]>();
  for (const b of buildings) b.storeys.forEach((s, i) => s.ids.forEach((id) => at.set(id, [b, i])));
  const moves: Record<string, string> = {};
  let stuck = 0;
  for (const id of ids) {
    const p = at.get(id), g = guidOf(id), t = p ? p[0].storeys[p[1] + dir] : null;
    if (!t || !g || !t.guid) { stuck++; continue; }
    moves[g] = t.guid;
  }
  return { moves, moved: Object.keys(moves).length, stuck };
}
