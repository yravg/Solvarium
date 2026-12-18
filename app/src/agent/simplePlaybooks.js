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

export const SDPM_VALUE_PLAYBOOKS = [
  { id: 'vbp-tender', label: 'Tender VBP Bid', desc: '3-scenario reserve & Client/Contractor E[V]', mutates: false },
  { id: 'vbp-targets', label: 'Lock SDPM Targets', desc: 'Propose P75 target finish & Vd lock', mutates: true },
  { id: 'vbp-fever', label: 'Fever & Value Audit', desc: 'Check buffer burn & NPV probability curve', mutates: false },
  { id: 'vbp-pdrag', label: 'Rank Top pDRAG x Vd', desc: 'Rank activities by expected value impact', mutates: false },
  { id: 'vbp-whatif', label: 'Maximize Value What-If', desc: 'Compare Crash vs rcpsp-rl recovery branches', mutates: true },
  { id: 'vbp-handover', label: 'Cited Handover Dossier', desc: 'Generate cited lifecycle close-out report', mutates: false },
];

export async function runSdpmValuePlaybook(id, { project, cpm }) {
  const { computeSdpmLifecycleState } = await import('../analysis/value/valueFunction.js');
  if (!project || !(project.activities || []).length) {
    return { id, ok: false, engine: 'Local Engine', title: 'No open project', summary: 'Open or import a schedule first.', changes: [] };
  }
  const life = computeSdpmLifecycleState(project, cpm);
  const top = life.impact.rows[0];
  const best = life.opt.best;
  const valueMeta = {
    deltaV: best ? best.diff.deltaV : 0,
    zone: best ? best.diff.zone : life.evalNow.projections.joint.needleZone,
    topPDrag: top ? `${top.id} (${top.pDragWd}d)` : '—',
    bufferPct: life.dist.bufferConsumedPct,
  };
  if (id === 'vbp-pdrag') {
    return {
      id, ok: true, engine: 'Local Engine', title: 'Top pDRAG x Vd Drivers',
      summary: top ? `Top Value-Critical activity: ${top.id} (${top.name}) with pDRAG=${top.pDragWd}d -> dV=$${Math.round(top.deltaV).toLocaleString('en-US')}.` : 'No activities ranked.',
      valueMeta,
      sources: life.impact.rows.slice(0, 5).map(r => r.id),
      changes: life.impact.rows.slice(0, 5).map(r => ({ actId: r.id, name: r.name, change: `pDRAG ${r.pDragWd}d -> dV $${Math.round(r.deltaV).toLocaleString('en-US')}` })),
      applyPlan: null,
    };
  }
  if (id === 'vbp-whatif') {
    return {
      id, ok: true, engine: 'Local Engine', title: 'Maximize Value What-If',
      summary: `Best branch ${best.label} (${best.engine}): Finish ${best.finishWd} wd, Joint V $${Math.round(best.eval.projections.joint.value).toLocaleString('en-US')} (dV ${best.diff.deltaV >= 0 ? '+' : ''}$${Math.round(best.diff.deltaV).toLocaleString('en-US')}).`,
      valueMeta,
      sources: best.drivers.slice(0, 5).map(d => d.id),
      changes: life.opt.branches.map(b => ({ actId: b.id, name: b.label, change: `${b.finishWd} wd · dV ${b.diff.deltaV >= 0 ? '+' : ''}$${Math.round(b.diff.deltaV).toLocaleString('en-US')}` })),
      applyPlan: { kind: 'whatif_branch', branchId: best.id, label: best.label },
    };
  }
  if (id === 'vbp-handover') {
    return {
      id, ok: true, engine: 'Local Engine', title: life.handoverDossier.title,
      summary: life.handoverDossier.citations.map(c => `[${c.id}] ${c.text}`).join(' '),
      valueMeta,
      sources: life.impact.rows.slice(0, 4).map(r => r.id),
      changes: life.handoverDossier.citations.map(c => ({ actId: `[${c.id}]`, name: c.source, change: c.text })),
      applyPlan: null,
    };
  }
  return {
    id, ok: true, engine: 'Local Engine', title: 'Value & SDPM Lifecycle Check',
    summary: `Joint V $${Math.round(life.evalNow.projections.joint.value).toLocaleString('en-US')} · E[V] $${Math.round(life.dist.expectedV).toLocaleString('en-US')} · P(Hit Target) ${life.dist.pTarget}% · Buffer ${life.dist.bufferConsumedPct}% (${life.dist.bufferZone}).`,
    valueMeta,
    sources: life.impact.rows.slice(0, 5).map(r => r.id),
    changes: life.stages.map(s => ({ actId: `S${s.num}`, name: s.label, change: `${s.badge} · ${s.summary}` })),
    applyPlan: null,
  };
}

export async function answerOfflineQuestion(q, ctx) {
  const lc = String(q || '').toLowerCase();
  if (/pdrag|drag|value.?critical/.test(lc)) return runSdpmValuePlaybook('vbp-pdrag', ctx);
  if (/npv|value|sdpm|fever|buffer|cod|rfsu/.test(lc)) return runSdpmValuePlaybook('vbp-whatif', ctx);
  if (/handover|closeout|entitlement|dossier/.test(lc)) return runSdpmValuePlaybook('vbp-handover', ctx);
  if (/level|overload|resource|crew|crane/.test(lc)) return runSimplePlaybook('pb-level', ctx);
  if (/logic|dcma|dangling|check|audit|fix/.test(lc)) return runSimplePlaybook('pb-logic', ctx);
  if (/progress|status|data date|update/.test(lc)) return runSimplePlaybook('pb-prog', ctx);
  if (/delay|what.?if|tia|slip|impact/.test(lc)) return runSimplePlaybook('pb-tia', ctx);
  if (/baseline|variance|behind/.test(lc)) return runSimplePlaybook('pb-bl', ctx);
  return runSimplePlaybook('pb-brief', ctx);
}
