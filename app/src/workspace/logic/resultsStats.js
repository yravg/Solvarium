// I-01 RPT-002 "Transfer data to results statistics": one finished run (CPM, levelled plan, Monte Carlo run) becomes one row of the project's results
// statistics store (project.ext.F47.stats, saved with every version, so undo and version save cover it). Pure: the window passes what is on screen.
//   ASSUMED: Spider documents the command ("Reports: Transfer to statistics"), not the layout; the columns follow the values RPT-002 lists.
//   ASSUMED: P50 / P80 are kept as working days of the run (the MC run record keeps working days, not dates).
import { costItems, isoOfDay } from './reportGrid.js';
import { readResources } from './resModel.js';
import { loadingModel } from './loading.js';

export const SOURCES = ['cpm', 'lev', 'mc'];
export const VALUES = ['finish', 'duration', 'cost', 'critical', 'peaks', 'p'];
const DAY = 86400000;

const norm = (s) => String(s == null ? '' : s).trim().toLowerCase();
const ddmm = (iso) => iso.slice(8, 10) + '-' + iso.slice(5, 7);
export const fmtDate = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—');
/** "14/03/27 17:00": the date, plus the time of day when the source has one (the Spider minute CPM; the day grid has none) */
export const fmtFinish = (iso, time) => fmtDate(iso) + (iso && time ? ' ' + time : '');

/** The Spider numbers the header shows, for the dialog: { cpm, lev? } of { finishMs (wall-clock ms), durWd, cost }, or null (no Spider source, another profile, a stale Spider view).
 *  app = the App (spiderHeadline, baseline, leveled, E); cost = the header's COST card (engine computeCosts of the plan on screen). */
export function spiderOf(app, project) {
  const cpm = app && app.spiderHeadline && project && project.spiderSource ? app.spiderHeadline('cpm') : null;
  if (!cpm) return null;
  const cost = (plan) => { try { return Math.round(app.E.computeCosts(project, plan).total * 100) / 100; } catch { return null; } };
  const one = (h, plan) => ({ finishMs: h.finish, durWd: h.dur, cost: cost(plan) }), lev = app.spiderHeadline('rsc');
  return { cpm: one(cpm, app.baseline), ...(lev ? { lev: one(lev, app.leveled) } : {}) };
}

/** the statistics rows of a project's F47 extension, normalised */
export const statsOf = (ext) => (ext && Array.isArray(ext.stats) ? ext.stats.filter(r => r && typeof r === 'object' && r.id && r.label) : []);

/** the last Monte Carlo run kept by F66 (or null): { seed, iterations, p: { 10, 50, 80, 90 } (working days), at } */
export function lastMcRun(project) {
  const runs = project && project.ext && project.ext.F66 && Array.isArray(project.ext.F66.runs) ? project.ext.F66.runs : [];
  return runs.length ? runs[runs.length - 1] : null;
}

/** the last run as { n (its position in F66's history, 1-based), seed } or null (F66 gives a run no id of its own) */
export function mcRunTag(project) {
  const runs = project && project.ext && project.ext.F66 && Array.isArray(project.ext.F66.runs) ? project.ext.F66.runs : [];
  return runs.length ? { n: runs.length, seed: runs[runs.length - 1].seed } : null;
}

/** "Bridge CPM 13-10" */
export function defaultLabel(name, source, takenIso) {
  const tag = source === 'lev' ? 'levelled' : source === 'mc' ? 'MC' : 'CPM';
  return (String(name || 'Project').trim() + ' ' + tag + ' ' + ddmm(takenIso)).trim();
}

/** { ok } or { ok: false, reason: 'no_calc' | 'no_plan' | 'no_run' } for one source */
export function availability(source, ctx) {
  if (!ctx || !ctx.project || !ctx.cpm || !ctx.cpm.S) return { ok: false, reason: 'no_calc' };
  if (source === 'lev' && !(ctx.plan && ctx.plan.S)) return { ok: false, reason: 'no_plan' };
  if (source === 'mc' && !lastMcRun(ctx.project)) return { ok: false, reason: 'no_run' };
  return { ok: true, reason: null };
}

function peaksOf(project, plan) {
  const R = readResources(project);
  const m = loadingModel({ project, resources: R, usage: plan.usage || {}, S: plan.S, F: plan.F, makespan: plan.makespan || 0 });
  return m.res.filter(r => r.counted).map(r => ({ id: r.id, name: r.name, peak: Math.round(r.peak * 100) / 100, cap: r.capAtPeak != null ? r.capAtPeak : r.cap }));
}

/** the metrics of one source: { finish (ISO), finishTime ('HH:mm' | null), durWd, durD, cost, critical: { n, of } | null, peaks: [{ id, name, peak, cap }], p: { 50, 80 } (wd) | null }
 *  ctx = { project, cpm (the CPM on screen), plan (levelled, or null), day0 (epoch day of project day 0), spider (spiderOf, optional) } */
export function valuesOf(source, ctx) {
  const plan = source === 'lev' ? ctx.plan : ctx.cpm, project = ctx.project, day0 = ctx.day0;
  const span = Math.round(plan.makespan != null ? plan.makespan : Math.max(0, ...project.activities.map(a => plan.F[a.id] || 0)));
  const wd = plan.makespanWd != null ? plan.makespanWd : (ctx.cpm && ctx.cpm.makespanWd != null && source !== 'lev' ? ctx.cpm.makespanWd : span);
  const items = costItems(project, plan, day0, {});
  const tf = plan.TF;
  const sp = ctx.spider && ctx.spider[source === 'lev' ? 'lev' : 'cpm'], fin = sp ? new Date(sp.finishMs).toISOString() : null; // Spider profile: the numbers on screen, to the minute
  const out = {
    finish: fin ? fin.slice(0, 10) : isoOfDay(day0 + span), finishTime: fin ? fin.slice(11, 16) : null, durWd: sp ? sp.durWd : wd, durD: span, cost: sp && sp.cost != null ? sp.cost : Math.round(items.reduce((s, r) => s + (+r.value || 0), 0) * 100) / 100,
    critical: tf ? { n: project.activities.filter(a => Math.round(tf[a.id] || 0) === 0).length, of: project.activities.length } : null,
    peaks: peaksOf(project, plan), p: null,
  };
  if (source === 'mc') { const r = lastMcRun(project); out.p = r && r.p ? { 50: r.p[50], 80: r.p[80] } : null; }
  return out;
}

/** one store row from the chosen values (an unticked value is simply absent) */
export function buildRow(source, ctx, { label, include = VALUES, takenIso, by = '' }) {
  const v = valuesOf(source, ctx), keep = new Set(include), row = { id: 'st:' + takenIso + ':' + norm(label).replace(/[^a-z0-9]+/g, '-'), label: String(label).trim(), source, taken: takenIso, by };
  if (keep.has('finish')) { row.finish = v.finish; if (v.finishTime) row.finishTime = v.finishTime; }
  if (keep.has('duration')) { row.durWd = v.durWd; row.durD = v.durD; }
  if (keep.has('cost')) row.cost = v.cost;
  if (keep.has('critical') && v.critical) row.critical = v.critical;
  if (keep.has('peaks')) row.peaks = v.peaks;
  if (keep.has('p') && v.p) { row.p50Wd = v.p[50]; row.p80Wd = v.p[80]; }
  if (source === 'mc') { const r = lastMcRun(ctx.project); if (r) row.mc = { seed: r.seed, iterations: r.iterations }; }
  return row;
}

/** the label check: { ok } | { ok: false, reason: 'empty' | 'exists' } */
export function labelState(stats, label) {
  const l = norm(label);
  if (!l) return { ok: false, reason: 'empty' };
  return stats.some(r => norm(r.label) === l) ? { ok: false, reason: 'exists' } : { ok: true, reason: null };
}

/** append one row (or replace the row of the same label with { replace: true }) -> { stats } | { error: 'empty' | 'exists' } */
export function addRow(stats, row, { replace = false } = {}) {
  const st = labelState(stats, row.label);
  if (!st.ok && st.reason === 'empty') return { error: 'empty' };
  if (!st.ok && !replace) return { error: 'exists' };
  const l = norm(row.label);
  return { stats: [...stats.filter(r => norm(r.label) !== l), row], replaced: !st.ok };
}

/** the extension with a new stats list, every other key kept */
export const withStats = (ext, stats) => ({ ...(ext && typeof ext === 'object' ? ext : {}), stats });

export const takenOf = (now = Date.now()) => isoOfDay(Math.floor(now / DAY));
