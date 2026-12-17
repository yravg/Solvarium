// Pure core for F218 Weekly Site Progress Update & 2W/3W/6W Field Look-Ahead (SMW44..SMW50).
import { isoAddDays } from '../../util/dates.js';
import { finishDayOf } from '../../util/finishDay.js';
import { engineApi } from '../../engine/engineApi.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function fmtDayISO(startISO, day) {
  if (day == null || !Number.isFinite(day)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(day)); } catch { return 'Day ' + Math.round(day); }
}

export function isoToDayIndex(startISO, targetISO) {
  if (!startISO || !targetISO) return null;
  const a = Date.parse(String(startISO).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(targetISO).slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}

export function cloneProject(p) {
  if (!p) return null;
  return {
    ...p,
    calendars: Object.fromEntries(Object.entries(p.calendars || {}).map(([k, c]) => [k, { ...c }])),
    resources: (p.resources || []).map((r) => ({ ...r })),
    activities: (p.activities || []).map((a) => ({
      ...a,
      preds: (a.preds || []).map((x) => ({ ...x })),
      req: { ...(a.req || {}) },
      ...(a.cstr ? { cstr: { ...a.cstr } } : {}),
      ...(a.cstr2 ? { cstr2: { ...a.cstr2 } } : {}),
    })),
  };
}

export function solveSimpleCpm(project, schedule) {
  if (!project || !(project.activities || []).length) {
    return { ok: false, S: {}, F: {}, TF: {}, makespan: 0, overloads: [], error: 'Empty project' };
  }
  if (schedule && typeof schedule.cpm === 'function') return schedule.cpm(project);
  return engineApi.cpm(project);
}

export function detectOutOfSequence(project) {
  const acts = (project && project.activities) || [];
  const byId = new Map(acts.map((a) => [a.id, a]));
  const alerts = [];
  for (const a of acts) {
    const pct = Number(a.pct || 0);
    const started = pct > 0 || a.status === 'Active' || a.status === 'Complete';
    if (!started) continue;
    for (const pr of a.preds || []) {
      const pred = byId.get(pr.id);
      if (!pred) continue;
      const pPct = Number(pred.pct || 0);
      const pComplete = pPct >= 100 || pred.status === 'Complete';
      const pStarted = pPct > 0 || pred.status === 'Active' || pComplete;
      const linkType = pr.type || 'FS';
      if (linkType === 'FS' && !pComplete) {
        alerts.push({
          id: a.id,
          name: a.name || a.id,
          pct,
          predId: pred.id,
          predName: pred.name || pred.id,
          predPct: pPct,
          linkType,
        });
      } else if (linkType === 'SS' && !pStarted) {
        alerts.push({
          id: a.id,
          name: a.name || a.id,
          pct,
          predId: pred.id,
          predName: pred.name || pred.id,
          predPct: pPct,
          linkType,
        });
      }
    }
  }
  return alerts;
}

export function buildPeriodUpdateQueue(project, cpm, nextDD, startISO = '2026-06-15') {
  const acts = (project && project.activities) || [];
  const dd = Number.isFinite(nextDD) ? Math.max(0, Math.round(nextDD)) : (Number.isFinite(project && project.dataDate) ? project.dataDate : 0);
  const oosMap = new Map();
  for (const al of detectOutOfSequence(project)) {
    if (!oosMap.has(al.id)) oosMap.set(al.id, al);
  }

  const rows = [];
  for (const a of acts) {
    const pct = Math.max(0, Math.min(100, Number(a.pct || 0)));
    const isComplete = pct >= 100 || a.status === 'Complete';
    const s = cpm && cpm.S && a.id in cpm.S ? cpm.S[a.id] : 0;
    const f = cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : s + (a.dur || 0);
    const tf = cpm && cpm.TF && a.id in cpm.TF ? cpm.TF[a.id] : 0;

    // Include active (in-progress) tasks, or tasks scheduled to start/finish on or before nextDD.
    const isActive = !isComplete && (pct > 0 || a.status === 'Active');
    const isDue = !isComplete && s <= dd;
    if (!isActive && !isDue) continue;

    const dur = Math.max(0, Number(a.dur || 0));
    const remDur = a.remain != null && Number.isFinite(Number(a.remain))
      ? Math.max(0, Math.round(Number(a.remain)))
      : Math.max(0, Math.round(dur * (1 - pct / 100)));
    const blVar = a.blFinish != null ? Math.round(f - a.blFinish) : 0;
    const oos = oosMap.get(a.id) || null;
    const expectedPct = dur <= 0 ? (dd >= s ? 100 : 0) : Math.max(0, Math.min(100, Math.round(((dd - s) / Math.max(1, f - s)) * 100)));

    let statusLabel = 'On Track';
    let tone = 'ok';
    if (oos) {
      statusLabel = 'Out-of-Sequence';
      tone = 'bad';
    } else if (pct === 0 && s <= dd) {
      statusLabel = 'Due Start';
      tone = 'warn';
    } else if (blVar > 0 || pct + 10 < expectedPct) {
      statusLabel = 'Behind';
      tone = 'bad';
    }

    const actStartDay = a.actStart != null ? a.actStart : (pct > 0 ? s : null);
    const actFinishDay = a.actFinish != null ? a.actFinish : (isComplete ? f : null);

    rows.push({
      id: a.id,
      name: a.name || a.id,
      wbs: a.wbs || 'General',
      dur,
      remDur,
      pct,
      status: a.status || (isComplete ? 'Complete' : pct > 0 ? 'Active' : 'NotStart'),
      statusLabel,
      tone,
      outOfSequence: oos,
      actStartDay,
      actStartISO: actStartDay != null ? fmtDayISO(startISO, actStartDay) : '—',
      actFinishDay,
      actFinishISO: actFinishDay != null ? fmtDayISO(startISO, actFinishDay) : '—',
      earlyStart: s,
      earlyFinish: f,
      tf,
      blVar,
      critical: tf <= 0,
      nearCritical: tf > 0 && tf <= 5,
    });
  }

  return rows.sort((a, b) => (a.tf - b.tf) || (a.earlyStart - b.earlyStart) || a.id.localeCompare(b.id));
}

export function buildMarkOnTrackEdits(project, cpm, nextDD) {
  const queue = buildPeriodUpdateQueue(project, cpm, nextDD);
  const edits = {};
  const dd = Math.max(0, Math.round(Number(nextDD || 0)));
  for (const row of queue) {
    if (row.outOfSequence) continue; // never auto-advance out-of-sequence rows
    const span = Math.max(1, row.earlyFinish - row.earlyStart);
    if (dd >= row.earlyFinish) {
      edits[row.id] = {
        pct: 100,
        remDur: 0,
        status: 'Complete',
        actStart: row.actStartDay != null ? row.actStartDay : row.earlyStart,
        actFinish: dd,
      };
    } else if (dd > row.earlyStart) {
      const targetPct = Math.max(row.pct, Math.min(95, Math.round(((dd - row.earlyStart) / span) * 100)));
      const targetRem = Math.max(1, Math.round(row.dur * (1 - targetPct / 100)));
      edits[row.id] = {
        pct: targetPct,
        remDur: targetRem,
        status: 'Active',
        actStart: row.actStartDay != null ? row.actStartDay : row.earlyStart,
        actFinish: null,
      };
    }
  }
  return edits;
}

export function applyProgressUpdates(project, edits = {}, nextDD) {
  const next = cloneProject(project);
  if (!next) return null;
  const dd = Number.isFinite(nextDD) ? Math.max(0, Math.round(nextDD)) : (next.dataDate || 0);
  next.dataDate = dd;

  for (const a of next.activities) {
    const ed = edits[a.id];
    if (!ed) continue;
    const origDur = Math.max(0, Number(a.dur || 0));
    let pct = ed.pct != null && Number.isFinite(Number(ed.pct)) ? Math.max(0, Math.min(100, Math.round(Number(ed.pct)))) : Number(a.pct || 0);
    let remDur = ed.remDur != null && Number.isFinite(Number(ed.remDur)) ? Math.max(0, Math.round(Number(ed.remDur))) : null;

    if (remDur != null && ed.pct == null && origDur > 0) {
      pct = remDur === 0 ? 100 : Math.max(1, Math.min(99, Math.round((1 - remDur / Math.max(origDur, remDur)) * 100)));
    } else if (ed.pct != null && ed.remDur == null && origDur > 0) {
      remDur = pct >= 100 ? 0 : Math.max(1, Math.round(origDur * (1 - pct / 100)));
    }

    a.pct = pct;
    if (pct >= 100 || (remDur === 0 && origDur > 0)) {
      a.pct = 100;
      a.status = 'Complete';
      a.remain = 0;
      a.actStart = ed.actStart != null ? ed.actStart : (a.actStart != null ? a.actStart : Math.max(0, dd - origDur));
      a.actFinish = ed.actFinish != null ? ed.actFinish : dd;
    } else if (pct > 0 || ed.status === 'Active' || (remDur != null && remDur !== origDur)) {
      a.status = 'Active';
      const rVal = remDur != null ? remDur : Math.max(1, Math.round(origDur * (1 - pct / 100)));
      a.remain = rVal;
      // Keep dur >= remain so plain CPM and P6 progress CPM remain consistent.
      if (rVal > origDur) a.dur = rVal;
      a.actStart = ed.actStart != null ? ed.actStart : (a.actStart != null ? a.actStart : Math.max(0, dd - Math.max(1, origDur - rVal)));
      delete a.actFinish;
    } else {
      a.status = 'NotStart';
      delete a.remain;
      delete a.actStart;
      delete a.actFinish;
    }
  }
  return next;
}

export function computeSlipDrivers(project, baseCpm, nextCpm, startISO = '2026-06-15') {
  const acts = (project && project.activities) || [];
  const byId = new Map(acts.map((a) => [a.id, a]));
  const cpm = nextCpm && nextCpm.ok ? nextCpm : baseCpm;

  const finishBefore = baseCpm && baseCpm.ok ? finishDayOf(baseCpm.makespan) : 0;
  const finishAfter = cpm && cpm.ok ? finishDayOf(cpm.makespan) : finishBefore;
  const finishDelta = Math.round(finishAfter - finishBefore);

  let blFinishDay = null;
  for (const a of acts) {
    if (a.blFinish != null) blFinishDay = blFinishDay == null ? a.blFinish : Math.max(blFinishDay, a.blFinish);
  }
  const blVariance = blFinishDay != null && cpm && cpm.ok ? Math.round(finishAfter - blFinishDay) : 0;

  const drivers = [];
  for (const a of acts) {
    if (!cpm || !cpm.ok || !(a.id in cpm.F)) continue;
    const tf = cpm.TF ? cpm.TF[a.id] : 0;
    const f = cpm.F[a.id];
    const s = cpm.S[a.id];
    const prevF = baseCpm && baseCpm.F && a.id in baseCpm.F ? baseCpm.F[a.id] : f;
    const blVar = a.blFinish != null ? Math.round(f - a.blFinish) : Math.round(f - prevF);
    const periodDelta = Math.round(f - prevF);
    if (tf > 5 || (blVar <= 0 && periodDelta <= 0)) continue;

    // Identify driving predecessor (lowest TF and closest EF to this task's ES).
    let driverPred = null;
    for (const pr of a.preds || []) {
      const pa = byId.get(pr.id);
      if (!pa || !(pa.id in cpm.F)) continue;
      const pTf = cpm.TF ? cpm.TF[pa.id] : 999;
      const pF = cpm.F[pa.id];
      const gap = Math.abs(s - pF);
      if (!driverPred || pTf < driverPred.tf || (pTf === driverPred.tf && gap < driverPred.gap)) {
        const pBlVar = pa.blFinish != null ? Math.round(pF - pa.blFinish) : 0;
        driverPred = { id: pa.id, name: pa.name || pa.id, tf: pTf, gap, blVar: pBlVar };
      }
    }

    drivers.push({
      id: a.id,
      name: a.name || a.id,
      wbs: a.wbs || 'General',
      tf,
      blVar,
      periodDelta,
      forecastFinishISO: fmtDayISO(startISO, f),
      critical: tf <= 0,
      driverPred,
    });
  }

  drivers.sort((a, b) => (a.tf - b.tf) || (b.blVar - a.blVar) || a.id.localeCompare(b.id));

  return {
    finishBefore,
    finishAfter,
    finishBeforeISO: fmtDayISO(startISO, finishBefore),
    finishAfterISO: fmtDayISO(startISO, finishAfter),
    finishDelta,
    blFinishDay,
    blFinishISO: blFinishDay != null ? fmtDayISO(startISO, blFinishDay) : '—',
    blVariance,
    slippedCount: drivers.length,
    drivers,
  };
}

export function buildFieldLookahead(project, cpm, startISO = '2026-06-15', horizonDays = 21, groupBy = 'crew') {
  const acts = (project && project.activities) || [];
  const dd = Number.isFinite(project && project.dataDate) ? project.dataDate : 0;
  const h = Number(horizonDays) > 0 ? Math.round(Number(horizonDays)) : 21;
  const end = dd + h;

  const rows = acts
    .filter((a) => {
      if (Number(a.pct || 0) >= 100 || a.status === 'Complete') return false;
      const s = cpm && cpm.S && a.id in cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : s + (a.dur || 0);
      return s <= end && f >= dd;
    })
    .map((a) => {
      const s = cpm && cpm.S && a.id in cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : s + (a.dur || 0);
      const tf = cpm && cpm.TF && a.id in cpm.TF ? cpm.TF[a.id] : 0;
      const pct = Math.max(0, Math.min(100, Number(a.pct || 0)));
      const resKeys = Object.keys(a.req || {});
      const crew = resKeys.length ? resKeys.join(', ') : 'Unassigned';
      const wbs = a.wbs || 'General';
      const wkOffset = Math.max(1, Math.ceil(Math.max(1, s - dd + 1) / 7));
      const readiness = pct > 0 ? `In Progress (${pct}%)` : s <= dd ? 'Ready / Due Now' : `Starting Wk ${wkOffset}`;

      return {
        id: a.id,
        name: a.name || a.id,
        wbs,
        crew,
        group: groupBy === 'wbs' ? wbs : crew,
        dur: Number(a.dur || 0),
        remDur: a.remain != null ? Number(a.remain) : Math.max(0, Math.round(Number(a.dur || 0) * (1 - pct / 100))),
        pct,
        startDay: s,
        finishDay: f,
        startISO: fmtDayISO(startISO, s),
        finishISO: fmtDayISO(startISO, f),
        tf,
        critical: tf <= 0,
        readiness,
      };
    })
    .sort((a, b) => a.group.localeCompare(b.group) || (a.startDay - b.startDay) || a.id.localeCompare(b.id));

  const groupsMap = new Map();
  for (const r of rows) {
    if (!groupsMap.has(r.group)) groupsMap.set(r.group, []);
    groupsMap.get(r.group).push(r);
  }
  const groups = [...groupsMap.entries()].map(([name, items]) => ({ name, items }));
  return { horizonDays: h, weeks: Math.round(h / 7), groupBy, dd, ddISO: fmtDayISO(startISO, dd), rows, groups };
}

export function lookaheadToTsv(rows) {
  const header = ['ID', 'Activity', 'Phase / WBS', 'Crew / Trade', 'Start', 'Finish', 'Rem Dur', 'Total Float', 'Readiness'];
  const lines = [header.join('\t')];
  for (const r of rows || []) {
    lines.push([
      r.id,
      String(r.name || '').replace(/[\t\r\n]+/g, ' '),
      String(r.wbs || '').replace(/[\t\r\n]+/g, ' '),
      String(r.crew || '').replace(/[\t\r\n]+/g, ' '),
      r.startISO,
      r.finishISO,
      `${r.remDur}d`,
      `${r.tf}d`,
      r.readiness,
    ].join('\t'));
  }
  return lines.join('\n');
}

export function buildLookaheadPrintHtml(project, lookahead, startISO = '2026-06-15') {
  const title = `${project && project.name ? project.name : 'Schedule'} — ${lookahead.weeks}-Week Field Look-Ahead`;
  const rowsHtml = (lookahead.rows || []).map((r) =>
    `<tr><td><b>${esc(r.id)}</b></td><td>${esc(r.name)}</td><td>${esc(r.crew)}</td><td>${esc(r.wbs)}</td><td>${esc(r.startISO)}</td><td>${esc(r.finishISO)}</td><td>${r.tf}d</td><td>${esc(r.readiness)}</td></tr>`
  ).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#171717;margin:24px;line-height:1.4}h1{margin:0 0 6px;font-size:20px}.meta{font-size:12px;color:#4b5563;margin-bottom:14px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}th{background:#f3f4f6}@media print{body{margin:10mm}}</style>
</head><body><h1>${esc(title)}</h1>
<div class="meta">Data Date: <b>${esc(lookahead.ddISO || fmtDayISO(startISO, lookahead.dd))}</b> · Horizon: ${lookahead.horizonDays} days · Grouped by: ${esc(lookahead.groupBy === 'wbs' ? 'Phase / WBS' : 'Crew / Trade')} · ${lookahead.rows.length} activities</div>
<table><thead><tr><th>ID</th><th>Activity</th><th>Crew / Trade</th><th>Phase / WBS</th><th>Start</th><th>Finish</th><th>Float</th><th>Readiness</th></tr></thead><tbody>${rowsHtml || '<tr><td colspan="8">No remaining activities in this window.</td></tr>'}</tbody></table></body></html>`;
}

export async function copyTextWithFallback(text) {
  const str = String(text || '');
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch {
      // Fall through to plain-HTTP textarea fallback.
    }
  }
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  ta.value = str;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  ta.style.top = '0';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}
