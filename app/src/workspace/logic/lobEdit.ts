// TLC-006 Chart Editor and REC-034 compare overlay for the time-location chart (F72). Pure, no React.
// A drag on the chart changes LOCATION only (the start / finish position of a block); dates always come from the schedule. Decoupled
// activities are blocks that live on the chart (ext.F72.free) and are not schedule activities. The overlay draws a second plan as ghost lines.
import { fieldValue } from './lob.ts';

export interface FreeLobBlock {
  id: string;
  name: string;
  x1: number;
  x2: number;
  t1: number;
  t2: number;
  series: string;
}

export interface GhostLobSegment {
  id: string;
  name: string;
  x1: number;
  x2: number;
  t1: number;
  t2: number;
  ghost: true;
}

export const EDITOR_TABS = ['activities', 'paths', 'locations'] as const;
const num = (v: unknown): number | null => (v === '' || v == null ? null : Number.isFinite(+v) ? +v : null);
const clampTo = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const r1 = (v: number): number => Math.round(v * 100) / 100;

/** snap a location to a step (0 = free) */
export const snap = (v: number, step: number): number => (step > 0 ? Math.round(v / step) * step : v);

/** pixel x on the plot -> location, clamped to the axis */
export function locAt(scene: { plot: { x: number; w: number } }, axis: { xmin: number; xmax: number }, px: number): number {
  const { x, w } = scene.plot;
  return axis.xmin + clampTo((px - x) / w, 0, 1) * (axis.xmax - axis.xmin);
}

/** the new start / finish location after dragging a handle ('start' | 'end') or the body of a block to `to`; stays on the axis, the body keeps its length */
export function moveSeg(seg: { x1: number; x2: number }, mode: 'start' | 'end' | 'body' | string, to: number, { min, max }: { min: number; max: number }): { xs: number; xf: number } {
  const v = r1(clampTo(to, min, max));
  if (mode === 'start') return { xs: v, xf: seg.x2 };
  if (mode === 'end') return { xs: seg.x1, xf: v };
  // the body: `to` is where the block's low end goes; the length and the direction stay
  const lo = Math.min(seg.x1, seg.x2), len = Math.abs(seg.x2 - seg.x1), shift = clampTo(to, min, max - len) - lo;
  return { xs: r1(seg.x1 + shift), xf: r1(seg.x2 + shift) };
}

/** ext.F72.fields with the start / finish location of one activity set (the record is copied, never mutated) */
export function fieldsWith(fields: Record<string, any> | null | undefined, setup: { xStart: string; xFinish: string }, id: string, { xs, xf }: { xs: number; xf: number }): Record<string, any> {
  const out: Record<string, any> = { ...(fields || {}) };
  for (const [key, val] of [[setup.xStart, xs], [setup.xFinish, xf]] as Array<[string, number]>) {
    const cur = out[key] || { name: key, values: {} };
    out[key] = { ...cur, values: { ...(cur.values || {}), [id]: val } };
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ decoupled activities
let seq = 0;
const newId = (): string => 'f' + Date.now().toString(36) + (seq++).toString(36);
/** add a decoupled block; unusable numbers refuse (the list comes back unchanged), dates given backwards are put in order */
export function addFree(list: FreeLobBlock[], d: Record<string, any>): FreeLobBlock[] {
  const x1 = num(d.x1), x2 = num(d.x2), t1 = num(d.t1), t2 = num(d.t2);
  if (x1 == null || x2 == null || t1 == null || t2 == null) return list;
  return [...list, { id: d.id || newId(), name: String(d.name || '').slice(0, 40) || 'Block', x1, x2, t1: Math.min(t1, t2), t2: Math.max(t1, t2), series: String(d.series || '').slice(0, 40) }].slice(0, 200);
}
export function patchFree(list: FreeLobBlock[], id: string, patch: Record<string, any>): FreeLobBlock[] {
  return list.map(b => {
    if (b.id !== id) return b;
    const o: any = { ...b };
    for (const k of ['x1', 'x2', 't1', 't2']) if (k in patch && num(patch[k]) != null) o[k] = +patch[k];
    if ('name' in patch) o.name = String(patch.name).slice(0, 40);
    if ('series' in patch) o.series = String(patch.series).slice(0, 40);
    if (o.t2 < o.t1) { const t = o.t1; o.t1 = o.t2; o.t2 = t; }
    return o;
  });
}
export const removeFree = (list: FreeLobBlock[], id: string): FreeLobBlock[] => list.filter(b => b.id !== id);

// ------------------------------------------------------------------------------------------------ editor tables
/** Activities tab: every block on the chart, schedule ones and decoupled ones */
export const activityRows = (model: any): any[] => model.segments.map((s: any) => ({ id: s.id, key: s.id, name: s.name, series: s.series, x1: s.x1, x2: s.x2, t1: s.t1, t2: s.t2, free: !!s.free, critical: !!s.critical }));
/** Paths tab: one row per series (the path of a team / WBS across the locations) */
export const pathRows = (model: any): any[] => model.series.map((s: any) => ({ value: s.value, color: s.color, line: s.line, count: s.count }));
/** Locations tab: control points, zones and reference lines of the setup */
export const locationRows = (setup: any): { points: any; zones: any; refs: any } => ({ points: setup.points, zones: setup.zones, refs: setup.refs });

// ------------------------------------------------------------------------------------------------ REC-034 overlay
const toGhost = (a: any, S: number | undefined, F: number | undefined, setup: any, project: any, ext: any): GhostLobSegment | null => {
  const xs = num(fieldValue(project, a, setup.xStart, ext)), xf = num(fieldValue(project, a, setup.xFinish, ext));
  if (xs == null || xf == null || S == null || F == null) return null;
  return { id: a.id, name: a.name, x1: xs, x2: xf, t1: S, t2: Math.max(S + 1e-6, F), ghost: true };
};
/** the blocks of ANOTHER plan on the same locations: the second scenario of the overlay */
export function ghostSegments(project: any, plan: any, setup: any, ext: any): GhostLobSegment[] {
  const out: GhostLobSegment[] = [];
  for (const a of project.activities) {
    if (!(a.dur > 0) || !plan || plan.S[a.id] === undefined) continue;
    const g = toGhost(a, plan.S[a.id], plan.F[a.id], setup, project, ext); if (g) out.push(g);
  }
  return out;
}
/** the Gantt change baseline ({ byId: { id: { S, F } } }) as the overlay */
export function ghostFromBaseline(project: any, base: any, setup: any, ext: any): GhostLobSegment[] {
  const out: GhostLobSegment[] = [];
  for (const a of project.activities) {
    const b = base && base.byId && base.byId[a.id]; if (!b || !(a.dur > 0)) continue;
    const g = toGhost(a, b.S, b.F, setup, project, ext); if (g) out.push(g);
  }
  return out;
}
/** how the live blocks differ from the overlay: blocks that moved, per-block start / finish shift (days, live minus overlay) and the finish of the chart */
export function overlayDelta(segments: any[], ghost: GhostLobSegment[]): { moved: number; shifts: Array<{ id: string; start: number; finish: number }>; finish: number } {
  const gm = new Map(ghost.map(g => [g.id, g]));
  const shifts: Array<{ id: string; start: number; finish: number }> = [];
  for (const s of segments) {
    const g = gm.get(s.id); if (!g) continue;
    const start = r1(s.t1 - g.t1), finish = r1(s.t2 - g.t2);
    if (Math.abs(start) > 1e-6 || Math.abs(finish) > 1e-6) shifts.push({ id: s.id, start, finish });
  }
  const end = (a: any[]): number => (a.length ? Math.max(...a.map(x => x.t2)) : 0);
  return { moved: shifts.length, shifts, finish: r1(end(segments) - end(ghost)) };
}
/** what the overlay can compare with: nothing, the change baseline when one is set, then each scenario */
export const overlayChoices = (scenarios: any[] | null | undefined, { hasBaseline = false }: { hasBaseline?: boolean } = {}): Array<{ key: string; name?: string }> => [
  { key: 'none' }, ...(hasBaseline ? [{ key: 'baseline' }] : []), ...(scenarios || []).map(s => ({ key: s.id, name: s.name })),
];
