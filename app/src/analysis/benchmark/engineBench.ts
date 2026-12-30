import { airl, makeCalendar, makeOrder, mulberry32, solveCPM, toXER } from '../../engine/engine.js';
import { xerToProject } from '../../io/xer.js';
import {
  SLV_SUITE_IDS,
  SLV_SUITE_META,
  buildRichSlvDocument,
  runSlvCodecSuite,
  runSlvFormatsSuite,
  runSlvScaleSuite,
  runSlvSuite,
} from './slvBenchSuites.ts';

export {
  SLV_SUITE_IDS,
  SLV_SUITE_META,
  buildRichSlvDocument,
  runSlvCodecSuite,
  runSlvFormatsSuite,
  runSlvScaleSuite,
  runSlvSuite,
};

export type CoreBenchSuiteId = 'cpm' | 'levelling' | 'xer';

export interface BenchCaseMeta {
  id: string;
  label: string;
  fixture: string;
  n: number;
  seed: number;
  mode?: 'cpm' | 'level';
}

export interface BenchSuiteMetaEntry {
  id: string;
  name: string;
  short: string;
  description: string;
  cases: BenchCaseMeta[];
}

export interface BenchFixtureSpec {
  key: string;
  name: string;
  unit: string;
  horizon: number;
  defaultCal: string;
  calendarSpecs?: Array<{ id: string; name: string; week: number[]; day0?: number; horizon?: number }>;
  calendars?: Record<string, unknown>;
  resources: Array<{ id: string; name: string; cap: number; rate: number }>;
  activities: Array<{ id: string; name: string; dur: number; preds: Array<{ id: string; type: string; lag: number }>; req: Record<string, number>; cal: string }>;
  dayCost: number;
  deadlineWd: null;
  penaltyPerDay: number;
  currency: string;
}

export interface BenchStats {
  runs: number;
  minMs: number;
  medianMs: number;
  meanMs: number;
  p95Ms: number;
  maxMs: number;
}

export interface BenchCaseResult {
  id: string;
  suiteId: string;
  label: string;
  fixture?: string;
  size: number;
  sizeUnit: string;
  warmup: number;
  runs: number;
  stats: BenchStats;
  throughput: number;
  throughputUnit: string;
  digest: unknown;
  wasmUnavailable?: boolean;
  budgetMs?: number | null;
  parityOk?: boolean | null;
  parityLabel?: string;
}

export interface BenchReport {
  schemaVersion: number;
  runs: number;
  warmup: number;
  suites: readonly string[];
  totalMs: number;
  cases: BenchCaseResult[];
}

export interface BenchRunOptions {
  runs?: number;
  warmup?: number;
  now?: () => number;
  suites?: string[];
  [k: string]: unknown;
}

export interface BenchBaseline {
  tolerance?: { warnFactor?: number; maxFactor?: number; minFloorMs?: number };
  cases?: Record<string, { medianMs?: number; budgetMs?: number }>;
}

export interface BenchCompareRow {
  id: string;
  suiteId: string;
  status: 'PASS' | 'WARN' | 'FAIL' | 'SKIP';
  currentMs: number;
  baselineMs: number | null;
  budgetMs: number | null;
  ratio: number | null;
  deltaPct: number | null;
  parityOk: boolean | null;
}

export interface BenchComparison {
  ok: boolean;
  warnFactor: number;
  maxFactor: number;
  minFloorMs: number;
  passed: number;
  warned: number;
  failed: number;
  skipped: number;
  rows: BenchCompareRow[];
}

export function formatParityKpi(
  report: BenchReport | null | undefined,
  idle = 'Ready',
  skip = 'SKIP (WASM unavailable)',
): string {
  if (!report) return idle;
  const skipped = (report.cases || []).filter((c) => c.wasmUnavailable).length;
  const checked = (report.cases || []).filter((c) => c.parityOk !== undefined && c.parityOk !== null);
  if (!checked.length) return skipped ? skip : idle;
  const okCount = checked.filter((c) => c.parityOk === true).length;
  return okCount === checked.length ? `PASS (${okCount}/${checked.length})` : `FAIL (${okCount}/${checked.length})`;
}

export function formatCaseParityStatus(
  res: { parityOk?: boolean | null; wasmUnavailable?: boolean } | undefined,
  idle = 'Ready',
  skip = 'SKIP',
): string {
  if (!res) return idle;
  if (res.wasmUnavailable) return skip;
  return res.parityOk === true ? 'PASS' : 'FAIL';
}

export const BENCH_SCHEMA_VERSION = 1;
export const SUITE_IDS: readonly CoreBenchSuiteId[] = Object.freeze(['cpm', 'levelling', 'xer']);
export const ALL_SUITE_IDS: readonly string[] = Object.freeze([...SUITE_IDS, ...SLV_SUITE_IDS]);

export const SUITE_META: Readonly<Record<CoreBenchSuiteId, BenchSuiteMetaEntry>> = Object.freeze({
  cpm: {
    id: 'cpm',
    name: 'CPM Forward/Backward Pass',
    short: 'CPM Pass',
    description: 'Critical Path Method forward/backward pass, early/late dates, and float computation.',
    cases: [
      { id: 'cpm-100', label: 'CPM 100 activities', fixture: 'cpm-100.json', n: 100, seed: 101 },
      { id: 'cpm-500', label: 'CPM 500 activities', fixture: 'cpm-500.json', n: 500, seed: 501 },
      { id: 'cpm-2000', label: 'CPM 2,000 activities', fixture: 'cpm-2000.json', n: 2000, seed: 2001 },
    ],
  },
  levelling: {
    id: 'levelling',
    name: 'Resource Levelling',
    short: 'Levelling',
    description: 'AIRL priority-order resource-constrained scheduling under tight crew capacities.',
    cases: [
      { id: 'level-60', label: 'Level 60 activities (3 res)', fixture: 'level-60.json', n: 60, seed: 601, mode: 'level' },
      { id: 'level-200', label: 'Level 200 activities (4 res)', fixture: 'level-200.json', n: 200, seed: 2002, mode: 'level' },
    ],
  },
  xer: {
    id: 'xer',
    name: 'XER/P6 Import Parse',
    short: 'XER Parse',
    description: 'Classic Layout XER text parsing into normalized Solvarium project structures.',
    cases: [
      { id: 'xer-100', label: 'XER 100 tasks', fixture: 'sample-100.xer', n: 100, seed: 9101 },
      { id: 'xer-500', label: 'XER 500 tasks', fixture: 'sample-500.xer', n: 500, seed: 9501 },
    ],
  },
});

export const ALL_SUITE_META: Readonly<Record<string, { short: string }>> = Object.freeze({
  ...SUITE_META,
  ...SLV_SUITE_META,
});

const WEEK_5 = [1, 1, 1, 1, 1, 0, 0];
const WEEK_7 = [1, 1, 1, 1, 1, 1, 1];

export function buildFixtureSpec({ key, name, n, seed = 1, mode = 'cpm' }: { key: string; name: string; n: number; seed?: number; mode?: 'cpm' | 'level' }): BenchFixtureSpec {
  const rnd = mulberry32(seed);
  const isLevel = mode === 'level';
  const width = isLevel ? 12 : 40;
  const maxDur = isLevel ? 8 : 6;
  const depth = Math.ceil(n / width);
  const horizon = depth * maxDur * (isLevel ? 4 : 2) + 64;
  const resources = isLevel
    ? (n >= 150
      ? [
        { id: 'R1', name: 'Rigging Crew', cap: 6, rate: 120 },
        { id: 'R2', name: 'Welding Crew', cap: 5, rate: 140 },
        { id: 'R3', name: 'Crane', cap: 3, rate: 300 },
        { id: 'R4', name: 'QA Inspector', cap: 4, rate: 110 },
      ]
      : [
        { id: 'R1', name: 'Rigging Crew', cap: 4, rate: 120 },
        { id: 'R2', name: 'Welding Crew', cap: 3, rate: 140 },
        { id: 'R3', name: 'Crane', cap: 2, rate: 300 },
      ])
    : [
      { id: 'R1', name: 'Crew A', cap: 10, rate: 100 },
      { id: 'R2', name: 'Crew B', cap: 8, rate: 120 },
    ];
  const activities: BenchFixtureSpec['activities'] = [];
  for (let i = 0; i < n; i++) {
    const layer = Math.floor(i / width);
    const preds: Array<{ id: string; type: string; lag: number }> = [];
    if (layer > 0) {
      const base = (layer - 1) * width;
      const prevCount = Math.min(width, n - base);
      const p = base + (i % prevCount);
      const relPick = rnd();
      const type = !isLevel && relPick < 0.08 ? 'SS' : !isLevel && relPick < 0.14 ? 'FF' : 'FS';
      const lag = !isLevel && rnd() < 0.1 ? 1 + Math.floor(rnd() * 2) : 0;
      preds.push({ id: 'A' + p, type, lag });
      if (rnd() < (isLevel ? 0.35 : 0.2) && prevCount > 1) {
        const q = base + ((i + 5) % prevCount);
        if (q !== p) preds.push({ id: 'A' + q, type: 'FS', lag: 0 });
      }
    }
    const req: Record<string, number> = {};
    if (isLevel) {
      const rA = resources[i % resources.length];
      req[rA.id] = 1 + Math.floor(rnd() * Math.min(3, rA.cap));
      if (rnd() < 0.45) {
        const rB = resources[(i + 1) % resources.length];
        req[rB.id] = 1 + Math.floor(rnd() * Math.min(2, rB.cap));
      }
    } else if (i % 5 === 0) {
      req[resources[i % resources.length].id] = 1;
    }
    activities.push({
      id: 'A' + i,
      name: (isLevel ? 'Work Pkg ' : 'Activity ') + i,
      dur: 1 + Math.floor(rnd() * maxDur),
      preds,
      req,
      cal: !isLevel && i % 4 === 0 ? 'all7' : 'std5',
    });
  }
  return {
    key,
    name,
    unit: 'd',
    horizon,
    defaultCal: 'std5',
    calendarSpecs: [
      { id: 'std5', name: 'Standard 5d', week: WEEK_5, day0: 0, horizon },
      { id: 'all7', name: 'Continuous 7d', week: WEEK_7, day0: 0, horizon },
    ],
    resources,
    activities,
    dayCost: 0,
    deadlineWd: null,
    penaltyPerDay: 0,
    currency: 'USD',
  };
}

export function hydrateProject(spec: BenchFixtureSpec): Omit<BenchFixtureSpec, 'calendarSpecs'> & { calendars: Record<string, unknown> } {
  if (spec.calendars && !spec.calendarSpecs) return spec as Omit<BenchFixtureSpec, 'calendarSpecs'> & { calendars: Record<string, unknown> };
  const calendars: Record<string, unknown> = {};
  for (const c of spec.calendarSpecs || []) {
    calendars[c.id] = makeCalendar(c.id, c.name, c.week, c.day0 || 0, c.horizon || spec.horizon);
  }
  const { calendarSpecs: _drop, ...rest } = spec;
  return { ...rest, calendars };
}

export function buildXerFixtureText(n: number, seed = 9101): string {
  const spec = buildFixtureSpec({ key: 'xer-' + n, name: 'XER Benchmark ' + n, n, seed, mode: 'cpm' });
  const proj = hydrateProject(spec);
  const res = solveCPM(proj);
  return toXER(proj, res) as string;
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[i];
}

export function computeStats(samples: number[]): BenchStats {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  return {
    runs: sorted.length,
    minMs: r3(sorted[0] || 0),
    medianMs: r3(quantile(sorted, 0.5)),
    meanMs: r3(sorted.length ? sum / sorted.length : 0),
    p95Ms: r3(quantile(sorted, 0.95)),
    maxMs: r3(sorted[sorted.length - 1] || 0),
  };
}

function defaultNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : 0;
}

function execBenchmark(suiteId: CoreBenchSuiteId, _caseDef: BenchCaseMeta, payload: unknown): { size: number; sizeUnit: string; throughputUnit: string; run: () => Record<string, unknown> } {
  if (suiteId === 'cpm') {
    const proj = hydrateProject(payload as BenchFixtureSpec);
    return {
      size: proj.activities.length,
      sizeUnit: 'activities',
      throughputUnit: 'act/s',
      run: () => {
        const res = solveCPM(proj) as unknown as { makespan: number; critical: Set<string> };
        return { makespan: res.makespan, critical: res.critical.size, activities: proj.activities.length };
      },
    };
  }
  if (suiteId === 'levelling') {
    const proj = hydrateProject(payload as BenchFixtureSpec);
    const solved = solveCPM(proj) as unknown as { makespan: number };
    const order = (makeOrder as (p: unknown, rule: string, seed?: number, cpm?: unknown) => unknown)(proj, 'lft', 1, solved);
    return {
      size: proj.activities.length,
      sizeUnit: 'activities',
      throughputUnit: 'act/s',
      run: () => {
        const res = airl(proj, order) as unknown as { makespan: number };
        return { makespan: res.makespan, cpmMakespan: solved.makespan, activities: proj.activities.length, resources: proj.resources.length };
      },
    };
  }
  if (suiteId === 'xer') {
    const text = String(payload || '');
    const bytes = text.length;
    return {
      size: bytes,
      sizeUnit: 'bytes',
      throughputUnit: 'KB/s',
      run: () => {
        const parsed = xerToProject(text) as unknown as { project?: { activities?: unknown[] }; activities?: unknown[] };
        const p = parsed.project || parsed;
        return { activities: (p.activities || []).length, bytes };
      },
    };
  }
  throw new Error('Unknown benchmark suite: ' + suiteId);
}

export function runSuite(suiteId: CoreBenchSuiteId, fixtures: Record<string, unknown>, opts: BenchRunOptions = {}): BenchCaseResult[] {
  const meta = SUITE_META[suiteId];
  if (!meta) throw new Error('Unknown benchmark suite: ' + suiteId);
  const runs = Math.max(1, Number(opts.runs) || 5);
  const warmup = Math.max(0, opts.warmup == null ? 1 : Number(opts.warmup));
  const now = opts.now || defaultNow;
  const results: BenchCaseResult[] = [];
  for (const c of meta.cases) {
    const payload = fixtures[c.fixture];
    if (payload == null) throw new Error('Missing benchmark fixture: ' + c.fixture);
    const runner = execBenchmark(suiteId, c, payload);
    let digest: unknown = null;
    for (let w = 0; w < warmup; w++) digest = runner.run();
    const samples: number[] = [];
    for (let i = 0; i < runs; i++) {
      const t0 = now();
      digest = runner.run();
      const dt = Math.max(0, now() - t0);
      samples.push(dt);
    }
    const stats = computeStats(samples);
    const sec = stats.medianMs > 0 ? stats.medianMs / 1000 : 0;
    const throughput = sec > 0
      ? r3(suiteId === 'xer' ? (runner.size / 1024) / sec : runner.size / sec)
      : 0;
    results.push({
      id: c.id,
      suiteId,
      label: c.label,
      fixture: c.fixture,
      size: runner.size,
      sizeUnit: runner.sizeUnit,
      warmup,
      runs,
      stats,
      throughput,
      throughputUnit: runner.throughputUnit,
      digest,
    });
  }
  return results;
}

export function runAllSuites(fixtures: Record<string, unknown>, opts: BenchRunOptions = {}): BenchReport {
  const wanted = (Array.isArray(opts.suites) && opts.suites.length ? opts.suites : SUITE_IDS) as CoreBenchSuiteId[];
  const now = opts.now || defaultNow;
  const t0 = now();
  const cases: BenchCaseResult[] = [];
  for (const sid of wanted) {
    cases.push(...runSuite(sid, fixtures, opts));
  }
  const totalMs = r3(Math.max(0, now() - t0));
  return {
    schemaVersion: BENCH_SCHEMA_VERSION,
    runs: Math.max(1, Number(opts.runs) || 5),
    warmup: Math.max(0, opts.warmup == null ? 1 : Number(opts.warmup)),
    suites: wanted,
    totalMs,
    cases,
  };
}

export async function runAllBenchSuites(fixtures: Record<string, unknown>, opts: BenchRunOptions = {}): Promise<BenchReport> {
  const wanted = Array.isArray(opts.suites) && opts.suites.length ? opts.suites : ALL_SUITE_IDS;
  const now = opts.now || defaultNow;
  const t0 = now();
  const cases: BenchCaseResult[] = [];
  for (const sid of wanted) {
    if ((SLV_SUITE_IDS as readonly string[]).includes(sid)) {
      cases.push(...((await runSlvSuite(sid, opts)) as unknown as BenchCaseResult[]));
    } else {
      cases.push(...runSuite(sid as CoreBenchSuiteId, fixtures, opts));
    }
  }
  const totalMs = r3(Math.max(0, now() - t0));
  return {
    schemaVersion: BENCH_SCHEMA_VERSION,
    runs: Math.max(1, Number(opts.runs) || 5),
    warmup: Math.max(0, opts.warmup == null ? 1 : Number(opts.warmup)),
    suites: wanted,
    totalMs,
    cases,
  };
}

export function compareToBaseline(
  report: Pick<BenchReport, 'cases'>,
  baseline: BenchBaseline | null | undefined,
  opts: { warnFactor?: number; maxFactor?: number; minFloorMs?: number } = {},
): BenchComparison {
  const warnFactor = Number(opts.warnFactor) || (baseline && baseline.tolerance && baseline.tolerance.warnFactor) || 1.25;
  const maxFactor = Number(opts.maxFactor) || (baseline && baseline.tolerance && baseline.tolerance.maxFactor) || 3.0;
  const minFloorMs = opts.minFloorMs != null ? Number(opts.minFloorMs) : (baseline && baseline.tolerance && baseline.tolerance.minFloorMs != null ? Number(baseline.tolerance.minFloorMs) : 0.5);
  const baseCases = (baseline && baseline.cases) || {};
  let passed = 0;
  let warned = 0;
  let failed = 0;
  let skipped = 0;
  const rows: BenchCompareRow[] = [];
  for (const c of report.cases || []) {
    if (c.wasmUnavailable) {
      skipped++;
      rows.push({ id: c.id, suiteId: c.suiteId, status: 'SKIP', currentMs: c.stats.medianMs, baselineMs: null, budgetMs: c.budgetMs ?? null, ratio: null, deltaPct: null, parityOk: null });
      continue;
    }
    const b = baseCases[c.id];
    const budgetMs = c.budgetMs != null ? Number(c.budgetMs) : (b && b.budgetMs != null ? Number(b.budgetMs) : null);
    const parityFailed = c.parityOk === false;
    const budgetFailed = budgetMs != null && c.stats.medianMs > budgetMs;
    if (parityFailed || budgetFailed) {
      failed++;
      const baseMs = b && typeof b.medianMs === 'number' ? b.medianMs : null;
      const deltaPct = baseMs && baseMs > 0 ? r3(((c.stats.medianMs - baseMs) / baseMs) * 100) : null;
      rows.push({ id: c.id, suiteId: c.suiteId, status: 'FAIL', currentMs: c.stats.medianMs, baselineMs: baseMs, budgetMs, ratio: baseMs ? r3(c.stats.medianMs / Math.max(baseMs, minFloorMs)) : null, deltaPct, parityOk: c.parityOk ?? null });
      continue;
    }
    if (!b || typeof b.medianMs !== 'number') {
      if (budgetMs != null) {
        passed++;
        rows.push({ id: c.id, suiteId: c.suiteId, status: 'PASS', currentMs: c.stats.medianMs, baselineMs: null, budgetMs, ratio: null, deltaPct: null, parityOk: c.parityOk ?? null });
      } else {
        skipped++;
        rows.push({ id: c.id, suiteId: c.suiteId, status: 'SKIP', currentMs: c.stats.medianMs, baselineMs: null, budgetMs: null, ratio: null, deltaPct: null, parityOk: c.parityOk ?? null });
      }
      continue;
    }
    const denom = Math.max(b.medianMs, minFloorMs);
    const ratio = r3(c.stats.medianMs / denom);
    const deltaPct = b.medianMs > 0 ? r3(((c.stats.medianMs - b.medianMs) / b.medianMs) * 100) : 0;
    const limitMs = Math.max(b.medianMs * maxFactor, minFloorMs * maxFactor);
    const warnMs = Math.max(b.medianMs * warnFactor, minFloorMs * warnFactor);
    let status: 'PASS' | 'WARN' | 'FAIL' = 'PASS';
    if (c.stats.medianMs > limitMs) { status = 'FAIL'; failed++; }
    else if (c.stats.medianMs > warnMs) { status = 'WARN'; warned++; }
    else passed++;
    rows.push({ id: c.id, suiteId: c.suiteId, status, currentMs: c.stats.medianMs, baselineMs: b.medianMs, budgetMs, ratio, deltaPct, parityOk: c.parityOk ?? null });
  }
  return { ok: failed === 0, warnFactor, maxFactor, minFloorMs, passed, warned, failed, skipped, rows };
}

export function formatReportMarkdown(report: Pick<BenchReport, 'cases'>, comparison?: BenchComparison | null): string {
  const cmpById = new Map(((comparison && comparison.rows) || []).map((r) => [r.id, r]));
  const lines = [
    '| Suite | Case | Size | Median (ms) | P95 (ms) | Throughput | Baseline (ms) | Delta | Status |',
    '|---|---|---:|---:|---:|---:|---:|---:|---|',
  ];
  for (const c of report.cases || []) {
    const cmp = cmpById.get(c.id);
    const meta = ALL_SUITE_META[c.suiteId] || { short: c.suiteId };
    const baseStr = cmp && cmp.baselineMs != null ? cmp.baselineMs.toFixed(3) : '-';
    const deltaStr = cmp && cmp.deltaPct != null ? (cmp.deltaPct >= 0 ? '+' : '') + cmp.deltaPct.toFixed(1) + '%' : '-';
    const status = cmp ? cmp.status : 'OK';
    const parityTag = c.parityOk === true && c.parityLabel ? ` (${c.parityLabel})` : c.parityOk === false ? ' (MISMATCH)' : '';
    const sizeStr = c.sizeUnit === 'bytes' ? (c.size / 1024).toFixed(1) + ' KB' : c.size + ' ' + c.sizeUnit;
    lines.push(`| ${meta.short} | ${c.label} | ${sizeStr} | ${c.stats.medianMs.toFixed(3)} | ${c.stats.p95Ms.toFixed(3)} | ${c.throughput.toLocaleString()} ${c.throughputUnit} | ${baseStr} | ${deltaStr} | ${status}${parityTag} |`);
  }
  return lines.join('\n');
}
