import { openEndSets } from '../gantt/filters.ts';
import { buildSCurveSeries } from '../../io/scurveXlsx.ts';
import { activityPctComplete, computeWbsTreeRollups } from '../wbs/wbsRollups.ts';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';

const DAY_MS = 86400000;
const fmtD = (day0Ms: number, day: number | null | undefined) =>
  Number.isFinite(day0Ms) && day != null && Number.isFinite(day) ? new Date(day0Ms + Math.round(day) * DAY_MS).toISOString().slice(0, 10) : '—';
const outstanding = (a: any): boolean => !['LOE', 'WBS'].includes(a.kind) && !/^(tk_)?complete$/i.test(a.status || '') && activityPctComplete(a) < 100;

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

export function runStarterReport(id: any = undefined, project: any = undefined, cpm: any = undefined, opts: any = {}) {
  const meta = STARTER_REPORTS.find((r: any = undefined) => r.id === id);
  if (!meta) return { ok: false, error: 'Unknown starter report: ' + id, cols: [], rows: [], count: 0 };
  const acts = (project && project.activities) || [];
  const S = (cpm && (cpm.ES || cpm.S)) || {};
  const F = (cpm && (cpm.EF || cpm.F)) || {};
  const TF = (cpm && cpm.TF) || {};
  const crit = (cpm && cpm.critical) || new Set();
  const dd: number = project?.dataDate ?? NaN;
  const day0Ms = opts.day0Ms || Date.UTC(2024, 6, 15);
  let cols = ['ID', 'Name', 'WBS', 'Dur (d)', 'Start', 'Finish', 'TF (d)'];
  let rows: any[] = [];

  if (id === 'activities-by-status') {
    cols = ['Status', 'ID', 'Name', 'Dur (d)', 'Rem (d)', 'Start', 'Finish'];
    rows = acts.slice().sort((a: any, b: any) => String(a.status || 'NotStart').localeCompare(String(b.status || 'NotStart')) || (S[a.id] ?? 0) - (S[b.id] ?? 0))
      .map((a: any = undefined) => [a.status || 'NotStart', a.id, a.name, a.dur, a.status === 'Complete' ? 0 : (a.remain ?? a.dur), fmtD(day0Ms, actStartDay(a, S[a.id])), fmtD(day0Ms, actFinishDay(a, F[a.id]))]);
  } else if (id === 'assignments-by-resource') {
    cols = ['Resource', 'ID', 'Activity', 'Units/d', 'Planned Hours', 'Hours per Workday', 'Start', 'Finish'];
    for (const a of acts) {
      const hours = project?.calendars?.[a.cal || project.defaultCal]?.hoursPerDay;
      for (const [rid, u] of (Object.entries(a.req || {}) as [string, any][])) {
        if (u > 0) rows.push([rid, a.id, a.name, u, hours > 0 && Number.isFinite(a.dur) ? Math.round(u * a.dur * hours * 100) / 100 : '—', hours > 0 ? hours : '—', fmtD(day0Ms, actStartDay(a, S[a.id])), fmtD(day0Ms, actFinishDay(a, F[a.id]))]);
      }
    }
    rows.sort((a: any, b: any) => String(a[0]).localeCompare(String(b[0])));
  } else if (id === 'baseline-variance') {
    cols = ['ID', 'Name', 'BL Start', 'BL Finish', 'Cur Start', 'Cur Finish', 'Finish Δ (calendar days)'];
    rows = acts.map((a: any = undefined) => {
      const bs = actStartDay(a, a.blStart), bf = actFinishDay(a, a.blFinish);
      const cf = actFinishDay(a, F[a.id]), fv = Number.isFinite(bf) && Number.isFinite(cf) ? Math.round(cf - bf) : '—';
      return [a.id, a.name, fmtD(day0Ms, bs), fmtD(day0Ms, bf), fmtD(day0Ms, actStartDay(a, S[a.id])), fmtD(day0Ms, cf), fv];
    });
  } else if (id === 'critical-activities') {
    rows = acts.filter((a: any) => outstanding(a) && (crit.has ? crit.has(a.id) : (TF[a.id] ?? 1) <= 0))
      .map((a: any) => [a.id, a.name, a.wbs || 'Root', a.dur, fmtD(day0Ms, S[a.id]), fmtD(day0Ms, actFinishDay(a, F[a.id])), TF[a.id] ?? '—']);
  } else if (id === 'critical-and-near-critical') {
    const lim = opts.nearCriticalDays ?? 10;
    rows = acts.filter((a: any) => outstanding(a) && Number.isFinite(TF[a.id]) && TF[a.id] <= lim).sort((a: any, b: any) => TF[a.id] - TF[b.id])
      .map((a: any) => [a.id, a.name, a.wbs || 'Root', a.dur, fmtD(day0Ms, S[a.id]), fmtD(day0Ms, actFinishDay(a, F[a.id])), TF[a.id]]);
  } else if (id === 'lookahead-2-week-by-wbs' || id === 'lookahead-3-week-by-wbs') {
    const win = id.includes('2-week') ? 14 : 21;
    rows = acts.filter((a: any) => outstanding(a) && S[a.id] <= dd + win && actFinishDay(a, F[a.id]) > dd)
      .sort((a: any, b: any) => String(a.wbs || '').localeCompare(String(b.wbs || '')) || (S[a.id] ?? 0) - (S[b.id] ?? 0))
      .map((a: any) => [a.id, a.name, a.wbs || 'Root', a.dur, fmtD(day0Ms, S[a.id]), fmtD(day0Ms, actFinishDay(a, F[a.id])), TF[a.id] ?? '—']);
  } else if (id === 'milestones') {
    cols = ['ID', 'Milestone', 'WBS', 'Date', 'TF (d)', 'Status'];
    rows = acts.filter((a: any) => !['LOE', 'WBS'].includes(a.kind) && (a.dur === 0 || a.msKind))
      .map((a: any) => [a.id, a.name, a.wbs || 'Root', fmtD(day0Ms, actFinishDay(a, F[a.id])), TF[a.id] ?? '—', a.status || 'NotStart']);
  } else if (id === 'open-ends-and-logic-gaps') {
    const oe = openEndSets(project, cpm);
    cols = ['Gap Type', 'ID', 'Name', 'Start', 'Finish', 'TF (d)'];
    for (const a of acts) {
      if (oe.noPred.has(a.id)) rows.push(['No Predecessor', a.id, a.name, fmtD(day0Ms, actStartDay(a, S[a.id])), fmtD(day0Ms, actFinishDay(a, F[a.id])), TF[a.id] ?? '—']);
      if (oe.noSucc.has(a.id)) rows.push(['No Successor', a.id, a.name, fmtD(day0Ms, actStartDay(a, S[a.id])), fmtD(day0Ms, actFinishDay(a, F[a.id])), TF[a.id] ?? '—']);
    }
  } else if (id === 'predecessors-and-successors') {
    const succs = new Map();
    for (const a of acts) for (const l of a.preds || []) { if (!succs.has(l.id)) succs.set(l.id, []); succs.get(l.id).push(a.id + '(' + (l.type || 'FS') + ')'); }
    cols = ['ID', 'Name', 'Predecessors', 'Successors'];
    rows = acts.map((a: any = undefined) => [
      a.id, a.name,
      (a.preds || []).map((l: any = undefined) => l.id + '(' + (l.type || 'FS') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '') + ')').join(', ') || '—',
      (succs.get(a.id) || []).join(', ') || '—',
    ]);
  } else if (id === 'progress-this-period') {
    cols = ['ID', 'Name', 'Status', 'Act Start', 'Act Finish', 'Rem (d)', '%'];
    rows = acts
      .filter((a: any = undefined) => {
        const pct = activityPctComplete(a);
        const st = String(a.status || '').toLowerCase();
        return pct > 0 || st === 'active' || st === 'in progress' || st === 'complete' || st === 'tk_active' || st === 'tk_complete' || a.actualStart != null || a.actStart != null;
      })
      .map((a: any = undefined) => {
        const pct = Math.round(activityPctComplete(a));
        const done = pct >= 100 || String(a.status || '').toLowerCase() === 'complete' || a.actualFinish != null;
        const statusLbl = done ? 'Complete' : 'In Progress';
        const asVal = a.actualStart ?? a.actStart;
        const afVal = a.actualFinish ?? a.actFinish;
        const fmtA = (v: any = undefined) => (typeof v === 'string' ? v.slice(0, 10) : fmtD(day0Ms, v));
        const rem = done ? 0 : (a.remDur ?? a.remain ?? Math.round((Number(a.dur) || 0) * (1 - pct / 100) * 10) / 10);
        return [a.id, a.name, statusLbl, fmtA(asVal), fmtA(afVal), rem, pct];
      });
  } else if (id === 'resource-usage-by-week') {
    const sc = buildSCurveSeries(project, cpm, { unit: 'week', day0Ms });
    cols = ['Week', 'Planned Hours', 'Cum Planned', 'Earned Hours', 'Cum Earned', 'Actual Hours'];
    rows = sc.rows.map((r: any = undefined) => [r.period, r.pvUnits, r.cumPvUnits, r.evUnits, r.cumEvUnits, r.acUnits]);
  } else if (id === 'wbs-summary') {
    const tree = computeWbsTreeRollups(project, cpm, day0Ms);
    cols = ['WBS', 'Activities', 'Critical', 'Start', 'Finish', 'Dur (d)', 'Weighted %', 'Total Cost', 'Min TF (d)'];
    rows = tree.map((w: any = undefined) => [
      w.path,
      w.count,
      w.criticalCount,
      w.startISO,
      w.finishISO,
      w.duration ?? '—',
      `${w.pctComplete}%`,
      Math.round(w.totalCost),
      w.minTotalFloat ?? '—',
    ]);
  }

  return { ok: true, id: meta.id, title: meta.title, group: meta.group, cols, rows, count: rows.length };
}

export function runBatchReports(ids: any = undefined, project: any = undefined, cpm: any = undefined, opts: any = {}) {
  const list = Array.isArray(ids) && ids.length ? ids : STARTER_REPORTS.map((r: any = undefined) => r.id);
  const reports = list.map((id: any = undefined) => runStarterReport(id, project, cpm, opts)).filter((r: any = undefined) => r.ok);
  const summaryRows = [
    ['Report', 'Group', 'Rows'],
    ...reports.map((r: any = undefined) => [r.title, r.group, r.count]),
  ];
  return { ok: true, count: reports.length, reports, summaryRows };
}
