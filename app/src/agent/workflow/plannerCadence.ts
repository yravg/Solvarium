// Contract:
//   runDailyPlannerWork({ E, project, startDate, fieldNotes }) -> { ok: true, value } | { ok: false, code, error }
//   runWeeklyPlannerWork({ E, versions, activeIndex })         -> { ok: true, value } | { ok: false, code, error }
//   runMonthlyPlannerWork({ E, versions, activeIndex, riskRegister, tiaEvents, iterations, seed }) -> { ok: true, value } | { ok: false, code, error }
//   runFullCadenceSuite({ E, versions, activeIndex, fieldNotes }) -> { ok: true, value: { daily, weekly, monthly } } | { ok: false, code, error }
// Units: durations, floats, and variances in working days (wd) or grid days (d); money in project currency (USD default).
// Refuses: typed { ok: false, code, error } on missing engine/project/versions; never throws on caller data.
// Source of rule: Principal offshore/EPCIC planner & scheduler operating rhythm (Daily field lookahead & shorthand triage,
//   Weekly cut-off progress roll-up + WASM/AIRL leveling + ALICE/PlanLab Pareto recovery, Monthly EVA/Cashflow + MIP 3.3/3.4/3.7
//   Forensics + Quantitative Schedule/Cost/Weather Monte Carlo + F37/P6 formal report readiness).

import { runHealth, dcmaSummary, dcmaHealthScore } from '../dcma.js';
import { plannerReview } from '../plannerChecks.ts';
import { packById, detectIndustry } from '../industry/index.js';
import { runUpdate, updateCycle, outOfSeq } from '../update/periodUpdate.ts';
import { planWhatIfs, exploreScenarios } from './explore.js';
import { runSimplePlaybook } from '../simplePlaybooks.js';
import { scheduleApi } from '../scheduleApi.js';
import { halfStep, planChanges } from '../../analysis/forensics/halfStep.ts';
import { tiaRun } from '../../analysis/forensics/tia.js';
import { registerTotals, ldDate, calOf } from '../../analysis/forensics/eot.ts';
import { expandTemplate } from '../../analysis/risk/uncertainty.ts';
import { simulate } from '../../analysis/risk/mc.js';
import { simFacts, facts } from '../../analysis/reports/pack.js';
import { STARTER_REPORTS, runBatchReports } from '../../analysis/reports/p6StarterReports.ts';
import { FPSO_RISK_REGISTER, FPSO_TIA_EVENTS, FPSO_EOT_REGISTER, FPSO_WEATHER_HINDCAST } from '../../demos/fpsoLifecycle.js';

export type CadenceResult<T = any> = { ok: true; value: T } | { ok: false; code: string; error: string };

export interface DailyPlannerInput {
  E?: any;
  project?: any;
  startDate?: string;
  fieldNotes?: string[];
}

export interface WeeklyPlannerInput {
  E?: any;
  versions?: any[];
  activeIndex?: number;
}

export interface MonthlyPlannerInput {
  E?: any;
  versions?: any[];
  activeIndex?: number;
  riskRegister?: any[];
  tiaEvents?: any[];
  eotRegister?: any;
  weather?: any;
  iterations?: number;
  seed?: number;
}

export interface FullCadenceInput {
  E?: any;
  versions?: any[];
  activeIndex?: number;
  fieldNotes?: string[];
}

const DAY_MS = 86400000;
const isoAdd = (iso: string | undefined, days: number | undefined): string => {
  const ms = Date.parse((iso || '2024-01-08') + 'T00:00:00Z');
  return new Date(ms + Math.round(days || 0) * DAY_MS).toISOString().slice(0, 10);
};
const round2 = (v: any): number => Math.round((Number(v) || 0) * 100) / 100;

function cloneProj(p: any): any {
  return {
    ...p,
    calendars: p.calendars,
    resources: (p.resources || []).map((r: any) => ({ ...r })),
    activities: (p.activities || []).map((a: any) => ({
      ...a,
      preds: (a.preds || []).map((x: any) => ({ ...x })),
      req: { ...(a.req || {}) },
      cstr: a.cstr ? { ...a.cstr } : undefined,
    })),
  };
}

/** Deterministic parser for daily field superintendent notes & planner shorthand. */
function parseDailyFieldNote(project: any, note: any) {
  const text = String(note || '').trim();
  if (!text) return null;
  const acts: any[] = project.activities || [];
  const findAct = (token: string) => {
    const clean = String(token || '').replace(/^#/, '').trim();
    if (!clean) return null;
    return acts.find((a) => String(a.id).toLowerCase() === clean.toLowerCase()) ||
      acts.find((a) => String(a.name || '').toLowerCase().includes(clean.toLowerCase())) ||
      null;
  };

  // e.g. "Add 4 days to #B for waiting on weather" or "Allow 3 days WOW on riser pull-in"
  let m = text.match(/(?:add|allow)\s+(\d+)\s*d(?:ays?)?\s+(?:to\s+|wow\s+on\s+|for\s+wow\s+on\s+)?(#?[A-Za-z0-9_-]+(?:\s+[A-Za-z0-9_-]+){0,3}?)(?:\s+for\b.*)?$/i);
  if (m) {
    const act = findAct(m[2]);
    if (act) return { kind: 'add_duration', actId: act.id, actName: act.name, delta: Number(m[1]), note: text };
  }
  // e.g. "Crash #INT-CAB by 4 days" or "Shorten #COM-S06 by 2 days"
  m = text.match(/(?:crash|shorten|accelerate)\s+(#?[A-Za-z0-9_-]+)\s+(?:by\s+)?(\d+)\s*d(?:ays?)?/i);
  if (m) {
    const act = findAct(m[1]);
    if (act) return { kind: 'crash_duration', actId: act.id, actName: act.name, delta: -Number(m[2]), note: text };
  }
  // e.g. "Delay #C by 3 days" or "#HUC-PRD slips 5 days"
  m = text.match(/(?:delay\s+(#?[A-Za-z0-9_-]+)\s+(?:by\s+)?(\d+)\s*d(?:ays?)?|(#?[A-Za-z0-9_-]+)\s+slips?\s+(\d+)\s*d(?:ays?)?)/i);
  if (m) {
    const act = findAct(m[1] || m[3]);
    const days = Number(m[2] || m[4]);
    if (act) return { kind: 'slip_duration', actId: act.id, actName: act.name, delta: days, note: text };
  }
  // e.g. "#FAB-M02-PIP 25% slower"
  m = text.match(/^(#?[A-Za-z0-9_-]+)\s+(?:will\s+be\s+|is\s+)?(\d+)%\s+slower/i);
  if (m) {
    const act = findAct(m[1]);
    if (act) {
      const base = act.status === 'Active' ? (act.remain ?? act.dur) : act.dur;
      const add = Math.max(1, Math.round(base * (Number(m[2]) / 100)));
      return { kind: 'productivity_loss', actId: act.id, actName: act.name, delta: add, note: text };
    }
  }
  return null;
}

/** 1. DAY-TO-DAY PLANNER / FIELD SCHEDULER WORKFLOW */
export async function runDailyPlannerWork({ E, project, startDate, fieldNotes }: DailyPlannerInput = {}): Promise<CadenceResult> {
  if (!E || !project || !Array.isArray(project.activities) || !project.activities.length) {
    return { ok: false, code: 'NO_PROJECT', error: 'Daily planner cadence requires a valid project with activities.' };
  }
  const day0 = startDate || project.startDate || '2024-01-08';
  const cpm = E.solveCPM(project);
  if (!cpm || !cpm.ok) return { ok: false, code: 'CPM_FAILED', error: (cpm && cpm.error) || 'CPM failed to solve.' };

  const dd: number = Number.isFinite(project.dataDate) ? project.dataDate : 0;
  const S = cpm.S || cpm.ES || {}, F = cpm.F || cpm.EF || {}, TF = cpm.TF || {};
  const openActs: any[] = project.activities.filter((a: any) => a.status !== 'Complete');

  const inWindow = (horizonDays: number) => openActs
    .filter((a) => (a.dur || 0) > 0 && (S[a.id] ?? 0) < dd + horizonDays && (F[a.id] ?? 0) > dd)
    .sort((a, b) => (S[a.id] ?? 0) - (S[b.id] ?? 0) || (TF[a.id] ?? 0) - (TF[b.id] ?? 0))
    .map((a) => ({
      id: a.id,
      name: a.name,
      wbs: a.wbs || 'General',
      status: a.status || 'NotStart',
      remainDays: a.status === 'Active' ? (a.remain ?? a.dur) : a.dur,
      startIso: isoAdd(day0, S[a.id] ?? 0),
      finishIso: isoAdd(day0, Math.max(0, (F[a.id] ?? 1) - 1)),
      totalFloatDays: TF[a.id] ?? 0,
      critical: (TF[a.id] ?? 1) <= 0,
      resources: Object.entries(a.req || {}).filter(([, u]) => Number(u) > 0).map(([r, u]) => `${r}:${u}`),
    }));

  const lookahead48h = inWindow(2);
  const lookahead14d = inWindow(14);

  // Resource & marine vessel spread demand in 14-day window vs capacity
  const spreadDemand = (project.resources || []).map((r: any) => {
    let peak = 0;
    for (let t = dd; t < Math.min(cpm.makespan || dd + 14, dd + 14); t++) {
      let load = 0;
      for (const a of openActs) {
        const u = (a.req || {})[r.id] || 0;
        if (u > 0 && (S[a.id] ?? 0) <= t && (F[a.id] ?? 0) > t) load += u;
      }
      if (load > peak) peak = load;
    }
    return { id: r.id, name: r.name, cap: r.cap || 1, peak14d: peak, overloaded: peak > (r.cap || 1) };
  }).filter((r: any) => r.peak14d > 0);

  // Default realistic field notes when none supplied
  const liveCrit = openActs.find((a) => (a.dur || 0) > 0 && (TF[a.id] ?? 1) <= 0) || openActs.find((a) => (a.dur || 0) > 0);
  const liveFloat = openActs.find((a) => (a.dur || 0) > 0 && (TF[a.id] ?? 0) >= 3) || liveCrit;
  const notes = Array.isArray(fieldNotes) && fieldNotes.length
    ? fieldNotes
    : [
        liveCrit ? `Add 4 days to #${liveCrit.id} for waiting on weather` : '',
        liveFloat ? `Delay #${liveFloat.id} by 2 days` : '',
        liveCrit && (liveCrit.dur || 0) > 3 ? `Crash #${liveCrit.id} by 2 days` : '',
      ].filter(Boolean);

  const fieldTriage = notes.map((note) => {
    const parsed = parseDailyFieldNote(project, note);
    if (!parsed) return { note, recognized: false, deltaFinishDays: 0, summary: 'Unparsed note — logged for planner review' };
    const simProj = cloneProj(project);
    const tgt = simProj.activities.find((a: any) => a.id === parsed.actId);
    if (tgt.status === 'Active') {
      tgt.remain = Math.max(1, (tgt.remain ?? tgt.dur) + parsed.delta);
    } else {
      tgt.dur = Math.max(1, (tgt.dur || 1) + parsed.delta);
    }
    const next = E.solveCPM(simProj);
    const delta = next && next.ok ? Math.round(next.makespan - cpm.makespan) : 0;
    return {
      note,
      recognized: true,
      kind: parsed.kind,
      actId: parsed.actId,
      actName: parsed.actName,
      deltaInputDays: parsed.delta,
      floatBeforeDays: TF[parsed.actId] ?? 0,
      deltaFinishDays: delta,
      forecastFinishAfter: next && next.ok ? isoAdd(day0, Math.max(0, next.makespan - 1)) : null,
      severity: delta > 0 ? 'CRITICAL_SLIP' : delta < 0 ? 'RECOVERY_GAIN' : 'ABSORBED_IN_FLOAT',
      summary: `${parsed.actId} (${parsed.actName}): ${parsed.delta > 0 ? '+' : ''}${parsed.delta}d -> project finish ${delta > 0 ? '+' : ''}${delta}d`,
    };
  });

  // Daily logic hygiene, OOS & WASM/AIRL leveling check
  const schedule = scheduleApi({ E, levelPlan: (ord: any, p: any) => E.airl(p, ord), levelPlanAsync: async (ord: any, p: any) => E.airl(p, ord) });
  const order = E.makeOrder(project, 'LST');
  const logicPb = await runSimplePlaybook('pb-logic', { project, cpm, schedule, order, startISO: day0 });
  const levelPb = await runSimplePlaybook('pb-level', { project, cpm, schedule, order, startISO: day0 });
  const oosIds = [...outOfSeq({ project, byId: new Map(project.activities.map((a: any) => [a.id, a])) })];

  return {
    ok: true,
    value: {
      cadence: 'daily',
      dataDateDay: dd,
      dataDateIso: isoAdd(day0, dd),
      forecastFinishIso: isoAdd(day0, Math.max(0, cpm.makespan - 1)),
      lookahead48h: { count: lookahead48h.length, activities: lookahead48h },
      lookahead14d: { count: lookahead14d.length, activities: lookahead14d },
      spreadDemand,
      fieldTriage,
      hygiene: {
        outOfSequenceIds: oosIds,
        logicCheck: logicPb.summary,
        levelingCheck: levelPb.summary,
        overloadedResources: spreadDemand.filter((r: any) => r.overloaded).map((r: any) => r.id),
      },
    },
  };
}

/** 2. WEEKLY LEAD PLANNER WORKFLOW */
export async function runWeeklyPlannerWork({ E, versions, activeIndex }: WeeklyPlannerInput = {}): Promise<CadenceResult> {
  if (!E || !Array.isArray(versions) || versions.length < 2 || versions.some((v) => !v || !v.project)) {
    return { ok: false, code: 'NEED_VERSIONS', error: 'Weekly planner cadence requires at least 2 schedule versions (baseline and current).' };
  }
  const idx = activeIndex != null ? Math.min(versions.length - 1, Math.max(1, activeIndex)) : versions.length - 1;
  const baseline = versions[0];
  const previous = versions[Math.max(0, idx - 1)];
  const current = versions[idx];
  const day0 = current.startDate || current.project.startDate || '2024-01-08';

  const cpm = E.solveCPM(current.project);
  if (!cpm || !cpm.ok) return { ok: false, code: 'CPM_FAILED', error: 'Current version failed CPM.' };

  const period = runUpdate({ baseline, previous, current });
  const look3w = runBatchReports(['lookahead-3-week-by-wbs', 'critical-and-near-critical', 'progress-this-period'], current.project, cpm, {
    day0Ms: Date.parse(day0 + 'T00:00:00Z'),
  });

  // Industry pack review + DCMA health
  const packId = detectIndustry(current.project.name || '') || 'offshore-oil-gas';
  const pack = packById(packId);
  const dcmaFindings = runHealth(current.project, cpm);
  const planner = pack ? plannerReview(
    { concepts: pack.concepts, sequences: pack.sequences, milestones: pack.milestones, exclusive: (pack.resources || []).filter((r: any) => r.exclusive).map((r: any) => r.name) },
    { project: current.project, problems: [] },
    { workdays: pack.calendar && pack.calendar.workdays },
  ) : null;

  // Skedy ALICE / PlanLab What-If Recovery Exploration (Pareto time-cost solution clouds)
  const presets = planWhatIfs(current.project, pack as any).slice(0, 4);
  const exploreRaw = exploreScenarios(current.project, presets, { seed: 1, n: 8, budget: 24 });
  const explore = {
    baseBest: exploreRaw.base.best ? {
      finishWd: exploreRaw.base.best.finish,
      calendarDays: exploreRaw.base.best.calendarDays,
      cost: exploreRaw.base.best.cost,
      peakCrews: exploreRaw.base.best.peak,
    } : null,
    scenarios: exploreRaw.scenarios.map((s: any) => ({
      id: s.id,
      name: s.name,
      describe: s.describe,
      solutionsCount: s.solutions.length,
      bestFinishWd: s.best ? s.best.finish : null,
      bestCalendarDays: s.best ? s.best.calendarDays : null,
      bestCost: s.best ? s.best.cost : null,
      deltaDaysVsBase: s.best && exploreRaw.base.best ? s.best.calendarDays - exploreRaw.base.best.calendarDays : 0,
    })),
  };

  const schedule = scheduleApi({ E, levelPlan: (ord: any, p: any) => E.airl(p, ord), levelPlanAsync: async (ord: any, p: any) => E.airl(p, ord) });
  const brief = await runSimplePlaybook('pb-brief', { project: current.project, cpm, schedule, order: E.makeOrder(current.project, 'LST'), startISO: day0 });

  return {
    ok: true,
    value: {
      cadence: 'weekly',
      versionLabel: current.label,
      previousLabel: previous.label,
      baselineLabel: baseline.label,
      dataDate: period.dataDate,
      finish: period.finish,
      progress: period.progress,
      criticalChanges: period.critical,
      topFloatErosion: period.floatErosion.slice(0, 8),
      nearCritical: period.nearCritical.slice(0, 10),
      narrative: period.narrative,
      dcmaScore: dcmaHealthScore(dcmaFindings),
      dcmaSummary: dcmaSummary(dcmaFindings),
      industryPack: pack ? { id: pack.id, plannerScore: planner ? planner.score : null } : null,
      lookahead3WeekCount: (look3w.reports.find((r: any) => r.id === 'lookahead-3-week-by-wbs') || { count: 0 }).count,
      explore,
      weeklyBrief: brief.summary,
    },
  };
}

/** Compute Earned Value, Cost Centre, Material & Milestone Financing KPIs on `project`. */
function computeMonthlyCostAndEva(project: any, cpm: any) {
  const acts: any[] = project.activities || [];
  const dd: number = Number.isFinite(project.dataDate) ? project.dataDate : 0;
  const S = cpm.S || cpm.ES || {}, F = cpm.F || cpm.EF || {};
  const hpd = 10;
  const rateByRes = new Map<string, number>((project.resources || []).map((r: any) => [r.id, Number(r.rate) || 95]));

  let bac = 0, pv = 0, ev = 0, ac = 0;
  for (const a of acts) {
    if ((a.dur || 0) <= 0) continue;
    const resDaily = Object.entries(a.req || {}).reduce((t, [rid, u]) => t + Number(u || 0) * hpd * (rateByRes.get(rid) || 95), 0);
    const plannedActCost = Number(a.spider?.costTotal || a.cost || 0) > 0
      ? Number(a.spider?.costTotal || a.cost)
      : Math.max(2500, resDaily * a.dur + Number(a.fixedCost || 0));
    bac += plannedActCost;

    const s = S[a.id] ?? 0, f = Math.max(s + 1, F[a.id] ?? (s + a.dur));
    const planShare = dd <= s ? 0 : dd >= f ? 1 : (dd - s) / (f - s);
    pv += plannedActCost * planShare;

    const physShare = a.status === 'Complete' ? 1 : a.status === 'Active' ? Math.max(0.05, Math.min(0.95, 1 - (a.remain ?? a.dur) / Math.max(1, a.dur))) : 0;
    ev += plannedActCost * physShare;

    const actFact = Number(a.spider?.costFact || a.actualCost || 0);
    ac += actFact > 0 ? actFact : plannedActCost * physShare * 1.035;
  }
  const spi = pv > 0 ? round2(ev / pv) : 1;
  const cpi = ac > 0 ? round2(ev / ac) : 1;
  const eac = cpi > 0 ? Math.round(bac / cpi) : Math.round(bac);
  const vac = Math.round(bac - eac);
  const tcpi = (bac - ac) > 0 ? round2((bac - ev) / (bac - ac)) : 1;

  const tranches: any[] = project.ext?.F64?.tranches || [];
  const totalFunding = tranches.reduce((t, tr) => t + (Number(tr.amount) || 0), 0);
  const unlockedFunding = tranches.filter((tr) => {
    const a = acts.find((x) => String(x.id) === String(tr.act));
    return a ? (a.status === 'Complete' || (F[a.id] ?? Infinity) <= dd) : false;
  }).reduce((t, tr) => t + (Number(tr.amount) || 0), 0);

  return {
    bac: Math.round(bac),
    pv: Math.round(pv),
    ev: Math.round(ev),
    ac: Math.round(ac),
    sv: Math.round(ev - pv),
    cv: Math.round(ev - ac),
    spi,
    cpi,
    eac,
    vac,
    tcpi,
    costCentresCount: (project.ext?.F58?.centres || []).length,
    materialsCount: (project.ext?.F59?.materials || []).length,
    fundingTranches: { count: tranches.length, unlocked: Math.round(unlockedFunding), total: Math.round(totalFunding) },
  };
}

/** 3. MONTHLY PROJECT CONTROLS / PRINCIPAL SCHEDULER WORKFLOW */
export async function runMonthlyPlannerWork({
  E,
  versions,
  activeIndex,
  riskRegister = FPSO_RISK_REGISTER,
  tiaEvents = FPSO_TIA_EVENTS,
  eotRegister = FPSO_EOT_REGISTER,
  weather = FPSO_WEATHER_HINDCAST,
  iterations = 1000,
  seed = 42,
}: MonthlyPlannerInput = {}): Promise<CadenceResult> {
  if (!E || !Array.isArray(versions) || versions.length < 2 || versions.some((v) => !v || !v.project)) {
    return { ok: false, code: 'NEED_VERSIONS', error: 'Monthly planner cadence requires at least 2 schedule versions.' };
  }
  const idx = activeIndex != null ? Math.min(versions.length - 1, Math.max(1, activeIndex)) : versions.length - 1;
  const slice = versions.slice(0, idx + 1);
  const prev = slice[slice.length - 2];
  const cur = slice[slice.length - 1];
  const day0 = cur.startDate || cur.project.startDate || '2024-01-08';

  const cpm = E.solveCPM(cur.project);
  if (!cpm || !cpm.ok) return { ok: false, code: 'CPM_FAILED', error: 'Current version failed CPM.' };

  // 1. Multi-period update cycle across all cutoffs up to active version
  const cycle = updateCycle(versions);
  const windows = cycle.map((u, i) => ({
    label: `W${i + 1}`,
    pair: `${versions[i].label} -> ${versions[i + 1].label} (${u.dataDate})`,
    dF: u.finish.movePrev,
    cumBaseWd: u.finish.moveBase,
    planPct: u.progress.planPct,
    actualPct: u.progress.actualPct,
  }));

  // 2. Earned Value, Cost Centres, Materials & Milestone Financing Control
  const eva = computeMonthlyCostAndEva(cur.project, cpm);

  // 3. Forensic Delay Attribution: Half-Step (MIP 3.4) + Windowed TIA (MIP 3.7) + EoT Register (F18)
  const hs = halfStep(prev, cur);
  const hsChanges = planChanges(prev, cur, hs.S);
  const validTia = (tiaEvents || []).filter((ev) => {
    const ties = (ev.fragnet && ev.fragnet.ties) || [];
    return ties.some((t: any) => cur.project.activities.some((a: any) => a.id === t.from || a.id === t.to));
  });
  const tia = validTia.length ? tiaRun(slice, validTia, ['INT-SAC', 'FOA-FOIL', 'FOA-PAC'], 'sequential') : null;
  const eotTotals = registerTotals(eotRegister);
  const eotMilestones = (eotRegister.milestones || []).map((m: any) => ({
    id: m.id,
    name: m.name,
    contractDate: m.contract,
    revisedLdDate: ldDate(m, calOf(eotRegister)).iso,
    awardedWd: ldDate(m, calOf(eotRegister)).awarded,
  }));

  // 4. Quantitative Schedule, Cost & Metocean Weather Monte Carlo (1,000 iterations; skipped cleanly at 100% completion)
  const hasRemainingWork = cur.project.activities.some((a: any) => a.status !== 'Complete');
  const inputs = hasRemainingWork ? expandTemplate(cur.project, { lo: 0.88, hi: 1.38, minDur: 3 }) : {};
  const costItems = Object.fromEntries(
    cur.project.activities.filter((a: any) => a.dur > 0 && a.status !== 'Complete').map((a: any) => [
      a.id,
      { timeDep: Math.max(5000, a.dur * 18000), fixed: Number(a.fixedCost || 0) },
    ]),
  );
  const validWxActs = ((weather && weather.acts) || []).filter((id: string) => cur.project.activities.some((a: any) => a.id === id && a.status !== 'Complete'));
  const finishIsoDone = isoAdd(day0, Math.max(0, cpm.makespan - 1));
  const rawSim = hasRemainingWork ? simulate(cur.project, {
    inputs,
    events: riskRegister || [],
    weather: validWxActs.length ? { ...weather, acts: validWxActs } : null,
    cost: { items: costItems, fixedLo: -0.04, fixedHi: 0.12, indirect: { ratePerWeek: 350000 } },
    mode: 'pre',
  }, { iterations, seed, startDate: day0 }) : null;

  const sf = rawSim && rawSim.ok ? simFacts(rawSim, day0, eva.bac as any) : null;

  // 5. Formal Report Readiness (F37 + 13 P6 Starter Reports)
  const F = facts(E, cur.project, day0, prev);
  const starter = runBatchReports(STARTER_REPORTS.map((r: any) => r.id), cur.project, cpm, {
    day0Ms: Date.parse(day0 + 'T00:00:00Z'),
  });

  return {
    ok: true,
    value: {
      cadence: 'monthly',
      versionLabel: cur.label,
      dataDate: isoAdd(day0, cur.project.dataDate || 0),
      eva,
      updateCycle: cycle,
      forensics: {
        windows,
        halfStep: {
          mip: hs.mip,
          finish: hs.finish,
          planChangeCounts: hsChanges.counts,
        },
        tia: tia ? {
          mip: tia.mip,
          eventsAnalysed: tia.rows.length,
          cumulativeImpactWd: tia.rows.length ? tia.rows[tia.rows.length - 1].sum : 0,
        } : null,
        eot: { totals: eotTotals, milestones: eotMilestones },
      },
      risk: {
        rawSim,
        sim: !hasRemainingWork ? {
          ok: true,
          complete: true,
          iterations: 0,
          seed,
          p10: finishIsoDone,
          p50: finishIsoDone,
          p80: finishIsoDone,
          p90: finishIsoDone,
          costRisk: null,
          topDrivers: [],
          weatherModelledActs: [],
        } : rawSim && rawSim.ok ? {
          ok: true,
          iterations: rawSim.iterations,
          seed: rawSim.seed,
          fingerprint: rawSim.fingerprint,
          p10: sf ? sf.p10 : null,
          p50: sf ? sf.p50 : null,
          p80: sf ? sf.p80 : null,
          p90: sf ? sf.p90 : null,
          costRisk: sf ? sf.costRisk : null,
          topDrivers: sf && sf.tornado ? sf.tornado.duration.slice(0, 5) : [],
          weatherModelledActs: validWxActs,
        } : { ok: false },
      },
      reportsSummary: {
        dcmaScore: F.ok ? F.score : null,
        starterReportsReady: starter.count,
        starterRows: starter.summaryRows,
      },
    },
  };
}

/** Runs Daily + Weekly + Monthly planner/scheduler cadences end-to-end on a multi-version schedule. */
export async function runFullCadenceSuite({ E, versions, activeIndex, fieldNotes }: FullCadenceInput = {}): Promise<CadenceResult> {
  if (!E || !Array.isArray(versions) || versions.length < 2) {
    return { ok: false, code: 'NEED_VERSIONS', error: 'Full cadence suite requires at least 2 versions.' };
  }
  const idx = activeIndex != null ? Math.min(versions.length - 1, Math.max(1, activeIndex)) : versions.length - 1;
  const active = versions[idx];
  const daily = await runDailyPlannerWork({ E, project: active.project, startDate: active.startDate, fieldNotes });
  if (!daily.ok) return daily;
  const weekly = await runWeeklyPlannerWork({ E, versions, activeIndex: idx });
  if (!weekly.ok) return weekly;
  const monthly = await runMonthlyPlannerWork({ E, versions, activeIndex: idx });
  if (!monthly.ok) return monthly;
  const { rawSim: _rawSim, ...cleanRisk } = monthly.value.risk;
  return {
    ok: true,
    value: {
      project: active.project.name,
      activeVersion: active.label,
      daily: daily.value,
      weekly: weekly.value,
      monthly: { ...monthly.value, risk: cleanRisk },
    },
  };
}
