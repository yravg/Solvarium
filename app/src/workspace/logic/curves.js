// FEAT-09 resource / cost distribution curves (P6 RSRCCURVDATA style): how an activity's work and cost spread over its working days. A curve is a
// name of CURVES or 21 points (P6: the share of units at 0 %, 5 %, ... 100 % of the duration); it lives on the activity (a.curve). Uniform is the
// default and leaves every number unchanged; levelling (engine) never reads a curve, only the cost spread and its time-phased profile do.
//   curveWeights(curve, n) -> n weights (one per working day of the activity), each >= 0, summing to n (so totals do not change)
//   setCurve(project, id, curve) -> { ok, project, label } | { ok: false, error }
export const CURVES = {
  uniform: Array(21).fill(1),
  front: Array.from({ length: 21 }, (_, i) => 2 - 1.8 * i / 20),         // starts high, tails off
  back: Array.from({ length: 21 }, (_, i) => 0.2 + 1.8 * i / 20),         // builds up to the end
  bell: Array.from({ length: 21 }, (_, i) => 0.1 + Math.sin(Math.PI * i / 20)), // ramps up, peaks in the middle, ramps down
};
export const CURVE_NAMES = Object.keys(CURVES);
const pointsOf = (curve) => (Array.isArray(curve) && curve.length === 21 && curve.every(v => Number.isFinite(+v) && +v >= 0) && curve.some(v => +v > 0) ? curve.map(Number) : CURVES[curve] || null);
export const validCurve = (curve) => curve == null || curve === '' || curve === 'uniform' || !!pointsOf(curve);

export function curveWeights(curve, n) {
  if (!(n > 0)) return [];
  const pts = pointsOf(curve);
  if (!pts || curve === 'uniform') return Array(n).fill(1);
  const at = (x) => { const f = x * 20, i = Math.min(19, Math.floor(f)); return pts[i] + (pts[i + 1] - pts[i]) * (f - i); }; // linear between points
  const w = Array.from({ length: n }, (_, k) => at((k + 0.5) / n)), s = w.reduce((a, b) => a + b, 0);
  return s > 0 ? w.map(v => v * n / s) : Array(n).fill(1);
}

export function setCurve(project, id, curve) {
  const a = project.activities.find(x => x.id === id);
  if (!a) return { ok: false, error: 'no activity ' + id };
  if (!validCurve(curve)) return { ok: false, error: 'a curve is one of ' + CURVE_NAMES.join(', ') + ' or 21 non-negative points' };
  const next = curve == null || curve === '' || curve === 'uniform' ? null : curve;
  const activities = project.activities.map(x => { if (x.id !== id) return x; const { curve: _, ...rest } = x; return next ? { ...rest, curve: next } : rest; });
  return { ok: true, project: { ...project, activities }, label: id + ' distribution curve ' + (typeof next === 'string' ? next : next ? 'custom' : 'uniform') };
}
