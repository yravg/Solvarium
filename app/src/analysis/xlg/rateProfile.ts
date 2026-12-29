// XLG-207..210, 215, 216 vessel profiles and rate statistics (row 15, boards 71 and 73; PRD docs/plans/xlg-rates.prd.md). Pure: JSON in,
// JSON out, no Date, no randomness; Rust twin engine-rs/crates/solvarium-xlg/src/rates.rs (golden/xlg-rates.json).
//
// Rate basis rule (binding): every rate carries basis 'direct h' | 'window' | 'production h' | 'calendar day', a unit and its normalisers.
// Two bases are never mixed without a factor: production h <-> calendar day through u = production h / 24 (convertRate); direct h <->
// window only through a stored factor. Anything else throws ('basis mix refused').

import { wasmXlgCurveStats, wasmXlgLearningCurve } from '../../engine/analysisWasmBridge.ts';

export type RateBasis = 'direct h' | 'window' | 'production h' | 'calendar day';
export type SeriesDayFlag = 'full' | 'start-up' | 'laydown' | 'partial' | 'wow' | 'transit';

export interface CurveStats {
  n: number;
  p10: number | null;
  p50: number | null;
  p90: number | null;
  mean: number | null;
  cv: number | null;
}

export interface SeriesDayRow {
  date?: string;
  dpr?: string;
  line?: string | null;
  qty: number;
  prodMin?: number;
  flag?: SeriesDayFlag | string;
  cell?: string;
  [k: string]: unknown;
}

export interface RateCurveItem {
  id: string;
  activity?: string;
  basis: RateBasis | string;
  unit?: string;
  normalisers?: string;
  n?: number | null;
  p10?: number | null;
  p50?: number | null;
  p90?: number | null;
  cv?: number | null;
  learn?: number | null;
  trace?: string;
  [k: string]: unknown;
}

export interface VesselProfileVersion {
  v: number;
  made: string;
  from: string;
  frozenFor: string | null;
  state?: string;
  curves: RateCurveItem[];
}

export interface VesselProfile {
  id: string;
  name: string;
  type: string;
  project?: string;
  field?: string;
  lines?: string[];
  sourceFiles?: string[];
  versions: VesselProfileVersion[];
  [k: string]: unknown;
}

export interface RateLibrary {
  vessels: VesselProfile[];
}

export interface ActivityMapRule {
  type: string;
  words: string[];
  conf: number;
}

export const BASES: readonly RateBasis[] = ['direct h', 'window', 'production h', 'calendar day'];
export const FLAGS: readonly SeriesDayFlag[] = ['full', 'start-up', 'laydown', 'partial', 'wow', 'transit'];
export const CONFIRM_BELOW = 0.8;

export const r1 = (x: number): number => Math.floor(x * 10 + 0.5) / 10;
export const r2 = (x: number): number => Math.floor(x * 100 + 0.5) / 100;

const LN2 = 0.6931471805599453;
export function lnDet(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) throw new Error('ln of a value that is not positive: ' + x);
  let k = 0;
  while (x >= 1.5) { x /= 2; k++; }
  while (x < 0.75) { x *= 2; k--; }
  const s = (x - 1) / (x + 1), s2 = s * s;
  let term = s, sum = 0;
  for (let i = 1; i < 60; i += 2) { sum += term / i; term *= s2; }
  return 2 * sum + k * LN2;
}
export function expDet(x: number): number {
  const k = Math.floor(x / LN2 + 0.5), r = x - k * LN2;
  let term = 1, sum = 1;
  for (let i = 1; i < 30; i++) { term = term * r / i; sum += term; }
  for (let i = 0; i < k; i++) sum *= 2;
  for (let i = 0; i > k; i--) sum /= 2;
  return sum;
}

export function quantile(sorted: number[], p: number): number | null {
  const n = sorted.length;
  if (!n) return null;
  const h = (n + 0.25) * p + 0.375, lo = Math.floor(h);
  if (lo < 1) return sorted[0];
  if (lo >= n) return sorted[n - 1];
  return sorted[lo - 1] + (h - lo) * (sorted[lo] - sorted[lo - 1]);
}

export function curveStats(values: ArrayLike<number>): CurveStats {
  const n = values.length;
  const f64 = values instanceof Float64Array ? values : new Float64Array(n);
  if (!(values instanceof Float64Array)) {
    for (let i = 0; i < n; i++) {
      const v = values[i];
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error('rate value is not a number: ' + v);
      f64[i] = v;
    }
  } else {
    for (let i = 0; i < n; i++) {
      if (!Number.isFinite(f64[i])) throw new Error('rate value is not a number: ' + f64[i]);
    }
  }
  if (!n) return { n: 0, p10: null, p50: null, p90: null, mean: null, cv: null };
  const raw = wasmXlgCurveStats(f64);
  if (raw && raw[0] === n) {
    return { n, p10: raw[1], p50: raw[2], p90: raw[3], mean: raw[4], cv: raw[5] === 1 ? raw[6] : null };
  }
  const s = Array.from(f64).sort((a, b) => a - b);
  let sum = 0;
  for (const v of s) sum += v;
  const mean = sum / n;
  let ss = 0;
  for (const v of s) ss += (v - mean) * (v - mean);
  const cv = mean ? Math.sqrt(ss / n) / mean : null;
  return { n, p10: r1(quantile(s, 0.1)!), p50: r1(quantile(s, 0.5)!), p90: r1(quantile(s, 0.9)!), mean: r1(mean), cv: cv == null ? null : r2(cv) };
}

function checkSeries(series: Array<{ qty: number; flag?: string; dpr?: string; date?: string }>): void {
  for (const d of series) {
    if (!Number.isInteger(d.qty) || d.qty < 0) throw new Error(`${d.dpr || d.date}: quantity is not a whole number: ${d.qty}`);
    if (!(FLAGS as readonly string[]).includes(d.flag || '')) throw new Error(`${d.dpr || d.date}: unknown day flag: ${d.flag}`);
  }
}

export function seriesCurve(series: Array<{ qty: number; flag?: string; dpr?: string; date?: string }>, { filter = 'all' }: { filter?: 'all' | 'full' } = {}) {
  checkSeries(series);
  const use = filter === 'full' ? series.filter((d) => d.flag === 'full') : series;
  return { ...curveStats(use.map((d) => d.qty)), flagged: series.length - use.length, trace: use.map((d) => d.dpr) };
}

export function learning(series: Array<{ qty: number; flag?: string; dpr?: string; date?: string; line?: string | null }>, { firstN = 3, steadyTo = 8 }: { firstN?: number; steadyTo?: number } = {}) {
  checkSeries(series);
  const n = series.length;
  if (n > 0) {
    const lineIdx = new Map<string | null, number>();
    const qtyArr = new Int32Array(n);
    const lidArr = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const d = series[i];
      qtyArr[i] = d.qty | 0;
      const lid = d.line ?? null;
      let gi = lineIdx.get(lid);
      if (gi === undefined) { gi = lineIdx.size; lineIdx.set(lid, gi); }
      lidArr[i] = gi;
    }
    const raw = wasmXlgLearningCurve(qtyArr, lidArr, lineIdx.size, firstN, steadyTo);
    if (raw) {
      const byDay: Array<number | null> = new Array(steadyTo);
      for (let i = 0; i < steadyTo; i++) byDay[i] = raw[5 + i * 2] === 1 ? raw[5 + i * 2 + 1] : null;
      if (raw[0] !== 1) return { first: null, steady: null, factor: null, byDay };
      return { first: raw[1], steady: raw[2], factor: raw[3], byDay };
    }
  }
  const lines: Array<{ id: string | null; q: number[] }> = [];
  for (const d of series) {
    if (d.qty <= 0) continue;
    const lid = d.line ?? null;
    let l = lines.find((x) => x.id === lid);
    if (!l) { l = { id: lid, q: [] }; lines.push(l); }
    l.q.push(d.qty);
  }
  const byDay: Array<number | null> = [];
  for (let i = 0; i < steadyTo; i++) {
    const c = lines.filter((l) => l.q.length > i).map((l) => l.q[i]);
    byDay.push(c.length ? c.reduce((a, b) => a + b, 0) / c.length : null);
  }
  const first = lines.flatMap((l) => l.q.slice(0, firstN)), plateau = byDay.slice(firstN).filter((v): v is number => v != null);
  if (!first.length || !plateau.length) return { first: null, steady: null, factor: null, byDay: byDay.map((v) => (v == null ? null : r1(v))) };
  const f = first.reduce((a, b) => a + b, 0) / first.length, s = plateau.reduce((a, b) => a + b, 0) / plateau.length;
  return { first: r1(f), steady: r1(s), factor: r1(s / f), byDay: byDay.map((v) => (v == null ? null : r1(v))) };
}

export function powerFit(xs: number[], ys: number[]): { a: number; b: number } {
  const n = xs.length;
  if (n !== ys.length || n < 2) throw new Error('a power fit needs two or more points');
  if (xs[0] === xs[n - 1]) throw new Error('a power fit needs two different x values');
  const b = lnDet(ys[n - 1] / ys[0]) / lnDet(xs[n - 1] / xs[0]);
  return { a: r2(ys[0] / expDet(b * lnDet(xs[0]))), b: r2(b) };
}

export function convertRate(rate: { value: number; basis: string; unit?: string }, to: string, { u = null, factor = null }: { u?: number | null; factor?: number | null } = {}) {
  const from = rate.basis;
  if (!(BASES as readonly string[]).includes(from)) throw new Error('rate has no basis: shown, never fed or compared');
  if (!(BASES as readonly string[]).includes(to)) throw new Error('unknown basis: ' + to);
  if (from === to) return { value: rate.value, basis: to, factor: 1, how: 'same basis' };
  const pc = (a: string, b: string): boolean => (from === a && to === b);
  if (pc('production h', 'calendar day') || pc('calendar day', 'production h')) {
    if (!(u != null && u > 0)) throw new Error(`basis mix refused: ${from} to ${to} needs the utilisation u = production h / 24`);
    const k = 24 * u;
    return { value: from === 'production h' ? rate.value * k : rate.value / k, basis: to, factor: k, how: `u ${u} = production h / 24` };
  }
  if (factor != null && factor > 0) return { value: rate.value * factor, basis: to, factor, how: 'stored factor' };
  throw new Error(`basis mix refused: ${from} to ${to} without a stored factor`);
}

const latest = (v: VesselProfile): VesselProfileVersion => v.versions[v.versions.length - 1];
export function librarySummary(lib: RateLibrary) {
  const rows = lib.vessels.map((v) => {
    const l = latest(v);
    return { id: v.id, name: v.name, project: v.project, version: 'v' + l.v, state: l.frozenFor ? 'frozen ' + l.frozenFor : l.state || 'live', curves: l.curves.length };
  });
  return { vessels: rows.length, curves: rows.reduce((s, r) => s + r.curves, 0), rows };
}

export function importActuals(lib: RateLibrary, vesselId: string, { made, from, curves }: { made: string; from: string; curves: RateCurveItem[] }) {
  const i = lib.vessels.findIndex((v) => v.id === vesselId);
  if (i < 0) throw new Error('unknown vessel: ' + vesselId);
  for (const c of curves) if (!(BASES as readonly string[]).includes(c.basis)) throw new Error(`${c.id}: a rate curve needs its basis`);
  const v = lib.vessels[i], l = latest(v), created = !!l.frozenFor;
  const merge = (old: RateCurveItem[]): RateCurveItem[] => [...old.filter((c) => !curves.some((n) => n.id === c.id)), ...curves];
  const next: VesselProfileVersion = created ? { v: l.v + 1, made, from, frozenFor: null, state: 'draft', curves: merge(l.curves) } : { ...l, made, from, curves: merge(l.curves) };
  const versions = created ? [...v.versions, next] : [...v.versions.slice(0, -1), next];
  const vessels = lib.vessels.map((x, k) => (k === i ? { ...v, versions } : x));
  return { lib: { ...lib, vessels }, v: next.v, created };
}

export function citedVersion(lib: RateLibrary, tender: string): { vessel: string; v: number } | null {
  for (const v of lib.vessels) for (const x of v.versions) if (x.frozenFor === tender) return { vessel: v.id, v: x.v };
  return null;
}

const norm = (s: unknown): string => String(s || '').toLowerCase().replace(/[^a-z0-9.&]+/g, ' ').trim();
export function mapActivities(lines: string[], rules: ActivityMapRule[], confirmed: Record<string, string> = {}) {
  const rows = lines.map((text) => {
    const k = norm(text);
    if (confirmed[k]) return { text, type: confirmed[k], conf: 1, how: 'confirmed' as const };
    const words = new Set(k.split(' '));
    const r = rules.find((x) => x.words.every((w) => words.has(w)));
    return r ? { text, type: r.type, conf: r.conf, how: 'rule' as const } : { text, type: null as string | null, conf: 0, how: 'none' as const };
  });
  return { rows, mapped: rows.length, confirm: rows.filter((r) => r.conf < CONFIRM_BELOW).map((r) => r.text) };
}
export const confirmKey = norm;

export function syntheticExport(vessel: VesselProfile, { index = 1 }: { index?: number } = {}) {
  const pairs: Array<[string, string]> = [[vessel.name, `${vessel.type}-${String(index).padStart(2, '0')}`]];
  if (vessel.project) pairs.push([vessel.project, 'PKG-A']);
  if (vessel.field) pairs.push([vessel.field, 'FIELD-1']);
  [...(vessel.lines || [])].sort().forEach((l, k) => pairs.push([l, 'LINE-' + (k + 1)]));
  (vessel.sourceFiles || []).forEach((f, k) => pairs.push([f, 'SRC-' + String(k + 1).padStart(3, '0')]));
  pairs.sort((a, b) => b[0].length - a[0].length);
  const swap = (s: string): string => { let t = s; for (const [a, b] of pairs) t = t.split(a).join(b); return t; };
  const walk = (x: unknown): unknown => (typeof x === 'string' ? swap(x) : Array.isArray(x) ? x.map(walk) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v)])) : x);
  const { lines: _lines, sourceFiles: _sf, ...rest } = vessel;
  return { vessel: walk(rest) as Record<string, unknown>, replaced: pairs.map((p): [string, string] => [p[0], p[1]]).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)) };
}

export function dropPersonal(rows: Array<Record<string, unknown>>, fields: string[]) {
  const dropped: Record<string, number> = Object.fromEntries(fields.map((f) => [f, 0]));
  const out = rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) {
      if (!fields.includes(k)) { o[k] = v; continue; }
      dropped[k] += Array.isArray(v) ? v.length : v == null || v === '' ? 0 : 1;
    }
    return o;
  });
  return { rows: out, dropped };
}
