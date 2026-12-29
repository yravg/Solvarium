// The run state of a Monte Carlo analysis (CODE-09): pure, no React. What the Risk screens, the workspace windows and the chat agent read
// to build a simulation: the analyst's inputs, register, groups, weather, contract and cost (riskState), the run config (buildCfg) and the
// schedule signature a stored result is checked against. Moved verbatim from views/analysis/risk/common.jsx, which re-exports it, so the
// agent no longer loads a JSX module for its run helpers.
import { expandTemplate } from './uncertainty.js';
import { DEFAULT_ITERATIONS } from './mcPool.js';
import { fnv1a } from './fingerprint.js';
import { DEMO_REGISTER, DEMO_ACT_MAP } from './demo.ts';
import { contractTracked } from './exposure.ts';
import { weatherStore } from './weather.ts';
import { registerStore } from './register.js';
import { riskModelStore } from './correlate.ts';
import { localInputsKey, loadLocalInputs, saveLocalInputs, loadLocalRegister, saveLocalRegister, loadLocalRiskModel, saveLocalRiskModel } from './riskPersist.ts';
import { solveCPM } from '../../engine/engine.js';
import { baseOf, inputsFor, mainMilestone, records, contractRowsFromRegister } from '../timecost/model.js';
import { ldReferenced, priceProject, xerCostRows } from '../timecost/costs.js';
import { loadRegister, wdBetweenIso } from '../forensics/eot.js';
import { projectKey } from '../forensics/stores.js';

/** Money inputs from Projects · Setup (costs sidecar, per project + revision). Unset fields are null. */
export const setupMoney = ctx => { try { return ldReferenced(inputsFor(baseOf(ctx))).money || {}; } catch { return {}; } };
/** The Project setup inputs of the open version as readers see them: draft LD rates left out, listed in `ldDrafts`. */
export const setupInputs = ctx => { try { return ldReferenced(inputsFor(baseOf(ctx))); } catch { return {}; } };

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
export const inputsKey = ctx => inputsCid(ctx) || localInputsKey(ctx);
export const savedInputs = ctx => {
  const cid = inputsCid(ctx);
  try {
    if (!cid) return loadLocalInputs(ctx);
    const row = records().loadRecords(cid, INPUTS_KIND)[0]; return row ? row.inputs : null;
  } catch { return null; }
};
export const saveInputs = (ctx, inputs) => {
  const cid = inputsCid(ctx);
  try {
    if (cid) records().saveRecord(cid, INPUTS_KIND, { id: 1, inputs }, { carry: true });
    else saveLocalInputs(ctx, inputs);
  } catch { if (cid) return false; }
  ctx.setAn('risk', { inputs, inputsKey: inputsKey(ctx) });
  return true;
};
export const saveRegister = (ctx, register, extra = {}) => {
  const key = inputsKey(ctx);
  ctx.setAn('risk', { ...extra, register, registerKey: key });
  const rs = regStore(ctx);
  if (rs) { rs.replace(register); return true; }
  saveLocalRegister(ctx, register);
  return true;
};
export const saveRiskModel = (ctx, patch, prevGroups = [], prevBranches = []) => {
  const key = inputsKey(ctx);
  const groups = patch.groups ?? prevGroups;
  const branches = patch.branches ?? prevBranches;
  ctx.setAn('risk', { groups, branches, modelKey: key });
  if (!modelStore(ctx)) saveLocalRiskModel(ctx, { groups, branches });
  return true;
};
export const levelledShown = (ctx) => !!(ctx.plan && ctx.plan.ok !== false);
export function riskState(ctx) {
  const r = ctx.an.risk || {};
  const demo = ctx.isDemo;
  const key = inputsKey(ctx);
  const rs = regStore(ctx);
  const sameReg = !r.registerKey || r.registerKey === key;
  const sameMod = !r.modelKey || r.modelKey === key;
  const localReg = rs ? null : loadLocalRegister(ctx);
  const localMod = sameMod && r.groups && r.branches ? null : (modelStore(ctx) ? null : loadLocalRiskModel(ctx));
  const ms = sameMod && r.groups && r.branches ? null : modelStore(ctx);
  return {
    iterations: r.iterations || DEFAULT_ITERATIONS, seed: r.seed ?? 42, mode: r.mode || 'pre', unit: r.unit || 'h:mm', rc: r.rc !== undefined ? !!r.rc : levelledShown(ctx),
    inputs: (r.inputs && (!r.inputsKey || r.inputsKey === key) ? r.inputs : null) || savedInputs(ctx) || (demo && ctx.project ? templateInputs(ctx.project) : {}),
    register: rs ? rs.list() : (sameReg && r.register ? r.register : null) || localReg || (demo ? DEMO_REGISTER.map(x => ({ ...x, actsShown: x.acts, acts: x.acts.map(a => DEMO_ACT_MAP[a] || a), cost: x.cost ?? 1.5, mitigationCost: x.postProb < x.prob ? 0.4 : 0 })) : []),
    proposed: r.proposed || null,
    groups: (sameMod && r.groups) || (ms ? ms.groups() : localMod ? localMod.groups : []),
    branches: (sameMod && r.branches) || (ms ? ms.branches() : localMod ? localMod.branches : []),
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
  const events = st.register.filter(e => e.status === 'accepted' && e.enabled !== false && !e.weather && e.ml != null).map(e => ({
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

// Schedule signature: changes when any activity's duration, remaining, status, calendar or logic changes.
const sigs = new WeakMap();
export function scheduleSig(project) {
  if (!project) return null;
  let s = sigs.get(project);
  if (!s) { s = fnv1a(JSON.stringify(project.activities.map(a => [a.id, a.dur, a.remain, a.status, a.cal, a.preds]))); sigs.set(project, s); }
  return s;
}
