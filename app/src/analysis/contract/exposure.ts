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
import { wasmContractExposure } from '../../engine/analysisWasmBridge.ts';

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
const DAY_MS = 86400000;
const r2 = (x: number): number => Math.round(x * 100) / 100;
const ROW_STATUSES: ReadonlyArray<ContractExposureRow['status']> = ['no forecast', 'on time', 'late', 'capped'];

function isoToEpochDay(iso: string): number {
  return Math.floor(Date.parse(iso + 'T00:00:00Z') / DAY_MS);
}

function packSortedEpochDays(list: string[] | null | undefined): Int32Array {
  if (!list || !list.length) return new Int32Array(0);
  const arr = new Int32Array(list.length);
  for (let i = 0; i < list.length; i++) arr[i] = isoToEpochDay(list[i]);
  arr.sort();
  let unique = 1;
  for (let i = 1; i < arr.length; i++) {
    if (arr[i] !== arr[unique - 1]) arr[unique++] = arr[i];
  }
  return unique === arr.length ? arr : arr.subarray(0, unique);
}

export function exposureFor({ milestones = [], forecast = {}, calendar }: { milestones?: ContractMilestoneInput[]; forecast?: Record<string, string | number>; calendar?: any } = {}): ContractExposureResult {
  const n = milestones.length;
  if (n > 0) {
    const statusCode = new Uint8Array(n);
    const modeCode = new Uint8Array(n);
    const dueVal = new Float64Array(n);
    const fcVal = new Float64Array(n);
    const rate = new Float64Array(n);
    const isWeek = new Uint8Array(n);
    const cap = new Float64Array(n);
    const grace = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      const m = milestones[i];
      if (m.status === 'draft') { statusCode[i] = 1; continue; }
      if (m.status === 'empty') { statusCode[i] = 2; continue; }
      statusCode[i] = 0;
      rate[i] = m.rate == null ? NaN : m.rate;
      isWeek[i] = m.unit === 'week' ? 1 : 0;
      cap[i] = m.cap == null ? NaN : m.cap;
      grace[i] = m.start && m.start > 0 ? m.start : 0;
      const at = m.due == null && m.dueWd == null ? null : forecast[m.id];
      if (at == null) {
        modeCode[i] = 0;
      } else if (typeof at === 'number') {
        modeCode[i] = 1;
        dueVal[i] = m.dueWd as number;
        fcVal[i] = at;
      } else {
        modeCode[i] = 2;
        dueVal[i] = isoToEpochDay(m.due as string);
        fcVal[i] = isoToEpochDay(at);
      }
    }

    const weekMask = new Uint8Array(7);
    const hasCalWeek = calendar && Array.isArray(calendar.week) && (calendar.week.some(Boolean) || (calendar.on || []).length > 0);
    if (hasCalWeek) {
      for (let d = 0; d < 7; d++) weekMask[d] = calendar.week[d] ? 1 : 0;
    } else {
      weekMask[0] = 1; weekMask[1] = 1; weekMask[2] = 1; weekMask[3] = 1; weekMask[4] = 1;
    }
    const offDays = hasCalWeek ? packSortedEpochDays(calendar.off) : new Int32Array(0);
    const onDays = hasCalWeek ? packSortedEpochDays(calendar.on) : new Int32Array(0);

    const w = wasmContractExposure(
      statusCode, modeCode, dueVal, fcVal, rate, isWeek, cap, grace, weekMask, offDays, onDays,
    );
    if (w) {
      const rows: ContractExposureRow[] = [];
      const drafts: Array<{ id: string; name?: string }> = [];
      for (let i = 0; i < n; i++) {
        const m = milestones[i];
        if (statusCode[i] === 1) { drafts.push({ id: m.id, name: m.name }); continue; }
        if (statusCode[i] === 2) continue;
        const off = 7 + i * 5;
        const at = m.due == null && m.dueWd == null ? null : forecast[m.id];
        const daysLate = Number.isNaN(w[off]) ? null : w[off];
        const ratePerWd = Number.isNaN(w[off + 1]) ? null : w[off + 1];
        const exposure = Number.isNaN(w[off + 2]) ? null : w[off + 2];
        const pctCap = Number.isNaN(w[off + 3]) ? null : w[off + 3];
        const stCode = w[off + 4] | 0;
        rows.push({
          id: m.id,
          name: m.name,
          due: m.due ?? m.dueWd ?? null,
          forecast: at ?? null,
          daysLate,
          rate: m.rate ?? null,
          unit: m.unit || 'day',
          ratePerWd,
          cap: m.cap != null ? m.cap : null,
          exposure,
          pctCap,
          status: ROW_STATUSES[stCode] || 'no forecast',
        });
      }
      return { rows, drafts, total: w[0] };
    }
  }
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
