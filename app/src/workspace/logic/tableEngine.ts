// F09 table engine: one field catalogue per object view (activities, links, resources, calendars, assignments) with Spider alternative names,
// groups and modifier families, the row model (filter -> sort inside the WBS parent -> phase rows -> collapse / expand level), cell editing with
// validation (the same rules as the property dialog: activityProps.applyProps), autofit and selection statistics. Pure; the window renders it.
//
//   catalog(view, project, ctx)         -> [field]  field = { key, name, alt, group, type, num, unit, editable, w, mods: { exp, cmp, risk }, get(row, mod) }
//   rowsOf(view, project)               -> the object rows (activities, link rows, resources, calendars, assignment rows, cost components, cost centres, materials), each with a stable `id`
//   buildRows(view, project, opts, ctx) -> [{ kind: 'row' | 'group', ... }]   opts = { filterIds, sort: { key, dir }, structure: 'wbs'|'none', collapsed, level }
//   editCell(view, project, rowId, key, text, ctx) -> { project, error }   project = the edited copy (or the input with an error)
// opts.sort is one { key, dir, col } or a list of them (multi-column).
//   colId / parseCol                   'cost|actual|baseline' <-> { key, exp, cmp }
//   autofit(field, rows, fmt), stats(values), formatValue(field, v)
// ctx = { E, cpm, day0, fmtDay(day), unit, compared (a CPM-shaped { S, F } to compare with), spider (true with a Spider source), uf (userFields.computeTable),
//   sp(id) (spiderAnalysis row of an activity), drag(id) ({ h, d } Spider drag), risk (the live Monte Carlo result): the last three are lazy, read only when a column needs them }
import { applyProps, propsOf, activityState, dphOf } from './activityProps.ts';
import { cloneProject, workDaysBetween } from './projectEdit.ts';
import { extOf, setUserValue, coerce, normColor, display as ufDisplay } from './userFields.js';
import { typeColor, typeOf } from './signals.js';
import { spiderOpt } from '../../util/userPrefs.ts';
import { paletteOf } from './ganttPanes.js';
import { pathChain, levelOf, groupKeyOf, blockKeys, wbsLabel, sortWbsPaths } from '../../analysis/gantt/filters.ts';
import { drivingPreds } from '../../analysis/forensics/windows.ts';
import { isoOfDay } from '../../util/dates.ts';
import { makeCtx } from './ctx.js';
import { moneyText } from '../../util/money.ts';
import * as CM from './costModel.js';
import * as CC from './costCentres.ts';
import * as MT from './materials.js';
import { withExt } from './resModel.js';
import { readCentres, centreQuantity } from './resMaster.ts';
import { actRowOf } from './c02common.ts';
import { switchState } from './switches.ts';
import { fieldCalcCols } from '../../plugins/engineList.js';
import { evaCompute, evaActivities } from './eva.ts';
import { managerTexts, messageCounts } from './ganttExtraCols.js';
import { spiderExportFields } from '../../analysis/parity/spiderFloats.ts';
import { setUserField, setRole, gridEditDenied, gridHidden, ROLES as USER_ROLES } from './access.ts';
import { analyseProject, activityCashFlows, activityFinance, normalizeInvestment } from './financeCommands.ts';
import { percentiles, probBy } from '../../analysis/risk/sensitivity.ts';
import { fields as riskFields } from './spiderFields/risk.ts';
import { viewDef, rawTable, rawCell, rawCount, rawEditable, editRawCell } from './tableViews.ts';
import { fields as attrFields } from './spiderFields/attrs.ts';
import * as ASG from './spiderFields/assign.ts';
import { spiderCosts, spiderCostRows } from './spiderFields/cost.ts';
import { engineApi } from '../../engine/engineApi.js';
import { elementCounts } from '../../bim/counts.js';
import { activityPctComplete } from '../../analysis/wbs/wbsRollups.ts';
import { getActivityCodeValue, getResponsibleOf, listCodeTypes } from '../../analysis/codes/activityCodes.ts';

import { actFinishDay } from '../../util/finishDay.js';
export const VIEWS = ['activities', 'links', 'resources', 'calendars', 'assignments', 'costComponents', 'costCentres', 'materials', 'materialSets', 'users', 'project', 'teams'];
// T-01: the other views of the catalogue pane (tableViews.js) are raw: parked Spider tables shown read-only from the import carry, so they have no saved layout of their own
const COST_VIEWS = ['costComponents', 'costCentres', 'materials', 'materialSets'];
// W-14: the users table reads and writes the organisation of F74 (ext.F74.org) through access.js, so every edit keeps its admin check and audit row. ctx.by = who the F74 window acts as.
const orgOf = (project?: any) => { const o = project.ext && project.ext.F74 && project.ext.F74.org; return o && Array.isArray(o.users) ? o : null; };
const isAdminBy = (org?: any, by?: any) => !!by && org.users.some((u?: any) => u && (u.id === by || u.email === by) && u.role === 'admin');
export const canEditUsers = (project?: any, by?: any) => { const org = orgOf(project || {}); return !!org && isAdminBy(org, by); }; // T-02: the Users view is read-only unless the acting user is an admin
const USER_FLAGS = ['notify', 'sendWhole', 'remote', 'openPortfolio'], USER_PRIVATE = ['email', 'addressIn', 'addressOut', 'notes'];
export const GROUPS = ['primary', 'assign', 'materials', 'reserves', 'mc', 'investment', 'eva', 'risk', 'other', 'user'];
export const EXP_MODS = ['plan', 'remaining', 'actual', 'cumulative', 'fixed', 'perHour', 'perVolume', 'profile'];
export const CMP_MODS = ['current', 'baseline', 'compared', 'difference'];
// the first three are the three-point values; the last five are Spider's Select-fields risk modifiers (PRD 12.1). All need a Monte Carlo run (modAvailability.risk): names only.
export const RISK_MODS = ['probable', 'optimistic', 'pessimistic', 'critical', 'target', 'prob3', 'probMC', 'mcOptExpPess'];

export const colId = (c?: any) => [c.key, c.exp && c.exp !== 'plan' ? c.exp : '', c.cmp && c.cmp !== 'current' ? c.cmp : ''].join('|').replace(/\|+$/, '');
export const parseCol = (id?: any) => { const [key, exp, cmp] = String(id).split('|'); return { key, exp: exp || 'plan', cmp: cmp || 'current' }; };

const done = (a?: any) => (a.status === 'Complete' ? a.dur : a.status === 'Active' ? Math.max(0, a.dur - (a.remain != null ? a.remain : a.dur)) : 0);
const rem = (a?: any) => (a.status === 'Complete' ? 0 : a.status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.dur);
const costPlan = (p?: any, a?: any) => (Object.entries(a.req || {}) as [string, any][]).reduce((s: any, [r, u]: any) => { const res = (p.resources || []).find((x?: any) => x.id === r); return s + u * ((res && res.rate) || 0) * (a.dur || 0); }, 0);
const volOf = (a?: any) => (a.volume != null ? a.volume : a.spider && a.spider.volPlan != null ? a.spider.volPlan : null);
const calOf = (p?: any, a?: any) => (p.calendars || {})[a.cal || p.defaultCal] || (p.calendars || {})[p.defaultCal];
const hpdOf = (p?: any, a?: any) => (calOf(p, a) || {}).hoursPerDay || 8;
// links as the Predecessors column writes them (Workspace option: the type and lag in the Preceding / Succeeding columns)
const linkText = (links?: any, sep = ', ') => (links || []).map((l?: any) => l.id + (!spiderOpt('linksInPredSucc', true) ? '' : ((l.type && l.type !== 'FS') ? l.type : '') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : ''))).join(sep);
// a Spider project's variable-load assignments (Variable = Yes): ASSUMED from one export (a hammock), Spider lists them last in f_Resources
const varCache = new WeakMap();
const varAssigns = (p?: any) => { let v = varCache.get(p); if (!v) varCache.set(p, v = new Set(((p.spiderSource || {}).assigns || []).filter((r?: any) => String(r.Variable) === 'Yes').map((r?: any) => r.OperCode + '' + r.ResCode))); return v; };
const succCache = new WeakMap();
const succsOf = (p?: any) => { let m = succCache.get(p); if (!m) { m = new Map<any, any>(); for (const a of p.activities || []) for (const l of a.preds || []) { if (!m.has(l.id)) m.set(l.id, []); m.get(l.id).push({ ...l, id: a.id, ...(a.kind === 'LOE' ? { loe: true } : {}) }); }
  // a Spider project lists the successors in the order of its links table (the exports), a day-grid project in activity order
  const ord = p.spiderSource && Array.isArray(p.spiderSource.links) ? p.spiderSource.links : null, at = new Map<any, any>();
  if (ord) { ord.forEach((l?: any, i?: any) => { const k = l.PredCode + '\u0001' + l.SuccCode; if (!at.has(k)) at.set(k, i); }); for (const [pid, ls] of m) ls.sort((x?: any, y?: any) => (at.get(pid + '\u0001' + x.id) ?? 1e9) - (at.get(pid + '\u0001' + y.id) ?? 1e9)); }
  succCache.set(p, m); } return m; };

// The cost calculation behind the cost views and the cost-centre columns: F32 cost model, F58 centres, F59 materials on the schedule the screens show
// (ctx.cpm, day 0 = ctx.day0). Cached on the project object, so the activity table pays for it only when a cost column is on screen; null without a schedule.
const costCache = new WeakMap();
function costOf(project?: any, ctx?: any) {
  const cpm = ctx.cpm;
  if (!cpm || !cpm.S) return null;
  const hit = costCache.get(project);
  if (hit && hit.cpm === cpm) return hit;
  const ext = project.ext || {}, cx = makeCtx(project, cpm, ctx.day0 != null ? isoOfDay(ctx.day0, 0) : project.startDate);
  const cm = CM.normalizeModel(ext.F32, project), cent = CC.normalizeCentres(ext.F58), mats = MT.normalizeMaterials(ext.F59);
  const calc = CM.calcModel(cm, cx, { materials: mats });
  const out = { cpm, cx, cm, cent, mats, calc, cv: CC.centreValues(calc, cent), roll: new Map(CC.rollup(calc, cent, 'activity').rows.map((r?: any) => [r.key, r.cells])) };
  costCache.set(project, out); return out;
}
// Select fields "Cost components" / "Materials" / "Material sets" / "Material centers": per activity, per object, split actual (before the data date) /
// remaining, with the line's basis (cost) or entry mode (material) for the Fixed / Profile expenditure types. Built once per costOf result.
function objOf(project?: any, ctx?: any) {
  const k = costOf(project, ctx); if (!k) return null;
  if (k.obj) return k.obj;
  const dd = k.cx.dd, put = (m?: any, key?: any, v?: any, t?: any, kind?: any) => { const r = m.get(key) || { actual: 0, planned: 0, total: 0, fixed: 0, profile: 0 }; if (t < dd) r.actual += v; else r.planned += v; r.total += v; if (kind === 'fixed') r.fixed += v; if (kind === 'profile') r.profile += v; m.set(key, r); };
  const comp = new Map<any, any>(), cent = new Map<any, any>(), mat = new Map<any, any>(), set = new Map<any, any>(), cons = new Map<any, any>(), sup = new Map<any, any>(), tot = new Map<any, any>(), cs = k.cent.centres.filter((c?: any) => !c.derived), basis = new Map(k.cm.components.map((c?: any) => [c.id, c.basis]));
  for (const ln of k.calc.lines) if (ln.act) { // a cost line is already split at the data date
    const key = ln.act + '\u0001' + ln.comp, r = comp.get(key) || { actual: 0, planned: 0, total: 0, fixed: 0, profile: 0 };
    r.actual += ln.actual; r.planned += ln.planned; r.total += ln.total; if (basis.get(ln.comp) === 'fixed') r.fixed += ln.total; comp.set(key, r);
    // cost centre: money, or the quantity when the centre ignores the unit cost (as CC.rollup), split at the data date like the line
    const cid = CC.centreOfLine(k.cent.centres, ln) || 'none', c = cs.find((x?: any) => x.id === cid), v = c && c.ignoreUnitCost ? ln.qty : ln.total, f = ln.total ? ln.actual / ln.total : 0;
    const ck = ln.act + '\u0001' + cid, cr = cent.get(ck) || { actual: 0, planned: 0, total: 0, fixed: 0, profile: 0 }; cr.actual += v * f; cr.planned += v * (1 - f); cr.total += v; cent.set(ck, cr);
  }
  const entry = new Map(k.mats.entries.map((e?: any) => [e.id, e])), kit = new Map(k.mats.sets.map((s?: any) => [s.id, s]));
  let ev: any[] = []; try { ev = MT.consumptionEvents(k.mats, k.cx); } catch { ev = []; }
  for (const e of ev) if (e.act && e.qty) { // an activity's own supply is negative consumption (a hammock that supplies water)
    put(e.qty > 0 ? cons : sup, e.act, Math.abs(e.qty), e.t, e.mode); put(tot, e.act, Math.abs(e.qty), e.t, e.mode);
  }
  for (const e of ev) if (e.act && e.qty > 0) {
    put(mat, e.act + '\u0001' + e.mat, e.qty, e.t, e.mode);
    const s = kit.get(((entry.get(e.entry) || {}) as any).mat); if (s) put(set, e.act + '\u0001' + (s as any).id, e.qty / MT.setQty(s, e.mat) / Math.max(1, (s as any).members.length), e.t, e.mode);
  }
  return (k.obj = { comp, cent, mat, set, cons, sup, tot });
}
// one expenditure type of an object value: actual / remaining / cumulative (the default) / fixed / profile, per hour and per volume unit of the cumulative
const objExp = (project?: any, a?: any, r?: any, mod?: any, ctx?: any) => (r == null ? null : mod === 'actual' ? r.actual : mod === 'remaining' ? r.planned : mod === 'fixed' ? r.fixed : mod === 'profile' ? r.profile
  : mod === 'perHour' || mod === 'perVolume' ? expVal(project, a, r.total, mod, ctx) : r.total);
// T-03: the per-activity investment columns (ctx.invest, the "Per-activity investment columns" toggle of the chooser), one analysis per project and schedule
const invCache = new WeakMap(), finRows = (fin?: any) => [...activityFinance(fin).values()]; // RS-FLD.4: Rust (engineApi.fieldsFinance) or this JS
function invOf(project?: any, ctx?: any) {
  const cpm = ctx.cpm; if (!cpm || !cpm.S) return null;
  const hit = invCache.get(project); if (hit && hit.cpm === cpm && hit.dd === project.dataDate) return hit.map; // the [Remaining] values move with the data date
  let map: any = null; try { const fin = activityCashFlows(project, cpm, isoOfDay(ctx.day0 != null ? ctx.day0 : 0, 0)), r = engineApi.fieldsFinance(fin, finRows); map = new Map(fin.acts.map(([id]: any, i?: any) => [id, r[i]])); } catch { map = null; }
  invCache.set(project, { cpm, dd: project.dataDate, map }); return map;
}
/** T-03: the NPV / IRR / MIRR fields (project row and per activity) need a discount rate; the chooser lists them disabled with the reason when the project has none. */
export const RATE_FIELDS = ['actNpv', 'actIrr', 'actMirr', 'actNpvPlan', 'actIrrPlan', 'npv', 'irr', 'mirr'];
export const hasDiscountRate = (project?: any) => { const e = normalizeInvestment(((project || {}).ext || {}).F73 || { src: 'project' }, project); return !!e.settings.useDiscount && e.comps.some((c?: any) => (c.rate ?? 8) > 0); };
const yn = (v?: any) => (v ? 'Yes' : 'No');
const YN = [{ value: 'Yes', label: 'Yes' }, { value: 'No', label: 'No' }];

/** Which modifier families a project can honour, with the reason when not (shown disabled in the chooser). */
export function modAvailability(project?: any, ctx: any = {}) {
  const acts = project.activities || [];
  return {
    fixed: acts.some((a?: any) => a.fixedCost != null) ? '' : 'no fixed costs in this project',
    profile: 'cost profiles are not part of the day-grid model',
    perVolume: acts.some((a?: any) => volOf(a) != null) ? '' : 'no volumes in this project',
    baseline: acts.some((a?: any) => a.blStart != null || a.blFinish != null) ? '' : 'no baseline dates (import a P6 file with a baseline)',
    compared: ctx.compared && ctx.compared.S ? '' : 'no compared schedule (accept an agent proposal or restore a scenario)',
    difference: acts.some((a?: any) => a.blStart != null) || (ctx.compared && ctx.compared.S) ? '' : 'needs a baseline or a compared schedule',
    risk: 'needs a Monte Carlo run (Risk)',
  };
}

// expenditure modifier of a plan value (cost or volume) on one activity
function expVal(p?: any, a?: any, plan?: any, mod?: any, ctx?: any) {
  if (plan == null) return null;
  const f = a.dur > 0 ? done(a) / a.dur : (a.status === 'Complete' ? 1 : 0);
  switch (mod) {
    case 'actual': return plan * f;
    case 'remaining': return plan * (1 - f);
    case 'cumulative': return plan;
    case 'fixed': return a.fixedCost != null ? a.fixedCost : 0;
    case 'perHour': { const h = (a.dur || 0) * ((ctx.hpd && ctx.hpd(a)) || 8); return h ? plan / h : null; }
    case 'perVolume': { const v = volOf(a); return v ? plan / v : null; }
    default: return plan;
  }
}
// comparison modifier of a day-index date or a duration
function cmpDay(p?: any, a?: any, cur?: any, kind?: any, mod?: any, ctx?: any) {
  if (mod === 'current' || !mod) return cur;
  const bl = kind === 'start' ? a.blStart : kind === 'finish' ? (a.blFinish != null ? actFinishDay(a, a.blFinish) : null) : (a.blStart != null && a.blFinish != null ? workDaysBetween(calOf(p, a), a.blStart, a.blFinish) : null);
  const cmpv = ctx.compared && ctx.compared.S ? (kind === 'start' ? ctx.compared.S[a.id] : kind === 'finish' ? (ctx.compared.F[a.id] != null ? actFinishDay(a, ctx.compared.F[a.id]) : null) : (ctx.compared.F[a.id] != null ? workDaysBetween(calOf(p, a), ctx.compared.S[a.id], ctx.compared.F[a.id]) : null)) : null;
  if (mod === 'baseline') return bl != null ? bl : null;
  if (mod === 'compared') return cmpv != null ? cmpv : null;
  const ref = bl != null ? bl : cmpv;
  if (ref == null || cur == null) return null;
  return kind === 'dur' ? cur - ref : (cur >= ref ? workDaysBetween(calOf(p, a), ref, cur) : -workDaysBetween(calOf(p, a), cur, ref)); // difference in working days, + = later
}

// F23 / ACT-002: the Spider `oper` fields (PRD 5.3) that the day grid or the Spider source holds, read-only here (written in F01 / F04 / F69).
// Model first (the day-grid flag), then the Spider source row; a project with neither reads No / blank.
const pctCache = new WeakMap(); // a Monte Carlo result -> its finish percentiles per tracked activity (sorting 5000 iterations once, not per cell)
const pctsOf = (risk?: any, k?: any) => { let m = pctCache.get(risk); if (!m) pctCache.set(risk, m = new Map<any, any>()); if (!m.has(k)) m.set(k, percentiles(risk, k)); return m.get(k); };
const p80Of = (risk?: any, k?: any) => pctsOf(risk, k)[80];
/** T-03 "Risk modifier values" of the chooser: one row per risk of the Monte Carlo run, shown with its name in brackets. ASSUMED: the value is the probability of the risk, "+12.0 % (R1)"; Spider's own format is not documented. */
export const riskModifierValues = (risk?: any) => (risk && Array.isArray(risk.events) ? risk.events.slice(0, 50).map((e?: any) => ({ name: String(e.id), shown: '+' + (Number(e.prob) || 0).toFixed(1) + ' % (' + e.id + ')' })) : []);
const evaCache = new WeakMap();
const evaVia = (input?: any) => engineApi.fieldsEva(input, evaActivities); // RS-FLD.4: the activity rows in Rust, evaActivities as the fallback
const costVia = (input?: any) => engineApi.fieldsCost(input, spiderCostRows); // RS-FLD.4: the Spider cost rows in Rust, spiderCostRows as the fallback
const evaRows = (project?: any, cpm?: any) => { if (!cpm || !cpm.S) return new Map<any, any>(); // like the cost columns: nothing until the schedule is solved
  const hit = evaCache.get(project); if (hit && hit.cpm === cpm && hit.dd === project.dataDate) return hit.m; // like invOf: a re-solve or a data-date move recomputes
  let r: any; try { r = evaCompute({ project, activityRows: evaVia }); } catch { r = null; } const m = new Map(r && r.ok ? r.activities.map((x?: any) => [x.id, x]) : []); evaCache.set(project, { cpm, dd: project.dataDate, m }); return m; };
// the Spider minute-CPM row of an activity (a day-grid float row has no moments) and one of its moments as a day index from ctx.day0 (last = the last working day of a finish)
const spRowOf = (ctx?: any, a?: any) => { const r = ctx.sp && ctx.day0 != null ? ctx.sp(a.id) : null; return r && r.ES != null ? r : null; };
const spDay = (ctx?: any, a?: any, k?: any, last?: any) => { const r = spRowOf(ctx, a), ms = r ? r[k] : null; return ms == null ? undefined : Math.floor((ms - (last && a.dur > 0 ? 1 : 0) - ctx.day0) / 86400000); };
function operFields(F?: any, project?: any, ctx?: any, cpm?: any) {
  const cell = (a?: any, col?: any) => { const r = project.spiderSource && actRowOf(project.spiderSource, a.id); return r && r[col] != null ? String(r[col]) : ''; };
  const flag = (a?: any, model?: any, col?: any) => (model !== undefined ? yn(!!model) : /^(yes|true|1)$/i.test(cell(a, col)) ? 'Yes' : 'No');
  const num = (model?: any, a?: any, col?: any) => { if (model != null) return model; const c = cell(a, col); return c !== '' && Number.isFinite(Number(c)) ? Number(c) : null; };
  const intr = (a?: any) => a.intr;
  const iso = (d?: any) => (d == null ? '' : isoOfDay(ctx.day0 || 0, d));
  const early = (key?: any, name?: any, alt?: any, pick?: any, last?: any) => F(key, name, alt, 'primary', 'date', { w: 84, get: (a?: any) => { const d = spDay(ctx, a, pick, last); if (d !== undefined) return d; const v = cpm[pick] ? cpm[pick][a.id] : null; return v == null ? null : last ? actFinishDay(a, v) : v; } });
  const eva = (key?: any, name?: any, alt?: any, k?: any) => F(key, name, alt, 'eva', k === 'cpi' || k === 'spi' ? 'number' : 'money', { w: 84, get: (a?: any) => { const x = evaRows(project, cpm).get(a.id); return x && x[k] != null ? x[k] : null; } });
  const pct = (v?: any) => (v == null || !Number.isFinite(v) ? null : v * 100);
  const evaF = (key?: any, name?: any, alt?: any, pick?: any, type = 'number') => F(key, name, alt, 'eva', type, { w: 84, get: (a?: any) => { const x = evaRows(project, cpm).get(a.id), v = x ? pick(x) : null; return v == null || !Number.isFinite(v) ? null : v; } });
  // Spider analysis columns (read-only, from results the app already computed; blank without that result)
  // a Spider project's row carries the export fields; a day grid row (reserveView.daygridAnalysis) carries the float set they are made from
  const spv = (a?: any, alt?: any) => { const r = ctx.sp ? ctx.sp(a.id) : null, x = r ? r.fields || spiderExportFields(r) : null, v = x ? x[alt] : null; return v == null || v === '' ? null : v; };
  const spf = (key?: any, name?: any, alt?: any, type?: any, w = 70, group = 'reserves') => F(key, name, alt, group, type, { w, get: (a?: any) => spv(a, alt) });
  const dragF = (key?: any, name?: any, alt?: any, k?: any) => F(key, name, alt, 'reserves', 'number', { w: 70, get: (a?: any) => { const d = ctx.drag ? ctx.drag(a.id) : null; return d && d[k] != null ? d[k] : null; } });
  const tracked = (a?: any) => (ctx.risk && ctx.risk.tracked ? ctx.risk.tracked.indexOf(a.id) : -1);
  return [
    spf('critType', 'Critical type', 'f_CritType', 'text'),
    spf('delayReason', 'Delay reason', 'f_DelayReason', 'text', 240),
    dragF('dragH', 'Drag, hours', 'f_DRAGH', 'h'), dragF('dragD', 'Drag, days', 'f_DRAGD', 'd'),
    spf('flexStartH', 'Flex start, hours', 'f_FlexStartH', 'number'), spf('flexStartD', 'Flex start, days', 'f_FlexStartD', 'number'),
    spf('flexFinH', 'Flex finish, hours', 'f_FlexFinH', 'number'), spf('flexFinD', 'Flex finish, days', 'f_FlexFinD', 'number'),
    spf('superH', 'Super reserve, hours', 'ReservSuperH', 'number'), spf('superD', 'Super reserve, days', 'ReservSuperD', 'number'),
    spf('finFloatH', 'Finish float, hours', 'ReservFinH', 'number'), spf('finFloatD', 'Finish float, days', 'ReservFinD', 'number'),
    // RS-FLD.2: the rest of the Spider float set in hours, the signed (negative) floats and the working days (spiderFloats.js spiderExportFields)
    // the Days twins of the floats: the Spider float set's days (a Spider or day-grid float row), else the day-grid CPM floats
    F('tfD', 'Total float, days', 'ReservD', 'reserves', 'number', { w: 70, get: (a?: any) => spv(a, 'ReservD') ?? (cpm.TF ? cpm.TF[a.id] ?? null : null) }),
    F('ffD', 'Free float, days', 'f_FreeReservD', 'reserves', 'number', { w: 70, get: (a?: any) => spv(a, 'f_FreeReservD') ?? (ctx.ff ? ctx.ff[a.id] ?? null : null) }),
    spf('tfH', 'Total float, hours', 'Reserv', 'number'), spf('ffH', 'Free float, hours', 'f_FreeReservH', 'number'), spf('tfNumDays', 'Total float, number of days', 'f_ReservNumDays', 'number'),
    spf('negStartH', 'Negative float, start, hours', 'f_ReservNegStartH', 'number'), spf('negStartD', 'Negative float, start, days', 'f_ReservNegStartD', 'number'),
    spf('negFinH', 'Negative float, finish, hours', 'f_ReservNegFinH', 'number'), spf('negFinD', 'Negative float, finish, days', 'f_ReservNegFinD', 'number'),
    spf('numDays', 'Number of working days', 'NumDays', 'number', 70, 'primary'),
    // ASSUMED: NumDays counts [ES, EF) = the remaining work, so the actual days are the day grid's done working days and the cumulative their sum
    F('numDaysFact', 'Number of working days, actual', 'NumDaysFact', 'primary', 'number', { w: 70, get: (a?: any) => done(a) }),
    F('numDaysSum', 'Number of working days, cumulative', 'NumDaysSum', 'primary', 'number', { w: 70, get: (a?: any) => { const v = spv(a, 'NumDays'); return v == null ? null : Number(v) + done(a); } }),
    // ASSUMED: Spider writes f_SwitchCondition "Yes" on every activity row (1711 of 1711 in the real exports) and the PRD does not say what it means: shown as the Switch
    // formula when there is one, else the source cell, else "Yes" (unconditionally on).
    F('swCond', 'Switch condition', 'f_SwitchCondition', 'other', 'text', { w: 120, get: (a?: any) => (dphOf(a) === 'Switch' && a.sw && a.sw.mode === 'formula' && a.sw.formula) || cell(a, 'f_SwitchCondition') || 'Yes' }),
    // Monte Carlo result of the open version: the share of iterations in which the activity is critical (Spider 0..1) and, for a tracked activity, its P80 finish.
    // ASSUMED: ProbTerm = the P80 date of the simulated finish, shown as the last working day like Fin (the trend table takes the same P80); Spider's own activity ProbTerm is blank in every export.
    F('critIndex', 'Criticality index', 'f_CritIndex', 'reserves', 'number', { w: 70, mc: true, get: (a?: any) => { const c = ctx.risk && ctx.risk.crit; return c && c[a.id] != null ? c[a.id] : null; } }),
    F('probTerm', 'Probable term (P80)', 'ProbTerm', 'mc', 'isodate', { w: 96, mc: true, get: (a?: any) => { const k = tracked(a); if (k < 0) return ''; const p = p80Of(ctx.risk, k); return p == null ? '' : iso(actFinishDay(a, p)); } }),
    // T-03 Monte Carlo group: the P50 / P80 finish of a tracked activity (last working day) and the probability of meeting its term. ASSUMED: field names f_P50Fin / f_P80Fin / f_ProbTermPct are ours (Spider has none documented);
    // "term" = the target finish when the activity has one, else its CPM finish; the value is the share of iterations that finish on or before it, in percent.
    F('mcP50', 'P50 finish', 'f_P50Fin', 'mc', 'isodate', { w: 96, mc: true, get: (a?: any) => { const k = tracked(a); if (k < 0) return ''; const p = pctsOf(ctx.risk, k)[50]; return p == null ? '' : iso(actFinishDay(a, p)); } }),
    F('mcP80', 'P80 finish', 'f_P80Fin', 'mc', 'isodate', { w: 96, mc: true, get: (a?: any) => { const k = tracked(a); if (k < 0) return ''; const p = p80Of(ctx.risk, k); return p == null ? '' : iso(actFinishDay(a, p)); } }),
    F('probTermPct', 'Prob. term, %', 'f_ProbTermPct', 'mc', 'number', { w: 80, mc: true, get: (a?: any) => { const k = tracked(a); if (k < 0) return null; const t = a.targetFin != null ? a.targetFin - 1 : cpm.F && cpm.F[a.id] != null ? cpm.F[a.id] - 1 : null; const p = t == null ? null : probBy(ctx.risk, k, t); return p == null ? null : Math.round(p * 10000) / 100; } }),
    F('split', 'Split', 'Split', 'other', 'enum', { w: 60, options: YN, get: (a?: any) => flag(a, intr(a) && intr(a).split, 'Split') }),
    F('contWork', 'Continuous work', 'f_ContinuousWork', 'other', 'enum', { w: 70, options: YN, get: (a?: any) => flag(a, intr(a) && intr(a).continuous, 'f_ContinuousWork') }),
    // Spider: f_InterruptNotLong is the Yes / No switch (every export writes No), the minimum chunk is f_InterruptNotLongDur
    F('minChunkOn', 'Restrict interruptions', 'f_InterruptNotLong', 'other', 'enum', { w: 64, options: YN, get: (a?: any) => flag(a, intr(a) && intr(a).minChunk > 0 ? true : undefined, 'f_InterruptNotLong') }),
    F('minChunk', 'Min. chunk', 'f_InterruptNotLongDur', 'other', 'number', { w: 64, get: (a?: any) => num(intr(a) && intr(a).minChunk > 0 ? intr(a).minChunk : null, a, 'f_InterruptNotLongDur') }),
    F('minChunkUnit', 'Min. chunk unit', 'f_InterruptNotLongUnit', 'other', 'text', { w: 64, get: (a?: any) => (intr(a) && intr(a).minChunk > 0 ? intr(a).minChunkUnit || 'Hour' : cell(a, 'f_InterruptNotLongUnit')) }),
    F('relPrior', 'Relative priority', 'f_PriorRelative', 'other', 'number', { w: 64, get: (a?: any) => num(a.relPriority, a, 'f_PriorRelative') }),
    F('adjusted', 'Adjusted duration', 'f_Adjusted', 'other', 'text', { w: 64, get: (a?: any) => cell(a, 'f_Adjusted') }), // the day grid has no adjusted-duration flag: source only
    F('multSpend', 'Scalable (MultSpend)', 'MultSpend', 'other', 'enum', { w: 70, options: YN, get: (a?: any) => flag(a, a.scalable, 'MultSpend') }),
    F('keyVol', 'Key volume', 'f_KeyVolume', 'other', 'enum', { w: 64, options: YN, get: (a?: any) => flag(a, a.keyVol, 'f_KeyVolume') }),
    F('satellite', 'Satellite', 'f_IsSatellite', 'other', 'enum', { w: 64, options: YN, get: (a?: any) => flag(a, a.satellite, 'f_IsSatellite') }),
    F('canceled', 'Cancelled', 'f_Canceled', 'other', 'enum', { w: 64, options: YN, get: (a?: any) => flag(a, a.cancelled, 'f_Canceled') }),
    F('targetStart', 'Target start', 'TargetStart', 'primary', 'isodate', { w: 96, get: (a?: any) => iso(a.targetStart) }),
    F('targetFin', 'Target finish', 'TargetFin', 'primary', 'isodate', { w: 96, get: (a?: any) => (a.targetFin == null ? '' : iso(a.targetFin - 1)) }), // stored exclusive, shown as the last working day
    F('riskCode', 'Risk code', 'RiskCode', 'risk', 'text', { w: 70, get: (a?: any) => (a.riskCode == null ? '' : String(a.riskCode)) }),
    F('doMC', 'In Monte Carlo', 'f_DoMC', 'risk', 'enum', { w: 70, options: YN, get: (a?: any) => flag(a, dphOf(a) === 'Trigger' ? (a.trig || {}).mc !== false : a.mc, 'f_DoMC') }),
    F('trigProb', 'Trigger probability', 'f_TriggerProb', 'risk', 'number', { w: 70, get: (a?: any) => (dphOf(a) === 'Trigger' && a.trig && a.trig.prob != null ? +a.trig.prob : null) }),
    F('swState', 'Switch state', 'f_SwitchState', 'other', 'text', { w: 70, get: (a?: any) => (dphOf(a) === 'Switch' ? switchState(project, a) : '') }),
    F('formula', 'Switch formula', 'Formula', 'other', 'text', { w: 140, get: (a?: any) => (a.sw && a.sw.mode === 'formula' && a.sw.formula) || '' }),
    early('asapStart', 'ASAP start', 'AsapStart', 'ES'), early('asapFin', 'ASAP finish', 'AsapFin', 'EF', true),
    early('alapStart', 'ALAP start', 'AlapStart', 'LS'), early('alapFin', 'ALAP finish', 'AlapFin', 'LF', true),
    eva('acwp', 'ACWP', 'ACWP', 'acwp'), eva('bcwp', 'BCWP', 'BCWP', 'bcwp'), eva('bcws', 'BCWS', 'BCWS', 'bcws'), eva('cv', 'Cost variance', 'CV', 'cv'), eva('cpi', 'CPI', 'CPI', 'cpi'), eva('spi', 'SPI', 'SPI', 'spi'),
    // RS-FLD.2: the rest of Spider's Earned Value indicators per activity (eva.js indicators; help idh_costanal: the % fields are x 100, %Sc = BCWS / BAC, %A = BCWP / BAC).
    // ASSUMED until checked on an export: CV% = CV / ACWP x 100 as the help writes it (eva.js cvPct divides by BCWP, the PMI form).
    evaF('psc', 'PSc', 'f_PSc', (x?: any) => pct(x.psc)), evaF('psp', 'PSp', 'f_PSp', (x?: any) => pct(x.psp)), evaF('spiPct', 'SPI%', 'SPI%', (x?: any) => pct(x.spi)), evaF('cpiPct', 'CPI%', 'CPI%', (x?: any) => pct(x.cpi)),
    evaF('svPct', 'SV%', 'SV%', (x?: any) => pct(x.svPct)), evaF('cvPct', 'CV%', 'CV%', (x?: any) => (x.cv == null || !x.acwp ? null : pct(x.cv / x.acwp))), evaF('tcpi', 'TCPI', 'f_TCPI', (x?: any) => x.tcpi),
    evaF('pf', 'PF', 'f_PF', (x?: any) => x.pf), evaF('vac', 'VAC', 'f_VAC', (x?: any) => x.vac, 'money'), evaF('vacPct', 'VAC%', 'f_VAC%', (x?: any) => pct(x.vacPct)), evaF('eac', 'EAC', 'f_EAC', (x?: any) => x.eac, 'money'),
    // earned schedule per activity (eva.js esAct, started and unfinished only). ASSUMED (no export carries them): ES in working days from the project start, SPI(t) x 100 as the help writes it
    evaF('esWd', 'ES', 'f_ES', (x?: any) => x.esWd), evaF('spit', 'SPI(t)', 'f_SPI', (x?: any) => pct(x.spit)), evaF('svtD', 'SV(t), Days', 'f_DeviationD', (x?: any) => x.svtWd), evaF('svtH', 'SV(t), Hours', 'f_DeviationH', (x?: any) => x.svtHours),
  ];
}

/** The field catalogue of a view. Every field: key (stable), name, alt (Spider field name), group, type, editable, default width. */
export function catalog(view?: any, project?: any, ctx: any = {}): any {
  const F = (key?: any, name?: any, alt?: any, group?: any, type?: any, o: any = {}) => ({ key, name, alt, group, type, num: type === 'number' || type === 'duration' || type === 'money', editable: false, w: 90, mods: {}, ...o });
  const cpm = ctx.cpm || {}, unit = ctx.unit || 'wd';
  if (view === 'activities') {
    // remaining work: a Spider project's is the duration its minute CPM schedules (hours, and days of the activity's mean working day), else the day grid's
    const remH = (a?: any) => { const r = spRowOf(ctx, a); return r && r.durH != null ? r.durH : rem(a) * hpdOf(project, a); }, remOf = (a?: any) => { const r = spRowOf(ctx, a); return r && r.durD != null ? r.durD : rem(a); };
    // a Spider project's costs from its cost tables (spiderFields/cost.js: remaining / actual / total), else the day grid's rate card
    let spc: any; const spCost = (a?: any) => { if (spc === undefined) spc = spiderCosts(project, remH, costVia); return spc ? spc.get(a.id) : null; }, costOf = (a?: any) => { const c = spCost(a); return c ? c.total : costPlan(project, a); };
    const S = (a?: any) => (cpm.S ? cpm.S[a.id] : null), Fi = (a?: any) => { const f = cpm.F ? cpm.F[a.id] : null; return f == null ? null : spRowOf(ctx, a) ? f - (a.dur > 0 ? 1 : 0) : actFinishDay(a, f); };
    // ^ a Spider row's day grid (spiderLevel.js cpmForApp) already puts a milestone on its own day; the engine's sits on the morning after (WF-T21)
    const list = [
      F('id', 'ID', 'Code', 'primary', 'text', { editable: !ctx.spider, w: 64, frozen: true, form: 'code' }),
      F('name', 'Activity', 'Name', 'primary', 'text', { editable: true, w: 220, frozen: true, form: 'name' }),
      F('shortName', 'Short name', 'ShortName', 'primary', 'text', { editable: true, w: 90, form: 'shortName' }),
      F('dur', 'Dur', 'DurPlan', 'primary', 'duration', { editable: true, w: 56, unit, form: 'dur', mods: { cmp: true, risk: true }, get: (a?: any, m?: any) => cmpDay(project, a, a.dur, 'dur', m.cmp, ctx) }),
      F('durFact', 'Duration, fact', 'DurFact', 'primary', 'duration', { w: 64, unit, get: (a?: any) => done(a) }),
      F('durSum', 'Duration, total', 'DurSum', 'primary', 'duration', { w: 64, unit, get: (a?: any) => done(a) + remOf(a) }),
      F('remain', 'Duration, remaining', 'DurRem', 'primary', 'duration', { w: 64, unit, get: (a?: any) => remOf(a) }),
      F('start', 'Start', 'Start', 'primary', 'date', { w: 84, mods: { cmp: true }, get: (a?: any, m?: any) => cmpDay(project, a, S(a), 'start', m.cmp, ctx) }),
      F('finish', 'Finish', 'Fin', 'primary', 'date', { w: 84, mods: { cmp: true, risk: true }, get: (a?: any, m?: any) => cmpDay(project, a, Fi(a), 'finish', m.cmp, ctx) }),
      // the CPM dates under a levelled plan (ctx.early, else the schedule on screen); an ALAP activity's are its late dates, as Spider (spiderLevel.js cpmES)
      F('earlyStart', 'Start [Early]', 'EarlyStart', 'primary', 'date', { w: 84, get: (a?: any) => { const d = spDay(ctx, a, 'ES'); if (d !== undefined) return d; const e = ctx.early || cpm; return e.S ? e.S[a.id] : null; } }),
      F('earlyFin', 'Finish [Early]', 'EarlyFin', 'primary', 'date', { w: 84, get: (a?: any) => { const d = spDay(ctx, a, 'EF', true); if (d !== undefined) return d; const e = ctx.early || cpm; return e.F && e.F[a.id] != null ? actFinishDay(a, e.F[a.id]) : null; } }),
      F('snet', 'Start [NET]', 'StartDir', 'primary', 'isodate', { editable: true, w: 96, form: 'snet' }),
      F('fnlt', 'Finish [NLT]', 'FinDir', 'primary', 'isodate', { editable: true, w: 96, form: 'fnlt' }),
      F('cal', 'Calendar', 'Calen', 'primary', 'enum', { editable: true, w: 80, form: 'cal', options: (Object.values(project.calendars || {}) as any[]).map((c?: any) => ({ value: c.id, label: c.id + ' · ' + (c.name || c.id) })) }),
      F('alap', 'Scheduling', 'Alap', 'primary', 'enum', { editable: true, w: 70, form: 'alap', options: [{ value: 'ASAP', label: 'ASAP' }, { value: 'ALAP', label: 'ALAP' }], get: (a?: any) => ([a.cstr, a.cstr2].some((c?: any) => c && c.type === 'ALAP') ? 'ALAP' : 'ASAP') }),
      F('dph', 'Type', 'DPH', 'primary', 'enum', { editable: true, w: 80, form: 'dph', options: ['Duration', 'Productivity', 'Milestone', 'Hammock'].map((v?: any) => ({ value: v, label: v })), get: (a?: any) => dphOf(a) }),
      F('priority', 'Priority', 'Prior', 'primary', 'number', { editable: true, w: 60, form: 'priority' }),
      F('volume', 'Volume', 'VolPlan', 'primary', 'number', { editable: true, w: 70, form: 'volume', mods: { exp: true }, get: (a?: any, m?: any) => expVal(project, a, volOf(a), m.exp, ctx) }),
      F('volFact', 'Volume, fact', 'VolFact', 'primary', 'number', { w: 70, get: (a?: any) => expVal(project, a, volOf(a), 'actual', ctx) }),
      F('volSum', 'Volume, total', 'VolSum', 'primary', 'number', { w: 70, get: (a?: any) => volOf(a) }),
      F('volUnit', 'Volume unit', 'Unit', 'primary', 'text', { editable: true, w: 60, form: 'volUnit' }),
      F('wbs', 'WBS', 'WBS', 'primary', 'text', { editable: true, w: 160, form: 'wbs' }),
      F('pct', '% Complete', 'PctComp', 'primary', 'number', { w: 62, get: (a?: any) => Math.round(activityPctComplete(a) * 10) / 10 }),
      F('responsible', 'Responsible', 'Responsible', 'primary', 'text', { w: 110, get: (a?: any) => getResponsibleOf(project, a) }),
      F('state', 'State', 'State', 'primary', 'text', { w: 86, get: (a?: any) => ({ notStarted: 'Not started', inProgress: 'In progress', interrupted: 'Interrupted', completed: 'Completed', cancelled: 'Cancelled' })[activityState(a, project).key] }),
      F('factStart', 'FactStart', 'FactStart', 'primary', 'isodate', { editable: true, w: 96, form: 'factStart' }),
      F('factFin', 'FactFin', 'FactFin', 'primary', 'isodate', { editable: true, w: 96, form: 'factFin' }),
      F('color', 'Colour', 'Color', 'primary', 'color', { editable: true, w: 96, form: 'color' }),
      // T-04: the colour of the activity type (F52 table, else the bar palette) beside the own colour that overrides it. ASSUMED: Spider stores a colour number, shown here as hex; read-only (the type table owns it).
      F('typeColor', 'Type colour', 'f_TypeColor', 'primary', 'color', { w: 188, why: 'type_colour_ro', from: (a?: any) => typeOf(a), get: (a?: any) => typeColor(project.ext, a, paletteOf(project.ext)) }),
      F('notes', 'Notes', 'Notes', 'primary', 'text', { editable: true, w: 160, form: 'notes' }),
      F('tf', 'TF', 'Reserv', 'reserves', 'duration', { w: 48, unit, get: (a?: any) => (cpm.TF ? cpm.TF[a.id] : null) }),
      F('ff', 'Free float', 'f_FreeReservH', 'reserves', 'duration', { short: 'FF', w: 56, unit, get: (a?: any) => (ctx.ff ? ctx.ff[a.id] : null) }),
      F('critical', 'Critical', 'f_Critical', 'reserves', 'bool', { w: 56, get: (a?: any) => { const r = spRowOf(ctx, a); return r ? !!r.critical : !!(cpm.critical && (cpm.critical.has ? cpm.critical.has(a.id) : cpm.critical[a.id])); } }), // a Spider project: the Spider CPM's critical flag
      F('cost', 'Cost', 'CostPlan', 'investment', 'money', { w: 84, mods: { exp: true }, get: (a?: any, m?: any) => { const c = spCost(a); return !c ? expVal(project, a, costPlan(project, a), m.exp, ctx) : m.exp === 'actual' ? c.fact : !m.exp || m.exp === 'remaining' || m.exp === 'cumulative' ? c.plan : expVal(project, a, c.total, m.exp, ctx); } }), // Spider's CostPlan is the remaining cost (the plain column is 'cumulative')
      F('costFact', 'Cost, fact', 'CostFact', 'investment', 'money', { w: 84, get: (a?: any) => { const c = spCost(a); return c ? c.fact : expVal(project, a, costPlan(project, a), 'actual', ctx); } }),
      F('costTotal', 'Cost, total', 'CostTotal', 'investment', 'money', { w: 84, get: costOf }),
      F('crashCut', 'Crash max cut', 'CrashCut', 'investment', 'duration', { editable: true, w: 64, unit, form: 'crashCut', get: (a?: any) => (a.crash ? a.crash.maxCut : null) }),
      F('crashCost', 'Crash cost / day', 'CrashCost', 'investment', 'money', { editable: true, w: 80, form: 'crashCost', get: (a?: any) => (a.crash ? a.crash.costPerDay : null) }),
      F('bac', 'BAC', 'BAC', 'eva', 'money', { w: 84, get: costOf }),
      F('ev', 'Earned value', 'EV', 'eva', 'money', { w: 84, get: (a?: any) => expVal(project, a, costOf(a), 'actual', ctx) }),
      F('pv', 'Planned value', 'PV', 'eva', 'money', { w: 84, get: (a?: any) => { const s = S(a), dd = project.dataDate | 0, c = costOf(a); if (s == null || !a.dur) return s != null && s < dd ? c : 0; return c * Math.min(1, workDaysBetween(calOf(project, a), s, Math.max(s, dd)) / a.dur); } }),
      F('sv', 'Schedule variance', 'SV', 'eva', 'money', { w: 84, get: (a?: any, m?: any, row?: any) => null }),
      F('codes', 'Activity code', 'Code1', 'other', 'text', { w: 90, get: (a?: any) => (a.codes || [])[1] || (a.codes || [])[0] || '' }),
      F('preds', 'Predecessors', 'Preds', 'other', 'text', { w: 120, get: (a?: any) => linkText(a.preds) }), // Workspace option: links in the Preceding column
      F('change', 'Change', 'Change', 'other', 'duration', { w: 64, unit, get: (a?: any) => (ctx.compared && ctx.compared.F && cpm.F && ctx.compared.F[a.id] != null ? cmpDay(project, a, Fi(a), 'finish', 'difference', { ...ctx, compared: ctx.compared }) : null) }),
      // RS-FLD.2: durations in hours (working days x hours per day of the activity's calendar), the link lists and assignments, managers and chat counts.
      // ASSUMED until checked on an export: list fields are written like Predecessors (code + type when not FS + lag), resources by name, comma separated.
      // resource-hours: the units of every demand x those hours
      ...['durPlanH:Duration, remaining, hours:DurPlan:rem', 'durFactH:Duration, fact, hours:DurFact:done', 'durSumH:Duration, total, hours:DurSum:sum',
        'workLoadPlan:Resource-hours, remaining:WorkLoadPlan:rem:u', 'workLoadFact:Resource-hours, actual:WorkLoadFact:done:u', 'workLoadSum:Resource-hours, cumulative:WorkLoadSum:sum:u'].map((d?: any) => { const [key, name, alt, k, u] = d.split(':');
        return F(key, name, alt, 'primary', 'number', { w: 64, get: (a?: any) => (k === 'rem' ? remH(a) : k === 'done' ? done(a) * hpdOf(project, a) : done(a) * hpdOf(project, a) + remH(a)) * (u ? (Object.values(a.req || {}) as any[]).reduce((s?: any, n?: any) => s + (+n || 0), 0) : 1) }); }),
      // Spider's link lists: the codes in link order, '; ' between them (the exports); type and lag only with the Workspace option 'Show links in ...'
      F('predsList', 'Preceding activities', 'f_PredOpers', 'other', 'text', { w: 120, get: (a?: any) => linkText(a.preds, '; ') }),
      F('succs', 'Successors', 'f_SuccOpers', 'other', 'text', { w: 120, get: (a?: any) => linkText(succsOf(project).get(a.id), '; ') }),
      F('succsFin', 'Successors from finish', 'f_SuccOpersEnd', 'other', 'text', { w: 120, get: (a?: any) => linkText((succsOf(project).get(a.id) || []).filter((l?: any) => !/^S/.test(l.type || 'FS') && !(l.loe && l.type === 'FF')), '; ') }), // ASSUMED from one export link: Spider leaves out an FF into a hammock
      F('predsStart', 'Predecessors to start', 'f_PredOpersBeg', 'other', 'text', { w: 120, get: (a?: any) => linkText((a.preds || []).filter((l?: any) => !/F$/.test(l.type || 'FS')), '; ') }),
      F('resNames', 'Assigned resources', 'f_Resources', 'other', 'text', { w: 120, get: (a?: any) => { const by = new Map((project.resources || []).map((r?: any) => [r.id, r.name || r.id])); const v = varAssigns(project); return Object.keys(a.req || {}).filter((k?: any) => +a.req[k] > 0).sort((x?: any, y?: any) => v.has(a.id + '' + x) - v.has(a.id + '' + y)).map((k?: any) => by.get(k) || k).join('; '); } }),
      F('manager', 'Manager', 'Person', 'primary', 'text', { w: 120, get: (a?: any) => managerTexts(project).get(a.id) || '' }),
      F('msgCount', 'Messages in the chat', 'f_MessagesNumber', 'other', 'number', { w: 64, get: (a?: any) => messageCounts(project).get(a.id) || 0 }),
      ...operFields(F, project, ctx, cpm),
      ...riskFields(project, ctx, F),
      ...attrFields(project, ctx, F, { cpm, done, rem, hpdOf, YN }), // RS-FLD.3
      ...ASG.fields(project, ctx, F, { rem, hpdOf }),
    ];
    const sv = list.find((f?: any) => f.key === 'sv'); sv.get = (a?: any) => { const ev = list.find((f?: any) => f.key === 'ev').get(a, {}), pv = list.find((f?: any) => f.key === 'pv').get(a, {}); return ev - pv; };
    for (const r of project.resources || []) list.push(F('req.' + r.id, r.id + ' u', 'Number:' + r.id, 'assign', 'number', { editable: true, w: 56, res: r.id, get: (a?: any) => (a.req || {})[r.id] || 0 }));
    for (const k of ['materials']) if ((project.materials || []).length) list.push(F('mat', 'Materials', 'Materials', k, 'text', { w: 120, get: () => '' }));
    // F187 (BIM-042): model elements linked to the activity, only on a project with BIM links or IFC tab binds; F24 filters "Elements = 0"
    if (project.ext && (project.ext.F187 && project.ext.F187.links || project.ext.F12 && project.ext.F12.ifc)) { let n: any; list.push(F('bimEl', 'Elements', 'BimElements', 'primary', 'number', { w: 60, get: (a?: any) => (n = n || elementCounts(project)).get(a.id) || 0 })); }
    // CST-004: one money column per base cost centre (Spider CentCost); the mark says whether the centre applies the unit cost or ignores it (quantity)
    for (const c of CC.normalizeCentres((project.ext || {}).F58).centres) if (!c.derived) list.push(F('cent.' + c.id, c.name, 'CentCost:' + c.code, 'investment', 'money', {
      w: 90, unitCost: c.ignoreUnitCost ? 'ignored' : 'applied', mods: { exp: true }, get: (a?: any, m?: any) => { const o = objOf(project, ctx); return objExp(project, a, o && o.cent.get(a.id + '\u0001' + c.id), (m || {}).exp, ctx); } }));
    // audit 250-252: Resource Center [Quantity] per activity, one column per resource centre (centre property 'simple sum' picks the rule)
    for (const c of readCentres(project)) list.push(F('rcq.' + c.id, c.name + ' [Quantity]', 'ResCentQty:' + c.id, 'assign', 'number', { w: 90, get: (a?: any) => centreQuantity(c, a) }));
    // the per-object fields of Spider's Select fields (one per cost component, material, material set, material centre), with the expenditure types
    const px = project.ext || {}, mts = MT.normalizeMaterials(px.F59), objF = (key?: any, name?: any, alt?: any, group?: any, type?: any, pick?: any) => list.push(F(key, name, alt, group, type, { w: 90, mods: { exp: true }, get: (a?: any, m?: any) => objExp(project, a, pick(objOf(project, ctx), a), (m || {}).exp, ctx) }));
    for (const c of CM.normalizeModel(px.F32, project).components) objF('comp.' + c.id, c.name || c.code, 'CostComp:' + c.code, 'investment', 'money', (o?: any, a?: any) => o && o.comp.get(a.id + '\u0001' + c.id));
    for (const m of mts.materials) objF('matq.' + m.id, m.name || m.code, 'Material:' + m.code, 'materials', 'number', (o?: any, a?: any) => o && o.mat.get(a.id + '\u0001' + m.id));
    for (const s of mts.sets) objF('mset.' + s.id, s.name || s.code, 'MatSet:' + s.code, 'materials', 'number', (o?: any, a?: any) => o && o.set.get(a.id + '\u0001' + s.id));
    for (const g of mts.centres) objF('mcent.' + g.id, g.name || g.code, 'MatCent:' + g.code, 'materials', 'number', (o?: any, a?: any) => { if (!o) return null; let r: any = null;
      for (const id of g.members || []) { const x = o.mat.get(a.id + '\u0001' + id); if (x) { r = r || { actual: 0, planned: 0, total: 0, fixed: 0, profile: 0 }; for (const f in r) r[f] += x[f]; } } return r; });
    // Spider's material totals: Total = supplied + consumed, with the expenditure type in the code (sum cumulative, pln remaining, act actual, tim per hour,
    // vol per volume unit, prf profile, fix fixed). ASSUMED: Spider shows them on rows expanded to materials; the activity row sums over its materials.
    for (const [g, gn, kind] of [['Total', 'Total', 'tot'], ['Supply', 'Supply', 'sup'], ['Consum', 'Consumption', 'cons']])
      for (const [x, xn, mod] of [['sum', 'Cumulative', 'cumulative'], ['pln', 'Remaining', 'remaining'], ['act', 'Actual', 'actual']].concat(g === 'Consum' ? [['tim', 'Per hour', 'perHour'], ['vol', 'Per volume unit', 'perVolume'], ['prf', 'Profile', 'profile'], ['fix', 'Fixed', 'fixed']] : []))
        list.push(F('m' + kind + '.' + x, gn + ' [' + xn + ']', 'f_' + x + '_' + g, 'materials', 'number', { w: 90, get: (a?: any) => { const o = objOf(project, ctx); return objExp(project, a, o && (o[kind].get(a.id) || null), mod, ctx); } }));
    if (ctx.invest) for (const [k, name, alt, type, pick] of [['actNpv', 'NPV, activity', 'ActNPV', 'money', 'npv'], ['actIrr', 'IRR, activity, % per period', 'ActIRR', 'number', 'irr'], ['actMirr', 'MIRR, activity, % per period', 'ActMIRR', 'number', 'mirr'],
      ['actNpvPlan', 'NPV [Remaining]', 'NPV_Plan', 'money', 'npvPlan'], ['actIrrPlan', 'IRR [Remaining]', 'IRR_Plan', 'number', 'irrPlan'], ['actPayback', 'Payback period', 'PayBackMoment', 'isodate', 'payback']])
      list.push(F(k, name, alt, 'investment', type, { w: 100, get: (a?: any) => { const m = invOf(project, ctx), r = m && m.get(a.id), v = r && r[pick]; return v == null || (type !== 'isodate' && !Number.isFinite(v)) ? null : v; } }));
    const ext = extOf(project);
    for (const d of ext.fields) list.push(F('uf.' + d.code, d.name, d.code, 'user', d.type === 'number' || d.type === 'signal' ? 'number' : d.type === 'date' ? 'isodate' : d.type === 'enum' ? 'enum' : d.type === 'color' || d.type === 'link' ? d.type : 'text', {
      editable: !d.byFormula, w: 96, uf: d, options: d.type === 'enum' ? (d.options || []).map((o?: any) => ({ value: String(o.value), label: o.label || String(o.value) })) : undefined,
      get: (a?: any) => { if (d.type === 'link') return (ext.values[a.id] || {})[d.code] ?? ''; /* T-04: the stored text, so an unsafe address from an import shows as plain text, not #ERR */ return ctx.uf ? (ctx.uf.values.get(a.id) || {})[d.code] : (ext.values[a.id] || {})[d.code]; },
    }));
    for (const ct of listCodeTypes(project)) list.push(F('code.' + ct.name, 'Code: ' + ct.name, 'Code:' + ct.name, 'other', 'enum', {
      w: 100, options: ct.values.map((v?: any) => ({ value: v, label: v })),
      get: (a?: any) => getActivityCodeValue(project, a, ct.name),
    }));
    for (const c of fieldCalcCols(project)) list.push(F(c.key, c.name, c.alt, 'user', c.type, { w: 96, get: (a?: any) => c.values[a.id] ?? null })); // PLG-031: extension fields, read-only
    for (const f of list) { const rn = ext.renames[f.alt] || ext.renames[f.name]; if (rn && rn.alt) f.name = rn.alt; if (rn && rn.short) f.short = rn.short;
      const el = rn && rn.enumLabels; if (!el) continue; // enum labels of a standard field: display only, stored values keep the standard name
      if (f.options) f.options = f.options.map((o?: any) => ({ ...o, label: el[o.value] || o.label }));
      else if (f.key === 'state') { const g = f.get; f.get = (a?: any, m?: any) => { const v = g(a, m); return el[v] || v; }; } }
    return list;
  }
  if (view === 'links') return [
    F('from', 'From', 'PredCode', 'primary', 'text', { w: 70, frozen: true }), F('to', 'To', 'SuccCode', 'primary', 'text', { w: 70, frozen: true }),
    F('fromName', 'Predecessor', 'PredName', 'primary', 'text', { w: 180 }), F('toName', 'Successor', 'SuccName', 'primary', 'text', { w: 180 }),
    F('type', 'Type', 'TypeSF', 'primary', 'enum', { editable: true, w: 56, options: ['FS', 'SS', 'FF', 'SF'].map((v?: any) => ({ value: v, label: v })) }),
    F('lag', 'Lag', 'Lag', 'primary', 'duration', { editable: true, w: 56, unit }),
    F('driving', 'Driving', 'Driving', 'reserves', 'bool', { w: 60 }),
  ];
  if (view === 'resources') return [
    F('id', 'Code', 'Code', 'primary', 'text', { w: 70, frozen: true }), F('name', 'Resource', 'Name', 'primary', 'text', { editable: true, w: 180, frozen: true }),
    F('cap', 'Capacity', 'Number', 'primary', 'number', { editable: true, w: 70 }), F('rate', 'Rate / day', 'Rate', 'investment', 'money', { editable: true, w: 80 }),
    F('acts', 'Activities', 'Activities', 'assign', 'number', { w: 70 }), F('unitDays', 'Unit-days', 'Work', 'assign', 'number', { w: 80 }), F('cost', 'Cost', 'Cost', 'investment', 'money', { w: 90 }),
  ];
  if (view === 'calendars') return [
    F('id', 'Code', 'Code', 'primary', 'text', { w: 70, frozen: true }), F('name', 'Calendar', 'Name', 'primary', 'text', { w: 180, frozen: true }),
    F('week', 'Working week', 'WeekCode', 'primary', 'text', { w: 120 }), F('days', 'Days / week', 'WorkDays', 'primary', 'number', { w: 80 }),
    F('exceptions', 'Exceptions', 'Excepts', 'primary', 'number', { w: 80 }), F('used', 'Activities', 'Activities', 'other', 'number', { w: 80 }),
  ];
  if (view === 'assignments') return [
    F('act', 'Activity', 'OperCode', 'primary', 'text', { w: 70, frozen: true }), F('actName', 'Activity name', 'OperName', 'primary', 'text', { w: 200, frozen: true }),
    F('res', 'Resource', 'ResCode', 'primary', 'text', { w: 70 }), F('units', 'Units', 'Number', 'primary', 'number', { editable: true, w: 60 }),
    F('dur', 'Days', 'DurPlan', 'primary', 'duration', { w: 56, unit }), F('unitDays', 'Unit-days', 'Work', 'primary', 'number', { w: 76 }), F('cost', 'Cost', 'Cost', 'investment', 'money', { w: 90 }),
  ];
  // the project row: the investment analysis (F73 settings, over the cost model) and the Monte Carlo P80 of the project finish; read-only
  if (view === 'project') return [
    F('name', 'Project', 'Name', 'primary', 'text', { w: 220, frozen: true }),
    F('npv', 'NPV', 'NPV', 'investment', 'money', { w: 100 }), F('irr', 'IRR, % per period', 'IRR', 'investment', 'number', { w: 100 }), F('mirr', 'MIRR, % per period', 'MIRR', 'investment', 'number', { w: 100 }),
    F('probTerm', 'Probable term (P80)', 'ProbTerm', 'risk', 'isodate', { w: 100 }),
  ];
  // the cost tables (W-14): the columns mirror the F32 / F58 / F59 windows; unitCost = whether the column is money with the unit cost applied or the quantity before it
  const yesNo = (key?: any, name?: any, alt?: any) => F(key, name, alt, 'primary', 'enum', { editable: true, w: 70, options: YN });
  if (view === 'costComponents') return [
    F('code', 'Code', 'Code', 'primary', 'text', { editable: true, w: 70, frozen: true }), F('name', 'Cost component', 'Name', 'primary', 'text', { editable: true, w: 200, frozen: true }),
    F('basis', 'Basis', 'Basis', 'primary', 'enum', { editable: true, w: 80, options: CM.BASES.map((v?: any) => ({ value: v, label: v })) }),
    F('unitCost', 'Unit cost', 'Cost', 'investment', 'number', { editable: true, w: 80 }), F('quantity', 'Quantity', 'Quantity', 'investment', 'number', { editable: true, w: 80 }),
    F('discount', 'Discount %', 'Discount', 'investment', 'number', { editable: true, w: 76 }), F('formula', 'Formula', 'Formula', 'investment', 'text', { editable: true, w: 180 }),
    yesNo('capital', 'Capital', 'Capital'), yesNo('sched', 'In scheduling', 'f_UseInSched'), yesNo('risk', 'In risk', 'f_UseInRisk'), yesNo('doMC', 'In Monte Carlo', 'f_DoMC'), yesNo('calcOvertime', 'Overtime', 'f_CalcOvertime'),
    F('planned', 'Planned', 'CostPlan', 'investment', 'money', { w: 90, unitCost: 'applied' }), F('actual', 'Actual', 'CostFact', 'investment', 'money', { w: 90, unitCost: 'applied' }),
    F('total', 'Total', 'CostTotal', 'investment', 'money', { w: 90, unitCost: 'applied' }),
    F('qty', 'Quantity, unit cost ignored', 'QtyTotal', 'investment', 'number', { w: 90, unitCost: 'ignored' }), F('formulaTotal', 'Formula result', 'FormulaTotal', 'investment', 'number', { w: 90, unitCost: 'ignored' }),
  ];
  if (view === 'costCentres') return [
    F('code', 'Code', 'Code', 'primary', 'text', { editable: true, w: 70, frozen: true }), F('name', 'Cost centre', 'Name', 'primary', 'text', { editable: true, w: 180, frozen: true }),
    F('short', 'Short name', 'ShortName', 'primary', 'text', { editable: true, w: 80 }), yesNo('incSpend', 'In spending', 'IncSpend'), yesNo('incProfit', 'In profit', 'IncProf'),
    F('mode', 'Unit cost', 'IgnoreUnitCost', 'primary', 'enum', { editable: true, w: 80, options: [{ value: 'Applied', label: 'Applied' }, { value: 'Ignored', label: 'Ignored' }] }),
    F('members', 'Members', 'Members', 'primary', 'text', { w: 180 }), F('derived', 'Derived from', 'Derived', 'primary', 'text', { w: 180 }),
    F('value', 'Value, unit cost applied', 'CostValue', 'investment', 'money', { w: 100, unitCost: 'applied' }), F('qty', 'Quantity, unit cost ignored', 'QtyValue', 'investment', 'number', { w: 100, unitCost: 'ignored' }),
    F('formulaTotal', 'Formula result', 'FormulaTotal', 'investment', 'number', { w: 90, unitCost: 'ignored' }), F('shown', 'Shown', 'CostShown', 'investment', 'number', { w: 100 }),
  ];
  if (view === 'materials') return [
    F('code', 'Code', 'Code', 'primary', 'text', { editable: true, w: 70, frozen: true }), F('name', 'Material', 'Name', 'primary', 'text', { editable: true, w: 180, frozen: true }),
    F('unit', 'Unit', 'Unit', 'primary', 'text', { editable: true, w: 60 }), F('type', 'Type', 'Type', 'primary', 'enum', { editable: true, w: 90, options: MT.TYPES.map((v?: any) => ({ value: v, label: v })) }),
    F('opening', 'Opening stock', 'Opening', 'materials', 'number', { editable: true, w: 80 }), F('price', 'Price', 'Price', 'materials', 'money', { editable: true, w: 80 }),
    F('consumption', 'Consumption', 'Consumption', 'materials', 'number', { w: 90 }), F('supply', 'Supply', 'Supply', 'materials', 'number', { w: 80 }),
    F('cost', 'Cost', 'CostPlan', 'materials', 'money', { w: 90 }), F('deficit', 'Deficit', 'Deficit', 'materials', 'number', { w: 80 }), F('flag', 'Flag', 'Flag', 'materials', 'text', { editable: true, w: 80 }),
  ];
  if (view === 'materialSets') return [
    F('code', 'Code', 'Code', 'primary', 'text', { editable: true, w: 70, frozen: true }), F('name', 'Name', 'Name', 'primary', 'text', { editable: true, w: 200, frozen: true }),
    F('members', 'Materials', 'Members', 'materials', 'text', { w: 220 }), F('count', 'Items', 'MemberCount', 'materials', 'number', { w: 60 }), F('cost', 'Cost', 'CostPlan', 'materials', 'money', { w: 90 }),
    // T-02: contents = "name per-unit-quantity, ..." (edited as text or in the Edit contents popover), used by = activities that book the set, unit cost = one unit of the set at the material prices
    F('contents', 'Contents', 'Contents', 'materials', 'text', { editable: true, w: 240 }), F('usedBy', 'Used by', 'UsedBy', 'materials', 'text', { w: 100 }),
    F('unitCost', 'Unit cost', 'UnitCost', 'materials', 'money', { w: 90, dec: 2, noCur: true }),
  ];
  if (view === 'users') {
    const txt = (key?: any, name?: any, alt?: any, w?: any) => F(key, name, alt, 'primary', 'text', { editable: true, w });
    return [
      F('id', 'ID', 'Code', 'primary', 'text', { w: 60, frozen: true }), F('name', 'User', 'Name', 'primary', 'text', { w: 160, frozen: true }),
      F('right', 'Access rights', 'RightCode', 'primary', 'text', { w: 90 }),
      F('role', 'Role', 'Role', 'primary', 'enum', { editable: true, w: 90, options: USER_ROLES.map((v?: any) => ({ value: v, label: v })) }),
      txt('email', 'E-mail', 'Email', 180), txt('folder', 'Folder', 'Folder', 140), txt('addressIn', 'Address in', 'AddressIn', 160), txt('addressOut', 'Address out', 'AddressOut', 160), txt('notes', 'Notes', 'Notes', 160),
      yesNo('notify', 'Notify', 'Notify'), yesNo('sendWhole', 'Send whole', 'SendWhole'), yesNo('remote', 'Remote', 'Remote'), yesNo('openPortfolio', 'Open portfolio', 'OpenPortfolio'),
      txt('lastSent', 'Last sent', 'LastSent', 120), txt('lastReceived', 'Last received', 'LastReceived', 120),
    ];
  }
  if (view === 'teams') { // T-01: one row per activity; the team name is the only editable cell. ASSUMED (mock): the rest is read-only here.
    const act: any = catalog('activities', project, ctx), pick = (k?: any, o: any = {}) => { const f: any = act.find((x?: any) => x.key === k); return { ...f, editable: false, form: undefined, why: 'teams_ro', mods: {}, ...o }; };
    const row = (a?: any) => (project.spiderSource && actRowOf(project.spiderSource, a.id)) || null, sp = (a?: any) => { const r = ctx.sp ? ctx.sp(a.id) : null; return r && r.fields ? r.fields : null; };
    const dd = (a?: any) => { const v = row(a) && row(a).DurPlanD; return v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : a.dur; }; // days with the fraction Spider keeps, else the day-grid duration
    const nd = (a?: any) => { const v = sp(a) && sp(a).NumDays; return v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : (a.dur > 0 ? a.dur : 0); }; // days that hold working time
    return [{ ...pick('id', { name: 'Activity' }), frozen: true }, { ...pick('name', { name: 'Name' }), frozen: true }, F('team', 'Team', 'Name', 'primary', 'text', { editable: true, w: 110, get: (a?: any) => (teamOf(project, a.id) || {}).name || '' }),
      F('type', 'Type', 'Type', 'primary', 'text', { w: 64, why: 'teams_ro', get: (a?: any) => (teamOf(project, a.id) || {}).type || '' }), pick('volume', { thousands: true }), F('dur', 'Dur (d)', 'DurPlanD', 'primary', 'number', { w: 70, dec: 2, why: 'teams_dur', get: dd }), F('days', 'Days', 'NumDays', 'primary', 'number', { w: 56, why: 'teams_ro', get: nd }), pick('start', { name: 'ASAP start' })];
  }
  const def = viewDef(view);
  if (def && def.state === 'raw') { // T-01: a parked table: every column of the carried rows as read, text or number, never editable
    const t = rawTable(project, def.key || ''); if (!t) return [];
    const sample = t.rows.slice(0, 200), ed = rawEditable(def.id, ctx.rawEdit, project, def.key || ''); // ext.F09.rawEdit is the switch: 'ro' (default) keeps every column read-only
    return t.fields.map((f?: any, i?: any) => { const vals = sample.map((r?: any) => r.c[f]).filter((v?: any) => v != null && v !== '');
      return F('c.' + f, f, f, 'primary', 'text', { w: Math.min(220, Math.max(64, f.length * 8 + 24)), frozen: i === 0, editable: ed.ok, why: ed.ok ? undefined : ed.why, exact: true, num: !!vals.length && vals.every((v?: any) => typeof rawCell(v) === 'number'), get: (r?: any) => rawCell(r.c[f]) }); });
  }
  return [];
}

/** The team of an activity: its first team of ext.F51 (by code), else the first team label of its assignments (ext.F11); null when it has none. */
function teamOf(project?: any, id?: any) {
  const ext = project.ext || {}, rec = ((ext.F51 || {}).teams || {})[id] || {}, codes = Object.keys(rec).sort();
  if (codes.length) return { code: codes[0], name: (rec[codes[0]] && rec[codes[0]].name) || codes[0], type: (rec[codes[0]] && rec[codes[0]].type) || '', saved: true };
  const lab = (Object.entries((ext.F11 || {}).asg || {}) as [string, any][]).filter(([k, v]: any) => v && v.team && k.startsWith(id + '|')).map(([, v]: any) => String(v.team)).sort()[0];
  return lab ? { code: lab, name: lab, saved: false } : null;
}
/** Rename the team of an activity (the only edit of the Teams view); the activity must already have a team. */
function editTeamRow(project?: any, rowId?: any, t?: any) {
  const tm = teamOf(project, rowId);
  if (!tm) return { project, error: 'This activity has no team. Give one of its assignments a team first' };
  if (!t) return { project, error: 'A team needs a name' };
  const ext = project.ext || {}, f51 = ext.F51 || { v: 1 }, teams = f51.teams || {}, rec = teams[rowId] || {};
  return { project: { ...project, ext: { ...ext, F51: { ...f51, teams: { ...teams, [rowId]: { ...rec, [tm.code]: { ...(rec[tm.code] || { lag: 0 }), name: t } } } } } }, error: '' };
}

/** The object rows of a view; every row has a stable id. */
export function rowsOf(view?: any, project?: any, ctx: any = {}) {
  const acts = project.activities || [], byId = new Map(acts.map((a?: any) => [a.id, a]));
  if (view === 'activities' || view === 'teams') return acts;
  { const def = viewDef(view); if (def && def.state === 'raw') { const t = rawTable(project, def.key || ''); return t ? t.rows : []; } }
  if (view === 'links') {
    const out: any[] = [], cpm = ctx.cpm, prepared = cpm && cpm.ES && cpm.RS ? { project, cpm, byId } : null;
    for (const a of acts) {
      const drv = prepared ? new Set(drivingPreds(prepared, a.id)) : null; // the forensics rule = the engine's forward pass
      for (const l of a.preds || []) {
        const p = byId.get(l.id), t = l.type || 'FS';
        out.push({ id: a.id + '<' + l.id + ':' + t, from: l.id, to: a.id, fromName: p ? (p as any).name : '?', toName: a.name, type: t, lag: l.lag || 0, driving: drv ? drv.has(l.id) : null, wbs: a.wbs });
      }
    }
    return out;
  }
  if (view === 'resources') return (project.resources || []).map((r?: any) => {
    const using = acts.filter((a?: any) => (a.req || {})[r.id] > 0), ud = using.reduce((s?: any, a?: any) => s + a.req[r.id] * a.dur, 0);
    return { id: r.id, name: r.name, cap: r.cap, rate: r.rate || 0, acts: using.length, unitDays: ud, cost: ud * (r.rate || 0) };
  });
  if (view === 'calendars') return (Object.values(project.calendars || {}) as any[]).map((c?: any) => ({ id: c.id, name: c.name || c.id, week: (c.week || []).map((w?: any, i?: any) => (w ? 'MTWTFSS'[i] : '-')).join(''), days: (c.week || []).filter(Boolean).length, exceptions: (c.exceptions || []).length, used: acts.filter((a?: any) => (a.cal || project.defaultCal) === c.id).length }));
  if (view === 'assignments') {
    const out: any[] = [];
    for (const a of acts) for (const [r, u] of (Object.entries(a.req || {}) as [string, any][])) if (u > 0) { const res = (project.resources || []).find((x?: any) => x.id === r) || {}; out.push({ id: a.id + '|' + r, act: a.id, actName: a.name, res: r, units: u, dur: a.dur, unitDays: u * a.dur, cost: u * a.dur * (res.rate || 0), wbs: a.wbs }); }
    return out;
  }
  if (view === 'users') {
    const org = orgOf(project); if (!org) return [];
    const admin = isAdminBy(org, ctx.by); // ASSUMED: addresses and notes are shown to an admin only (the F74 window shows them to the admin)
    return org.users.filter((u?: any) => u && typeof u === 'object').map((u?: any) => { const r = { id: u.id, name: u.name || '', role: u.role || '', right: u.spiderRight || '', folder: u.folder || '', lastSent: u.lastSent || '', lastReceived: u.lastReceived || '' };
      for (const k of USER_PRIVATE) (r as Record<string, any>)[k] = admin ? u[k] || '' : '';
      for (const k of USER_FLAGS) (r as Record<string, any>)[k] = yn(!!u[k]);
      return r; });
  }
  if (view === 'project') {
    // ASSUMED: no export holds project NPV / IRR / MIRR (Spider's columns are blank in every probe), so these are the F73 analysis as the PROJCALC commands read it: IRR and MIRR in
    // percent per analysis period (F73 shows the same); blank when there is no schedule or the analysis names something the project lacks.
    let r: any = null; if (ctx.cpm && ctx.cpm.S) try { r = analyseProject(project, ctx.cpm, isoOfDay(ctx.day0 != null ? ctx.day0 : 0, 0)).result; } catch { r = null; }
    const k = ctx.risk && ctx.risk.tracked && ctx.risk.tracked.length ? p80Of(ctx.risk, 0) : null, last = acts.find((a?: any) => a.id === (ctx.risk && ctx.risk.tracked || [])[0]);
    const n = (v?: any) => (v == null || !Number.isFinite(v) ? null : v);
    return [{ id: 'project', name: project.name || 'Project', npv: r ? n(r.npv) : null, irr: r ? n(r.irr) : null, mirr: r ? n(r.mirr) : null, probTerm: k == null ? '' : isoOfDay(ctx.day0 || 0, last ? actFinishDay(last, k) : k) }];
  }
  if (COST_VIEWS.includes(view)) {
    const ext = project.ext || {}, k = costOf(project, ctx);
    if (view === 'costComponents') return CM.normalizeModel(ext.F32, project).components.map((c?: any) => {
      const r = (k && k.calc.components[c.id]) || {};
      return { id: c.id, code: c.code, name: c.name, basis: c.basis, unitCost: c.unitCost, quantity: c.quantity, discount: c.discount, formula: c.formula || '', capital: yn(c.capital), sched: yn(c.sched), risk: yn(c.risk), doMC: yn(c.doMC), calcOvertime: yn(c.calcOvertime),
        planned: k ? r.planned : null, actual: k ? r.actual : null, total: k ? r.total : null, qty: k ? r.qty : null, formulaTotal: r.formulaTotal == null ? null : r.formulaTotal };
    });
    if (view === 'costCentres') {
      const cent = CC.normalizeCentres(ext.F58), cm = CM.normalizeModel(ext.F32, project), mats = MT.normalizeMaterials(ext.F59);
      const codeOf = (m?: any) => (m.type === 'component' ? (cm.components.find((c?: any) => c.id === m.id) || {}).code : m.type === 'material' ? (mats.materials.find((x?: any) => x.id === m.id) || {}).code : m.id) || m.id;
      return cent.centres.map((c?: any) => { const v = (k && k.cv[c.id]) || {};
        return { id: c.id, code: c.code, name: c.name, short: c.short, incSpend: yn(c.incSpend), incProfit: yn(c.incProfit), mode: c.ignoreUnitCost ? 'Ignored' : 'Applied',
          members: (c.members || []).map(codeOf).join(', '), derived: (c.derived || []).map((d?: any, i?: any) => { const o = cent.centres.find((x?: any) => x.id === d.centre); return (d.sign < 0 ? '- ' : i ? '+ ' : '') + (o ? o.code : d.centre); }).join(' '),
          value: k ? v.value : null, qty: k ? v.qty : null, formulaTotal: v.formulaTotal == null ? null : v.formulaTotal, shown: k ? v.shown : null }; });
    }
    const sum = k ? new Map(MT.summarize(k.mats, k.cx).map((r?: any) => [r.id, r])) : new Map<any, any>();
    if (view === 'materialSets') {
      const mm = MT.normalizeMaterials(ext.F59), codeOf = (id?: any) => (mm.materials.find((x?: any) => x.id === id) || {}).code || id;
      const nameOf = (id?: any) => (mm.materials.find((x?: any) => x.id === id) || {}).name || codeOf(id), priceOf = (id?: any) => (mm.materials.find((x?: any) => x.id === id) || {}).price || 0;
      const users = (id?: any) => { if (!k) return null; const acts = new Set<any>(); for (const e of mm.entries) if (e.mat === id) for (const v of MT.entryEvents(mm, k.cx, e)) acts.add(v.act); return acts.size + (acts.size === 1 ? ' activity' : ' activities'); };
      return mm.sets.map((s?: any) => { const ms = Array.isArray(s.members) ? s.members : [];
        return { id: s.id, code: s.code, name: s.name, members: ms.map(codeOf).join(', '), count: ms.length, cost: k ? ms.reduce((t?: any, id?: any) => t + ((sum.get(id) || {}).cost || 0), 0) : null,
          contents: ms.map((id?: any) => nameOf(id) + ' ' + MT.setQty(s, id).toFixed(2)).join(', '), usedBy: users(s.id), unitCost: ms.reduce((t?: any, id?: any) => t + MT.setQty(s, id) * priceOf(id), 0) }; });
    }
    return MT.normalizeMaterials(ext.F59).materials.map((m?: any) => { const r = sum.get(m.id);
      return { id: m.id, code: m.code, name: m.name, unit: m.unit, type: m.type, opening: m.opening, price: m.price, consumption: r ? r.consumption : null, supply: r ? r.supply : null, cost: r ? r.cost : null, deficit: r ? r.deficit : null, flag: m.flag || '' }; });
  }
  return [];
}
/** Value of a field on a row with the column's modifiers. */
export function valueOf(field?: any, row?: any, col?: any) {
  if (field.get) return field.get(row, col || {}, row);
  return row[field.key];
}

const isoOf = (d?: any, day0?: any) => isoOfDay(day0, d); // util/dates.js
/** Text of a value for the cell (and for autofit / copy). */
export function formatValue(field?: any, v?: any, ctx: any = {}) {
  if (v instanceof Error) return '#ERR';
  if (v == null || v === '') return '';
  if (field.uf) return ufDisplay(field.uf, v);
  if (field.type === 'date') return ctx.fmtDay ? ctx.fmtDay(v) : isoOf(v, ctx.day0 || 0);
  if (field.type === 'bool') return v ? 'Yes' : 'No';
  // MONEY-01: money cells print through the one canonical notation (code labelled with a space, symbol concatenated, true minus first).
  if (field.type === 'money') return moneyText(v, field.noCur ? '' : (ctx.currency || ''), field.dec != null ? field.dec : 0);
  if (field.exact) return String(v);
  if (typeof v === 'number') return field.dec != null || field.thousands ? v.toLocaleString('en-GB', { minimumFractionDigits: field.dec || 0, maximumFractionDigits: field.dec != null ? field.dec : 2 }) : String(Math.round(v * 100) / 100);
  if (field.type === 'enum' && field.options) { const o = field.options.find((x?: any) => String(x.value) === String(v)); return o ? (field.key === 'cal' ? String(v) : o.label) : String(v); }
  return String(v);
}

/** Raw editable text of a cell (what the editor starts with). */
export function editText(field?: any, row?: any, project?: any, ctx: any = {}) {
  if (field.uf) return String((extOf(project).values[row.id] || {})[field.uf.code] ?? '');
  if (field.form) { const f = propsOf(project, row.id, ctx); if (field.key === 'alap') return (f as any).alap ? 'ALAP' : 'ASAP'; return String((f as Record<string, any>)[field.form] ?? ''); }
  if (field.res) return String((row.req || {})[field.res] || 0);
  const v = valueOf(field, row, {});
  return v == null ? '' : String(v);
}

/**
 * Write one cell. Activities go through applyProps (the property dialog's rules, so the table can never store what the dialog would refuse);
 * user fields through setUserValue with the field's type; links / resources / assignments here. Returns { project, error }.
 */
export function editCell(view?: any, project?: any, rowId?: any, key?: any, text?: any, ctx: any = {}) {
  const t = String(text == null ? '' : text).trim();
  const fail = (error?: any) => ({ project, error });
  if (ctx.by && view !== 'users') { const org = orgOf(project), why = org ? gridEditDenied(org, ctx.by, view, rowId) : ''; if (why) return fail(why); } // E4: table and object rights of the acting user
  if (view === 'activities') {
    const fields = catalog('activities', project, ctx), f = fields.find((x?: any) => x.key === key);
    if (!f || !f.editable) return fail((f ? f.name : key) + ' is computed: it cannot be edited here');
    if (f.uf) {
      if (t !== '') { const v = coerce(f.uf, t); if (v instanceof Error) return fail(v.message); if (f.uf.type === 'enum' && !(f.uf.options || []).some((o?: any) => String(o.value) === t)) return fail('"' + t + '" is not a value of ' + f.uf.code); }
      return { project: setUserValue(project, rowId, f.uf.code, f.uf.type === 'color' && t !== '' ? normColor(t) : t), error: '' };
    }
    const form = propsOf(project, rowId, ctx); if (!form) return fail('Unknown activity ' + rowId);
    if (f.res) { const r = applyProps(project, rowId, { ...form, req: { ...form.req, [f.res]: t } }, ctx); return r.errors.length ? fail(r.errors[0].msg) : { project: r.project, error: '' }; }
    const val = f.key === 'alap' ? (/^alap$/i.test(t) ? true : /^asap$/i.test(t) || t === '' ? false : null) : f.key === 'color' && t !== '' ? normColor(t) : t;
    if (val === null) return fail(f.key === 'alap' ? 'Scheduling is ASAP or ALAP' : 'Use 3 or 6 hex digits, for example #1E88E5.');
    if (f.key === 'cal' && !(project.calendars || {})[t]) return fail('Unknown calendar ' + t);
    if (f.key === 'dph' && !['Duration', 'Productivity', 'Milestone', 'Hammock'].includes(t)) return fail('Type is Duration, Productivity, Milestone or Hammock');
    const r = applyProps(project, rowId, { ...form, [f.form]: val }, ctx);
    return r.errors.length ? fail(r.errors[0].msg) : { project: r.project, error: '' };
  }
  if (view === 'links') {
    const [to, rest] = rowId.split('<'), [from, type] = rest.split(':');
    const p = cloneProject(project), a = p.activities.find((x?: any) => x.id === to), l = a && a.preds.find((x?: any) => x.id === from && (x.type || 'FS') === type);
    if (!l) return fail('Link not found');
    if (key === 'lag') { const n = Number(t); if (t === '' || !Number.isInteger(n)) return fail('Lag must be whole working days'); l.lag = n; }
    else if (key === 'type') { if (!['FS', 'SS', 'FF', 'SF'].includes(t)) return fail('Link type is FS, SS, FF or SF'); if (a.preds.some((x?: any) => x !== l && x.id === from && (x.type || 'FS') === t)) return fail('A ' + t + ' link ' + from + ' -> ' + to + ' already exists'); l.type = t; }
    else return fail(key + ' cannot be edited');
    return { project: p, error: '' };
  }
  if (view === 'resources') {
    const p = cloneProject(project), r = p.resources.find((x?: any) => x.id === rowId);
    if (!r) return fail('Resource not found');
    if (key === 'name') { if (!t) return fail('A name is required'); r.name = t; }
    else if (key === 'cap') { const n = Number(t); if (!Number.isInteger(n) || n < 1) return fail('Capacity must be a whole number of 1 or more'); r.cap = n; }
    else if (key === 'rate') { const n = Number(t); if (!Number.isFinite(n) || n < 0 || t === '') return fail('Rate must be 0 or more'); r.rate = n; }
    else return fail(key + ' cannot be edited');
    return { project: p, error: '' };
  }
  if (view === 'assignments') {
    if (key !== 'units') return fail(key + ' cannot be edited');
    const [act, res] = rowId.split('|'), form = propsOf(project, act, ctx);
    if (!form) return fail('Unknown activity ' + act);
    const r = applyProps(project, act, { ...form, req: { ...form.req, [res]: t } }, ctx);
    return r.errors.length ? fail(r.errors[0].msg) : { project: r.project, error: '' };
  }
  if (COST_VIEWS.includes(view)) return editCostRow(view, project, rowId, key, t, ctx);
  if (view === 'users') return editUserRow(project, rowId, key, t, ctx);
  if (view === 'teams') return key === 'team' ? editTeamRow(project, rowId, t) : fail('Teams edits only the team name');
  { const def = viewDef(view); if (def && def.state === 'raw') return editRawCell(project, view, rowId, key, t, ctx.rawEdit); }
  return fail('This table is read-only');
}

// A users-table cell goes through access.js (admin only, one audit row each); the whole organisation is written back into ext.F74.
function editUserRow(project?: any, rowId?: any, key?: any, t?: any, ctx?: any) {
  const fail = (error?: any) => ({ project, error });
  const f = catalog('users', project, ctx).find((x?: any) => x.key === key), org = orgOf(project);
  if (!f || !f.editable) return fail((f ? f.name : key) + ' cannot be edited here');
  if (!org) return fail('This project has no users yet (Users and access, F74)');
  if (!ctx.by) return fail('Choose who you act as in Users and access (F74) before editing users');
  if (f.options === YN && !/^(yes|no)$/i.test(t)) return fail(f.name + ' is Yes or No');
  const r = key === 'role' ? setRole(org, rowId, t, ctx.by) : setUserField(org, rowId, { [key]: f.options === YN ? /^y/i.test(t) : t }, ctx.by);
  return r.ok ? { project: withExt(project, 'F74', { ...project.ext.F74, org: (r as any).org }), error: '' } : fail((r as any).error);
}

/** "Asphalt 1.00, Bitumen 0.06" -> [{ mat, qty }]: a material by name or code, then its quantity per unit of the set (no number = 1). Names with a comma cannot be typed here (use the Edit contents popover). */
export function parseContents(model?: any, text?: any) {
  const items: any[] = [];
  const find = (label?: any) => model.materials.find((x?: any) => x.name.toLowerCase() === label || x.code.toLowerCase() === label);
  for (const part of String(text).split(',').map((x?: any) => x.trim()).filter(Boolean)) {
    const whole = find(part.toLowerCase()), m = /^(.*\S)\s+(\S+)$/.exec(part), mat = whole || (m && find(m[1].toLowerCase()));
    if (!mat) return { error: 'No material named ' + part };
    items.push({ mat: mat.id, qty: whole ? 1 : (m as any)[2] });
  }
  return { items };
}
/** Set a kit's contents from the popover: [{ mat, qty }] in one go. */
export function setSetContents(project?: any, setId?: any, items?: any) {
  const r = MT.setContents(MT.normalizeMaterials((project.ext || {}).F59), setId, items);
  return r.ok ? { project: withExt(project, 'F59', r.model), error: '' } : { project, error: r.error };
}
/** A new empty set (code and name = its id, like the F59 window): the Add set button of the empty state. */
export function addSetRow(project?: any) {
  const r = MT.sets.add(MT.normalizeMaterials((project.ext || {}).F59), {});
  return r.ok ? { project: withExt(project, 'F59', r.model), id: r.id, error: '' } : { project, error: r.error };
}

// A cost-table cell goes through the model's own update function, so the table refuses what the F32 / F58 / F59 windows refuse; the whole model is written back.
function editCostRow(view?: any, project?: any, rowId?: any, key?: any, t?: any, ctx?: any) {
  const fail = (error?: any) => ({ project, error });
  const f = catalog(view, project, ctx).find((x?: any) => x.key === key);
  if (!f || !f.editable) return fail((f ? f.name : key) + ' is computed: it cannot be edited here');
  const ext = project.ext || {};
  if (f.type === 'number' || f.key === 'price') { const n = Number(t); if (t === '' || !Number.isFinite(n)) return fail(f.name + ' must be a number'); if (view === 'materials' && n < 0) return fail(f.name + ' must be 0 or more'); }
  if (f.options === YN && !/^(yes|no)$/i.test(t)) return fail(f.name + ' is Yes or No');
  if (key === 'mode' && !/^(applied|ignored)$/i.test(t)) return fail('Unit cost is Applied or Ignored');
  if ((key === 'name' || ((view === 'costComponents' || view === 'materialSets') && key === 'code')) && !t) return fail('A ' + (key === 'name' ? 'name' : 'code') + ' is required');
  const val = f.options === YN ? /^y/i.test(t) : f.type === 'number' || key === 'price' ? Number(t) : t;
  let id: any, r: any;
  if (view === 'costComponents') { id = 'F32'; r = CM.updateComponent(CM.normalizeModel(ext.F32, project), rowId, { [key]: val }); }
  else if (view === 'costCentres') { id = 'F58'; r = CC.updateCentre(CC.normalizeCentres(ext.F58), rowId, key === 'mode' ? { ignoreUnitCost: /^i/i.test(t) } : { [key]: val }); }
  else if (view === 'materialSets') { id = 'F59'; const mm = MT.normalizeMaterials(ext.F59); if (key === 'contents') { const it = parseContents(mm, t); if (it.error) return fail(it.error); r = MT.setContents(mm, rowId, it.items); } else r = MT.sets.update(mm, rowId, { [key]: val }); }
  else { id = 'F59'; r = MT.updateMaterial(MT.normalizeMaterials(ext.F59), rowId, { [key]: val }); }
  return r.ok ? { project: withExt(project, id, r.model), error: '' } : fail(r.error);
}

/**
 * Display rows: filtered (filterIds: Set or null), sorted (sort: { key, dir, col } inside each WBS parent; no sort = initial order), grouped by
 * WBS phase rows when structure = 'wbs' (collapsed: { path: true }, level: expand to level N, deeper phases collapsed).
 */
export function buildRows(view?: any, project?: any, opts: any = {}, ctx: any = {}) {
  let rows = rowsOf(view, project, ctx);
  if (ctx.by) { const org = orgOf(project); if (org) rows = rows.filter((r?: any) => !gridHidden(org, ctx.by, view, r.id)); } // E4: rows of an object hidden from the acting user
  if (opts.filterIds) rows = rows.filter((r?: any) => opts.filterIds.has(r.id));
  const fields = opts.fields || catalog(view, project, ctx);
  const keys = [].concat(opts.sort || []).filter((s?: any) => s && s.key).map((s?: any) => ({ f: fields.find((x?: any) => x.key === s.key), col: s.col || {}, dir: s.dir === 'desc' ? -1 : 1 })).filter((k?: any) => k.f);
  if (keys.length) { // blanks last whatever the direction; a tie on every key keeps the initial order
    const vals = new Map(rows.map((r?: any, i?: any) => [r.id, { i, v: keys.map((k?: any) => { const v = valueOf(k.f, r, k.col); return v instanceof Error || v === '' ? null : v; }) }]));
    rows = rows.slice().sort((x?: any, y?: any) => {
      const a = vals.get(x.id), b = vals.get(y.id);
      for (let j = 0; j < keys.length; j++) {
        const p = (a as any).v[j], q = (b as any).v[j];
        if (p == null || q == null) { if (p == null && q == null) continue; return p == null ? 1 : -1; }
        const c = typeof p === 'number' && typeof q === 'number' ? p - q : String(p).localeCompare(String(q), undefined, { numeric: true });
        if (c) return c * keys[j].dir;
      }
      return (a as any).i - (b as any).i;
    });
  }
  if (view === 'activities' && opts.structure && opts.structure !== 'wbs' && opts.structure !== 'none') {
    const ufc = opts.structure.startsWith('uf.') ? opts.structure.slice(3) : null;
    const codeType = opts.structure.startsWith('code.') ? opts.structure.slice(5) : null;
    const vals = ufc ? extOf(project).values : null, blockOf = opts.structure === 'block' ? blockKeys(project) : null;
    const keyOf = (a?: any) => (
      ufc ? String((vals[a.id] || {})[ufc] ?? '') || '(none)'
        : codeType ? getActivityCodeValue(project, a, codeType) || '(unassigned)'
          : opts.structure === 'responsible' ? getResponsibleOf(project, a) || '(unassigned)'
            : groupKeyOf(opts.structure, a, blockOf)
    );
    const order: any[] = [], members = new Map<any, any>();
    for (const r of rows) { const k = keyOf(r); if (!members.has(k)) { members.set(k, []); order.push(k); } members.get(k).push(r); }
    const out: any[] = []; let n = 0; const collapsed = opts.collapsed || {};
    for (const k of order) {
      const closed = !!collapsed[k] || opts.level === 1;
      const list = members.get(k);
      out.push({ kind: 'group', path: k, name: k, depth: 0, count: list.length, activityIds: list.map((r?: any) => r.id), closed, n: ++n });
      if (!closed) for (const r of list) out.push({ kind: 'row', row: r, n: ++n, depth: 1 });
    }
    return out;
  }
  const grouped = opts.structure === 'wbs' && (view === 'activities' || view === 'assignments' || view === 'links') && rows.some((r?: any) => r.wbs);
  if (!grouped) return rows.map((r?: any, i?: any) => ({ kind: 'row', row: r, n: i + 1, depth: 0 }));
  const order: any[] = [], seen = new Set<any>(), members = new Map<any, any>(), allIds = new Map<any, any>();
  for (const r of rowsOf(view, project, ctx)) for (const p of r.wbs ? pathChain(r.wbs) : []) if (!seen.has(p)) { seen.add(p); order.push(p); }
  for (const r of rows) { const k = r.wbs || ''; if (!members.has(k)) members.set(k, []); members.get(k).push(r); }
  const count = new Map<any, any>();
  for (const r of rows) for (const p of r.wbs ? pathChain(r.wbs) : []) {
    count.set(p, (count.get(p) || 0) + 1);
    const arr = allIds.get(p) || [];
    arr.push(r.id);
    allIds.set(p, arr);
  }
  const out: any[] = [], collapsed = opts.collapsed || {}, level = opts.level == null ? null : opts.level;
  let n = 0;
  const hiddenBy = (path?: any) => pathChain(path).slice(0, -1).some((p?: any) => collapsed[p] || (level != null && levelOf(p) >= level));
  const isClosed = (path?: any) => !!collapsed[path] || (level != null && levelOf(path) >= level);
  for (const r of members.get('') || []) out.push({ kind: 'row', row: r, n: ++n, depth: 0 });
  for (const path of sortWbsPaths(project, order)) {
    if (!count.get(path)) continue;
    if (hiddenBy(path)) continue;
    out.push({ kind: 'group', path, name: wbsLabel(project, path), depth: levelOf(path) - 1, count: count.get(path), activityIds: allIds.get(path) || [], closed: isClosed(path), n: ++n });
    if (isClosed(path)) continue;
    for (const r of members.get(path) || []) out.push({ kind: 'row', row: r, n: ++n, depth: levelOf(path) });
  }
  return out;
}

/** Column width that shows the longest text of the column (header included), 28..700 px; ~7 px per character of the 12 px table font. */
export function autofit(field?: any, texts?: any, label?: any) {
  const longest = Math.max(String(label || field.name).length + 2, ...texts.map((s?: any) => String(s).length));
  return Math.max(28, Math.min(700, Math.round(longest * 7 + 16)));
}
/** Statistics of the numeric values of a selection (non-numeric values are counted, not summed). */
export function stats(values?: any) {
  const nums = values.filter((v?: any) => typeof v === 'number' && Number.isFinite(v));
  if (!nums.length) return { n: values.length, numeric: 0, sum: null, min: null, max: null, avg: null };
  const sum = nums.reduce((s?: any, v?: any) => s + v, 0);
  return { n: values.length, numeric: nums.length, sum: Math.round(sum * 1e6) / 1e6, min: Math.min(...nums), max: Math.max(...nums), avg: Math.round(sum / nums.length * 100) / 100 };
}
/** the columns a view starts with: the listed ones, or (a raw table) its first twelve fields */
export const defaultCols = (view?: any, project?: any, ctx?: any) => (DEFAULT_COLS as Record<string, any>)[view] || catalog(view, project, ctx).slice(0, 12).map((f?: any) => f.key);
/** the row count the catalogue pane shows next to a view (cheap: no schedule, no cost roll-up) */
export function viewCount(view?: any, project?: any) {
  const ext = project.ext || {}, acts = project.activities || [];
  if (view === 'activities' || view === 'teams') return acts.length;
  if (view === 'links') return acts.reduce((s?: any, a?: any) => s + (a.preds || []).length, 0);
  if (view === 'resources') return (project.resources || []).length;
  if (view === 'calendars') return Object.keys(project.calendars || {}).length;
  if (view === 'assignments') return acts.reduce((s?: any, a?: any) => s + (Object.values(a.req || {}) as any[]).filter((u?: any) => u > 0).length, 0);
  if (view === 'costComponents') return CM.normalizeModel(ext.F32, project).components.length;
  if (view === 'costCentres') return CC.normalizeCentres(ext.F58).centres.length;
  if (view === 'materials') return MT.normalizeMaterials(ext.F59).materials.length;
  if (view === 'materialSets') return MT.normalizeMaterials(ext.F59).sets.length;
  if (view === 'users') { const o = orgOf(project); return o ? o.users.filter((u?: any) => u && typeof u === 'object').length : 0; }
  if (view === 'project') return 1;
  return rawCount(project, view);
}
export const DEFAULT_COLS = {
  activities: ['id', 'name', 'dur', 'start', 'finish', 'tf', 'ff', 'cost'],
  links: ['from', 'fromName', 'to', 'toName', 'type', 'lag', 'driving'],
  resources: ['id', 'name', 'cap', 'rate', 'acts', 'unitDays', 'cost'],
  calendars: ['id', 'name', 'week', 'days', 'exceptions', 'used'],
  assignments: ['act', 'actName', 'res', 'units', 'dur', 'unitDays', 'cost'],
  costComponents: ['code', 'name', 'basis', 'unitCost', 'quantity', 'discount', 'formula', 'planned', 'actual', 'total', 'qty', 'formulaTotal'],
  costCentres: ['code', 'name', 'incSpend', 'incProfit', 'mode', 'members', 'derived', 'value', 'qty', 'formulaTotal', 'shown'],
  materials: ['code', 'name', 'unit', 'type', 'opening', 'price', 'consumption', 'supply', 'cost', 'deficit'],
  materialSets: ['code', 'name', 'contents', 'count', 'usedBy', 'unitCost'],
  users: ['id', 'name', 'right', 'role', 'email', 'folder', 'notify', 'sendWhole', 'remote', 'openPortfolio', 'lastSent', 'lastReceived'],
  project: ['name', 'npv', 'irr', 'mirr', 'probTerm'],
  teams: ['id', 'name', 'team', 'type', 'volume', 'dur', 'days', 'start'],
};
