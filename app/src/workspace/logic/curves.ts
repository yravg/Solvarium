// FEAT-09 resource / cost distribution curves (P6 RSRCCURVDATA style): how an activity's work and cost spread over its working days. A curve is a
// name of CURVES or 21 points (P6: the share of units at 0 %, 5 %, ... 100 % of the duration); it lives on the activity (a.curve). Uniform is the
// default and leaves every number unchanged; levelling (engine) never reads a curve, only the cost spread and its time-phased profile do.
//   curveWeights(curve, n) -> n weights (one per working day of the activity), each >= 0, summing to n (so totals do not change)
//   setCurve(project, id, curve) -> { ok, project, label } | { ok: false, error }
export type CurveSpec = unknown;

export interface CurvePreset {
  code: string;
  name: string;
  points: number[];
  builtin?: boolean;
}

export interface CurvesProject {
  activities: Array<{ id: string; curve?: string | number[]; [key: string]: unknown }>;
  ext?: { F210?: { curves?: CurvePreset[]; [key: string]: unknown }; [key: string]: unknown };
  [key: string]: unknown;
}

export const CURVES: Record<string, number[]> = {
  uniform: Array<number>(21).fill(1),
  front: Array.from({ length: 21 }, (_, i) => 2 - 1.8 * i / 20),         // starts high, tails off
  back: Array.from({ length: 21 }, (_, i) => 0.2 + 1.8 * i / 20),         // builds up to the end
  bell: Array.from({ length: 21 }, (_, i) => 0.1 + Math.sin(Math.PI * i / 20)), // ramps up, peaks in the middle, ramps down
};
export const CURVE_NAMES = Object.keys(CURVES);

const pointsOf = (curve: CurveSpec): number[] | null =>
  (Array.isArray(curve) && curve.length === 21 && curve.every(v => Number.isFinite(+v) && +v >= 0) && curve.some(v => +v > 0) ? curve.map(Number) : (typeof curve === 'string' && CURVES[curve]) || null);

export const validCurve = (curve: CurveSpec): boolean => curve == null || curve === '' || curve === 'uniform' || !!pointsOf(curve);

export function curveWeights(curve: CurveSpec, n: number): number[] {
  if (!(n > 0)) return [];
  const pts = pointsOf(curve);
  if (!pts || curve === 'uniform') return Array<number>(n).fill(1);
  const at = (x: number): number => { const f = x * 20, i = Math.min(19, Math.floor(f)); return pts[i] + (pts[i + 1] - pts[i]) * (f - i); }; // linear between points
  const w = Array.from({ length: n }, (_, k) => at((k + 0.5) / n)), s = w.reduce((a, b) => a + b, 0);
  return s > 0 ? w.map(v => v * n / s) : Array<number>(n).fill(1);
}

export function setCurve<P extends CurvesProject>(
  project: P,
  id: string,
  curve: CurveSpec,
): { ok: true; project: P; label: string } | { ok: false; error: string } {
  const a = project.activities.find(x => x.id === id);
  if (!a) return { ok: false, error: 'no activity ' + id };
  if (!validCurve(curve)) return { ok: false, error: 'a curve is one of ' + CURVE_NAMES.join(', ') + ' or 21 non-negative points' };
  const next = curve == null || curve === '' || curve === 'uniform' ? null : curve;
  const activities = project.activities.map(x => { if (x.id !== id) return x; const { curve: _, ...rest } = x; return next ? { ...rest, curve: next } : rest; });
  return { ok: true, project: { ...project, activities }, label: id + ' distribution curve ' + (typeof next === 'string' ? next : next ? 'custom' : 'uniform') };
}

export const P6_CURVE_PRESETS: CurvePreset[] = [
  { code: 'LINEAR', name: 'Linear (Uniform)', points: [4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.76, 4.8] },
  { code: 'BELL', name: 'Bell-Shaped (Standard)', points: [0, 0.5, 1.5, 3, 5, 7, 8.5, 9.5, 10, 10, 10, 9.5, 8.5, 7, 5, 3, 1.5, 0.5, 0, 0, 0] },
  { code: 'FRONT', name: 'Front Loaded', points: [9, 10, 10, 9, 8.5, 8, 7, 6.5, 6, 5, 4.5, 4, 3.5, 3, 2.5, 1.5, 1, 0.5, 0.5, 0, 0] },
  { code: 'BACK', name: 'Back Loaded', points: [0, 0.5, 0.5, 1, 1.5, 2.5, 3, 3.5, 4, 4.5, 5, 6, 6.5, 7, 8, 8.5, 9, 10, 10, 9, 0] },
  { code: 'TRAP', name: 'Trapezoidal', points: [2, 4, 6, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 5, 3, 2, 0, 0, 0, 0] },
  { code: 'TRIANG', name: 'Triangular', points: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0] },
];

export function prorateCurve21(points: ArrayLike<number | string> | null | undefined): number[] {
  const arr = Array.from({ length: 21 }, (_, i) => Math.max(0, Number(points && points[i]) || 0));
  const sum = arr.reduce((s, v) => s + v, 0);
  if (!(sum > 0)) return P6_CURVE_PRESETS[0].points.slice();
  const scaled = arr.map((v) => +((v / sum) * 100).toFixed(2));
  const diff = +(100 - scaled.reduce((s, v) => s + v, 0)).toFixed(2);
  const maxIdx = scaled.reduce((best, v, i) => (v > scaled[best] ? i : best), 0);
  scaled[maxIdx] = +(scaled[maxIdx] + diff).toFixed(2);
  return scaled;
}

export function readCurveDictionary(project: CurvesProject | null | undefined): CurvePreset[] {
  const custom = (project && project.ext && project.ext.F210 && Array.isArray(project.ext.F210.curves)) ? project.ext.F210.curves : [];
  return [...P6_CURVE_PRESETS.map((c) => ({ ...c, builtin: true })), ...custom.map((c) => ({ ...c, builtin: false }))];
}

export function upsertCustomCurve<P extends CurvesProject>(
  project: P,
  { code, name, points }: { code?: string; name?: string; points?: ArrayLike<number | string> },
): { ok: true; curve: CurvePreset; project: P } | { ok: false; error: string } {
  const cleanCode = String(code || '').trim().toUpperCase();
  if (!cleanCode) return { ok: false, error: 'Curve code is required' };
  const norm = prorateCurve21(points);
  const f210 = (project && project.ext && project.ext.F210) || {};
  const existing = Array.isArray(f210.curves) ? f210.curves : [];
  const nextRow: CurvePreset = { code: cleanCode, name: name || cleanCode, points: norm };
  const curves = existing.some((c) => c.code === cleanCode)
    ? existing.map((c) => (c.code === cleanCode ? nextRow : c))
    : [...existing, nextRow];
  return { ok: true, curve: nextRow, project: { ...project, ext: { ...(project.ext || {}), F210: { ...f210, curves } } } };
}

export function deleteCustomCurve<P extends CurvesProject>(project: P, code: string): { ok: true; project: P } {
  const f210 = (project && project.ext && project.ext.F210) || {};
  const curves = (Array.isArray(f210.curves) ? f210.curves : []).filter((c) => c.code !== code);
  return { ok: true, project: { ...project, ext: { ...(project.ext || {}), F210: { ...f210, curves } } } };
}
