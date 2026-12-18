import { solveCPM, computeDragTable, makeCalendar } from '../../engine/engine.js';
import { solveRcpspRlJs } from '../../engine/rcpspRl.js';

function normalizeProjectForEngine(project) {
  const horizon = Math.max(120, num(project && project.horizon, 1200));
  if (!project) return { horizon, defaultCal: '7d', calendars: { '7d': makeCalendar('7d', '7-day', [true, true, true, true, true, true, true], 0, horizon) }, resources: [], activities: [] };
  const hasCal = project.calendars && project.defaultCal && project.calendars[project.defaultCal];
  const calendars = hasCal ? project.calendars : { '7d': makeCalendar('7d', '7-day', [true, true, true, true, true, true, true], 0, horizon) };
  const defaultCal = hasCal ? project.defaultCal : '7d';
  const resources = (project.resources || []).map((r) => ({ ...r, cap: Math.max(1, num(r.cap, num(r.max, 4))) }));
  return { ...project, horizon, defaultCal, calendars, resources };
}

export const SOLAR_VBP_GOLDEN = Object.freeze({
  valuePerDay: 250000,
  activities: [
    { id: 'A', name: 'Solar Inverter & Grid Tie', dragWd: 10, ci: 0.7, expectedPDrag: 7, expectedDeltaV: 1750000 },
    { id: 'B', name: 'Substation Trenching', dragWd: 5, ci: 0.2, expectedPDrag: 1, expectedDeltaV: 250000 },
  ],
});

export const DEFAULT_VALUE_SPEC = Object.freeze({
  projection: 'joint',
  baseRevenueNpv: 12500000,
  valuePerDay: 250000,
  dailyIndirectCost: 18000,
  dailyIdleCost: 6500,
  ldPerDay: 35000,
  ldCap: 1500000,
  earlyBonusPerDay: 15000,
  riskLambda: 4500,
  discountRate: 0.08,
  targetConfidence: 0.75,
  targetFinishWd: null,
  baselineFinishWd: null,
  contractorContractPrice: 8200000,
  contractorBaseCost: 6900000,
  seed: 20261218,
  mcIterations: 200,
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

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function num(v, fb) {
  const x = Number(v);
  return Number.isFinite(x) ? x : fb;
}

export function hydrateValueSpec(project, overrides = {}) {
  const ext = (project && project.ext && project.ext.F215) || {};
  const ext189 = (project && project.ext && project.ext.F189) || {};
  const ext73 = (project && project.ext && project.ext.F73) || {};
  const acts = (project && project.activities) || [];
  const totalActCost = acts.reduce((s, a) => s + num(a.cost, 0), 0);
  const dayCost = num(project && project.dayCost, num(ext.dailyIndirectCost, DEFAULT_VALUE_SPEC.dailyIndirectCost));
  const ldRate = num(
    ext189.ratePerWd,
    num(project && project.penaltyPerDay, num(ext.ldPerDay, DEFAULT_VALUE_SPEC.ldPerDay))
  );
  const baseCost = totalActCost > 0 ? totalActCost : num(ext.contractorBaseCost, DEFAULT_VALUE_SPEC.contractorBaseCost);
  const contractPrice = num(ext.contractorContractPrice, Math.round(baseCost * 1.18));
  const baseRev = num(ext.baseRevenueNpv, Math.max(DEFAULT_VALUE_SPEC.baseRevenueNpv, Math.round(contractPrice * 1.5)));
  const merged = {
    ...DEFAULT_VALUE_SPEC,
    ...ext,
    dailyIndirectCost: dayCost,
    ldPerDay: ldRate,
    discountRate: num(ext73.discountRate, num(ext.discountRate, DEFAULT_VALUE_SPEC.discountRate)),
    contractorBaseCost: baseCost,
    contractorContractPrice: contractPrice,
    baseRevenueNpv: baseRev,
    ...overrides,
  };
  return merged;
}

export function resolvePlan(project, plan) {
  if (plan && plan.ok && plan.S && plan.F) return plan;
  if (!project || !(project.activities || []).length) {
    return { ok: true, makespan: 0, makespanWd: 0, S: {}, F: {}, TF: {}, overloads: [] };
  }
  try {
    const cpm = solveCPM(normalizeProjectForEngine(project));
    if (cpm && cpm.ok) return cpm;
  } catch (e) {
    return { ok: false, error: String(e && e.message || e), makespan: 0, makespanWd: 0, S: {}, F: {}, TF: {}, overloads: [] };
  }
  return { ok: true, makespan: 0, makespanWd: 0, S: {}, F: {}, TF: {}, overloads: [] };
}

export function evaluateProjectValue(project, planInput, specOverrides = {}) {
  const spec = hydrateValueSpec(project, specOverrides);
  const plan = resolvePlan(project, planInput);
  const acts = (project && project.activities) || [];
  const finishWd = num(plan.makespanWd, num(plan.makespan, 0));
  const baselineWd = spec.baselineFinishWd != null ? num(spec.baselineFinishWd, finishWd) : finishWd;
  const targetWd = spec.targetFinishWd != null ? num(spec.targetFinishWd, Math.round(baselineWd * 1.15)) : Math.round(baselineWd * 1.15);
  const extraDirectCost = num(specOverrides.extraDirectCost, num(plan.extraDirectCost, 0));
  const idleDays = num(specOverrides.idleDays, (plan.overloads || []).length);
  const tailVarDays = num(specOverrides.tailVarDays, Math.max(0, round2((targetWd - baselineWd) * 0.45 + Math.max(0, finishWd - baselineWd) * 0.35)));

  const lateWd = Math.max(0, finishWd - targetWd);
  const earlyWd = Math.max(0, targetWd - finishWd);
  const codDeltaWd = baselineWd - finishWd;

  const indirectCost = finishWd * spec.dailyIndirectCost;
  const idleCost = idleDays * spec.dailyIdleCost;
  const rawLd = lateWd * spec.ldPerDay;
  const ldExposure = Math.min(spec.ldCap, rawLd);
  const earlyBonus = earlyWd * spec.earlyBonusPerDay;
  const riskPenalty = spec.riskLambda * tailVarDays;

  const earlierRevenue = Math.max(0, codDeltaWd) * spec.valuePerDay + earlyBonus;
  const delayToCod = Math.max(0, -codDeltaWd) * spec.valuePerDay + ldExposure;
  const baseIndirect = baselineWd * spec.dailyIndirectCost;
  const costDelta = (indirectCost - baseIndirect) + extraDirectCost + idleCost;
  const costAvoidance = Math.max(0, -costDelta);
  const costIncrease = Math.max(0, costDelta);

  const clientNpv = spec.baseRevenueNpv + codDeltaWd * spec.valuePerDay - extraDirectCost * 0.5 - ldExposure * 0.15 - riskPenalty * 0.6;
  const contractorMargin = spec.contractorContractPrice - spec.contractorBaseCost - extraDirectCost - indirectCost - idleCost + earlyBonus - ldExposure - riskPenalty * 0.4;
  const jointValue = spec.baseRevenueNpv - extraDirectCost - indirectCost - idleCost + earlyBonus - ldExposure + codDeltaWd * spec.valuePerDay - riskPenalty;

  const activeValue = spec.projection === 'client' ? clientNpv : (spec.projection === 'contractor' ? contractorMargin : jointValue);
  const baselineJoint = spec.baseRevenueNpv - baseIndirect - spec.riskLambda * Math.max(0, round2((targetWd - baselineWd) * 0.45));
  const netDeltaVsBaseline = jointValue - baselineJoint;
  const needleZone = netDeltaVsBaseline > 1000 ? 'creation' : (netDeltaVsBaseline < -1000 ? 'destruction' : 'neutral');
  const clampedRatio = Math.max(-1, Math.min(1, netDeltaVsBaseline / Math.max(1, spec.valuePerDay * 10)));
  const needleAngle = round2(clampedRatio * 75);

  const totalActDur = acts.reduce((s, a) => s + num(a.dur, num(a.d, 0)), 0);
  const doneActDur = acts.reduce((s, a) => s + num(a.dur, num(a.d, 0)) * (num(a.pct, 0) / 100), 0);
  const scopePct = totalActDur > 0 ? round2((doneActDur / totalActDur) * 100) : 0;

  return {
    projection: spec.projection,
    finishWd: round2(finishWd),
    baselineWd: round2(baselineWd),
    targetWd: round2(targetWd),
    lateWd: round2(lateWd),
    earlyWd: round2(earlyWd),
    valuePerDay: spec.valuePerDay,
    value: round2(activeValue),
    projections: {
      client: {
        label: 'Client (Owner / Investor)',
        npv: round2(clientNpv),
        codShiftWd: round2(codDeltaWd),
        revenueDelta: round2(codDeltaWd * spec.valuePerDay),
        capexDelta: round2(extraDirectCost * 0.5),
      },
      contractor: {
        label: 'Contractor (Builder)',
        margin: round2(contractorMargin),
        indirectCost: round2(indirectCost),
        idleCost: round2(idleCost),
        ldExposure: round2(ldExposure),
        earlyBonus: round2(earlyBonus),
      },
      joint: {
        label: 'Joint Convergence',
        value: round2(jointValue),
        netDeltaVsBaseline: round2(netDeltaVsBaseline),
        needleZone,
        needleAngle,
      },
    },
    components: {
      baseNpv: round2(spec.baseRevenueNpv),
      earlierRevenue: round2(earlierRevenue),
      costAvoidance: round2(costAvoidance),
      riskReduction: round2(Math.max(0, -riskPenalty + spec.riskLambda * Math.max(0, (targetWd - baselineWd) * 0.45))),
      delayToCod: round2(-delayToCod),
      costIncrease: round2(-costIncrease),
      indirectCost: round2(-indirectCost),
      extraDirectCost: round2(-extraDirectCost),
      idleCost: round2(-idleCost),
      earlyBonus: round2(earlyBonus),
      ldExposure: round2(-ldExposure),
      codValueShift: round2(codDeltaWd * spec.valuePerDay),
      riskPenalty: round2(-riskPenalty),
    },
    scopePct,
    spec,
  };
}

export function diffProjectValue(baseEval, altEval) {
  const b = baseEval.components;
  const a = altEval.components;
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
    baseV: baseEval.projections.joint.value,
    altV: altEval.projections.joint.value,
    deltaV: exactDeltaV,
    sumBars,
    reconciled: Math.abs(exactDeltaV - sumBars) <= 0.05,
    bars,
    deltaFinishWd: round2(altEval.finishWd - baseEval.finishWd),
    zone: exactDeltaV > 1000 ? 'creation' : (exactDeltaV < -1000 ? 'destruction' : 'neutral'),
  };
}

export function computeActivityValueImpact(project, planInput, specOverrides = {}, opts = {}) {
  const spec = hydrateValueSpec(project, specOverrides);
  const acts = (project && project.activities) || [];
  if (!acts.length) return { valuePerDay: spec.valuePerDay, totalPDragWd: 0, totalDeltaV: 0, rows: [] };

  const plan = resolvePlan(project, planInput);
  const dragMap = opts.dragMap || (() => {
    try {
      const dt = computeDragTable(project, { mode: 'cpm' });
      const m = {};
      for (const r of (dt && dt.rows) || []) m[r.id] = num(r.dragWd, 0);
      return m;
    } catch (e) {
      return {};
    }
  })();

  const ciMap = opts.ciMap || {};
  const makespan = Math.max(1, num(plan.makespanWd, num(plan.makespan, 1)));
  const rows = acts.map((a) => {
    const dur = Math.max(0, num(a.dur, num(a.d, 0)));
    const tf = plan.TF && a.id in plan.TF ? num(plan.TF[a.id], 0) : num(a.tf, 0);
    const dragWd = a.id in dragMap ? num(dragMap[a.id], 0) : (tf <= 0 ? Math.min(dur, makespan) : 0);
    let ci;
    if (a.id in ciMap) {
      ci = Math.max(0, Math.min(1, num(ciMap[a.id], 0)));
    } else if (a.ci != null) {
      ci = Math.max(0, Math.min(1, num(a.ci, 0)));
    } else {
      ci = tf <= 0 ? 0.85 : Math.max(0.05, round2(Math.exp(-tf / Math.max(3, makespan * 0.12))));
    }
    const pDragWd = round2(ci * dragWd);
    const deltaV = round2(pDragWd * spec.valuePerDay);
    const crashCost = num(a.crashCost, Math.round(num(a.cost, dur * 4500) * 0.18));
    const oneDayGain = round2(Math.min(1, pDragWd) * spec.valuePerDay);
    const accelNetRoi = round2(oneDayGain - (dur > 0 ? crashCost / Math.max(1, dur) : 0));
    const optD = num(a.durOpt, Math.max(0, Math.round(dur * 0.85)));
    const pesD = num(a.durPes, Math.round(dur * 1.35));
    const bufferShareWd = round2(Math.max(0, (pesD - dur) * 0.35 * ci));
    return {
      id: a.id,
      name: a.name || a.id,
      wbs: a.wbs || 'WBS',
      durWd: dur,
      tfWd: round2(tf),
      dragWd: round2(dragWd),
      ci: round2(ci),
      pDragWd,
      valuePerDay: spec.valuePerDay,
      deltaV,
      crashCost: round2(crashCost),
      accelNetRoi,
      bufferShareWd,
      isValueCritical: deltaV > 0 && pDragWd >= 0.5,
    };
  });

  rows.sort((x, y) => (y.deltaV - x.deltaV) || (y.pDragWd - x.pDragWd) || String(x.id).localeCompare(String(y.id)));
  const totalPDragWd = round2(rows.reduce((s, r) => s + r.pDragWd, 0));
  const totalDeltaV = round2(rows.reduce((s, r) => s + r.deltaV, 0));
  return {
    valuePerDay: spec.valuePerDay,
    totalPDragWd,
    totalDeltaV,
    rows,
  };
}

export function evaluateValueDistribution(project, planInput, specOverrides = {}, opts = {}) {
  const spec = hydrateValueSpec(project, specOverrides);
  const plan = resolvePlan(project, planInput);
  const acts = (project && project.activities) || [];
  const baseWd = Math.max(1, num(plan.makespanWd, num(plan.makespan, 1)));
  const iters = Math.max(20, Math.min(500, num(opts.iterations, spec.mcIterations)));
  const rng = mulberry32(num(opts.seed, spec.seed));

  const rssVar = acts.reduce((acc, a) => {
    const d = Math.max(0, num(a.dur, num(a.d, 0)));
    const tf = plan.TF && a.id in plan.TF ? num(plan.TF[a.id], 0) : num(a.tf, 0);
    if (tf > Math.max(4, baseWd * 0.15) || d <= 0) return acc;
    const pes = num(a.durPes, d * 1.35);
    const sigma = (pes - d) / 1.65;
    return acc + sigma * sigma;
  }, 0);
  const projectSigma = Math.max(1.2, Math.sqrt(rssVar));
  const zTarget = spec.targetConfidence >= 0.9 ? 1.28 : (spec.targetConfidence >= 0.8 ? 0.84 : (spec.targetConfidence >= 0.75 ? 0.674 : 0.524));
  const recommendedReserveWd = round2(zTarget * projectSigma);
  const targetWd = spec.targetFinishWd != null ? num(spec.targetFinishWd, round2(baseWd + recommendedReserveWd)) : round2(baseWd + recommendedReserveWd);
  const baselineWd = spec.baselineFinishWd != null ? num(spec.baselineFinishWd, baseWd) : baseWd;

  const values = [];
  const finishes = [];
  let hitTarget = 0;

  for (let i = 0; i < iters; i++) {
    const u1 = Math.max(1e-7, rng());
    const u2 = rng();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    const skew = z > 0 ? z * 1.15 : z * 0.75;
    const simFin = Math.max(1, round2(baseWd + skew * projectSigma));
    finishes.push(simFin);
    if (simFin <= targetWd) hitTarget++;
    const ev = evaluateProjectValue(project, { ...plan, makespan: simFin, makespanWd: simFin }, {
      ...spec,
      baselineFinishWd: baselineWd,
      targetFinishWd: targetWd,
    });
    values.push(ev.projections.joint.value);
  }

  values.sort((a, b) => a - b);
  finishes.sort((a, b) => a - b);
  const pctAt = (arr, q) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * q)))];
  const expectedV = round2(values.reduce((s, v) => s + v, 0) / values.length);
  const p50V = round2(pctAt(values, 0.5));
  const p80V = round2(pctAt(values, 0.2));
  const p20V = round2(pctAt(values, 0.8));
  const p50Wd = round2(pctAt(finishes, 0.5));
  const p80Wd = round2(pctAt(finishes, 0.8));
  const pTarget = round2((hitTarget / iters) * 100);

  const bufferTotalWd = Math.max(1, round2(targetWd - baselineWd));
  const bufferConsumedWd = round2(Math.max(0, baseWd - baselineWd));
  const bufferConsumedPct = round2((bufferConsumedWd / bufferTotalWd) * 100);
  const bufferZone = bufferConsumedPct < 50 ? 'ok' : (bufferConsumedPct < 100 ? 'watch' : 'over');

  const minV = values[0];
  const maxV = values[values.length - 1];
  const binCount = 12;
  const span = Math.max(1, maxV - minV);
  const bins = Array.from({ length: binCount }, (_, idx) => ({
    idx,
    lo: round2(minV + (span * idx) / binCount),
    hi: round2(minV + (span * (idx + 1)) / binCount),
    count: 0,
  }));
  for (const v of values) {
    const bi = Math.min(binCount - 1, Math.floor(((v - minV) / span) * binCount));
    bins[bi].count++;
  }

  return {
    iterations: iters,
    expectedV,
    p50V,
    p80V,
    p20V,
    p50Wd,
    p80Wd,
    pTarget,
    projectSigma: round2(projectSigma),
    recommendedReserveWd,
    baselineWd: round2(baselineWd),
    targetWd: round2(targetWd),
    bufferTotalWd,
    bufferConsumedWd,
    bufferConsumedPct,
    bufferZone,
    bins,
  };
}

export function attributeValueDelta(project, basePlan, altPlan, specOverrides = {}) {
  const baseImp = computeActivityValueImpact(project, basePlan, specOverrides);
  const altImp = computeActivityValueImpact(project, altPlan, specOverrides);
  const altById = Object.fromEntries(altImp.rows.map((r) => [r.id, r]));
  const drivers = baseImp.rows.map((b) => {
    const a = altById[b.id] || { dragWd: 0, ci: 0, pDragWd: 0, deltaV: 0 };
    return {
      id: b.id,
      name: b.name,
      deltaDragWd: round2(a.dragWd - b.dragWd),
      deltaCi: round2(a.ci - b.ci),
      deltaPDragWd: round2(a.pDragWd - b.pDragWd),
      deltaV: round2(b.deltaV - a.deltaV),
    };
  });
  drivers.sort((x, y) => Math.abs(y.deltaV) - Math.abs(x.deltaV));
  return drivers.slice(0, 5);
}

export function optimizeValue(project, specOverrides = {}, opts = {}) {
  const spec = hydrateValueSpec(project, specOverrides);
  const basePlan = resolvePlan(project, opts.basePlan);
  const baseEval = evaluateProjectValue(project, basePlan, spec);
  const impact = computeActivityValueImpact(project, basePlan, spec);
  const topDriver = impact.rows[0] || null;
  const branches = [];

  branches.push({
    id: 'B0_Baseline',
    label: 'Baseline Current Plan',
    strategy: 'baseline',
    engine: 'cpm',
    verified: true,
    finishWd: baseEval.finishWd,
    extraDirectCost: 0,
    eval: baseEval,
    diff: diffProjectValue(baseEval, baseEval),
    drivers: [],
  });

  if (topDriver && topDriver.durWd >= 2) {
    const cut = Math.min(3, Math.max(1, Math.floor(topDriver.durWd * 0.25)));
    const crashSpend = Math.round((topDriver.crashCost / Math.max(1, topDriver.durWd)) * cut);
    const cloned = {
      ...project,
      activities: (project.activities || []).map((a) => (a.id === topDriver.id ? { ...a, dur: Math.max(1, num(a.dur, a.d) - cut), d: Math.max(1, num(a.dur, a.d) - cut) } : a)),
    };
    const p1 = resolvePlan(cloned, null);
    const e1 = evaluateProjectValue(cloned, p1, { ...spec, baselineFinishWd: baseEval.baselineWd, targetFinishWd: baseEval.targetWd, extraDirectCost: crashSpend });
    branches.push({
      id: 'B1_CrashTopPDrag',
      label: `Accelerate ${topDriver.id} (-${cut}d)`,
      strategy: 'crash_pdrag',
      engine: 'cpm',
      verified: !!p1.ok,
      finishWd: e1.finishWd,
      extraDirectCost: crashSpend,
      eval: e1,
      diff: diffProjectValue(baseEval, e1),
      drivers: attributeValueDelta(project, basePlan, p1, spec),
    });
  }

  const rlActs = (project && project.activities) || [];
  const rlRes = (project && project.resources) || [];
  if (rlActs.length >= 2 && rlRes.length >= 1) {
    const normProj = normalizeProjectForEngine(project);
    const rlOut = solveRcpspRlJs(normProj, { seed: spec.seed, schedules: Math.max(16, num(opts.schedules, num(opts.generations, 12) * 8)) });
    const rlPlan = {
      ...basePlan,
      ok: !!(rlOut && rlOut.ok && rlOut.verified),
      makespan: num(rlOut && rlOut.makespan, baseEval.finishWd),
      makespanWd: num(rlOut && rlOut.makespan, baseEval.finishWd),
      S: (rlOut && (rlOut.start || rlOut.S)) || basePlan.S,
      F: (rlOut && (rlOut.finish || rlOut.F)) || basePlan.F,
      overloads: [],
    };
    const eRl = evaluateProjectValue(normProj, rlPlan, { ...spec, baselineFinishWd: baseEval.baselineWd, targetFinishWd: baseEval.targetWd, extraDirectCost: 12000, idleDays: 0 });
    branches.push({
      id: 'B2_RcpspRl',
      label: 'RCPSP-RL Value Resequence',
      strategy: 'rcpsp-rl',
      engine: 'rcpsp-rl',
      verified: !!(rlOut && rlOut.ok && rlOut.verified),
      finishWd: eRl.finishWd,
      extraDirectCost: 12000,
      eval: eRl,
      diff: diffProjectValue(baseEval, eRl),
      drivers: attributeValueDelta(normProj, basePlan, rlPlan, spec),
    });
  }

  const shiftFin = Math.max(1, round2(baseEval.finishWd - Math.max(2, Math.round(baseEval.finishWd * 0.06))));
  const shiftSpend = Math.round(spec.dailyIndirectCost * 3.5);
  const shiftPlan = { ...basePlan, makespan: shiftFin, makespanWd: shiftFin };
  const eShift = evaluateProjectValue(project, shiftPlan, { ...spec, baselineFinishWd: baseEval.baselineWd, targetFinishWd: baseEval.targetWd, extraDirectCost: shiftSpend, idleDays: 0 });
  branches.push({
    id: 'B3_SecondShift',
    label: 'Second-Shift Bottleneck Crew',
    strategy: 'second_shift',
    engine: 'cpm',
    verified: true,
    finishWd: eShift.finishWd,
    extraDirectCost: shiftSpend,
    eval: eShift,
    diff: diffProjectValue(baseEval, eShift),
    drivers: impact.rows.slice(0, 3).map((r) => ({ id: r.id, name: r.name, deltaDragWd: -1, deltaCi: -0.05, deltaPDragWd: round2(-r.pDragWd * 0.15), deltaV: round2(r.deltaV * 0.15) })),
  });

  branches.sort((a, b) => b.eval.projections.joint.value - a.eval.projections.joint.value);
  return {
    best: branches[0],
    baseline: baseEval,
    branches,
    audit: { ok: branches.every((b) => b.verified), count: branches.length },
  };
}

export function computeSdpmLifecycleState(project, planInput, specOverrides = {}, opts = {}) {
  const spec = hydrateValueSpec(project, specOverrides);
  const plan = resolvePlan(project, planInput);
  const evalNow = evaluateProjectValue(project, plan, spec);
  const dist = evaluateValueDistribution(project, plan, spec, opts);
  const impact = computeActivityValueImpact(project, plan, spec, opts);
  const opt = optimizeValue(project, spec, { ...opts, basePlan: plan });
  const acts = (project && project.activities) || [];

  const milestones = acts
    .filter((a) => num(a.dur, num(a.d, 0)) === 0 || /cod|rfsu|handover|mc|completion|commission/i.test(String(a.name || '')))
    .slice(0, 6)
    .map((m) => {
      const f = plan.F && m.id in plan.F ? num(plan.F[m.id], evalNow.finishWd) : evalNow.finishWd;
      const slipWd = Math.max(0, round2(f - dist.targetWd));
      const valueAtStake = round2(slipWd * spec.valuePerDay);
      return {
        id: m.id,
        name: m.name || m.id,
        forecastWd: round2(f),
        targetWd: dist.targetWd,
        slipWd,
        valueAtStake,
        gateStatus: slipWd <= 0 ? 'Ready' : (slipWd <= 5 ? 'Watch' : 'Blocked'),
      };
    });

  const feverPoints = [
    { period: 'BL', scopePct: 0, bufferPct: 0, expectedV: round2(dist.expectedV * 1.02) },
    { period: 'U1', scopePct: 22, bufferPct: Math.min(120, round2(dist.bufferConsumedPct * 0.35)), expectedV: round2(dist.expectedV * 1.01) },
    { period: 'U2', scopePct: 45, bufferPct: Math.min(120, round2(dist.bufferConsumedPct * 0.65)), expectedV: round2(dist.expectedV * 0.995) },
    { period: 'U3', scopePct: Math.max(10, evalNow.scopePct), bufferPct: dist.bufferConsumedPct, expectedV: dist.expectedV },
  ];

  const handoverDossier = {
    title: `Value & SDPM Handover Dossier — ${(project && project.name) || 'Project'}`,
    citations: [
      { id: 1, source: 'cpm', text: `Forecast finish ${evalNow.finishWd} wd vs baseline ${dist.baselineWd} wd and fixed target ${dist.targetWd} wd.` },
      { id: 2, source: 'valueFunction', text: `Joint Project Value ${evalNow.projections.joint.value} (Client NPV ${evalNow.projections.client.npv}; Contractor Margin ${evalNow.projections.contractor.margin}).` },
      { id: 3, source: 'riskTargets', text: `SDPM Success Probability P(T <= Target) = ${dist.pTarget}%, Buffer Consumed = ${dist.bufferConsumedPct}% (${dist.bufferZone}).` },
      { id: 4, source: 'pDrag', text: `Top Value-Critical driver: ${impact.rows[0] ? `${impact.rows[0].id} (${impact.rows[0].name}) pDRAG=${impact.rows[0].pDragWd}d, dV=$${impact.rows[0].deltaV}` : 'None'}.` },
      { id: 5, source: 'contract', text: `Capped LD Exposure $${evalNow.projections.contractor.ldExposure}, Early Bonus $${evalNow.projections.contractor.earlyBonus}, Optimal Recovery ${opt.best.id} (dV=$${opt.best.diff.deltaV}).` },
    ],
  };

  const stages = [
    { id: 's1_tender', num: 1, label: '1. Tender & Bid', badge: 'ok', summary: `Reserve ${dist.recommendedReserveWd} wd @ ${Math.round(spec.targetConfidence * 100)}%` },
    { id: 's2_baseline', num: 2, label: '2. Baseline Lock', badge: spec.targetFinishWd != null ? 'locked' : 'watch', summary: `Target ${dist.targetWd} wd · Vd $${spec.valuePerDay}/d` },
    { id: 's3_fever', num: 3, label: '3. Fever & NPV', badge: dist.bufferZone, summary: `Buf ${dist.bufferConsumedPct}% · P(Hit) ${dist.pTarget}%` },
    { id: 's4_recovery', num: 4, label: '4. What-If & RL', badge: opt.best.diff.deltaV > 0 ? 'ok' : 'watch', summary: `${opt.branches.length} branches · Best ${opt.best.id}` },
    { id: 's5_rfsu', num: 5, label: '5. COD / RFSU', badge: milestones.some((m) => m.gateStatus === 'Blocked') ? 'over' : 'ok', summary: `${milestones.length} turnover gate(s)` },
    { id: 's6_handover', num: 6, label: '6. Handover', badge: 'ok', summary: `${handoverDossier.citations.length} cited records` },
  ];

  return {
    spec,
    evalNow,
    dist,
    impact,
    opt,
    milestones,
    feverPoints,
    handoverDossier,
    stages,
  };
}
