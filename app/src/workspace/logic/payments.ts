// Payment schedule generator (F73: SP-08-11). Creates a phase "Payment" of zero-duration milestones, each anchored on its due date with a
// Start-No-Earlier-Than constraint, so the milestones are ordinary activities: editable, movable, removable. The amounts (not part of the
// day-grid project) are kept in project.ext.F73.generated = [{ id, label, amount, due, kind, source }].
//
//   mode 'period'  one payment per period (month | quarter | year) from the project start to its finish, plus an advance at the start
//   mode 'phases'  one payment per WBS phase at the phase finish (amount in proportion to the phase's planned cost when given, else equal)
//   advance        { type: 'amount' | 'pct', value }, paid at the project start
//   delay          working hours after the period end (the end rolls forward to the next working day when it falls off the calendar),
//                  counted on the chosen calendar's working days: delay hours / hours per day, rounded up. Decision for the PRD question
//                  "working time or elapsed time": working time of the chosen calendar.
//   re-run         replaces ONLY the milestones the generator made and nobody changed ('generated'); edited or manual ones are kept and reported.
import { r2, dayToIso, isoToDay, makeCtx, phaseOf } from './ctx.js';

export interface PaymentOptions {
  phaseName: string;
  contract: number;
  mode: 'period' | 'phases';
  period: 'month' | 'quarter' | 'year';
  fixed: number | string | null;
  advance: { type: 'amount' | 'pct'; value: number };
  delayHours: number;
  cal: string | null;
}

export interface PaymentPeriod {
  key: string;
  label: string;
  from: string;
  to: string;
}

export interface PaymentPlanRow {
  label: string;
  due: string;
  amount: number;
  kind: string;
  periodEnd?: string;
}

export interface PaymentMilestoneRow {
  id: string;
  label: string;
  amount: number;
  due: string;
  kind: string;
  source: 'generated' | 'edited' | 'manual';
  state?: 'missing' | 'manual' | 'edited' | 'generated';
}

export const MODES = ['period', 'phases'] as const;
export const PAYMENT_PERIODS = ['month', 'quarter', 'year'] as const;

export const defaultOptions = (contract = 0): PaymentOptions => ({ phaseName: 'Payment', contract, mode: 'period', period: 'month', fixed: null, advance: { type: 'pct', value: 10 }, delayHours: 80, cal: null });

const calOf = (project: any, calId?: string | null): any => project.calendars[calId || project.defaultCal] || project.calendars[project.defaultCal];
const hpd = (cal: any): number => (cal && cal.hoursPerDay) || 8;
const isWork = (cal: any, t: number): boolean => !cal || t > cal.horizon || t < 0 || cal.isWork[t];

/** The working day n working days after the first working day on or after `iso`, on a calendar (day 0 = the project start). */
export function dueDate(startIso: string, cal: any, iso: string, n: number): string {
  let t = isoToDay(startIso, iso);
  while (!isWork(cal, t) && t < (cal ? cal.horizon : t + 1)) t++;
  let left = Math.max(0, n);
  while (left > 0 && t < (cal ? cal.horizon : t + 1)) { t++; if (isWork(cal, t)) left--; }
  return dayToIso(startIso, t);
}

/** [{ key, label, from, to }] calendar periods that cover the project, the last one clipped to the project finish date. */
export function periodsOf(startIso: string, finishIso: string, period = 'month'): PaymentPeriod[] {
  const out: PaymentPeriod[] = [];
  const y0 = +startIso.slice(0, 4), m0 = +startIso.slice(5, 7) - 1;
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  for (let k = 0; k < 600; k++) {
    let from: string, to: string, key: string, label: string;
    if (period === 'year') { const y = y0 + k; from = y + '-01-01'; to = y + '-12-31'; key = String(y); label = String(y); }
    else if (period === 'quarter') { const q = Math.floor(m0 / 3) + k, y = y0 + Math.floor(q / 4), qq = q % 4; from = y + '-' + String(qq * 3 + 1).padStart(2, '0') + '-01'; to = new Date(Date.UTC(y, qq * 3 + 3, 0)).toISOString().slice(0, 10); key = y + '-Q' + (qq + 1); label = 'Q' + (qq + 1) + '-' + String(y).slice(2); }
    else { const m = m0 + k, y = y0 + Math.floor(m / 12), mm = m % 12; from = y + '-' + String(mm + 1).padStart(2, '0') + '-01'; to = new Date(Date.UTC(y, mm + 1, 0)).toISOString().slice(0, 10); key = y + '-' + String(mm + 1).padStart(2, '0'); label = MON[mm] + '-' + String(y).slice(2); }
    if (from > finishIso) break;
    out.push({ key, label, from: from < startIso ? startIso : from, to: to > finishIso ? finishIso : to });
  }
  return out;
}

/**
 * Plan the payments. ctx = makeCtx(project, cpm, startIso); opts as defaultOptions; phaseCost = { [phase]: planned cost } (optional weights).
 * Returns { rows: [{ label, due, amount, kind }], total, contract, balanced, advance, each, delayDays } where balanced = total equals the contract value.
 */
export function planPayments(ctx: any, opts?: Partial<PaymentOptions>, phaseCost?: Record<string, number>): any {
  const o: PaymentOptions = { ...defaultOptions(), ...opts };
  const cal = calOf(ctx.project, o.cal), n = Math.ceil(Math.max(0, +o.delayHours || 0) / hpd(cal) - 1e-9);
  // the schedule's finish moment (00:00 after the last working day: 21-Nov-24 for Riverside, whose screens print the finish date 20-Nov-24), the base of the due dates. The payment
  // phase itself is left out: a milestone due after the finish would otherwise move the finish and the next run would plan on its own output.
  const work = ctx.project.activities.filter((a: any) => a.kind !== 'LOE' && a.wbs !== o.phaseName && ctx.cpm.F[a.id] != null);
  const finishDay = work.length ? Math.max(0, Math.ceil(Math.max(...work.map((a: any) => ctx.cpm.F[a.id])))) : Math.max(0, Math.ceil((ctx.cpm && ctx.cpm.makespan) || 0)), finishIso = dayToIso(ctx.startIso, finishDay);
  const contract = +o.contract || 0;
  const adv = o.advance && +o.advance.value > 0 ? (o.advance.type === 'pct' ? r2(contract * (+o.advance.value) / 100) : r2(+o.advance.value)) : 0;
  const rows: PaymentPlanRow[] = [];
  if (adv > 0) rows.push({ label: o.advance.type === 'pct' ? 'Advance ' + (+o.advance.value) + ' %' : 'Advance', due: dueDate(ctx.startIso, cal, ctx.startIso, 0), amount: adv, kind: 'advance' });
  let slots: Array<{ label: string; end: string; weight: number }> = [];
  if (o.mode === 'phases') {
    const by = new Map<string, number>();
    for (const a of ctx.project.activities) { const f = ctx.cpm.F[a.id]; if (f == null || a.kind === 'LOE' || a.wbs === o.phaseName) continue; const p = phaseOf(a); by.set(p, Math.max(by.get(p) ?? -1, f)); }
    slots = [...by.entries()].sort((a, b) => a[1] - b[1]).map(([p, f]) => ({ label: p, end: dayToIso(ctx.startIso, Math.max(0, Math.ceil(f))), weight: (phaseCost && phaseCost[p] > 0) ? phaseCost[p] : 0 }));
    if (slots.some(s => s.weight > 0)) slots = slots.map(s => ({ ...s, weight: s.weight || 0 })); else slots = slots.map(s => ({ ...s, weight: 1 }));
  } else {
    slots = periodsOf(ctx.startIso, finishIso, o.period).map(p => ({ label: 'Payment ' + p.label, end: p.to, weight: 1 }));
  }
  const rest = r2(contract - adv), wsum = slots.reduce((s, x) => s + x.weight, 0) || 1;
  let given = 0;
  slots.forEach((s, i) => {
    let amt = o.fixed != null && o.fixed !== '' && o.mode === 'period' ? r2(+o.fixed) : r2(rest * s.weight / wsum);
    if (i === slots.length - 1 && (o.fixed == null || o.fixed === '' || o.mode !== 'period')) amt = r2(rest - given); // the last absorbs the rounding so the total is the contract
    given += amt;
    rows.push({ label: s.label, due: dueDate(ctx.startIso, cal, s.end, n), amount: amt, kind: o.mode === 'phases' ? 'phase' : 'period', periodEnd: s.end });
  });
  const total = r2(rows.reduce((s, r) => s + r.amount, 0));
  const lastDue = rows.length ? rows.map(r => r.due).sort().pop()! : null;
  return { rows, total, contract, balanced: Math.abs(total - r2(contract)) < 0.005, advance: adv, each: slots.length ? r2(rest / slots.length) : 0, delayDays: n, slots: slots.length, finishIso, lastDue, afterFinish: !!lastDue && lastDue > finishIso };
}

// ---------------------------------------------------------------- the milestones in the project
const uniq = (project: any, base: string, used: string[]): string => { let k = 1; const ids = new Set([...project.activities.map((a: any) => a.id), ...used]); let id: string; do { id = base + k++; } while (ids.has(id)); return id; };

/** New project (a copy) with the planned rows as milestones in phase `phaseName`; returns { project, rows: [{ id, label, amount, due, kind, source: 'generated' }] }. */
export function addMilestones(project: any, ctx: any, plan: any, opts?: Partial<PaymentOptions>): { project: any; rows: PaymentMilestoneRow[] } {
  const o = { ...defaultOptions(), ...opts }, used: string[] = [], rows: PaymentMilestoneRow[] = [], add: any[] = [];
  const cal = o.cal || project.defaultCal;
  for (const r of plan.rows) {
    const id = uniq(project, 'PAY', used); used.push(id);
    const day = Math.max(0, isoToDay(ctx.startIso, r.due));
    add.push({ id, name: r.label, dur: 0, preds: [], req: {}, crash: null, cal, wbs: o.phaseName, cstr: { type: 'SNET', day } });
    rows.push({ id, label: r.label, amount: r.amount, due: r.due, kind: r.kind, source: 'generated' });
  }
  return { project: { ...project, activities: [...project.activities, ...add] }, rows };
}
/** Remove activities by id (their links disappear with them). */
export function removeActivities(project: any, ids: string[]): any {
  const gone = new Set(ids);
  return { ...project, activities: project.activities.filter((a: any) => !gone.has(a.id)).map((a: any) => (a.preds.some((p: any) => gone.has(p.id)) ? { ...a, preds: a.preds.filter((p: any) => !gone.has(p.id)) } : a)) };
}
/**
 * State of each recorded milestone against the project: 'generated' (untouched), 'edited' (renamed, moved or re-amounted by someone),
 * 'missing' (the activity was deleted). Rows kept in ext carry `source`; this reads the project to notice edits made elsewhere.
 */
export function classify(project: any, rows: any[] | null | undefined, startIso: string): PaymentMilestoneRow[] {
  return (rows || []).map(r => {
    const a = project.activities.find((x: any) => x.id === r.id);
    if (!a) return { ...r, state: 'missing' as const };
    const day = a.cstr && a.cstr.type === 'SNET' ? a.cstr.day : null;
    const moved = day == null || dayToIso(startIso, day) !== r.due, renamed = a.name !== r.label;
    return { ...r, state: r.source === 'manual' ? 'manual' as const : (r.source === 'edited' || moved || renamed ? 'edited' as const : 'generated' as const) };
  });
}
/**
 * Re-run: remove the milestones that are still 'generated', keep 'edited' and 'manual' ones, add the new plan. Returns { project, rows, removed, kept }.
 */
export function rerun(project: any, ctx: any, rows: any[], plan: any, opts?: Partial<PaymentOptions>): { project: any; rows: PaymentMilestoneRow[]; removed: string[]; kept: string[] } {
  const cls = classify(project, rows, ctx.startIso);
  const drop = cls.filter(r => r.state === 'generated').map(r => r.id), keep = cls.filter(r => r.state === 'edited' || r.state === 'manual');
  const base = removeActivities(project, drop);
  const made = addMilestones(base, ctx, plan, opts);
  return { project: made.project, rows: [...keep.map(k => ({ id: k.id, label: k.label, amount: k.amount, due: k.due, kind: k.kind, source: (k.state === 'manual' ? 'manual' : 'edited') as 'manual' | 'edited' })), ...made.rows], removed: drop, kept: keep.map(k => k.id) };
}
/** Receipts as dated amounts for the investment analysis. */
export const receipts = (rows: any[] | null | undefined): Array<{ date: string; amount: number; label: string }> => (rows || []).map(r => ({ date: r.due, amount: +r.amount || 0, label: r.label }));

// ---------------------------------------------------------------- editing one generated milestone, adding a manual one
/** New project with milestone `id` moved to `due` (ISO), renamed to `label`: its SNET constraint and name follow. Unknown id: unchanged. */
export function editMilestone(project: any, startIso: string, id: string, patch: { label?: string; due?: string }): any {
  return { ...project, activities: project.activities.map((a: any) => {
    if (a.id !== id) return a;
    const x = { ...a };
    if (patch.label != null) x.name = patch.label;
    if (patch.due != null) x.cstr = { type: 'SNET', day: Math.max(0, isoToDay(startIso, patch.due)) };
    return x;
  }) };
}
/** A milestone the user adds by hand to the payment phase (never replaced by a re-run). Returns { project, row }. */
export function addManualMilestone(project: any, startIso: string, { label, due, amount = 0, phaseName = 'Payment', cal }: { label?: string; due: string; amount?: number; phaseName?: string; cal?: string }): { project: any; row: PaymentMilestoneRow } {
  const id = uniq(project, 'PAY', []), day = Math.max(0, isoToDay(startIso, due));
  return { project: { ...project, activities: [...project.activities, { id, name: label || 'Milestone', dur: 0, preds: [], req: {}, crash: null, cal: cal || project.defaultCal, wbs: phaseName, cstr: { type: 'SNET', day } }] }, row: { id, label: label || 'Milestone', amount: +amount || 0, due, kind: 'manual', source: 'manual' } };
}
