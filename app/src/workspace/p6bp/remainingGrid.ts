// Remaining Labor Units date grid (P6BP-162).
export type RemainingGridUnit = 'day' | 'week' | 'month';

export interface RemainingGridPeriod {
  key: string;
  start: number;
  end: number;
}

export interface RemainingLaborGridResult {
  unit: RemainingGridUnit;
  dataDay: number;
  periods: RemainingGridPeriod[];
  rows: Record<string, number[]>;
  bands: Record<string, number[]>;
}

export interface RemainingLaborGridOptions {
  unit?: RemainingGridUnit | string;
  dataDay?: number;
  day0?: number | null;
}

const DAY = 86400000;
const num = (v: unknown): number => { const n = +(v as number); return Number.isFinite(n) ? n : 0; };

function labor(project: Record<string, any>, rid: string, row?: Record<string, any>): boolean {
  const own = String((row && (row.type || row.rsrcType)) || '');
  if (/mat|equip|non/i.test(own)) return false;
  const r = (project.resources || []).find((x: any) => x.id === rid);
  return !/mat|equip|non/i.test(String((r && (r.type || r.kind)) || ''));
}

function perDayOf(project: Record<string, any>, a: Record<string, any>): number {
  let sum = 0;
  const rows = Array.isArray(a.asg) ? a.asg : null;
  if (rows) {
    for (const g of rows) {
      if (!g.rsrc || !labor(project, g.rsrc, g)) continue;
      const u = num(g.unitsPerDay) > 0 ? num(g.unitsPerDay) : g.budgeted != null && a.dur > 0 ? num(g.budgeted) / a.dur : 0;
      if (u > 0) sum += u;
    }
    return sum;
  }
  for (const [rid, u] of Object.entries(a.req || {})) if (num(u) > 0 && labor(project, rid)) sum += num(u);
  return sum;
}

function workDays(project: Record<string, any>, a: Record<string, any>, from: number, to: number): number[] {
  const out: number[] = [];
  if (!(to > from)) return out;
  const cal = project.calendars && project.calendars[a.cal || project.defaultCal];
  if (!cal || !cal.workList) { for (let t = Math.max(0, from); t < to; t++) out.push(t); return out; }
  let i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(from, cal.horizon))];
  for (; i < cal.workList.length && cal.workList[i] < to; i++) out.push(cal.workList[i]);
  return out;
}

function lastWorkDays(project: Record<string, any>, a: Record<string, any>, f: number, d: number): number[] {
  const out: number[] = [];
  if (!(d > 0) || !(f > 0)) return out;
  const cal = project.calendars && project.calendars[a.cal || project.defaultCal];
  if (!cal || !cal.workList) { for (let t = f - 1; t >= 0 && out.length < d; t--) out.push(t); return out; }
  let i = cal.firstIdxAtOrAfter[Math.max(0, Math.min(f, cal.horizon))] - 1;
  for (; i >= 0 && out.length < d; i--) out.push(cal.workList[i]);
  return out;
}

const monday = (day0: number, t: number): number => t - ((new Date(day0 + t * DAY).getUTCDay() + 6) % 7);
function bucketStart(unit: RemainingGridUnit, day0: number | null, t: number): number {
  if (unit === 'day') return t;
  if (day0 == null) return unit === 'month' ? Math.floor(t / 30) * 30 : Math.floor(t / 7) * 7;
  if (unit === 'week') return monday(day0, t);
  const d = new Date(day0 + t * DAY);
  return Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - day0) / DAY);
}
function bucketNext(unit: RemainingGridUnit, day0: number | null, s: number): number {
  if (unit === 'day') return s + 1;
  if (day0 == null) return s + (unit === 'month' ? 30 : 7);
  if (unit === 'week') return s + 7;
  const d = new Date(day0 + s * DAY);
  return Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - day0) / DAY);
}

export function remainingLaborGrid(project: Record<string, any> | null | undefined, plan: Record<string, any> | null | undefined, opts: RemainingLaborGridOptions = {}): RemainingLaborGridResult {
  const unit: RemainingGridUnit = opts.unit === 'day' || opts.unit === 'month' ? opts.unit : 'week';
  const dataDay = opts.dataDay != null && Number.isFinite(+opts.dataDay) ? Math.max(0, Math.floor(+opts.dataDay)) : Math.max(0, num(project && project.dataDate) | 0);
  const day0 = opts.day0 != null && Number.isFinite(+opts.day0) ? +opts.day0 : null;
  const S = (plan && plan.S) || {}, F = (plan && plan.F) || {};
  const finish = Math.max(dataDay, Math.floor(num(plan && plan.makespan)));
  const periods: RemainingGridPeriod[] = [];
  for (let s = bucketStart(unit, day0, dataDay); s < finish;) { const e = bucketNext(unit, day0, s); periods.push({ key: 'p' + s, start: s, end: e }); s = e; }
  const byStart = new Map(periods.map((p, i) => [p.start, i]));
  const rows: Record<string, number[]> = {}, bands: Record<string, number[]> = {};
  for (const a of (project && project.activities) || []) {
    if (a.kind === 'LOE' || a.status === 'Complete') continue;
    const perDay = perDayOf(project!, a);
    const row = periods.map(() => 0);
    const s0 = S[a.id], f0 = F[a.id];
    if (perDay > 0 && Number.isFinite(+s0) && Number.isFinite(+f0)) {
      const active = a.status === 'Active';
      const days = active
        ? lastWorkDays(project!, a, Math.floor(+f0), Math.max(0, Math.ceil(num(a.remain != null ? a.remain : a.dur))))
        : workDays(project!, a, Math.max(0, Math.floor(+s0)), Math.floor(+f0));
      for (const t of days) {
        if (t < dataDay) continue;
        const bi = byStart.get(bucketStart(unit, day0, t));
        if (bi != null) row[bi] += perDay;
      }
    }
    rows[a.id] = row;
    for (let k: string = a.wbs || 'Other'; ;) {
      const b = bands[k] || (bands[k] = periods.map(() => 0));
      for (let i = 0; i < row.length; i++) b[i] += row[i];
      const cut = k.lastIndexOf(' / ');
      if (cut < 0) break;
      k = k.slice(0, cut);
    }
  }
  return { unit, dataDay, periods, rows, bands };
}
