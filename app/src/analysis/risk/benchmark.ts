// Monte Carlo benchmark (F45): compares a run of mc.js with the export of a reference tool, SDPM Layout (main)
// or Primavera Risk Analysis (additional), on P50 / P80 / P90 finish, probability of the contract and LD dates,
// the finish S-curve, criticality index and tornado rank, and times a 5,000-activity run. Nothing here changes the run or the project. The reference file is data the user
// supplies: CSV or JSON with one row per activity, P-dates as ISO, dd/mm/yyyy or an engine finish day index.
import { percentiles, ssiTornado, wdAt } from './sensitivity.ts';
import { simulate } from './mc.js';
import { wasmRiskBenchmarkCurve } from '../../engine/analysisWasmBridge.ts';

export type BenchmarkToolKey = 'spider' | 'pra';
export type BenchmarkVerdict = 'pass' | 'warn' | 'fail';

export interface BenchmarkTolerance {
  finishWd: number;
  probPts: number;
  curvePts: number;
  ciPts: number;
  rank: number;
  topRank: number;
}

export interface ParsedReferenceRow {
  id: string;
  p50: unknown;
  p80: unknown;
  p90: unknown;
  ci: number | null;
  rank: number | null;
}

export interface ParsedReferenceOk {
  ok: true;
  tool: BenchmarkToolKey | null;
  synthetic?: boolean;
  meta: Record<string, any>;
  rows: ParsedReferenceRow[];
  curve: Record<string, Array<{ date: string; p: number }>>;
}

export type ParsedReferenceResult = ParsedReferenceOk | { ok: false; error: string };

export interface CompatibilityRow {
  key: string;
  ours: number;
  ref: number | null;
  state: 'n/a' | 'same' | 'warn' | 'differs';
  hard: boolean;
}

export interface BenchmarkCheck {
  kind: 'finish' | 'ci' | 'rank' | 'prob' | 'curve';
  id: string;
  name: string;
  measure: string;
  ours: number | null;
  ref: number;
  delta: number;
  unit: string;
  tol: number;
  result: BenchmarkVerdict;
  basis?: string;
  date?: number;
}

export interface BenchmarkCompareResult {
  tool: BenchmarkToolKey | null;
  blocked: boolean;
  compat: { rows: CompatibilityRow[]; blocked: boolean };
  checks: BenchmarkCheck[];
  counts: Record<BenchmarkVerdict, number>;
  ok: boolean;
  unmatched: string[];
  rank: { ref: string | null; state: 'n/a' | 'unstated' | 'same' | 'unsupported' };
  curves: Array<{ id: string; points: Array<{ t: number; ours: number; ref: number | null }>; gap: number; at: number }>;
}

export const TOOLS: Record<BenchmarkToolKey, string> = { spider: 'SDPM Layout', pra: 'Primavera Risk Analysis' };
// A check passes inside its band, warns inside the band but past WARN_AT of it, and fails outside it.
export const TOLERANCE: BenchmarkTolerance = { finishWd: 1, probPts: 2, curvePts: 2, ciPts: 3, rank: 1, topRank: 10 };
// Tornado rank is only compared like with like. SchedMate ranks activities on SSI (criticality × σ activity ÷ σ project)
// or on criticality index; a reference states which it used (`# rank basis: ssi | criticality`). Any other basis
// (correlation, cruciality) or none stated leaves the rank rows unscored, and the screen says why.
export const RANK_BASES = ['ssi', 'criticality'];
export const WARN_AT = 0.75;

const HEAD: Record<string, string[]> = {
  id: ['id', 'activity id', 'activity', 'task id'], p50: ['p50', 'p 50', 'p50 finish'], p80: ['p80', 'p 80', 'p80 finish'], p90: ['p90', 'p 90', 'p90 finish'],
  ci: ['criticality', 'criticality index', 'ci', 'critical index'], rank: ['tornado', 'tornado rank', 'rank'],
  date: ['date', 'finish date', 'curve date'], prob: ['probability', 'prob', 'cumulative probability', 'cdf', 'p(<=date)'],
};
const META: Record<string, string> = { tool: 'tool', iterations: 'iterations', seed: 'seed', activities: 'activities', links: 'links', distributions: 'distributions', calendars: 'calendars', 'rank basis': 'rankBasis' };
const norm = (s: unknown): string => String(s).trim().toLowerCase().replace(/[_\s]+/g, ' ');
const num = (v: unknown): number | null => { const n = parseFloat(String(v).replace(/,/g, '').replace('%', '')); return Number.isFinite(n) ? n : null; };
const splitCsv = (line: string): string[] => { const out: string[] = []; let cur = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };

export function basisOf(s: unknown): string | null {
  const t = norm(s || '');
  return !t ? null : /cruciality/.test(t) ? 'cruciality' : /ssi|sensitivity index/.test(t) ? 'ssi' : /critical/.test(t) ? 'criticality' : /correl/.test(t) ? 'correlation' : t;
}
function toolOf(s: unknown): BenchmarkToolKey | null { const t = norm(s || ''); return /spider|sdpm/.test(t) ? 'spider' : /primavera|pra|risk analysis/.test(t) ? 'pra' : null; }

// text: file contents; JSON when it starts with { or [. → { ok, tool, meta, rows: [{ id, p50, p80, p90, ci, rank }], curve } | { ok: false, error }.
// A row that carries only `date` and `probability` is a point of that activity's finish S-curve (cumulative share
// finishing on or before the date), not a result row: curve = { id: [{ date, p (0-1) }] } sorted by date.
export function parseReference(text: string): ParsedReferenceResult {
  const t = String(text || '').replace(/^﻿/, '').trim();
  if (!t) return { ok: false, error: 'empty file' };
  let raw: Array<Record<string, any>> = [], meta: Record<string, any> = {};
  if (/^[{[]/.test(t)) {
    let j: any; try { j = JSON.parse(t); } catch { return { ok: false, error: 'not valid JSON' }; }
    raw = Array.isArray(j) ? j : j.rows || j.activities || [];
    meta = Array.isArray(j) ? {} : { ...j.meta, tool: j.tool, ...Object.fromEntries(Object.keys(META).filter(k => j[k] != null && !Array.isArray(j[k])).map(k => [META[k], j[k]])), ...(j.rankBasis != null ? { rankBasis: j.rankBasis } : {}) };
    raw = raw.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [norm(k), v])));
  } else {
    const lines = t.split(/\r?\n/).filter(l => l.trim());
    while (lines.length && /^#/.test(lines[0])) { const m = /^#\s*([\w ]+?)\s*[:=]\s*(.*)$/.exec(lines.shift()!); if (m && META[norm(m[1])]) meta[META[norm(m[1])]] = m[2].trim(); }
    if (lines.length < 2) return { ok: false, error: 'no data rows' };
    const cols = splitCsv(lines[0]).map(norm);
    raw = lines.slice(1).map(l => { const c = splitCsv(l); return Object.fromEntries(cols.map((k, i) => [k, c[i]])); });
  }
  const pick = (r: Record<string, any>, key: string): any => { const k = HEAD[key].find(h => h in r); return k ? r[k] : undefined; };
  if (!raw.length || !raw.some(r => HEAD.id.some(h => h in r))) return { ok: false, error: 'no activity id column' };
  const all = raw.map(r => ({ id: String(pick(r, 'id') ?? '').trim(), p50: pick(r, 'p50') ?? null, p80: pick(r, 'p80') ?? null, p90: pick(r, 'p90') ?? null, ci: num(pick(r, 'ci') ?? ''), rank: num(pick(r, 'rank') ?? ''),
    date: String(pick(r, 'date') ?? '').trim(), prob: String(pick(r, 'prob') ?? '').trim() })).filter(r => r.id);
  if (!all.length) return { ok: false, error: 'no activity id column' };
  const isPoint = (r: (typeof all)[number]): boolean => Boolean(r.date && r.prob && num(r.prob) != null);
  const bare = (r: (typeof all)[number]): boolean => !r.p50 && !r.p80 && !r.p90 && r.ci == null && r.rank == null;
  const pts = all.filter(isPoint);
  const big = pts.some(r => !/%/.test(r.prob) && (num(r.prob) as number) > 1); // a plain column of 0-100 values is percent, of 0-1 values a share
  const curve: Record<string, Array<{ date: string; p: number }>> = {};
  for (const r of pts) (curve[r.id] = curve[r.id] || []).push({ date: r.date, p: Math.min(1, Math.max(0, /%/.test(r.prob) || big ? (num(r.prob) as number) / 100 : (num(r.prob) as number))) });
  const rows: ParsedReferenceRow[] = all.filter(r => !(isPoint(r) && bare(r))).map(({ date: _d, prob: _p, ...r }) => r);
  if (!rows.length && !pts.length) return { ok: false, error: 'no activity id column' };
  // criticality as a fraction (all values ≤ 1) is read as a share, else as a percentage
  const frac = rows.filter(r => r.ci != null).every(r => (r.ci as number) <= 1) && rows.some(r => r.ci != null && r.ci > 0 && r.ci < 1);
  if (frac) rows.forEach(r => { if (r.ci != null) r.ci *= 100; });
  const m2: Record<string, any> = Object.fromEntries(Object.entries(meta).filter(([, v]) => v != null && v !== ''));
  for (const k of ['iterations', 'seed', 'activities', 'links', 'distributions', 'calendars']) if (m2[k] != null) m2[k] = num(m2[k]);
  if (m2.rankBasis != null) m2.rankBasis = basisOf(m2.rankBasis);
  return { ok: true, tool: toolOf(m2.tool), meta: m2, rows, curve };
}

const DAY = 86400000;
const ymd = (s: unknown): number | null => {
  const str = String(s ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(str), y: number, mo: number, d: number;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(str))) { y = +m[3]; mo = +m[2]; d = +m[1]; } else return null;
  return Date.UTC(y, mo - 1, d);
};
// Reference P-value → engine exclusive finish day index; a plain number is taken as that index.
const dayOf = (v: unknown, startDate: unknown): number | null => {
  if (v == null || v === '') return null;
  const ms = ymd(v);
  if (ms != null) return Math.round((ms - (ymd(startDate) as number)) / DAY) + 1;
  return num(v);
};

const verdict = (delta: number, tol: number): BenchmarkVerdict => { const a = Math.abs(delta); return a > tol ? 'fail' : a > tol * WARN_AT ? 'warn' : 'pass'; };

// Preconditions: same network, distributions and iterations are hard (a run against another model says nothing);
// a different seed is expected and only informs. A reference that does not state a value is not checked on it.
export function compatibility(res: any, project: any, meta: Record<string, any> = {}): { rows: CompatibilityRow[]; blocked: boolean } {
  const ours: Record<string, number> = { activities: project.activities.length, links: project.activities.reduce((s: number, a: any) => s + a.preds.length, 0), calendars: Object.keys(project.calendars || {}).length,
    distributions: (res.modelled || []).length, iterations: res.iterations, seed: res.seed };
  const rows: CompatibilityRow[] = Object.keys(ours).map(k => {
    const ref = meta[k] == null ? null : meta[k];
    const soft = k === 'seed';
    const state: CompatibilityRow['state'] = ref == null ? 'n/a' : ref === ours[k] ? 'same' : soft ? 'warn' : 'differs';
    return { key: k, ours: ours[k], ref, state, hard: !soft };
  });
  return { rows, blocked: rows.some(r => r.hard && r.state === 'differs') };
}

// Our cumulative share finishing on or before exclusive finish index t; the reference's, interpolated linearly
// between its points (null outside the range it gives: a curve is never extended).
const ownCdf = (sorted: number[], t: number): number => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] <= t) lo = m + 1; else hi = m; } return lo / sorted.length; };
export function refCdf(points: Array<{ t: number; p: number }>, t: number): number | null {
  if (!points.length || t < points[0].t || t > points[points.length - 1].t) return null;
  let i = 0; while (i + 1 < points.length && points[i + 1].t <= t) i++;
  const a = points[i], b = points[i + 1];
  return !b || b.t === a.t ? a.p : a.p + (b.p - a.p) * (t - a.t) / (b.t - a.t);
}
const rankTable = (res: any, basis: string): Map<string, number> => {
  const tor: any[] = ssiTornado(res, res.durStats.length + 1);
  const rows = basis === 'criticality' ? tor.slice().sort((a, b) => b.ci - a.ci || b.ssi - a.ssi) : tor;
  return new Map(rows.map((t, i) => [t.id, i + 1]));
};

export function compareCurve(
  finishSamples: ArrayLike<number>,
  refPoints: Array<{ t: number; p: number }>,
  dateTs: Array<number | null> = [],
): {
  dateProbs: Array<{ own: number; ref: number } | null>;
  points: Array<{ t: number; ours: number; ref: number | null }>;
  gap: number;
  at: number;
} {
  if (!refPoints.length || !finishSamples.length) {
    return { dateProbs: dateTs.map(() => null), points: [], gap: 0, at: refPoints[0]?.t ?? 0 };
  }
  const fArr = finishSamples instanceof Float64Array ? finishSamples : Float64Array.from(finishSamples);
  const rT = new Float64Array(refPoints.length);
  const rP = new Float64Array(refPoints.length);
  for (let i = 0; i < refPoints.length; i++) {
    rT[i] = refPoints[i].t;
    rP[i] = refPoints[i].p;
  }
  const dT = new Float64Array(dateTs.length);
  for (let i = 0; i < dateTs.length; i++) dT[i] = dateTs[i] == null ? Number.NaN : dateTs[i]!;
  const raw = wasmRiskBenchmarkCurve(fArr, rT, rP, dT);
  if (raw) {
    const gap = raw[0];
    const at = raw[1];
    const nDates = Math.round(raw[2]);
    const nPts = Math.round(raw[3]);
    const dateProbs: Array<{ own: number; ref: number } | null> = new Array(nDates);
    for (let i = 0; i < nDates; i++) {
      const b = 4 + i * 3;
      dateProbs[i] = raw[b] === 1 ? { own: raw[b + 1], ref: raw[b + 2] } : null;
    }
    const points: Array<{ t: number; ours: number; ref: number | null }> = new Array(nPts);
    const pOff = 4 + nDates * 3;
    for (let i = 0; i < nPts; i++) {
      const b = pOff + i * 3;
      points[i] = { t: raw[b], ours: raw[b + 1], ref: raw[b + 2] };
    }
    return { dateProbs, points, gap, at };
  }
  const own = Array.from(finishSamples).sort((a, b) => a - b);
  const dateProbs: Array<{ own: number; ref: number } | null> = dateTs.map(t => {
    const rp = t == null ? null : refCdf(refPoints, t);
    return rp != null && t != null ? { own: ownCdf(own, t), ref: rp } : null;
  });
  const points: Array<{ t: number; ours: number; ref: number | null }> = [];
  let gap = 0, at = refPoints[0].t;
  for (let t = refPoints[0].t; t <= refPoints[refPoints.length - 1].t; t++) {
    const o = ownCdf(own, t), r = refCdf(refPoints, t), g = Math.abs(o - (r as number)) * 100;
    points.push({ t, ours: o, ref: r });
    if (g > gap) { gap = g; at = t; }
  }
  return { dateProbs, points, gap, at };
}

// res: mc.js result (with names, wdIdx); ref: parseReference() output; dates: [{ key, label, iso }] the contract and LD dates
// whose probability is checked → { blocked, compat, checks, counts, ok, unmatched, rank: { ref, state }, curves }.
export function compare(res: any, project: any, ref: ParsedReferenceOk, { startDate, tol = TOLERANCE, dates = [] }: { startDate?: string; tol?: Partial<BenchmarkTolerance>; dates?: Array<{ key?: string; label: string; iso: string }> } = {}): BenchmarkCompareResult {
  const T: BenchmarkTolerance = { ...TOLERANCE, ...tol };
  const compat = compatibility(res, project, ref.meta);
  if (compat.blocked) return { tool: ref.tool, blocked: true, compat, checks: [], counts: { pass: 0, warn: 0, fail: 0 }, ok: false, unmatched: [], rank: { ref: null, state: 'n/a' }, curves: [] };
  const checks: BenchmarkCheck[] = [], unmatched: string[] = [], name = (id: string): string => (res.names && res.names[id]) || id;
  const add = (c: Omit<BenchmarkCheck, 'result'>): number => checks.push({ result: verdict(c.delta, c.tol), ...c });
  const basis: string | null = (ref.meta && ref.meta.rankBasis) || null;
  const rank: BenchmarkCompareResult['rank'] = { ref: basis, state: !basis ? 'unstated' : RANK_BASES.includes(basis) ? 'same' : 'unsupported' };
  const rankOf = rank.state === 'same' && basis ? rankTable(res, basis) : new Map<string, number>();
  for (const r of ref.rows) {
    if (!(r.id in res.crit) && !res.tracked.includes(r.id)) { unmatched.push(r.id); continue; }
    const k = res.tracked.indexOf(r.id);
    if (k >= 0) {
      const P = percentiles(res, k) as Record<number, number>;
      for (const q of [50, 80, 90] as const) {
        const t = dayOf((r as any)['p' + q], startDate);
        if (t == null) continue;
        const own = P[q];
        add({ kind: 'finish', id: r.id, name: name(r.id), measure: 'P' + q, ours: own, ref: t, delta: wdAt(res, own) - wdAt(res, t), unit: 'wd', tol: T.finishWd });
      }
    }
    if (r.ci != null && r.id in res.crit) { const own = res.crit[r.id] * 100; add({ kind: 'ci', id: r.id, name: name(r.id), measure: 'CI', ours: own, ref: r.ci, delta: own - r.ci, unit: 'pts', tol: T.ciPts }); }
    if (rank.state === 'same' && r.rank != null && r.rank <= T.topRank) {
      const own = rankOf.get(r.id);
      add({ kind: 'rank', id: r.id, name: name(r.id), measure: 'Tornado', ours: own ?? null, ref: r.rank, delta: own == null ? Infinity : own - r.rank, unit: 'place', tol: T.rank, basis: basis || undefined });
    }
  }
  const curves: BenchmarkCompareResult['curves'] = [];
  for (const [id, pts] of Object.entries(ref.curve || {})) {
    const k = res.tracked.indexOf(id);
    if (k < 0) { if (!unmatched.includes(id)) unmatched.push(id); continue; }
    const P = pts.map(x => ({ t: dayOf(x.date, startDate), p: x.p })).filter((x): x is { t: number; p: number } => x.t != null).sort((a, b) => a.t - b.t);
    if (!P.length) continue;
    const dateTs = dates.map(d => dayOf(d.iso, startDate));
    const cmp = compareCurve(res.finish[k] as ArrayLike<number>, P, dateTs);
    for (let di = 0; di < dates.length; di++) {
      const dp = cmp.dateProbs[di];
      const t = dateTs[di];
      if (dp != null && t != null) {
        add({ kind: 'prob', id, name: name(id), measure: 'P(≤ ' + dates[di].label + ')', ours: dp.own * 100, ref: dp.ref * 100, delta: (dp.own - dp.ref) * 100, unit: 'pts', tol: T.probPts, date: t });
      }
    }
    const { points, gap, at } = cmp;
    curves.push({ id, points, gap, at });
    add({ kind: 'curve', id, name: name(id), measure: 'S-curve max gap', ours: gap, ref: 0, delta: gap, unit: 'pts', tol: T.curvePts, date: at });
  }
  const counts: Record<BenchmarkVerdict, number> = { pass: 0, warn: 0, fail: 0 };
  checks.forEach(c => counts[c.result]++);
  return { tool: ref.tool, blocked: false, compat, checks, counts, ok: checks.length > 0 && counts.fail === 0, unmatched, rank, curves };
}

const dec = (c: BenchmarkCheck): boolean => c.kind === 'ci' || c.kind === 'prob' || c.kind === 'curve';
export function benchmarkMd(b: BenchmarkCompareResult, { title = 'Monte Carlo benchmark', reference = '' }: { title?: string; reference?: string } = {}): string {
  const tool = (b.tool && TOOLS[b.tool]) || reference || 'reference tool';
  const out = [`# ${title}`, '', `Reference: ${tool}`, ''];
  out.push('| Check | Solvarium | Reference |', '|---|---|---|', ...b.compat.rows.map(r => `| ${r.key} | ${r.ours} | ${r.ref ?? 'not stated'} · ${r.state} |`), '');
  if (b.blocked) return out.concat('The benchmark did not compare: the network, distributions or iterations differ.').join('\n') + '\n';
  out.push(`Tornado rank basis: ${b.rank && b.rank.state === 'same' ? b.rank.ref + ' (Solvarium and the reference)' : b.rank && b.rank.state === 'unsupported' ? 'reference uses ' + b.rank.ref + ', which Solvarium does not rank on: rank not compared' : 'the reference does not state one: rank not compared'}`, '');
  out.push(`${b.counts.pass} pass · ${b.counts.warn} warn · ${b.counts.fail} fail of ${b.checks.length} checks`, '', '| ID | Activity | Measure | Solvarium | Reference | Delta | Tolerance | Result |', '|---|---|---|---|---|---|---|---|');
  for (const c of b.checks) out.push(`| ${c.id} | ${c.name} | ${c.measure} | ${dec(c) && c.ours != null ? c.ours.toFixed(1) : c.ours} | ${dec(c) ? c.ref.toFixed(1) : c.ref} | ${Number.isFinite(c.delta) ? (c.delta > 0 ? '+' : '') + (Math.round(c.delta * 10) / 10) : 'absent'} ${c.unit} | ± ${c.tol} | ${c.result} |`);
  for (const c of b.curves || []) out.push('', `S-curve ${c.id}: max gap ${c.gap.toFixed(1)} pts at exclusive finish day ${c.at}`);
  if (b.unmatched.length) out.push('', 'Reference rows with no matching activity: ' + b.unmatched.join(', '));
  return out.join('\n') + '\n';
}

// ---------- synthetic reference ----------
// A reference made from our own run with small fixed offsets, for the demo and the tests. It is NOT an export of
// SDPM Layout or Primavera Risk Analysis and the UI labels it so. bump: { id: pts } moves one criticality further;
// curveGap: pts the reference S-curve sits above ours (the first tracked activity, one point per calendar day).
const isoOf = (startDate: string, t: number): string => new Date((ymd(startDate) as number) + (t - 1) * DAY).toISOString().slice(0, 10);
export function syntheticReference(res: any, project: any, startDate: string, { tool = 'spider', bump = {}, p90Days = 1, top = 8, curveGap = 1 }: { tool?: BenchmarkToolKey; bump?: Record<string, number>; p90Days?: number; top?: number; curveGap?: number } = {}): ParsedReferenceOk {
  const rows = new Map<string, ParsedReferenceRow>();
  const row = (id: string): ParsedReferenceRow => { if (!rows.has(id)) rows.set(id, { id, p50: null, p80: null, p90: null, ci: null, rank: null }); return rows.get(id)!; };
  res.tracked.forEach((id: string, k: number) => { const P = percentiles(res, k) as Record<number, number>, r = row(id); r.p50 = isoOf(startDate, P[50]); r.p80 = isoOf(startDate, P[80]); r.p90 = isoOf(startDate, P[90] + p90Days); });
  ssiTornado(res, top).forEach((t: any, i: number) => { const r = row(t.id); r.ci = (res.crit[t.id] || 0) * 100 + (i % 2 ? -0.6 : 0.7) + (bump[t.id] || 0); r.rank = i + 1; });
  const curve: Record<string, Array<{ date: string; p: number }>> = {}, id0: string | undefined = res.tracked[0];
  if (id0 != null) {
    const s = Array.from(res.finish[0] as ArrayLike<number>).sort((a, b) => a - b), pts: Array<{ date: string; p: number }> = [];
    for (let t = s[0]; t <= s[s.length - 1] + 1; t++) pts.push({ date: isoOf(startDate, t), p: Math.min(1, Math.max(0, ownCdf(s, t) + curveGap / 100)) });
    curve[id0] = pts;
  }
  return { ok: true, tool, synthetic: true, curve, meta: { tool: TOOLS[tool], rankBasis: 'ssi', iterations: res.iterations, activities: project.activities.length, links: project.activities.reduce((s: number, a: any) => s + a.preds.length, 0), distributions: (res.modelled || []).length }, rows: [...rows.values()] };
}
export function referenceCsv(ref: ParsedReferenceOk): string {
  const head = ['# synthetic reference: made from a Solvarium run for tests and demo, not exported from ' + ((ref.tool && TOOLS[ref.tool]) || 'a tool'), '# tool: ' + ((ref.tool && TOOLS[ref.tool]) || ''), ...['iterations', 'activities', 'links', 'distributions'].map(k => `# ${k}: ${ref.meta[k]}`), ...(ref.meta.rankBasis ? ['# rank basis: ' + ref.meta.rankBasis] : [])];
  const pts = Object.entries(ref.curve || {}).flatMap(([id, ps]) => ps.map(x => [id, '', '', '', '', '', x.date, Math.round(x.p * 1000) / 10 + '%'].join(',')));
  const f = (v: number | null): string | number => (v == null ? '' : Number.isInteger(v) ? v : Math.round(v * 10) / 10);
  return head.concat('id,p50,p80,p90,criticality,tornado,date,probability', ref.rows.map(r => [r.id, r.p50, r.p80, r.p90, f(r.ci), f(r.rank)].map(v => v ?? '').join(',') + ',,'), pts).join('\n') + '\n';
}

// ---------- run time on a 5,000-activity network ----------
// The network is the open project copied in parallel until it holds `n` activities (as test:montecarlo does).
export function stressProject(P: any, n = 5000): any {
  const acts: any[] = [];
  for (let c = 0; acts.length < n; c++) for (const a of P.activities) if (acts.length < n) acts.push({ ...a, id: c + '-' + a.id, preds: a.preds.map((p: any) => ({ ...p, id: c + '-' + p.id })) });
  return { ...P, activities: acts };
}
export const triInputs = (P: any): Record<string, { o: number; ml: number; p: number; dist: 'tri' }> =>
  Object.fromEntries(P.activities.filter((a: any) => a.dur >= 3).map((a: any) => [a.id, { o: Math.round(a.dur * 0.9), ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' as const }]));

// → { activities, links, iterations, seconds, perSecond, budgetS, share, pass, memoryMb }. `run` is injectable for the test.
export function timeRun(P: any, { n = 5000, iterations = 5000, budgetS = 60, seed = 1, run = simulate, now = () => Date.now() }: { n?: number; iterations?: number; budgetS?: number; seed?: number; run?: typeof simulate; now?: () => number } = {}): { ok: boolean; activities: number; links: number; iterations: number; seconds: number; perSecond: number | null; budgetS: number; share: number; pass: boolean; memoryMb: number | null } {
  const B = stressProject(P, n), t0 = now();
  const r = run(B, { inputs: triInputs(B) }, { iterations, seed });
  const seconds = (now() - t0) / 1000;
  const proc = (globalThis as any).process;
  const mem = proc && proc.memoryUsage ? Math.round(proc.memoryUsage().heapUsed / 1048576) : null;
  return { ok: !!(r && r.ok), activities: B.activities.length, links: B.activities.reduce((s: number, a: any) => s + a.preds.length, 0), iterations: r && r.iterations,
    seconds, perSecond: seconds > 0 ? Math.round(iterations / seconds) : null, budgetS, share: seconds / budgetS, pass: seconds <= budgetS, memoryMb: mem };
}
