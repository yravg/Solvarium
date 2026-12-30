// F46 Earned value: the indicator set at project, phase and activity level, the planned-value curve, earned schedule, and the control trend over
// versions. Pure over day-grid projects ({ activities, resources, calendars, dataDate, ext.F34 archive }); the baseline is a project too (the
// designated baseline version, F05). Planned dates come from the day-grid CPM of the baseline (the Spider minute CPM has no progress or cost inputs).
//
//   BAC   sum of the activity budgets (analysis/gantt/progress.js activityBac: a.cost, else units x rate x duration)
//   BCWS  sum of BAC x planned share at the data date; planned share = working time elapsed between the baseline early start and the data date
//         divided by the baseline duration (linear in working time of the activity's calendar, clamped 0..1)
//   BCWP  sum of BAC x physical % complete (a.p6.phys, set by Performance Input; 100 for Complete)
//   ACWP  actual cost from the performance archive (res-hours x rate per hour + material cost), cumulative; plus the actual material costs kept on the
//         F68 screen (project.ext.F59.actuals, hand or cost template rows) at PROJECT level only: they carry no activity, so no phase or activity gets them
//   CV = BCWP - ACWP     SV = BCWP - BCWS     CV% = CV / BCWP     SV% = SV / BCWS     CPI = BCWP / ACWP     SPI = BCWP / BCWS
//   PF    performance factor on the remaining work, default 1 / CPI (needs actual cost: otherwise not available)
//   EAC = ACWP + (BAC - BCWP) x PF      VAC = BAC - EAC      VAC% = VAC / EAC      TCPI = (BAC - BCWP) / (EAC - ACWP)   (help 'Earned Value Analysis', wave E1)
//   PSc = BCWS / BAC (percent scheduled)  PSp = BCWP / BAC (percent performed)
//   ES    earned schedule: the time on the planned-value curve at which PV equals BCWP;  AT = working time from the start to the data date
//   SV(t) = ES - AT (working days; hours = x the calendar's hours per day)     SPI(t) = ES / AT
// VAC%, TCPI, PSc and PSp follow the Spider help text; CV% stays CV / BCWP (the help's prose says 'part of BCWP', its formula text is garbled: 'OCV / ACWP').
import * as E from '../../engine/engine.js';
import { actFinishDay } from '../../util/finishDay.js';
import { readAssignments, otRule } from './resModel.js';
import { activityBac, unitsOf } from '../../analysis/gantt/progress.ts';
import { archiveTotals, pctNow, hpdOf, assignmentSplit } from './perfInput.ts';
import { centreOfLine } from './costCentres.ts';
import { activityPctType, effectiveActualCost, effectivePct, normalizeStatus } from '../../analysis/progress/progressModel.ts';

export const PARAM_KINDS = ['cost', 'resource', 'hours', 'volume', 'materials', 'centre', 'component'];
// the cost-model bases (F32 components, F58 centres): the budget of an activity is what the cost calculation plans for it in that centre / component,
// the actual cost is what the same calculation books before the data date (or the hand-entered fact). They come from `o.cost = { calc, cmodel }`.
export const COST_BASES = new Set(['centre', 'component']);
/** Map activity id -> { bac, actual } of one centre (derived centres add and subtract their sources) or one component; param = { kind, centre | component } */
export function costBasis(calc: any, cmodel: any, param: any) {
  const m = new Map<string, { bac: number; actual: number }>(), lines = (calc && calc.lines) || [];
  if (param.kind === 'component') {
    for (const ln of lines) if (ln.act && ln.comp === param.component) { const o = m.get(ln.act) || { bac: 0, actual: 0 }; o.bac += ln.total; o.actual += ln.actual; m.set(ln.act, o); }
    return m;
  }
  const cs = (cmodel && cmodel.centres) || [], by = new Map<any, any>(cs.map((c: any) => [c.id, c])), target = by.get(param.centre); if (!target) return m;
  const per = new Map<string, Record<string, { bac: number; actual: number }>>();
  for (const ln of lines) {
    if (!ln.act) continue; const id = centreOfLine(cs, ln); if (!id) continue;
    const o = per.get(ln.act) || per.set(ln.act, {}).get(ln.act)!, c = o[id] || (o[id] = { bac: 0, actual: 0 }); c.bac += ln.total; c.actual += ln.actual;
  }
  const val = (act: string, c: any, depth: number): { bac: number; actual: number } => {
    if (!c.derived) return (per.get(act) || {})[c.id] || { bac: 0, actual: 0 };
    let bac = 0, actual = 0;
    if (depth < 8) for (const x of c.derived) { const src = by.get(x.centre); if (!src) continue; const v = val(act, src, depth + 1); bac += (x.sign || 1) * v.bac; actual += (x.sign || 1) * v.actual; }
    return { bac, actual };
  };
  for (const act of per.keys()) { const v = val(act, target, 0); if (v.bac || v.actual) m.set(act, v); }
  return m;
}
const r6 = (v: number): number => (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : 0);
const div = (a: number, b: number): number | null => (Number.isFinite(a) && Number.isFinite(b) && b ? (Number.isFinite(a / b) ? a / b : null) : null);
const calOf = (p: any, a: any) => (p.calendars && (p.calendars[a.cal] || p.calendars[p.defaultCal])) || null;
const wdIdx = (cal: any, t: number): number => { if (!cal) return t; const c = Math.max(0, Math.min(Math.round(t), cal.horizon + 1)); return cal.idxBefore[c] + (t > cal.horizon + 1 ? t - cal.horizon - 1 : 0); };
const ratesOf = (p: any): Record<string, number> => Object.fromEntries((p.resources || []).map((r: any) => [r.id, +r.rate || 0]));
/** Actual material costs kept by F68 (project.ext.F59.actuals: material, month, qty, cost): the sum of the cost column. 0 without them. */
export function materialActualCost(p: any): number {
  const f = p && p.ext && p.ext.F59;
  return f && Array.isArray(f.actuals) ? f.actuals.reduce((t: number, a: any) => t + (Number.isFinite(+a.cost) ? +a.cost : 0), 0) : 0;
}
export const phaseOf = (a: any): string => String(a.wbs || '').split(' / ')[0] || '';

// ---------------------------------------------------------------- the budget of an activity under an EVA parameter
// param: { kind: 'cost' | 'resource' | 'hours' | 'volume' | 'materials', resource }
function overtimeCosts(p: any) {
  if (!otRule(p) && !p.ext?.F57?.otObjects?.length) return null;
  const costs = new Map<string, number>();
  for (const row of readAssignments(p).rows) costs.set(row.act, (costs.get(row.act) ?? 0) + row.cost);
  return costs;
}

export function costBudgetFor(project: any) {
  const rates = ratesOf(project), overtime = overtimeCosts(project);
  return (a: any) => budgetOf(project, a, { kind: 'cost' }, rates, null, null, overtime);
}

export function budgetOf(p: any, a: any, param: any, rates: Record<string, number> = ratesOf(p), plan: any = null, costMap: Map<string, { bac: number; actual: number }> | null = null, overtime = param.kind === 'cost' ? overtimeCosts(p) : null): number {
  const hpd = hpdOf(p, a);
  switch (param.kind) {
    case 'centre': case 'component': return costMap && costMap.get(a.id) ? costMap.get(a.id)!.bac : 0;
    case 'resource': return unitsOf(a, param.resource) * (rates[param.resource] || 0) * a.dur;
    case 'hours': return Object.keys(a.req || {}).reduce((t, k) => t + unitsOf(a, k), 0) * a.dur * hpd;
    case 'volume': { const v = (plan && plan[a.id] && plan[a.id].vol) || (a.spider && a.spider.volPlan) || 0; return +v > 0 ? +v : 0; }
    case 'materials': return 0; // no planned material cost on the day grid: the screen says so
    default: {
      const explicit = +(a.cost || a.fixedCost || a.budgetCost || 0);
      return explicit > 0 ? explicit : overtime?.get(a.id) ?? activityBac(a, rates);
    }
  }
}
// what was actually spent / used on an activity (cumulative, from the archive facts) under a parameter; null = this parameter has no actuals.
// FEAT-07: an activity with no archive facts falls back to the actuals the P6 import read (a.actCost, a.actQty hours; provenance 'import').
const importedHours = (a: any): number => Object.values(a.actQty || {}).reduce((t: number, q: any) => t + (+q || 0), 0);
export const usesImportedActual = (a: any, totals: Map<string, any>): boolean => !totals.get(a.id) && (effectiveActualCost(a, null) > 0 || importedHours(a) > 0);
export function actualOf(p: any, a: any, param: any, totals: Map<string, any>, costMap: Map<string, { bac: number; actual: number }> | null = null): number | null {
  const t = totals.get(a.id);
  const directCost = effectiveActualCost(a, null);
  if (!t && (directCost > 0 || a.actQty)) {
    if (param.kind === 'cost') return directCost;
    if (param.kind === 'hours') return importedHours(a);
  }
  switch (param.kind) {
    case 'centre': case 'component': return costMap && costMap.get(a.id) ? costMap.get(a.id)!.actual : 0;
    case 'resource': { if (!t || !t.resHours) return 0; const s = assignmentSplit(p, a, { resHours: t.resHours }).find((x: any) => x.resource === param.resource); return s ? s.cost : 0; }
    case 'hours': return t ? t.resHours : 0;
    case 'volume': return null;
    case 'materials': return t ? t.matCost : 0;
    default: return t ? t.actualCost : 0;
  }
}

// ---------------------------------------------------------------- planned share at time t (start of day t) from the baseline schedule
export function plannedShare(cal: any, es: number, ef: number, t: number): number { return shareOf(es, ef, t, wdIdx(cal, es), wdIdx(cal, ef), wdIdx(cal, Math.min(t, ef))); }
// the same on the working-day indices of es, ef and min(t, ef)
function shareOf(es: number, ef: number, t: number, wEs: number, wEf: number, wMin: number): number {
  if (ef <= es) return t >= es ? 1 : 0;
  const total = wEf - wEs;
  if (total <= 0) return t >= ef ? 1 : 0;
  return Math.max(0, Math.min(1, (wMin - wEs) / total));
}

// ---------------------------------------------------------------- indicators from the totals
export function indicators({ bac, bcws, bcwp, acwp, pf = null, atWd = null, esWd = null, hpd = 8 }: { bac: number; bcws: number; bcwp: number; acwp: number | null; pf?: number | null; atWd?: number | null; esWd?: number | null; hpd?: number }) {
  const noActual = acwp == null || !(acwp > 0);
  const cpi = noActual ? null : div(bcwp, acwp), spi = div(bcwp, bcws);
  const pfDefault = cpi ? 1 / cpi : null;
  const pfUsed = pf != null ? pf : pfDefault;
  const eac = !noActual && pfUsed != null ? acwp + (bac - bcwp) * pfUsed : null;
  const etc = eac == null || noActual ? null : r6(eac - acwp);
  const out = {
    bac: r6(bac), bcws: r6(bcws), bcwp: r6(bcwp), acwp: acwp == null ? null : r6(acwp),
    cv: noActual ? null : r6(bcwp - acwp), cvPct: noActual ? null : div(bcwp - acwp, bcwp), sv: r6(bcwp - bcws), svPct: div(bcwp - bcws, bcws),
    cpi, spi, pf: pfUsed, pfDefault, noActual, eac: eac == null ? null : r6(eac), etc, vac: eac == null ? null : r6(bac - eac), vacPct: eac == null ? null : div(bac - eac, eac),
    tcpi: eac == null || acwp == null || !(eac - acwp) ? null : (bac - bcwp) / (eac - acwp), psc: div(bcws, bac), psp: div(bcwp, bac),
    esWd, atWd, svtWd: esWd != null && atWd != null ? esWd - atWd : null, svtHours: esWd != null && atWd != null ? (esWd - atWd) * hpd : null, spit: esWd != null && atWd ? esWd / atWd : null,
  };
  return out;
}

// ---------------------------------------------------------------- the whole computation
// o: { project, baseline (a project; default = the project itself), startDate, param, scope (phase name or null), pf (number or null), dd (day index), plan }
// -> { ok, reason, project (indicators), phases: [{ name, ...ind }], activities: [{ id, name, phase, ...ind }], curve: { t: [], pv: [] }, notes }
export function earnedPercent(a: any) {
  if (normalizeStatus(a) === 'Complete') return 100;
  if (activityPctType(a) !== 'CP_Drtn') return effectivePct(a);
  return a.p6?.phys != null && Number.isFinite(+a.p6.phys) ? pctNow(a) : effectivePct(a);
}

export function evaCompute(o: any) {
  const p = o.project, base = o.baseline || p, param = o.param || { kind: 'cost' }, dd = o.dd != null ? o.dd : (p.dataDate | 0);
  const notes: any[] = [];
  const bcpm = E.solveCPM(base);
  if (!bcpm.ok) return { ok: false, reason: 'baseline-unsolved', notes };
  if (COST_BASES.has(param.kind) && !o.cost) return { ok: false, reason: 'no-cost-model', notes };
  const costMap = COST_BASES.has(param.kind) ? costBasis(o.cost.calc, o.cost.cmodel, param) : null;
  const overtime = param.kind === 'cost' ? overtimeCosts(base) : null;
  const rates = ratesOf(p), brates = ratesOf(base), baseById = new Map<string, any>(base.activities.map((a: any) => [a.id, a]));
  const totals = archiveTotals((p.ext && p.ext.F34 && p.ext.F34.archive) || []);
  const plan = (p.ext && p.ext.F34 && p.ext.F34.plan) || null;
  const H = Math.max(p.horizon || 0, base.horizon || 0, dd + 2);
  const items: any[] = [];
  let unmatched = 0;
  for (const a of p.activities) {
    if (a.kind === 'LOE' || a.kind === 'WBS') continue;
    const b = baseById.get(a.id);
    if (!b) { unmatched++; continue; }
    if (o.scope && phaseOf(a) !== o.scope) continue;
    const snap = param.kind === 'cost' ? b.evaSnapshot : null;
    const bac = snap?.cost ?? budgetOf(base, b, param, brates, plan, costMap, overtime);
    const acwp = actualOf(p, a, param, totals, costMap);
    if (!(bac > 0) && !(param.kind === 'cost' && bac === 0 && acwp)) continue;
    const cal = calOf(base, b), es = snap?.start ?? bcpm.ES[a.id], ef = snap?.finish ?? bcpm.EF[a.id];
    const earned = earnedPercent(a) / 100;
    items.push({ id: a.id, name: a.name, phase: phaseOf(a), bac, cal, es, ef, earned, acwp, a });
  }
  if (unmatched) notes.push({ code: 'unmatched', n: unmatched });
  { const n = (param.kind === 'cost' || param.kind === 'hours') ? items.filter(i => usesImportedActual(i.a, totals)).length : 0; if (n) notes.push({ code: 'importActual', n, source: 'import' }); }
  // F68 actual material costs join the project-level AC (cost parameter, whole project: a scope or another parameter has no way to attribute them)
  const matAc = param.kind === 'cost' && !o.scope ? materialActualCost(p) : 0;
  if (matAc) notes.push({ code: 'matActual', amount: matAc });
  const totalBac = items.reduce((t, i) => t + i.bac, 0);
  if (!(totalBac > 0)) return { ok: false, reason: param.kind === 'materials' ? 'no-material-budget' : param.kind === 'volume' ? 'no-volume' : COST_BASES.has(param.kind) ? 'no-basis-cost' : 'no-cost', notes, project: null };
  const pvAt = (t: number, subset: any[] = items) => subset.reduce((s, i) => s + i.bac * plannedShare(i.cal, i.es, i.ef, t), 0);
  const curve: { t: number[]; pv: number[] } = { t: [], pv: [] };
  for (let t = 0; t <= H; t++) { curve.t.push(t); curve.pv.push(pvAt(t)); }
  const dcal = base.calendars && base.calendars[base.defaultCal];
  const hpd = (dcal && dcal.hoursPerDay) || 8;
  const at = wdIdx(dcal, dd) - wdIdx(dcal, 0);
  // earned schedule: where on the planned-value curve PV equals BCWP, in working days (interpolated inside the day it falls in)
  const esOf = (bcwp: number, curveT: number[], curvePv: number[]) => {
    if (!(bcwp > 0)) return 0;
    for (let k = 1; k < curvePv.length; k++) {
      if (curvePv[k] >= bcwp - 1e-9) {
        const span = curvePv[k] - curvePv[k - 1];
        return wdIdx(dcal, curveT[k - 1]) + (span > 0 ? (bcwp - curvePv[k - 1]) / span : 1);
      }
    }
    return wdIdx(dcal, curveT[curveT.length - 1]);
  };
  const sums = (subset: any[]) => {
    const bac = subset.reduce((t, i) => t + i.bac, 0), bcws = pvAt(dd, subset), bcwp = subset.reduce((t, i) => t + i.bac * i.earned, 0);
    const has = param.kind !== 'volume';
    const acwp = has ? subset.reduce((t, i) => t + (i.acwp || 0), 0) + (subset === items && matAc ? matAc : 0) : null;
    const cv: number[] = []; for (let t = 0; t <= H; t++) cv.push(subset === items ? curve.pv[t] : pvAt(t, subset));
    return { bac, bcws, bcwp, acwp, es: esOf(bcwp, curve.t, cv) };
  };
  const mk = (subset: any[]) => { const s = sums(subset); return indicators({ ...s, pf: o.pf, atWd: at, esWd: s.es, hpd }); };
  const phases = [...new Set(items.map(i => i.phase))].map(name => ({ name, ...mk(items.filter(i => i.phase === name)) }));
  // RS-FLD.4: the activity rows from plain numbers (evaActivities, or o.activityRows = engineApi.fieldsEva, the Rust port with this as its fallback)
  const wd = (i: any, t: number) => wdIdx(i.cal, t), acts = items.map(i => ({ id: i.id, name: i.name, phase: i.phase, bac: i.bac, earned: i.earned, acwp: param.kind === 'volume' ? null : i.acwp || 0,
    complete: i.a.status === 'Complete', active: i.a.status === 'Active', es: i.es, ef: i.ef, w0: wd(i, 0), wEs: wd(i, i.es), wEf: wd(i, i.ef), wDd: wd(i, dd), wMin: wd(i, Math.min(dd, i.ef)), hpd: (i.cal && i.cal.hoursPerDay) || 8 }));
  const activities = (o.activityRows || evaActivities)({ dd, pf: o.pf, hpd, acts });
  return { ok: true, project: mk(items), phases, activities, curve, dd, atWd: at, param, notes };
}

/** The activity rows of evaCompute from plain numbers: { dd, pf, hpd, acts: [{ id, name, phase, bac, earned, acwp, complete, active, es, ef, w0 / wEs / wEf / wDd / wMin = working-day
 * indices of the activity's calendar at day 0, es, ef, dd and min(dd, ef), hpd of that calendar }] }. Pure (the reference of engine-rs solvarium-fields eva.rs). */
export function evaActivities({ dd, pf, hpd, acts }: { dd: number; pf?: number | null; hpd?: number; acts: any[] }) {
  // RS-FLD.2 earned schedule of an activity (help idh_costanal: for started, unfinished work; blank otherwise): on its own planned-value line (linear in working time of its
  // calendar between the baseline early start and finish) ES = working days from the project start to where PV = BCWP, AT = working days from the project start to the data date
  const esAct = (i: any) => { if (i.complete || !(i.earned < 1) || !(i.earned > 0 || i.active)) return null;
    return { esWd: i.wEs - i.w0 + i.earned * (i.wEf - i.wEs), atWd: i.wDd - i.w0, hpd: i.hpd }; };
  return acts.map(i => ({ id: i.id, name: i.name, phase: i.phase, ...indicators({ bac: i.bac, bcws: i.bac * shareOf(i.es, i.ef, dd, i.wEs, i.wEf, i.wMin), bcwp: i.bac * i.earned, acwp: i.acwp, pf, hpd, ...esAct(i) }) }));
}

/** the report "EVA by cost centre" / "EVA by cost component": one row per centre or component, each with the project-level indicators of that basis; o as evaCompute minus param */
export function evaByCost(o: any, kind: string) {
  const calc = o.cost && o.cost.calc, cm = o.cost && o.cost.cmodel; if (!calc) return [];
  const items = kind === 'component' ? ((calc.model && calc.model.components) || []).map((c: any) => ({ id: c.id, code: c.code, name: c.name, param: { kind: 'component', component: c.id } })) : ((cm && cm.centres) || []).map((c: any) => ({ id: c.id, code: c.code, name: c.name, param: { kind: 'centre', centre: c.id } }));
  return items.map((i: any) => { const r = evaCompute({ ...o, param: i.param }); return r.ok ? { id: i.id, code: i.code, name: i.name, ok: true, ...r.project } : { id: i.id, code: i.code, name: i.name, ok: false, reason: r.reason }; });
}

// the project finish day, as the forensic screens read it: the latest early finish among the work (ties: the last in the list); work ends on the
// day before its exclusive finish index, a start milestone sits on its day, a finish milestone reads the day of the work it closes (actFinishDay)
export function finishDay(p: any, cpm: any): number {
  let best: any = null;
  for (const a of p.activities) if (a.kind !== 'LOE' && a.kind !== 'WBS' && cpm.F[a.id] != null && (best == null || cpm.F[a.id] >= cpm.F[best.id])) best = a;
  if (!best) return Math.max(0, cpm.makespan - 1);
  return cpm.F[best.id] > cpm.S[best.id] ? cpm.F[best.id] - 1 : actFinishDay(best, cpm.F[best.id]);
}
// ---------------------------------------------------------------- the cost forecast and the control trend over versions
// remaining cost at the current plan rates: units x rate x remaining duration of unfinished work, plus the day cost over the remaining project days
export function forecastCost(p: any, acwp = 0) {
  const rates = ratesOf(p), cpm = E.solveCPM(p);
  if (!cpm.ok) return null;
  let rem = 0;
  for (const a of p.activities) {
    if (a.status === 'Complete' || a.kind === 'LOE' || a.kind === 'WBS') continue;
    const d = a.status === 'Active' ? (a.remain ?? a.dur) : a.dur;
    rem += (a.cost > 0 ? a.cost * (a.dur ? d / a.dur : 0) : Object.entries(a.req || {}).reduce((t, [k, n]: [string, any]) => t + (+n || 0) * (rates[k] || 0) * d, 0));
  }
  const cal = p.calendars && p.calendars[p.defaultCal], done = wdIdx(cal, p.dataDate | 0);
  const remDays = Math.max(0, cpm.makespanWd - done);
  return { remaining: r6(rem), time: r6((p.dayCost || 0) * remDays), total: r6(acwp + rem + (p.dayCost || 0) * remDays), makespan: cpm.makespan, makespanWd: cpm.makespanWd, finishDay: finishDay(p, cpm) };
}
// versions: [{ label, cutoff, project, startDate }] oldest first; one row per version: data date, forecast finish, forecast cost, SPI, CPI, EAC
export function evaTrend(versions: any[], { baseline = null, param = { kind: 'cost' }, scope = null, pf = null }: any = {}) {
  const rows: any[] = [];
  for (const v of versions) {
    const r = evaCompute({ project: v.project, baseline: baseline || versions[0].project, startDate: v.startDate, param, scope, pf });
    const fc = forecastCost(v.project, r.ok && r.project ? r.project.acwp || 0 : 0);
    const iso = (d: number | null) => (d == null || !v.startDate ? null : new Date(Date.parse(v.startDate + 'T00:00:00Z') + d * 86400000).toISOString().slice(0, 10));
    rows.push({ label: v.label, cutoff: v.cutoff, ok: r.ok, reason: r.reason || null, finish: iso(fc ? fc.finishDay : null), cost: fc ? fc.total : null, ...(r.ok && r.project ? { spi: r.project.spi, cpi: r.project.cpi, eac: r.project.eac, spit: r.project.spit, bcws: r.project.bcws, bcwp: r.project.bcwp, acwp: r.project.acwp, bac: r.project.bac } : {}) });
  }
  return rows;
}
