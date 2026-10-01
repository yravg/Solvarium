import React from 'react';
import { stamped } from '../../../analysis/parity/stamp.js';
import { expandTemplate } from '../../../analysis/risk/uncertainty.js';
import { branchProblems, runBlock } from '../../../analysis/risk/mc.js';
import { startSimulation, DEFAULT_ITERATIONS, LOW_ITERATIONS, SLOW_RUN_SECONDS, clampIterations, iterationAdvice, workersAvailable } from '../../../analysis/risk/mcPool.js';
import { fnv1a } from '../../../analysis/risk/fingerprint.js';
import { scenarioStoreKey, listScenarios, writeScenarios, uniqueName } from '../../../analysis/risk/scenarios.js';
import { DEMO_REGISTER, DEMO_ACT_MAP, DEMO_RUN } from '../../../analysis/risk/demo.js';
import { convergence, staleReason, resultsStore, percentiles } from '../../../analysis/risk/sensitivity.js';
import { contractTracked } from '../../../analysis/risk/exposure.js';
import { weatherStore, wxPerAct, weatherCfg } from '../../../analysis/risk/weather.js';
import { logAudit } from '../../../projects/auditLog.js';
import { solveCPM } from '../../../engine/engine.js';
import { tr } from '../../../i18n/index.js';
import { baseOf, inputsFor, mainMilestone, records, contractRowsFromRegister } from '../../../analysis/timecost/model.js';
import { ldReferenced, priceProject, xerCostRows } from '../../../analysis/timecost/costs.js';
import { registerStore } from '../../../analysis/risk/register.js';
import { riskModelStore, checkMatrix } from '../../../analysis/risk/correlate.js';
import { loadRegister, wdBetweenIso } from '../../../analysis/forensics/eot.js';
import { projectKey } from '../forensics/useRevisions.js';
import { SetInSetup } from '../timecost/SetupMoney.jsx';

/** Money inputs from Projects · Setup (costs sidecar, per project + revision). Unset fields are null. */
export const setupMoney = ctx => { try { return ldReferenced(inputsFor(baseOf(ctx))).money || {}; } catch { return {}; } };
/** The Project setup inputs of the open version as readers see them: draft LD rates left out, listed in `ldDrafts`. */
export const setupInputs = ctx => { try { return ldReferenced(inputsFor(baseOf(ctx))); } catch { return {}; } };
export const num = v => (+v).toLocaleString('en-GB', { maximumFractionDigits: 1 });
/** One setup rate: its value, or the "set in project setup" link while it is unset. */
export function Rate({ ctx, v, field, label }) {
  return v != null ? <b className="mono" data-testid={'rate-' + field}>{num(v)}</b> : <SetInSetup ctx={ctx} field={field} label={label && label.replace(/[‹›]/g, '')} />;
}

// Artboard classes the shared .an block does not carry (Risk / Exposure / CostRisk boards), scoped to .rk.
const CSS = `
.rk .hd{display:flex;align-items:center;gap:10px;padding:9px 14px 7px 14px;border-bottom:1px solid #EAE0CC}
.rk .th{display:grid;align-items:center;height:22px;padding:0 14px;border-bottom:1px solid #E0D6C2}
.rk .tr{column-gap:0;height:18px;font-size:11px;border-bottom:1px solid #EFE6D4;font-variant-numeric:tabular-nums}
.rk .trk{position:relative;height:10px;border-radius:2px;background:#EFE6D4}
.rk .trk i{position:absolute;left:0;top:0;bottom:0;border-radius:2px}
.rk .tag.sm{height:18px;padding:0 7px;font-size:9.5px;letter-spacing:.04em}
.rk .tag.fl{border-color:#EDB8A9;background:#FBE9E3;color:#B23A20}.rk .tag.fl .dot{background:#D9482B}
.rk .btn{display:inline-flex;align-items:center;gap:7px}
.rk .btn.cream{border-color:#D8CDB8;color:#16261F}
.rk .btn.cream.ghost{border-color:transparent;color:#8A8264}
.rk .btn.sm{height:26px;padding:0 10px;font-size:11.5px;border-radius:7px}
.rk .seg button{height:24px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:#5C6B60;font:inherit;font-size:11.5px;font-weight:600;cursor:pointer}
.rk .seg button.on{background:#14332C;color:#F2EBDD}
.rk .phc{display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:4px;border:1px dashed #C08A1E;font-family:var(--font-mono);font-size:9px;color:#8A6414;white-space:nowrap}
.rk [data-testid="risk-runbar"]>*{flex:none;white-space:nowrap}.rk [data-testid="risk-runbar"]>.rk-fit{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.rk .click{cursor:pointer}.rk .click:hover{background:#F3ECDC}
.rk input.cell{width:100%;height:20px;padding:0 5px;border:1px solid #D8CDB8;border-radius:4px;background:#FFFDF6;font-size:11px;box-sizing:border-box}
.rk input.cell.err{border-color:#D9482B;background:#FBE9E3}
`;
export const RiskStyle = () => <style>{CSS}</style>;

export const pctS = x => (x == null || !isFinite(x) ? '—' : Math.round(x * 100) + '%');
export const fmt1 = x => (x == null || !isFinite(x) ? '—' : (Math.round(x * 10) / 10).toFixed(1));

// Engine day index → date. `t` is an exclusive finish, so the finish day is t − 1 (end of day).
export function dayDate(startDate, t) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(startDate || '2024-07-15');
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + t));
}
export function fmtFinish(startDate, t, unit = 'h:mm', year) {
  if (t == null || !isFinite(t)) return '—';
  const d = dayDate(startDate, Math.max(0, t - 1));
  const dd = String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + (year ? '/' + d.getUTCFullYear() : '');
  return unit === 'd' ? dd : unit === 'h:mm:ss' ? dd + ' 17:00:00' : dd + ' 17:00';
}
// 'YYYY-MM-DD' or 'DD/MM/YYYY' → engine day index (the LD date is an input, never computed).
export function dayIndex(startDate, s) {
  if (!s) return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s), y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; } else if ((m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s))) { y = +m[3]; mo = +m[2]; d = +m[1]; } else return null;
  return Math.round((Date.UTC(y, mo - 1, d) - dayDate(startDate, 0).getTime()) / 86400000);
}

// LD exposure dates when the analyst typed none: Project setup's main milestone, else the EoT register through the
// read-only contract-dates selector (governing, else linked to the finish). null → "no LD date" message, nothing assumed.
function registerContract(ctx) {
  try {
    const F = (ctx.cpm && ctx.cpm.F) || {}, fin = Object.keys(F).reduce((a, k) => (a == null || F[k] > F[a] ? k : a), null);
    const inp = inputsFor(baseOf(ctx)), reg = loadRegister(projectKey(ctx), ctx.project, ctx.startDate);
    const m = mainMilestone(inp, reg, fin);
    if (!m || !m.ldDate) return null;
    // the whole-works milestone activity and the other contract milestones that carry an activity and an LD date (sections):
    // Project setup's contract rows when it has any, else the EoT register. Each is counted on its own finish (US-LD01).
    const rows = (inp.contract || []).length ? inp.contract : contractRowsFromRegister(reg, fin);
    const sections = rows.filter(r => r.id && r.id !== m.id && !r.main && r.act && r.ldDate && !r.timeBarred).map(r => ({ id: r.id, name: r.name || r.id, act: r.act, ldDate: r.ldDate }));
    return { contractDate: m.contractDate || null, eotWd: m.eotWd ?? (m.contractDate ? wdBetweenIso(m.contractDate, m.ldDate) : null), ldDate: m.ldDate, act: m.act || null, sections, fromRegister: !!m.fromRegister };
  } catch { return null; }
}

// ---------------------------------------------------------------- state (ctx.an.risk)
// inputs, register, groups, branches, weather, contract, cost: analyst data; result / resultPost: last runs.
// Register of the open Projects-store version (null for the demo and for projects opened outside the store).
export const regStore = ctx => { const cid = ctx.isDemo ? null : baseOf(ctx).cid; return cid ? registerStore(records(), cid) : null; };
// Correlation groups and branches of the open Projects-store version (null outside the store).
export const modelStore = ctx => { const cid = ctx.isDemo ? null : baseOf(ctx).cid; return cid ? riskModelStore(records(), cid) : null; };
// O/ML/P inputs of the open Projects-store version: one 'risk-inputs' record, carried into the next saved version.
// ponytail: read on every riskState call (one localStorage parse); cache per cid if it shows in profiles.
const INPUTS_KIND = 'risk-inputs';
const inputsCid = ctx => (ctx.isDemo ? null : baseOf(ctx).cid);
// Outside the store (demo, built-in datasets, loose files) the ranges live in localStorage per project name,
// so they survive a reload and a dataset switch too. inputsKey tags the session copy in ctx.an.risk.
export const inputsKey = ctx => inputsCid(ctx) || 'schedmate.risk-inputs.' + (ctx.isDemo ? 'demo' : ctx.meta.name);
export const savedInputs = ctx => {
  const cid = inputsCid(ctx);
  try {
    if (!cid) { const s = localStorage.getItem(inputsKey(ctx)); return s ? JSON.parse(s) : null; }
    const row = records().loadRecords(cid, INPUTS_KIND)[0]; return row ? row.inputs : null;
  } catch { return null; }
};
// Persist, then mirror into the session bag. false = storage full / read-only: nothing changed.
export const saveInputs = (ctx, inputs) => {
  const cid = inputsCid(ctx);
  try {
    if (cid) records().saveRecord(cid, INPUTS_KIND, { id: 1, inputs }, { carry: true });
    else localStorage.setItem(inputsKey(ctx), JSON.stringify(inputs));
  } catch { if (cid) return false; /* no localStorage (node, private mode): session only */ }
  ctx.setAn('risk', { inputs, inputsKey: inputsKey(ctx) });
  return true;
};
export function riskState(ctx) {
  const r = ctx.an.risk || {};
  const demo = ctx.isDemo;
  const rs = regStore(ctx), ms = r.groups && r.branches ? null : modelStore(ctx);
  return {
    iterations: r.iterations || DEFAULT_ITERATIONS, seed: r.seed ?? 42, mode: r.mode || 'pre', unit: r.unit || 'h:mm', rc: !!r.rc,
    inputs: (r.inputs && (!r.inputsKey || r.inputsKey === inputsKey(ctx)) ? r.inputs : null) || savedInputs(ctx) || (demo && ctx.project ? templateInputs(ctx.project) : {}),
    register: rs ? rs.list() : r.register || (demo ? DEMO_REGISTER.map(x => ({ ...x, actsShown: x.acts, acts: x.acts.map(a => DEMO_ACT_MAP[a] || a), cost: x.cost ?? 1.5, mitigationCost: x.postProb < x.prob ? 0.4 : 0 })) : []),
    proposed: r.proposed || null,
    groups: r.groups || (ms ? ms.groups() : []), branches: r.branches || (ms ? ms.branches() : []),
    weather: r.weather !== undefined ? r.weather : (demo ? demoWeather() : null),
    contract: r.contract || (demo ? { contractDate: '2024-11-29', eotWd: 4, ldDate: '2024-12-05', sections: [{ name: 'Section A', ldDate: '2024-10-25' }] } : registerContract(ctx)),
    cost: r.cost !== undefined ? r.cost : (demo && ctx.project ? generatedCost(ctx.project) : pricedCost(ctx)),
    result: r.result || null, resultPost: r.resultPost || null, running: r.running || null,
  };
}

// Default uncertainty on the demo: −10% / +40% triangular on every activity of 3 wd or more (demo value).
export const templateInputs = (project, lo = 0.9, hi = 1.4, minDur = 3, filter) => expandTemplate(project, { lo, hi, minDur, filter });
function demoWeather() {
  // hindcast v1 (demo value): workable share within limits × α per month, Jan..Dec
  return { name: 'hindcast v1', source: 'demo value', location: 'Riverside', years: 30, resolution: '3-hourly', limits: { hs: 1.0, wind: 12 }, alpha: 0.8,
    monthly: [0.33, 0.38, 0.5, 0.62, 0.74, 0.8, 0.82, 0.8, 0.71, 0.58, 0.44, 0.36], acts: ['A18', 'A28'], allowanceWd: 4, treatment: 'included' };
}
// Generated cost index (demo value): time-dependent ∝ duration, fixed lump sum ∝ duration, scaled to budget 100.
export function generatedCost(project) {
  const live = project.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && a.dur > 0);
  const tot = live.reduce((s, a) => s + a.dur * 1.9, 0) || 1;
  const items = {};
  for (const a of live) items[a.id] = { timeDep: +(a.dur * 0.9 * 100 / tot).toFixed(2), fixed: +(a.dur * 1.0 * 100 / tot).toFixed(2) };
  return { items, fixedLo: -0.05, fixedHi: 0.12, demoValue: true };
}

// Cost model of a real project from the cost source order of Project setup (US-CRA01, same priceProject the time-cost track runs):
// 1 cost in the XER · 2 rate card x quantity · 3 spread day rates · 4 lump sums · 5 WBS estimate. Each priced activity becomes a cost item
// (td -> timeDep, fixed -> fixed); an unpriced activity is MISSING, never 0, and is listed (never sampled). The indirect rate per week
// of Project setup is added to every iteration as rate x the sampled duration in weeks (the number the crash curve uses).
// → { items, fixedLo, fixedHi, indirect: { ratePerWeek, endId, detWeeks } | null, indirectMissing, priced, of, missing[], partial[],
//     coverage (priceProject's), sources: { [source]: n }, xer: bool, basis: 'priceProject' } or null (no project / demo).
// Memoised on the project and the inputs that price it; the XER text is read only when the open file is one.
const pricedMemo = new WeakMap();
export function pricedCost(ctx) {
  const P = ctx.project;
  if (!P || ctx.isDemo) return null;
  try {
    const inp = setupInputs(ctx), text = ctx.source && typeof ctx.source.xer === 'string' ? ctx.source.xer : null, m = inp.money || {};
    const key = fnv1a(JSON.stringify([inp.rates, inp.spreads, inp.spreadTags, inp.lumpSums, inp.wbsEstimate, inp.activities, m.indirectRateWeek, inp.indirectEndMilestone])) + ':' + (text ? text.length : 0) + ':' + scheduleSig(P);
    const hit = pricedMemo.get(P);
    if (hit && hit.key === key) return hit.value;
    const cpm = ctx.cpm && ctx.cpm.S && ctx.cpm.F ? ctx.cpm : solveCPM(P);
    if (!cpm || !cpm.ok) return null;
    let xer = null;
    if (text) { try { xer = xerCostRows(text); } catch { xer = null; } }
    const price = priceProject(P, cpm, inp, xer);
    const items = {}, partial = [], sources = {};
    for (const [id, r] of Object.entries(price.per)) {
      if (r.total == null) continue;
      items[id] = { timeDep: +(r.td || 0), fixed: +(r.fixed || 0) };
      if ((r.unrated || []).length) partial.push(id);
      for (const n of r.sources) sources[n] = (sources[n] || 0) + 1;
    }
    const endId = price.coverage.endId, rate = m.indirectRateWeek;
    const detWeeks = endId && cpm.EF && cpm.EF[endId] != null ? Math.max(0, cpm.EF[endId] - (P.dataDate | 0)) / 7 : null;
    const value = { items, fixedLo: -0.05, fixedHi: 0.12, indirect: rate > 0 && endId && detWeeks != null ? { ratePerWeek: +rate, endId, detWeeks } : null, indirectMissing: !(rate > 0),
      priced: Object.keys(items).length, of: Object.keys(price.per).length, missing: price.missing, partial, coverage: price.coverage, sources, xer: !!xer, basis: 'priceProject' };
    pricedMemo.set(P, { key, value });
    return value;
  } catch { return null; }
}

// The activity whose finish is the project's (the engine's default first tracked activity): the latest early finish among live activities.
export function terminalOf(project, cpm) {
  if (!project || !cpm || !cpm.EF) return null;
  const live = project.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE');
  return live.reduce((m, a) => (!m || cpm.EF[a.id] > cpm.EF[m.id] ? a : m), null)?.id || null;
}
// The finishes a run keeps (US-LD01): the whole-works milestone activity first (its LD date counts on it), then the section
// milestones, then the usual project milestones. Without a whole-works activity (or when it is not in the schedule) the project's own
// finish stands first and the Exposure screen says so; nothing here falls back to another milestone silently.
export function trackedFor(contract, project, cpm) {
  const own = contractTracked(contract, project);
  if (!own.length) return undefined; // no contract activity: the engine's default (terminal + the last milestones)
  const whole = contract && contract.act && own[0] === contract.act ? own[0] : null;
  const out = [...new Set([whole || terminalOf(project, cpm) || own[0], ...own])];
  if (cpm && cpm.EF && project) {
    const ms = project.activities.filter(a => a.dur === 0 && a.status !== 'Complete' && a.kind !== 'LOE' && (a.preds || []).length && !out.includes(a.id)).sort((a, b) => cpm.EF[b.id] - cpm.EF[a.id]);
    for (const a of ms) { if (out.length >= 4) break; out.push(a.id); }
  }
  return out;
}

export function buildCfg(st, mode, project, cpm) {
  const events = st.register.filter(e => e.status === 'accepted' && !e.weather && e.ml != null).map(e => ({
    id: e.id, acts: e.acts, prob: e.prob / 100, o: e.o, ml: e.ml, p: e.p, cost: e.cost || 0,
    postProb: e.postProb != null ? e.postProb / 100 : null, postO: e.postO ?? e.o, postMl: e.postMl ?? e.ml, postP: e.postP ?? e.p, postCost: e.cost || 0,
  }));
  const tracked = trackedFor(st.contract, project, cpm);
  return { inputs: st.inputs, events, groups: st.groups, branches: st.branches, weather: st.weather && st.weather.monthly ? st.weather : null, cost: st.cost, mode, ...(tracked ? { tracked } : {}) };
}

// Weather records of the open version for a run (read-only; Weather.jsx owns the editing store): the Projects-store version, else the session bag.
export function wxReadStore(ctx) {
  const cid = ctx.isDemo || !ctx.project ? null : baseOf(ctx).cid, mem = (ctx.an.risk || {}).wxMem || {};
  return weatherStore(cid ? records() : { loadRecords: (c, k) => mem[k] || [], saveRecord: r => r, deleteRecord: () => true }, cid || 'mem');
}

// ---------------------------------------------------------------- iterations (US-MC01)
// Default 10,000, settable from 100 to 100,000; below LOW_ITERATIONS the run bar warns, and a schedule big enough to
// make a run slow gets an estimate beside it. The numbers and the estimate live in mcPool.js (pure, tested in node).
export { DEFAULT_ITERATIONS, MIN_ITERATIONS, MAX_ITERATIONS, LOW_ITERATIONS, SLOW_RUN_SECONDS, clampIterations, estimateSeconds, iterationAdvice, workersAvailable } from '../../../analysis/risk/mcPool.js';

// ---------------------------------------------------------------- running (worker pool, or the page in slices)
let worker = null; // the running simulation handle (mcPool.js startSimulation): { cancel(), abort() }
function portable(p) {
  return { name: p.name, activities: p.activities, calendars: p.calendars, defaultCal: p.defaultCal, horizon: p.horizon, dataDate: p.dataDate, resources: p.resources || [], dayCost: p.dayCost };
}
// Schedule signature: changes when any activity's duration, remaining, status, calendar or logic changes.
const sigs = new WeakMap();
export function scheduleSig(project) {
  if (!project) return null;
  let s = sigs.get(project);
  if (!s) { s = fnv1a(JSON.stringify(project.activities.map(a => [a.id, a.dur, a.remain, a.status, a.cal, a.preds]))); sigs.set(project, s); }
  return s;
}
const costSig = cost => (cost ? fnv1a(JSON.stringify(cost)) : null);
const openCid = ctx => (ctx.isDemo ? null : baseOf(ctx).cid);
// Last stored run of a mode on the open Projects-store version (confidence + criticality records, no iterations), or null.
export const storedRun = (ctx, mode = 'pre') => { const cid = openCid(ctx); return cid ? resultsStore(records(), cid).read(mode) : null; };
// A result is stale when the project version, the schedule, the revision or the cost inputs changed since its run.
export function isStale(ctx, res) {
  const s = res && res.stamp;
  if (!s) return false;
  if (s.rev && ctx.meta && s.rev !== ctx.meta.rev) return true;
  return !!staleReason(s, { cid: openCid(ctx), sched: ctx.project ? scheduleSig(ctx.project) : null, cost: costSig(riskState(ctx).cost) });
}
// Plain reason the correlation groups cannot be simulated, or null (the run is blocked, never silently adjusted).
export function matrixProblem(groups) {
  const m = checkMatrix(groups);
  if (m.ok) return null;
  const c = m.conflicts[0];
  if (c) return tr('risk.corr_conflict', { a: c.a, b: c.b, g1: c.groups[0], v1: c.values[0], g2: c.groups[1], v2: c.values[1] });
  return tr('risk.corr_inconsistent', { v0: m.suggestion.changes.map(x => `${x.a}–${x.b} ${x.from.toFixed(2)} → ${x.to.toFixed(2)}`).join(', ') });
}
// Plain reason a conditional branch cannot be simulated (loop, bad tie-back, step range), or null.
export function branchProblem(project, branches) {
  const ids = new Set(project ? project.activities.map(a => a.id) : []);
  const b = project && branchProblems(project, (branches || []).filter(x => ids.has(x.after) && +x.prob > 0))[0];
  return b ? tr('risk.branch_' + b.code.replace('-', '_'), { id: b.id, at: b.at }) : null;
}
export function startRun(ctx, mode) {
  const st = riskState(ctx);
  if (!ctx.project) { ctx.toast(tr('risk.open_a_project_to_run_the_simulation')); return; }
  const blk = runBlock(ctx.project);
  const why = (blk && blockText(blk)) || matrixProblem(st.groups) || branchProblem(ctx.project, st.branches);
  if (why) { ctx.toast(why); return; }
  const cfg = buildCfg(st, mode, ctx.project, ctx.cpm);
  const month0 = dayDate(ctx.startDate, 0).getUTCMonth();
  // per-operation weather (US-WW01): each operation with its own Hs / Tp limits and alpha, month read at the iteration's own start
  let wxPer = null; try { wxPer = wxPerAct(wxReadStore(ctx)); } catch { wxPer = null; }
  cfg.weather = weatherCfg(cfg.weather, wxPer);
  if (cfg.weather) cfg.weather = { ...cfg.weather, day0Month: month0 };
  // T-45-07: every iteration also runs the hour-resolution CPM, on the P6 file's own calendars once parity passed
  const opts = { iterations: st.iterations, seed: st.seed, rc: st.rc, hours: true, startDate: ctx.startDate, xer: ctx.parity.state === 'passed' && ctx.source && ctx.source.xer ? ctx.source.xer : null };
  const stamp = { iterations: st.iterations, seed: st.seed, mode, rc: st.rc, parity: ctx.parity.state, rev: ctx.meta.rev, cid: openCid(ctx), sched: scheduleSig(ctx.project), cost: costSig(st.cost), at: new Date().toISOString(), weatherSource: wxPer && wxPer.source ? { ...wxPer.source, perOperation: Object.keys(wxPer.perAct).length } : null, weatherRefused: cfg.weather ? null : tr('risk.no_hindcast_dataset'), contract: st.contract, costDemo: !!(st.cost && st.cost.demoValue) };
  const key = mode === 'post' ? 'resultPost' : 'result';
  // keep the analyst data that produced the run, so demo defaults become explicit state
  const keep = { inputs: st.inputs, inputsKey: inputsKey(ctx), register: st.register, weather: st.weather, contract: st.contract, cost: st.cost };
  const finish = (result) => {
    ctx.setAn('risk', { ...keep, [key]: { ...result, stamp }, running: null, mode });
    if (result.cancelled) ctx.toast(tr('risk.cancelled_at', { at: result.cancelled.at.toLocaleString('en-GB'), of: result.cancelled.of.toLocaleString('en-GB') }));
    // keep the run's confidence and criticality records on the open Projects-store version
    if (stamp.cid && result.ok) try { resultsStore(records(), stamp.cid).save(result, stamp, { dataDate: ctx.project.dataDate ?? null }); } catch { /* read-only version: session only */ }
    // one audit row per finished run (T-12-05): who ran how many iterations and where the P80 landed
    if (result.ok) try {
      const n = result.iterations, p80 = percentiles(result, 0)[80];
      logAudit('montecarlo', { project: ctx.meta.name, version: ctx.meta.rev, subject: 'Monte Carlo', message: `${n.toLocaleString('en-GB')} iterations · P80 ${fmtFinish(ctx.startDate, p80, 'd', true)}${result.cancelled ? ' · cancelled' : ''}`, iterations: n, seed: result.seed, mode });
    } catch { /* the log never stops a run */ }
  };
  if (worker) worker.abort();
  runFor = { cid: stamp.cid, sched: stamp.sched };
  ctx.setAn('risk', { ...keep, running: { done: 0, total: st.iterations, mode } });
  // a pool of Web Workers (one per core, at most 8) merges its blocks in order, so the result does not depend on the
  // worker count; the single-file build has no worker file (file:// page), so the run goes on the page in slices
  const handle = startSimulation({ project: portable(ctx.project), cfg, opts }, {
    onProgress: (done, total) => {
      // another project or version opened while running: stop, never write this run into the new one
      if (projectChanged(runFor, { cid: openCid(ctx), sched: runFor && runFor.sched })) { cancelRun(ctx, tr('risk.run_cancelled_project_changed')); return; }
      ctx.setAn('risk', { running: { done, total, mode } });
    },
    onDone: (result) => {
      if (worker !== handle) return;
      worker = null;
      const moved = projectChanged(runFor, { cid: openCid(ctx), sched: runFor && runFor.sched });
      runFor = null;
      if (moved) { ctx.setAn('risk', { running: null }); ctx.toast(tr('risk.run_cancelled_project_changed')); return; }
      if (result.ok === false) { ctx.setAn('risk', { running: null }); if (!result.cancelled) ctx.toast(tr('risk.simulation_failed', { error: result.error })); return; }
      finish(result);
    },
    onError: (error) => { if (worker !== handle) return; worker = null; runFor = null; ctx.setAn('risk', { running: null }); ctx.toast(tr('risk.simulation_failed', { error })); },
  });
  worker = handle;
}
export function cancelRun(ctx, why) {
  // Cancel keeps the iterations done so far: the pool stops between slices and merges the finished blocks.
  // A changed project (why) drops the run instead, so it never lands on another version.
  if (worker && !why) { worker.cancel(); ctx.setAn('risk', p => ({ running: p.running ? { ...p.running, stopping: true } : null })); return; }
  if (worker) { worker.abort(); worker = null; }
  runFor = null;
  ctx.setAn('risk', { running: null });
  if (why) ctx.toast(why);
}
// The project version or schedule a run was started on is no longer the open one.
let runFor = null;
export const projectChanged = (from, now) => !!from && (from.cid !== now.cid || from.sched !== now.sched);
export function currentResult(ctx, st = riskState(ctx)) {
  return st.mode === 'post' ? st.resultPost : st.result;
}

// Strip tags used by every risk screen: unmodelled count (+ list ▸) and the parity warning when not passed.
export function unmodelledCount(ctx, st = riskState(ctx)) {
  if (!ctx.project) return ctx.isDemo ? ctx.demo.risk.unmodelled : 0;
  const res = currentResult(ctx, st);
  if (res && res.unmodelled) return res.unmodelled.length;
  return ctx.project.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && a.dur > 0 && !st.inputs[a.id]).length;
}

// Run strip (Risk / CostRisk boards): Run · iterations · seed · note · convergence · Pre/Post · Re-run · Export.
// convTag: the converged tag without the sparkline (Cost risk); right: items after the spacer.
export function RunBar({ ctx, note, children, showConv = true, convTag = false, right = null, runLabel = 'Re-run ▸' }) {
  const st = riskState(ctx), res = currentResult(ctx, st);
  const demoView = !res && ctx.isDemo;
  const conv = res ? convergence(res) : null;
  const running = st.running;
  React.useEffect(() => { if (worker && projectChanged(runFor, { cid: openCid(ctx), sched: ctx.project ? scheduleSig(ctx.project) : null })) cancelRun(ctx, tr('risk.run_cancelled_project_changed')); });
  const set = (patch) => ctx.setAn('risk', patch);
  const pts = conv && conv.points.length > 1 ? conv.points : null;
  let poly = '0,3 6,15 12,6 18,12 24,8 30,11 36,9 42,10 48,9.5 54,10 64,9.8';
  if (pts) {
    const last = pts[pts.length - 1].p80, span = Math.max(1, ...pts.map(p => Math.abs(p.p80 - last)));
    poly = pts.map((p, i) => `${(i * 64 / (pts.length - 1)).toFixed(1)},${(10 + (p.p80 - last) / span * 8).toFixed(1)}`).join(' ');
  }
  const noParity = ctx.parity.state !== 'passed';
  const blk = runBlock(ctx.project);
  const nActs = ctx.project ? ctx.project.activities.length : 0, adv = iterationAdvice(nActs, st.iterations);
  const tag = demoView || (conv && conv.converged) ? <span className="tag ok sm"><span className="dot" />{tr('risk.converged')}</span> : conv ? <span className="tag warn sm"><span className="dot" />{tr('risk.not_converged')}</span> : null;
  return (
    <div style={{ padding: '10px 14px 0px 14px' }}>
      <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 14, height: 44, padding: '0px 10px 0px 14px' }} data-testid="risk-runbar">
        <span className="lbl">{tr('risk.run')}</span>
        <span className="mono" style={{ fontSize: 11.5, color: '#3E4B41' }}>{tr('risk.iterations')}{' '}<input className="mono" aria-label={tr('risk.iterations')} value={st.iterations} onChange={e => set({ iterations: clampIterations(e.target.value) })} style={{ width: 58, border: 0, background: 'transparent', fontWeight: 700, fontSize: 11.5, color: '#16261F', padding: 0 }} /></span>
        <span className="mono" style={{ fontSize: 11.5, color: '#3E4B41' }}>{tr('risk.seed')}{' '}<input className="mono" aria-label={tr('risk.seed')} value={st.seed} onChange={e => set({ seed: +e.target.value || 0 })} style={{ width: 34, border: 0, background: 'transparent', fontWeight: 700, fontSize: 11.5, color: '#16261F', padding: 0 }} /></span>
        <div style={{ width: 1, height: 22, background: '#E0D6C2' }} />
        <span className="mono rk-fit" title={note || undefined} style={{ fontSize: 10.5, color: '#8A8264' }}>{note || tr('risk.cpm_on_native_calendars_whole_working')}</span>
        {adv.low ? <span className="tag warn sm" data-testid="risk-low-iterations-setting" title={tr('risk.iter_low_hint', { min: LOW_ITERATIONS.toLocaleString('en-GB') }) + (adv.seconds10k >= SLOW_RUN_SECONDS ? ' ' + tr('risk.iter_low_slow_hint', { min: LOW_ITERATIONS.toLocaleString('en-GB'), s: Math.round(adv.seconds10k), acts: nActs.toLocaleString('en-GB') }) : '')}><span className="dot" />{tr('risk.iter_low_tag', { min: LOW_ITERATIONS.toLocaleString('en-GB') })}</span> : null}
        {adv.slow ? <span className="tag warn sm" data-testid="risk-slow-run" title={tr('risk.iter_slow_hint', { acts: nActs.toLocaleString('en-GB'), n: st.iterations.toLocaleString('en-GB'), s: Math.round(adv.secondsNow), w: workersAvailable() })}><span className="dot" />{tr('risk.iter_slow_tag', { s: Math.round(adv.secondsNow) })}</span> : null}
        {showConv ? <>
          <div style={{ width: 1, height: 22, background: '#E0D6C2' }} />
          <span className="lbl">{tr('risk.convergence')}</span>
          <svg width="64" height="20" viewBox="0 0 64 20" style={{ display: 'block' }}><polyline points={poly} fill="none" stroke="#2F6B4F" strokeWidth="1.4" /><line x1="0" y1="10" x2="64" y2="10" stroke="#B7CFC0" strokeDasharray="2 2" /></svg>
          <span className="mono" style={{ fontSize: 10.5, color: '#3E4B41' }}>{demoView ? tr('risk.p80_wd_last', { delta: DEMO_RUN.delta, v1: DEMO_RUN.window.toLocaleString('en-GB') }) : conv ? tr('risk.p80_wd_last', { delta: conv.delta, v1: conv.window.toLocaleString('en-GB') }) : tr('risk.no_run_yet')}</span>
          {tag}
        </> : convTag ? tag : null}
        {children}
        {isStale(ctx, res) ? <span className="tag warn sm" data-testid="risk-stale"><span className="dot" />{tr('risk.results_stale_rerun')}</span> : null}
        {blk ? <span className="tag warn sm" data-testid="risk-blocked" style={{ gap: 6 }}><span className="dot" />{blockText(blk)}{' '}{blk.ids.length
          ? <button type="button" className="btn cream ghost sm" style={{ height: 18, padding: '0 4px' }} onClick={() => ctx.showInGantt && ctx.showInGantt(blk.ids, blockText(blk))}>{tr('risk.blocked_show')}</button>
          : <button type="button" className="btn cream ghost sm" style={{ height: 18, padding: '0 4px' }} onClick={() => ctx.go('valid')}>{tr('risk.blocked_validation')}</button>}</span> : null}
        {noParity ? <span className="tag warn sm" data-testid="risk-parity-warn"><span className="dot" />{tr('risk.parity_not_passed')}</span> : null}
        <div style={{ flexGrow: 1 }} />
        {right}
        <div className="seg cream"><button type="button" className={st.mode === 'pre' ? 'on' : ''} onClick={() => set({ mode: 'pre' })}>{tr('risk.pre_mitigation')}</button><button type="button" className={st.mode === 'post' ? 'on' : ''} onClick={() => set({ mode: 'post' })}>{tr('risk.post')}</button></div>
        {running ? <>
          <span className="trk" style={{ width: 80 }} data-testid="risk-progress-bar"><i style={{ width: (running.total ? running.done / running.total * 100 : 0) + '%', background: '#2F6B4F' }} /></span>
          <span className="mono" style={{ fontSize: 10.5, color: '#3E4B41' }} data-testid="risk-progress">{running.done.toLocaleString('en-GB')} / {running.total.toLocaleString('en-GB')}</span>
          <button className="btn cream sm" type="button" data-testid="risk-cancel" disabled={!!running.stopping} onClick={() => cancelRun(ctx)}>{tr('risk.cancel')}</button>
        </> : <button className="btn ink sm" type="button" data-testid="risk-run" disabled={!!blk} onClick={() => startRun(ctx, st.mode)} title={blk ? blockText(blk) : noParity ? tr('risk.runs_with_a_visible_parity_not_passed') : ''}>{runLabel}</button>}
        <button className="btn cream ghost sm" type="button" onClick={() => exportResult(ctx, res)}>{tr('risk.export')}</button>
      </div>
    </div>
  );
}

export function download(name, text, type = 'text/csv') {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([stamped(name, text)], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// PNG of an SVG string (T-48-09): draws it on a 2x canvas and downloads the bitmap. Browser only.
export function downloadPng(name, svg) {
  if (typeof document === 'undefined') return;
  const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = img.width * 2; cv.height = img.height * 2;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.scale(2, 2); g.drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }, 'image/png');
  };
  img.src = url;
}
function exportResult(ctx, res) {
  if (!res) { ctx.toast(tr('risk.run_the_simulation_first')); return; }
  const st = res.stamp || {};
  const lines = [['iteration', ...res.tracked.map(id => id + ' finish'), 'cost'].join(',')];
  for (let i = 0; i < res.iterations; i++) lines.push([i + 1, ...res.finish.map(a => fmtFinish(ctx.startDate, a[i], 'd', true)), res.hasCost ? res.cost[i].toFixed(2) : ''].join(','));
  download(`risk-${st.mode || 'pre'}-seed${res.seed}-${res.iterations}it.csv`, `# ${ctx.meta.name} · ${ctx.meta.rev} · seed ${res.seed} · ${res.iterations} iterations · parity ${st.parity}\n` + lines.join('\n'));
}

// Stamp every result shows (F24/F45 acceptance): iterations, seed, parity status, revision.
export function RunStamp({ ctx, res }) {
  if (!res) return <span className="mono rk-fit" style={{ fontSize: 9.5, color: '#8A8264' }}>{ctx.isDemo ? tr('risk.it_seed_parity_demo_value', { v0: DEMO_RUN.iterations.toLocaleString('en-GB'), seed: DEMO_RUN.seed, state: ctx.parity.state, rev: ctx.meta.rev }) : tr('risk.no_run_yet')}</span>;
  const s = res.stamp || {};
  return <span className="mono rk-fit" style={{ fontSize: 9.5, color: '#8A8264' }} data-testid="risk-stamp">{tr('risk.it_seed_parity_mitigation', { v0: res.iterations.toLocaleString('en-GB'), seed: res.seed, parity: s.parity, rev: s.rev, v4: s.mode === 'post' ? 'post' : 'pre' })}{res.fingerprint ? ` · #${res.fingerprint}` : ''}{res.cancelled ? <b style={{ color: '#9A6E12' }} data-testid="risk-cancelled">{' · ' + tr('risk.cancelled_at', { at: res.cancelled.at.toLocaleString('en-GB'), of: res.cancelled.of.toLocaleString('en-GB') })}</b> : null}</span>;
}

// Plain reason the schedule cannot be simulated (T-45-07): open ends, a logic loop or no calendar.
export function blockText(b) {
  const ids = b.ids.slice(0, 5).join(', ') + (b.ids.length > 5 ? ' …' : '');
  return b.code === 'open' ? tr('risk.blocked_open', { n: b.ids.length, ids }) : b.code === 'loop' ? tr('risk.blocked_loop') : tr('risk.blocked_nocal', { ids: ids || '—' });
}

// ---------------------------------------------------------------- scenarios (F32)
// Stored beside the plan scenarios, under the same airl.scenarios.v1 namespace, per project.
export const scenarioKey = ctx => scenarioStoreKey((ctx.project && ctx.project.name) || ctx.meta.name);
export const loadScenarios = ctx => listScenarios(scenarioKey(ctx));
export const storeScenarios = (ctx, list) => writeScenarios(scenarioKey(ctx), list);
// Saved scenario record: { id, name, note, at, project (code), rev, dataDate, seed, iterations, mode, parity,
// tracked, p {10,50,80,90} (engine days), cost, ldP80, weatherP80, curve (21 finish days at 0..100%),
// costCurve (21 cost values at 0..100%, null without cost), state }.
export function scenarioOf(ctx, name, note = '') {
  const st = riskState(ctx), res = currentResult(ctx, st);
  if (!res) return null;
  const sorted = res.finish[0].slice().sort((a, b) => a - b);
  const q = x => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(x * sorted.length) - 1))];
  const c = res.hasCost ? res.cost.slice().sort((a, b) => a - b) : null;
  const cq = x => (c ? c[Math.min(c.length - 1, Math.max(0, Math.ceil(x * c.length) - 1))] : null);
  const ld = st.contract && st.contract.ldDate ? dayIndex(ctx.startDate, st.contract.ldDate) : null;
  const wx = res.weather ? res.weather.claim.slice().sort((a, b) => a - b) : null;
  return {
    id: 'S' + Date.now().toString(36), name, note: String(note || '').trim(), at: new Date().toISOString(), project: (ctx.project && ctx.project.name) || ctx.meta.name, rev: ctx.meta.rev, cid: openCid(ctx), dataDate: ctx.meta.dataDate, seed: res.seed, iterations: res.iterations,
    mode: (res.stamp && res.stamp.mode) || st.mode, parity: res.stamp && res.stamp.parity, tracked: res.tracked[0],
    p: { 10: q(0.1), 50: q(0.5), 80: q(0.8), 90: q(0.9) }, cost: c ? { 50: cq(0.5), 80: cq(0.8), 90: cq(0.9) } : null,
    ldP80: ld != null ? Math.max(0, q(0.8) - 1 - ld) : null, weatherP80: wx ? wx[Math.ceil(0.8 * wx.length) - 1] : null,
    curve: Array.from({ length: 21 }, (_, i) => q(Math.max(0.001, i / 20))),
    costCurve: c ? Array.from({ length: 21 }, (_, i) => cq(Math.max(0.001, i / 20))) : null, // cost at 0..100 % in 5 % steps, for the Scenarios overlay
    state: { inputs: st.inputs, register: st.register, groups: st.groups, branches: st.branches, weather: st.weather, contract: st.contract, cost: st.cost, iterations: res.iterations, seed: res.seed, mode: (res.stamp && res.stamp.mode) || st.mode, rc: !!res.rc },
  };
}
export function saveScenario(ctx, name, note) {
  const s = scenarioOf(ctx, uniqueName(loadScenarios(ctx), name || `Scenario ${loadScenarios(ctx).length + 1}`), note);
  if (!s) { ctx.toast(tr('risk.run_the_simulation_first')); return null; }
  const ok = storeScenarios(ctx, [...loadScenarios(ctx), s]);
  ctx.toast(ok ? `Saved ${s.name} · ${s.rev} · seed ${s.seed}` : tr('risk.could_not_save_browser_storage'));
  ctx.setAn('risk', { scenariosRev: Date.now() });
  return s;
}
