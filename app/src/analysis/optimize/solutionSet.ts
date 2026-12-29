import { requireAnalysisWasm, wasmParetoOptimal } from '../../engine/analysisWasmBridge.ts';

export interface SolutionRecord {
  key?: string;
  n: number;
  planId?: string | null;
  scenarioId?: string;
  scenarioName?: string;
  calendarDays?: number;
  finish?: number;
  endDate?: string | number | null;
  endDay?: number | null;
  cost: number;
  direct?: number | null;
  idle?: number | null;
  utilization?: number;
  critical?: number;
  type?: string;
  expectedValue?: number | null;
  sdpmSuccessProb?: number | null;
  totalPDrag?: number | null;
  ms?: Record<string, number | null | undefined>;
  [k: string]: unknown;
}

export interface SolutionAxes {
  x: string;
  y: string;
  color?: string;
}

export interface SolutionAxisChoices {
  x: string[];
  y: string[];
  color: string[];
}

export interface SolutionCluster {
  ns: number[];
  rep: SolutionRecord;
  members: SolutionRecord[];
}

export interface SolutionFilterSpec {
  costMax?: number | string | null;
  daysMax?: number | string | null;
  utilMin?: number | string | null;
  critMax?: number | string | null;
  types?: string[];
}

export interface SolutionTable {
  cols: string[];
  rows: unknown[][];
}

export interface MovedActivity {
  id: string;
  name: string;
  a: number;
  b: number;
  delta: number;
}

export const VBP_AXES = ['expectedValue', 'sdpmSuccessProb', 'totalPDrag'];
export const COLOR_CHOICES = ['scenario', ...VBP_AXES];
export const DEFAULT_AXES: { x: string; y: string } = { x: 'calendarDays', y: 'cost' };
const X_BASE = ['calendarDays', 'workingDays', 'endDate', ...VBP_AXES];
const Y_ALL = ['cost', 'direct', 'idle', ...VBP_AXES];

export const axisChoices = (milestones: Array<{ id: string }> = []): SolutionAxisChoices => ({
  x: [...X_BASE, ...milestones.map((m) => 'ms:' + m.id)],
  y: [...Y_ALL],
  color: [...COLOR_CHOICES],
});

export function axisValue(rec: SolutionRecord | null | undefined, key: string): number | null {
  if (!rec) return null;
  if (key === 'calendarDays') return rec.calendarDays ?? null;
  if (key === 'workingDays') return rec.finish ?? null;
  if (key === 'endDate') return rec.endDay ?? null;
  if (typeof key === 'string' && key.startsWith('ms:')) return (rec.ms && rec.ms[key.slice(3)]) ?? null;
  return Y_ALL.includes(key) ? ((rec[key] as number | null | undefined) ?? null) : null;
}

export const axisDirection = (key: string): 1 | -1 => (key === 'expectedValue' || key === 'sdpmSuccessProb' ? 1 : -1);

export function paretoOptimal(recs: SolutionRecord[] | null | undefined, xKey: string = DEFAULT_AXES.x, yKey: string = DEFAULT_AXES.y): string[] {
  const pts = (recs || [])
    .map((r) => ({ r, x: axisValue(r, xKey), y: axisValue(r, yKey) }))
    .filter((p): p is { r: SolutionRecord; x: number; y: number } => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (!pts.length) return [];
  const dx = axisDirection(xKey), dy = axisDirection(yKey);
  const keysSeen = new Set<string | undefined>();
  let uniqueKeys = true;
  for (let i = 0; i < pts.length; i++) {
    const k = pts[i].r.key;
    if (keysSeen.has(k)) { uniqueKeys = false; break; }
    keysSeen.add(k);
  }
  if (uniqueKeys) {
    const m = pts.length;
    const xs = new Float64Array(m);
    const ys = new Float64Array(m);
    const ns = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      xs[i] = pts[i].x;
      ys[i] = pts[i].y;
      ns[i] = pts[i].r.n || 0;
    }
    const wasmIdx = requireAnalysisWasm('paretoOptimal', wasmParetoOptimal(xs, ys, ns, dx, dy), new Uint32Array(0));
    const out: string[] = new Array(wasmIdx.length);
    for (let i = 0; i < wasmIdx.length; i++) out[i] = pts[wasmIdx[i]].r.key || '';
    return out;
  }
  const front = pts.filter((a) => !pts.some((b) => {
    if (b.r.key === a.r.key) return false;
    const bx = dx * b.x, ax = dx * a.x, by = dy * b.y, ay = dy * a.y;
    return bx >= ax && by >= ay && (bx > ax || by > ay);
  }));
  front.sort((a, b) => (a.x - b.x) || (dy * (b.y - a.y)) || ((a.r.n || 0) - (b.r.n || 0)));
  return front.map((p) => p.r.key || '');
}

export const normalizeAxes = (axes: Partial<SolutionAxes> | null | undefined, choices: SolutionAxisChoices): SolutionAxes => {
  const out: SolutionAxes = {
    x: axes && axes.x && choices.x.includes(axes.x) ? axes.x : DEFAULT_AXES.x,
    y: axes && axes.y && choices.y.includes(axes.y) ? axes.y : DEFAULT_AXES.y,
  };
  if (axes && Object.prototype.hasOwnProperty.call(axes, 'color')) {
    const cols = choices.color || COLOR_CHOICES;
    out.color = axes.color && cols.includes(axes.color) ? axes.color : 'scenario';
  }
  return out;
};

const group = (r: SolutionRecord): string => (r.planId ?? '') + '|' + r.scenarioId;
const isNear = (anchor: SolutionRecord, r: SolutionRecord, days: number, costPct: number): boolean => Math.abs((r.calendarDays || 0) - (anchor.calendarDays || 0)) <= days && Math.abs(r.cost - anchor.cost) <= costPct * Math.abs(anchor.cost);

export function clusterNear(recs: SolutionRecord[], { off = false, days = 1, costPct = 0.01 }: { off?: boolean; days?: number; costPct?: number } = {}): SolutionCluster[] {
  const out: SolutionCluster[] = [];
  for (const r of [...recs].sort((a, b) => a.n - b.n)) {
    const hit = off ? null : out.find((c) => group(c.rep) === group(r) && isNear(c.rep, r, days, costPct));
    if (hit) { hit.ns.push(r.n); hit.members.push(r); } else out.push({ ns: [r.n], rep: r, members: [r] });
  }
  return out;
}
export const clusterLabel = (c: SolutionCluster): string => c.ns.join('·');

const limit = (v: number | string | null | undefined): number | null => { if (v === '' || v == null) return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
export function filterSolutions(recs: SolutionRecord[], spec: SolutionFilterSpec = {}): { match: string[]; dimmed: string[] } {
  const costMax = limit(spec.costMax), daysMax = limit(spec.daysMax), utilMin = limit(spec.utilMin), critMax = limit(spec.critMax), types = spec.types || [];
  const pass = (r: SolutionRecord): boolean => (costMax == null || r.cost <= costMax) && (daysMax == null || (r.calendarDays ?? 0) <= daysMax) && (utilMin == null || (r.utilization ?? 0) >= utilMin)
    && (critMax == null || (r.critical ?? 0) <= critMax) && (!types.length || (r.type != null && types.includes(r.type)));
  const match: string[] = [], dimmed: string[] = [];
  for (const r of recs) (pass(r) ? match : dimmed).push(r.key || '');
  return { match, dimmed };
}

export const setFavourite = (state: { favourite?: string | null } | null | undefined, key: string): { favourite: string | null } => ({ favourite: state && state.favourite === key ? null : key });

export function solutionType(sol: { crews?: Record<string, unknown>; holds?: Record<string, unknown> }): 'crew' | 'hold' | 'order' {
  if (sol.crews && Object.keys(sol.crews).length) return 'crew';
  if (sol.holds && Object.keys(sol.holds).length) return 'hold';
  return 'order';
}

export function rangeSummary(recs: SolutionRecord[]): { wd: [number, number]; calendar: [number, number] } | null {
  if (!recs.length) return null;
  const span = (f: (r: SolutionRecord) => number): [number, number] => [Math.min(...recs.map(f)), Math.max(...recs.map(f))];
  return { wd: span((r) => r.finish ?? 0), calendar: span((r) => r.calendarDays ?? 0) };
}

export const TABLE_COLS = ['n', 'scenarioName', 'calendarDays', 'cost', 'utilization', 'critical'];
export const metricsTable = (recs: SolutionRecord[], cols: string[] = TABLE_COLS): SolutionTable => ({ cols: [...cols], rows: recs.map((r) => cols.map((c) => r[c])) });

const PERCENT = new Set(['utilization', 'critical']);
const cell = (v: unknown): string => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
export function toCsv(table: SolutionTable, labels: Record<string, string> = {}): string {
  const lines = [table.cols.map((c) => cell(labels[c] ?? c)).join(',')];
  for (const row of table.rows) lines.push(row.map((v, i) => cell(PERCENT.has(table.cols[i]) && typeof v === 'number' ? Math.round(v * 100) : v)).join(','));
  return lines.join('\n');
}

const DELTA = ['calendarDays', 'finish', 'cost', 'direct', 'idle', 'utilization', 'critical', 'expectedValue', 'sdpmSuccessProb', 'totalPDrag'];
export const compareTwo = (a: Record<string, unknown>, b: Record<string, unknown>): Record<string, number> => Object.fromEntries(DELTA.filter((k) => a[k] != null && b[k] != null).map((k) => [k, Number(b[k]) - Number(a[k])]));

export function movedActivities(Sa: Record<string, number>, Sb: Record<string, number>, names: Record<string, string> = {}): MovedActivity[] {
  const out: MovedActivity[] = [];
  for (const id of Object.keys(Sa)) if (Sb[id] != null && Sb[id] !== Sa[id]) out.push({ id, name: names[id] ?? id, a: Sa[id], b: Sb[id], delta: Sb[id] - Sa[id] });
  return out.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta) || (x.id < y.id ? -1 : 1));
}
