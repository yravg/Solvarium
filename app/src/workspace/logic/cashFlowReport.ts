// Cash-flow report (PRD 8.2, CST-004): funding against expense per period with the cumulative balance, the minimum balance, the first negative period,
// the shortfall, and the derived centre Cash Flow = Funding - Total Cost. Pure; the periods and the red-run logic are finance.fundingVsExpense / shortfallRuns.
//   balance    cumulative funding - cumulative expense (negative = expense is ahead of the money; Spider paints those weeks red)
//   shortfall  cumulative expense above cumulative funding in the period (0 when funded)
//   centre     cashFlow = funding - total cost; spider = the same centre in Spider's sign (cost positive, money in negative: Custo Total 51,690 + Financiamento -55,000 = -3,310)
import { fundingVsExpense, shortfallRuns } from './finance.ts';

export interface CashFlowPeriodRow {
  key: string;
  end: string;
  label: string;
  funding: number;
  expense: number;
  net: number;
  fundCum: number;
  expCum: number;
  balance: number;
  shortfall: number;
  short: boolean;
}

export interface CashFlowReportResult {
  kind: string;
  rows: CashFlowPeriodRow[];
  totals: { funding: number; expense: number; balance: number };
  minBalance: { value: number; key: string; label: string; end: string } | null;
  firstNegative: CashFlowPeriodRow | null;
  shortfall: { periods: number; peak: number; peakEnd: string | null; runs: unknown };
  centre: { funding: number; totalCost: number; cashFlow: number; spider: number };
}

export interface CashFlowWarning {
  kind: 'shortfall';
  end: string;
  label: string;
  peak: number;
  periods: number;
  limited: boolean;
}

export function cashFlowReport(funding: unknown, expense: unknown, kind = 'week'): CashFlowReportResult {
  const rows: CashFlowPeriodRow[] = (fundingVsExpense(funding, expense, kind) as Array<{ key: string; end: string; label: string; funding: number; expense: number; flowPeriod: number; fundCum: number; expCum: number; flowCum: number; short: boolean }>).map(r => ({ key: r.key, end: r.end, label: r.label, funding: r.funding, expense: r.expense, net: r.flowPeriod, fundCum: r.fundCum, expCum: r.expCum, balance: r.flowCum, shortfall: r.short ? r.expCum - r.fundCum : 0, short: r.short }));
  const low = rows.reduce<CashFlowPeriodRow | null>((m, r) => (m == null || r.balance < m.balance ? r : m), null);
  const peak = rows.reduce<CashFlowPeriodRow | null>((m, r) => (r.shortfall > (m ? m.shortfall : 0) ? r : m), null);
  const f = rows.reduce((s, r) => s + r.funding, 0), e = rows.reduce((s, r) => s + r.expense, 0);
  return {
    kind, rows,
    totals: { funding: f, expense: e, balance: f - e },
    minBalance: low ? { value: low.balance, key: low.key, label: low.label, end: low.end } : null,
    firstNegative: rows.find(r => r.short) || null,
    shortfall: { periods: rows.filter(r => r.short).length, peak: peak ? peak.shortfall : 0, peakEnd: peak ? peak.end : null, runs: shortfallRuns(rows) },
    centre: { funding: f, totalCost: e, cashFlow: f - e, spider: 0 - (f - e) },
  };
}

/** Rows for the export (reuses c06kit csvOf): header, one row per period with ISO period-end dates, and a total row (totals, final balance, peak shortfall). */
export function cashFlowRows(report: CashFlowReportResult, header: Array<string | number>, totalLabel = 'Total'): Array<Array<string | number>> {
  const t = report.totals;
  return [header, ...report.rows.map(r => [r.end, r.funding, r.expense, r.net, r.fundCum, r.expCum, r.balance, r.shortfall]),
    ...(report.rows.length ? [[totalLabel, t.funding, t.expense, t.balance, t.funding, t.expense, t.balance, report.shortfall.peak]] : [])];
}

/**
 * Warnings for the funding-constrained scheduling hook: one 'shortfall' entry while the expense runs ahead of the funding. `limited` says whether a funding limit
 * is already in force (the F64 cost-constrained schedule, or on the Spider profile an F18 funding limit): the warning stays, the screen words it differently.
 */
export function cashFlowWarnings(report: CashFlowReportResult, { limited = false }: { limited?: boolean } = {}): CashFlowWarning[] {
  const f = report.firstNegative;
  return f ? [{ kind: 'shortfall', end: f.end, label: f.label, peak: report.shortfall.peak, periods: report.shortfall.periods, limited }] : [];
}
