import { solveCPM, computeDragTable, makeCalendar, airl, makeOrder, auditSchedule } from '../../engine/engine.js';
import { solveRcpspRlJs } from '../../engine/rcpspRl.js';
import { simulate } from '../risk/mc.js';
import { targetRows, fixTargets, criticalSchedule, trendPoint, clampProb } from '../../workspace/logic/riskTargets.ts';
import { scenOf } from '../../workspace/logic/riskScenarios.ts';
import { addBaselineCopy, assignBaselineSlot } from '../baselines/baselines.js';
import { computeForensicDelaySplit, buildHandoverDossier } from './handoverDelay.ts';
import { wasmValueDistSamples } from '../../engine/analysisWasmBridge.ts';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const round4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
const clamp01 = (v) => Math.max(0, Math.min(1, Number(v) || 0));
function num(v, fb) {
  if (v === null || v === undefined || v === '') return fb;
  const x = Number(v);
  return Number.isFinite(x) ? x : fb;
}

export function invNorm(p) {
  const q = Math.max(1e-12, Math.min(1 - 1e-12, Number(p) || 0.5));
  if (Math.abs(q - 0.5) < 1e-15) return 0;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pLow = 0.02425, pHigh = 1 - pLow;
  if (q < pLow) {
    const r = Math.sqrt(-2 * Math.log(q));
    return (((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
  }
  if (q <= pHigh) {
    const u = q - 0.5, r = u * u;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * u / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const r = Math.sqrt(-2 * Math.log(1 - q));
  return -(((((c[0] * r + c[1]) * r + c[2]) * r + c[3]) * r + c[4]) * r + c[5]) / ((((d[0] * r + d[1]) * r + d[2]) * r + d[3]) * r + 1);
}

export const MILESTONE_NAME_RE = /\b(?:cod|rfsu|handover|mechanical\s+completion|substantial\s+completion|final\s+completion|completion|commission(?:ing)?|sail[\s-]?away|turnover)\b/i;

export function normalizeProjectForEngine(project) {
  const rawActs = (project && project.activities) || [];
  const sumDur = rawActs.reduce((s, a) => s + Math.max(0, num(a.dur, num(a.d, 0))), 0);
  const horizon = Math.max(120, num(project && project.horizon, 0), sumDur * 2 + 60);
  const wk7 = [true, true, true, true, true, true, true];
  if (!project) return { horizon, defaultCal: '7d', calendars: { '7d': makeCalendar('7d', '7-day', wk7, 0, horizon) }, resources: [], activities: [] };
  const hasCal = project.calendars && project.defaultCal && project.calendars[project.defaultCal];
  let calendars, defaultCal;
  if (hasCal) {
    defaultCal = project.defaultCal;
    calendars = {};
    for (const [cid, cal] of Object.entries(project.calendars)) {
      if (cal && cal.idxBefore && num(cal.horizon, 0) >= horizon) calendars[cid] = cal;
      else if (cal && Array.isArray(cal.week)) calendars[cid] = makeCalendar(cal.id || cid, cal.name || cid, cal.week, cal.day0 | 0, horizon, { nonWorkDays: cal.exceptions, workDays: cal.workExceptions });
      else calendars[cid] = makeCalendar(cid, cid, wk7, 0, horizon);
    }
  } else {
    defaultCal = '7d';
    calendars = { '7d': makeCalendar('7d', '7-day', wk7, 0, horizon) };
  }
  const resources = (project.resources || []).map((r) => ({ ...r, cap: Math.max(1, num(r.cap, num(r.max, 4))) }));
  const activities = rawActs.map((a) => ({
    ...a,
    dur: Math.max(0, num(a.dur, num(a.d, 0))),
    preds: Array.isArray(a.preds) ? a.preds.map((p) => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : { ...p })) : [],
    req: a.req && typeof a.req === 'object' ? { ...a.req } : {},
    cal: a.cal && calendars[a.cal] ? a.cal : defaultCal,
  }));
  return { ...project, horizon, defaultCal, calendars, resources, activities };
}

export const SOLAR_VBP_GOLDEN = Object.freeze({
  valuePerDay: 250000,
  activities: [
    { id: 'A', name: 'Solar Inverter & Grid Tie', dragWd: 10, ci: 0.7, expectedPDrag: 7, expectedDeltaV: 1750000 },
    { id: 'B', name: 'Substation Trenching', dragWd: 5, ci: 0.2, expectedPDrag: 1, expectedDeltaV: 250000 },
  ],
});

export const DEFAULT_VALUE_SPEC = Object.freeze({
  projection: 'joint', baseRevenueNpv: 0, valuePerDay: 0, dailyIndirectCost: 0, dailyIdleCost: 0,
  ldPerDay: 0, ldCap: null, earlyBonusPerDay: 0, riskLambda: 0, discountRate: 0.08, targetConfidence: 0.75,
  targetFinishWd: null, baselineFinishWd: null, contractorContractPrice: 0, contractorBaseCost: 0,
  curveModel: 'spider', seed: 20261218, mcIterations: 200,
});

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hasThreeScenarios(project) {
  const f60 = project && project.ext && project.ext.F60;
  if (!f60 || typeof f60 !== 'object') return false;
  const sc = scenOf(project);
  return ['opt', 'pes'].some((w) => {
    const v = sc[w];
    return v && (Object.keys(v.durs || {}).length > 0 || Object.keys(v.rates || {}).length > 0 || Object.keys(v.vols || {}).length > 0 || (v.add && v.add.length > 0) || (v.remove && v.remove.length > 0) || v.dayCost != null);
  });
}

function buildMcConfig(project, opts = {}) {
  if (opts.mcCfg && typeof opts.mcCfg === 'object') return opts.mcCfg;
  const acts = (project && project.activities) || [];
  const rawInputs = {
    ...((project && project.risk && project.risk.inputs) || {}),
    ...((project && project.ext && project.ext.F24 && project.ext.F24.inputs) || {}),
    ...((project && project.ext && project.ext.F31 && project.ext.F31.inputs) || {}),
    ...(opts.mcInputs || {}),
  };
  const inputs = {};
  for (const [id, s] of Object.entries(rawInputs)) {
    if (s && s.o != null && s.ml != null && s.p != null) {
      const o = Math.max(0, num(s.o, 0)), ml = Math.max(o, num(s.ml, o)), p = Math.max(ml, num(s.p, ml));
      inputs[id] = { ...s, o, ml, p, dist: s.dist || 'tri' };
    }
  }
  const f60 = hasThreeScenarios(project) ? scenOf(project) : null;
  for (const a of acts) {
    if (inputs[a.id]) continue;
    const ml = Math.max(0, num(a.dur, num(a.d, 0)));
    const hasAct = a.durOpt != null || a.durPes != null || a.opt != null || a.pes != null;
    const hasF60 = f60 && ((f60.opt && a.id in f60.opt.durs) || (f60.pes && a.id in f60.pes.durs));
    if (!hasAct && !hasF60) continue;
    const o = Math.max(0, Math.min(hasAct ? num(a.durOpt ?? a.opt, ml) : num(f60.opt.durs[a.id], ml), ml));
    const p = Math.max(ml, hasAct ? num(a.durPes ?? a.pes, ml) : num(f60.pes.durs[a.id], ml));
    if (p > o) inputs[a.id] = { o, ml, p, dist: a.dist || 'tri' };
  }
  const events = opts.mcEvents || (project && project.ext && project.ext.F31 && project.ext.F31.events) || (project && project.ext && project.ext.F24 && project.ext.F24.events) || (project && project.risk && project.risk.events) || [];
  const groups = (project && project.ext && project.ext.F31 && project.ext.F31.groups) || [];
  return !Object.keys(inputs).length && !events.length ? null : { inputs, events, groups };
}

function activityProgressRatio(a) {
  if (!a) return 0;
  if (a.status === 'Complete' || a.done === true) return 1;
  if (a.pct != null || a.pctComplete != null) return clamp01(num(a.pct ?? a.pctComplete, 0) / 100);
  const dur = Math.max(0, num(a.origDur, num(a.dur, num(a.d, 0))));
  if (a.status === 'Active' && dur > 0 && (a.remain != null || a.remDur != null)) return clamp01((dur - Math.max(0, num(a.remain ?? a.remDur, dur))) / dur);
  return 0;
}

function pickFirst(candidates) {
  for (const [val, source] of candidates) {
    if (val !== null && val !== undefined && val !== '' && Number.isFinite(Number(val))) return { value: Number(val), source };
  }
  return null;
}

export function hydrateValueSpec(project, overrides = {}) {
  const ext = (project && ((project.ext && project.ext.F222) || (project.extensions && project.extensions.F222))) || {};
  const ext189 = (project && project.ext && project.ext.F189) || {};
  const ext73 = (project && project.ext && project.ext.F73) || {};
  const ext63 = (project && project.ext && project.ext.F63) || {};
  const acts = (project && project.activities) || [];
  const resRates = Object.fromEntries(((project && project.resources) || []).map((r) => [r.id, Math.max(0, num(r.rate, 0))]));

  let actDirectCost = 0, hasActCost = false;
  for (const a of acts) {
    const explicit = num(a.cost ?? a.budgetCost ?? a.fixedCost, null);
    if (explicit != null && explicit > 0) { actDirectCost += explicit; hasActCost = true; }
    else if (a.req && typeof a.req === 'object') {
      const d = Math.max(0, num(a.dur, num(a.d, 0)));
      const daily = Object.entries(a.req).reduce((s, [rid, u]) => s + Math.max(0, num(u, 0)) * (resRates[rid] || 0), 0);
      if (d * daily > 0) { actDirectCost += d * daily; hasActCost = true; }
    }
  }

  const f73Gen = Array.isArray(ext73.generated) && ext73.generated.length ? ext73.generated.reduce((s, r) => s + Math.max(0, num(r && r.amount, 0)), 0) : null;
  const f73Contract = ext73.pay && num(ext73.pay.contract, 0) > 0 ? Number(ext73.pay.contract) : null;
  const compRate = Array.isArray(ext73.comps) && ext73.comps.length ? num((ext73.comps[1] && ext73.comps[1].rate) ?? (ext73.comps[0] && ext73.comps[0].rate), null) : null;
  const f73Rate = ext73.settings && ext73.settings.useDiscount === false
    ? 0
    : (ext73.discountRate != null ? (num(ext73.discountRate, 0.08) > 1 ? num(ext73.discountRate, 8) / 100 : num(ext73.discountRate, 0.08)) : (compRate != null ? (compRate > 1 ? compRate / 100 : compRate) : null));

  const f189Price = ext189.agreement && ext189.agreement.contractPrice != null && ext189.agreement.contractPrice !== '' ? num(ext189.agreement.contractPrice, null) : null;
  const cal = project && project.calendars && project.defaultCal && project.calendars[project.defaultCal];
  const wkDays = (cal && Array.isArray(cal.week) && cal.week.filter(Boolean).length) || 5;
  const f189Ld = ext189.ld && ext189.ld.delayRate != null && ext189.ld.delayRate !== ''
    ? (ext189.ld.rateUnit === 'week' ? num(ext189.ld.delayRate, 0) / wkDays : num(ext189.ld.delayRate, 0))
    : null;
  const f189Cap = ext189.ld && ext189.ld.cap != null && ext189.ld.cap !== '' ? num(ext189.ld.cap, null) : null;
  const f189Bonus = Array.isArray(ext189.milestones) && ext189.milestones.some((m) => m && m.bonusRate != null && m.bonusRate !== '')
    ? ext189.milestones.reduce((mx, m) => Math.max(mx, num(m && m.bonusRate, 0)), 0)
    : null;

  const sources = {}, assumptions = [];
  const take = (key, list, defVal, trackAssume = false) => {
    const p = pickFirst(list);
    sources[key] = p ? p.source : (trackAssume ? 'unconfigured' : 'default');
    if (!p && trackAssume) assumptions.push(key);
    return p ? p.value : defVal;
  };

  const dailyIndirectCost = take('dailyIndirectCost', [[overrides.dailyIndirectCost, 'override'], [ext.dailyIndirectCost, 'ext.F222'], [project && project.dayCost, 'project.dayCost']], 0);
  const dailyIdleCost = take('dailyIdleCost', [[overrides.dailyIdleCost, 'override'], [ext.dailyIdleCost, 'ext.F222']], 0);
  const ldPerDay = take('ldPerDay', [[overrides.ldPerDay, 'override'], [ext.ldPerDay, 'ext.F222'], [ext189.ratePerWd, 'ext.F189'], [f189Ld, 'ext.F189.ld'], [project && project.penaltyPerDay, 'project.penaltyPerDay']], 0);
  const ldCapPick = pickFirst([[overrides.ldCap, 'override'], [ext.ldCap, 'ext.F222'], [f189Cap, 'ext.F189.ld.cap'], [project && project.ldCap, 'project.ldCap']]);
  const ldCap = ldCapPick ? ldCapPick.value : null;
  sources.ldCap = ldCapPick ? ldCapPick.source : 'uncapped';

  const earlyBonusPerDay = take('earlyBonusPerDay', [[overrides.earlyBonusPerDay, 'override'], [ext.earlyBonusPerDay, 'ext.F222'], [f189Bonus, 'ext.F189.milestones']], 0);
  const riskLambda = take('riskLambda', [[overrides.riskLambda, 'override'], [ext.riskLambda, 'ext.F222']], 0);
  const discountRate = take('discountRate', [[overrides.discountRate, 'override'], [ext.discountRate, 'ext.F222'], [f73Rate, 'ext.F73']], DEFAULT_VALUE_SPEC.discountRate, true);
  const contractorBaseCost = take('contractorBaseCost', [[overrides.contractorBaseCost, 'override'], [hasActCost ? actDirectCost : null, 'activities.cost'], [ext.contractorBaseCost, 'ext.F222']], 0, true);
  const contractorContractPrice = take('contractorContractPrice', [[overrides.contractorContractPrice, 'override'], [ext.contractorContractPrice, 'ext.F222'], [f189Price, 'ext.F189.agreement'], [f73Contract, 'ext.F73.pay'], [f73Gen && f73Gen > 0 ? f73Gen : null, 'ext.F73.generated']], 0, true);
  const baseRevenueNpv = take('baseRevenueNpv', [[overrides.baseRevenueNpv, 'override'], [ext.baseRevenueNpv, 'ext.F222'], [ext73.npv, 'ext.F73.npv'], [f73Gen && f73Gen > 0 ? f73Gen : null, 'ext.F73.generated'], [f73Contract, 'ext.F73.pay'], [f189Price, 'ext.F189.agreement']], 0, true);
  const derivedVd = dailyIndirectCost + ldPerDay + earlyBonusPerDay;
  const valuePerDay = take('valuePerDay', [[overrides.valuePerDay, 'override'], [ext.valuePerDay, 'ext.F222'], [project && project.valuePerDay, 'project.valuePerDay'], [derivedVd > 0 ? derivedVd : null, 'derived.dayCost+LD+bonus']], 0, true);

  const f63Proj = ext63.fixed && ext63.fixed.targets && ext63.fixed.targets.project;
  const targetPick = pickFirst([[overrides.targetFinishWd, 'override'], [ext.targetFinishWd, 'ext.F222'], [f63Proj && f63Proj.finish, 'ext.F63.fixed'], [project && project.deadlineWd, 'project.deadlineWd']]);
  const baselinePick = pickFirst([[overrides.baselineFinishWd, 'override'], [ext.baselineFinishWd, 'ext.F222'], [f63Proj && f63Proj.finishPlan, 'ext.F63.fixed']]);
  const targetConfidence = Math.max(0.01, Math.min(0.999, num(overrides.targetConfidence, num(ext.targetConfidence, DEFAULT_VALUE_SPEC.targetConfidence))));
  const projection = overrides.projection || ext.projection || DEFAULT_VALUE_SPEC.projection;

  return {
    ...DEFAULT_VALUE_SPEC, ...ext, ...overrides, projection, targetConfidence, dailyIndirectCost, dailyIdleCost,
    ldPerDay, ldCap, earlyBonusPerDay, riskLambda, discountRate, contractorBaseCost, contractorContractPrice,
    baseRevenueNpv, valuePerDay, targetFinishWd: targetPick ? targetPick.value : null,
    baselineFinishWd: baselinePick ? baselinePick.value : null, sources, assumptions, isAssumed: assumptions.length > 0,
  };
}

export function resolvePlan(project, plan) {
  if (plan && plan.ok && plan.S && plan.F) return plan;
  if (!project || !(project.activities || []).length) return { ok: true, makespan: 0, makespanWd: 0, S: {}, F: {}, TF: {}, overloads: [] };
  try {
    const cpm = solveCPM(normalizeProjectForEngine(project));
    if (cpm && cpm.ok) return cpm;
    return { ok: false, error: String((cpm && cpm.error) || 'CPM solve failed'), makespan: 0, makespanWd: 0, S: {}, F: {}, TF: {}, overloads: [] };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e), makespan: 0, makespanWd: 0, S: {}, F: {}, TF: {}, overloads: [] };
  }
}

function resolveGroundedTargetWd(project, spec, baselineWd) {
  if (spec.targetFinishWd != null && Number.isFinite(Number(spec.targetFinishWd))) return Number(spec.targetFinishWd);
  if (hasThreeScenarios(project)) {
    try {
      const row = targetRows(normalizeProjectForEngine(project), { prob: round2(spec.targetConfidence * 100), model: spec.curveModel || 'spider', base: 'ml' })[0];
      if (row && row.finish && Number.isFinite(row.finish.target)) return round2(row.finish.target);
    } catch { return baselineWd; }
  }
  return baselineWd;
}

export function evaluateProjectValue(project, planInput, specOverrides = {}) {
  const spec = hydrateValueSpec(project, specOverrides);
  const plan = resolvePlan(project, planInput);
  const acts = (project && project.activities) || [];
  const finishWd = num(plan.makespanWd, num(plan.makespan, 0));
  const baselineWd = spec.baselineFinishWd != null ? num(spec.baselineFinishWd, finishWd) : finishWd;
  const targetWd = resolveGroundedTargetWd(project, spec, baselineWd);
  const extraDirectCost = num(specOverrides.extraDirectCost, num(plan.extraDirectCost, 0));
  const idleDays = num(specOverrides.idleDays, (plan.overloads || []).length);
  const tailVarDays = num(specOverrides.tailVarDays, Math.max(0, round2((targetWd - baselineWd) * 0.45 + Math.max(0, finishWd - baselineWd) * 0.35)));

  const lateWd = Math.max(0, finishWd - targetWd);
  const earlyWd = Math.max(0, targetWd - finishWd);
  const codDeltaWd = baselineWd - finishWd;
  const indirectCost = finishWd * spec.dailyIndirectCost;
  const idleCost = idleDays * spec.dailyIdleCost;
  const rawLd = lateWd * spec.ldPerDay;
  const ldExposure = spec.ldCap != null && Number.isFinite(spec.ldCap) ? Math.min(spec.ldCap, rawLd) : rawLd;
  const earlyBonus = earlyWd * spec.earlyBonusPerDay;
  const riskPenalty = spec.riskLambda * tailVarDays;

  const earlierRevenue = Math.max(0, codDeltaWd) * spec.valuePerDay + earlyBonus;
  const delayToCod = Math.max(0, -codDeltaWd) * spec.valuePerDay + ldExposure;
  const baseIndirect = baselineWd * spec.dailyIndirectCost;
  const costDelta = (indirectCost - baseIndirect) + extraDirectCost + idleCost;
  const clientNpv = spec.baseRevenueNpv + codDeltaWd * spec.valuePerDay - extraDirectCost * 0.5 - ldExposure * 0.15 - riskPenalty * 0.6;
  const contractorMargin = spec.contractorContractPrice - spec.contractorBaseCost - extraDirectCost - indirectCost - idleCost + earlyBonus - ldExposure - riskPenalty * 0.4;
  const jointValue = spec.baseRevenueNpv - extraDirectCost - indirectCost - idleCost + earlyBonus - ldExposure + codDeltaWd * spec.valuePerDay - riskPenalty;
  const activeValue = spec.projection === 'client' ? clientNpv : (spec.projection === 'contractor' ? contractorMargin : jointValue);

  const bEarly = Math.max(0, targetWd - baselineWd), bLate = Math.max(0, baselineWd - targetWd);
  const bLd = spec.ldCap != null && Number.isFinite(spec.ldCap) ? Math.min(spec.ldCap, bLate * spec.ldPerDay) : bLate * spec.ldPerDay;
  const baselineJoint = spec.baseRevenueNpv - baseIndirect + bEarly * spec.earlyBonusPerDay - bLd - spec.riskLambda * Math.max(0, round2((targetWd - baselineWd) * 0.45));
  const netDeltaVsBaseline = jointValue - baselineJoint;
  const needleZone = netDeltaVsBaseline > 1000 ? 'creation' : (netDeltaVsBaseline < -1000 ? 'destruction' : 'neutral');
  const denom = Math.max(1, spec.valuePerDay > 0 ? spec.valuePerDay * 10 : Math.abs(baselineJoint) * 0.1 || 10000);
  const needleAngle = round2(Math.max(-1, Math.min(1, netDeltaVsBaseline / denom)) * 75);

  const workActs = acts.filter((a) => a.kind !== 'LOE');
  const totalActDur = workActs.reduce((s, a) => s + Math.max(0, num(a.origDur, num(a.dur, num(a.d, 0)))), 0);
  const doneActDur = workActs.reduce((s, a) => s + Math.max(0, num(a.origDur, num(a.dur, num(a.d, 0)))) * activityProgressRatio(a), 0);
  const scopePct = totalActDur > 0 ? round2((doneActDur / totalActDur) * 100) : (workActs.length > 0 ? round2((workActs.reduce((s, a) => s + activityProgressRatio(a), 0) / workActs.length) * 100) : 0);

  return {
    projection: spec.projection, finishWd: round2(finishWd), baselineWd: round2(baselineWd), targetWd: round2(targetWd),
    lateWd: round2(lateWd), earlyWd: round2(earlyWd), valuePerDay: spec.valuePerDay, value: round2(activeValue),
    isAssumed: spec.isAssumed, assumptions: spec.assumptions, scopePct, spec,
    projections: {
      client: { label: 'Client (Owner / Investor)', npv: round2(clientNpv), codShiftWd: round2(codDeltaWd), revenueDelta: round2(codDeltaWd * spec.valuePerDay), capexDelta: round2(extraDirectCost * 0.5) },
      contractor: { label: 'Contractor (Builder)', margin: round2(contractorMargin), indirectCost: round2(indirectCost), idleCost: round2(idleCost), ldExposure: round2(ldExposure), earlyBonus: round2(earlyBonus) },
      joint: { label: 'Joint Convergence', value: round2(jointValue), netDeltaVsBaseline: round2(netDeltaVsBaseline), needleZone, needleAngle },
    },
    components: {
      baseNpv: round2(spec.baseRevenueNpv), earlierRevenue: round2(earlierRevenue), costAvoidance: round2(Math.max(0, -costDelta)),
      riskReduction: round2(Math.max(0, -riskPenalty + spec.riskLambda * Math.max(0, (targetWd - baselineWd) * 0.45))),
      delayToCod: round2(-delayToCod), costIncrease: round2(-Math.max(0, costDelta)), indirectCost: round2(-indirectCost),
      extraDirectCost: round2(-extraDirectCost), idleCost: round2(-idleCost), earlyBonus: round2(earlyBonus),
      ldExposure: round2(-ldExposure), codValueShift: round2(codDeltaWd * spec.valuePerDay), riskPenalty: round2(-riskPenalty),
    },
  };
}

export function diffProjectValue(baseEval, altEval) {
  const b = baseEval.components, a = altEval.components;
  const bars = [
    { key: 'codValueShift', label: 'COD / Revenue Shift', delta: round2(a.codValueShift - b.codValueShift) },
    { key: 'extraDirectCost', label: 'Direct / Crash Cost', delta: round2(a.extraDirectCost - b.extraDirectCost) },
    { key: 'indirectCost', label: 'Indirect Burn', delta: round2(a.indirectCost - b.indirectCost) },
    { key: 'idleCost', label: 'Crew / Idle Cost', delta: round2(a.idleCost - b.idleCost) },
    { key: 'bonusLd', label: 'Bonus & LD Delta', delta: round2((a.earlyBonus + a.ldExposure) - (b.earlyBonus + b.ldExposure)) },
    { key: 'riskPenalty', label: 'Risk VaR Delta', delta: round2(a.riskPenalty - b.riskPenalty) },
  ];
  const exactDeltaV = round2(altEval.projections.joint.value - baseEval.projections.joint.value);
  const sumBars = round2(bars.reduce((s, x) => s + x.delta, 0));
  return {
    baseV: baseEval.projections.joint.value, altV: altEval.projections.joint.value, deltaV: exactDeltaV, sumBars,
    reconciled: Math.abs(exactDeltaV - sumBars) <= 0.05, bars, deltaFinishWd: round2(altEval.finishWd - baseEval.finishWd),
    zone: exactDeltaV > 1000 ? 'creation' : (exactDeltaV < -1000 ? 'destruction' : 'neutral'),
  };
}

function runRealMonteCarlo(normProj, mcCfg, opts, spec) {
  if (!mcCfg) return null;
  try {
    const iters = Math.max(20, Math.min(1000, Math.round(num(opts.iterations, spec.mcIterations))));
    const seed = Math.round(num(opts.seed, spec.seed)) || 1;
    const res = simulate(normProj, mcCfg, { iterations: iters, seed, withoutCorrelation: true, hours: false });
    return res && res.ok ? res : null;
  } catch { return null; }
}

export function computeActivityValueImpact(project, planInput, specOverrides = {}, opts = {}) {
  const spec = hydrateValueSpec(project, specOverrides);
  const acts = (project && project.activities) || [];
  if (!acts.length) return { valuePerDay: spec.valuePerDay, totalPDragWd: 0, totalDeltaV: 0, ciSource: 'none', rows: [] };

  const normProj = normalizeProjectForEngine(project);
  const plan = resolvePlan(normProj, planInput);
  const dragMap = opts.dragMap || (() => {
    try {
      const dt = computeDragTable(normProj, { mode: 'cpm' });
      const m = {};
      for (const r of (dt && dt.rows) || []) m[r.id] = num(r.dragWd, 0);
      return m;
    } catch { return {}; }
  })();

  const hasInjectedCi = !!(opts.ciMap && Object.keys(opts.ciMap).length > 0);
  const mcCfg = hasInjectedCi ? null : buildMcConfig(normProj, opts);
  const mcRes = opts.mcResult || (mcCfg ? runRealMonteCarlo(normProj, mcCfg, opts, spec) : null);
  const f60 = hasThreeScenarios(normProj) ? scenOf(normProj) : null;
  const hoursPerDay = num(project && project.hoursPerDay, 8);

  const rows = acts.map((a) => {
    const dur = Math.max(0, num(a.dur, num(a.d, 0)));
    const tf = plan.TF && a.id in plan.TF ? num(plan.TF[a.id], 0) : num(a.tf, 0);
    const dragWd = a.id in dragMap ? num(dragMap[a.id], 0) : 0;
    let ci = 0, ciEstimated = false, ciSource = 'deterministic_cpm';
    if (opts.ciMap && a.id in opts.ciMap) { ci = clamp01(opts.ciMap[a.id]); ciSource = 'ciMap'; }
    else if (a.ci != null) { ci = clamp01(a.ci); ciSource = 'activity'; }
    else if (mcRes && mcRes.crit) { ci = a.status === 'Complete' ? 0 : clamp01(mcRes.crit[a.id] ?? 0); ciSource = 'mc'; }
    else {
      const isCrit = plan.critical instanceof Set ? plan.critical.has(a.id) : (tf <= 0 && a.status !== 'Complete' && a.kind !== 'LOE');
      ci = isCrit ? 1 : 0;
      ciEstimated = true;
    }

    const ciVal = round4(ci);
    const pDragWd = round2(ciVal * dragWd);
    const deltaV = round2(pDragWd * spec.valuePerDay);
    const crashCostPerDay = a.crash && a.crash.costPerDay != null
      ? Math.max(0, num(a.crash.costPerDay, 0))
      : (a.crashCostPerDay != null ? Math.max(0, num(a.crashCostPerDay, 0)) : (a.crashCost != null && dur > 0 ? Math.max(0, num(a.crashCost, 0)) / dur : 0));
    const crashCost = round2(a.crashCost != null ? Math.max(0, num(a.crashCost, 0)) : crashCostPerDay * dur);
    const accelNetRoi = round2(round2(Math.min(1, Math.max(0, pDragWd)) * spec.valuePerDay) - crashCostPerDay);
    const pesD = a.durPes != null || a.pes != null ? Math.max(dur, num(a.durPes ?? a.pes, dur)) : (f60 && f60.pes && a.id in f60.pes.durs ? Math.max(dur, num(f60.pes.durs[a.id], dur)) : dur);
    const bufferShareWd = pesD > dur ? round2((pesD - dur) * 0.5 * ciVal) : 0;

    return {
      id: a.id, name: a.name || a.id, wbs: a.wbs || 'WBS', durWd: dur, tfWd: round2(tf), dragWd: round2(dragWd),
      ci: ciVal, ciEstimated, ciSource, pDragWd, valuePerDay: spec.valuePerDay, deltaV, crashCost,
      crashCostPerDay: round2(crashCostPerDay), accelNetRoi, bufferShareWd, bufferShareHours: round2(bufferShareWd * hoursPerDay),
      isValueCritical: deltaV > 0 && pDragWd >= 0.5,
    };
  });

  rows.sort((x, y) => (y.deltaV - x.deltaV) || (y.pDragWd - x.pDragWd) || String(x.id).localeCompare(String(y.id)));
  return {
    valuePerDay: spec.valuePerDay,
    totalPDragWd: round2(rows.reduce((s, r) => s + r.pDragWd, 0)),
    totalDeltaV: round2(rows.reduce((s, r) => s + r.deltaV, 0)),
    ciSource: mcRes ? 'mc' : (hasInjectedCi ? 'ciMap' : (rows.some((r) => !r.ciEstimated) ? 'activity' : 'deterministic_cpm')),
    rows,
  };
}

export function evaluateValueDistributionSamples(
  finishes,
  spec,
  { extraDirectCost = 0, idleDays = 0, baselineWd = 0, targetWd = 0, binCount = 12 } = {},
) {
  const n = finishes.length;
  const idleCost = idleDays * spec.dailyIdleCost;
  const hasLdCap = spec.ldCap != null && Number.isFinite(spec.ldCap);
  const fArr = finishes instanceof Float64Array ? finishes : Float64Array.from(finishes);
  const params = new Float64Array([
    spec.baseRevenueNpv,
    spec.dailyIndirectCost,
    extraDirectCost,
    idleCost,
    spec.earlyBonusPerDay,
    spec.ldPerDay,
    hasLdCap ? 1 : 0,
    hasLdCap ? spec.ldCap : 0,
    spec.valuePerDay,
    spec.riskLambda,
    baselineWd,
    targetWd,
  ]);
  const raw = wasmValueDistSamples(fArr, params, binCount);
  if (raw) {
    const minV = raw[7], maxV = raw[8], span = Math.max(1, maxV - minV);
    const bins = Array.from({ length: binCount }, (_, idx) => ({
      idx,
      lo: round2(minV + (span * idx) / binCount),
      hi: round2(minV + (span * (idx + 1)) / binCount),
      count: raw[10 + idx],
    }));
    return {
      expectedV: raw[0], p50V: raw[1], p80V: raw[2], p20V: raw[3],
      p50Wd: raw[4], p80Wd: raw[5], hitTarget: raw[6], bins,
    };
  }
  const values = new Array(n);
  let hitTarget = 0;
  for (let i = 0; i < n; i++) {
    const simFin = finishes[i];
    if (simFin <= targetWd + 1e-9) hitTarget++;
    const lateWd = Math.max(0, simFin - targetWd);
    const earlyWd = Math.max(0, targetWd - simFin);
    const codDeltaWd = baselineWd - simFin;
    const indirectCost = simFin * spec.dailyIndirectCost;
    const rawLd = lateWd * spec.ldPerDay;
    const ldExposure = hasLdCap ? Math.min(spec.ldCap, rawLd) : rawLd;
    const earlyBonus = earlyWd * spec.earlyBonusPerDay;
    const tailVarDays = Math.max(0, round2((targetWd - baselineWd) * 0.45 + Math.max(0, simFin - baselineWd) * 0.35));
    const riskPenalty = spec.riskLambda * tailVarDays;
    values[i] = round2(spec.baseRevenueNpv - extraDirectCost - indirectCost - idleCost + earlyBonus - ldExposure + codDeltaWd * spec.valuePerDay - riskPenalty);
  }
  const sv = values.slice().sort((a, b) => a - b);
  const sf = Array.from(finishes).sort((a, b) => a - b);
  const pctAt = (arr, q) => (arr.length ? arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * q)))] : 0);
  const expectedV = sv.length ? round2(sv.reduce((s, v) => s + v, 0) / sv.length) : 0;
  const minV = sv[0] || 0, maxV = sv[sv.length - 1] || 0, span = Math.max(1, maxV - minV);
  const bins = Array.from({ length: binCount }, (_, idx) => ({ idx, lo: round2(minV + (span * idx) / binCount), hi: round2(minV + (span * (idx + 1)) / binCount), count: 0 }));
  for (const v of sv) bins[maxV === minV ? 0 : Math.min(binCount - 1, Math.floor(((v - minV) / span) * binCount))].count++;
  return {
    expectedV,
    p50V: round2(pctAt(sv, 0.5)), p80V: round2(pctAt(sv, 0.2)), p20V: round2(pctAt(sv, 0.8)),
    p50Wd: round2(pctAt(sf, 0.5)), p80Wd: round2(pctAt(sf, 0.8)),
    hitTarget, bins,
  };
}

export function evaluateValueDistribution(project, planInput, specOverrides = {}, opts = {}) {
  const spec = hydrateValueSpec(project, specOverrides);
  const normProj = normalizeProjectForEngine(project);
  const plan = resolvePlan(normProj, planInput);
  const acts = normProj.activities || [];
  const baseWd = Math.max(0, num(plan.makespanWd, num(plan.makespan, 0)));
  const iters = Math.max(20, Math.min(500, Math.round(num(opts.iterations, spec.mcIterations))));
  const seed = Math.round(num(opts.seed, spec.seed)) || 1;
  const zScore = round3(invNorm(spec.targetConfidence));

  let threeRow = null;
  if (hasThreeScenarios(normProj)) {
    try { threeRow = targetRows(normProj, { prob: round2(spec.targetConfidence * 100), model: spec.curveModel || 'spider', base: 'ml' })[0] || null; }
    catch { threeRow = null; }
  }

  const mcCfg = buildMcConfig(normProj, opts);
  const mcRes = opts.mcResult || (mcCfg ? runRealMonteCarlo(normProj, mcCfg, { ...opts, iterations: iters, seed }, spec) : null);
  let projectSigma = 0, finishes = [], mcSource = 'mc.js', isEstimated = false;

  if (mcRes && Array.isArray(mcRes.finish) && mcRes.finish[0] && mcRes.finish[0].length > 0) {
    const wdIdx = mcRes.wdIdx;
    finishes = mcRes.finish[0].map((d) => (Array.isArray(wdIdx) && wdIdx.length ? round2(wdIdx[Math.max(0, Math.min(wdIdx.length - 1, d | 0))]) : round2(d)));
    projectSigma = num(mcRes.projSdWd, 0);
  } else {
    mcSource = 'parametric_normal';
    isEstimated = true;
    const rng = mulberry32(seed);
    const rssVar = acts.reduce((acc, a) => {
      const d = Math.max(0, num(a.dur, num(a.d, 0)));
      const tf = plan.TF && a.id in plan.TF ? num(plan.TF[a.id], 0) : num(a.tf, 0);
      if (tf > Math.max(4, baseWd * 0.15) || d <= 0) return acc;
      const sigma = Math.max(0, num(a.durPes ?? a.pes, d * 1.25) - d) / 1.6448536;
      return acc + sigma * sigma;
    }, 0);
    projectSigma = acts.length > 0 ? Math.max(0.5, Math.sqrt(rssVar)) : 0;
    for (let i = 0; i < iters; i++) {
      const z = Math.sqrt(-2 * Math.log(Math.max(1e-7, rng()))) * Math.cos(2 * Math.PI * rng());
      finishes.push(acts.length > 0 ? Math.max(0, round2(baseWd + z * projectSigma)) : 0);
    }
  }

  let baselineWd, recommendedReserveWd, targetWd;
  if (threeRow && threeRow.finish && Number.isFinite(threeRow.finish.target)) {
    baselineWd = spec.baselineFinishWd != null ? num(spec.baselineFinishWd, threeRow.finish.plan) : round2(threeRow.finish.plan);
    recommendedReserveWd = round2(threeRow.finish.buffer);
    targetWd = spec.targetFinishWd != null ? num(spec.targetFinishWd, round2(threeRow.finish.target)) : round2(threeRow.finish.target);
    mcSource = mcRes ? 'three_scenarios+mc.js' : 'three_scenarios';
    isEstimated = false;
  } else {
    baselineWd = spec.baselineFinishWd != null ? num(spec.baselineFinishWd, baseWd) : baseWd;
    recommendedReserveWd = round2(Math.max(0, invNorm(spec.targetConfidence) * projectSigma));
    targetWd = spec.targetFinishWd != null ? num(spec.targetFinishWd, round2(baseWd + recommendedReserveWd)) : round2(baseWd + recommendedReserveWd);
  }

  const extraDirectCost = num(specOverrides.extraDirectCost, num(plan.extraDirectCost, 0));
  const idleDays = num(specOverrides.idleDays, (plan.overloads || []).length);
  const distAgg = evaluateValueDistributionSamples(finishes, spec, { extraDirectCost, idleDays, baselineWd, targetWd, binCount: 12 });
  const { expectedV, p50V, p80V, p20V, p50Wd, p80Wd, hitTarget, bins } = distAgg;
  const pTarget = threeRow && threeRow.finish && spec.targetFinishWd == null ? round2(spec.targetConfidence * 100) : (finishes.length ? round2((hitTarget / finishes.length) * 100) : 100);
  const bufferTotalWd = Math.max(0, round2(targetWd - baselineWd));
  const bufferConsumedWd = round2(Math.max(0, baseWd - baselineWd));
  const bufferConsumedPct = bufferTotalWd > 0 ? round2((bufferConsumedWd / bufferTotalWd) * 100) : (baseWd > targetWd ? 100 : 0);
  const bufferZone = bufferConsumedPct < 50 ? 'ok' : (bufferConsumedPct < 100 ? 'watch' : 'over');

  return {
    iterations: finishes.length, expectedV, p50V, p80V, p20V,
    p50Wd, p80Wd, pTarget, zTarget: zScore, projectSigma: round2(projectSigma),
    recommendedReserveWd, baselineWd: round2(baselineWd), targetWd: round2(targetWd), bufferTotalWd, bufferConsumedWd, bufferConsumedPct, bufferZone, mcSource, isEstimated, bins,
  };
}

export function attributeValueDelta(project, basePlan, altPlan, specOverrides = {}, altProject = null) {
  const baseImp = computeActivityValueImpact(project, basePlan, specOverrides);
  const altImp = computeActivityValueImpact(altProject || project, altPlan, specOverrides);
  const altById = Object.fromEntries(altImp.rows.map((r) => [r.id, r]));
  return baseImp.rows
    .map((b) => {
      const a = altById[b.id] || { dragWd: 0, ci: 0, pDragWd: 0, deltaV: 0 };
      return { id: b.id, name: b.name, deltaDragWd: round2(a.dragWd - b.dragWd), deltaCi: round2(a.ci - b.ci), deltaPDragWd: round2(a.pDragWd - b.pDragWd), deltaV: round2(b.deltaV - a.deltaV) };
    })
    .sort((x, y) => Math.abs(y.deltaV) - Math.abs(x.deltaV))
    .slice(0, 5);
}

function solveFeasiblePlan(normProj, orderRule = 'LST', customOrder = null) {
  if (!(normProj.activities || []).length) return { plan: { ok: true, makespan: 0, makespanWd: 0, S: {}, F: {}, TF: {}, usage: {}, overloads: [] }, order: [], audit: { ok: true, problems: [], checkedLinks: 0, checkedResDays: 0 } };
  if ((normProj.resources || []).length > 0) {
    const ord = Array.isArray(customOrder) && customOrder.length === normProj.activities.length ? customOrder : makeOrder(normProj, orderRule);
    const plan = airl(normProj, ord);
    if (!plan || !plan.ok) return { plan: plan || { ok: false, error: 'airl failed', S: {}, F: {}, usage: {}, overloads: [] }, order: ord, audit: { ok: false, problems: [String((plan && plan.error) || 'airl failed')], checkedLinks: 0, checkedResDays: 0 } };
    return { plan, order: ord, audit: auditSchedule(normProj, plan) };
  }
  const cpm = solveCPM(normProj);
  if (!cpm || !cpm.ok) return { plan: cpm || { ok: false, error: 'cpm failed', S: {}, F: {}, usage: {}, overloads: [] }, order: [], audit: { ok: false, problems: [String((cpm && cpm.error) || 'cpm failed')], checkedLinks: 0, checkedResDays: 0 } };
  return { plan: cpm, order: cpm.order || [], audit: auditSchedule(normProj, cpm) };
}

export function optimizeValue(project, specOverrides = {}, opts = {}) {
  const normProj = normalizeProjectForEngine(project);
  const spec = hydrateValueSpec(normProj, specOverrides);
  const baseFeas = solveFeasiblePlan(normProj, 'LST');
  const baseEval = evaluateProjectValue(normProj, baseFeas.plan, spec);
  const refSpec = { ...spec, baselineFinishWd: spec.baselineFinishWd != null ? spec.baselineFinishWd : baseEval.finishWd, targetFinishWd: baseEval.targetWd };
  const baseRefEval = evaluateProjectValue(normProj, baseFeas.plan, refSpec);
  const impact = computeActivityValueImpact(normProj, baseFeas.plan, refSpec, opts);
  const topDriver = impact.rows.find((r) => r.durWd >= 2) || null;
  const hasRes = (normProj.resources || []).length > 0;
  const branches = [{
    id: 'B0_Baseline', label: hasRes ? 'Baseline AIRL (LST)' : 'Baseline CPM Plan', strategy: 'baseline', engine: hasRes ? 'airl' : 'cpm',
    verified: !!(baseFeas.plan.ok && baseFeas.audit.ok), audit: baseFeas.audit, finishWd: baseRefEval.finishWd, extraDirectCost: 0,
    eval: baseRefEval, diff: diffProjectValue(baseRefEval, baseRefEval), drivers: [], project: normProj, plan: baseFeas.plan, order: baseFeas.order,
  }];

  if (topDriver && topDriver.durWd >= 2) {
    const srcAct = (normProj.activities || []).find((a) => a.id === topDriver.id);
    const maxCut = srcAct && srcAct.crash && srcAct.crash.maxCut != null ? Math.max(1, Math.min(topDriver.durWd - 1, Math.round(num(srcAct.crash.maxCut, 1)))) : Math.min(3, Math.max(1, Math.floor(topDriver.durWd * 0.25)));
    const crashSpend = Math.round(topDriver.crashCostPerDay * maxCut);
    const crashedProj = { ...normProj, activities: (normProj.activities || []).map((a) => (a.id === topDriver.id ? { ...a, dur: Math.max(1, a.dur - maxCut) } : a)) };
    const feas1 = solveFeasiblePlan(crashedProj, 'LST');
    const e1 = evaluateProjectValue(crashedProj, feas1.plan, { ...refSpec, extraDirectCost: crashSpend, idleDays: (feas1.plan.overloads || []).length });
    branches.push({
      id: 'B1_CrashTopPDrag', label: `Accelerate ${topDriver.id} (-${maxCut}d)`, strategy: 'crash_pdrag', engine: hasRes ? 'airl' : 'cpm',
      verified: !!(feas1.plan.ok && feas1.audit.ok), audit: feas1.audit, finishWd: e1.finishWd, extraDirectCost: crashSpend,
      eval: e1, diff: diffProjectValue(baseRefEval, e1), drivers: attributeValueDelta(normProj, baseFeas.plan, feas1.plan, refSpec, crashedProj),
      project: crashedProj, plan: feas1.plan, order: feas1.order, crashEdit: { actId: topDriver.id, cut: maxCut, extraDirectCost: crashSpend },
    });
  }

  if ((normProj.activities || []).length >= 2 && hasRes) {
    const rlOut = opts.rlOut || solveRcpspRlJs(normProj, { seed: spec.seed, schedules: Math.max(16, num(opts.schedules, num(opts.generations, 12) * 8)) });
    const rlFeas = rlOut && rlOut.ok && Array.isArray(rlOut.order)
      ? solveFeasiblePlan(normProj, 'LST', rlOut.order)
      : { plan: { ok: false, error: (rlOut && rlOut.error) || 'rcpsp-rl failed', S: {}, F: {}, usage: {}, overloads: [] }, order: [], audit: { ok: false, problems: [String((rlOut && rlOut.error) || 'rcpsp-rl failed')], checkedLinks: 0, checkedResDays: 0 } };
    const eRl = evaluateProjectValue(normProj, rlFeas.plan, { ...refSpec, extraDirectCost: 0, idleDays: (rlFeas.plan.overloads || []).length });
    branches.push({
      id: 'B2_RcpspRl', label: 'RCPSP-RL Value Resequence', strategy: 'rcpsp-rl', engine: 'rcpsp-rl',
      verified: !!(rlFeas.plan.ok && rlFeas.audit.ok && rlOut && rlOut.verified), audit: rlFeas.audit, finishWd: eRl.finishWd, extraDirectCost: 0,
      eval: eRl, diff: diffProjectValue(baseRefEval, eRl), drivers: attributeValueDelta(normProj, baseFeas.plan, rlFeas.plan, refSpec),
      project: normProj, plan: rlFeas.plan, order: rlFeas.order,
    });
    if (branches.length < 3) {
      const rf = solveFeasiblePlan(normProj, 'LFT');
      if (rf.plan.ok && rf.audit.ok) {
        const er = evaluateProjectValue(normProj, rf.plan, { ...refSpec, extraDirectCost: 0, idleDays: (rf.plan.overloads || []).length });
        branches.push({
          id: 'B3_Airl_LFT', label: 'AIRL Priority (LFT)', strategy: 'airl_priority', engine: 'airl',
          verified: true, audit: rf.audit, finishWd: er.finishWd, extraDirectCost: 0,
          eval: er, diff: diffProjectValue(baseRefEval, er), drivers: attributeValueDelta(normProj, baseFeas.plan, rf.plan, refSpec),
          project: normProj, plan: rf.plan, order: rf.order,
        });
      }
    }
  }

  branches.sort((a, b) => b.eval.projections.joint.value - a.eval.projections.joint.value);
  return {
    best: branches[0],
    baseline: baseRefEval,
    branches,
    audit: { ok: branches.length > 0 && branches.every((b) => b.verified && b.audit && b.audit.ok), count: branches.length, problems: branches.flatMap((b) => (b.audit && b.audit.problems) || []) },
  };
}

export function lockSdpmTargets(project, specOverrides = {}, opts = {}) {
  const normProj = normalizeProjectForEngine(project);
  const spec = hydrateValueSpec(normProj, specOverrides);
  const plan = resolvePlan(normProj, opts.plan);
  if (!plan.ok) return { ok: false, error: plan.error || 'CPM failed' };

  const dist = evaluateValueDistribution(normProj, plan, spec, opts);
  const prob = clampProb(Math.round(spec.targetConfidence * 100));
  const e43 = (normProj.ext && normProj.ext.F43) || {};
  const model = spec.curveModel || e43.model || 'spider', base = e43.base || 'ml';
  const fixed = fixTargets(normProj, { prob, probs: e43.probs || {}, model, base });
  const baselineFinishWd = round2(num(plan.makespanWd, num(plan.makespan, 0)));
  const targetFinishWd = round2(fixed.targets && fixed.targets.project && Number.isFinite(fixed.targets.project.finish) ? fixed.targets.project.finish : dist.targetWd);
  if (!fixed.targets.project || !Number.isFinite(fixed.targets.project.finish)) {
    fixed.targets.project = { finish: targetFinishWd, finishPlan: baselineFinishWd, cost: round2(spec.contractorBaseCost + targetFinishWd * spec.dailyIndirectCost), costPlan: round2(spec.contractorBaseCost + baselineFinishWd * spec.dailyIndirectCost) };
  }

  const cs = criticalSchedule(normProj, { prob, model, durations: 'exp', target: targetFinishWd });
  const baseApplied = cs && cs.ok ? cs.applied : normProj;
  let nextProj = {
    ...project, horizon: baseApplied.horizon, defaultCal: baseApplied.defaultCal, calendars: baseApplied.calendars, resources: baseApplied.resources,
    activities: baseApplied.activities.map((a) => ({
      ...a, es: plan.S && a.id in plan.S ? plan.S[a.id] : (a.es ?? 0), ef: plan.F && a.id in plan.F ? plan.F[a.id] : (a.ef ?? a.dur ?? 0),
      blStart: plan.S && a.id in plan.S ? plan.S[a.id] : a.blStart, blFinish: plan.F && a.id in plan.F ? plan.F[a.id] : a.blFinish, blDur: a.dur,
    })),
    ext: { ...((project && project.ext) || {}) },
  };

  const blAdded = addBaselineCopy(nextProj, { name: `${nextProj.name || 'Project'} — SDPM Lock P${prob}`, type: 'Contract Baseline', dataDateIso: String(nextProj.dataDate || 0) });
  const blAssigned = assignBaselineSlot(blAdded.project, 'project', blAdded.baseline.id);
  nextProj = blAssigned.ok ? blAssigned.project : blAdded.project;

  const prevF63 = (nextProj.ext && nextProj.ext.F63) || {};
  let trends = Array.isArray(prevF63.trends) ? prevF63.trends.slice() : [];
  if (hasThreeScenarios(nextProj)) {
    try {
      const pt = trendPoint(nextProj, fixed, { label: opts.label || nextProj.name || `DD${nextProj.dataDate | 0}` });
      trends = [...trends.filter((p) => !(p.dataDate === pt.dataDate && p.label === pt.label)), pt].sort((a, b) => a.dataDate - b.dataDate);
    } catch { trends = trends.slice(); }
  }
  nextProj.ext = { ...nextProj.ext, F63: { ...prevF63, fixed, trends } };

  const prevF189 = (nextProj.ext && nextProj.ext.F189) || { agreement: { form: 'SDPM-VBP' }, exhibits: [], milestones: [], ld: { rateUnit: 'day' }, noticePeriods: {}, scheduleReq: {} };
  const termAct = (nextProj.activities || []).reduce((bestA, a) => (!bestA || ((plan.F && plan.F[a.id]) || 0) >= ((plan.F && plan.F[bestA.id]) || -1) ? a : bestA), null);
  const nextMilestones = Array.isArray(prevF189.milestones) && prevF189.milestones.length > 0
    ? prevF189.milestones.map((m) => ({ ...m }))
    : (termAct ? [{ id: 'M-COD', name: termAct.name || 'COD Target Finish', type: 'completion', activityId: termAct.id, ldApplies: spec.ldPerDay > 0, ...(spec.earlyBonusPerDay > 0 ? { bonusRate: spec.earlyBonusPerDay } : {}) }] : []);
  nextProj.ext.F189 = {
    ...prevF189,
    agreement: { form: (prevF189.agreement && prevF189.agreement.form) || 'SDPM-VBP', ...(prevF189.agreement || {}), ...(spec.contractorContractPrice > 0 && !(prevF189.agreement && prevF189.agreement.contractPrice) ? { contractPrice: spec.contractorContractPrice } : {}) },
    milestones: nextMilestones,
    ld: { rateUnit: 'day', ...(prevF189.ld || {}), ...(spec.ldPerDay > 0 ? { delayRate: spec.ldPerDay } : {}), ...(spec.ldCap != null && Number.isFinite(spec.ldCap) ? { cap: spec.ldCap } : {}) },
  };

  const provenance = { lockedBy: 'F222', dataDate: nextProj.dataDate | 0, model, prob, baselineId: blAdded.baseline.id, baselineFinishWd, targetFinishWd, valuePerDay: spec.valuePerDay, criticalScheduleOk: !!(cs && cs.ok) };
  nextProj.ext.F222 = { ...((nextProj.ext && nextProj.ext.F222) || {}), projection: spec.projection, valuePerDay: spec.valuePerDay, targetConfidence: prob / 100, baselineFinishWd, targetFinishWd, provenance };
  return { ok: true, project: nextProj, fixed, criticalSchedule: cs, baseline: blAdded.baseline, provenance, baselineFinishWd, targetFinishWd };
}

export function computeProposalValueMeta(baseProject, basePlanInput, propProject, propPlanInput, specOverrides = {}) {
  const bProj = normalizeProjectForEngine(baseProject), pProj = normalizeProjectForEngine(propProject || baseProject);
  const bPlan = resolvePlan(bProj, basePlanInput), pPlan = resolvePlan(pProj, propPlanInput);
  const baseSpec = hydrateValueSpec(bProj, specOverrides);
  const bDist0 = evaluateValueDistribution(bProj, bPlan, baseSpec, { seed: baseSpec.seed, iterations: 120 });
  const refSpec = { ...baseSpec, baselineFinishWd: bDist0.baselineWd, targetFinishWd: bDist0.targetWd };
  const bEval = evaluateProjectValue(bProj, bPlan, refSpec), bDist = evaluateValueDistribution(bProj, bPlan, refSpec, { seed: baseSpec.seed, iterations: 120 });
  const pSpec = { ...refSpec, extraDirectCost: num(specOverrides.extraDirectCost, 0) };
  const pEval = evaluateProjectValue(pProj, pPlan, pSpec), pDist = evaluateValueDistribution(pProj, pPlan, pSpec, { seed: baseSpec.seed, iterations: 120 });
  const top = computeActivityValueImpact(pProj, pPlan, refSpec).rows[0] || null;
  const deltaFinishWd = round2(pEval.finishWd - bEval.finishWd), deltaEV = round2(pDist.expectedV - bDist.expectedV);
  const deltaV = round2(pEval.projections.joint.value - bEval.projections.joint.value);
  return {
    deltaFinishWd, deltaEV, deltaV, deltaPTarget: round2(pDist.pTarget - bDist.pTarget), deltaBufferPct: round2(pDist.bufferConsumedPct - bDist.bufferConsumedPct),
    beforeFinishWd: bEval.finishWd, afterFinishWd: pEval.finishWd, beforeEV: bDist.expectedV, afterEV: pDist.expectedV,
    beforePTarget: bDist.pTarget, afterPTarget: pDist.pTarget, bufferPct: pDist.bufferConsumedPct,
    topPDrag: top ? `${top.id} (${top.pDragWd}d)` : '—',
    zone: deltaEV > 1000 ? 'creation' : (deltaEV < -1000 ? 'destruction' : 'neutral'),
  };
}

function collectAncestorIds(activities, targetId) {
  const byId = new Map((activities || []).map((a) => [a.id, a])), seen = new Set();
  const stack = [...(((byId.get(targetId) || {}).preds) || []).map((p) => (typeof p === 'string' ? p : p && p.id)).filter(Boolean)];
  while (stack.length) {
    const cur = stack.pop();
    if (!cur || seen.has(cur) || cur === targetId) continue;
    seen.add(cur);
    const node = byId.get(cur);
    if (node && Array.isArray(node.preds)) for (const p of node.preds) { const pid = typeof p === 'string' ? p : p && p.id; if (pid && !seen.has(pid)) stack.push(pid); }
  }
  return seen;
}

function buildFeverPoints(project, evalNow, dist, spec, opts = {}) {
  const rawVersions = opts.versions || opts.history || (project && (project.versions || project.updateHistory)) || null;
  if (Array.isArray(rawVersions) && rawVersions.length > 0) {
    const normFirst = normalizeProjectForEngine(rawVersions[0].project || rawVersions[0]);
    const firstPlan = resolvePlan(normFirst, null);
    const firstDist = evaluateValueDistribution(normFirst, firstPlan, spec, { ...opts, iterations: Math.min(120, num(opts.iterations, 80)) });
    const refBaselineWd = spec.baselineFinishWd != null ? spec.baselineFinishWd : num(firstPlan.makespanWd, firstPlan.makespan);
    const refTargetWd = spec.targetFinishWd != null ? spec.targetFinishWd : (firstDist.targetWd > refBaselineWd ? firstDist.targetWd : round2(refBaselineWd + Math.max(1, firstDist.recommendedReserveWd)));
    const fixedForTrend = (project && project.ext && project.ext.F63 && project.ext.F63.fixed) || null;
    return rawVersions.map((entry, idx) => {
      const verProj = normalizeProjectForEngine(entry.project || entry), verPlan = resolvePlan(verProj, entry.plan || null);
      const verSpec = { ...spec, baselineFinishWd: refBaselineWd, targetFinishWd: refTargetWd };
      const verEval = evaluateProjectValue(verProj, verPlan, verSpec);
      const verDist = evaluateValueDistribution(verProj, verPlan, verSpec, { ...opts, iterations: Math.min(120, num(opts.iterations, 80)) });
      let finishProb = verDist.pTarget;
      if (fixedForTrend && hasThreeScenarios(verProj)) {
        try { const tp = trendPoint(verProj, fixedForTrend, { label: entry.label || entry.period || `U${idx + 1}` }); if (Number.isFinite(tp.finishProb)) finishProb = round2(tp.finishProb); }
        catch { finishProb = verDist.pTarget; }
      }
      return {
        period: String(entry.period || entry.label || (idx === 0 && !(verProj.dataDate > 0) ? 'BL' : `DD${verProj.dataDate | 0}`)),
        dataDate: verProj.dataDate | 0, finishWd: verEval.finishWd, scopePct: verEval.scopePct,
        bufferPct: verDist.bufferConsumedPct, expectedV: verDist.expectedV, finishProb,
      };
    });
  }
  const f63Trends = project && project.ext && project.ext.F63 && project.ext.F63.trends;
  if (Array.isArray(f63Trends) && f63Trends.length > 0) {
    return f63Trends.map((pt, idx) => {
      const fin = pt.finish && Number.isFinite(pt.finish.ml) ? pt.finish.ml : evalNow.finishWd;
      const bufPct = round2((Math.max(0, fin - dist.baselineWd) / Math.max(1, dist.targetWd - dist.baselineWd)) * 100);
      const ev = evaluateProjectValue(project, { ok: true, makespan: fin, makespanWd: fin, S: {}, F: {}, TF: {}, overloads: [] }, { ...spec, baselineFinishWd: dist.baselineWd, targetFinishWd: dist.targetWd });
      return {
        period: String(pt.label || `U${idx + 1}`), dataDate: pt.dataDate | 0, finishWd: round2(fin),
        scopePct: idx === f63Trends.length - 1 ? evalNow.scopePct : round2((idx / Math.max(1, f63Trends.length - 1)) * evalNow.scopePct),
        bufferPct: bufPct, expectedV: ev.projections.joint.value, finishProb: Number.isFinite(pt.finishProb) ? round2(pt.finishProb) : dist.pTarget,
      };
    });
  }
  const f222Hist = project && project.ext && project.ext.F222 && project.ext.F222.history;
  if (Array.isArray(f222Hist) && f222Hist.length > 0) {
    return f222Hist.map((h, idx) => ({
      period: String(h.period || h.label || `U${idx + 1}`), dataDate: h.dataDate | 0, finishWd: round2(num(h.finishWd, evalNow.finishWd)),
      scopePct: round2(num(h.scopePct, 0)), bufferPct: round2(num(h.bufferPct, 0)), expectedV: round2(num(h.expectedV, dist.expectedV)), finishProb: round2(num(h.finishProb, dist.pTarget)),
    }));
  }
  const dd = project && (project.dataDate | 0);
  return [{ period: dd > 0 ? `DD${dd}` : 'Current', dataDate: dd || 0, finishWd: evalNow.finishWd, scopePct: evalNow.scopePct, bufferPct: dist.bufferConsumedPct, expectedV: dist.expectedV, finishProb: dist.pTarget }];
}

export function computeSdpmLifecycleState(project, planInput, specOverrides = {}, opts = {}) {
  const normProj = normalizeProjectForEngine(project);
  const spec = hydrateValueSpec(normProj, specOverrides);
  const plan = resolvePlan(normProj, planInput);
  const mcCfg = buildMcConfig(normProj, opts);
  const sharedMc = opts.mcResult || (mcCfg ? runRealMonteCarlo(normProj, mcCfg, opts, spec) : null);
  const evalNow = evaluateProjectValue(normProj, plan, spec);
  const dist = evaluateValueDistribution(normProj, plan, spec, { ...opts, mcResult: sharedMc });
  const impact = computeActivityValueImpact(normProj, plan, spec, { ...opts, mcResult: sharedMc });
  const opt = optimizeValue(normProj, spec, { ...opts, mcResult: sharedMc });
  const acts = normProj.activities || [];
  const cal = normProj.calendars && normProj.calendars[normProj.defaultCal];
  const hoursPerDay = num(project && project.hoursPerDay, 8);
  const impactById = new Map(impact.rows.map((r) => [r.id, r]));

  const milestones = acts
    .filter((a) => {
      const dur = num(a.dur, num(a.d, 0)), isNamed = MILESTONE_NAME_RE.test(String(a.name || ''));
      return isNamed || (dur === 0 && a.preds && a.preds.length > 0);
    })
    .slice(0, 8)
    .map((m) => {
      const rawF = plan.F && m.id in plan.F ? num(plan.F[m.id], evalNow.finishWd) : evalNow.finishWd;
      const forecastWd = cal && cal.idxBefore && plan.F && m.id in plan.F && rawF >= 0 && rawF < cal.idxBefore.length ? num(cal.idxBefore[rawF], rawF) : rawF;
      const slipWd = Math.max(0, round2(forecastWd - dist.targetWd));
      const bufferWd = Math.max(0, round2(dist.targetWd - forecastWd)), bufferHours = round2(bufferWd * hoursPerDay);
      const valueAtStake = round2(slipWd * spec.valuePerDay);
      const ldExposure = round2(spec.ldCap != null && Number.isFinite(spec.ldCap) ? Math.min(spec.ldCap, slipWd * spec.ldPerDay) : slipWd * spec.ldPerDay);
      const drivingPredecessors = [...collectAncestorIds(acts, m.id)]
        .map((aid) => impactById.get(aid))
        .filter((r) => r && r.durWd > 0)
        .sort((x, y) => (y.pDragWd - x.pDragWd) || (y.deltaV - x.deltaV) || (x.tfWd - y.tfWd) || String(x.id).localeCompare(String(y.id)))
        .slice(0, 6)
        .map((r) => ({ id: r.id, name: r.name, durWd: r.durWd, tfWd: r.tfWd, dragWd: r.dragWd, ci: r.ci, ciEstimated: r.ciEstimated, pDragWd: r.pDragWd, deltaV: r.deltaV, bufferHours: r.bufferShareHours }));
      return {
        id: m.id, name: m.name || m.id, forecastWd: round2(forecastWd), targetWd: dist.targetWd, slipWd, bufferWd, bufferHours,
        valueAtStake, ldExposure, dollarExposure: round2(valueAtStake + ldExposure), drivingPredecessors,
        gateStatus: slipWd <= 0 ? 'Ready' : (slipWd <= 5 ? 'Watch' : 'Blocked'),
      };
    });

  const feverPoints = buildFeverPoints(project, evalNow, dist, spec, opts);
  const delaySplit = computeForensicDelaySplit(project, evalNow, dist, spec, opts);
  const evaluateAt = (wd) => evaluateProjectValue(normProj, { ...plan, ok: true, makespan: wd, makespanWd: wd }, { ...spec, baselineFinishWd: dist.baselineWd, targetFinishWd: delaySplit.effectiveTargetWd });
  const handoverDossier = buildHandoverDossier({ project, evalNow, dist, impact, opt, feverPoints, delaySplit, evaluateAt });

  const isLocked = Boolean((project && project.ext && project.ext.F222 && (project.ext.F222.provenance || project.ext.F222.targetFinishWd != null)) || (project && project.ext && project.ext.F63 && project.ext.F63.fixed));
  const hasUncertainty = Boolean(mcCfg || hasThreeScenarios(normProj) || evalNow.scopePct >= 100);
  const s1Badge = !plan.ok || acts.length === 0 ? 'over' : (!spec.isAssumed && hasUncertainty ? 'ok' : 'watch');
  const s2Badge = isLocked ? 'locked' : 'watch';
  const s4Badge = !opt.audit.ok ? 'over' : (opt.best && opt.best.diff.deltaV > 0 ? 'ok' : 'watch');
  const s5Badge = milestones.some((m) => m.gateStatus === 'Blocked') ? 'over' : (milestones.length === 0 || milestones.some((m) => m.gateStatus === 'Watch') ? 'watch' : 'ok');
  const s6Badge = !plan.ok || delaySplit.adjustedLateWd > 0 || milestones.some((m) => m.gateStatus === 'Blocked') ? 'over' : (isLocked && !spec.isAssumed && evalNow.scopePct >= 100 ? 'ok' : 'watch');

  const stages = [
    { id: 's1_tender', num: 1, labelKey: 'ws.vbp.stage_s1', label: '1. Tender & Bid', badge: s1Badge, summary: `Reserve ${dist.recommendedReserveWd} wd @ ${Math.round(spec.targetConfidence * 100)}%` },
    { id: 's2_baseline', num: 2, labelKey: 'ws.vbp.stage_s2', label: '2. Baseline Lock', badge: s2Badge, summary: `Target ${dist.targetWd} wd · Vd $${spec.valuePerDay}/d` },
    { id: 's3_fever', num: 3, labelKey: 'ws.vbp.stage_s3', label: '3. Fever & NPV', badge: dist.bufferZone, summary: `Buf ${dist.bufferConsumedPct}% · P(Hit) ${dist.pTarget}%` },
    { id: 's4_recovery', num: 4, labelKey: 'ws.vbp.stage_s4', label: '4. What-If & RL', badge: s4Badge, summary: `${opt.branches.length} branches · Best ${opt.best ? opt.best.id : '—'}` },
    { id: 's5_rfsu', num: 5, labelKey: 'ws.vbp.stage_s5', label: '5. COD / RFSU', badge: s5Badge, summary: `${milestones.length} turnover gate(s)` },
    { id: 's6_handover', num: 6, labelKey: 'ws.vbp.stage_s6', label: '6. Handover', badge: s6Badge, summary: `${handoverDossier.citations.length} cited records` },
  ];

  return { spec, evalNow, dist, impact, opt, milestones, feverPoints, delaySplit, handoverDossier, stages };
}

export { computeForensicDelaySplit } from './handoverDelay.ts';
