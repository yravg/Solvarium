// Shared by the c02 windows: which calculation a screen reads (the Spider minute CPM when the profile is Spider and the source is live,
// the day grid otherwise: the same choice as api.cpm()), the before / after effect of a pending edit, and the Spider-source row helpers
// every c02 feature uses to keep the source in step with the day grid. Pure.
import { spiderAnalysis } from '../../analysis/parity/api.js';
import { spiderFingerprint, spiderResourceFingerprint } from '../../io/spider.js';
import { fmtDate as fmtMoment } from '../../analysis/parity/units.js';

const DAY = 86400000;
// solve(project, { E, spider, startUTC }) -> { kind: 'spider' | 'day', ok, error, finish (ms), rows: Map(id -> { s, f (ms), crit }) }
// Day-grid dates become UTC midnights of the start / last working day so both kinds compare and format the same way.
export function solve(project, { E, spider = false, startUTC = Date.UTC(2024, 6, 15) } = {}) {
  if (spider && project.spiderSource) {
    const a = spiderAnalysis(project);
    if (a && a.ok && !a.stale) {
      const rows = new Map();
      for (const r of a.rows) rows.set(r.code, { s: r.ES, f: r.EF, crit: !!r.critical, tfH: r.tfH, hammock: !!r.hammock });
      return { kind: 'spider', ok: true, finish: a.finish, rows, analysis: a };
    }
    if (a && !a.ok) return { kind: 'spider', ok: false, error: a.error, rows: new Map() };
  }
  const c = E.solveCPM(project);
  if (!c.ok) return { kind: 'day', ok: false, error: c.error, rows: new Map() };
  const rows = new Map();
  for (const x of project.activities) {
    const s = c.S[x.id], f = c.F[x.id];
    if (s == null) continue;
    rows.set(x.id, { s: startUTC + s * DAY, f: startUTC + Math.max(s, (x.dur > 0 || x.kind === 'LOE') && f > s ? f - 1 : f) * DAY, crit: c.critical.has(x.id), tfD: c.TF[x.id], S: s, F: f });
  }
  return { kind: 'day', ok: true, finish: startUTC + c.makespan * DAY, rows, cpm: c }; // the app's project finish (fmtDate(makespan))
}
// what a pending edit changes: [{ id, name, from, to }] for every activity whose start or finish moves, and the project finish
export function effect(before, after, project) {
  const names = new Map((project.activities || []).map(a => [a.id, a.name]));
  const moved = [];
  for (const [id, b] of before.rows) {
    const a = after.rows.get(id); if (!a) continue;
    if (a.s !== b.s || a.f !== b.f) moved.push({ id, name: names.get(id) || id, s0: b.s, f0: b.f, s1: a.s, f1: a.f });
  }
  return { moved, finish0: before.finish, finish1: after.finish, removed: [...before.rows.keys()].filter(k => !after.rows.has(k)), added: [...after.rows.keys()].filter(k => !before.rows.has(k)) };
}
// a moment for display: minutes (or seconds) for the Spider kind, the day for the day grid
export function fmtWhen(ms, kind, display = 'h:mm') {
  if (ms == null) return '—';
  return fmtMoment(ms, kind === 'spider' ? display : 'd', { year4: true });
}
export const hoursText = (h) => (h == null ? '—' : String(+(+h).toFixed(3)));

// ---------------------------------------------------------------- the Spider source rows
export const cloneSrc = (src) => JSON.parse(JSON.stringify(src));
export const actRowOf = (src, code) => (src.activities || []).find(r => String(r.Code) === String(code)) || null;
export const TYPE_TO_SPIDER = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
export const SPIDER_TO_TYPE = { 'Finish-Start': 'FS', 'Start-Start': 'SS', 'Finish-Finish': 'FF', 'Start-Finish': 'SF' };
// the fingerprints follow an edit that was written to the day grid AND the source together (the source describes the edited day grid again)
export function restamp(before, after) {
  const out = { ...after };
  if (before.spiderSource && before.spiderFp === spiderFingerprint(before)) out.spiderFp = spiderFingerprint(after);
  if (before.spiderSource && before.spiderFpR === spiderResourceFingerprint(before)) out.spiderFpR = spiderResourceFingerprint(after);
  return out;
}
// mean work day (hours) of a calendar of the source, as the importer reads it
export function hpdOf(src, calCode) {
  const cal = (src.calendars || []).find(c => String(c.Code) === String(calCode));
  const wk = cal && (src.weeks || []).find(w => String(w.Code) === String(cal.WeekCode));
  const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  let h = cal ? n(cal.MeanWorkDay) || n(wk && wk.MeanWorkDay) : 0;
  if (!h && cal) { const wh = n(cal.WorkHours) || n(wk && wk.WorkHours), wd = n(cal.WorkDays) || n(wk && wk.WorkDays); h = wd ? wh / wd : 0; }
  return h || 8;
}
export function mainCalOf(src) {
  return (src.obsCont && src.obsCont[0] && src.obsCont[0].Calen) || ((src.calendars || []).find(c => String(c.Main) === 'Main') || {}).Code || ((src.calendars || [])[0] || {}).Code || null;
}
