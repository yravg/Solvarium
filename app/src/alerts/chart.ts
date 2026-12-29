// Cost / days scatter (REC-020, REC-021): geometry only. x = days, y = cost; the axes auto-scale to every point (baseline, do-nothing and each
// ready recommendation) with padding; a recommendation still computing has no point yet (REC-022).
export interface AlertMetricPoint {
  days: number;
  cost: number;
}

export interface ChartRecommendation {
  id: string;
  name?: string;
  colour?: string;
  status: string;
  metrics?: AlertMetricPoint | null;
}

export interface ChartPoint {
  id: string;
  kind: 'baseline' | 'alert' | 'rec';
  days: number;
  cost: number;
  label?: string;
  colour?: string;
  x: number;
  y: number;
}

export function chartModel(
  { baseline, doNothing, recs = [] }: { baseline?: AlertMetricPoint | null; doNothing?: AlertMetricPoint | null; recs?: readonly ChartRecommendation[] },
  { w = 360, h = 220, pad = 0.08, margin = 36 }: { w?: number; h?: number; pad?: number; margin?: number } = {},
) {
  const pts: Array<Omit<ChartPoint, 'x' | 'y'>> = [];
  if (baseline) pts.push({ id: 'baseline', kind: 'baseline', days: baseline.days, cost: baseline.cost, label: 'Baseline' });
  if (doNothing) pts.push({ id: 'do-nothing', kind: 'alert', days: doNothing.days, cost: doNothing.cost, label: 'Do nothing' });
  for (const r of recs) if (r.metrics && (r.status === 'ready' || r.status === 'opened' || r.status === 'accepted')) pts.push({ id: r.id, kind: 'rec', days: r.metrics.days, cost: r.metrics.cost, label: r.name, colour: r.colour });
  if (!pts.length) return { points: [] as ChartPoint[], xs: [0, 1] as [number, number], ys: [0, 1] as [number, number] };
  const span = (vals: number[]): [number, number] => { const lo = Math.min(...vals), hi = Math.max(...vals), d = hi - lo || Math.max(1, Math.abs(hi) * 0.1); return [lo - d * pad, hi + d * pad]; };
  const xs = span(pts.map(p => p.days)), ys = span(pts.map(p => p.cost));
  const px = (d: number): number => margin + (d - xs[0]) / (xs[1] - xs[0]) * (w - margin * 1.5), py = (c: number): number => h - margin - (c - ys[0]) / (ys[1] - ys[0]) * (h - margin * 1.5);
  return { w, h, margin, xs, ys, points: pts.map(p => ({ ...p, x: px(p.days), y: py(p.cost) })) };
}
