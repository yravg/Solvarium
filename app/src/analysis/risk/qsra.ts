// QSRA read-outs on top of the Monte Carlo result (mc.js, unchanged): buffer handling (QSR-009), removal curves for the hover overlay (QSR-007),
// tail analysis by risk combination (QSR-010), shape detection (QSR-011), the CDF chart model with its markers, density, zoom and grid (QSR-004)
// and the grouping of the removal rows (QSR-008). Pure functions; no DOM.
// A result `r` is what simulate() returns: r.finish[k] (day index, exclusive finish), r.wdIdx, r.det.EF, r.tracked, r.events, r.firedBits.
import { simulate } from './mc.js';
import { pct } from './sample.ts';
import { wasmDetectShape, wasmTailAnalysis } from '../../engine/analysisWasmBridge.ts';

export interface BufferActivityInfo {
  id: string;
  name: string;
  dur: number;
}

export interface ZeroBuffersResult {
  project: any;
  record: {
    zeroed: BufferActivityInfo[];
    totalWd: number;
  };
}

export interface CdfPoint {
  wd: number;
  p: number;
}

export interface RemovalRow {
  id: string;
  kind?: 'risk' | 'group' | 'all';
  type?: string;
  p90Wd?: number;
  shiftWd?: number;
  curve?: CdfPoint[];
  post?: { p90Wd: number; shiftWd: number };
  error?: string;
}

export interface RemovalPlanStep {
  id: string;
  kind: 'risk' | 'group' | 'all';
  type?: string;
  events: any[];
}

export interface TailGroupRow {
  key: string;
  ids: string[];
  n: number;
  share: number;
  baseShare: number;
  medianLateWd: number;
}

export interface TailAnalysisResult {
  percentile: number;
  threshold: number | null;
  tailRuns: number;
  groups: TailGroupRow[];
  more?: number;
}

export interface ShapeOutcome {
  chance: number;
  medianWd: number;
  fromWd: number;
  toWd: number;
}

export interface ShapeResult {
  shape: 'unknown' | 'bimodal' | 'tight' | 'fat-tailed' | 'moderate';
  n: number;
  why?: string;
  p10?: number;
  p50?: number;
  p90?: number;
  p99?: number;
  sd?: number;
  outcomes?: ShapeOutcome[];
  excessKurtosis?: number;
}

export type CdfZoomMode = 'full' | 'body' | 'tail';
export type RemovalGrouping = 'none' | 'type';

const wd = (r: any, t: number): number => r.wdIdx[Math.max(0, Math.min(t, r.wdIdx.length - 1))];
const median = (xs: number[]): number => { const s = xs.slice().sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };

// ------------------------------------------------------------------------------------------------ QSR-009 buffers
export const BUFFER_RX = /\b(buffer|tra|time risk allowance|schedule reserve|contingency)\b/i;

/** Open activities with duration that are time buffers: named like one, or flagged kind 'buffer' / uf.buffer 'Y'. */
export function detectBuffers(project: any, rx = BUFFER_RX): BufferActivityInfo[] {
  return project.activities.filter((a: any) => a.status !== 'Complete' && a.dur > 0 && a.kind !== 'LOE'
    && (a.kind === 'buffer' || (a.uf && String(a.uf.buffer).toUpperCase() === 'Y') || rx.test(a.name || ''))).map((a: any) => ({ id: a.id, name: a.name, dur: a.dur }));
}

/** A copy of the project with the buffers at zero duration, and the record that goes into the run. The source project is untouched. */
export function zeroBuffers(project: any, buffers: BufferActivityInfo[] = detectBuffers(project)): ZeroBuffersResult {
  const ids = new Set(buffers.map(b => b.id));
  const p = { ...project, activities: project.activities.map((a: any) => (ids.has(a.id) ? { ...a, dur: 0, remain: a.status === 'Active' ? 0 : a.remain } : a)) };
  return { project: p, record: { zeroed: buffers.map(b => ({ id: b.id, name: b.name || '', dur: b.dur })), totalWd: buffers.reduce((s, b) => s + b.dur, 0) } };
}

/** simulate() with the buffers zeroed (default) and recorded as result.buffers; an input on a zeroed buffer is dropped. opts.zero === false keeps them and records that. */
export function simulateWithBuffers(project: any, cfg: any, simOpts?: any, { zero = true }: { zero?: boolean } = {}): any {
  const found = detectBuffers(project);
  if (!zero || !found.length) { const r = simulate(project, cfg, simOpts); if (r.ok) r.buffers = { zeroed: [], totalWd: 0, found: found.map(b => b.id), handled: false }; return r; }
  const z = zeroBuffers(project, found), drop = new Set(found.map(b => b.id));
  const inputs = Object.fromEntries(Object.entries((cfg && cfg.inputs) || {}).filter(([id]) => !drop.has(id)));
  const r = simulate(z.project, { ...cfg, inputs }, simOpts);
  if (r.ok) r.buffers = { ...z.record, found: found.map(b => b.id), handled: true };
  return r;
}

// ------------------------------------------------------------------------------------------------ QSR-007 removal curves
/** The empirical CDF of tracked k in working days: [{ wd, p }], one point per distinct value. */
export function cdfPoints(r: any, k = 0): CdfPoint[] {
  const s: number[] = Array.from(r.finish[k] as ArrayLike<number>, t => wd(r, t)).sort((a, b) => a - b), out: CdfPoint[] = [];
  for (let i = 0; i < s.length; i++) if (i === s.length - 1 || s[i + 1] !== s[i]) out.push({ wd: s[i], p: (i + 1) / s.length });
  return out;
}
const p90wd = (r: any, k: number): number => wd(r, pct(Array.from(r.finish[k] as ArrayLike<number>).sort((a, b) => a - b), 0.9));

/** Removal influence as a generator: one row per register event and a last 'ALL' row (every event removed), same seed as the base run, so the
 *  difference is the risk and not the draw. Each row: { id, p90Wd, shiftWd, curve }. A streaming UI shows "n of total" from the yields. */
export function* removalSteps(project: any, cfg: any, simOpts: any, base: any, k = 0): Generator<{ done: number; total: number; row: RemovalRow }> {
  const events: any[] = (cfg && cfg.events) || [], total = events.length + 1, baseP90 = p90wd(base, k);
  const row = (id: string, ev: any[]): RemovalRow => { const r = simulate(project, { ...cfg, events: ev }, simOpts); return r.ok ? { id, p90Wd: p90wd(r, k), shiftWd: baseP90 - p90wd(r, k), curve: cdfPoints(r, k) } : { id, error: r.error }; };
  for (let i = 0; i < events.length; i++) yield { done: i + 1, total, row: row(events[i].id, events.filter((_, j) => j !== i)) };
  yield { done: total, total, row: row('ALL', []) };
}
export function removalInfluence(project: any, cfg: any, simOpts: any, base: any, k = 0): RemovalRow[] { return Array.from(removalSteps(project, cfg, simOpts, base, k), s => s.row); }

// ------------------------------------------------------------------------------------------------ QSR-006 removal influence
/** The counterfactual runs: one per risk, one per risk type that has two risks or more (types: { [risk id]: type }; a type with one risk is that
 *  risk's own row), All Threats last. Each step: { id, kind: 'risk' | 'group' | 'all', type?, events: the risks that stay in the run }. */
export function removalPlan(cfg: any, types: Record<string, string> = {}): RemovalPlanStep[] {
  const ev: any[] = (cfg && cfg.events) || [], by = new Map<string, string[]>();
  for (const e of ev) { const ty = String(types[e.id] || '').trim(); if (ty) by.set(ty, [...(by.get(ty) || []), e.id]); }
  return [
    ...ev.map((e): RemovalPlanStep => ({ id: e.id, kind: 'risk', events: ev.filter(x => x !== e) })),
    ...[...by].filter(([, ids]) => ids.length > 1).sort(([a], [b]) => a.localeCompare(b)).map(([type, ids]): RemovalPlanStep => ({ id: 'G:' + type, kind: 'group', type, events: ev.filter(x => !ids.includes(x.id)) })),
    { id: 'ALL', kind: 'all', events: [] },
  ];
}
/** Runs the plan through `run(cfg) -> Promise<result>` (the worker pool: same project, options and seed as the base run), one row per step:
 *  { id, kind, type?, p90Wd, shiftWd, curve } with the P90 shift in working days against `base`; with `post` (the post-mitigation run) each row
 *  also carries post: { p90Wd, shiftWd } against it. onStep({ done, total, row }) after every row ("n of total"); stopped() ends between rows;
 *  a run that fails is a row with its error. */
export async function removalRun(
  cfg: any,
  base: any,
  run: (nextCfg: any) => Promise<any>,
  { k = 0, types = {}, post = null, onStep, stopped }: { k?: number; types?: Record<string, string>; post?: any; onStep?: (step: { done: number; total: number; row: RemovalRow }) => void; stopped?: () => boolean } = {},
): Promise<RemovalRow[]> {
  const plan = removalPlan(cfg, types), out: RemovalRow[] = [];
  const one = async (events: any[], mode: string, ref: any): Promise<{ p90Wd: number; shiftWd: number; curve: CdfPoint[] }> => { const r = await run({ ...cfg, events, mode }); if (!r.ok) throw new Error(r.error); return { p90Wd: p90wd(r, k), shiftWd: p90wd(ref, k) - p90wd(r, k), curve: cdfPoints(r, k) }; };
  for (const s of plan) {
    if (stopped && stopped()) break;
    let row: RemovalRow = { id: s.id, kind: s.kind, ...(s.type ? { type: s.type } : {}) };
    try {
      row = { ...row, ...(await one(s.events, 'pre', base)) };
      if (post) { const { p90Wd, shiftWd } = await one(s.events, 'post', post); row.post = { p90Wd, shiftWd }; }
    } catch (e: any) { row = { id: row.id, kind: row.kind, error: String((e && e.message) || e) }; }
    out.push(row);
    if (onStep) onStep({ done: out.length, total: plan.length, row });
  }
  return out;
}

/** What the hover draws: the base curve and the curve with `id` removed (null when the row is unknown). */
export function overlayFor(base: any, rows: RemovalRow[], id: string, k = 0): { id: string; base: CdfPoint[]; without: CdfPoint[]; shiftWd: number | undefined } | null {
  const row = rows.find(x => x.id === id);
  return row && row.curve ? { id, base: cdfPoints(base, k), without: row.curve, shiftWd: row.shiftWd } : null;
}

// ------------------------------------------------------------------------------------------------ QSR-010 tail analysis
/** Runs at or beyond the chosen percentile (default P90), grouped by which register events fired, with the share of the tail and the median
 *  working days later than the deterministic finish. baseShare is the group's share of ALL runs: share well above it names the combination that makes the tail. */
export function tailAnalysis(r: any, { percentile = 90, k = 0, top = 10 }: { percentile?: number; k?: number; top?: number } = {}): TailAnalysisResult {
  const rawFin = r.finish[k] as ArrayLike<number>;
  if (rawFin && rawFin.length) {
    const detWd = wd(r, r.det.EF[r.tracked[k]]);
    const evIds = ((r.events || []) as Array<{ id: string }>).map(e => String(e.id));
    const wasmRes = wasmTailAnalysis<TailAnalysisResult>(rawFin, r.wdIdx, r.firedBits || [], evIds, detWd, percentile, top);
    if (wasmRes) return wasmRes;
  }
  const f = Array.from(r.finish[k] as ArrayLike<number>), n = f.length, E = (r.events || []).length;
  if (!n) return { percentile, threshold: null, tailRuns: 0, groups: [] };
  const thr = pct(f.slice().sort((a, b) => a - b), percentile / 100), detWd = wd(r, r.det.EF[r.tracked[k]]);
  const all = new Map<string, number>(), tail = new Map<string, { key: string; ids: string[]; late: number[] }>();
  const keyOf = (i: number): string[] => { const ids: string[] = []; for (let e = 0; e < E; e++) if (r.firedBits[i * E + e]) ids.push(r.events[e].id); return ids; };
  let tailRuns = 0;
  for (let i = 0; i < n; i++) {
    const ids = keyOf(i), key = ids.join('+') || '(none)', inTail = f[i] >= thr;
    all.set(key, (all.get(key) || 0) + 1);
    if (inTail) { tailRuns++; const g = tail.get(key) || { key, ids, late: [] }; g.late.push(wd(r, f[i]) - detWd); tail.set(key, g); }
  }
  const groups: TailGroupRow[] = [...tail.values()].map(g => ({ key: g.key, ids: g.ids, n: g.late.length, share: g.late.length / tailRuns, baseShare: (all.get(g.key) || 0) / n, medianLateWd: median(g.late) }))
    .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key));
  return { percentile, threshold: wd(r, thr), tailRuns, groups: groups.slice(0, top), more: Math.max(0, groups.length - top) };
}

// ------------------------------------------------------------------------------------------------ QSR-011 shape
/** tight / moderate / fat-tailed / bimodal for tracked k. Bimodal is reported as two outcomes with their chances and medians. */
export function detectShape(r: any, k = 0): ShapeResult {
  const wasmRes = wasmDetectShape<ShapeResult>(r.finish[k] as ArrayLike<number>, r.wdIdx);
  if (wasmRes) return wasmRes;
  const x = Array.from(r.finish[k] as ArrayLike<number>, t => wd(r, t)).sort((a, b) => a - b), n = x.length;
  if (n < 20) return { shape: 'unknown', n, why: 'fewer than 20 iterations' };
  const q = (p: number): number => pct(x, p), p1 = q(0.01), p10 = q(0.1), p50 = q(0.5), p90 = q(0.9), p99 = q(0.99);
  const mean = x.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(x.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const base = { n, p10, p50, p90, p99, sd };
  // histogram in working days, smoothed over 3 bins; two peaks with a valley under half the lower peak and 10 % or more of the runs on each side
  const lo = x[0], hi = x[n - 1], nb = Math.max(8, Math.min(40, Math.round(Math.sqrt(n)))), w = Math.max(1, (hi - lo + 1) / nb), h: number[] = new Array(nb).fill(0);
  for (const v of x) h[Math.min(nb - 1, Math.floor((v - lo) / w))]++;
  const sm = h.map((_, i) => (h[Math.max(0, i - 1)] + h[i] + h[Math.min(nb - 1, i + 1)]) / 3);
  const peaks: number[] = []; for (let i = 0; i < nb; i++) if (sm[i] > 0 && sm[i] >= (sm[i - 1] ?? 0) && sm[i] >= (sm[i + 1] ?? 0) && (peaks.length === 0 || i - peaks[peaks.length - 1] > 1)) peaks.push(i);
  peaks.sort((a, b) => sm[b] - sm[a]);
  for (let a = 0; a < peaks.length; a++) for (let b = a + 1; b < peaks.length; b++) {
    const i = Math.min(peaks[a], peaks[b]), j = Math.max(peaks[a], peaks[b]);
    let v = i + 1; for (let t = i + 1; t < j; t++) if (sm[t] < sm[v]) v = t;
    const cut = lo + (v + 0.5) * w, left = x.filter(t => t < cut), right = x.filter(t => t >= cut);
    if (sm[v] < 0.5 * Math.min(sm[i], sm[j]) && Math.min(left.length, right.length) >= 0.1 * n) {
      return { ...base, shape: 'bimodal', outcomes: [{ chance: left.length / n, medianWd: median(left), fromWd: left[0], toWd: left[left.length - 1] }, { chance: right.length / n, medianWd: median(right), fromWd: right[0], toWd: right[right.length - 1] }] };
    }
  }
  if (p90 - p10 <= Math.max(2, 0.03 * Math.max(1, p50))) return { ...base, shape: 'tight' };
  const kurt = sd > 0 ? x.reduce((a, b) => a + (b - mean) ** 4, 0) / n / sd ** 4 - 3 : 0;
  if (p99 - p50 > 1.5 * Math.max(1, p50 - p1) || kurt > 1) return { ...base, shape: 'fat-tailed', excessKurtosis: kurt };
  return { ...base, shape: 'moderate', excessKurtosis: kurt };
}

/** One line for the report and the agent. */
export function shapeText(s: ShapeResult): string {
  if (s.shape === 'bimodal' && s.outcomes) return `Two outcomes: ${Math.round(s.outcomes[0].chance * 100)} % around ${s.outcomes[0].medianWd} wd and ${Math.round(s.outcomes[1].chance * 100)} % around ${s.outcomes[1].medianWd} wd.`;
  if (s.shape === 'fat-tailed') return `Fat tail: P99 is ${(s.p99 ?? 0) - (s.p50 ?? 0)} wd beyond the median, P10 only ${(s.p50 ?? 0) - (s.p10 ?? 0)} wd before it.`;
  if (s.shape === 'tight') return `Tight: P10 to P90 spans ${(s.p90 ?? 0) - (s.p10 ?? 0)} wd.`;
  return s.shape === 'moderate' ? `Moderate spread: P10 to P90 spans ${(s.p90 ?? 0) - (s.p10 ?? 0)} wd.` : 'Not enough iterations to read a shape.';
}

// ------------------------------------------------------------------------------------------------ QSR-004 CDF chart
export const ZOOMS: CdfZoomMode[] = ['full', 'body', 'tail'];
/** True when a risk of the configuration has values after mitigation, so a post pass (cfg.mode 'post') differs from the pre pass. */
export const hasPost = (cfg: any): boolean => ((cfg && cfg.events) || []).some((e: any) => e.postProb != null || e.postMl != null);

/** What the CDF chart draws, in working days, for the pre run and (when given) the post-mitigation run of the same inputs and seed:
 *  { range, pre, post, markers: [{ key: 'det' | 'pre90' | 'post90', wd, inRange }], density: { pre, post } (share of ALL runs per bin, same bins),
 *    grid: [{ p, preWd, postWd, deltaWd }] }. zoom: 'full', 'body' (P5 to P95 of both runs), 'tail' (P80 to the latest run). */
export function cdfChart(pre: any, post: any = null, { k = 0, zoom = 'full', bins = 24 }: { k?: number; zoom?: CdfZoomMode; bins?: number } = {}): any {
  const sorted = (r: any): number[] => Array.from(r.finish[k] as ArrayLike<number>, t => wd(r, t)).sort((a, b) => a - b);
  const a = sorted(pre), b = post ? sorted(post) : null, all = b ? a.concat(b).sort((x, y) => x - y) : a;
  const det = wd(pre, pre.det.EF[pre.tracked[k]]);
  const range: [number, number] = zoom === 'tail' ? [pct(all, 0.8), all[all.length - 1]] : zoom === 'body' ? [pct(all, 0.05), pct(all, 0.95)] : [Math.min(det, all[0]), Math.max(det, all[all.length - 1])];
  const [x0, x1] = range, inRange = (v: number): boolean => v >= x0 && v <= x1;
  const cut = (r: any): CdfPoint[] => {
    const pts = cdfPoints(r, k), before = pts.filter(q => q.wd < x0).pop(), kept = pts.filter(q => inRange(q.wd));
    return zoom === 'full' || !before || (kept[0] && kept[0].wd === x0) ? kept : [{ wd: x0, p: before.p }, ...kept];
  };
  const w = Math.max(1, Math.ceil((x1 - x0 + 1) / bins));
  const dens = (s: number[]): Array<{ from: number; to: number; share: number }> => { const out: Array<{ from: number; to: number; share: number }> = []; for (let f = x0; f <= x1; f += w) out.push({ from: f, to: f + w - 1, share: 0 }); for (const v of s) if (inRange(v)) out[Math.floor((v - x0) / w)].share += 1 / s.length; return out; };
  const markers = [{ key: 'det', wd: det }, { key: 'pre90', wd: pct(a, 0.9) }, ...(b ? [{ key: 'post90', wd: pct(b, 0.9) }] : [])].map(m => ({ ...m, inRange: inRange(m.wd) }));
  const grid = [10, 20, 30, 40, 50, 60, 70, 80, 90].map(p => { const preWd = pct(a, p / 100), postWd = b ? pct(b, p / 100) : null; return { p, preWd, postWd, deltaWd: postWd != null ? postWd - preWd : null }; });
  return { range, pre: cut(pre), post: post ? cut(post) : null, markers, density: { pre: dens(a), post: b ? dens(b) : null }, grid };
}

// ------------------------------------------------------------------------------------------------ QSR-008 grouping
export const GROUPINGS: RemovalGrouping[] = ['none', 'type'];
/** The removal rows as groups: 'none' = one list in run order; 'type' = one group per risk type (events: [{ id, type }]) in name order, risks
 *  without a type after them, the 'ALL' row last on its own ({ all: true }). The rows are the same objects; a group row of removalRun
 *  (kind 'group') is not in rows but on its type's entry as `group`. */
export function groupRemoval(rows: RemovalRow[], events: Array<{ id: string; type?: string }> = [], by: RemovalGrouping = 'none'): Array<{ type: string | null; all?: boolean; rows: RemovalRow[]; group?: RemovalRow }> {
  if (by !== 'type') return [{ type: null, rows }];
  const typeOf = new Map(events.map(e => [e.id, String(e.type || '').trim()])), m = new Map<string, RemovalRow[]>(), head = new Map(rows.filter(r => r.kind === 'group').map(r => [r.type || '', r]));
  for (const r of rows) if (r.id !== 'ALL' && r.kind !== 'group') { const ty = typeOf.get(r.id) || ''; m.set(ty, [...(m.get(ty) || []), r]); }
  const all = rows.filter(r => r.id === 'ALL');
  return [...[...m].sort(([x], [y]) => Number(x === '') - Number(y === '') || x.localeCompare(y)).map(([type, rs]) => ({ type, rows: rs, ...(head.has(type) ? { group: head.get(type) } : {}) })), ...(all.length ? [{ type: null, all: true, rows: all }] : [])];
}
