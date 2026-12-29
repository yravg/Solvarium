// SchedGen pattern library: the learned model. A versioned JSON of counts and sufficient statistics ({ n, s, ss, min, max }), per industry and
// for all industries together, so a project adds incrementally and two libraries merge by addition (the committed model + the local one).
// Pure; holds no names (features.ts strips them), only the classifier's word counts.
//
// Contract
//   LIB_SCHEMA, LIB_VERSION
//   createLibrary({ seed })              -> an empty library; seed (default true) starts the classifier from knowledge.ts (false for a local
//                                           library that is merged over the committed one, so the seed counts once)
//   addFeatures(lib, f, sourceId)        -> lib (mutated): one project's features into its industry block and 'all'; a source already in lib is skipped
//   mergeLibraries(a, b)                 -> a new library = a + b (sources unioned; a source in both counts once, from a)
//   typeView(lib, industry, type)        -> { n, dur, durSig, prod: { unit: per day }, crew: { ROLE: n }, tp: [o, p], ratio } | null (industry block first, else 'all')
//   succView(lib, industry, a, b)        -> { n, ss, ff, lag } shares and median lag of links a -> b, or null
//   netView(lib, industry)               -> { linksPerAct, fsShare, lagShare, critShare, floatRatio, smooth } each { mean, sd, n }
//   spiderView(lib)                      -> { tables: { key: { n, rows } }, richest, layoutCols, scriptCmds, ... } over 'all'
import { stat, addStat, mergeStat, meanOf, sdOf } from '../rng.ts';
import type { RunningStat } from '../rng.ts';
import { seedClassifier, trainName } from './classify.ts';
import type { NameClassifier } from './classify.ts';
import type { ProjectFeatures } from './features.ts';
import { wasmSchedgenLibraryMergeStats } from '../../engine/analysisWasmBridge.ts';

export interface PatternLibrary {
  schema: string;
  version: number;
  model: string;
  sources: Array<{ id: string; ind: string; n: number }>;
  cls: NameClassifier;
  blocks: Record<string, any>;
}

export interface TypeViewResult {
  n: number;
  dur: number | null;
  durSig: number | null;
  prod: Record<string, number>;
  crew: Record<string, number>;
  tp: [number, number] | null;
  costDay: number | null;
}

export interface SuccViewResult {
  n: number;
  ss: number;
  ff: number;
  lagShare: number;
  lag: number;
}

export const LIB_SCHEMA = 'schedgen-library', LIB_VERSION = 1;
const isStat = (o: unknown): o is RunningStat => Boolean(o && typeof o === 'object' && 'ss' in o && 'n' in o && 's' in o);
const KEEP = new Set(['schema', 'version', 'model', 'v']);

export function createLibrary({ seed = true }: { seed?: boolean } = {}): PatternLibrary {
  return { schema: LIB_SCHEMA, version: LIB_VERSION, model: 'sg-1', sources: [], cls: seed ? seedClassifier() : { v: 1, docs: {}, tok: {}, tot: {} }, blocks: {} };
}
const block = (): any => ({ projects: 0, types: {}, succ: {}, net: {}, cal: {}, prog: { ratio: stat(), slip: stat(), curve: {} }, spider: { projects: 0, tables: {}, cols: {}, layoutCols: {}, layoutTags: {}, scriptCmds: {}, userFieldTypes: {}, nums: {}, richest: 0 } });
const st = (o: Record<string, RunningStat>, k: string): RunningStat => o[k] || (o[k] = stat());
const inc = (o: Record<string, number>, k: string, n = 1): void => { o[k] = (o[k] || 0) + n; };

function addTo(b: any, f: ProjectFeatures): void {
  b.projects++;
  for (const a of f.acts) {
    if (!a.type || a.type === 'UNK' || a.type === 'MS') continue;
    const t = b.types[a.type] || (b.types[a.type] = { n: 0, logDur: stat(), logProd: {}, crew: {}, crewSize: stat(), logCostDay: stat(), tpO: stat(), tpP: stat(), ratio: stat() });
    t.n++;
    if (a.dur > 0) addStat(t.logDur, Math.log(a.dur));
    if (a.vol != null && a.vol > 0 && a.dur > 0 && a.unit) addStat(st(t.logProd, String(a.unit).slice(0, 12)), Math.log(a.vol / a.dur));
    let size = 0;
    for (const [r, n] of Object.entries(a.crew)) { const c = t.crew[r] || (t.crew[r] = { n: 0, c: stat() }); c.n++; addStat(c.c, n); size += n; }
    if (size) addStat(t.crewSize, size);
    if (a.cost != null && a.cost > 0 && a.dur > 0) addStat(t.logCostDay, Math.log(a.cost / a.dur));
  }
  for (const [ta, tb, lt, lag] of f.succ) {
    if (!ta || !tb) continue;
    const s = b.succ[ta + '>' + tb] || (b.succ[ta + '>' + tb] = { n: 0, t: {}, lag: stat() });
    s.n++; inc(s.t, lt); if (lag) addStat(s.lag, lag);
  }
  for (const [k, v] of Object.entries(f.net)) if (typeof v === 'number' && Number.isFinite(v)) addStat(st(b.net, k), v);
  inc(b.cal, f.cal);
  for (const [type, o, p] of f.tp) { const t = b.types[type]; if (t && o > 0 && p > 0) { addStat(t.tpO, o); addStat(t.tpP, p); } }
  for (const r of f.progress.ratio) if (r > 0) addStat(b.prog.ratio, Math.log(r));
  for (const s of f.progress.slip) addStat(b.prog.slip, s);
  for (const [x, y] of f.progress.curve) addStat(st(b.prog.curve, String(Math.min(10, Math.round(x * 10)))), y);
  const sp = f.spider;
  if (sp) {
    const S = b.spider; S.projects++;
    let nonEmpty = 0;
    for (const [k, rows] of Object.entries(sp.tables)) { const t = S.tables[k] || (S.tables[k] = { n: 0, rows: stat() }); if (rows > 0) { t.n++; nonEmpty++; addStat(t.rows, f.net.n ? rows / f.net.n : rows); } }
    S.richest = Math.max(S.richest || 0, nonEmpty);
    for (const [k, fields] of Object.entries(sp.cols)) { const c = S.cols[k] || (S.cols[k] = {}); for (const x of fields) inc(c, x); }
    for (const key of ['layoutCols', 'layoutTags', 'scriptCmds', 'userFieldTypes'] as const) for (const [k, n] of Object.entries(sp[key])) inc(S[key], k, n);
    for (const key of ['scripts', 'triggers', 'formulas', 'byFormula', 'filters', 'reports'] as const) addStat(st(S.nums, key), sp[key]);
  }
}

export function addFeatures(lib: PatternLibrary, f: ProjectFeatures, sourceId: string): PatternLibrary {
  const id = String(sourceId);
  if (lib.sources.some(s => s.id === id)) return lib;
  lib.sources.push({ id, ind: f.industry, n: f.net.n });
  for (const [name, type] of f.names) trainName(lib.cls, name, type);
  for (const k of ['all', f.industry]) addTo(lib.blocks[k] || (lib.blocks[k] = block()), f);
  return lib;
}

function mergeDeep(a: any, b: any, key: string): any {
  if (KEEP.has(key)) return a ?? b;
  if (key === 'richest') return Math.max(a || 0, b || 0);
  if (isStat(a) || isStat(b)) return mergeStat(a, b);
  if (typeof a === 'number' || typeof b === 'number') return (a || 0) + (b || 0);
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const out: Record<string, any> = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = k in a && k in b ? mergeDeep(a[k], b[k], k) : structuredClone(k in a ? a[k] : b[k]);
    return out;
  }
  return structuredClone(a ?? b);
}
export function mergeLibraries(a: PatternLibrary, b?: PatternLibrary | null): PatternLibrary {
  if (!b) return structuredClone(a);
  const seen = new Set(a.sources.map(s => s.id));
  if (b.sources.every(s => seen.has(s.id))) return structuredClone(a);
  const { sources: sa, ...ra } = a, { sources: sb, ...rb } = b;
  return { ...mergeDeep(ra, rb, ''), sources: [...sa, ...sb.filter(s => !seen.has(s.id))] };
}

const blk = (lib: PatternLibrary | null | undefined, ind: string): any => (lib && lib.blocks ? lib.blocks[ind] : null);
const pickType = (lib: PatternLibrary | null | undefined, ind: string, type: string): any => { const t = (blk(lib, ind) || { types: {} }).types[type]; return t && t.n >= 2 ? t : (blk(lib, 'all') || { types: {} }).types[type] || null; };
export function typeView(lib: PatternLibrary | null | undefined, ind: string, type: string): TypeViewResult | null {
  const t = pickType(lib, ind, type);
  if (!t || !t.n) return null;
  const prod: Record<string, number> = {}; for (const [u, s] of Object.entries(t.logProd) as [string, RunningStat][]) if (s.n) prod[u] = Math.exp(meanOf(s)!);
  const crew: Record<string, number> = {}; for (const [r, c] of Object.entries(t.crew) as [string, { n: number; c: RunningStat }][]) if (c.n >= Math.max(1, t.n / 2)) crew[r] = Math.max(1, Math.round(meanOf(c.c)!));
  return { n: t.n, dur: t.logDur.n ? Math.exp(meanOf(t.logDur)!) : null, durSig: sdOf(t.logDur), prod, crew, tp: t.tpO.n ? [meanOf(t.tpO)!, meanOf(t.tpP)!] : null, costDay: t.logCostDay.n ? Math.exp(meanOf(t.logCostDay)!) : null };
}
export function succView(lib: PatternLibrary | null | undefined, ind: string, a: string, b: string): SuccViewResult | null {
  const s = (blk(lib, ind) || { succ: {} }).succ[a + '>' + b] || (blk(lib, 'all') || { succ: {} }).succ[a + '>' + b];
  if (!s || !s.n) return null;
  return { n: s.n, ss: (s.t.SS || 0) / s.n, ff: (s.t.FF || 0) / s.n, lagShare: s.lag.n / s.n, lag: s.lag.n ? meanOf(s.lag)! : 0 };
}
export function netView(lib: PatternLibrary | null | undefined, ind: string): Record<string, { mean: number | null; sd: number | null; n: number }> {
  const b = blk(lib, ind) && blk(lib, ind).projects >= 2 ? blk(lib, ind) : blk(lib, 'all');
  const entries = Object.entries((b && b.net) || {}) as [string, RunningStat][];
  const out: Record<string, { mean: number | null; sd: number | null; n: number }> = {};
  if (entries.length > 0) {
    const k = entries.length;
    const na = new Float64Array(k), ma = new Float64Array(k), sa = new Float64Array(k);
    const zeros = new Float64Array(k);
    for (let i = 0; i < k; i++) {
      const s = entries[i][1];
      na[i] = s.n;
      ma[i] = s.n ? s.s / s.n : 0;
      sa[i] = s.n > 1 ? Math.max(0, s.ss - (s.s * s.s) / s.n) : 0;
    }
    const w = wasmSchedgenLibraryMergeStats(na, ma, sa, zeros, zeros, zeros);
    if (w) {
      for (let i = 0; i < k; i++) {
        const mn = w[i * 6 + 3], sd = w[i * 6 + 4];
        out[entries[i][0]] = { mean: Number.isNaN(mn) ? null : mn, sd: Number.isNaN(sd) ? null : sd, n: entries[i][1].n };
      }
      return out;
    }
  }
  for (const [k, s] of entries) out[k] = { mean: meanOf(s), sd: sdOf(s), n: s.n };
  return out;
}
export function progressView(lib: PatternLibrary | null | undefined, ind: string): { ratio: number | null; sig: number | null; n: number } {
  const b = blk(lib, ind) && blk(lib, ind).prog.ratio.n >= 5 ? blk(lib, ind) : blk(lib, 'all');
  const r: RunningStat | null = b && b.prog.ratio.n ? b.prog.ratio : null;
  return { ratio: r ? Math.exp(meanOf(r)!) : null, sig: r ? sdOf(r) : null, n: r ? r.n : 0 };
}
export const spiderView = (lib: PatternLibrary | null | undefined): any => (blk(lib, 'all') || block()).spider;
