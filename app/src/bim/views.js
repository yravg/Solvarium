// Saved viewpoints and scenes (IFC / BIM 3D stage B2, matrix BIM-062, board BM07). Two kinds, both kept on the project in
// ext.F187.views (one undo step per change): a viewpoint is a camera (position, target, field of view), played one after another as
// a walkthrough (Animation Viewpoint); a scene adds the view tab, hidden and dimmed elements, the section and the colour scheme
// (Animation Scene). cleanViews is the trust boundary for a stored or imported list.

export const MAX_VIEWS = 50, MAX_IDS = 200000, LEG_MS = 1500;
const num3 = (a) => (Array.isArray(a) && a.length === 3 && a.every(v => typeof v === 'number' && Number.isFinite(v)) ? a.slice() : null);
const ids = (a) => (Array.isArray(a) ? [...new Set(a.filter(Number.isInteger))].slice(0, MAX_IDS) : []);

function cleanSection(s) {
  if (!s || typeof s !== 'object') return null;
  const box = s.box && num3(s.box.min) && num3(s.box.max) ? { min: s.box.min.slice(), max: s.box.max.slice() } : null;
  const planes = (Array.isArray(s.planes) ? s.planes : []).filter(p => p && num3(p.n) && Number.isFinite(p.c)).slice(0, 6)
    .map(p => ({ n: p.n.slice(), c: p.c, off: Number.isFinite(p.off) ? p.off : 0 }));
  return box || planes.length ? { box, planes } : null;
}

/** a stored or imported list, checked field by field; an entry without a valid id or camera is dropped */
export function cleanViews(x) {
  if (!Array.isArray(x)) return [];
  const out = [], seen = new Set();
  for (const v of x.slice(0, MAX_VIEWS)) {
    if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !/^v\d{1,6}$/.test(v.id) || seen.has(v.id)) continue;
    const pos = num3(v.cam && v.cam.pos), target = num3(v.cam && v.cam.target);
    if (!pos || !target) continue;
    seen.add(v.id);
    const kind = v.kind === 'scene' ? 'scene' : 'viewpoint';
    const fov = Number.isFinite(v.fov) ? Math.min(90, Math.max(20, v.fov)) : 45;
    const e = { id: v.id, kind, name: String(v.name == null ? '' : v.name).trim().slice(0, 120) || v.id, cam: { pos, target }, fov };
    if (kind === 'scene') Object.assign(e, { view: typeof v.view === 'string' ? v.view.slice(0, 60) : '', hidden: ids(v.hidden), dim: v.dim == null ? null : ids(v.dim), section: cleanSection(v.section), bd: typeof v.bd === 'string' ? v.bd.slice(0, 20) : '' });
    out.push(e);
  }
  return out;
}

export const viewsOf = (project) => cleanViews(project && project.ext && project.ext.F187 && project.ext.F187.views);
export const nextViewId = (list) => 'v' + (list.reduce((m, v) => Math.max(m, Number(v.id.slice(1)) || 0), 0) + 1);
/** a default name: "Viewpoint 3", "Scene 2" (counted per kind) */
export const nextViewName = (list, kind) => (kind === 'scene' ? 'Scene ' : 'Viewpoint ') + (list.filter(v => v.kind === kind).length + 1);
export const addView = (list, v) => cleanViews([...list, { ...v, id: nextViewId(list) }]);
export const removeView = (list, id) => list.filter(v => v.id !== id);
export const renameView = (list, id, name) => cleanViews(list.map(v => (v.id === id ? { ...v, name } : v)));
/** move one entry up (-1) or down (+1) inside its kind; the list order is the walkthrough order */
export function moveView(list, id, dir) {
  const i = list.findIndex(v => v.id === id); if (i < 0) return list;
  let j = i + dir; while (j >= 0 && j < list.length && list[j].kind !== list[i].kind) j += dir;
  if (j < 0 || j >= list.length) return list;
  const out = list.slice(); [out[i], out[j]] = [out[j], out[i]]; return out;
}

const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
/** the walkthrough camera at time t (ms) along the viewpoints, eased per leg; null after the last one */
export function camAt(path, t) {
  if (!path.length) return null;
  if (path.length === 1) return t <= LEG_MS ? { ...path[0].cam, fov: path[0].fov } : null;
  const leg = Math.floor(t / LEG_MS);
  if (leg >= path.length - 1) return t <= (path.length - 1) * LEG_MS ? { ...path[path.length - 1].cam, fov: path[path.length - 1].fov } : null;
  const k = ease((t - leg * LEG_MS) / LEG_MS), a = path[leg], b = path[leg + 1];
  return { pos: lerp(a.cam.pos, b.cam.pos, k), target: lerp(a.cam.target, b.cam.target, k), fov: a.fov + (b.fov - a.fov) * k };
}
