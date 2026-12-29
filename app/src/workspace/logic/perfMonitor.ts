// F25 Performance, capacity and determinism monitor: timings of the engines against their budgets (NFR-001 / 002, SCH-014), repeated-run determinism,
// capacity limits, browser storage and the money / time precision statement. Every figure is measured on this machine by calling the engines
// themselves (engine.js solveCPM / airl / createOptimizer, the Spider minute CPM); nothing is a quoted number. Pure apart from the clock.
//
//   synthDayProject(E, n, { seed, resources, width })  -> a seeded layered day-grid project (5-day calendar) of n activities, ~1.5 links each
//   BENCHES                                            -> [{ id, n, resources, budgetMs, heavy }]   the benchmark table
//   runBench(E, id, { clock, reps })                   -> { id, n, links, ms: { min, max, median }, budgetMs, pct, status }
//   hashRun(res, ids)                                  -> FNV-1a of the S / F dates (identical schedule <=> identical hash)
//   determinism(E, project, { runs, seed, iters })     -> rows [{ id, runs, hashes, identical }]
//   spiderHash(run) / detRow(id, hashes)               -> the Spider RSC row of determinism made from runs levelled elsewhere (F25, from 2,000 activities)
//   LIMITS / capacityRows(app)                         -> the capacity table (limit, now, state)
//   storageUsage(storage)                              -> { bytes, groups: [{ prefix, bytes }] }  what this app keeps in localStorage
//   moneyCheck(E, project, plan)                       -> { lines, sum, total, cents, exact }   line items add to the total to the cent
import { projectToSpiderJSON } from '../../io/spider.js';
import { networkFromSpider } from '../../analysis/parity/network.js';
import { solveTimeCpm } from '../../analysis/parity/timeCpm.js';

export interface BenchDef {
  id: string;
  n: number;
  resources?: number;
  budgetMs: number;
  heavy?: boolean;
  story: string;
}

export interface BenchResult {
  id: string;
  n: number;
  links: number;
  resources: number;
  ms: { min: number; max: number; median: number };
  budgetMs: number;
  pct: number;
  status: 'error' | 'within' | 'over';
  story: string;
}

export interface DeterminismRow {
  id: string;
  runs: number;
  hashes: string[];
  identical: boolean;
}

export interface CapacityLimit {
  id: string;
  max: number;
  bench?: string;
}

const nowMs = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function synthDayProject(E: any, n: number, o: { seed?: number; width?: number; resources?: number } = {}): any {
  let s = (o.seed || 7) >>> 0;
  const rnd = (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const W = o.width || Math.max(8, Math.round(Math.sqrt(n))), R = o.resources || 6;
  const layers = Math.ceil(n / W), H = Math.max(120, layers * 6 * 1.6 + 60) | 0;
  const resources = Array.from({ length: R }, (_, i) => ({ id: 'R' + (i + 1), name: 'Res ' + (i + 1), cap: 2 + (i % 4), rate: 100 }));
  const acts: any[] = [];
  for (let i = 0; i < n; i++) {
    const layer = Math.floor(i / W), preds: Array<{ id: string; type: string; lag: number }> = [];
    if (layer > 0) {
      const base = (layer - 1) * W, k = rnd() < 0.5 ? 2 : 1;
      for (let j = 0; j < k; j++) { const p = base + Math.floor(rnd() * W); if (p < i && !preds.some(x => x.id === 'T' + p)) preds.push({ id: 'T' + p, type: 'FS', lag: 0 }); }
    }
    const req = rnd() < 0.67 ? { ['R' + (1 + Math.floor(rnd() * R))]: 1 + Math.floor(rnd() * 2) } : {};
    acts.push({ id: 'T' + i, name: 'Task ' + i, dur: 1 + Math.floor(rnd() * 5), preds, req, cal: 'wd5' });
  }
  return { key: 'synthetic', name: 'Synthetic ' + n, unit: 'wd', horizon: H, defaultCal: 'wd5', calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, H) }, resources, activities: acts, dayCost: 1000, deadlineWd: null, penaltyPerDay: 0, currency: '£' };
}

export const BENCHES: BenchDef[] = [
  { id: 'cpm10k', n: 10000, budgetMs: 1000, story: 'SP-19-01 SP-20-37' },
  { id: 'cpm100k', n: 100000, budgetMs: 10000, heavy: true, story: 'SP-19-01' },
  { id: 'minute2k', n: 2000, budgetMs: 1000, story: 'SP-19-01' },
  { id: 'edit5k', n: 5000, budgetMs: 50, story: 'SP-06-09' },
  { id: 'rcs5k6', n: 5000, resources: 6, budgetMs: 5000, story: 'SP-19-02' },
  { id: 'rcs5k100', n: 5000, resources: 100, budgetMs: 5000, heavy: true, story: 'SP-19-02' },
  { id: 'riverside', n: 30, budgetMs: 1000, story: 'demo' },
];
const stats = (xs: number[]): { min: number; max: number; median: number } => { const s = xs.slice().sort((a, b) => a - b); return { min: r1(s[0]), max: r1(s[s.length - 1]), median: r1(s[Math.floor(s.length / 2)]) }; };
const r1 = (x: number): number => Math.round(x * 10) / 10;

export function runBench(E: any, id: string, o: { clock?: () => number; reps?: number } = {}): BenchResult | null {
  const b = BENCHES.find(x => x.id === id); if (!b) return null;
  const clock = o.clock || nowMs, reps = o.reps || (b.heavy ? 1 : 3), times: number[] = [];
  let p: any, fn: () => any, links = 0;
  if (id === 'riverside') p = E.buildConstruction();
  else p = synthDayProject(E, b.n, { resources: b.resources || 6 });
  if (id === 'rcs5k6' || id === 'rcs5k100') { // levelled on the real capacities the plan is longer than the CPM: room for the serial worst case (engine refuses a plan past the grid)
    const H = Math.ceil(p.activities.reduce((s: number, a: any) => s + a.dur, 0) * 1.4) + 60;
    p = { ...p, horizon: H, calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, H) } };
  }
  links = p.activities.reduce((k: number, a: any) => k + a.preds.length, 0);
  if (id === 'minute2k') {
    const text = projectToSpiderJSON(p, null, { day0: '2024-07-15', hoursPerDay: 8 });
    fn = () => { const net = networkFromSpider(text, { unit: 60000 }); return solveTimeCpm(net, { floats: false }); };
  } else if (id === 'edit5k') {
    E.solveCPM(p);
    let k = 0;
    fn = () => { const i = (k++ * 7919) % p.activities.length; const q = { ...p, activities: p.activities.map((a: any, j: number) => (j === i ? { ...a, dur: a.dur + 1 } : a)) }; return E.solveCPM(q); };
  } else if (id === 'rcs5k6' || id === 'rcs5k100') {
    const order = E.makeOrder(p, 'LST');
    fn = () => E.airl(p, order);
  } else fn = () => E.solveCPM(p);
  let res: any = null;
  for (let r = 0; r < reps; r++) { const t0 = clock(); res = fn(); times.push(clock() - t0); }
  const ms = stats(times), ok = res && res.ok !== false;
  return { id, n: p.activities.length, links, resources: p.resources.length, ms, budgetMs: b.budgetMs, pct: Math.round((ms.max / b.budgetMs) * 1000) / 10, status: !ok ? 'error' : ms.max <= b.budgetMs ? 'within' : 'over', story: b.story };
}

export function hashRun(res: { S: Record<string, any>; F: Record<string, any> }, ids: string[]): string {
  const text = ids.map(id => id + ':' + res.S[id] + '-' + res.F[id]).join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

/** the same inputs give the same schedule: CPM, one AIRL pass, the seeded optimizer (fixed iterations) and, given, a Spider RSC run, `runs` times each */
export const detRow = (id: string, hs: string[]): DeterminismRow => ({ id, runs: hs.length, hashes: [...new Set(hs)], identical: new Set(hs).size === 1 });
export const spiderHash = (r: any): string => (r && r.ok ? hashRun({ S: Object.fromEntries([...r.rows].map(([k, v]: [string, any]) => [k, v.S])), F: Object.fromEntries([...r.rows].map(([k, v]: [string, any]) => [k, v.F])) }, [...r.rows.keys()]) : 'x');
export function determinism(E: any, project: any, o: { runs?: number; seed?: number; iters?: number; spiderRun?: (() => any) | null } = {}): DeterminismRow[] {
  const runs = o.runs || 5, ids: string[] = project.activities.map((a: any) => a.id), rows: DeterminismRow[] = [];
  const row = (id: string, f: () => string) => { const hs: string[] = []; for (let k = 0; k < runs; k++) hs.push(f()); rows.push(detRow(id, hs)); };
  row('cpm', () => hashRun(E.solveCPM(project), ids));
  const order = E.makeOrder(project, 'LST');
  row('airl', () => hashRun(E.airl(project, order), ids));
  row('search', () => {
    const opt = E.createOptimizer(project, { objective: 'time', seed: o.seed ?? 12, iters: o.iters || 300 });
    const target = opt.total ?? (o.iters || 300);
    while (opt.iter < target) opt.step();
    return hashRun(opt.best.res, ids) + '/' + opt.best.order.join(',').length;
  });
  if (o.spiderRun) row('spider', () => spiderHash(o.spiderRun!()));
  return rows;
}

export const LIMITS: CapacityLimit[] = [
  { id: 'activities', max: 100000, bench: 'cpm100k' }, { id: 'resources', max: 10000 }, { id: 'userFields', max: 1000 }, { id: 'structures', max: 100 },
  { id: 'portfolio', max: 500 }, { id: 'record', max: 8 * 1024 * 1024 },
];
/** now: what the open project and the store hold; state: 'tested' when a benchmark of that size ran within budget here, else 'untested' / 'no-model' */
export function capacityRows(app: any, tested: Record<string, any> = {}): Array<CapacityLimit & { now: number | null; state: 'tested' | 'untested' | 'no-model' }> {
  const p = app.project || { activities: [], resources: [] };
  let record: number | null = null; try { record = JSON.stringify(p, (_k, v) => (ArrayBuffer.isView(v) ? undefined : v)).length; } catch { record = null; }
  const now: Record<string, number | null> = { activities: p.activities.length, resources: (p.resources || []).length, userFields: null, structures: null, portfolio: (app.state && app.state.projRows || []).length, record };
  return LIMITS.map(l => ({ ...l, now: now[l.id], state: l.bench ? (tested[l.bench] ? 'tested' : 'untested') : now[l.id] == null ? 'no-model' : 'untested' }));
}

export function storageUsage(storage: Storage): { bytes: number; groups: Array<{ prefix: string; bytes: number }> } {
  const groups = new Map<string, number>(); let bytes = 0;
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i) || '', v = storage.getItem(k) || '', b = (k.length + v.length) * 2; // UTF-16 in the browser
      bytes += b;
      const m = /^([a-z0-9_-]+\.[a-z0-9_-]+)/i.exec(k), g = m ? m[1] : k.slice(0, 16);
      groups.set(g, (groups.get(g) || 0) + b);
    }
  } catch { /* storage blocked */ }
  return { bytes, groups: [...groups.entries()].map(([prefix, b]) => ({ prefix, bytes: b })).sort((a, b) => b.bytes - a.bytes) };
}

/** engine computeCosts in JS numbers (binary floating point): do the line items add up to the total to the cent? */
export function moneyCheck(E: any, project: any, plan: any): { lines: Array<{ k: string; v: number }>; sum: number; total: number; idleByRes: number; exact: boolean } {
  const c = E.computeCosts(project, plan);
  const cents = (x: number): number => Math.round(x * 100);
  const lines: Array<[string, number]> = [['time', c.timeCost], ['idle', c.idleCost], ['penalty', c.penalty]];
  const byRes = Object.values<any>(c.idleByRes || {}).reduce((s, r) => s + cents(r.cost), 0);
  const sum = lines.reduce((s, [, v]) => s + cents(v), 0);
  return { lines: lines.map(([k, v]) => ({ k, v: cents(v) / 100 })), sum: sum / 100, total: cents(c.total) / 100, idleByRes: byRes / 100, exact: sum === cents(c.total) && byRes === cents(c.idleCost) };
}
