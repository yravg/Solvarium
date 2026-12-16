import { openEndSets } from '../gantt/filters.js';
import { buildSCurveSeries } from '../../io/scurveXlsx.js';

const DAY_MS = 86400000;
const fmtD = (day0Ms, d) => (d == null ? '—' : new Date(day0Ms + Math.round(d) * DAY_MS).toISOString().slice(0, 10));

export const STARTER_REPORTS = [
  { id: 'activities-by-status', title: 'Activities by Status', group: 'Schedule', file: 'activities-by-status.rpt' },
  { id: 'assignments-by-resource', title: 'Assignments by Resource', group: 'Resources', file: 'assignments-by-resource.rpt' },
  { id: 'baseline-variance', title: 'Baseline Variance', group: 'Baselines', file: 'baseline-variance.rpt' },
  { id: 'critical-activities', title: 'Critical Activities', group: 'Schedule', file: 'critical-activities.rpt' },
  { id: 'critical-and-near-critical', title: 'Critical and Near-Critical', group: 'Schedule', file: 'critical-and-near-critical.rpt' },
  { id: 'lookahead-2-week-by-wbs', title: '2-Week Lookahead by WBS', group: 'Lookahead', file: 'lookahead-2-week-by-wbs.rpt' },
  { id: 'lookahead-3-week-by-wbs', title: '3-Week Lookahead by WBS', group: 'Lookahead', file: 'lookahead-3-week-by-wbs.rpt' },
  { id: 'milestones', title: 'Milestones', group: 'Schedule', file: 'milestones.rpt' },
  { id: 'open-ends-and-logic-gaps', title: 'Open Ends and Logic Gaps', group: 'Logic', file: 'open-ends-and-logic-gaps.rpt' },
  { id: 'predecessors-and-successors', title: 'Predecessors and Successors', group: 'Logic', file: 'predecessors-and-successors.rpt' },
  { id: 'progress-this-period', title: 'Progress This Period', group: 'Progress', file: 'progress-this-period.rpt' },
  { id: 'resource-usage-by-week', title: 'Resource Usage by Week', group: 'Resources', file: 'resource-usage-by-week.rpt' },
  { id: 'wbs-summary', title: 'WBS Summary', group: 'Summary', file: 'wbs-summary.rpt' },
];

export function runStarterReport(id, project, cpm, opts = {}) {
  const meta = STARTER_REPORTS.find(r => r.id === id);
  if (!meta) return { ok: false, error: 'Unknown starter report: ' + id, cols: [], rows: [], count: 0 };
  const acts = (project && project.activities) || [];
  const S = (cpm && (cpm.ES || cpm.S)) || {};
  const F = (cpm && (cpm.EF || cpm.F)) || {};
  const TF = (cpm && cpm.TF) || {};
  const crit = (cpm && cpm.critical) || new Set();
  const dd = (project && project.dataDate) | 0;
  const day0Ms = opts.day0Ms || Date.UTC(2024, 6, 15);
  let cols = ['ID', 'Name', 'WBS', 'Dur (d)', 'Start', 'Finish', 'TF (d)'];
  let rows = [];

  if (id === 'activities-by-status') {
    cols = ['Status', 'ID', 'Name', 'Dur (d)', 'Rem (d)', 'Start', 'Finish'];
    rows = acts.slice().sort((a, b) => String(a.status || 'NotStart').localeCompare(String(b.status || 'NotStart')) || (S[a.id] ?? 0) - (S[b.id] ?? 0))
      .map(a => [a.status || 'NotStart', a.id, a.name, a.dur, a.status === 'Complete' ? 0 : (a.remain ?? a.dur), fmtD(day0Ms, S[a.id]), fmtD(day0Ms, F[a.id])]);
  } else if (id === 'assignments-by-resource') {
    cols = ['Resource', 'ID', 'Activity', 'Units/d', 'Total Hours', 'Start', 'Finish'];
    for (const a of acts) {
      for (const [rid, u] of Object.entries(a.req || {})) {
        if (u > 0) rows.push([rid, a.id, a.name, u, Math.round(u * (a.dur || 0) * 8), fmtD(day0Ms, S[a.id]), fmtD(day0Ms, F[a.id])]);
      }
    }
    rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  } else if (id === 'baseline-variance') {
    cols = ['ID', 'Name', 'BL Start', 'BL Finish', 'Cur Start', 'Cur Finish', 'Finish Var (d)'];
    rows = acts.map(a => {
      const bs = a.blStart ?? a.tgtStart ?? S[a.id], bf = a.blFinish ?? a.tgtFinish ?? F[a.id];
      const cf = F[a.id], fv = bf != null && cf != null ? Math.round(bf - cf) : 0;
      return [a.id, a.name, fmtD(day0Ms, bs), fmtD(day0Ms, bf), fmtD(day0Ms, S[a.id]), fmtD(day0Ms, cf), fv];
    });
  } else if (id === 'critical-activities') {
    rows = acts.filter(a => crit.has ? crit.has(a.id) : (TF[a.id] ?? 1) <= 0)
      .map(a => [a.id, a.name, a.wbs || 'Root', a.dur, fmtD(day0Ms, S[a.id]), fmtD(day0Ms, F[a.id]), TF[a.id] ?? 0]);
  } else if (id === 'critical-and-near-critical') {
    const lim = opts.nearCriticalDays ?? 10;
    rows = acts.filter(a => TF[a.id] != null && TF[a.id] <= lim).sort((a, b) => (TF[a.id] ?? 0) - (TF[b.id] ?? 0))
      .map(a => [a.id, a.name, a.wbs || 'Root', a.dur, fmtD(day0Ms, S[a.id]), fmtD(day0Ms, F[a.id]), TF[a.id]]);
  } else if (id === 'lookahead-2-week-by-wbs' || id === 'lookahead-3-week-by-wbs') {
    const win = id.includes('2-week') ? 14 : 21;
    rows = acts.filter(a => a.status !== 'Complete' && (S[a.id] ?? 0) <= dd + win && (F[a.id] ?? 0) >= dd)
      .sort((a, b) => String(a.wbs || '').localeCompare(String(b.wbs || '')) || (S[a.id] ?? 0) - (S[b.id] ?? 0))
      .map(a => [a.id, a.name, a.wbs || 'Root', a.dur, fmtD(day0Ms, S[a.id]), fmtD(day0Ms, F[a.id]), TF[a.id] ?? 0]);
  } else if (id === 'milestones') {
    cols = ['ID', 'Milestone', 'WBS', 'Date', 'TF (d)', 'Status'];
    rows = acts.filter(a => (a.dur || 0) === 0 || a.msKind)
      .map(a => [a.id, a.name, a.wbs || 'Root', fmtD(day0Ms, F[a.id] ?? S[a.id]), TF[a.id] ?? 0, a.status || 'NotStart']);
  } else if (id === 'open-ends-and-logic-gaps') {
    const oe = openEndSets(project, cpm);
    cols = ['Gap Type', 'ID', 'Name', 'Start', 'Finish', 'TF (d)'];
    for (const a of acts) {
      if (oe.noPred.has(a.id)) rows.push(['No Predecessor', a.id, a.name, fmtD(day0Ms, S[a.id]), fmtD(day0Ms, F[a.id]), TF[a.id] ?? 0]);
      if (oe.noSucc.has(a.id)) rows.push(['No Successor', a.id, a.name, fmtD(day0Ms, S[a.id]), fmtD(day0Ms, F[a.id]), TF[a.id] ?? 0]);
    }
  } else if (id === 'predecessors-and-successors') {
    const succs = new Map();
    for (const a of acts) for (const l of a.preds || []) { if (!succs.has(l.id)) succs.set(l.id, []); succs.get(l.id).push(a.id + '(' + (l.type || 'FS') + ')'); }
    cols = ['ID', 'Name', 'Predecessors', 'Successors'];
    rows = acts.map(a => [
      a.id, a.name,
      (a.preds || []).map(l => l.id + '(' + (l.type || 'FS') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '') + ')').join(', ') || '—',
      (succs.get(a.id) || []).join(', ') || '—',
    ]);
  } else if (id === 'progress-this-period') {
    cols = ['ID', 'Name', 'Status', 'Act Start', 'Act Finish', 'Rem (d)', '%'];
    rows = acts.filter(a => a.status === 'Active' || a.status === 'Complete')
      .map(a => [a.id, a.name, a.status, fmtD(day0Ms, a.actStart), fmtD(day0Ms, a.actFinish), a.status === 'Complete' ? 0 : (a.remain ?? a.dur), a.status === 'Complete' ? 100 : (a.phys ?? 0)]);
  } else if (id === 'resource-usage-by-week') {
    const sc = buildSCurveSeries(project, cpm, { unit: 'week', day0Ms });
    cols = ['Week', 'Planned Hours', 'Cum Planned', 'Earned Hours', 'Cum Earned', 'Actual Hours'];
    rows = sc.rows.map(r => [r.period, r.pvUnits, r.cumPvUnits, r.evUnits, r.cumEvUnits, r.acUnits]);
  } else if (id === 'wbs-summary') {
    const byWbs = new Map();
    for (const a of acts) {
      const k = a.wbs || 'Root';
      const w = byWbs.get(k) || { wbs: k, count: 0, start: Infinity, finish: -Infinity, crit: 0 };
      w.count++;
      if (S[a.id] != null && S[a.id] < w.start) w.start = S[a.id];
      if (F[a.id] != null && F[a.id] > w.finish) w.finish = F[a.id];
      if (crit.has ? crit.has(a.id) : (TF[a.id] ?? 1) <= 0) w.crit++;
      byWbs.set(k, w);
    }
    cols = ['WBS', 'Activities', 'Critical', 'Start', 'Finish'];
    rows = [...byWbs.values()].map(w => [w.wbs, w.count, w.crit, fmtD(day0Ms, isFinite(w.start) ? w.start : null), fmtD(day0Ms, isFinite(w.finish) ? w.finish : null)]);
  }

  return { ok: true, id: meta.id, title: meta.title, group: meta.group, cols, rows, count: rows.length };
}

export function runBatchReports(ids, project, cpm, opts = {}) {
  const list = Array.isArray(ids) && ids.length ? ids : STARTER_REPORTS.map(r => r.id);
  const reports = list.map(id => runStarterReport(id, project, cpm, opts)).filter(r => r.ok);
  const summaryRows = [
    ['Report', 'Group', 'Rows'],
    ...reports.map(r => [r.title, r.group, r.count]),
  ];
  return { ok: true, count: reports.length, reports, summaryRows };
}
