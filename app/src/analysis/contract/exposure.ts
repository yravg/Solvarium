// Contract tab (CT-03) · exposure: LD exposure per milestone, per update period, per scenario. Pure, no I/O.
// input : exposureFor({ milestones, forecast, calendar })
//   milestones: [{ id, name, due ('YYYY-MM-DD') | dueWd (day-grid working day), rate, unit:'day'|'week' (default 'day'), cap (amount | null = uncapped), start (grace wd, default 0), status:'referenced'|'draft'|'empty' }]
//   forecast  : { [id]: 'YYYY-MM-DD' (with due) | working-day number (with dueWd) }
//   calendar  : contract calendar { week, off, on } of forensics/eot.js (default Mon-Fri); used for ISO dates only.
// output: { rows:[{ id, name, due, forecast (as given), daysLate (wd, >=0; null = no forecast), rate, unit, ratePerWd, cap, exposure (capped; null = no forecast or no rate), pctCap (0..100 | null), status:'on time'|'late'|'capped'|'no forecast' }],
//           drafts:[{ id, name }], total }
//   Draft and empty rows (no exhibit + clause + page, see costs.js ldRows) are left out of rows and total; drafts lists the draft ones.
// units : lateness is in WORKING days (LD / EoT), never the calendar days of NTP / CD (xlg). exposure in the LD currency.
// week  : shortcut: a per-week rate is charged pro rata per working day of a 5-day week (rate / 5), not per calendar day (rate / 7); upgrade when a form states its own pro-rata rule.
import { wdBetweenIso } from '../forensics/eot.ts';
import { updateCycle } from '../../agent/update/periodUpdate.ts';
import { prep, finishIso, finishActivity } from '../forensics/rev.ts';

export interface ContractMilestoneInput {
  id: string;
  name?: string;
  due?: string | null;
  dueWd?: number | null;
  rate?: number | null;
  unit?: 'day' | 'week';
  cap?: number | null;
  start?: number;
  status?: 'referenced' | 'draft' | 'empty' | string;
  activityId?: string | null;
  whole?: boolean;
}

export interface ContractExposureRow {
  id: string;
  name?: string;
  due: string | number | null;
  forecast: string | number | null;
  daysLate: number | null;
  rate: number | null;
  unit: string;
  ratePerWd: number | null;
  cap: number | null;
  exposure: number | null;
  pctCap: number | null;
  status: 'on time' | 'late' | 'capped' | 'no forecast';
}

export interface ContractExposureResult {
  rows: ContractExposureRow[];
  drafts: Array<{ id: string; name?: string }>;
  total: number;
}

export interface ContractExposureSummary {
  total: number;
  capTotal: number;
  pctCapUsed: number | null;
  late: number;
  capped: number;
  drafts: number;
}

const WD_PER_WEEK = 5;
const r2 = (x: number): number => Math.round(x * 100) / 100;

export function exposureFor({ milestones = [], forecast = {}, calendar }: { milestones?: ContractMilestoneInput[]; forecast?: Record<string, string | number>; calendar?: any } = {}): ContractExposureResult {
  const rows: ContractExposureRow[] = [], drafts: Array<{ id: string; name?: string }> = [];
  for (const m of milestones) {
    if (m.status === 'draft') { drafts.push({ id: m.id, name: m.name }); continue; }
    if (m.status === 'empty') continue;
    const at = m.due == null && m.dueWd == null ? null : forecast[m.id], ratePerWd = m.rate == null ? null : m.unit === 'week' ? m.rate / WD_PER_WEEK : m.rate;
    let late: number | null = null;
    if (at != null) {
      const gap = typeof at === 'number' ? at - (m.dueWd as number) : wdBetweenIso(m.due, at, calendar);
      late = Math.max(0, gap - (m.start && m.start > 0 ? m.start : 0));
    }
    const raw = late == null || ratePerWd == null ? null : late * ratePerWd, hasCap = m.cap != null;
    const exposure = raw == null ? null : r2(hasCap ? Math.min(raw, m.cap as number) : raw);
    rows.push({
      id: m.id, name: m.name, due: m.due ?? m.dueWd ?? null, forecast: at ?? null, daysLate: late, rate: m.rate ?? null, unit: m.unit || 'day', ratePerWd, cap: hasCap ? (m.cap as number) : null, exposure,
      pctCap: exposure != null && hasCap && (m.cap as number) > 0 ? r2(exposure / (m.cap as number) * 100) : null,
      status: late == null ? 'no forecast' : late === 0 ? 'on time' : hasCap && (raw as number) >= (m.cap as number) ? 'capped' : 'late',
    });
  }
  return { rows, drafts, total: r2(rows.reduce((s, x) => s + (x.exposure || 0), 0)) };
}

/** Exposure after each update period (versions[0] is the baseline; periodUpdate.js gives the project finish of each later one).
 *  Forecast per milestone: `whole` = the project finish of that period; `activityId` = that activity's finish in that period's version (finishOf);
 *  any other milestone is not priced ('no forecast'). `cycle` and `finishOf` are injectable for tests.
 *  → [{ label, finish, rows, drafts, total }] */
const actFinish = (): ((v: any, id: string) => string | null) => {
  const solved = new Map<any, any>();
  return (v, id) => { if (!solved.has(v)) solved.set(v, prep(v)); const r = solved.get(v); return r.byId.has(id) ? finishIso(r, id) : null; };
};
/** Forecast dates of one solved schedule (prep() of a version or scenario): whole -> project finish, activityId -> that activity's finish. */
export function forecastOf(solved: any, milestones: ContractMilestoneInput[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const m of milestones) {
    const id = m.whole ? finishActivity(solved) : m.activityId;
    if (id && solved.byId.has(id)) out[m.id] = finishIso(solved, id);
  }
  return out;
}

export function exposureByPeriod(versions: any[], milestones: ContractMilestoneInput | ContractMilestoneInput[], calendar?: any, cycle: typeof updateCycle = updateCycle, finishOf: (v: any, id: string) => string | null = actFinish()): Array<ContractExposureResult & { label: string; finish: string }> {
  const ms: ContractMilestoneInput[] = ([] as ContractMilestoneInput[]).concat(milestones), later = versions.slice(1);
  return cycle(versions).map((p: any, i: number) => {
    const forecast: Record<string, string> = {};
    for (const m of ms) { const f = m.whole ? p.finish.current : m.activityId ? finishOf(later[i], m.activityId) : null; if (f != null) forecast[m.id] = f; }
    return { label: p.label, finish: p.finish.current, ...exposureFor({ milestones: ms, forecast, calendar }) };
  });
}

/** scenarios: [{ name, forecast }] priced against the same milestones. */
export const exposureByScenario = (scenarios: Array<{ name: string; forecast: Record<string, string | number> }>, milestones: ContractMilestoneInput[], calendar?: any): Array<ContractExposureResult & { name: string }> =>
  scenarios.map((s) => ({ name: s.name, ...exposureFor({ milestones, forecast: s.forecast, calendar }) }));

/** The figures of the KPI band for one exposureFor result. pctCapUsed = exposure of the capped rows / their caps (null when none is capped). */
export function exposureSummary(res: ContractExposureResult): ContractExposureSummary {
  const capped = res.rows.filter((r) => r.cap != null), capTotal = capped.reduce((s, r) => s + (r.cap || 0), 0);
  return {
    total: res.total, capTotal, pctCapUsed: capTotal > 0 ? Math.round(capped.reduce((s, r) => s + (r.exposure || 0), 0) / capTotal * 1000) / 10 : null,
    late: res.rows.filter((r) => (r.daysLate || 0) > 0).length, capped: res.rows.filter((r) => r.status === 'capped').length, drafts: res.drafts.length,
  };
}

/** milestoneView rows (view.js) -> exposureFor milestones; `wholeId` = the whole-works row (costs.js wholeKey). */
export const toExposureMilestones = (view: any[], wholeId: string): ContractMilestoneInput[] => view.map((v) => ({
  id: v.id, name: v.name, due: v.ldDate, rate: v.rate, unit: v.rateUnit, cap: v.cap, start: v.start, status: v.ldStatus, activityId: v.activityId, whole: v.id === wholeId,
}));
