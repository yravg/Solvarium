import { runHealth } from './dcma.js';
import { finishDayOf } from '../util/finishDay.js';
import { isoAddDays } from '../util/dates.js';

export const SIMPLE_PLAYBOOKS = [
  { id: 'pb-logic', label: 'Check & Fix Logic', desc: 'Scan dangling activities & lags, propose safe links', mutates: true },
  { id: 'pb-level', label: 'Level Overloads', desc: 'Run WASM leveling & open Now vs Levelled diff', mutates: true },
  { id: 'pb-prog', label: 'Update Progress to DD', desc: 'Roll % Complete to Data Date for in-window work', mutates: true },
  { id: 'pb-tia', label: 'What-If Delay / TIA', desc: 'Test +10d slip on top critical driver', mutates: true },
  { id: 'pb-brief', label: 'Weekly Status Brief', desc: 'Generate executive summary from live schedule', mutates: false },
  { id: 'pb-bl', label: 'Baseline Variance', desc: 'Compare forecast vs baseline finish & drivers', mutates: false },
];

const fmtDay = (startISO, day) => {
  if (day == null || !Number.isFinite(day)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(day)); } catch { return 'Day ' + day; }
};

function cloneProject(p) {
  return {
    ...p,
    calendars: Object.fromEntries(Object.entries(p.calendars || {}).map(([k, c]) => [k, { ...c }])),
    resources: (p.resources || []).map(r => ({ ...r })),
    activities: (p.activities || []).map(a => ({ ...a, preds: (a.preds || []).map(x => ({ ...x })), req: { ...(a.req || {}) } })),
  };
}

export async function runSimplePlaybook(id, { project, cpm, schedule, order, startISO = '2026-06-15' }) {
  if (!project || !(project.activities || []).length) {
    return { id, ok: false, engine: 'Local Engine', title: 'No open project', summary: 'Open or import a schedule first.', changes: [] };
  }
  const acts = project.activities;
  const baseCpm = cpm && cpm.ok ? cpm : schedule.cpm(project);
  const finBefore = fmtDay(startISO, finishDayOf(baseCpm.makespan));
  const overBefore = (baseCpm.overloads || []).length;
  const critList = acts.filter(a => baseCpm.TF && baseCpm.TF[a.id] <= 0);
  const health = (() => { try { return runHealth(project, baseCpm) || []; } catch { return []; } })();

  if (id === 'pb-logic') {
    const hasSucc = new Set();
    for (const a of acts) for (const pr of (a.preds || [])) hasSucc.add(pr.id);
    const dangling = acts.filter((a, idx) => idx > 0 && idx < acts.length - 1 && (!a.preds || !a.preds.length || !hasSucc.has(a.id)));
    const edits = [];
    const copy = cloneProject(project);
    for (const d of dangling.slice(0, 6)) {
      const idx = copy.activities.findIndex(x => x.id === d.id);
      if (idx > 0 && !(copy.activities[idx].preds || []).length) {
        const prev = copy.activities[idx - 1];
        copy.activities[idx].preds.push({ id: prev.id, type: 'FS', lag: 0 });
        edits.push({ actId: d.id, name: d.name, change: `Add FS predecessor ${prev.id}` });
      }
    }
    const nextCpm = edits.length ? schedule.cpm(copy) : baseCpm;
    const finAfter = fmtDay(startISO, finishDayOf(nextCpm.makespan));
    const failed = health.filter(h => h.status === 'fail');
    return {
      id, ok: true, engine: 'Local Engine', title: 'Check & Fix Logic',
      summary: edits.length
        ? `Found ${dangling.length} open-ended activity(ies) and ${failed.length} failing DCMA check(s). Proposed ${edits.length} safe FS logic link(s); finish stays ${finAfter}.`
        : `Logic audit clean: 0 open-ended mid-schedule activities (${failed.length} DCMA warning/fail items remain in Checks tab).`,
      metrics: { finishBefore: finBefore, finishAfter: finAfter, overBefore, overAfter: (nextCpm.overloads || []).length, affected: edits.length },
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
        sources: (project.resources || []).map(r => r.id), changes: [],
      };
    }
    const moved = acts.filter(a => res.S && baseCpm.S && a.id in res.S && res.S[a.id] !== baseCpm.S[a.id]);
    const finAfter = fmtDay(startISO, finishDayOf(res.makespan));
    const overAfter = (res.overloads || []).length;
    return {
      id, ok: true, engine: 'Local Engine', title: 'Level Overloads (WASM)',
      summary: moved.length
        ? `WASM leveling resolved overloads from ${overBefore} to ${overAfter} by shifting ${moved.length} activity(ies). Finish moves ${finBefore} -> ${finAfter}.`
        : `No resource shifts needed (${overBefore} overloads).`,
      metrics: { finishBefore: finBefore, finishAfter: finAfter, overBefore, overAfter, affected: moved.length },
      sources: moved.slice(0, 6).map(a => a.id),
      changes: moved.slice(0, 8).map(a => ({ actId: a.id, name: a.name, change: `Start Day ${baseCpm.S[a.id]} -> ${res.S[a.id]}` })),
      applyPlan: moved.length ? { kind: 'level', res, now: baseCpm } : null,
    };
  }

  if (id === 'pb-prog') {
    const dd = Number.isFinite(project.dataDate) ? project.dataDate : Math.round((baseCpm.makespan || 30) * 0.25);
    const edits = [];
    for (const a of acts) {
      const s = baseCpm.S ? baseCpm.S[a.id] : 0;
      const f = baseCpm.F ? baseCpm.F[a.id] : 0;
      const curPct = Number(a.pct || 0);
      if (f <= dd && curPct < 100) {
        edits.push({ actId: a.id, name: a.name, fromPct: curPct, toPct: 100, change: `% Complete ${curPct}% -> 100%` });
      } else if (s < dd && f > dd) {
        const target = Math.min(95, Math.max(curPct, Math.round(((dd - s) / Math.max(1, f - s)) * 100)));
        if (target > curPct + 4) {
          edits.push({ actId: a.id, name: a.name, fromPct: curPct, toPct: target, change: `% Complete ${curPct}% -> ${target}%` });
        }
      }
    }
    return {
      id, ok: true, engine: 'Local Engine', title: 'Update Progress to Data Date',
      summary: edits.length
        ? `Proposed progress roll-up to Day ${dd} (${fmtDay(startISO, dd)}) for ${edits.length} activity(ies) behind status date.`
        : `All activities scheduled through Day ${dd} (${fmtDay(startISO, dd)}) are already up to date.`,
      metrics: { finishBefore: finBefore, finishAfter: finBefore, overBefore, overAfter: overBefore, affected: edits.length },
      sources: edits.slice(0, 6).map(e => e.actId),
      changes: edits.slice(0, 8),
      applyPlan: edits.length ? { kind: 'progress', edits } : null,
    };
  }

  if (id === 'pb-tia') {
    const driver = critList.find(a => (a.dur || 0) > 0 && Number(a.pct || 0) < 100) || acts.find(a => (a.dur || 0) > 0);
    if (!driver) return { id, ok: false, engine: 'Local Engine', title: 'What-If Delay / TIA', summary: 'No remaining activity available to test delay impact.', changes: [] };
    const copy = cloneProject(project);
    const target = copy.activities.find(a => a.id === driver.id);
    const slip = 10;
    target.dur = (target.dur || 0) + slip;
    const nextCpm = schedule.cpm(copy);
    const finAfter = fmtDay(startISO, finishDayOf(nextCpm.makespan));
    const delta = Math.round((nextCpm.makespan || 0) - (baseCpm.makespan || 0));
    return {
      id, ok: true, engine: 'Local Engine', title: 'What-If Delay Impact (+10d TIA)',
      summary: `Testing +${slip}d delay on critical driver ${driver.id} (${driver.name}): Forecast finish shifts ${finBefore} -> ${finAfter} (${delta >= 0 ? '+' : ''}${delta}d net impact).`,
      metrics: { finishBefore: finBefore, finishAfter: finAfter, overBefore, overAfter: (nextCpm.overloads || []).length, affected: 1 },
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
    return {
      id, ok: true, engine: 'Local Engine', title: 'Baseline Variance Review',
      summary: slipped.length
        ? `${slipped.length} activity(ies) vary from Baseline. Largest slip: ${maxSlip.id} (${maxSlip.name}) at ${maxSlip.delta > 0 ? '+' : ''}${maxSlip.delta}d. Current finish ${finBefore}.`
        : `No baseline variance recorded yet. Click Baseline -> Set Current as Baseline in the top bar to lock a reference.`,
      metrics: { finishBefore: finBefore, finishAfter: finBefore, overBefore, overAfter: overBefore, affected: slipped.length },
      sources: slipped.slice(0, 6).map(x => x.id),
      changes: slipped.slice(0, 8).map(x => ({ actId: x.id, name: x.name, change: `Variance ${x.delta > 0 ? '+' : ''}${x.delta}d vs BL` })),
      applyPlan: null,
    };
  }

  const dcmaPass = health.filter(h => h.status === 'pass').length;
  const dcmaTotal = health.filter(h => h.no != null).length || 14;
  return {
    id: 'pb-brief', ok: true, engine: 'Local Engine', title: 'Management Weekly Status Brief',
    summary: `${project.name || 'Schedule'}: Forecast Finish ${finBefore} (${baseCpm.makespanWd || baseCpm.makespan} wd), ${critList.length}/${acts.length} critical activities, ${overBefore} resource overload(s), DCMA-14 score ${dcmaPass}/${dcmaTotal}. Top driver: ${critList[0] ? critList[0].id + ' ' + critList[0].name : '—'}.`,
    metrics: { finishBefore: finBefore, finishAfter: finBefore, overBefore, overAfter: overBefore, affected: critList.length },
    sources: critList.slice(0, 5).map(a => a.id),
    changes: critList.slice(0, 5).map(a => ({ actId: a.id, name: a.name, change: `Critical · TF ${baseCpm.TF ? baseCpm.TF[a.id] : 0}d` })),
    applyPlan: null,
  };
}

export const CADENCE_PLAYBOOKS = [
  { id: 'cadence-daily', label: 'Daily Field Planner', desc: '48h/14d work-front lookahead, vessel spread check & field shorthand triage', mutates: false },
  { id: 'cadence-weekly', label: 'Weekly Lead Planner', desc: 'Cut-off progress roll-up, float erosion, WASM leveling & ALICE Pareto what-ifs', mutates: false },
  { id: 'cadence-monthly', label: 'Monthly Project Controls', desc: 'EVA/Cashflow, MIP 3.4/3.7 Forensics, 1,000-iter Monte Carlo & F37/P6 report pack', mutates: false },
];

export async function runCadencePlaybook(id, { E, project, versions, startISO = '2024-01-08' }) {
  const { runDailyPlannerWork, runWeeklyPlannerWork, runMonthlyPlannerWork } = await import('./workflow/plannerCadence.js');
  if (id === 'cadence-daily') {
    const res = await runDailyPlannerWork({ E, project, startDate: startISO });
    if (!res.ok) return { id, ok: false, engine: 'Skedy Cadence', title: 'Daily Field Planner', summary: res.error, changes: [] };
    const d = res.value;
    return {
      id, ok: true, engine: 'Skedy Cadence', title: `Daily Field Planner (DD ${d.dataDateIso})`,
      summary: `${d.lookahead48h.count} work-front(s) in 48h, ${d.lookahead14d.count} in 14d lookahead; ${d.fieldTriage.length} field shorthand note(s) triaged. Forecast finish ${d.forecastFinishIso}.`,
      sources: d.lookahead14d.activities.slice(0, 6).map(a => a.id),
      changes: d.fieldTriage.map(t => ({ actId: t.actId || 'NOTE', name: t.actName || t.note, change: t.summary })),
      applyPlan: null,
    };
  }
  const revs = Array.isArray(versions) && versions.length >= 2
    ? versions
    : [{ label: 'Baseline', project, startDate: startISO }, { label: 'Current', project, startDate: startISO }];
  if (id === 'cadence-weekly') {
    const res = await runWeeklyPlannerWork({ E, versions: revs });
    if (!res.ok) return { id, ok: false, engine: 'Skedy Cadence', title: 'Weekly Lead Planner', summary: res.error, changes: [] };
    const w = res.value;
    return {
      id, ok: true, engine: 'Skedy Cadence', title: `Weekly Lead Planner (${w.versionLabel})`,
      summary: `${w.narrative[0] || ''} 3-week lookahead: ${w.lookahead3WeekCount} acts · DCMA ${w.dcmaScore} · ${w.explore.scenarios.length} ALICE recovery scenarios.`,
      sources: w.topFloatErosion.slice(0, 5).map(e => e.name),
      changes: w.explore.scenarios.map(s => ({ actId: s.id, name: s.name, change: `Best ${s.bestCalendarDays}d (${s.deltaDaysVsBase >= 0 ? '+' : ''}${s.deltaDaysVsBase}d vs base)` })),
      applyPlan: null,
    };
  }
  const res = await runMonthlyPlannerWork({ E, versions: revs, iterations: 500 });
  if (!res.ok) return { id, ok: false, engine: 'Skedy Cadence', title: 'Monthly Project Controls', summary: res.error, changes: [] };
  const m = res.value;
  return {
    id, ok: true, engine: 'Skedy Cadence', title: `Monthly Controls & Risk (${m.versionLabel})`,
    summary: `SPI ${m.eva.spi} · CPI ${m.eva.cpi} · BAC $${m.eva.bac.toLocaleString('en-US')} · Monte Carlo P50 ${m.risk.sim.p50 || '—'} / P80 ${m.risk.sim.p80 || '—'} · ${m.reportsSummary.starterReportsReady} P6 reports ready.`,
    sources: (m.risk.sim.topDrivers || []).map(d => d.id),
    changes: (m.forensics.windows || []).map(w => ({ actId: w.label, name: w.pair, change: `Finish ${w.dF >= 0 ? '+' : ''}${w.dF} wd (Actual ${w.actualPct ?? '—'}%)` })),
    applyPlan: null,
  };
}

export async function answerOfflineQuestion(q, ctx) {
  const lc = String(q || '').toLowerCase();
  if (/daily|day[- ]to[- ]day|48h|work[- ]?front|shorthand/.test(lc) && ctx && ctx.E) return runCadencePlaybook('cadence-daily', ctx);
  if (/weekly\s+(?:cadence|planner|scheduler|cut[- ]?off)/.test(lc) && ctx && ctx.E) return runCadencePlaybook('cadence-weekly', ctx);
  if (/monthly|eva\b|earned value|cut[- ]?off package/.test(lc) && ctx && ctx.E) return runCadencePlaybook('cadence-monthly', ctx);
  if (/level|overload|resource|crew|crane/.test(lc)) return runSimplePlaybook('pb-level', ctx);
  if (/logic|dcma|dangling|check|audit|fix/.test(lc)) return runSimplePlaybook('pb-logic', ctx);
  if (/progress|status|data date|update/.test(lc)) return runSimplePlaybook('pb-prog', ctx);
  if (/delay|what.?if|tia|slip|impact/.test(lc)) return runSimplePlaybook('pb-tia', ctx);
  if (/baseline|variance|behind/.test(lc)) return runSimplePlaybook('pb-bl', ctx);
  return runSimplePlaybook('pb-brief', ctx);
}
