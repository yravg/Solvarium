// Funding schedule (PRD 8.2, RCS-004, RCS-015, CST-004): where the money in comes from, period by period, and the hook that hands it to the leveller.
// Pure. Inflows are the items fundingActs.fundingExpense returns ({ date, amount, comp | tranche }); periods are the buckets of finance.fundingVsExpense,
// so this schedule and the cash-flow report (cashFlowReport.js) always cut the same weeks / months.
//   source  the funding cost component (its code), or TRANCHE_SOURCE for a tranche that is not yet an activity
//   centre  the cost centre (F58) that holds the funding component; '' = none (a loose tranche, or a component outside every centre)
import { fundingVsExpense } from './finance.ts';
import { centreOfLine } from './costCentres.ts';
import { r2, validIso } from './ctx.js';

export const TRANCHE_SOURCE = 'TRANCHE';

export interface FundingInflowItem {
  date: string;
  amount: number | string;
  comp?: string;
  tranche?: string;
  at?: string;
  [key: string]: unknown;
}

export interface TaggedFundingItem extends FundingInflowItem {
  source: string;
  centre: string;
}

export interface FundingPeriodRow {
  key: string;
  end: string;
  label: string;
  total: number;
  cum: number;
  by: Record<string, number>;
  cumBy: Record<string, number>;
}

export interface FundingByPeriodResult {
  groups: string[];
  rows: FundingPeriodRow[];
  total: number;
  totalBy: Record<string, number>;
}

export interface FundingLimitPeriod {
  from: string;
  to: string;
  cap: number;
}

export interface FundingLimitModel {
  id: string;
  kind: 'funding';
  cumulative: true;
  periods: FundingLimitPeriod[];
}

/** Adds source and centre to the inflows. cost = F32 model, cmodel = F58 centres (may be empty). */
export function tagFunding(
  funding: FundingInflowItem[],
  cost: { components: Array<{ id: string; code: string }> },
  cmodel: { centres: Array<{ id: string; code: string; [key: string]: unknown }> },
): TaggedFundingItem[] {
  const code = new Map(cost.components.map(c => [c.id, c.code])), cen = new Map(cmodel.centres.map(c => [c.id, c.code]));
  return funding.map(f => ({ ...f, source: f.comp ? (code.get(f.comp) || f.comp) : TRANCHE_SOURCE, centre: f.comp ? (cen.get(centreOfLine(cmodel.centres, { comp: f.comp }) || '') || '') : '' }));
}

/**
 * Inflow per period grouped by `by` ('source' | 'centre'), with the running total of each group.
 * Returns { groups: sorted names, rows: [{ key, end, label, total, cum, by: { group: amount }, cumBy }], total, totalBy }.
 */
export function fundingByPeriod(items: TaggedFundingItem[], kind = 'week', by: 'source' | 'centre' | string = 'source'): FundingByPeriodResult {
  const g = (i: TaggedFundingItem): string => i[by === 'centre' ? 'centre' : 'source'] || '';
  const groups = [...new Set(items.map(g))].sort();
  const per = new Map<string, Map<string, number>>(
    groups.map(x => [x, new Map((fundingVsExpense(items.filter(i => g(i) === x), [], kind) as Array<{ key: string; funding: number }>).map(r => [r.key, r.funding]))]),
  );
  const cumBy: Record<string, number> = Object.fromEntries(groups.map(x => [x, 0]));
  const rows: FundingPeriodRow[] = (fundingVsExpense(items, [], kind) as Array<{ key: string; end: string; label: string; funding: number; fundCum: number }>).map(r => {
    const b: Record<string, number> = Object.fromEntries(groups.map(x => [x, per.get(x)!.get(r.key) || 0]));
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
export function fundingLimit(items: FundingInflowItem[], { id = 'FUND', fromIso, endIso }: { id?: string; fromIso?: string; endIso?: string } = {}): FundingLimitModel | null {
  if (!validIso(fromIso) || !validIso(endIso)) return null;
  const from = fromIso as string, end = endIso as string;
  const byDate = new Map<string, number>();
  for (const i of items) {
    if (!validIso(i.date) || !(+i.amount > 0)) continue;
    const d = i.date < from ? from : (i.at || i.date); if (d >= end) continue;
    byDate.set(d, (byDate.get(d) || 0) + +i.amount);
  }
  if (!byDate.size) return null;
  const dates = [...byDate.keys()].sort(), periods: FundingLimitPeriod[] = []; let cap = 0;
  if (dates[0] > from) periods.push({ from, to: dates[0], cap: 0 });
  dates.forEach((d, k) => { cap = r2(cap + byDate.get(d)!); periods.push({ from: d, to: dates[k + 1] || end, cap }); });
  return { id, kind: 'funding', cumulative: true, periods };
}
