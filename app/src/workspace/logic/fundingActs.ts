// Funding as activities (SP-08-08): "funding is an activity (often a milestone) carrying a negative-cost component on a NET date".
// linkTranches turns funding tranches into zero-duration milestones with a Start-No-Earlier-Than constraint on the NET date and puts one
// cost entry on each (component FND, a funding component: money in, so its cost is negative). They are ordinary activities: movable, deletable.
// The three records (project, F32 cost model, F64 funding model) change together so one api.commit is one Undo step.
import { addComponent, addEntry, removeEntry } from './costModel.js';
import { updateTranche } from './finance.ts';
import { isoToDay } from './ctx.js';

export const FUNDING_COMP = 'FND';

export interface FundingActivity {
  id: string;
  name: string;
  dur: number;
  preds: Array<{ id: string; [key: string]: unknown }>;
  req?: Record<string, unknown>;
  crash?: unknown;
  cal?: unknown;
  wbs?: string;
  cstr?: { type: string; day: number };
  [key: string]: unknown;
}

export interface FundingProject {
  activities: FundingActivity[];
  defaultCal?: unknown;
  [key: string]: unknown;
}

export interface FundingCostComponent {
  id: string;
  code: string;
  funding?: boolean;
  [key: string]: unknown;
}

export interface FundingCostEntry {
  id: string;
  kind: string;
  obj: string;
  [key: string]: unknown;
}

export interface FundingCostModel {
  components: FundingCostComponent[];
  entries: FundingCostEntry[];
  [key: string]: unknown;
}

export interface FundingTranche {
  id: string;
  name?: string;
  date: string;
  amount: number | string;
  act?: string | null;
  [key: string]: unknown;
}

export interface FundingModel {
  tranches: FundingTranche[];
  [key: string]: unknown;
}

export interface LinkedTranchePair {
  tranche: string;
  act: string;
}

export interface FundingFlowItem {
  date: string;
  amount: number;
  tranche?: string;
  comp?: string;
  act?: string;
}

const uniq = (project: FundingProject, base: string, used: string[]): string => {
  let k = 1;
  const ids = new Set([...project.activities.map(a => a.id), ...used]);
  let id: string;
  do { id = base + k++; } while (ids.has(id));
  return id;
};

/** Tranches without an activity become milestones. Returns { project, cost, fund, added: [{ tranche, act }] }. */
export function linkTranches<P extends FundingProject, C extends FundingCostModel, F extends FundingModel>(
  project: P,
  cost: C,
  fund: F,
  startIso: string,
  phaseName = 'Funding',
): { project: P; cost: C; fund: F; added: LinkedTranchePair[] } {
  let c: C = cost, f: F = fund, p: P = project;
  const added: LinkedTranchePair[] = [], used: string[] = [];
  let comp = c.components.find(x => x.code === FUNDING_COMP);
  if (!comp) {
    const r = addComponent(c, { code: FUNDING_COMP, name: 'Funding (money in)', basis: 'fixed', unitCost: 1, funding: true, sched: false, risk: false }) as { model: C; id: string };
    c = r.model;
    comp = c.components.find(x => x.id === r.id);
  }
  const cal = project.defaultCal;
  for (const tr of f.tranches) {
    if (tr.act) continue;
    const id = uniq(p, 'FUND', used); used.push(id);
    const day = Math.max(0, isoToDay(startIso, tr.date));
    p = { ...p, activities: [...p.activities, { id, name: tr.name || 'Funding', dur: 0, preds: [], req: {}, crash: null, cal, wbs: phaseName, cstr: { type: 'SNET', day } }] };
    const e = addEntry(c, { comp: comp!.id, kind: 'activity', obj: id, fix: -Math.abs(+tr.amount) }) as { model: C };
    c = e.model;
    f = (updateTranche(f, tr.id, { act: id }) as { model: F }).model;
    added.push({ tranche: tr.id, act: id });
  }
  return { project: p, cost: c, fund: f, added };
}

/** Remove a linked tranche: its milestone, its cost entry and the row. */
export function unlinkTranche<P extends FundingProject, C extends FundingCostModel, F extends FundingModel>(
  project: P,
  cost: C,
  fund: F,
  trancheId: string,
): { project: P; cost: C; fund: F } {
  const tr = fund.tranches.find(x => x.id === trancheId); if (!tr) return { project, cost, fund };
  let c: C = cost, p: P = project;
  if (tr.act) {
    p = { ...p, activities: p.activities.filter(a => a.id !== tr.act).map(a => (a.preds.some(q => q.id === tr.act) ? { ...a, preds: a.preds.filter(q => q.id !== tr.act) } : a)) };
    for (const e of c.entries.filter(x => x.kind === 'activity' && x.obj === tr.act)) c = removeEntry(c, e.id) as C;
  }
  return { project: p, cost: c, fund: { ...fund, tranches: fund.tranches.filter(x => x.id !== trancheId) } };
}

/** Funding and expense as dated amounts from a cost calculation: funding = unlinked tranches (tranche id) + the money-in lines of funding components (comp id), so the schedule can say where each inflow came from; with anyNegative (the Spider funding hook, F18 "From funding schedule") money in is the negative line of any component, not only of funding components (Spider: a negative cost is income and its probe files hold the funding on the same component as the costs; ASSUMED for a credit line of an ordinary component); expense = the positive lines of the other components. */
export function fundingExpense(
  calc: { lines: Array<{ comp: string; act?: string; daily: Array<[number, number]> }> },
  cost: FundingCostModel,
  fund: FundingModel,
  dayToIso: (startIso: string, day: number) => string,
  startIso: string,
  anyNegative = false,
): { funding: FundingFlowItem[]; expense: FundingFlowItem[] } {
  const fundIds = new Set(cost.components.filter(c => c.funding).map(c => c.id));
  const funding: FundingFlowItem[] = fund.tranches.filter(t => !t.act).map(t => ({ date: t.date, amount: +t.amount, tranche: t.id }));
  const expense: FundingFlowItem[] = [];
  for (const ln of calc.lines) {
    for (const [t, v] of ln.daily) {
      if (v < 0) { if (anyNegative || fundIds.has(ln.comp)) funding.push({ date: dayToIso(startIso, t), amount: -v, comp: ln.comp, act: ln.act }); } else if (v > 0 && !fundIds.has(ln.comp)) expense.push({ date: dayToIso(startIso, t), amount: v });
    }
  }
  return { funding, expense };
}
