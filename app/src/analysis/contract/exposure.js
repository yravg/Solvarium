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
import { wdBetweenIso } from '../forensics/eot.js';
import { updateCycle } from '../../agent/update/periodUpdate.js';
import { prep, finishIso, finishActivity } from '../forensics/rev.js';

const WD_PER_WEEK = 5;
const r2 = (x) => Math.round(x * 100) / 100;

export function exposureFor({ milestones = [], forecast = {}, calendar } = {}) {
  const rows = [], drafts = [];
  for (const m of milestones) {
    if (m.status === 'draft') { drafts.push({ id: m.id, name: m.name }); continue; }
    if (m.status === 'empty') continue;
    const at = m.due == null && m.dueWd == null ? null : forecast[m.id], ratePerWd = m.rate == null ? null : m.unit === 'week' ? m.rate / WD_PER_WEEK : m.rate;
    let late = null;
    if (at != null) {
      const gap = typeof at === 'number' ? at - m.dueWd : wdBetweenIso(m.due, at, calendar);
      late = Math.max(0, gap - (m.start > 0 ? m.start : 0));
    }
    const raw = late == null || ratePerWd == null ? null : late * ratePerWd, hasCap = m.cap != null;
    const exposure = raw == null ? null : r2(hasCap ? Math.min(raw, m.cap) : raw);
    rows.push({
      id: m.id, name: m.name, due: m.due ?? m.dueWd ?? null, forecast: at ?? null, daysLate: late, rate: m.rate ?? null, unit: m.unit || 'day', ratePerWd, cap: hasCap ? m.cap : null, exposure,
      pctCap: exposure != null && hasCap && m.cap > 0 ? r2(exposure / m.cap * 100) : null,
      status: late == null ? 'no forecast' : late === 0 ? 'on time' : hasCap && raw >= m.cap ? 'capped' : 'late',
    });
  }
  return { rows, drafts, total: r2(rows.reduce((s, x) => s + (x.exposure || 0), 0)) };
}

/** Exposure after each update period (versions[0] is the baseline; periodUpdate.js gives the project finish of each later one).
 *  Forecast per milestone: `whole` = the project finish of that period; `activityId` = that activity's finish in that period's version (finishOf);
 *  any other milestone is not priced ('no forecast'). `cycle` and `finishOf` are injectable for tests.
 *  → [{ label, finish, rows, drafts, total }] */
const actFinish = () => {
  const solved = new Map();
  return (v, id) => { if (!solved.has(v)) solved.set(v, prep(v)); const r = solved.get(v); return r.byId.has(id) ? finishIso(r, id) : null; };
};
/** Forecast dates of one solved schedule (prep() of a version or scenario): whole -> project finish, activityId -> that activity's finish. */
export function forecastOf(solved, milestones) {
  const out = {};
  for (const m of milestones) {
    const id = m.whole ? finishActivity(solved) : m.activityId;
    if (id && solved.byId.has(id)) out[m.id] = finishIso(solved, id);
  }
  return out;
}

export function exposureByPeriod(versions, milestones, calendar, cycle = updateCycle, finishOf = actFinish()) {
  const ms = [].concat(milestones), later = versions.slice(1);
  return cycle(versions).map((p, i) => {
    const forecast = {};
    for (const m of ms) { const f = m.whole ? p.finish.current : m.activityId ? finishOf(later[i], m.activityId) : null; if (f != null) forecast[m.id] = f; }
    return { label: p.label, finish: p.finish.current, ...exposureFor({ milestones: ms, forecast, calendar }) };
  });
}

/** scenarios: [{ name, forecast }] priced against the same milestones. */
export const exposureByScenario = (scenarios, milestones, calendar) =>
  scenarios.map((s) => ({ name: s.name, ...exposureFor({ milestones, forecast: s.forecast, calendar }) }));

/** The figures of the KPI band for one exposureFor result. pctCapUsed = exposure of the capped rows / their caps (null when none is capped). */
export function exposureSummary(res) {
  const capped = res.rows.filter((r) => r.cap != null), capTotal = capped.reduce((s, r) => s + r.cap, 0);
  return {
    total: res.total, capTotal, pctCapUsed: capTotal > 0 ? Math.round(capped.reduce((s, r) => s + (r.exposure || 0), 0) / capTotal * 1000) / 10 : null,
    late: res.rows.filter((r) => r.daysLate > 0).length, capped: res.rows.filter((r) => r.status === 'capped').length, drafts: res.drafts.length,
  };
}

/** milestoneView rows (view.js) -> exposureFor milestones; `wholeId` = the whole-works row (costs.js wholeKey). */
export const toExposureMilestones = (view, wholeId) => view.map((v) => ({
  id: v.id, name: v.name, due: v.ldDate, rate: v.rate, unit: v.rateUnit, cap: v.cap, start: v.start, status: v.ldStatus, activityId: v.activityId, whole: v.id === wholeId,
}));
