// F47 variance and EVA report templates, run from data the app already has: a second revision (another saved version of the project) for the variance
// templates, cost and progress (the F46 earned-value computation, logic/eva.js) for the EVA templates. Pure; every number is the day-grid CPM or evaCompute.
//   hasRevision(rows)                      is there another version to compare with
//   finishVariance(cur, prev)              finish of the project and of every phase (working days of the day-grid CPM), then and now, the variance
//   costVariance(cur, prev)                own cost of every resource (duration x units x rate), then and now, the variance
//   evaByPhase(project, opts)              BAC, PV, EV, AC, SV, CV, SPI, CPI per phase and for the project at the data date
//   evaByMonth(project, startDate, opts)   the planned-value curve at the end of each month, with EV and AC at the data date
//   runTemplate(tpl, ctx)                  one entry for the window: { ok, reason, head, rows } for a variance or EVA starter
import * as E from '../../engine/engine.js';
import { evaCompute, phaseOf } from './eva.js';
import { activityBac } from '../../analysis/gantt/progress.ts';

export interface VarianceRow {
  key: string;
  name: string;
  prev: number | null;
  cur: number | null;
  delta: number | null;
}

export interface EvaPhaseRow {
  key: string;
  name: string;
  bac: number;
  pv: number;
  ev: number;
  ac: number | null;
  sv: number;
  cv: number | null;
  spi: number | null;
  cpi: number | null;
}

export interface EvaMonthRow {
  month: string;
  pv: number;
  ev: number | null;
  ac: number | null;
}

export interface RunTemplateResult {
  ok: boolean;
  reason?: string;
  cols: string[];
  rows: unknown[][];
}

const r2 = (x: number): number => Math.round(x * 100) / 100;
const work = (a: any): boolean => a.kind !== 'LOE' && a.kind !== 'WBS';

export const hasRevision = (cutoffs: Array<{ id: any }> | null | undefined, openId: any): boolean => (cutoffs || []).some(c => c.id !== openId);

/** finish (working days from the start) of the project and of every first-level phase: [{ key, name, prev, cur, delta }] */
export function finishVariance(cur: any, prev: any): { ok: true; rows: VarianceRow[] } | { ok: false; reason: string; rows: VarianceRow[] } {
  const fin = (p: any): Record<string, number> | null => {
    const c = E.solveCPM(p); if (!c.ok) return null;
    const cal = p.calendars[p.defaultCal], by: Record<string, number> = { project: 0 };
    for (const a of p.activities) { if (!work(a) || c.EF[a.id] == null) continue; const f = cal.idxBefore[c.EF[a.id]], k = phaseOf(a) || '(no phase)'; by[k] = Math.max(by[k] || 0, f); by.project = Math.max(by.project, f); }
    return by;
  };
  const a = fin(cur), b = fin(prev);
  if (!a || !b) return { ok: false, reason: 'unsolved', rows: [] };
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => k !== 'project').sort();
  const rows: VarianceRow[] = ['project', ...names].map(k => ({ key: k, name: k, prev: b[k] == null ? null : b[k], cur: a[k] == null ? null : a[k], delta: a[k] == null || b[k] == null ? null : a[k] - b[k] }));
  return { ok: true, rows };
}

/** own cost of every resource: [{ key, name, prev, cur, delta }] */
export function costVariance(cur: any, prev: any): { ok: true; rows: VarianceRow[] } {
  const cost = (p: any): Record<string, number> => {
    const rate: Record<string, number> = Object.fromEntries((p.resources || []).map((r: any) => [r.id, +r.rate || 0])), out: Record<string, number> = {};
    for (const a of p.activities) { if (!work(a)) continue; for (const [r, n] of Object.entries(a.req || {})) out[r] = (out[r] || 0) + (+(n as number) || 0) * (rate[r] || 0) * (a.dur || 0); }
    return out;
  };
  const a = cost(cur), b = cost(prev), names = new Map<string, string>([...(prev.resources || []), ...(cur.resources || [])].map((r: any) => [r.id, r.name || r.id]));
  const ids = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return { ok: true, rows: ids.map(k => ({ key: k, name: names.get(k) || k, prev: r2(b[k] || 0), cur: r2(a[k] || 0), delta: r2((a[k] || 0) - (b[k] || 0)) })) };
}

/** earned value needs cost (a budget somewhere) and progress (some work started or done) */
export const evaPossible = (project: any): boolean => {
  const rates: Record<string, number> = Object.fromEntries((project.resources || []).map((r: any) => [r.id, +r.rate || 0]));
  return project.activities.some((a: any) => activityBac(a, rates) > 0) && project.activities.some((a: any) => a.status === 'Complete' || a.status === 'Active' || (a.p6 && +a.p6.phys > 0));
};

/** earned value per phase and for the project at the data date (the project is its own baseline unless one is given) */
export function evaByPhase(project: any, { baseline = null }: { baseline?: any } = {}): { ok: true; rows: EvaPhaseRow[]; dd: number } | { ok: false; reason: string; rows: EvaPhaseRow[] } {
  const r: any = evaCompute({ project, baseline: baseline || project });
  if (!r.ok) return { ok: false, reason: r.reason || 'error', rows: [] };
  const row = (name: string, x: any): EvaPhaseRow => ({ key: name, name, bac: x.bac, pv: x.bcws, ev: x.bcwp, ac: x.acwp, sv: x.sv, cv: x.cv, spi: x.spi, cpi: x.cpi });
  return { ok: true, rows: [row('project', r.project), ...r.phases.map((p: any) => row(p.name, p))], dd: r.dd };
}

/** the planned-value curve at the end of each month from the start date, with the earned value and actual cost at the data date in the month it falls in */
export function evaByMonth(project: any, startDate: string, { baseline = null }: { baseline?: any } = {}): { ok: true; rows: EvaMonthRow[]; dd: number; bac: number } | { ok: false; reason: string; rows: EvaMonthRow[] } {
  const r: any = evaCompute({ project, baseline: baseline || project });
  if (!r.ok) return { ok: false, reason: r.reason || 'error', rows: [] };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate || '')) return { ok: false, reason: 'no-start-date', rows: [] };
  const day0 = Date.parse(startDate + 'T00:00:00Z'), iso = (t: number): string => new Date(day0 + t * 864e5).toISOString().slice(0, 7);
  const byMonth = new Map<string, EvaMonthRow>();
  r.curve.t.forEach((t: number, i: number) => byMonth.set(iso(t), { month: iso(t), pv: r2(r.curve.pv[i]), ev: null, ac: null }));
  const ddm = byMonth.get(iso(r.dd));
  if (ddm) { ddm.ev = r2(r.project.bcwp); ddm.ac = r.project.acwp == null ? null : r2(r.project.acwp); }
  const all = [...byMonth.values()], full = all.findIndex(x => x.pv >= r.project.bac - 1e-6), last = Math.max(full, ddm ? all.indexOf(ddm) : 0);
  return { ok: true, rows: last >= 0 ? all.slice(0, last + 1) : all, dd: r.dd, bac: r.project.bac }; // the months after the plan is complete add nothing
}

/**
 * Run one variance or EVA starter: ctx = { project, prev (the other revision's project or null), baseline (the plan the progress is scored against, default the project itself), startDate }. -> { ok, reason, cols, rows } where rows are arrays of display cells.
 * reason: 'needs_revision' | 'needs_earned_value' | an evaCompute reason.
 */
export function runTemplate(tpl: { id?: string } | null | undefined, ctx: { project: any; prev?: any; baseline?: any; startDate?: string }): RunTemplateResult {
  const key = String((tpl && tpl.id) || '').replace(/^starter:/, '');
  if (/^variance:finish/.test(key) || /^variance:cost/.test(key)) {
    if (!ctx.prev) return { ok: false, reason: 'needs_revision', cols: [], rows: [] };
    const fin = /finish/.test(key), v = fin ? finishVariance(ctx.project, ctx.prev) : costVariance(ctx.project, ctx.prev);
    if (!v.ok) return { ok: false, reason: v.reason, cols: [], rows: [] };
    return { ok: true, cols: ['name', fin ? 'prev_wd' : 'prev_cost', fin ? 'cur_wd' : 'cur_cost', 'delta'], rows: v.rows.map(r => [r.name, r.prev, r.cur, r.delta]) };
  }
  if (/^eva:earned_value_by_month/.test(key)) {
    if (!evaPossible(ctx.project)) return { ok: false, reason: 'needs_earned_value', cols: [], rows: [] };
    const v = evaByMonth(ctx.project, ctx.startDate || '', { baseline: ctx.baseline || null });
    return v.ok ? { ok: true, cols: ['month', 'pv', 'ev', 'ac'], rows: v.rows.map(r => [r.month, r.pv, r.ev, r.ac]) } : { ok: false, reason: v.reason, cols: [], rows: [] };
  }
  if (/^eva:spi_cpi/.test(key)) {
    if (!evaPossible(ctx.project)) return { ok: false, reason: 'needs_earned_value', cols: [], rows: [] };
    const v = evaByPhase(ctx.project, { baseline: ctx.baseline || null });
    return v.ok ? { ok: true, cols: ['name', 'bac', 'pv', 'ev', 'ac', 'sv', 'cv', 'spi', 'cpi'], rows: v.rows.map(r => [r.name, r.bac, r.pv, r.ev, r.ac, r.sv, r.cv, r.spi == null ? null : r2(r.spi), r.cpi == null ? null : r2(r.cpi)]) } : { ok: false, reason: v.reason, cols: [], rows: [] };
  }
  return { ok: false, reason: 'unknown', cols: [], rows: [] };
}
