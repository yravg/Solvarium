// Saved viewpoints and scenes (IFC / BIM 3D stage B2, matrix BIM-062, board BM07).

export const MAX_VIEWS = 50;
export const MAX_IDS = 200000;
export const LEG_MS = 1500;

export type Vec3Tuple = [number, number, number];
export type SavedViewKind = 'viewpoint' | 'scene';

export interface SavedCamera {
  pos: Vec3Tuple;
  target: Vec3Tuple;
}

export interface SavedSection {
  box: { min: Vec3Tuple; max: Vec3Tuple } | null;
  planes: Array<{ n: Vec3Tuple; c: number; off: number }>;
}

export interface SavedView {
  id: string;
  kind: SavedViewKind;
  name: string;
  cam: SavedCamera;
  fov: number;
  view?: string;
  hidden?: number[];
  dim?: number[] | null;
  section?: SavedSection | null;
  bd?: string;
}

const num3 = (a: unknown): Vec3Tuple | null =>
  (Array.isArray(a) && a.length === 3 && a.every((v) => typeof v === 'number' && Number.isFinite(v)) ? (a.slice() as Vec3Tuple) : null);
const ids = (a: unknown): number[] => (Array.isArray(a) ? [...new Set(a.filter((x): x is number => Number.isInteger(x)))].slice(0, MAX_IDS) : []);

function cleanSection(s: unknown): SavedSection | null {
  if (!s || typeof s !== 'object') return null;
  const o = s as Record<string, unknown>;
  const rawBox = o.box as { min?: unknown; max?: unknown } | null | undefined;
  const bMin = rawBox ? num3(rawBox.min) : null;
  const bMax = rawBox ? num3(rawBox.max) : null;
  const box = bMin && bMax ? { min: bMin, max: bMax } : null;
  const planes = (Array.isArray(o.planes) ? o.planes : [])
    .map((p): { n: Vec3Tuple; c: number; off: number } | null => {
      if (!p || typeof p !== 'object') return null;
      const po = p as Record<string, unknown>;
      const n = num3(po.n);
      if (!n || typeof po.c !== 'number' || !Number.isFinite(po.c)) return null;
      return { n, c: po.c, off: typeof po.off === 'number' && Number.isFinite(po.off) ? po.off : 0 };
    })
    .filter((p): p is { n: Vec3Tuple; c: number; off: number } => p !== null)
    .slice(0, 6);
  return box || planes.length ? { box, planes } : null;
}

export function cleanViews(x: unknown): SavedView[] {
  if (!Array.isArray(x)) return [];
  const out: SavedView[] = [], seen = new Set<string>();
  for (const raw of x.slice(0, MAX_VIEWS)) {
    if (!raw || typeof raw !== 'object') continue;
    const v = raw as Record<string, unknown>;
    if (typeof v.id !== 'string' || !/^v\d{1,6}$/.test(v.id) || seen.has(v.id)) continue;
    const cam = v.cam as { pos?: unknown; target?: unknown } | undefined;
    const pos = num3(cam && cam.pos), target = num3(cam && cam.target);
    if (!pos || !target) continue;
    seen.add(v.id);
    const kind: SavedViewKind = v.kind === 'scene' ? 'scene' : 'viewpoint';
    const fov = typeof v.fov === 'number' && Number.isFinite(v.fov) ? Math.min(90, Math.max(20, v.fov)) : 45;
    const e: SavedView = { id: v.id, kind, name: String(v.name == null ? '' : v.name).trim().slice(0, 120) || v.id, cam: { pos, target }, fov };
    if (kind === 'scene') {
      Object.assign(e, {
        view: typeof v.view === 'string' ? v.view.slice(0, 60) : '',
        hidden: ids(v.hidden),
        dim: v.dim == null ? null : ids(v.dim),
        section: cleanSection(v.section),
        bd: typeof v.bd === 'string' ? v.bd.slice(0, 20) : '',
      });
    }
    out.push(e);
  }
  return out;
}

export const viewsOf = (project: { ext?: { F187?: { views?: unknown } } } | null | undefined): SavedView[] =>
  cleanViews(project && project.ext && project.ext.F187 && project.ext.F187.views);
export const nextViewId = (list: ReadonlyArray<{ id: string }>): string =>
  'v' + (list.reduce((m, v) => Math.max(m, Number(v.id.slice(1)) || 0), 0) + 1);
export const nextViewName = (list: ReadonlyArray<{ kind: SavedViewKind }>, kind: SavedViewKind): string =>
  (kind === 'scene' ? 'Scene ' : 'Viewpoint ') + (list.filter((v) => v.kind === kind).length + 1);
export const addView = (list: SavedView[], v: Omit<SavedView, 'id'>): SavedView[] => cleanViews([...list, { ...v, id: nextViewId(list) }]);
export const removeView = (list: SavedView[], id: string): SavedView[] => list.filter((v) => v.id !== id);
export const renameView = (list: SavedView[], id: string, name: string): SavedView[] =>
  cleanViews(list.map((v) => (v.id === id ? { ...v, name } : v)));

export function moveView(list: SavedView[], id: string, dir: number): SavedView[] {
  const i = list.findIndex((v) => v.id === id);
  if (i < 0) return list;
  let j = i + dir;
  while (j >= 0 && j < list.length && list[j].kind !== list[i].kind) j += dir;
  if (j < 0 || j >= list.length) return list;
  const out = list.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

const lerp = (a: Vec3Tuple, b: Vec3Tuple, k: number): Vec3Tuple => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const ease = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));

export function camAt(path: SavedView[], t: number): { pos: Vec3Tuple; target: Vec3Tuple; fov: number } | null {
  if (!path.length) return null;
  if (path.length === 1) return t <= LEG_MS ? { ...path[0].cam, fov: path[0].fov } : null;
  const leg = Math.floor(t / LEG_MS);
  if (leg >= path.length - 1) return t <= (path.length - 1) * LEG_MS ? { ...path[path.length - 1].cam, fov: path[path.length - 1].fov } : null;
  const k = ease((t - leg * LEG_MS) / LEG_MS), a = path[leg], b = path[leg + 1];
  return { pos: lerp(a.cam.pos, b.cam.pos, k), target: lerp(a.cam.target, b.cam.target, k), fov: a.fov + (b.fov - a.fov) * k };
}
