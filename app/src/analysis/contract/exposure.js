// Contract tab (CT-03) · exposure: LD exposure per milestone, per update period, per scenario. Pure, no I/O.
// input : exposureFor({ milestones, forecast, calendar })
//   milestones: [{ id, name, due ('YYYY-MM-DD') | dueWd (day-grid working day), rate, unit:'day'|'week' (default 'day'), cap (amount | null = uncapped), start (grace wd, default 0), status:'referenced'|'draft'|'empty' }]
//   forecast  : { [id]: 'YYYY-MM-DD' (with due) | working-day number (with dueWd) }
//   calendar  : contract calendar { week, off, on } of forensics/eot.js (default Mon-Fri); used for ISO dates only.
// output: { rows:[{ id, name, daysLate (wd, >=0; null = no forecast), rate, unit, ratePerWd, cap, exposure (capped; null = no forecast or no rate), pctCap (0..100 | null), status:'on time'|'late'|'capped'|'no forecast' }],
//           drafts:[{ id, name }], total }
//   Draft and empty rows (no exhibit + clause + page, see costs.js ldRows) are left out of rows and total; drafts lists the draft ones.
// units : lateness is in WORKING days (LD / EoT), never the calendar days of NTP / CD (xlg). exposure in the LD currency.
// week  : shortcut: a per-week rate is charged pro rata per working day of a 5-day week (rate / 5), not per calendar day (rate / 7); upgrade when a form states its own pro-rata rule.
import { wdBetweenIso } from '../forensics/eot.js';
import { updateCycle } from '../../agent/update/periodUpdate.js';

const WD_PER_WEEK = 5;
const r2 = (x) => Math.round(x * 100) / 100;

export function exposureFor({ milestones = [], forecast = {}, calendar } = {}) {
  const rows = [], drafts = [];
  for (const m of milestones) {
    if (m.status === 'draft') { drafts.push({ id: m.id, name: m.name }); continue; }
    if (m.status === 'empty') continue;
    const at = forecast[m.id], ratePerWd = m.rate == null ? null : m.unit === 'week' ? m.rate / WD_PER_WEEK : m.rate;
    let late = null;
    if (at != null) {
      const gap = typeof at === 'number' ? at - m.dueWd : wdBetweenIso(m.due, at, calendar);
      late = Math.max(0, gap - (m.start > 0 ? m.start : 0));
    }
    const raw = late == null || ratePerWd == null ? null : late * ratePerWd, hasCap = m.cap != null;
    const exposure = raw == null ? null : r2(hasCap ? Math.min(raw, m.cap) : raw);
    rows.push({
      id: m.id, name: m.name, daysLate: late, rate: m.rate ?? null, unit: m.unit || 'day', ratePerWd, cap: hasCap ? m.cap : null, exposure,
      pctCap: exposure != null && hasCap && m.cap > 0 ? r2(exposure / m.cap * 100) : null,
      status: late == null ? 'no forecast' : late === 0 ? 'on time' : hasCap && raw >= m.cap ? 'capped' : 'late',
    });
  }
  return { rows, drafts, total: r2(rows.reduce((s, x) => s + (x.exposure || 0), 0)) };
}

/** Whole-works exposure after each update period: versions[0] is the baseline, finish.current of each later period (periodUpdate.js) is the forecast.
 *  shortcut: updateCycle reports the project finish only, so one milestone (the whole-works one) is priced per period; per-milestone periods need milestone activities in the cycle. `cycle` is injectable for tests. */
export const exposureByPeriod = (versions, milestone, calendar, cycle = updateCycle) =>
  cycle(versions).map((p) => ({ label: p.label, finish: p.finish.current, row: exposureFor({ milestones: [milestone], forecast: { [milestone.id]: p.finish.current }, calendar }).rows[0] }));

/** scenarios: [{ name, forecast }] priced against the same milestones. */
export const exposureByScenario = (scenarios, milestones, calendar) =>
  scenarios.map((s) => ({ name: s.name, ...exposureFor({ milestones, forecast: s.forecast, calendar }) }));
