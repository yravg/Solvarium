// FEAT-10 the glanceable digest of one schedule (owner on a phone): KPI tiles, the critical path, the next milestones with their move against the
// project baseline, the open alerts and the look-ahead count. Pure; the published page (publish.js, #view=digest) and the in-app phone view
// (views/MobileDigest.jsx, /#tab=mobile) both render it.
//   digestModel({ project, cpm, res?, startISO, baseline?: { id: finishDay }, now?: day }) -> { kpis, critical, milestones, alerts, lookahead }
//   a milestone's date is the day util/finishDay.js finishDayOf prints (UX-04), so the closing milestone reads the forecast finish day (WF-T20)
import { lookahead } from '../../analysis/lookahead/lookahead.js';

const DAY = 86400000;
import { isoAddDays as isoOf } from '../../util/dates.js';
import { finishDayOf } from '../../util/finishDay.js';
const OPEN = ['needs_input', 'open', 'acknowledged'];

export function digestModel({ project, cpm, res = null, startISO = '2024-07-15', baseline = null, max = 5 }) {
  const acts = project.activities, S = res && res.S ? res.S : cpm.ES || cpm.S, F = res && res.F ? res.F : cpm.EF || cpm.F;
  const crit = cpm.critical instanceof Set ? cpm.critical : new Set(cpm.critical || []);
  const dd = project.dataDate | 0, finish = Math.max(0, ...acts.map(a => F[a.id] ?? 0));
  const done = acts.filter(a => a.status === 'Complete').length;
  const lastDay = (a) => (a.dur > 0 ? Math.max((F[a.id] ?? 0) - 1, S[a.id] ?? 0) : S[a.id] ?? 0);
  const blFinish = baseline ? Math.max(0, ...Object.values(baseline)) : null;
  const slip = blFinish != null && blFinish > 0 ? finish - blFinish : null;
  const alertsAll = ((project.ext && project.ext.F76 && project.ext.F76.alerts) || []).filter(a => a && OPEN.includes(a.status));
  const la = lookahead(project, { S, F }, { weeks: 3, startISO });
  const kpis = [
    { key: 'finish', label: 'Forecast finish', value: isoOf(startISO, Math.max(0, finish - 1)) },
    { key: 'slip', label: 'vs baseline', value: slip == null ? 'no baseline' : (slip > 0 ? '+' : '') + slip + ' d', tone: slip == null ? '' : slip > 0 ? 'bad' : 'good' },
    { key: 'done', label: 'Complete', value: acts.length ? Math.round(100 * done / acts.length) + ' %' : '0 %' },
    { key: 'critical', label: 'Critical', value: String(acts.filter(a => crit.has(a.id) && a.status !== 'Complete').length) },
    { key: 'alerts', label: 'Open alerts', value: String(alertsAll.length), tone: alertsAll.length ? 'bad' : 'good' },
    { key: 'lookahead', label: 'Next 3 weeks', value: la.rows.length + ' activities' },
  ];
  const critical = acts.filter(a => crit.has(a.id) && a.status !== 'Complete').sort((x, y) => (S[x.id] ?? 0) - (S[y.id] ?? 0)).slice(0, max)
    .map(a => ({ id: a.id, name: a.name, start: isoOf(startISO, S[a.id] ?? 0), finish: isoOf(startISO, lastDay(a)) }));
  const milestones = acts.filter(a => a.dur === 0 && a.status !== 'Complete' && (S[a.id] ?? 0) >= dd).sort((x, y) => (S[x.id] ?? 0) - (S[y.id] ?? 0)).slice(0, max)
    .map(a => { const d = baseline && baseline[a.id] != null ? (S[a.id] ?? 0) - baseline[a.id] : null; return { id: a.id, name: a.name, date: isoOf(startISO, finishDayOf(S[a.id] ?? 0)), delta: d, arrow: d == null ? '' : d > 0 ? '▲' : d < 0 ? '▼' : '=' }; });
  const alerts = alertsAll.slice(0, max).map(a => ({ title: String(a.title || ''), status: a.status }));
  return { kpis, critical, milestones, alerts, lookahead: la.rows.length };
}

/** the milestone finish of a baseline project as { id: day } (the move column); null without one */
export function baselineDays(E, baseProject) {
  if (!baseProject) return null;
  try { const c = E.solveCPM(baseProject); if (!c.ok && c.ok !== undefined) return null; const S = c.ES || c.S, F = c.EF || c.F; return Object.fromEntries(baseProject.activities.map(a => [a.id, a.dur === 0 ? S[a.id] : F[a.id]])); } catch { return null; }
}
