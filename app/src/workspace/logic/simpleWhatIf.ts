// Pure sandboxed core for F219 Recovery Lab & Simple Change Order / Delay Impact (TIA) (SMW51..SMW57).
import { makeCalendar, makeOrder, airl } from '../../engine/engine.js';
import { engineApi } from '../../engine/engineApi.js';
import { finishDayOf } from '../../util/finishDay.js';
import { cloneProject, fmtDayISO, solveSimpleCpm } from './simpleProgress.ts';

const esc = (s?: any) => String(s == null ? '' : s).replace(/[&<>"]/g, (c?: any) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, any>)[c]));

function peakSummary(project?: any, cpm?: any) {
  const resources = (project && project.resources) || [];
  const overloads = (cpm && cpm.overloads) || [];
  let worst: any = null;
  for (const ov of overloads) {
    const res = resources.find((r?: any) => r.id === ov.res);
    const cap = res ? Number(res.cap || 1) : 1;
    const ratio = ov.peak / Math.max(1, cap);
    if (!worst || ratio > worst.ratio) {
      worst = { resId: ov.res, peak: ov.peak, cap, ratio };
    }
  }
  if (worst) {
    return { text: `${worst.peak}/${worst.cap} (${worst.resId})`, overloads: overloads.length, worst };
  }
  // No overloads: find highest utilization resource
  let top: any = null;
  if (cpm && cpm.usage) {
    for (const r of resources) {
      const arr = cpm.usage[r.id];
      if (!arr) continue;
      let maxU = 0;
      for (let i = 0; i < arr.length; i++) if (arr[i] > maxU) maxU = arr[i];
      const cap = Number(r.cap || 1);
      if (!top || maxU / Math.max(1, cap) > top.ratio) {
        top = { resId: r.id, peak: maxU, cap, ratio: maxU / Math.max(1, cap) };
      }
    }
  }
  return {
    text: top ? `${top.peak}/${top.cap} (OK)` : '0/0 (OK)',
    overloads: 0,
    worst: top,
  };
}

function dailyActivityRate(project?: any, act?: any) {
  const resources = (project && project.resources) || [];
  let resDaily = 0;
  for (const [resId, units] of Object.entries(act.req || {})) {
    const r = resources.find((x?: any) => x.id === resId);
    resDaily += Number(units || 0) * Number((r && r.rate) || 1200);
  }
  if (resDaily > 0) return resDaily;
  const dur = Math.max(1, Number(act.dur || 1));
  const actCost = Number(act.cost || 0);
  return actCost > 0 ? Math.round(actCost / dur) : 2500;
}

function ensureCalendar(project?: any, calKey?: any) {
  if (!project.calendars) project.calendars = {};
  if (project.calendars[calKey]) return;
  const h = project.horizon || 360;
  const baseCal = project.calendars[project.defaultCal || 'wd5'] || Object.values(project.calendars)[0];
  const day0 = baseCal && Number.isFinite(baseCal.day0) ? baseCal.day0 : 0;
  if (calKey === 'wd6') {
    project.calendars.wd6 = makeCalendar('wd6', '6-Day Site Overtime (Mon-Sat)', [1, 1, 1, 1, 1, 1, 0], day0, h);
  } else if (calKey === 'all7') {
    project.calendars.all7 = makeCalendar('all7', '24/7 Continuous Shift', [1, 1, 1, 1, 1, 1, 1], day0, h);
  }
}

export function pickDefaultTargetActivity(project?: any, cpm?: any) {
  const acts = (project && project.activities) || [];
  if (!acts.length) return null;
  const incomplete = acts.filter((a?: any) => !a.milestone && Number(a.dur || 0) >= 2 && Number(a.pct || 0) < 100 && a.status !== 'Complete');
  const pool = incomplete.length ? incomplete : acts.filter((a?: any) => !a.milestone && Number(a.dur || 0) > 0);
  if (!pool.length) return acts[0];
  return [...pool].sort((a?: any, b?: any) => {
    const tfA = cpm && cpm.TF && a.id in cpm.TF ? cpm.TF[a.id] : 999;
    const tfB = cpm && cpm.TF && b.id in cpm.TF ? cpm.TF[b.id] : 999;
    if (tfA !== tfB) return tfA - tfB;
    return Number(b.dur || 0) - Number(a.dur || 0);
  })[0];
}

export function runRecoveryLab(project?: any, baseCpm?: any, schedule?: any, opts: any = {}) {
  if (!project || !(project.activities || []).length) {
    return { ok: false, error: 'No project loaded' };
  }
  const cpm0 = baseCpm && baseCpm.ok ? baseCpm : solveSimpleCpm(project, schedule);
  if (!cpm0 || !cpm0.ok) {
    return { ok: false, error: (cpm0 && cpm0.error) || 'Baseline CPM failed' };
  }

  const startISO = opts.startISO || '2026-06-15';
  const levers = opts.levers || {};
  const clone = cloneProject(project);
  const target = clone.activities.find((a?: any) => a.id === opts.targetId) || pickDefaultTargetActivity(clone, cpm0);
  if (!target) return { ok: false, error: 'No target activity found' };

  const affected: any[] = [];
  const leverNotes: any[] = [];
  let costDelta = 0;

  // Lever 1: Crash duration (overtime / extra shift on target activity)
  if (levers.crash) {
    const requestedCut = Math.max(1, Math.round(Number(opts.crashDays || Math.min(5, Math.max(1, Math.floor((target.dur || 1) * 0.3))))));
    const currentDur = Math.max(1, Number(target.dur || 1));
    const cut = Math.min(requestedCut, Math.max(0, currentDur - 1));
    if (cut > 0) {
      target.dur = currentDur - cut;
      if (target.remain != null) target.remain = Math.max(1, Number(target.remain) - cut);
      const otCost = Math.round(cut * dailyActivityRate(clone, target) * 0.35);
      costDelta += otCost;
      target.cost = Number(target.cost || 0) + otCost;
      affected.push({ id: target.id, change: `Crash -${cut}d (${currentDur}d → ${target.dur}d)`, costDelta: otCost });
      leverNotes.push({ id: 'crash', applied: true, detail: `-${cut}d on ${target.id}` });
    }
  }

  // Lever 2: Fast-track overlap (convert FS link to SS + overlap lag on a critical successor or predecessor)
  if (levers.fastTrack) {
    let linked = false;
    // Prefer a critical/near-critical successor that has an FS link from target
    const succCandidates = clone.activities
      .filter((a?: any) => (a.preds || []).some((pr?: any) => pr.id === target.id && (!pr.type || pr.type === 'FS')))
      .sort((a?: any, b?: any) => ((cpm0.TF && cpm0.TF[a.id]) ?? 999) - ((cpm0.TF && cpm0.TF[b.id]) ?? 999));

    if (succCandidates.length > 0) {
      const succ = succCandidates[0];
      const link = succ.preds.find((pr?: any) => pr.id === target.id && (!pr.type || pr.type === 'FS'));
      const lag = Math.max(1, Math.min(Number(target.dur || 2) - 1, Math.round(Number(opts.overlapLag || Math.floor(Number(target.dur || 4) * 0.4)))));
      link.type = 'SS';
      link.lag = lag;
      affected.push({ id: succ.id, change: `Fast-track ${target.id} → ${succ.id} (FS → SS+${lag}d)`, costDelta: 0 });
      leverNotes.push({ id: 'fastTrack', applied: true, detail: `${succ.id} SS+${lag}d on ${target.id}` });
      linked = true;
    } else {
      // Fallback: convert target's own driving FS predecessor to SS + lag
      const fsPred = (target.preds || []).find((pr?: any) => !pr.type || pr.type === 'FS');
      if (fsPred) {
        const predAct = clone.activities.find((a?: any) => a.id === fsPred.id);
        const pDur = Number((predAct && predAct.dur) || 4);
        const lag = Math.max(1, Math.min(Math.max(1, pDur - 1), Math.floor(pDur * 0.4)));
        fsPred.type = 'SS';
        fsPred.lag = lag;
        affected.push({ id: target.id, change: `Fast-track ${fsPred.id} → ${target.id} (FS → SS+${lag}d)`, costDelta: 0 });
        leverNotes.push({ id: 'fastTrack', applied: true, detail: `${target.id} SS+${lag}d on ${fsPred.id}` });
        linked = true;
      }
    }
    if (!linked) {
      leverNotes.push({ id: 'fastTrack', applied: false, detail: 'No FS link available to overlap' });
    }
  }

  // Lever 3: Calendar shift (wd5 → wd6 or all7 on target activity and critical same-WBS tasks)
  if (levers.calendarShift) {
    const nextCal = opts.shiftCalendar === 'all7' ? 'all7' : 'wd6';
    ensureCalendar(clone, nextCal);
    const shifted: any[] = [];
    for (const a of clone.activities) {
      const sameScope = a.id === target.id || (a.wbs && a.wbs === target.wbs && ((cpm0.TF && cpm0.TF[a.id]) ?? 99) <= 5);
      if (!sameScope || a.milestone || a.cal === nextCal || a.cal === 'all7') continue;
      a.cal = nextCal;
      shifted.push(a.id);
      const shiftPremium = Math.round(Number(a.dur || 0) * dailyActivityRate(clone, a) * (nextCal === 'all7' ? 0.25 : 0.14));
      costDelta += shiftPremium;
      a.cost = Number(a.cost || 0) + shiftPremium;
    }
    if (shifted.length) {
      affected.push({ id: target.id, change: `Calendar → ${nextCal} (${shifted.length} act${shifted.length > 1 ? 's' : ''})`, costDelta });
      leverNotes.push({ id: 'calendarShift', applied: true, detail: `${shifted.length} act(s) → ${nextCal}` });
    } else {
      leverNotes.push({ id: 'calendarShift', applied: false, detail: `Already on ${target.cal}` });
    }
  }

  let nextCpm = solveSimpleCpm(clone, schedule);
  if (!nextCpm || !nextCpm.ok) {
    return { ok: false, error: (nextCpm && nextCpm.error) || 'Recovery scenario created an invalid schedule or cycle' };
  }

  // Lever 4: Resolve crew bottleneck via real leveling engine
  if (levers.levelCrew) {
    let leveled: any = null;
    try {
      if (schedule && typeof schedule.level === 'function') {
        leveled = schedule.level(clone);
      } else {
        const order = makeOrder(clone, 'LST');
        leveled = airl(clone, order);
      }
    } catch {
      leveled = null;
    }
    if (leveled && leveled.ok) {
      nextCpm = leveled;
      affected.push({ id: 'CREW', change: `Levelled crew bottlenecks (${(leveled.overloads || []).length} overloads left)`, costDelta: 0 });
      leverNotes.push({ id: 'levelCrew', applied: true, detail: `${(leveled.overloads || []).length} overloads` });
    } else {
      leverNotes.push({ id: 'levelCrew', applied: false, detail: 'Leveler skipped (demand > capacity)' });
    }
  }

  const finishBefore = finishDayOf(cpm0.makespan);
  const finishAfter = finishDayOf(nextCpm.makespan);
  const daysSaved = Math.round(finishBefore - finishAfter);
  const peakBefore = peakSummary(project, cpm0);
  const peakAfter = peakSummary(clone, nextCpm);

  const critBefore = cpm0.critical instanceof Set ? [...cpm0.critical] : [];
  const critAfter = nextCpm.critical instanceof Set ? [...nextCpm.critical] : [];
  const newCriticalIds = critAfter.filter((id?: any) => !critBefore.includes(id));

  // Milestone deltas
  const milestones = clone.activities
    .filter((a?: any) => a.milestone || Number(a.dur || 0) === 0)
    .map((m?: any) => {
      const pre = cpm0.F && m.id in cpm0.F ? cpm0.F[m.id] : 0;
      const post = nextCpm.F && m.id in nextCpm.F ? nextCpm.F[m.id] : pre;
      return {
        id: m.id,
        name: m.name || m.id,
        preISO: fmtDayISO(startISO, pre),
        postISO: fmtDayISO(startISO, post),
        deltaDays: Math.round(post - pre),
      };
    });

  return {
    ok: true,
    targetId: target.id,
    targetName: target.name || target.id,
    finishBefore,
    finishAfter,
    finishBeforeISO: fmtDayISO(startISO, finishBefore),
    finishAfterISO: fmtDayISO(startISO, finishAfter),
    daysSaved,
    costDelta,
    peakBefore: peakBefore.text,
    peakAfter: peakAfter.text,
    overloadsBefore: peakBefore.overloads,
    overloadsAfter: peakAfter.overloads,
    newCriticalIds,
    milestones,
    affected,
    leverNotes,
    engine: engineApi.lastEngine || 'cpm',
    nextProject: clone,
    nextCpm,
  };
}

export function runSimpleTia(project?: any, baseCpm?: any, schedule?: any, event: any = {}, startISO = '2026-06-15') {
  if (!project || !(project.activities || []).length) {
    return { ok: false, error: 'No project loaded' };
  }
  const cpm0 = baseCpm && baseCpm.ok ? baseCpm : solveSimpleCpm(project, schedule);
  if (!cpm0 || !cpm0.ok) {
    return { ok: false, error: (cpm0 && cpm0.error) || 'Baseline CPM failed' };
  }

  const rawId = String(event.id || 'VO-01').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'VO-01';
  const evName = String(event.name || 'Change Order / Delay Event').trim();
  const evDur = Math.max(1, Math.round(Number(event.dur || 10)));
  const linkType = ['FS', 'SS', 'FF', 'SF'].includes(event.type) ? event.type : 'FS';
  const lag = Math.round(Number(event.lag || 0));
  const linkToIds = Array.isArray(event.linkToIds) && event.linkToIds.length
    ? [...new Set(event.linkToIds.map(String))]
    : (() => {
        const t = pickDefaultTargetActivity(project, cpm0);
        return t ? [t.id] : [];
      })();

  if (!linkToIds.length) {
    return { ok: false, error: 'Select at least one impacted activity' };
  }

  const clone = cloneProject(project);
  // Ensure unique fragnet ID if already present
  let fragId = rawId;
  let suffix = 1;
  while (clone.activities.some((a?: any) => a.id === fragId)) {
    fragId = `${rawId}-${suffix++}`;
  }

  // Anchor the delay fragnet at the earliest impacted activity's pre-event start (or Data Date if explicit startDay omitted)
  const validTargets = linkToIds
    .map((id?: any) => clone.activities.find((a?: any) => a.id === id))
    .filter(Boolean);
  if (!validTargets.length) {
    return { ok: false, error: 'Selected impacted activities not found in schedule' };
  }

  const earliestTargetStart = Math.min(...validTargets.map((a?: any) => (cpm0.S && a.id in cpm0.S ? cpm0.S[a.id] : (clone.dataDate || 0))));
  const anchorStart = event.startDay != null && Number.isFinite(Number(event.startDay))
    ? Math.max(0, Math.round(Number(event.startDay)))
    : Math.max(Number(clone.dataDate || 0), earliestTargetStart);

  const fragCal = validTargets[0].cal || clone.defaultCal || 'wd5';
  const fragnetAct = {
    id: fragId,
    name: evName,
    wbs: 'Change Order / TIA',
    dur: evDur,
    cal: fragCal,
    pct: 0,
    milestone: false,
    preds: [],
    req: {},
    cstr: { type: 'SNET', day: anchorStart },
    tiaEvent: true,
  };
  clone.activities.push(fragnetAct);

  for (const tgt of validTargets) {
    if (!Array.isArray(tgt.preds)) tgt.preds = [];
    tgt.preds.push({ id: fragId, type: linkType, lag });
  }

  const nextCpm = solveSimpleCpm(clone, schedule);
  if (!nextCpm || !nextCpm.ok) {
    return { ok: false, error: (nextCpm && nextCpm.error) || 'Delay fragnet created a schedule cycle' };
  }

  const finishBefore = finishDayOf(cpm0.makespan);
  const finishAfter = finishDayOf(nextCpm.makespan);
  const deltaDays = Math.round(finishAfter - finishBefore);

  const critBefore = cpm0.critical instanceof Set ? cpm0.critical : new Set<any>();
  const critAfter = nextCpm.critical instanceof Set ? nextCpm.critical : new Set<any>();
  const newCriticalIds = [...critAfter].filter((id?: any) => !critBefore.has(id) && id !== fragId);

  const milestonesMoved = clone.activities
    .filter((a?: any) => a.milestone || Number(a.dur || 0) === 0)
    .map((m?: any) => {
      const pre = cpm0.F && m.id in cpm0.F ? cpm0.F[m.id] : 0;
      const post = nextCpm.F && m.id in nextCpm.F ? nextCpm.F[m.id] : pre;
      const pushDays = Math.round(post - pre);
      return {
        id: m.id,
        name: m.name || m.id,
        blDay: m.blFinish != null ? m.blFinish : null,
        blISO: m.blFinish != null ? fmtDayISO(startISO, m.blFinish) : '—',
        preDay: pre,
        preISO: fmtDayISO(startISO, pre),
        postDay: post,
        postISO: fmtDayISO(startISO, post),
        pushDays,
      };
    });

  return {
    ok: true,
    fragId,
    eventName: evName,
    eventDur: evDur,
    linkType,
    lag,
    anchorStart,
    anchorStartISO: fmtDayISO(startISO, anchorStart),
    linkedToIds: validTargets.map((a?: any) => a.id),
    finishBefore,
    finishAfter,
    finishBeforeISO: fmtDayISO(startISO, finishBefore),
    finishAfterISO: fmtDayISO(startISO, finishAfter),
    deltaDays,
    milestonesMoved,
    newCriticalIds,
    engine: engineApi.lastEngine || 'cpm',
    nextProject: clone,
    nextCpm,
  };
}

export function tiaToTsv(tia?: any, project?: any) {
  if (!tia || !tia.ok) return '';
  const lines = [
    ['Project', (project && project.name) || 'Schedule'].join('\t'),
    ['Event', `${tia.fragId} · ${tia.eventName} (+${tia.eventDur}d, ${tia.linkType}${tia.lag ? (tia.lag > 0 ? '+' : '') + tia.lag + 'd' : ''})`].join('\t'),
    ['Linked To', (tia.linkedToIds || []).join(', ')].join('\t'),
    ['Project Finish', `${tia.finishBeforeISO} -> ${tia.finishAfterISO} (${tia.deltaDays >= 0 ? '+' : ''}${tia.deltaDays}d)`].join('\t'),
    '',
    ['Milestone', 'Description', 'Baseline', 'Pre-Event', 'Post-Event', 'Impact (d)'].join('\t'),
  ];
  for (const m of tia.milestonesMoved || []) {
    lines.push([m.id, m.name, m.blISO, m.preISO, m.postISO, `${m.pushDays >= 0 ? '+' : ''}${m.pushDays}d`].join('\t'));
  }
  return lines.join('\n');
}

export function buildTiaSummaryHtml(project?: any, tia?: any, startISO = '2026-06-15') {
  if (!tia || !tia.ok) return '';
  const pName = (project && project.name) || 'Schedule';
  const ddISO = fmtDayISO(startISO, (project && project.dataDate) || 0);
  const rows = (tia.milestonesMoved || []).map((m?: any) =>
    `<tr><td><b>${esc(m.id)}</b></td><td>${esc(m.name)}</td><td>${esc(m.blISO)}</td><td>${esc(m.preISO)}</td><td><b>${esc(m.postISO)}</b></td><td><b>${m.pushDays >= 0 ? '+' : ''}${m.pushDays}d</b></td></tr>`
  ).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(tia.fragId)} — Delay Impact Summary</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#171717;margin:28px;line-height:1.45}h1{margin:0 0 6px;font-size:20px}.meta{color:#4b5563;font-size:12px;margin-bottom:16px}.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:18px}.kpi{border:1px solid #d1d5db;border-radius:6px;padding:10px}.kpi span{display:block;font-size:11px;color:#4b5563;text-transform:uppercase}.kpi b{font-size:16px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}th{background:#f3f4f6}@media print{body{margin:12mm}}</style>
</head><body>
<h1>${esc(pName)} — Change Order / Delay Impact Summary (${esc(tia.fragId)})</h1>
<div class="meta">Data Date: <b>${esc(ddISO)}</b> · Engine: <b>${esc(tia.engine)}</b> · Linked to: <b>${esc(tia.linkedToIds.join(', '))}</b> (${esc(tia.linkType)}${tia.lag ? (tia.lag > 0 ? '+' : '') + tia.lag + 'd' : ''})</div>
<div class="kpis">
  <div class="kpi"><span>Delay / Change Event</span><b>${esc(tia.fragId)} (+${tia.eventDur}d)</b><div>${esc(tia.eventName)}</div></div>
  <div class="kpi"><span>Pre-Event Finish</span><b>${esc(tia.finishBeforeISO)}</b><div>Anchor Start: ${esc(tia.anchorStartISO)}</div></div>
  <div class="kpi"><span>Post-Event Finish</span><b>${esc(tia.finishAfterISO)}</b><div>Net Impact: <b>${tia.deltaDays >= 0 ? '+' : ''}${tia.deltaDays}d</b></div></div>
</div>
<h2>Milestone Impact Table</h2>
<table><thead><tr><th>Milestone</th><th>Description</th><th>Baseline</th><th>Pre-Event</th><th>Post-Event</th><th>Impact</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No 0-day milestones in schedule.</td></tr>'}</tbody></table>
</body></html>`;
}
