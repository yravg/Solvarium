// XLG-224..227 earned rate and the forecast to the contract date (row 15, board 75). Pure; dates are ISO calendar days. The CD side reuses
// cdRules.js timeToCd (float = required - forecast finish, calendar days). Rust twin solvarium-xlg rates.rs.
//
// earnedVsPlanned(days, { planRate, planStart, total }) -> { rows: [{ date, dpr, qty, cum, planCum, earnedPct, prodMin, avg3, flag }],
//   earned, planned, earnedPct, completePct (of total, 1 decimal), rolling7 (mean of the last 7 report days, 1 decimal) }
//   planCum = planRate x (days from planStart + 1); earnedPct = round(cum / planCum x 100); avg3 = mean of the last 3 report days (from day 3).
// rateAlarm(rows, p10) -> { states: [per row: 'raised' | 'on' | 'cleared' | ''], events: [{ date, kind, avg3 }] }
//   raised the first day the 3-day average falls under the profile P10, cleared the first day after it is back at or above P10.
// forecastFinish({ remaining, dataDate, methods: [{ id, rate, basis, source }], plan: method id of the schedule rate, milestone: { id,
//   r14 (its date with the plan finish), required, start } }) -> { rows: [{ id, rate, basis, days = ceil(remaining / rate), finish = dataDate
//   + days (the morning the remaining work is done), vsPlan, milestone = r14 + vsPlan (day for day), margin = required - milestone, source }],
//   band: { from, to } (P90 and P10 rows) }
// weeklyReport(days, { from, to }) -> { joints, perDay (per calendar day of the week, 1 decimal), prodMin, perProdH (2 decimals), u }
// actualsToDraft(days, { total, remainingDays, target }) -> { target, actualStart (first day with quantity), pct, remainingDays, dprs }

import { r1, r2 } from './rateProfile.js';
import { daysBetween, timeToCd } from './cdRules.js';
import { addDays } from './fieldUtil.js';

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

export function earnedVsPlanned(days, { planRate, planStart, total }) {
  let cum = 0;
  const rows = days.map((d, i) => {
    cum += d.qty;
    const planCum = planRate * (daysBetween(planStart, d.date) + 1);
    return { date: d.date, dpr: d.dpr, qty: d.qty, cum, planCum, earnedPct: Math.floor(cum / planCum * 100 + 0.5), prodMin: d.prodMin, avg3: i >= 2 ? r1(mean(days.slice(i - 2, i + 1).map(x => x.qty))) : null, flag: d.flag };
  });
  const last = rows[rows.length - 1];
  return { rows, earned: last.cum, planned: last.planCum, earnedPct: last.earnedPct, completePct: r1(last.cum / total * 100), rolling7: r1(mean(days.slice(-7).map(x => x.qty))) };
}

export function rateAlarm(rows, p10) {
  let on = false;
  const events = [], states = rows.map(r => {
    if (r.avg3 == null) return '';
    if (!on && r.avg3 < p10) { on = true; events.push({ date: r.date, kind: 'raised', avg3: r.avg3 }); return 'raised'; }
    if (on && r.avg3 >= p10) { on = false; events.push({ date: r.date, kind: 'cleared', avg3: r.avg3 }); return 'cleared'; }
    return on ? 'on' : '';
  });
  return { states, events };
}

export function forecastFinish({ remaining, dataDate, methods, plan, milestone }) {
  for (const m of methods) if (!(m.rate > 0)) throw new Error(`${m.id}: a forecast needs a rate above 0`);
  const fin = (m) => { const days = Math.ceil(remaining / m.rate); return { days, finish: addDays(dataDate, days) }; };
  const p = methods.find(m => m.id === plan);
  if (!p) throw new Error('no plan method: ' + plan);
  const planFinish = fin(p).finish;
  const rows = methods.map(m => {
    const f = fin(m), vsPlan = daysBetween(planFinish, f.finish), ms = addDays(milestone.r14, vsPlan);
    return { id: m.id, rate: m.rate, basis: m.basis || null, days: f.days, finish: f.finish, vsPlan, milestone: ms, source: m.source };
  });
  const cd = timeToCd({ start: milestone.start, required: milestone.required, dataDate, forecasts: rows.map(r => ({ source: r.id, finish: r.milestone })) });
  rows.forEach((r, i) => { r.margin = cd.forecasts[i].float; });
  const at = (id) => rows.find(r => r.id === id);
  return { rows, band: at('p90') && at('p10') ? { from: at('p90').finish, to: at('p10').finish } : null };
}

export function weeklyReport(days, { from, to }) {
  const w = days.filter(d => d.date >= from && d.date <= to), n = daysBetween(from, to) + 1;
  const joints = w.reduce((s, d) => s + d.qty, 0), prodMin = w.reduce((s, d) => s + d.prodMin, 0);
  return { joints, perDay: r1(joints / n), prodMin, perProdH: prodMin ? r2(joints / (prodMin / 60)) : null, u: r2(prodMin / 60 / (24 * n)) };
}

export function actualsToDraft(days, { total, remainingDays, target }) {
  const first = days.find(d => d.qty > 0), done = days.reduce((s, d) => s + d.qty, 0);
  return { target, actualStart: first ? first.date : null, firstDpr: first ? first.dpr : null, done, pct: r1(done / total * 100), remainingDays, dprs: days.length };
}
