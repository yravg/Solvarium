// Funding schedule (PRD 8.2, RCS-004, RCS-015, CST-004): where the money in comes from, period by period, and the hook that hands it to the leveller.
// Pure. Inflows are the items fundingActs.fundingExpense returns ({ date, amount, comp | tranche }); periods are the buckets of finance.fundingVsExpense,
// so this schedule and the cash-flow report (cashFlowReport.js) always cut the same weeks / months.
//   source  the funding cost component (its code), or TRANCHE_SOURCE for a tranche that is not yet an activity
//   centre  the cost centre (F58) that holds the funding component; '' = none (a loose tranche, or a component outside every centre)
import { fundingVsExpense } from './finance.js';
import { centreOfLine } from './costCentres.js';
import { r2, validIso } from './ctx.js';

export const TRANCHE_SOURCE = 'TRANCHE';

/** Adds source and centre to the inflows. cost = F32 model, cmodel = F58 centres (may be empty). */
export function tagFunding(funding, cost, cmodel) {
  const code = new Map(cost.components.map(c => [c.id, c.code])), cen = new Map(cmodel.centres.map(c => [c.id, c.code]));
  return funding.map(f => ({ ...f, source: f.comp ? (code.get(f.comp) || f.comp) : TRANCHE_SOURCE, centre: f.comp ? (cen.get(centreOfLine(cmodel.centres, { comp: f.comp })) || '') : '' }));
}

/**
 * Inflow per period grouped by `by` ('source' | 'centre'), with the running total of each group.
 * Returns { groups: sorted names, rows: [{ key, end, label, total, cum, by: { group: amount }, cumBy }], total, totalBy }.
 */
export function fundingByPeriod(items, kind = 'week', by = 'source') {
  const g = (i) => i[by === 'centre' ? 'centre' : 'source'] || '', groups = [...new Set(items.map(g))].sort();
  const per = new Map(groups.map(x => [x, new Map(fundingVsExpense(items.filter(i => g(i) === x), [], kind).map(r => [r.key, r.funding]))]));
  const cumBy = Object.fromEntries(groups.map(x => [x, 0]));
  const rows = fundingVsExpense(items, [], kind).map(r => {
    const b = Object.fromEntries(groups.map(x => [x, per.get(x).get(r.key) || 0]));
    for (const x of groups) cumBy[x] += b[x];
    return { key: r.key, end: r.end, label: r.label, total: r.funding, cum: r.fundCum, by: b, cumBy: { ...cumBy } };
  });
  return { groups, rows, total: rows.length ? rows[rows.length - 1].cum : 0, totalBy: { ...cumBy } };
}

/**
 * The funding schedule as an F18 funding limit (limitUse.normalizeLimits form, read by the Spider leveller as `cumulative`): the money available by a date is
 * everything received up to it, so each period [funding date, next funding date) carries the running total; before the first funding the cap is 0 (nothing may start
 * without money); funding dated before fromIso counts from fromIso; funding on or after endIso is dropped. Null when there is no usable funding or a date is invalid.
 * An inflow with `at` ('YYYY-MM-DDTHH:MM', limitUse.stampInflows) opens the money at that time, else at midnight of its date: the successor starts exactly on the funding instant, no earlier (R10).
 * ASSUMED (as RCS-015): an activity draws its whole cost at its start; Spider's probe COST02 shows the successor starting exactly on the funding date.
 */
export function fundingLimit(items, { id = 'FUND', fromIso, endIso } = {}) {
  if (!validIso(fromIso) || !validIso(endIso)) return null;
  const byDate = new Map();
  for (const i of items) {
    if (!validIso(i.date) || !(+i.amount > 0)) continue;
    const d = i.date < fromIso ? fromIso : (i.at || i.date); if (d >= endIso) continue;
    byDate.set(d, (byDate.get(d) || 0) + +i.amount);
  }
  if (!byDate.size) return null;
  const dates = [...byDate.keys()].sort(), periods = []; let cap = 0;
  if (dates[0] > fromIso) periods.push({ from: fromIso, to: dates[0], cap: 0 });
  dates.forEach((d, k) => { cap = r2(cap + byDate.get(d)); periods.push({ from: d, to: dates[k + 1] || endIso, cap }); });
  return { id, kind: 'funding', cumulative: true, periods };
}
