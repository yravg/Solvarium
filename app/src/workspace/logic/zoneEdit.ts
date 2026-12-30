// F72 2D zones, board G-05: the geometry of "Select and edit". Pure, no DOM. A zone is the rectangle { x, y, w, h } in percent of the plan
// (ext.F72.zones, lob.js setupOf). ASSUMED: zones stay rectangles; the minimum side is 2 % (mock wording "kept at 2 %"); a zone cannot leave the plan.
export const ZONE_MIN = 2;
export const SNAPS = [0, 1, 5] as const; // Off, 1 %, 5 % (a viewer preference, not saved with the project)
export const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
export type ZoneHandle = (typeof HANDLES)[number];
export type FitRectNote = 'min' | 'edge' | null;

export interface ZoneRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FitRectResult {
  rect: ZoneRect;
  note: FitRectNote;
}

export interface ZoneItem {
  id: string;
  name: string;
  rect: ZoneRect;
}

export interface ZoneOverlap {
  id: string;
  name: string;
  pct: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const r1 = (v: number): number => Math.round(v * 10) / 10;
/** a value on the snap grid; step 0 (Off) keeps one decimal, as the drawn zones do */
export const snapTo = (v: number, step: number): number => (step > 0 ? Math.round(v / step) * step : r1(v));

/** The rect kept inside the plan with sides of at least ZONE_MIN. `note` says what was changed: 'min' | 'edge' | null. */
export function fitRect(rect: ZoneRect): FitRectResult {
  let note: FitRectNote = null;
  const w0 = Number.isFinite(rect.w) ? rect.w : ZONE_MIN, h0 = Number.isFinite(rect.h) ? rect.h : ZONE_MIN;
  const w = clamp(w0, ZONE_MIN, 100), h = clamp(h0, ZONE_MIN, 100);
  if (w !== w0 || h !== h0) note = w0 < ZONE_MIN || h0 < ZONE_MIN ? 'min' : 'edge';
  const x = clamp(Number.isFinite(rect.x) ? rect.x : 0, 0, 100 - w), y = clamp(Number.isFinite(rect.y) ? rect.y : 0, 0, 100 - h);
  if (!note && (x !== rect.x || y !== rect.y)) note = 'edge';
  return { rect: { x: r1(x), y: r1(y), w: r1(w), h: r1(h) }, note };
}

/** Move by (dx, dy) percent; the corner lands on the snap grid. */
export function moveRect(rect: ZoneRect, dx: number, dy: number, step = 0): FitRectResult {
  return fitRect({ ...rect, x: snapTo(rect.x + dx, step), y: snapTo(rect.y + dy, step) });
}

/** Drag one of the eight handles by (dx, dy) percent: only the edges that handle owns move, each on the snap grid, never past the minimum side. */
export function resizeRect(rect: ZoneRect, handle: ZoneHandle | string, dx: number, dy: number, step = 0): FitRectResult {
  let l = rect.x, r = rect.x + rect.w, t = rect.y, b = rect.y + rect.h;
  if (handle.includes('w')) l = clamp(snapTo(l + dx, step), 0, r - ZONE_MIN);
  if (handle.includes('e')) r = clamp(snapTo(r + dx, step), l + ZONE_MIN, 100);
  if (handle.includes('n')) t = clamp(snapTo(t + dy, step), 0, b - ZONE_MIN);
  if (handle.includes('s')) b = clamp(snapTo(b + dy, step), t + ZONE_MIN, 100);
  return fitRect({ x: l, y: t, w: r - l, h: b - t });
}

/** Keyboard: arrows move one step (the snap value, 1 % when Off), Alt + arrows resize (right / down grow), Shift = 5 steps. null for any other key. */
export function nudgeRect(rect: ZoneRect, key: string, { alt = false, shift = false }: { alt?: boolean; shift?: boolean } = {}, step = 0): FitRectResult | null {
  const d = (step || 1) * (shift ? 5 : 1);
  const dirs: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
  const v = dirs[key];
  if (!v) return null;
  return alt ? fitRect({ ...rect, w: rect.w + v[0], h: rect.h + v[1] }) : fitRect({ ...rect, x: rect.x + v[0], y: rect.y + v[1] });
}

/** Zones that share area with zone `id`: [{ id, name, pct }], pct = the shared area as % of the edited zone's own area (ASSUMED reading of "overlaps by 4 %"). */
export function overlaps(zones: ZoneItem[], id: string): ZoneOverlap[] {
  const z = zones.find(q => q.id === id); if (!z) return [];
  const a = z.rect, area = a.w * a.h, out: ZoneOverlap[] = [];
  for (const o of zones) {
    if (o.id === id) continue;
    const w = Math.min(a.x + a.w, o.rect.x + o.rect.w) - Math.max(a.x, o.rect.x), h = Math.min(a.y + a.h, o.rect.y + o.rect.h) - Math.max(a.y, o.rect.y);
    if (w > 0 && h > 0) out.push({ id: o.id, name: o.name, pct: Math.round((w * h) / area * 100) });
  }
  return out;
}
