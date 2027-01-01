import { runHealth } from './dcma.js';
import { effectivePct } from '../analysis/progress/progressModel.ts';
import { finishDayOf } from '../util/finishDay.js';
import { isoAddDays } from '../util/dates.ts';
import { moneyText } from '../util/money.ts';
import { requireAgentWasm, wasmAgentSimplePlaybooks } from '../engine/agentWasmBridge.ts';

export const SIMPLE_PLAYBOOKS = [
  { id: 'pb-logic', label: 'Check & Fix Logic', desc: 'Scan dangling activities & lags, propose safe links', mutates: true },
  { id: 'pb-level', label: 'Level Overloads', desc: 'Run WASM leveling & open Now vs Levelled diff', mutates: true },
  { id: 'pb-prog', label: 'Update Progress to DD', desc: 'Roll % Complete to Data Date for in-window work', mutates: true },
  { id: 'pb-tia', label: 'What-If Delay / TIA', desc: 'Test +10d slip on top critical driver', mutates: true },
  { id: 'pb-brief', label: 'Weekly Status Brief', desc: 'Generate executive summary from live schedule', mutates: false },
  { id: 'pb-bl', label: 'Baseline Variance', desc: 'Compare forecast vs baseline finish & drivers', mutates: false },
];

const fmtDay = (startISO: string, day: number | null | undefined): string => {
  if (day == null || !Number.isFinite(day)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(day)); } catch { return 'Day ' + day; }
};

// MONEY-02: every generated money figure routes through the canonical formatter keyed on the live project currency
// ('USD 563,504.00'), never a hard-coded "$" symbol with a bare integer; a project without a currency code falls back
// to the code-less grouped-digit form, matching the converted simple views.
function moneyHelpers(project: any) {
  const cur = String((project && (project as any).currency) || '');
  const money = (v: any) => moneyText(v == null ? 0 : +v, cur);
  const signed = (v: any) => ((+v) > 0 ? '+' : '') + money(v);
  return { money, signed };
}

function cloneProject(p: any) {
  return {
    ...p,
    ext: p.ext ? JSON.parse(JSON.stringify(p.ext)) : undefined,
    calendars: Object.fromEntries(Object.entries(p.calendars || {}).map(([k, c]: [string, any]) => [k, { ...c }])),
    resources: (p.resources || []).map((r: any) => ({ ...r })),
    activities: (p.activities || []).map((a: any) => ({ ...a, preds: (a.preds || []).map((x: any) => ({ ...x })), req: { ...(a.req || {}) } })),
  };
}

export async function runSimplePlaybook(id: string, { project, cpm, schedule, order, startISO = '2026-06-15' }: { project: any; cpm?: any; schedule?: any; order?: any; startISO?: string }): Promise<any> {
  if (!project || !(project.activities || []).length) {
    return { id, ok: false, engine: 'Local Engine', title: 'No open project', summary: 'Open or import a schedule first.', changes: [] };
  }
  const { computeProposalValueMeta } = await import('../analysis/value/valueFunction.ts');
  const acts: any[] = project.activities;
  const baseCpm = cpm && cpm.ok ? cpm : schedule.cpm(project);
  const finBefore = fmtDay(startISO, finishDayOf(baseCpm.makespan));
  const overBefore = (baseCpm.overloads || []).length;
  const critList = acts.filter(a => baseCpm.TF && baseCpm.TF[a.id] <= 0);
  const health: any[] = (() => { try { return runHealth(project, baseCpm) || []; } catch { return []; } })();

  if (id === 'pb-logic') {
    const hasSucc = new Set<string>();
    for (const a of acts) for (const pr of (a.preds || [])) hasSucc.add(pr.id);
    const dangling = acts.filter((a, idx) => idx > 0 && idx < acts.length - 1 && (!a.preds || !a.preds.length || !hasSucc.has(a.id)));
    const edits: Array<{ actId: string; name: string; change: string }> = [];
    const copy = cloneProject(project);
    for (const d of dangling.slice(0, 6)) {
      const idx = copy.activities.findIndex((x: any) => x.id === d.id);
      if (idx > 0 && !(copy.activities[idx].preds || []).length) {
        const prev = copy.activities[idx - 1];
        copy.activities[idx].preds.push({ id: prev.id, type: 'FS', lag: 0 });
        edits.push({ actId: d.id, name: d.name, change: `Add FS predecessor ${prev.id}` });
      }
    }
    const propProj = edits.length ? copy : project;
    const nextCpm = edits.length ? schedule.cpm(copy) : baseCpm;
    const finAfter = fmtDay(startISO, finishDayOf(nextCpm.makespan));
    const failed = health.filter(h => h.status === 'fail');
    const valueMeta = computeProposalValueMeta(project, baseCpm, propProj, nextCpm);
    return {
      id, ok: true, engine: 'Local Engine', title: 'Check & Fix Logic',
      summary: edits.length
        ? `Found ${dangling.length} open-ended activity(ies) and ${failed.length} failing DCMA check(s). Proposed ${edits.length} safe FS logic link(s); finish stays ${finAfter}.`
        : `Logic audit clean: 0 open-ended mid-schedule activities (${failed.length} DCMA warning/fail items remain in Checks tab).`,
      metrics: { finishBefore: finBefore, finishAfter: finAfter, overBefore, overAfter: (nextCpm.overloads || []).length, affected: edits.length },
      valueMeta,
      forkSpec: edits.length ? { name: 'Check & Fix Logic', project: copy, plan: nextCpm, order: order || [], wasLeveled: false, valueMeta } : null,
      sources: edits.length ? edits.map(e => e.actId) : critList.slice(0, 5).map(a => a.id),
      changes: edits,
      applyPlan: edits.length ? { kind: 'logic', edits } : null,
    };
  }

  if (id === 'pb-level') {
    const res = schedule.levelAsync ? await schedule.levelAsync(order, project) : null;
    if (!res || !res.ok) {
      return {
        id, ok: false, engine: 'Local Engine', title: 'Level Overloads',
        summary: `Leveling could not resolve conflicts: ${(res && res.error) || 'check resource max capacity in Resources tab'}.`,
        sources: (project.resources || []).map((r: any) => r.id), changes: [],
      };
    }
    const moved = acts.filter(a => res.S && baseCpm.S && a.id in res.S && res.S[a.id] !== baseCpm.S[a.id]);
    const finAfter = fmtDay(startISO, finishDayOf(res.makespan));
    const overAfter = (res.overloads || []).length;
    const valueMeta = computeProposalValueMeta(project, baseCpm, project, res);
    return {
      id, ok: true, engine: 'Local Engine', title: 'Level Overloads (WASM)',
      summary: moved.length
        ? `WASM leveling resolved overloads from ${overBefore} to ${overAfter} by shifting ${moved.length} activity(ies). Finish moves ${finBefore} -> ${finAfter}.`
        : `No resource shifts needed (${overBefore} overloads).`,
      metrics: { finishBefore: finBefore, finishAfter: finAfter, overBefore, overAfter, affected: moved.length },
      valueMeta,
      forkSpec: moved.length ? { name: 'Level Overloads (WASM)', project: cloneProject(project), plan: res, order: res.order || order || [], wasLeveled: true, valueMeta } : null,
      sources: moved.slice(0, 6).map(a => a.id),
      changes: moved.slice(0, 8).map(a => ({ actId: a.id, name: a.name, change: `Start Day ${baseCpm.S[a.id]} -> ${res.S[a.id]}` })),
      applyPlan: moved.length ? { kind: 'level', res, now: baseCpm } : null,
    };
  }

  if (id === 'pb-prog') {
    const dd = Number.isFinite(project.dataDate) ? project.dataDate : Math.round((baseCpm.makespan || 30) * 0.25);
    const edits: Array<{ actId: string; name: string; fromPct: number; toPct: number; change: string }> = [];
    for (const a of acts) {
      const s = baseCpm.S ? baseCpm.S[a.id] : 0;
      const f = baseCpm.F ? baseCpm.F[a.id] : 0;
      // STALE-01: the proposed "from" percent must be what every surface shows (the canonical
      // duration-derived value), never an orphan raw field a previous chat apply left behind.
      const curPct = Math.round(effectivePct(a));
      if (f <= dd && curPct < 100) {
        edits.push({ actId: a.id, name: a.name, fromPct: curPct, toPct: 100, change: `% Complete ${curPct}% -> 100%` });
      } else if (s < dd && f > dd) {
        const target = Math.min(95, Math.max(curPct, Math.round(((dd - s) / Math.max(1, f - s)) * 100)));
        if (target > curPct + 4) {
          edits.push({ actId: a.id, name: a.name, fromPct: curPct, toPct: target, change: `% Complete ${curPct}% -> ${target}%` });
        }
      }
    }
    const copy = cloneProject(project);
    for (const e of edits) {
      const targetAct = copy.activities.find((x: any) => x.id === e.actId);
      if (targetAct) targetAct.pct = e.toPct;
    }
    const nextCpm = edits.length ? schedule.cpm(copy) : baseCpm;
    const valueMeta = computeProposalValueMeta(project, baseCpm, edits.length ? copy : project, nextCpm);
    return {
      id, ok: true, engine: 'Local Engine', title: 'Update Progress to Data Date',
      summary: edits.length
        ? `Proposed progress roll-up to Day ${dd} (${fmtDay(startISO, dd)}) for ${edits.length} activity(ies) behind status date.`
        : `All activities scheduled through Day ${dd} (${fmtDay(startISO, dd)}) are already up to date.`,
      metrics: { finishBefore: finBefore, finishAfter: finBefore, overBefore, overAfter: overBefore, affected: edits.length },
      valueMeta,
      forkSpec: edits.length ? { name: `Progress DD ${dd}`, project: copy, plan: nextCpm, order: order || [], wasLeveled: false, valueMeta } : null,
      sources: edits.slice(0, 6).map(e => e.actId),
      changes: edits.slice(0, 8),
      applyPlan: edits.length ? { kind: 'progress', edits } : null,
    };
  }

  if (id === 'pb-tia') {
    // STALE-01: pick the driver by the displayed percent, never an orphan raw field.
    const driver = critList.find(a => (a.dur || 0) > 0 && effectivePct(a) < 100) || acts.find(a => (a.dur || 0) > 0);
    if (!driver) return { id, ok: false, engine: 'Local Engine', title: 'What-If Delay / TIA', summary: 'No remaining activity available to test delay impact.', changes: [] };
    const copy = cloneProject(project);
    const target = copy.activities.find((a: any) => a.id === driver.id);
    const slip = 10;
    target.dur = (target.dur || 0) + slip;
    const nextCpm = schedule.cpm(copy);
    const finAfter = fmtDay(startISO, finishDayOf(nextCpm.makespan));
    const delta = Math.round((nextCpm.makespan || 0) - (baseCpm.makespan || 0));
    const valueMeta = computeProposalValueMeta(project, baseCpm, copy, nextCpm);
    return {
      id, ok: true, engine: 'Local Engine', title: 'What-If Delay Impact (+10d TIA)',
      summary: `Testing +${slip}d delay on critical driver ${driver.id} (${driver.name}): Forecast finish shifts ${finBefore} -> ${finAfter} (${delta >= 0 ? '+' : ''}${delta}d net impact).`,
      metrics: { finishBefore: finBefore, finishAfter: finAfter, overBefore, overAfter: (nextCpm.overloads || []).length, affected: 1 },
      valueMeta,
      forkSpec: { name: `TIA +${slip}d ${driver.id}`, project: copy, plan: nextCpm, order: order || [], wasLeveled: false, valueMeta },
      sources: [driver.id, ...critList.slice(0, 4).map(a => a.id)],
      changes: [{ actId: driver.id, name: driver.name, change: `Duration ${driver.dur}d -> ${target.dur}d (+${slip}d TIA)` }],
      applyPlan: { kind: 'tia', actId: driver.id, delta: slip },
    };
  }

  if (id === 'pb-bl') {
    const slipped = acts
      .filter(a => a.blFinish != null && baseCpm.F && a.id in baseCpm.F)
      .map(a => ({ id: a.id, name: a.name, delta: Math.round(baseCpm.F[a.id] - a.blFinish) }))
      .filter(x => x.delta !== 0)
      .sort((a, b) => b.delta - a.delta);
    const maxSlip = slipped[0];
    // UX-017 family: the reply must state the real baseline state, never re-ask for a reference that is already locked.
    const hasBl = acts.some(a => a.blFinish != null);
    const valueMeta = computeProposalValueMeta(project, baseCpm, project, baseCpm);
    return {
      id, ok: true, engine: 'Local Engine', title: 'Baseline Variance Review',
      summary: slipped.length
        ? `${slipped.length} activity(ies) vary from Baseline. Largest slip: ${maxSlip.id} (${maxSlip.name}) at ${maxSlip.delta > 0 ? '+' : ''}${maxSlip.delta}d. Current finish ${finBefore}.`
        : hasBl
          ? 'The saved Baseline matches the current plan: no activity has moved since it was locked.'
          : 'No baseline saved yet. Click Baseline -> Set Current as Baseline in the top bar to lock a reference.',
      metrics: { finishBefore: finBefore, finishAfter: finBefore, overBefore, overAfter: overBefore, affected: slipped.length },
      valueMeta,
      sources: slipped.slice(0, 6).map(x => x.id),
      changes: slipped.slice(0, 8).map(x => ({ actId: x.id, name: x.name, change: `Variance ${x.delta > 0 ? '+' : ''}${x.delta}d vs BL` })),
      applyPlan: null,
    };
  }

  const dcmaPass = health.filter(h => h.status === 'pass').length;
  const dcmaTotal = health.filter(h => h.no != null).length || 14;
  const valueMeta = computeProposalValueMeta(project, baseCpm, project, baseCpm);
  return {
    id: 'pb-brief', ok: true, engine: 'Local Engine', title: 'Management Weekly Status Brief',
    summary: `${project.name || 'Schedule'}: Forecast Finish ${finBefore} (${baseCpm.makespanWd || baseCpm.makespan} wd), ${critList.length}/${acts.length} critical activities, ${overBefore} resource overload(s), DCMA-14 score ${dcmaPass}/${dcmaTotal}. Top driver: ${critList[0] ? critList[0].id + ' ' + critList[0].name : '—'}.`,
    metrics: { finishBefore: finBefore, finishAfter: finBefore, overBefore, overAfter: overBefore, affected: critList.length },
    valueMeta,
    sources: critList.slice(0, 5).map(a => a.id),
    changes: critList.slice(0, 5).map(a => ({ actId: a.id, name: a.name, change: `Critical · TF ${baseCpm.TF ? baseCpm.TF[a.id] : 0}d` })),
    applyPlan: null,
  };
}

export const CADENCE_PLAYBOOKS = [
  { id: 'cadence-daily', label: 'Daily Field Planner', desc: '48h/14d work-front lookahead, vessel spread check & field shorthand triage', mutates: false },
  { id: 'cadence-weekly', label: 'Weekly Lead Planner', desc: 'Cut-off progress roll-up, float erosion, WASM leveling & Pareto what-ifs', mutates: false },
  { id: 'cadence-monthly', label: 'Monthly Project Controls', desc: 'EVA/Cashflow, MIP 3.4/3.7 Forensics, 1,000-iter Monte Carlo & F37/Starter report pack', mutates: false },
];

export async function runCadencePlaybook(id: string, { E, project, versions, startISO = '2024-01-08' }: { E: any; project: any; versions?: any[] | null; startISO?: string }): Promise<any> {
  const { runDailyPlannerWork, runWeeklyPlannerWork, runMonthlyPlannerWork } = await import('./workflow/plannerCadence.ts');
  if (id === 'cadence-daily') {
    const res: any = await runDailyPlannerWork({ E, project, startDate: startISO });
    if (!res.ok) return { id, ok: false, engine: 'Skedy Cadence', title: 'Daily Field Planner', summary: res.error, changes: [] };
    const d = res.value;
    return {
      id, ok: true, engine: 'Skedy Cadence', title: `Daily Field Planner (DD ${d.dataDateIso})`,
      summary: `${d.lookahead48h.count} work-front(s) in 48h, ${d.lookahead14d.count} in 14d lookahead; ${d.fieldTriage.length} field shorthand note(s) triaged. Forecast finish ${d.forecastFinishIso}.`,
      sources: d.lookahead14d.activities.slice(0, 6).map((a: any) => a.id),
      changes: d.fieldTriage.map((t: any) => ({ actId: t.actId || 'NOTE', name: t.actName || t.note, change: t.summary })),
      applyPlan: null,
    };
  }
  const revs = Array.isArray(versions) && versions.length >= 2
    ? versions
    : [{ label: 'Baseline', project, startDate: startISO }, { label: 'Current', project, startDate: startISO }];
  if (id === 'cadence-weekly') {
    const res: any = await runWeeklyPlannerWork({ E, versions: revs });
    if (!res.ok) return { id, ok: false, engine: 'Skedy Cadence', title: 'Weekly Lead Planner', summary: res.error, changes: [] };
    const w = res.value;
    return {
      id, ok: true, engine: 'Skedy Cadence', title: `Weekly Lead Planner (${w.versionLabel})`,
      summary: `${w.narrative[0] || ''} 3-week lookahead: ${w.lookahead3WeekCount} acts · DCMA ${w.dcmaScore} · ${w.explore.scenarios.length} Pareto recovery scenarios.`,
      sources: w.topFloatErosion.slice(0, 5).map((e: any) => e.name),
      changes: w.explore.scenarios.map((s: any) => ({ actId: s.id, name: s.name, change: `Best ${s.bestCalendarDays}d (${s.deltaDaysVsBase >= 0 ? '+' : ''}${s.deltaDaysVsBase}d vs base)` })),
      applyPlan: null,
    };
  }
  const res: any = await runMonthlyPlannerWork({ E, versions: revs, iterations: 500 });
  if (!res.ok) return { id, ok: false, engine: 'Skedy Cadence', title: 'Monthly Project Controls', summary: res.error, changes: [] };
  const m = res.value;
  const { money } = moneyHelpers(project);
  const mc = (v: any) => (v == null || !isFinite(+v) ? '—' : money(v));
  return {
    id, ok: true, engine: 'Skedy Cadence', title: `Monthly Controls & Risk (${m.versionLabel})`,
    summary: `SPI ${m.eva.spi} · CPI ${m.eva.cpi} · BAC ${money(m.eva.bac)} · Monte Carlo P50 ${mc(m.risk.sim.p50)} / P80 ${mc(m.risk.sim.p80)} · ${m.reportsSummary.starterReportsReady} starter reports ready.`,
    sources: (m.risk.sim.topDrivers || []).map((d: any) => d.id),
    changes: (m.forensics.windows || []).map((w: any) => ({ actId: w.label, name: w.pair, change: `Finish ${w.dF >= 0 ? '+' : ''}${w.dF} wd (Actual ${w.actualPct ?? '—'}%)` })),
    applyPlan: null,
  };
}

export const SDPM_VALUE_PLAYBOOKS = [
  { id: 'vbp-tender', label: 'Tender VBP Bid', desc: '3-scenario reserve & Client/Contractor E[V]', mutates: false },
  { id: 'vbp-targets', label: 'Lock SDPM Targets', desc: 'Propose P75 target finish & Vd lock', mutates: true },
  { id: 'vbp-fever', label: 'Fever & Value Audit', desc: 'Check buffer burn & NPV probability curve', mutates: false },
  { id: 'vbp-pdrag', label: 'Rank Top pDRAG x Vd', desc: 'Rank activities by expected value impact', mutates: false },
  { id: 'vbp-whatif', label: 'Maximize Value What-If', desc: 'Compare Crash vs rcpsp-rl recovery branches', mutates: true },
  { id: 'vbp-handover', label: 'Cited Handover Dossier', desc: 'Generate cited lifecycle close-out report', mutates: false },
];

export async function runSdpmValuePlaybook(id: string, { project, cpm, order }: { project: any; cpm?: any; order?: any }): Promise<any> {
  const {
    computeSdpmLifecycleState,
    computeProposalValueMeta,
    lockSdpmTargets,
  } = await import('../analysis/value/valueFunction.ts');
  if (!project || !(project.activities || []).length) {
    return { id, ok: false, engine: 'Local Engine', title: 'No open project', summary: 'Open or import a schedule first.', changes: [] };
  }
  const life: any = computeSdpmLifecycleState(project, cpm);
  const { money, signed } = moneyHelpers(project);
  const top = life.impact.rows[0];
  const best: any = life.opt.best;
  const noopValueMeta = computeProposalValueMeta(project, cpm, project, cpm);

  if (id === 'vbp-pdrag') {
    return {
      id, ok: true, engine: 'Local Engine', title: 'Top pDRAG x Vd Drivers',
      summary: top ? `Top Value-Critical activity: ${top.id} (${top.name}) with pDRAG=${top.pDragWd}d -> dV=${signed(top.deltaV)}.` : 'No activities ranked.',
      valueMeta: noopValueMeta,
      sources: life.impact.rows.slice(0, 5).map((r: any) => r.id),
      changes: life.impact.rows.slice(0, 5).map((r: any) => ({ actId: r.id, name: r.name, change: `pDRAG ${r.pDragWd}d -> dV ${signed(r.deltaV)}` })),
      applyPlan: null,
    };
  }

  if (id === 'vbp-targets') {
    const locked: any = lockSdpmTargets(project, {}, { plan: cpm });
    const propProj = locked.ok ? locked.project : project;
    const targetMeta = computeProposalValueMeta(project, cpm, propProj, null);
    return {
      id, ok: locked.ok, engine: 'Local Engine', title: 'Lock SDPM Targets',
      summary: locked.ok
        ? `Proposed SDPM Target Lock: Baseline ${locked.baselineFinishWd} wd, Fixed Target ${locked.targetFinishWd} wd (${locked.provenance.baselineId}), Vd ${money(life.spec.valuePerDay)}/d.`
        : `Target lock unavailable: ${locked.error || 'CPM failed'}.`,
      valueMeta: targetMeta,
      forkSpec: locked.ok ? {
        name: `SDPM Target Lock (${locked.targetFinishWd} wd)`,
        project: locked.project,
        plan: null,
        order: order || [],
        wasLeveled: false,
        valueMeta: targetMeta,
      } : null,
      sources: life.impact.rows.slice(0, 4).map((r: any) => r.id),
      changes: locked.ok ? [
        { actId: locked.provenance.baselineId, name: 'Contract Baseline & F63 Target', change: `Baseline ${locked.baselineFinishWd} wd -> Target ${locked.targetFinishWd} wd` },
      ] : [],
      applyPlan: locked.ok ? {
        kind: 'sdpm_targets',
        label: `Lock SDPM Targets (${locked.targetFinishWd} wd)`,
        project: locked.project,
        baselineFinishWd: locked.baselineFinishWd,
        targetFinishWd: locked.targetFinishWd,
      } : null,
    };
  }

  if (id === 'vbp-whatif') {
    const baseBranch = life.opt.branches.find((b: any) => b.id === 'B0_Baseline') || best;
    const propMeta = computeProposalValueMeta(
      baseBranch.project || project,
      baseBranch.plan || cpm,
      best.project || project,
      best.plan || cpm,
      { extraDirectCost: best.extraDirectCost }
    );
    return {
      id, ok: true, engine: 'Local Engine', title: 'Maximize Value What-If',
      summary: `Best branch ${best.label} (${best.engine}): Finish ${best.finishWd} wd, Joint V ${money(best.eval.projections.joint.value)} (dE[V] ${signed(propMeta.deltaEV)}).`,
      valueMeta: propMeta,
      forkSpec: {
        name: best.label,
        project: cloneProject(best.project || project),
        plan: best.plan || null,
        order: best.order || order || [],
        wasLeveled: best.engine !== 'cpm',
        valueMeta: propMeta,
      },
      sources: best.drivers.slice(0, 5).map((d: any) => d.id),
      changes: life.opt.branches.map((b: any) => ({ actId: b.id, name: b.label, change: `${b.finishWd} wd · dV ${signed(b.diff.deltaV)}` })),
      applyPlan: {
        kind: 'whatif_branch',
        branchId: best.id,
        label: best.label,
        strategy: best.strategy,
        engine: best.engine,
        project: cloneProject(best.project || project),
        plan: best.plan || null,
        order: best.order || order || [],
        crashEdit: best.crashEdit || null,
        extraDirectCost: best.extraDirectCost || 0,
      },
    };
  }

  if (id === 'vbp-handover') {
    return {
      id, ok: true, engine: 'Local Engine', title: life.handoverDossier.title,
      summary: life.handoverDossier.citations.map((c: any) => `[${c.id}] ${c.text}`).join(' '),
      valueMeta: noopValueMeta,
      sources: life.impact.rows.slice(0, 4).map((r: any) => r.id),
      changes: life.handoverDossier.citations.map((c: any) => ({ actId: `[${c.id}]`, name: c.source, change: c.text })),
      applyPlan: null,
    };
  }

  return {
    id, ok: true, engine: 'Local Engine', title: 'Value & SDPM Lifecycle Check',
    summary: `Joint V ${money(life.evalNow.projections.joint.value)} · ${'E[V]'} ${money(life.dist.expectedV)} · P(Hit Target) ${life.dist.pTarget}% · Buffer ${life.dist.bufferConsumedPct}% (${life.dist.bufferZone}).`,
    valueMeta: noopValueMeta,
    sources: life.impact.rows.slice(0, 5).map((r: any) => r.id),
    changes: life.stages.map((s: any) => ({ actId: `S${s.num}`, name: s.label, change: `${s.badge} · ${s.summary}` })),
    applyPlan: null,
  };
}

export async function answerOfflineQuestion(q: string, ctx: any): Promise<any> {
  const id = requireAgentWasm(
    'routeOfflinePlaybook',
    wasmAgentSimplePlaybooks<string>({ fn: 'route_offline_playbook', q: String(q || ''), hasEngine: Boolean(ctx && ctx.E) }),
    () => 'pb-brief',
  );
  if (id.startsWith('cadence-')) return runCadencePlaybook(id, ctx);
  if (id.startsWith('vbp-')) return runSdpmValuePlaybook(id, ctx);
  return runSimplePlaybook(id, ctx);
}
