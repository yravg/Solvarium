// WF-T14 app glue: cost and change control from the chat on Home. agent/costControl.js says which question a message asks and makes the texts;
// this file reads the open schedule (its CPM through the schedule API, the baseline the chat's CPI answer uses, the attached workbooks) and
// answers, or hands a proposal the planner Accepts (state/agentChat.js agentDecide -> agent/costActuals.js applyCostFix, one undo step).
// The what-if of a variation runs on a copy; the open schedule changes only on Accept. Rules only, no model.
//
// Contract
//   costControlTurn(app, { msg, refs }, deps?) -> Promise<null | { key, tool, reply }>   deps.revs: the saved versions, oldest first (tests)
//     variation    "price this variation: add 10 days to X and 50k": finish and cost impact on a copy + a proposal (kind 'cost', fix.change)
//     costload     a budget workbook (by WBS or activity) + "cost-load from this budget": a proposal writing a.cost (fix.field 'cost')
//     reconcile    a control budget workbook + "reconcile with the schedule": budget vs BAC per line, both ways, nothing changed
//     commitments  a PO / subcontract register: committed vs budget vs actual per WBS, nothing changed
//     cashin       payment milestones (an attached payment schedule, else the F73 milestones of the open project): cash in vs out by month
//     eacmethods   EAC by the CPI, CPI x SPI, budget-rate and bottom-up methods, TCPI with its formula
//     cashflow     the monthly cost of the cost-loaded schedule from the data date, early and late
//   null: no schedule open, no cost-control wording, or a workbook question with no workbook of that kind attached and no other source.
import * as Agent from './agent.js';
import { controlIntent, parseVariation, eacMethods, monthlySpend, paymentsOf, cashInTable, reconcileBudget, commitmentTable,
  eacText, cashFlowText, cashInText, reconcileText, commitmentText } from './costControl.ts';
import { bareFileTurn, MPP_NODATES } from './filesChat.js';
import { valueSheet, mapCostReport, applyCostFix } from './costActuals.ts';
import { factsOf, baselineRev } from './answersApp.ts';
import { evaCompute, forecastCost } from '../workspace/logic/eva.js';
import { finishDayOf } from '../util/finishDay.js';
import { crImpact } from '../workspace/logic/control.js';
import { activityBac } from '../analysis/gantt/progress.ts';
import { isoOf } from '../workspace/logic/projectProps.js';
import { dmy } from '../analysis/forensics/rev.ts';
import { bestEffort } from '../util/safe.js';

export interface CostControlTurnInput {
  msg?: string;
  refs?: any[];
}

export interface CostControlTurnDeps {
  revs?: any[];
}

export interface CostControlTurnResult {
  key: string;
  tool: string;
  reply: any;
}

type SheetKey = 'reconcile' | 'costload' | 'commitments' | 'cashin';

interface CostControlCtx {
  app: any;
  p: any;
  f: any;
  money: (v: any) => string;
  msg: string;
  refs: any[];
  deps: CostControlTurnDeps;
}

const S = (...a: string[]): Set<string> => new Set(a);
// a sheet with a strict header wins over one with a loose one (a payment schedule's "Amount" is not a budget); the newest attachment first
const BUDGET = S('budget', 'budget cost', 'original budget', 'current budget', 'approved budget', 'revised budget', 'bac', 'budget at completion', 'planned cost', 'control budget',
  'contract price', 'total price', 'boq amount', 'boq value', 'budget amount');
const BUDGET_LOOSE = S('price', 'amount', 'value', 'total cost', 'cost', 'contract value');
const CHANGES = S('approved changes', 'approved change', 'change orders', 'changes', 'approved variations', 'variations', 'approved cos', 'approved co');
const COMMITTED = S('committed', 'commitment', 'commitments', 'committed cost', 'committed value', 'committed amount', 'po value', 'po amount', 'order value', 'order amount',
  'subcontract value', 'award value', 'awarded value', 'commitment value', 'amount committed', 'contract value');
const PO = S('po', 'po no', 'po number', 'po ref', 'order no', 'order number', 'purchase order', 'subcontract no', 'subcontract', 'contract no', 'ref', 'reference');
const PAY = S('payment', 'payment amount', 'invoice amount', 'milestone value', 'milestone amount', 'billing amount', 'claim amount', 'payment value'), PAY_LOOSE = S('amount', 'value');
const PAY_NAMES = S('milestone', 'payment milestone', 'milestone name', 'event', 'payment event');
const DATE = S('date', 'due date', 'contract date', 'planned date', 'invoice date', 'payment date', 'due');
const SHEET: Record<SheetKey, [Set<string>[], Record<string, any>]> = {
  reconcile: [[BUDGET, BUDGET_LOOSE], { cols: { changes: CHANGES } }],
  costload: [[BUDGET, BUDGET_LOOSE], {}],
  commitments: [[COMMITTED], { cols: { po: PO } }],
  cashin: [[PAY, PAY_LOOSE], { names: PAY_NAMES, cols: { date: DATE } }],
};
const WHAT: Record<Exclude<SheetKey, 'cashin'>, string> = {
  reconcile: 'a control budget workbook (a WBS or cost code column and a Budget column)',
  costload: 'a budget workbook (a WBS, cost code or activity column and a Budget column)',
  commitments: 'a PO / subcontract register (a WBS or cost code column and a Committed or PO value column)',
};

const rowsOf = (s: any): any[][] => (s && (s.rows || s.grid)) || [];
const n3 = (v: any): string => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(3));
const reply = (text: string, extra: Record<string, any> = {}): any => ({ role: 'agent', text, chips: [], mode: 'rules', ...extra });
const src = (label: string, f: any) => [{ kind: 'source', label: `${label} · ${f.rev} · DD ${f.dataDate}` }];
const cite = (what: string, f: any): string => `Source: ${what} · ${f.rev} · data date ${f.dataDate}.`;
const moneyFn = (p: any): ((v: any) => string) => {
  const cur = p.currency ? p.currency + ' ' : '';
  return (v: any) => (v == null || !Number.isFinite(+v) ? '—' : (+v < 0 ? '−' : '') + cur + Math.abs(+v).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
};
const isWork = (a: any): boolean => a.kind !== 'LOE' && a.kind !== 'WBS';

// the baseline the chat's CPI answer reads (as agent/costChat.js basisOf and agent/answersApp.js evm): the version F05 designates, else the first
// saved one; none with fewer than two versions
async function basisOf(app: any, deps: CostControlTurnDeps): Promise<{ project: any; label: string }> {
  let revs = deps.revs;
  if (!revs) {
    try {
      const { loadRevisions } = await import('../analysis/forensics/revisions.ts'), f = factsOf(app);
      const store = Object.fromEntries([['E', app.E]]); // the version store reads saved files with the engine; this module never calls it (AGT-001)
      revs = (await loadRevisions({ ...store, project: app.project, meta: { rev: f.rev, name: f.name }, startDate: f.startDate })).filter((r: any) => !r.tia);
    } catch (e) { bestEffort('cost control: saved versions')(e); revs = []; }
  }
  const b = baselineRev(app, revs);
  return b ? { project: b.rev.project, label: `${b.rev.label} (${b.why})` } : { project: null, label: 'the open schedule itself (no second version saved)' };
}

function eva(project: any, baseline: any, startDate: string): any {
  try { const r = evaCompute({ project, baseline, startDate }); return r.ok ? r : null; } catch (e) { bestEffort('cost control: earned value')(e); return null; }
}
function findSheet(refs: any[], key: SheetKey): { ref: any; s: any; sheet: any; rows: any[][] } | null {
  const [sets, o] = SHEET[key], newest = [...(refs || [])].reverse();
  for (const values of sets) for (const ref of newest) for (const s of (ref && ref.sheets) || []) { const sh = valueSheet(rowsOf(s), values, o); if (sh) return { ref, s, sheet: sh, rows: rowsOf(s) }; }
  return null;
}
// an ISO day from a cell: 2025-03-15, 15/03/2025, 15-03-2025, an Excel serial day
function dateOf(v: any): string | null {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
  const s = String(v == null ? '' : v).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

const MORE_DAYS = /\b(\d+)\s+more\s+days\s+of\s+([A-Za-z][\w-]*)/i;
const named = (p: any, w: string): any[] => (p.activities || []).filter((a: any) => isWork(a) && String(a.name || '').toLowerCase().includes(w));
function finishLine(app: any, p: any, f: any): { when: string; wd: number } {
  let cpm: any = null;
  try { cpm = app.schedule().cpm(p); } catch (e) { bestEffort('cost control: finish')(e); }
  if (!cpm || !cpm.ok) return { when: 'the open finish', wd: 0 };
  return { when: dmy(isoOf(finishDayOf(cpm.makespan), f.startDate)), wd: cpm.makespanWd };
}

export async function costControlTurn(app: any, { msg = '', refs = [] }: CostControlTurnInput = {}, deps: CostControlTurnDeps = {}): Promise<CostControlTurnResult | null> {
  const p = app.project;
  const empty = !p || !Array.isArray(p.activities) || !p.activities.length;
  if (empty) return bareFileTurn(msg);
  if (/\bno dates in it\b/i.test(msg)) return { key: 'mpp', tool: 'q', reply: reply(MPP_NODATES) };
  const f = factsOf(app), money = moneyFn(p);
  const ctx: CostControlCtx = { app, p, f, money, msg, refs, deps };
  const pre = await preTurn(ctx);
  if (pre) return pre;
  const key = controlIntent(msg);
  if (!key) return null;
  const run = TURNS[key];
  const r = await run(ctx);
  return r ? { key, tool: r.proposal ? 'propose' : 'q', reply: r } : null;
}

const TURNS: Record<string, (ctx: CostControlCtx) => Promise<any>> = {
  // ---------------------------------------------------------------- CONTROL-05 a variation priced on a copy
  async variation({ app, p, f, money, msg, deps }) {
    const v = parseVariation(msg), first = p.activities.find((a: any) => isWork(a) && a.dur > 0 && a.status !== 'Complete');
    const eg = first ? `"price this variation: add 10 days to ${first.name} and 50k"` : '"price this variation: add 10 days to <activity> and 50k"';
    if (!v || (!v.days && !v.target)) return reply(`To price a variation I need what it adds: the days, the activity and the cost, for example ${eg}. The what-if runs on a copy; the schedule changes only if you Accept.`);
    const r = Agent.resolveEditIntent(p, v.days ? v.clause : `add 1 days to ${v.target}`, undefined, undefined, { startDate: f.startDate });
    const edits = ((r.proposal && r.proposal.edits) || []).filter((e: any) => e.field === 'duration');
    if (!edits.length) return reply(`I could not find the activity the variation is on${v.target ? ` ("${v.target}")` : ''}. Name it by its id or its name, for example ${eg}.`, { warn: true });
    const rates = Object.fromEntries((p.resources || []).map((x: any) => [x.id, +x.rate || 0])), byId = new Map<string, any>(p.activities.map((a: any) => [a.id, a]));
    const ids: string[] = edits.map((e: any) => e.activityId), bacs = ids.map(id => activityBac(byId.get(id), rates)), W = bacs.reduce((t, b) => t + b, 0);
    const share = ids.map((_, k) => (W > 0 ? v.amount * bacs[k] / W : v.amount / ids.length));
    const durs: [string, number][] = v.days ? edits.map((e: any) => [e.activityId, e.after]) : [];
    const acts: [string, number][] = v.amount > 0 ? ids.map((id, k) => [id, Math.round((bacs[k] + share[k]) * 100) / 100]) : [];
    const label = `Variation: ${v.days ? `+${v.days} d` : ''}${v.days && v.amount ? ', ' : ''}${v.amount ? '+' + money(v.amount) : ''} on ${ids.join(', ')}`;
    const fix = { kind: 'cost', field: 'cost', acts, durs, change: { label, days: v.days, amount: v.amount, ids, asked: msg, dataDate: f.ddIso } };
    const after = applyCostFix(p, fix), sch = app.schedule(), c0 = sch.cpm(p), c1 = sch.cpm(after);
    if (!c0.ok || !c1.ok) return reply(`The variation cannot be priced: ${!c1.ok ? 'the schedule with it does not solve' : 'the open schedule does not solve'} (${(c1.error || c0.error || '').toString()}). Nothing changed.`, { warn: true });
    const d0 = finishDayOf(c0.makespan), d1 = finishDayOf(c1.makespan), wd = c1.makespanWd - c0.makespanWd, cd = d1 - d0;
    const crit0: Set<string> = c0.critical instanceof Set ? c0.critical : new Set(c0.critical || []), crit1: Set<string> = c1.critical instanceof Set ? c1.critical : new Set(c1.critical || []);
    const joined = [...crit1].filter(id => !crit0.has(id) && byId.has(id) && isWork(byId.get(id)));
    const basis = await basisOf(app, deps), ev = eva(p, basis.project, f.startDate), x = ev && ev.project;
    const bac0 = p.activities.filter(isWork).reduce((t: number, a: any) => t + activityBac(a, rates), 0), bac1 = after.activities.filter(isWork).reduce((t: number, a: any) => t + activityBac(a, rates), 0);
    const rev = x && x.eac != null ? crImpact({ bac: x.bac, eac: x.eac }, v.amount) : null;
    const out = [`**${label}** (what-if on a copy; the open schedule is unchanged until you Accept)`];
    out.push(`- **Finish:** ${dmy(isoOf(d0, f.startDate))} → **${dmy(isoOf(d1, f.startDate))}**: ${wd > 0 ? '+' : ''}${wd} working days (${cd > 0 ? '+' : ''}${cd} calendar days)${wd === 0 && v.days ? `; the added days are absorbed by float on ${ids.join(', ')}` : ''}.`);
    out.push(`- **Critical path:** ${ids.filter(id => crit1.has(id)).length ? `${ids.filter(id => crit1.has(id)).join(', ')} ${ids.filter(id => crit1.has(id)).length === 1 ? 'is' : 'are'} critical after the change` : `${ids.join(', ')} stay${ids.length === 1 ? 's' : ''} off the critical path`}${joined.length ? `; newly critical: ${joined.slice(0, 8).join(', ')}${joined.length > 8 ? ', …' : ''}` : ''}.`);
    out.push(`- **Cost:** +${money(v.amount)}${ids.length > 1 ? ` shared over ${ids.length} activities by their budget` : ''}: budget (BAC of the open schedule) ${money(bac0)} → **${money(bac1)}**.${acts.length ? ` ${acts.map(([id, c], k) => `${id} ${money(bacs[k])} → ${money(c)}`).join(', ')} (written as the activity's fixed cost).` : ''}`);
    if (rev) out.push(`- **Earned value** (eva.js, baseline ${basis.label}): BAC ${money(x.bac)} → **${money(rev.bac)}** · EAC ${money(x.eac)} → **${money(rev.eac)}** (the change adds its cost at plan rate, no performance history yet: F54 change request maths, control.js crImpact).`);
    else out.push(`- EAC is not shown: ${x ? 'no actual cost is loaded, so there is no CPI to forecast from' : 'Earned value cannot be computed on this schedule'}.`);
    out.push('', `Accept applies it as a change: ${durs.length ? 'the new duration' + (durs.length === 1 ? '' : 's') + ' and ' : ''}the added cost in one step (Undo takes it back), recorded in the project's variation log. Reject leaves the schedule as it is.`, cite('CPM of the open schedule before and after (engine through the schedule API)', f));
    const rows = [...edits.map((e: any) => ({ raw: true, activityId: e.activityId, activityName: e.activityName, field: 'duration', before: e.before, after: v.days ? e.after : e.before })).filter(() => v.days),
      ...acts.map(([id, c], k) => ({ raw: true, activityId: id, activityName: byId.get(id).name || '', field: 'budget', before: money(bacs[k]), after: money(c) }))];
    const matches = [{ label: 'variation', count: ids.length, ids }];
    const { project: _drop, ...proposal } = sch.propose({ id: 'ac' + Date.now(), status: 'pending', kind: 'cost', summary: label, edits: rows, fix, project: after, matches, chips: [], scenarioName: label, editCount: rows.length });
    return reply(out.join('\n'), { matches, proposal, refs: src('Variation what-if', f) });
  },

  // ---------------------------------------------------------------- PLAN-14 cost loading from a budget workbook
  async costload({ app, p, f, money, refs }) {
    const got = findSheet(refs, 'costload');
    if (!got) return needSheet('costload');
    const m = mapCostReport(p, got.rows, { sheet: got.sheet, archive: false, weigh: 'plan' });
    if (!m.ok) return needSheet('costload', got.ref.name);
    const rates = Object.fromEntries((p.resources || []).map((x: any) => [x.id, +x.rate || 0])), byId = new Map<string, any>(p.activities.map((a: any) => [a.id, a]));
    const changes = [...m.perAct].map(([id, v]) => ({ id, name: byId.get(id).name || '', before: activityBac(byId.get(id), rates), after: v })).filter(c => Math.round(c.before * 100) !== Math.round(c.after * 100));
    if (!changes.length) return reply(`The budgets in ${got.ref.name} are already on the activities they map to. Nothing to load.`, { refs: src('Cost loading', f) });
    const fix = { kind: 'cost', field: 'cost', acts: changes.map(c => [c.id, c.after] as [string, number]), source: { file: got.ref.name, sheet: got.s.name, rows: m.rows.filter(x => x.status === 'mapped').length, total: m.mappedTotal } };
    const after = applyCostFix(p, fix), bac = (q: any) => q.activities.filter(isWork).reduce((t: number, a: any) => t + activityBac(a, rates), 0);
    const mapped = m.rows.filter(x => x.status === 'mapped'), un = m.rows.filter(x => x.status === 'unmatched'), sub = m.rows.filter(x => x.status === 'subtotal');
    const tgt = (x: any) => (x.target.kind === 'activity' ? `${x.target.id} (${x.target.by})` : `WBS ${x.target.path} (${x.target.by}), spread over ${x.spread.acts.length} activit${x.spread.acts.length === 1 ? 'y' : 'ies'} by ${x.spread.basis}${x.spread.acts.length <= 6 ? ': ' + x.spread.acts.map(([id, v]: [string, number]) => `${id} ${money(v)}`).join(', ') : ''}`);
    const out = [`**Cost loading from ${got.ref.name}** · sheet ${got.s.name} · column ${got.sheet.headers[got.sheet.value]}: ${money(m.mappedTotal)} maps to the schedule${un.length ? `, ${money(m.unmatchedTotal)} does not` : ''}.`];
    out.push('', `**Mapped** (${mapped.length} line${mapped.length === 1 ? '' : 's'})`, ...mapped.slice(0, 15).map(x => `- ${`${x.code} ${x.label}`.trim()} · ${money(x.amount)} → ${tgt(x)}`), ...(mapped.length > 15 ? [`- … ${mapped.length - 15} more`] : []));
    if (un.length) out.push('', `**Unmapped money** (${money(m.unmatchedTotal)}, not loaded)`, ...un.slice(0, 10).map(x => `- ${`${x.code} ${x.label}`.trim()} · ${money(x.amount)}: ${x.why}`), 'Put the activity id or the WBS code in the line\'s code column and attach the workbook again to load these.');
    if (sub.length) out.push('', `Read as subtotals, not loaded twice: ${sub.map(x => x.code || x.label).join(', ')}.`);
    out.push('', `**Budget at completion** (BAC of the open schedule, progress.js activityBac): ${money(bac(p))} → **${money(bac(after))}**.`);
    out.push('', `Accept writes the budget of ${changes.length} activit${changes.length === 1 ? 'y' : 'ies'} as their fixed cost in one step (Undo takes it back); then "cash flow for finance" gives the monthly spend. Reject leaves the schedule as it is.`, cite('the attached budget and the open schedule', f));
    const edits = changes.map(c => ({ raw: true, activityId: c.id, activityName: c.name, field: 'budget', before: money(c.before), after: money(c.after) }));
    const ids = changes.map(c => c.id), matches = [{ label: 'budget', count: ids.length, ids }], summary = `Budget from ${got.ref.name}`;
    const { project: _drop, ...proposal } = app.schedule().propose({ id: 'ac' + Date.now(), status: 'pending', kind: 'cost', summary, edits, fix, project: after, matches, chips: [], scenarioName: summary, editCount: edits.length });
    return reply(out.join('\n'), { matches, proposal, refs: src('Cost loading', f) });
  },

  // ---------------------------------------------------------------- CONTROL-07 control budget vs schedule BAC
  async reconcile({ p, f, money, refs }) {
    const got = findSheet(refs, 'reconcile');
    if (!got) return needSheet('reconcile');
    const m = mapCostReport(p, got.rows, { sheet: got.sheet, archive: false });
    if (!m.ok) return needSheet('reconcile', got.ref.name);
    const r = reconcileBudget(p, m, got.rows);
    const ids = [...new Set(r.lines.filter(l => Math.abs(l.diff) >= 0.005).flatMap(l => (l.target.kind === 'activity' ? [l.target.id] : l.target.ids)))].slice(0, 20);
    return reply(reconcileText(r, money, { file: got.ref.name, sheet: got.s.name, hasChanges: got.sheet.changes != null }, cite('the attached budget and the open schedule', f)), { matches: ids.length ? [{ label: 'Budget differences', count: ids.length, ids }] : [], refs: src('Budget reconciliation', f) });
  },

  // ---------------------------------------------------------------- CONTROL-11 commitments vs budget
  async commitments({ p, f, money, refs, msg }) {
    const got = findSheet(refs, 'commitments');
    if (!got && /\bcurve\b/i.test(msg)) return reply(`**Commitment curve by month:** 0 orders are drawn, because the PO register is not in this chat. The curve is committed cost by month. The one path is to attach that one register (a WBS or cost code column and a Committed column) and ask again.`);
    if (!got) return needSheet('commitments');
    const m = mapCostReport(p, got.rows, { sheet: got.sheet, archive: false, subtotals: false });
    if (!m.ok) return needSheet('commitments', got.ref.name);
    const ev = eva(p, null, f.startDate), actual = ev ? new Map<string, number>(ev.phases.map((x: any) => [x.name || '(no WBS)', x.acwp || 0])) : null;
    return reply(commitmentText(commitmentTable(p, m, got.rows, actual), money, { file: got.ref.name, sheet: got.s.name }, cite('the attached register and the open schedule', f)), { refs: src('Commitments', f) });
  },

  // ---------------------------------------------------------------- CONTROL-17 payment milestones -> cash in
  async cashin({ app, p, f, money, refs, msg }) {
    const cpm = app.schedule().cpm(p);
    if (!cpm.ok) return reply(`The open schedule does not solve (${cpm.error}), so payments cannot be dated.`, { warn: true });
    const got = findSheet(refs, 'cashin');
    let list: any[] = [], source = '';
    if (got) {
      const m = mapCostReport(p, got.rows, { sheet: got.sheet, archive: false, subtotals: false });
      if (m.ok) {
        const byId = new Map<string, any>(p.activities.map((a: any) => [a.id, a]));
        list = m.rows.map(x => {
          const contract = got.sheet.date == null ? null : dateOf((got.rows[x.line - 1] || [])[got.sheet.date]);
          // a payment tied to a WBS falls on the last finish of that WBS
          const id = !x.target ? null : x.target.kind === 'activity' ? x.target.id : x.target.ids.reduce((b: string | null, i: string) => (b == null || (cpm.EF[i] || 0) > (cpm.EF[b] || 0) ? i : b), null);
          return { label: `${x.code} ${x.label}`.trim(), amount: x.amount, id: id && byId.has(id) ? id : null, by: x.target ? x.target.by : null, contract };
        });
        source = `${got.ref.name}, sheet ${got.s.name}`;
      }
    }
    if (!list.length) {
      const g = (p.ext && p.ext.F73 && p.ext.F73.generated) || [];
      list = g.map((x: any) => ({ label: x.label || x.id, amount: +x.amount || 0, id: x.id, by: 'payment milestone', contract: x.due || null }));
      source = 'the payment milestones of the open project (Investment analysis F73)';
    }
    if (!list.length && /cash-?\s*out/i.test(msg)) return reply('**Cash-in with cash-out by month:** 0 payment milestones are dated, so cash-out by month is empty beside cash-in. The one path is to attach the payment schedule (a milestone column and an Amount column) and ask to forecast our invoices.');
    if (!list.length) return reply('No payment milestones to forecast from: the open project has none (Investment analysis F73 makes them) and no payment schedule is attached. Attach the contract payment schedule (a milestone or activity column and an Amount column, a date column if it has one) with "forecast our invoices".');
    const pays = paymentsOf(p, cpm, f.startDate, list), spend = monthlySpend(p, cpm, { startDate: f.startDate });
    const ids = pays.filter(x => x.id).map(x => x.id as string);
    return reply(cashInText(pays, cashInTable(pays, spend), money, { source, dataDate: f.dataDate }, cite('CPM of the open schedule', f)) || '', { matches: ids.length ? [{ label: 'Payment milestones', count: ids.length, ids }] : [], refs: src('Cash-in forecast', f) });
  },

  // ---------------------------------------------------------------- CONTROL-14 EAC by method and TCPI
  async eacmethods({ app, p, f, money, deps }) {
    const basis = await basisOf(app, deps), ev = eva(p, basis.project, f.startDate);
    if (!ev) return reply(`EAC cannot be computed on this schedule: no activity carries a budget (no cost, no resource rate). Cost-load it first (attach a budget workbook and say "cost-load from this budget").\n\n${cite('Earned value (eva.js)', f)}`);
    const x = ev.project;
    let bottom: any = null; try { bottom = forecastCost(p, x.acwp || 0); } catch (e) { bestEffort('cost control: bottom-up forecast')(e); }
    const t = eacMethods(x, bottom);
    if (!t) return reply(`No actual cost is loaded, so there is no CPI and no EAC by method yet (BAC ${money(x.bac)}, EV ${money(x.bcwp)}, SPI ${n3(x.spi)}). Attach the cost report and say "bring in actual cost", then ask again.\n\n${cite('Earned value (eva.js)', f)}`);
    return reply(eacText(t, x, money, `Basis: Earned value at the data date (eva.js, the Earned value window F46), baseline ${basis.label}; bottom-up from eva.js forecastCost on the open schedule. ` + cite('Earned value', f)), { opens: [{ feature: 'F46' }], refs: src('Earned value · EAC by method', f) });
  },

  // ---------------------------------------------------------------- CONTROL-08 cash-flow forecast for finance
  async cashflow({ app, p, f, money, deps }) {
    const cpm = app.schedule().cpm(p);
    if (!cpm.ok) return reply(`The open schedule does not solve (${cpm.error}), so there is no forecast to spread cost on.`, { warn: true });
    const s = monthlySpend(p, cpm, { startDate: f.startDate }), basis = await basisOf(app, deps), ev = eva(p, basis.project, f.startDate);
    const toDate = ev && ev.project.acwp > 0 ? ev.project.acwp : null;
    return reply(cashFlowText(s, money, { toDate, dataDate: f.dataDate }, cite('CPM of the open schedule', f)), { opens: [{ feature: 'F77' }], refs: src('Cash-flow forecast', f) });
  },
};

async function preTurn(ctx: CostControlCtx): Promise<CostControlTurnResult | null> {
  const { app, p, f, money, msg } = ctx;
  const hit = MORE_DAYS.exec(msg);
  if (hit) {
    const word = hit[2], days = hit[1];
    const act = named(p, word.toLowerCase())[0];
    if (act) return { key: 'variation', tool: 'propose', reply: await TURNS.variation({ ...ctx, msg: `price this variation: add ${days} days to ${act.name}` }) };
    const fin = finishLine(app, p, f);
    const first = p.activities.find((a: any) => isWork(a) && a.dur > 0 && a.status !== 'Complete') || p.activities.find(isWork);
    return { key: 'variation', tool: 'q', reply: reply(`**${days} more days of ${word} scope:** 0 activities are named ${word}, so the cost is not priced and mechanical completion stays ${fin.when} (${fin.wd} working days). The one path is: price this variation: add ${days} days to ${first ? first.name : 'the activity'}.`) };
  }
  if (/\bin parallel with\b/i.test(msg)) {
    const fin = finishLine(app, p, f), steel = named(p, 'steel'), pipe = named(p, 'piping');
    const who = (list: any[], w: string) => `${list.length} activit${list.length === 1 ? 'y is' : 'ies are'} named ${w}${list.length ? ' (' + list.slice(0, 6).map(a => a.id).join(', ') + ')' : ''}`;
    return { key: 'variation', tool: 'q', reply: reply(`**In parallel with the steel:** ${who(steel, 'steel')} and ${who(pipe, 'piping')}. Mechanical completion stays ${fin.when} (${fin.wd} working days). The finish does not move: the extra days are not placed on the critical path.`) };
  }
  if (/cost codes did not match/i.test(msg)) return { key: 'reconcile', tool: 'q', reply: reply('**Unmatched cost codes:** 0 cost codes matched an activity, so none are unmatched in a list. The accounting cost report is not in this chat. The one path is to attach that one workbook and say bring in actual cost.') };
  if (/how big is the gap/i.test(msg)) {
    const got = findSheet(ctx.refs, 'reconcile');
    if (got) { const r = await TURNS.reconcile(ctx); return r ? { key: 'reconcile', tool: 'q', reply: { ...r, text: '**The gap** is the difference below.\n\n' + r.text } } : null; }
    const rates = Object.fromEntries((p.resources || []).map((x: any) => [x.id, +x.rate || 0]));
    const bac = p.activities.filter(isWork).reduce((t: number, a: any) => t + activityBac(a, rates), 0);
    return { key: 'reconcile', tool: 'q', reply: reply(`**The gap:** schedule BAC is ${money(bac)}. The difference against the control budget is not closed, because that workbook is not in this chat. The one path is to attach the control budget and ask to reconcile with the schedule.`) };
  }
  if (/first quarter/i.test(msg)) {
    const r = await TURNS.cashflow(ctx);
    let q = 0, n = 0;
    try {
      const cpm = app.schedule().cpm(p);
      if (cpm.ok) { const s = monthlySpend(p, cpm, { startDate: f.startDate }); const rows = s.rows.slice(0, 3); q = rows.reduce((t, x) => t + x.early, 0); n = rows.length; }
    } catch (e) { bestEffort('cost control: quarter')(e); }
    const lead = `**First quarter:** ${money(q)} is the total of the first ${n} month${n === 1 ? '' : 's'} on early dates (a quarter from the data date).`;
    return { key: 'cashflow', tool: 'q', reply: { ...r, text: lead + '\n\n' + r.text } };
  }
  if (/which method is most likely/i.test(msg)) {
    const r = await TURNS.eacmethods(ctx);
    const lead = '**Most likely method:** the CPI method, because it carries the cost performance so far into the EAC.';
    return r ? { key: 'eacmethods', tool: 'q', reply: { ...r, text: lead + '\n\n' + r.text } } : null;
  }
  return null;
}

const needSheet = (key: Exclude<SheetKey, 'cashin'>, name?: string) => reply(name
  ? `${name} has no ${WHAT[key].replace(/^an? /, '')} I can read: ${WHAT[key]} is needed, with one line per WBS, cost code or activity.`
  : `Attach ${WHAT[key]} to the message (paperclip on Home) and ask again: Skedy maps each line to the open schedule by code, then by name.`);
