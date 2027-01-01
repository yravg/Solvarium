// Audit v2 F5: the Benchmark table. Per activity, the values the file stored (Spider export, or P6 dates of an XER) next to this app's values for
// start, finish, total float and cost, the difference and pass / fail. No new calculation: Spider rows come from spiderParity (the live minute CPM
// against the export) and spiderCosts; P6 rows from p6Of (the P6 dates kept on the project) against the engine dates the Gantt shows.
//   benchmarkTable(project, { engineOf }) -> null (nothing stored to compare) | { source: 'spider' | 'p6', mode ('cpm' | 'rsc', Spider), state, rows, pass, fail, tol }
//   row: { code, name, cells: { start, finish, tf, cost } }, cell: { stored, app, diff, ok } | { why } (nothing to compare: why = not_stored | complete | no_rcf | no_cost | p6)
// run (Spider): the levelling on screen (state/spider.js spiderRunOf); judged instead of a fresh trial of up to twelve levellings when it is of this source.
// engineOf(id) (P6 only): the engine dates of the screen, state/p6Dates.ts p6EngineOf. A day-grid date is compared by day (the grid has no time).
import { spiderParity, spiderParityRsc } from './spiderParity.ts';
import { spiderAnalysis } from './api.ts';
import { spiderCosts } from '../../workspace/logic/spiderFields/cost.ts';
import { spiderFromSource } from '../../io/spiderCarry.ts';
import { hasP6Dates, p6Of, p6Delta, type P6ExactRecord } from '../p6dates/p6dates.ts';
import { requireAnalysisWasm, wasmParityBenchmarkScore } from '../../engine/analysisWasmBridge.ts';
import { bridgeCostReferences, hasBridgeCostBasis, type BridgeCostReference } from './bridgeBenchmarkCost.ts';

export interface BenchTolerance {
  dateMs: number;
  floatH: number;
  cost: number;
}

export type BenchSkipWhy = 'not_stored' | 'complete' | 'no_rcf' | 'no_cost' | 'p6';

export interface BenchValueCell {
  stored: number | null;
  app: number | null;
  diff: number | null;
  unit?: 'ms' | 'd';
  ok: boolean;
  why?: undefined;
}

export interface BenchSkipCell {
  why: BenchSkipWhy;
  ok?: undefined;
}

export type BenchCell = BenchValueCell | BenchSkipCell | null;

export interface BenchRow {
  code: string;
  name: string;
  cells: {
    start: BenchCell;
    finish: BenchCell;
    tf: BenchCell;
    cost: BenchCell;
  };
  bridgeCost?: { full: BenchValueCell; difference: BridgeCostReference['difference'] | null; net: number | null; unreconciled: number | null };
  ok?: boolean | null;
}

export interface BenchmarkTableResult {
  source: 'spider' | 'p6';
  mode?: string;
  state: string;
  rows: BenchRow[];
  bridgeCostBasis?: boolean;
  pass: number;
  fail: number;
  tol: BenchTolerance;
}

export interface P6EngineDate {
  ms: number;
  minute?: boolean;
}

export interface P6EngineSpan {
  s?: P6EngineDate | null;
  f?: P6EngineDate | null;
  finishDay?: boolean;
}

export interface BenchmarkTableOptions {
  engineOf?: (id: string | number) => P6EngineSpan | null;
  run?: unknown;
}

export interface BenchmarkProjectLike {
  spiderSource?: unknown;
  p6Exact?: P6ExactRecord | null;
  ext?: { F13j?: unknown; [key: string]: unknown };
  activities?: Array<{ id: string | number; name: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

interface SpiderParityCheck {
  f: string;
  exp: number;
  live: number | null;
}

interface SpiderParityRow {
  code: string;
  name: string;
  checks: SpiderParityCheck[];
  tfH?: number | null;
  rcTfH?: number | null;
}

interface SpiderParityResult {
  mode?: string;
  state: string;
  rows: SpiderParityRow[];
}

export const BENCH_TOL: BenchTolerance = { dateMs: 60000, floatH: 0.01, cost: 0.01 };
const NS: BenchSkipCell = { why: 'not_stored' };
const P6: BenchSkipCell = { why: 'p6' };
const num = (v: unknown): number | null => { const x = parseFloat(String(v)); return Number.isFinite(x) ? x : null; };

function fromSpider(project: BenchmarkProjectLike, run: unknown): Omit<BenchmarkTableResult, 'pass' | 'fail' | 'tol'> | null {
  // the plan the parity card judges (spiderParityState): the CPM, or the levelled plan for a file Spider calculated with resource levelling
  const cpm = spiderParity(project) as SpiderParityResult | null;
  const rsc = cpm && (cpm.state === 'failed' || (run && cpm.state !== 'passed')) ? ((spiderParityRsc as (p: unknown, o: { run: unknown }) => SpiderParityResult | null)(project, { run })) : null;
  const par = rsc && rsc.state === 'passed' ? rsc : cpm;
  if (!par || !par.rows.length) return null;
  const a = spiderAnalysis(project) as { ok?: boolean; byCode: Map<string, { durH?: number | null }>; net: { tasks: Array<{ status: string; code: string }> } } | null;
  const src = spiderFromSource(project.spiderSource, (project.ext || {}).F13j);
  const srcActs = (src.activities as Array<{ Code: unknown; CostTotal: unknown }> | undefined) || [];
  const bridgeCostBasis = hasBridgeCostBasis(src);
  const bridgeRefs = bridgeCostBasis ? bridgeCostReferences(src) : null;
  const stored = new Map<string, number | null>(srcActs.map(r => [String(r.Code), num(r.CostTotal)]));
  const done = new Set(a && a.ok ? a.net.tasks.filter(t => t.status === 'Complete').map(t => t.code) : []); // Spider leaves a completed activity's float blank (api.js completeRow)
  const costs = spiderCosts(project, (act: { id: unknown }) => {
    const code = String(act.id);
    return done.has(code) ? 0 : a?.byCode.get(code)?.durH ?? 0;
  }) as Map<string, { total: number }> | null;
  const rows: BenchRow[] = par.rows.map(r => {
    const c: Record<string, SpiderParityCheck> = Object.fromEntries(r.checks.map(k => [k.f, k]));
    const date = (k: SpiderParityCheck | undefined): BenchCell =>
      (k ? { stored: k.exp, app: k.live, diff: k.live == null ? null : k.live - k.exp, ok: k.live != null && Math.abs(k.live - k.exp) <= BENCH_TOL.dateMs } : NS);
    const fl = (storedVal: number | null | undefined, appVal: number | null | undefined): BenchCell =>
      (storedVal == null ? NS : appVal == null ? { why: 'no_rcf' } : { stored: storedVal, app: appVal, diff: appVal - storedVal, ok: Math.abs(appVal - storedVal) <= BENCH_TOL.floatH });
    const sc = stored.get(r.code), lc = costs && costs.get(r.code) ? costs.get(r.code)!.total : null;
    const ref = bridgeRefs?.get(r.code);
    const compare = (stored: number | null, app: number | null): BenchValueCell => {
      const diff = stored == null || app == null ? null : app - stored;
      return { stored, app, diff, ok: diff != null && Math.abs(diff) <= BENCH_TOL.cost };
    };
    return {
      code: r.code, name: r.name, cells: {
        start: date(c.ES), finish: date(c.EF),
        tf: done.has(r.code) ? { why: 'complete' } : par.mode === 'rsc' ? fl(r.tfH, r.rcTfH == null ? null : Math.max(0, r.rcTfH)) : c.TF ? fl(c.TF.exp, c.TF.live) : NS, // levelled: Spider's Reserv against the run's resource-constrained float (as scripts/probe-parity.mjs)
        cost: bridgeCostBasis ? compare(sc ?? null, ref?.budget ?? null) :
          sc == null ? NS : lc == null ? { why: 'no_cost' } : compare(sc, lc),
      },
      ...(bridgeCostBasis ? { bridgeCost: {
        full: compare(ref?.full ?? null, lc),
        difference: ref?.difference ?? null,
        net: sc == null || lc == null ? null : lc - sc,
        unreconciled: sc == null || lc == null || !ref ? null : lc - ref.full + ref.budget - sc,
      } } : {}),
    };
  });
  return { source: 'spider', mode: par.mode || 'cpm', state: par.state, rows, ...(bridgeCostBasis && { bridgeCostBasis }) };
}

function fromP6(project: BenchmarkProjectLike, engineOf?: (id: string | number) => P6EngineSpan | null): Omit<BenchmarkTableResult, 'pass' | 'fail' | 'tol'> | null {
  const rows: BenchRow[] = [];
  for (const act of project.activities || []) {
    const r = p6Of(project, act.id); if (!r) continue;
    const eng = engineOf ? engineOf(act.id) : null;
    // the Start / Finish P6 shows (actual, else early, else remaining), as in p6View
    const cell = (storedVal: number | null | undefined, k: 's' | 'f'): BenchValueCell | null => {
      const e = eng && eng[k], d = p6Delta(storedVal, e, { finish: k === 'f' && !!eng?.finishDay });
      if (d.v == null || !e) return null;
      return { stored: storedVal ?? null, app: e.ms, diff: d.v, unit: e.minute ? 'ms' : 'd', ok: e.minute ? Math.abs(d.v) <= BENCH_TOL.dateMs : d.v === 0 };
    };
    rows.push({ code: String(act.id), name: act.name, cells: { start: cell(r.AS ?? r.ES ?? r.RS, 's'), finish: cell(r.AF ?? r.EF ?? r.RF, 'f'), tf: P6, cost: P6 } }); // the XER total float and cost are not kept on the project
  }
  return rows.length ? { source: 'p6', state: 'compared', rows } : null;
}

export function benchmarkTable(project: BenchmarkProjectLike | null | undefined, { engineOf, run }: BenchmarkTableOptions = {}): BenchmarkTableResult | null {
  if (!project) return null;
  const t = project.spiderSource ? fromSpider(project, run) : hasP6Dates(project) ? fromP6(project, engineOf) : null;
  if (!t) return null;
  let pass = 0, fail = 0;
  const nr = t.rows.length;
  const sS = new Float64Array(nr), aS = new Float64Array(nr), sF = new Float64Array(nr), aF = new Float64Array(nr);
  const sTf = new Float64Array(nr), aTf = new Float64Array(nr), sC = new Float64Array(nr), aC = new Float64Array(nr);
  const isP6Day = new Uint8Array(nr);
  for (let i = 0; i < nr; i++) {
    const cs = t.rows[i].cells;
    const isVal = (c: BenchCell): c is BenchValueCell => !!c && !('why' in c && c.why);
    const sc = isVal(cs.start) ? cs.start : null, fc = isVal(cs.finish) ? cs.finish : null;
    const tc = isVal(cs.tf) ? cs.tf : null, cc = isVal(cs.cost) ? cs.cost : null;
    sS[i] = sc && sc.stored != null ? sc.stored : NaN;
    aS[i] = sc && sc.app != null ? sc.app : NaN;
    sF[i] = fc && fc.stored != null ? fc.stored : NaN;
    aF[i] = fc && fc.app != null ? fc.app : NaN;
    sTf[i] = tc && tc.stored != null ? tc.stored : NaN;
    aTf[i] = tc && tc.app != null ? tc.app : NaN;
    sC[i] = cc && cc.stored != null ? cc.stored : NaN;
    aC[i] = cc && cc.app != null ? cc.app : NaN;
    isP6Day[i] = (sc?.unit === 'd' || fc?.unit === 'd') ? 1 : 0;
  }
  if (t.source === 'spider') {
    const wScore = requireAnalysisWasm(
      'benchmarkTable',
      wasmParityBenchmarkScore(sS, aS, sF, aF, sTf, aTf, sC, aC, isP6Day, BENCH_TOL.dateMs, BENCH_TOL.floatH, BENCH_TOL.cost),
      new Float64Array(nr * 9 + 2),
    );
    for (let i = 0; i < nr; i++) {
      const rok = wScore[i * 9 + 8];
      const row = t.rows[i];
      row.ok = rok < 0 ? null : rok === 1;
      if (row.bridgeCost && (!row.bridgeCost.full.ok || !row.cells.cost?.ok)) row.ok = false;
    }
    pass = t.bridgeCostBasis ? t.rows.filter(row => row.ok === true).length : wScore[nr * 9];
    fail = t.bridgeCostBasis ? t.rows.filter(row => row.ok === false).length : wScore[nr * 9 + 1];
  } else {
    for (const r of t.rows) {
      const cs = Object.values(r.cells).filter((c): c is BenchValueCell => !!c && !('why' in c && c.why));
      r.ok = cs.length ? cs.every(c => c.ok) : null;
      if (r.ok === true) pass++; else if (r.ok === false) fail++;
    }
  }
  return { ...t, pass, fail, tol: BENCH_TOL };
}
