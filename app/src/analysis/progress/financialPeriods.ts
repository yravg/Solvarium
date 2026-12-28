const num = (v: unknown): number => (Number.isFinite(+(v as number)) ? +(v as number) : 0);

export interface FinancialPeriod {
  id: string;
  name: string;
  start: string;
  end: string;
  status: string;
  actUnits: number;
  actCost: number;
}

export interface TaskFinRow {
  periodId: string;
  actId: string;
  actUnits: number;
  actCost: number;
}

export interface TrsrcFinRow {
  periodId: string;
  actId: string;
  rsrc: string;
  actUnits: number;
  actCost: number;
}

export interface FinancialPeriodsState {
  periods: FinancialPeriod[];
  taskfin: TaskFinRow[];
  trsrcfin: TrsrcFinRow[];
  curves: unknown[];
}

export interface TopDownEstimateRow {
  id: string;
  name: string;
  weight: number;
  sharePct: number;
  units: number;
}

export const DEFAULT_FINANCIAL_PERIODS: FinancialPeriod[] = [
  { id: 'FP-2026-09', name: '2026-09 Sep', start: '2026-09-01', end: '2026-09-30', status: 'Stored', actUnits: 1420, actCost: 148400 },
  { id: 'FP-2026-10', name: '2026-10 Oct', start: '2026-10-01', end: '2026-10-31', status: 'Stored', actUnits: 1860, actCost: 194250 },
  { id: 'FP-2026-11', name: '2026-11 Nov', start: '2026-11-01', end: '2026-11-30', status: 'Open', actUnits: 0, actCost: 0 },
  { id: 'FP-2026-12', name: '2026-12 Dec', start: '2026-12-01', end: '2026-12-31', status: 'Planned', actUnits: 0, actCost: 0 },
];

export function readFinancialPeriods(project: any): FinancialPeriodsState {
  const raw = (project && project.ext && project.ext.F210) || null;
  return {
    periods: Array.isArray(raw && raw.periods) && raw.periods.length ? raw.periods : DEFAULT_FINANCIAL_PERIODS.map((p) => ({ ...p })),
    taskfin: Array.isArray(raw && raw.taskfin) ? raw.taskfin : [],
    trsrcfin: Array.isArray(raw && raw.trsrcfin) ? raw.trsrcfin : [],
    curves: Array.isArray(raw && raw.curves) ? raw.curves : [],
  };
}

function writeF210(project: any, patch: Partial<FinancialPeriodsState>): any {
  const cur = readFinancialPeriods(project);
  return { ...project, ext: { ...(project.ext || {}), F210: { ...cur, ...patch } } };
}

export function addFinancialPeriod(project: any, period: Partial<FinancialPeriod>): { project: any; period: FinancialPeriod } {
  const cur = readFinancialPeriods(project);
  const id = period.id || `FP-${cur.periods.length + 1}`;
  const row: FinancialPeriod = {
    id,
    name: period.name || id,
    start: period.start || '2027-01-01',
    end: period.end || '2027-01-31',
    status: period.status || 'Planned',
    actUnits: num(period.actUnits),
    actCost: num(period.actCost),
  };
  return { project: writeF210(project, { periods: [...cur.periods, row] }), period: row };
}

export function deleteFinancialPeriod(project: any, id: string): { project: any } {
  const cur = readFinancialPeriods(project);
  const periods = cur.periods.filter((p) => p.id !== id);
  return { project: writeF210(project, { periods }) };
}

export function storePeriodPerformance(project: any, periodId: string): { ok: false; error: string } | {
  ok: true;
  periodId: string;
  taskfinCount: number;
  trsrcfinCount: number;
  totalUnits: number;
  totalCost: number;
  project: any;
} {
  const cur = readFinancialPeriods(project);
  const period = cur.periods.find((p) => p.id === periodId);
  if (!period) return { ok: false, error: 'Financial period not found: ' + periodId };
  const taskfin: TaskFinRow[] = [];
  const trsrcfin: TrsrcFinRow[] = [];
  let totalUnits = 0;
  let totalCost = 0;
  for (const a of project.activities || []) {
    const asgs: any[] = Array.isArray(a.asg) ? a.asg : [];
    let aUnits = 0;
    let aCost = 0;
    for (const g of asgs) {
      const u = num(g.actual);
      const c = num(g.actualCost || u * 100);
      aUnits += u;
      aCost += c;
      if (u > 0 || c > 0) trsrcfin.push({ periodId, actId: a.id, rsrc: g.rsrc || g.role || '', actUnits: u, actCost: c });
    }
    if (aUnits === 0 && (a.status === 'In Progress' || a.status === 'Complete')) {
      aUnits = Math.round(num(a.dur) * (num(a.pctComplete || (a.done ? 100 : 0)) / 100) * 8);
      aCost = num(a.actualCost || aUnits * 100);
    }
    if (aUnits > 0 || aCost > 0) {
      taskfin.push({ periodId, actId: a.id, actUnits: aUnits, actCost: aCost });
      totalUnits += aUnits;
      totalCost += aCost;
    }
  }
  const periods = cur.periods.map((p) => (p.id === periodId ? { ...p, status: 'Stored', actUnits: totalUnits, actCost: totalCost } : p));
  const nextTaskfin = [...cur.taskfin.filter((r) => r.periodId !== periodId), ...taskfin];
  const nextTrsrcfin = [...cur.trsrcfin.filter((r) => r.periodId !== periodId), ...trsrcfin];
  return {
    ok: true,
    periodId,
    taskfinCount: taskfin.length,
    trsrcfinCount: trsrcfin.length,
    totalUnits,
    totalCost,
    project: writeF210(project, { periods, taskfin: nextTaskfin, trsrcfin: nextTrsrcfin }),
  };
}

export function topDownEstimate(project: any, { wbs = '', totalUnits = 0, weights = {} }: { wbs?: string; totalUnits?: number; weights?: Record<string, number> } = {}): { ok: false; error: string; rows: [] } | { ok: true; totalUnits: number; rows: TopDownEstimateRow[] } {
  const total = Math.max(0, num(totalUnits));
  const targets: any[] = (project.activities || []).filter((a: any) => !wbs || String(a.wbs || '').startsWith(wbs));
  if (!targets.length) return { ok: false, error: 'No matching activities', rows: [] };
  const rawW = targets.map((a) => Math.max(1, num(weights[a.id] ?? a.estWeight ?? a.dur ?? 1)));
  const sumW = rawW.reduce((s, v) => s + v, 0);
  const rows: TopDownEstimateRow[] = targets.map((a, i) => {
    const share = rawW[i] / sumW;
    return { id: a.id, name: a.name || a.id, weight: rawW[i], sharePct: +(share * 100).toFixed(1), units: Math.round(total * share) };
  });
  return { ok: true, totalUnits: total, rows };
}
