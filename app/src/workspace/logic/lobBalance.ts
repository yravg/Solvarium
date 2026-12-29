// F72 line of balance (LOB-001..003): the production-rate / quantity-location engine behind the time-location chart. Pure and deterministic.
// Input is the chart model of lob.js (lobModel): segments from (X start, day start) to (X finish, day finish), the control points that cut the
// location axis, a series per trade. X is the quantity metric of the chart (Spider: "slope = production rate", PRD 11.2); the days are the plan the Gantt shows.
//
//   locationsOf(model)                  the locations: the intervals between the control points, from the axis minimum (none = the whole axis)
//   tradesOf(model)                     one row per series in order of first work: { series, qty, time, rate, first, last, n }; time = working days of the union of the blocks (rate = quantity per working day, as the slope in lob.js)
//   locationTable(model, locs)          { series: [cell per location | null] }, cell { qty, start, finish, xStart, xFinish }: the start and finish line
//   bufferRows(trades, table, { buffer })  between successive trades: gap per location, min / max, relation, shift to the target buffer, rate matching
//   balanceAt(model, locs, day)         quantity done / remaining per trade and per location at a day, and the quantity lead of each trade over the next
//   lobBalance(model, { day, buffer })  all of the above in one record (the window and lobScene use it)
//
// ASSUMED (not in the Spider documentation, which only states slope = production rate and that converging lines are team clashes): the busy time of a trade
// (the union of its blocks in working days; overlapping blocks count once, pro rata), the trade order
// (by first work), the buffer as start of the follower minus finish of the leader in the same location, the relation from the first to the last common
// location, and the rate matching (the follower at the leader's rate keeps the buffer constant; shift = target buffer - minimum buffer).
export interface LobLocation {
  id: number;
  lo: number;
  hi: number;
  name: string;
}

export interface LobTradeRow {
  series: string;
  qty: number;
  time: number;
  rate: number;
  first: number;
  last: number;
  n: number;
  done?: number;
  remaining?: number;
  pct?: number;
  byLoc?: number[];
}

export interface LobLocationCell {
  qty: number;
  start: number;
  finish: number;
  xStart: number;
  xFinish: number;
}

export interface LobBufferRow {
  from: string;
  to: string;
  gaps: Array<number | null>;
  min: number | null;
  minAt: number | null;
  max: number | null;
  relation: 'converging' | 'diverging' | 'parallel' | null;
  shift: number | null;
  ratio: number | null;
  matchRate: number;
  matchDays: number | null;
}

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;
const EPS = 1e-9;
const byTime = (a: any, b: any): number => a.t1 - b.t1 || a.x1 - b.x1 || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const segsOf = (model: any): any[] => model.segments.filter((s: any) => !s.free).sort(byTime);

export function locationsOf({ points = [], axis }: { points?: any[]; axis: { xmin: number; xmax: number } }): LobLocation[] {
  const edges = [axis.xmin];
  for (const p of points) if (p.x > edges[edges.length - 1]) edges.push(p.x);
  if (edges.length === 1 || axis.xmax > edges[edges.length - 1]) edges.push(axis.xmax); // the last location runs to the axis maximum: the points are captions on the axis
  return edges.slice(1).map((hi, i) => ({ id: i, lo: edges[i], hi, name: (points.find((p: any) => p.x === hi) || {}).caption || 'L' + (i + 1) }));
}

export function tradesOf(model: any): LobTradeRow[] {
  const by = new Map<string, any[]>();
  for (const s of segsOf(model)) { if (!by.has(s.series)) by.set(s.series, []); by.get(s.series)!.push(s); }
  const rows: LobTradeRow[] = [...by].map(([series, ss]) => {
    let time = 0, end = -Infinity; // the segments are sorted by start: the union of [t1, t2], counted in working days (s.dur, the slope of lob.js) pro rata to the elapsed days it adds
    for (const s of ss) { time += (s.dur * Math.max(0, s.t2 - Math.max(s.t1, end))) / (s.t2 - s.t1); end = Math.max(end, s.t2); }
    const qty = ss.reduce((q: number, s: any) => q + Math.abs(s.x2 - s.x1), 0);
    return { series, qty: r6(qty), time: r6(time), rate: time > 0 ? r6(qty / time) : 0, first: r6(ss[0].t1), last: r6(end), n: ss.length };
  });
  return rows.sort((a, b) => a.first - b.first || a.series.localeCompare(b.series, undefined, { numeric: true }));
}

/** the part of a segment inside a location: { qty, in: [x, t], out: [x, t] } or null. A zero-length block sits in the location that holds its X. */
function piece(s: any, l: LobLocation, last: boolean): { qty: number; in: [number, number]; out: [number, number] } | null {
  if (s.x1 === s.x2) return (s.x1 >= l.lo && (s.x1 < l.hi || (last && s.x1 === l.hi))) ? { qty: 0, in: [s.x1, s.t1], out: [s.x1, s.t2] } : null;
  const a = Math.max(Math.min(s.x1, s.x2), l.lo), b = Math.min(Math.max(s.x1, s.x2), l.hi);
  if (b <= a) return null;
  const tAt = (x: number): number => s.t1 + ((x - s.x1) / (s.x2 - s.x1)) * (s.t2 - s.t1), fwd = s.x2 > s.x1, xi = fwd ? a : b, xo = fwd ? b : a;
  return { qty: b - a, in: [xi, tAt(xi)], out: [xo, tAt(xo)] };
}

export function locationTable(model: any, locs: LobLocation[]): Record<string, Array<LobLocationCell | null>> {
  const table: Record<string, Array<LobLocationCell | null>> = {};
  for (const s of segsOf(model)) {
    const cells = table[s.series] || (table[s.series] = locs.map(() => null));
    locs.forEach((l, i) => {
      const p = piece(s, l, i === locs.length - 1); if (!p) return;
      const c = cells[i] || (cells[i] = { qty: 0, start: Infinity, finish: -Infinity, xStart: 0, xFinish: 0 });
      c.qty += p.qty;
      if (p.in[1] < c.start) { c.start = p.in[1]; c.xStart = p.in[0]; }
      if (p.out[1] > c.finish) { c.finish = p.out[1]; c.xFinish = p.out[0]; }
    });
  }
  for (const cells of Object.values(table)) cells.forEach(c => { if (c) { c.qty = r6(c.qty); c.start = r6(c.start); c.finish = r6(c.finish); } });
  return table;
}

export function bufferRows(trades: LobTradeRow[], table: Record<string, Array<LobLocationCell | null>>, { buffer = 0 }: { buffer?: number } = {}): LobBufferRow[] {
  const rows: LobBufferRow[] = [];
  for (let i = 1; i < trades.length; i++) {
    const from = trades[i - 1], to = trades[i], fc = table[from.series] || [], tc = table[to.series] || [];
    const gaps: Array<number | null> = fc.map((c, j) => (c && tc[j] ? r6(tc[j]!.start - c.finish) : null));
    const have = gaps.map((g, j) => (g == null ? -1 : j)).filter(j => j >= 0);
    let min: number | null = null, minAt: number | null = null, max: number | null = null;
    for (const j of have) { const gj = gaps[j]!; if (min == null || gj < min) { min = gj; minAt = j; } if (max == null || gj > max) max = gj; }
    const trend = have.length > 1 ? gaps[have[have.length - 1]]! - gaps[have[0]]! : 0;
    rows.push({
      from: from.series, to: to.series, gaps, min, minAt, max,
      relation: have.length ? (trend < -EPS ? 'converging' : trend > EPS ? 'diverging' : 'parallel') : null,
      shift: min == null ? null : r6(buffer - min), ratio: from.rate > 0 ? r6(to.rate / from.rate) : null,
      matchRate: from.rate, matchDays: from.rate > 0 ? r6(to.qty / from.rate) : null,
    });
  }
  return rows;
}

export function balanceAt(model: any, locs: LobLocation[], day: number): { day: number; trades: Array<{ series: string; done: number; remaining: number; pct: number; byLoc: number[] }>; leads: Array<{ from: string; to: string; qty: number }> } {
  const trades = tradesOf(model), ss = segsOf(model);
  const out = trades.map(t => {
    const byLoc = locs.map(() => 0); let done = 0;
    for (const s of ss) {
      if (s.series !== t.series) continue;
      const f = s.t2 > s.t1 ? Math.max(0, Math.min(1, (day - s.t1) / (s.t2 - s.t1))) : day >= s.t2 ? 1 : 0, xf = s.x1 + (s.x2 - s.x1) * f, lo = Math.min(s.x1, xf), hi = Math.max(s.x1, xf);
      done += hi - lo;
      locs.forEach((l, i) => { byLoc[i] += Math.max(0, Math.min(hi, l.hi) - Math.max(lo, l.lo)); });
    }
    done = r6(done);
    return { series: t.series, done, remaining: r6(t.qty - done), pct: t.qty > 0 ? Math.round((done / t.qty) * 100) : 0, byLoc: byLoc.map(r6) };
  });
  return { day, trades: out, leads: out.slice(1).map((t, i) => ({ from: out[i].series, to: t.series, qty: r6(out[i].done - t.done) })) };
}

export function lobBalance(model: any, { day = null, buffer = 0 }: { day?: number | null; buffer?: number } = {}): any {
  const locations = locationsOf(model), trades = tradesOf(model), table = locationTable(model, locations);
  const at = day == null ? null : balanceAt(model, locations, day), done = new Map(((at && at.trades) || []).map(t => [t.series, t]));
  return {
    locations, table, day, buffer,
    trades: trades.map(t => (done.has(t.series) ? { ...t, ...done.get(t.series) } : t)),
    pairs: bufferRows(trades, table, { buffer }), leads: at ? at.leads : [],
  };
}
