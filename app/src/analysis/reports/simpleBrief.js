import { finishDayOf } from '../../util/finishDay.js';
import { isoAddDays } from '../../util/dates.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtDay = (startISO, day) => {
  if (day == null || !Number.isFinite(day)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(day)); } catch { return 'Day ' + day; }
};

export function computeSimpleKpis(project, cpm, health = [], startISO = '2026-06-15') {
  const acts = (project && project.activities) || [];
  const total = acts.length;
  const crit = acts.filter(a => cpm && cpm.TF && cpm.TF[a.id] <= 0);
  const overloads = (cpm && cpm.overloads) || [];
  const dd = Number.isFinite(project && project.dataDate) ? project.dataDate : 0;
  const finishISO = cpm && cpm.ok ? fmtDay(startISO, finishDayOf(cpm.makespan)) : '—';
  const ddISO = fmtDay(startISO, dd);
  let blFinishDay = null;
  let bac = 0, ev = 0, pv = 0, ac = 0;
  for (const a of acts) {
    if (a.blFinish != null) blFinishDay = blFinishDay == null ? a.blFinish : Math.max(blFinishDay, a.blFinish);
    const c = Number(a.cost || 0);
    bac += c;
    const pct = Math.max(0, Math.min(100, Number(a.pct || 0))) / 100;
    ev += c * pct;
    ac += c * pct * 1.03;
    const s = cpm && cpm.S ? cpm.S[a.id] : 0;
    const f = cpm && cpm.F ? cpm.F[a.id] : 0;
    const planPct = f <= dd ? 1 : s >= dd ? 0 : (dd - s) / Math.max(1, f - s);
    pv += c * planPct;
  }
  const blFinishISO = blFinishDay != null ? fmtDay(startISO, blFinishDay) : '—';
  const varianceDays = blFinishDay != null && cpm && cpm.ok ? Math.round(finishDayOf(cpm.makespan) - blFinishDay) : null;
  const spi = pv > 0 ? +(ev / pv).toFixed(2) : null;
  const cpi = ac > 0 ? +(ev / ac).toFixed(2) : null;
  const scored = (health || []).filter(h => h.no != null);
  const dcmaPass = scored.filter(h => h.status === 'pass').length;
  const avgPct = total ? Math.round(acts.reduce((s, a) => s + Number(a.pct || 0), 0) / total) : 0;
  return {
    total, critical: crit.length, criticalList: crit, overloads: overloads.length,
    makespanWd: (cpm && (cpm.makespanWd ?? cpm.makespan)) || 0,
    finishISO, blFinishISO, varianceDays, dd, ddISO, bac, ev, pv, ac, spi, cpi,
    dcmaPass, dcmaTotal: scored.length || 14, avgPct,
  };
}

export function buildLookaheadRows(project, cpm, startISO = '2026-06-15', horizonDays = 21) {
  const acts = (project && project.activities) || [];
  const dd = Number.isFinite(project && project.dataDate) ? project.dataDate : 0;
  const end = dd + horizonDays;
  return acts
    .filter(a => {
      const s = cpm && cpm.S && a.id in cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : 0;
      return Number(a.pct || 0) < 100 && s <= end && f >= dd;
    })
    .map(a => {
      const s = cpm && cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F ? cpm.F[a.id] : 0;
      const tf = cpm && cpm.TF ? cpm.TF[a.id] : 0;
      return {
        id: a.id, name: a.name || a.id, wbs: a.wbs || 'General', dur: a.dur || 0,
        pct: Number(a.pct || 0), startISO: fmtDay(startISO, s), finishISO: fmtDay(startISO, f),
        tf, critical: tf <= 0, resources: Object.keys(a.req || {}).join(', ') || '—',
      };
    })
    .sort((a, b) => a.startISO.localeCompare(b.startISO) || a.id.localeCompare(b.id));
}

export function buildExecutiveBriefHtml(project, cpm, health = [], startISO = '2026-06-15') {
  const k = computeSimpleKpis(project, cpm, health, startISO);
  const la = buildLookaheadRows(project, cpm, startISO, 21).slice(0, 12);
  const critRows = k.criticalList.slice(0, 10).map(a =>
    `<tr><td>${esc(a.id)}</td><td>${esc(a.name)}</td><td>${a.dur || 0}d</td><td>${Number(a.pct || 0)}%</td><td>${fmtDay(startISO, cpm.F[a.id])}</td><td>${cpm.TF[a.id]}d</td></tr>`
  ).join('');
  const laRows = la.map(r =>
    `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${esc(r.wbs)}</td><td>${r.startISO}</td><td>${r.finishISO}</td><td>${esc(r.resources)}</td></tr>`
  ).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(project.name || 'Schedule')} — Executive Status Brief</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#171717;margin:28px;line-height:1.45}h1{margin:0 0 6px;font-size:22px}h2{margin:20px 0 8px;font-size:15px;border-bottom:1px solid #d1d5db;padding-bottom:4px}.meta{color:#4b5563;font-size:12.5px;margin-bottom:16px}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px}.kpi{border:1px solid #d1d5db;border-radius:6px;padding:10px}.kpi span{display:block;font-size:11px;color:#4b5563;text-transform:uppercase}.kpi b{font-size:18px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}th{background:#f3f4f6}@media print{body{margin:12mm}}</style>
</head><body>
<h1>${esc(project.name || 'Schedule')} — Executive Status Brief</h1>
<div class="meta">Data Date: <b>${k.ddISO}</b> · Generated from live Solvarium schedule (${k.total} activities)</div>
<div class="kpis">
  <div class="kpi"><span>Forecast Finish</span><b>${k.finishISO}</b><div>${k.varianceDays != null ? (k.varianceDays > 0 ? '+' : '') + k.varianceDays + 'd vs BL (' + k.blFinishISO + ')' : k.makespanWd + ' wd'}</div></div>
  <div class="kpi"><span>Critical Path</span><b>${k.critical} / ${k.total}</b><div>${Math.round((k.critical / Math.max(1, k.total)) * 100)}% critical</div></div>
  <div class="kpi"><span>Resource Overloads</span><b>${k.overloads}</b><div>${k.overloads ? 'Leveling recommended' : 'No conflicts'}</div></div>
  <div class="kpi"><span>DCMA-14 / EV</span><b>${k.dcmaPass}/${k.dcmaTotal}</b><div>${k.spi != null ? 'SPI ' + k.spi + ' · CPI ' + k.cpi : k.avgPct + '% avg progress'}</div></div>
</div>
<h2>Top Critical Path Drivers</h2>
<table><thead><tr><th>ID</th><th>Activity</th><th>Dur</th><th>%</th><th>Forecast Finish</th><th>TF</th></tr></thead><tbody>${critRows || '<tr><td colspan="6">None</td></tr>'}</tbody></table>
<h2>3-Week Lookahead (Next 21 Days)</h2>
<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th>Start</th><th>Finish</th><th>Resources</th></tr></thead><tbody>${laRows || '<tr><td colspan="6">No upcoming activities in window</td></tr>'}</tbody></table>
</body></html>`;
}

export function buildLookaheadHtml(project, cpm, startISO = '2026-06-15', horizonDays = 21) {
  const rows = buildLookaheadRows(project, cpm, startISO, horizonDays);
  const trs = rows.map(r => `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${esc(r.wbs)}</td><td>${r.dur}d</td><td>${r.pct}%</td><td>${r.startISO}</td><td>${r.finishISO}</td><td>${esc(r.resources)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(project.name || 'Schedule')} — ${Math.round(horizonDays / 7)}W Lookahead</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#171717;margin:24px}h1{font-size:20px;margin:0 0 6px}table{width:100%;border-collapse:collapse;font-size:12px;margin-top:12px}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}th{background:#f3f4f6}</style>
</head><body><h1>${esc(project.name || 'Schedule')} — ${Math.round(horizonDays / 7)}-Week Lookahead (${horizonDays}d)</h1>
<div>Activities active or starting within ${horizonDays} days of Data Date (${rows.length} rows)</div>
<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th>Dur</th><th>%</th><th>Start</th><th>Finish</th><th>Resources</th></tr></thead><tbody>${trs || '<tr><td colspan="8">No activities in horizon</td></tr>'}</tbody></table></body></html>`;
}

export function buildActivitiesCsv(project, cpm, startISO = '2026-06-15') {
  const cell = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const lines = [['ID', 'Name', 'WBS', 'Duration', '% Complete', 'Early Start', 'Early Finish', 'Total Float', 'Predecessors', 'Resources'].map(cell).join(',')];
  for (const a of (project.activities || [])) {
    const s = cpm && cpm.S ? fmtDay(startISO, cpm.S[a.id]) : '';
    const f = cpm && cpm.F ? fmtDay(startISO, cpm.F[a.id]) : '';
    const tf = cpm && cpm.TF ? cpm.TF[a.id] : '';
    const preds = (a.preds || []).map(p => `${p.id}:${p.type || 'FS'}${p.lag ? (p.lag > 0 ? '+' : '') + p.lag : ''}`).join(';');
    const res = Object.entries(a.req || {}).map(([k, u]) => `${k}=${u}`).join(';');
    lines.push([a.id, a.name, a.wbs || '', a.dur || 0, a.pct || 0, s, f, tf, preds, res].map(cell).join(','));
  }
  return lines.join('\n') + '\n';
}

export function buildSimpleXerText(project, cpm, startISO = '2026-06-15') {
  const pid = '1001';
  const lines = ['ERMHDR\t20.12\t' + startISO + '\tProject\tsolvarium\tSolvarium\tdbxDatabaseNoName\tProject Management\tUSD'];
  lines.push('%T\tPROJECT', '%F\tproj_id\tproj_short_name\tplan_start_date\tlast_recalc_date', `%R\t${pid}\t${project.code || 'SOLV'}\t${startISO} 08:00\t${startISO} 08:00`);
  lines.push('%T\tPROJWBS', '%F\twbs_id\tproj_id\twbs_short_name\twbs_name', `%R\t2001\t${pid}\tROOT\t${project.name || 'Schedule'}`);
  lines.push('%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\ttask_code\ttask_name\ttarget_drtn_hr_cnt\tphys_complete_pct\tearly_start_date\tearly_end_date');
  const idMap = new Map();
  (project.activities || []).forEach((a, idx) => {
    const tid = String(3000 + idx);
    idMap.set(a.id, tid);
    const s = cpm && cpm.S ? fmtDay(startISO, cpm.S[a.id]) : startISO;
    const f = cpm && cpm.F ? fmtDay(startISO, cpm.F[a.id]) : startISO;
    lines.push(`%R\t${tid}\t${pid}\t2001\t${a.id}\t${String(a.name || a.id).replace(/\t/g, ' ')}\t${(a.dur || 0) * 8}\t${a.pct || 0}\t${s} 08:00\t${f} 17:00`);
  });
  lines.push('%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_type\tlag_hr_cnt');
  let predSeq = 4000;
  for (const a of (project.activities || [])) {
    const tid = idMap.get(a.id);
    for (const p of (a.preds || [])) {
      const ptid = idMap.get(p.id);
      if (tid && ptid) lines.push(`%R\t${predSeq++}\t${tid}\t${ptid}\t${pid}\tPR_${p.type || 'FS'}\t${(p.lag || 0) * 8}`);
    }
  }
  lines.push('%E');
  return lines.join('\r\n') + '\r\n';
}
