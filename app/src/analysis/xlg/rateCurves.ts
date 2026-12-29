// XLG-216..219 the panels of the production-rate dashboard (row 15, board 73). Pure; Rust twin solvarium-xlg rates.rs.
//
// lineTable(lines) -> rows + total: avg = joints / layDays (jts / calendar day), perProdH = joints / prodH, u = prodH / 24 / layDays.
// sCurve(series, planRate) -> { total, planDone, actualDone, count, hours }
// pearson(xs, ys) -> r to 2 decimals (null when a side has no spread)
// downtimeSplit(rows, causes) -> { total, byCause, byLine }
// repairRates(lines) -> { rows, total }
// histogram(events, bounds) -> counts per bin
// pareto(events, kind) -> { total, rows }
// matrix(m) -> { rows, totals, total, held }

import { r1, r2 } from './rateProfile.ts';

export interface LineTableInput {
  line: string;
  km: number;
  layDays: number;
  joints: number;
  prodH: number;
  [k: string]: unknown;
}

export interface SCurvePoint {
  qty: number;
  prodMin?: number;
}

export interface DowntimeLineRow {
  line: string;
  h: number[];
}

export interface RepairLineInput {
  line: string;
  repairs: number;
  joints: number;
}

export interface RateEventInput {
  min: number;
  kind?: string;
  cat?: string;
}

export interface ActivityMatrixInput {
  locations: string[];
  rows: Array<{ activity: string; h: number[] }>;
  held?: Array<{ activity: string; location: string; check: string }>;
}

export function lineTable<T extends LineTableInput>(lines: T[]) {
  const rows = lines.map((l) => ({ ...l, avg: r1(l.joints / l.layDays), perProdH: r2(l.joints / l.prodH), u: r2(l.prodH / 24 / l.layDays) }));
  const t = lines.reduce((s, l) => ({ km: s.km + l.km, layDays: s.layDays + l.layDays, joints: s.joints + l.joints, prodH: s.prodH + l.prodH }), { km: 0, layDays: 0, joints: 0, prodH: 0 });
  return { rows, total: { km: Math.floor(t.km * 1000 + 0.5) / 1000, layDays: t.layDays, joints: t.joints, prodH: t.prodH, avg: r1(t.joints / t.layDays), perProdH: r2(t.joints / t.prodH), u: r2(t.prodH / 24 / t.layDays) } };
}

export function sCurve(series: SCurvePoint[], planRate: number) {
  if (!(planRate > 0)) throw new Error('the plan needs a rate');
  const total = series.reduce((s, d) => s + d.qty, 0), totalMin = series.reduce((s, d) => s + (d.prodMin || 0), 0);
  let c = 0, m = 0, actualDone: number | null = null;
  const count: number[] = [], hours: number[] = [];
  series.forEach((d, i) => {
    c += d.qty; m += d.prodMin || 0;
    count.push(total ? r1(c / total * 100) : 0); hours.push(totalMin ? r1(m / totalMin * 100) : 0);
    if (actualDone == null && c >= total) actualDone = i + 1;
  });
  return { total, planDone: Math.ceil(total / planRate), actualDone, count, hours };
}

export function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n !== ys.length || n < 2) throw new Error('a correlation needs two or more pairs');
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) * (xs[i] - mx); syy += (ys[i] - my) * (ys[i] - my); }
  return sxx && syy ? r2(sxy / Math.sqrt(sxx * syy)) : null;
}

export function downtimeSplit(rows: DowntimeLineRow[], causes: string[]) {
  const total = rows.reduce((s, r) => s + r.h.reduce((a, b) => a + b, 0), 0);
  const byCause = causes.map((cause, k) => { const h = rows.reduce((s, r) => s + r.h[k], 0); return { cause, h, pct: total ? r1(h / total * 100) : 0 }; });
  return { total, byCause, byLine: rows.map((r) => ({ line: r.line, h: r.h.reduce((a, b) => a + b, 0), split: r.h })) };
}

export function repairRates(lines: RepairLineInput[]) {
  const rows = lines.map((l) => ({ line: l.line, repairs: l.repairs, joints: l.joints, pct: r1(l.repairs / l.joints * 100) }));
  const rep = lines.reduce((s, l) => s + l.repairs, 0), j = lines.reduce((s, l) => s + l.joints, 0);
  return { rows, total: { repairs: rep, joints: j, pct: r1(rep / j * 100) } };
}

export function histogram(events: Array<RateEventInput | unknown>, bounds: number[]): number[] {
  const counts: number[] = Array(bounds.length + 1).fill(0);
  for (const raw of events) {
    const e = raw as RateEventInput;
    if (!Number.isInteger(e.min) || e.min < 0) throw new Error('event duration is not whole minutes: ' + e.min);
    let b = 0;
    while (b < bounds.length && e.min > bounds[b]) b++;
    counts[b]++;
  }
  return counts;
}

export function pareto(events: Array<RateEventInput | unknown>, kind: string) {
  const by = new Map<string, number>();
  for (const raw of events) { const e = raw as RateEventInput; if (e.kind === kind && e.cat != null) by.set(e.cat, (by.get(e.cat) || 0) + e.min); }
  const list = [...by.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const tot = list.reduce((s, x) => s + x[1], 0);
  let cum = 0;
  return { total: r1(tot / 60), rows: list.map(([cat, min]) => { cum += min; return { cat, h: r1(min / 60), cumPct: r1(cum / tot * 100) }; }) };
}

export function matrix(m: ActivityMatrixInput) {
  const rows = m.rows.map((r) => {
    const lo = Math.min(...r.h), hi = Math.max(...r.h);
    return { activity: r.activity, h: r.h, fastest: m.locations.filter((_, k) => r.h[k] === lo), slowest: m.locations.filter((_, k) => r.h[k] === hi), spread: hi - lo };
  });
  const totals = m.locations.map((_, k) => m.rows.reduce((s, r) => s + r.h[k], 0));
  return { rows, totals, total: totals.reduce((a, b) => a + b, 0), held: m.held || [] };
}
