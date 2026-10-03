// F23 Project properties: the record kept on the project (api.setExt('F23'), saved with every version) for what the day-grid project has no field for,
// and the conversions between the dialog and the fields it does have (name, data date, target finish = deadlineWd, main calendar). Pure.
//
//   normalizeProps(rec)                       untrusted saved record -> complete record (defaults: 08:00, critical 0 h on finish float, 5 wd, decimals 2 ...)
//   dayOf(iso, startIso) / isoOf(day, startIso)    calendar day index of the engine (day 0 = the project start) <-> yyyy-mm-dd
//   deadlineWdOf(project, finishDay) / finishDayOfWd(project, wd)   the engine's deadlineWd (working days up to and including the finish day) <-> that day
//   floatRows(app)                            per activity total float and finish float in hours of the CPM on screen (Spider rows, or day grid x 8 h)
//   criticalCount(rows, { hours, basis })     activities whose float is not greater than the threshold (the live count)
//   thresholdCounts(rows, t)                  activities above the high-float / upper / average limits (working days)
//   limitStrip(rows, basis)                   "if the limit were": the critical count at 0, 8, 16, 40 and 80 hours
//   dcmaBands(project, cpm)                   the metric set of the version: pass and warn bands and where the project stands
//   timeUnits(project)                        hours per day, deadline, LDs per wd and day cost the project carries
//   portfolioView(project)                    the programme (ext.F75) the project belongs to, ranked by its priority
//   rebandTable(register, rec, was)           per risk: class %, impact coefficient, score and the band with the old and the new limits
//   riskClass(p, classes) / rebandRegister(register, classes)   probability classes of the common risks applied to the risk register
//   newProjectPayload(E, o)                   the engine project of the New project step: an empty plan with a root phase
import { wdBefore } from '../../engine/engine.js';
import { spiderAnalysis } from '../../analysis/parity/api.js';
import { DEFAULT_BASIS } from './critThreshold.js';
import { runScheme, DEFAULT_SCHEME } from '../../analysis/quality/metrics.js';
import { scheduleOf } from '../../analysis/quality/schedule.js';
import { impactBand } from '../../analysis/risk/register.js';

export const PROPS_DEFAULTS = Object.freeze({
  dataTime: '08:00', targetTime: '08:00', critical: { hours: 0, basis: DEFAULT_BASIS }, defaultDur: 5, autoRecalc: true,
  format: { date: 'dd/mm/yyyy', time: 'HH:mm', decimals: 2 }, baseline: { code: '', version: '', storage: '' },
  thresholds: { highFloat: 44, upper: 20, average: 8 }, risk: { classes: { vhigh: 80, high: 60, average: 40, low: 20 }, impact: [1, 2, 3, 4, 5] },
  portfolio: { member: false, name: '', priority: 50, manager: '', include: true, share: false, lock: false },
});
const time = (v, d) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : d);
const nonNeg = (v, d) => (Number.isFinite(+v) && +v >= 0 && v !== '' && v !== null ? +v : d);
export function normalizeProps(rec) {
  const r = rec && typeof rec === 'object' ? rec : {}, D = PROPS_DEFAULTS;
  const c = r.critical || {}, f = r.format || {}, b = r.baseline || {}, th = r.thresholds || {}, rk = r.risk || {}, cl = rk.classes || {}, pf = r.portfolio || {};
  return {
    dataTime: time(r.dataTime, D.dataTime), targetTime: time(r.targetTime, D.targetTime),
    critical: { hours: nonNeg(c.hours, 0), basis: c.basis === 'start' || c.basis === 'finish' ? c.basis : DEFAULT_BASIS },
    defaultDur: Math.round(nonNeg(r.defaultDur, 5)), autoRecalc: r.autoRecalc !== false,
    format: { date: ['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd', 'dd-Mon-yy'].includes(f.date) ? f.date : D.format.date, time: f.time === 'none' ? 'none' : 'HH:mm', decimals: Math.max(0, Math.min(6, Math.round(nonNeg(f.decimals, 2)))) },
    baseline: { code: String(b.code || ''), version: String(b.version || ''), storage: String(b.storage || '') },
    thresholds: { highFloat: nonNeg(th.highFloat, 44), upper: nonNeg(th.upper, 20), average: nonNeg(th.average, 8) },
    risk: { classes: { vhigh: nonNeg(cl.vhigh, 80), high: nonNeg(cl.high, 60), average: nonNeg(cl.average, 40), low: nonNeg(cl.low, 20) }, impact: Array.isArray(rk.impact) && rk.impact.length === 5 ? rk.impact.map(x => nonNeg(x, 1)) : D.risk.impact.slice() },
    portfolio: { member: !!pf.member, name: String(pf.name || ''), priority: Math.max(1, Math.min(100, Math.round(nonNeg(pf.priority, 50)) || 50)), manager: String(pf.manager || ''), include: pf.include !== false, share: !!pf.share, lock: !!pf.lock },
  };
}

const utc = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
export const dayOf = (iso, startIso) => { const a = utc(iso), b = utc(startIso); return a == null || b == null ? null : Math.round((a - b) / 86400000); };
export const isoOf = (day, startIso) => { const b = utc(startIso); return b == null || day == null ? '' : new Date(b + day * 86400000).toISOString().slice(0, 10); };
const mainCal = (project) => project.calendars && project.calendars[project.defaultCal];
/** the engine's deadlineWd = working days of the main calendar up to and including the finish day (makespanWd counts them the same way) */
export const deadlineWdOf = (project, finishDay) => { const c = mainCal(project); return c && finishDay != null && finishDay >= 0 ? wdBefore(c, Math.min(finishDay + 1, c.horizon + 1)) : null; };
export function finishDayOfWd(project, wd) {
  const c = mainCal(project); if (!c || wd == null) return null;
  for (let d = 0; d <= c.horizon + 1; d++) if (wdBefore(c, d) >= wd) return d - 1;
  return null;
}

export function floatRows(app) {
  const p = app.project, spider = app.spiderOn && app.spiderOn();
  const a = spider && p.spiderSource ? spiderAnalysis(p) : null;
  if (a && a.ok && !a.stale) return a.rows.filter(r => !r.hammock).map(r => ({ id: r.code, tfH: r.tfH, ffH: r.finFloatH, tfWd: r.tfD }));
  const cpm = app.baseline || {};
  return p.activities.map(x => { const tf = (cpm.TF || {})[x.id]; return { id: x.id, tfH: tf == null ? null : tf * 8, ffH: tf == null ? null : tf * 8, tfWd: tf }; });
}
export const criticalCount = (rows, c) => rows.filter(r => { const v = c.basis === 'start' ? r.tfH : r.ffH; return v != null && v <= c.hours + 1e-9; }).length;
export const LIMIT_STEPS = [0, 8, 16, 40, 80];
export const limitStrip = (rows, basis, steps = LIMIT_STEPS) => steps.map(hours => ({ hours, n: criticalCount(rows, { hours, basis }) }));
export const thresholdCounts = (rows, t) => ({
  highFloat: rows.filter(r => r.tfWd != null && r.tfWd > t.highFloat).length,
  upper: rows.filter(r => r.tfWd != null && r.tfWd > t.upper).length,
  average: rows.filter(r => r.tfWd != null && r.tfWd > t.average && r.tfWd <= t.upper).length,
});

export const RISK_CLASSES = ['vhigh', 'high', 'average', 'low', 'vlow'];
export function riskClass(p, classes) {
  if (p >= classes.vhigh) return 'vhigh';
  if (p >= classes.high) return 'high';
  if (p >= classes.average) return 'average';
  if (p >= classes.low) return 'low';
  return 'vlow';
}
export function rebandRegister(register, classes) {
  const out = Object.fromEntries(RISK_CLASSES.map(k => [k, 0]));
  for (const r of register || []) if (r && r.status !== 'closed' && Number.isFinite(+r.prob)) out[riskClass(+r.prob, classes)]++;
  return out;
}

/** o: { code, name, dataDate (yyyy-mm-dd), targetDate, makeCalendar } -> engine project: day 0 = the data date, a root phase milestone, deadlineWd from the target */
export function newProjectPayload(E, o) {
  const d0 = utc(o.dataDate); if (d0 == null) throw new Error('data date must be yyyy-mm-dd');
  const days = o.targetDate ? Math.max(0, dayOf(o.targetDate, o.dataDate)) : 30;
  const H = Math.max(60, days + 60), wd = (new Date(d0).getUTCDay() + 6) % 7; // weekday of day 0, Monday = 0
  const cal = E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], wd, H), all7 = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], wd, H);
  const main = o.calendar === 'all7' ? 'all7' : 'wd5', mainCal = main === 'all7' ? all7 : cal;
  const root = String(o.name || o.code || 'Project');
  const p = {
    key: 'custom', name: root, unit: 'wd', horizon: H, defaultCal: main, // 'custom' like an import: every screen treats it as a saved project
    calendars: { wd5: cal, all7 },
    resources: [],
    activities: [{ id: 'A1', name: root, dur: 0, preds: [], req: {}, crash: null, cal: main, wbs: root }],
    dayCost: 0, deadlineWd: o.targetDate ? wdBefore(mainCal, days + 1) : null, penaltyPerDay: 0, currency: '£',
  };
  return p;
}

// ---------------------------------------------------------------- Additional page: DCMA bands, time units
/** The metric set of the version (the one the health check uses) with its bands: [{ code, name, pass, warn, now, status }] */
export function dcmaBands(project, cpm, scheme) {
  const s = scheduleOf(project, cpm);
  if (!s) return [];
  return runScheme(scheme || (project.assurance && project.assurance.scheme) || DEFAULT_SCHEME, s).rows
    .filter(r => r.result !== 'report')
    .map(r => ({ code: r.def.code, name: r.def.name, pass: r.def.bands ? r.def.bands.pass : null, warn: r.def.bands ? r.def.bands.warn : null, now: r.text, status: r.result }));
}
export function timeUnits(project) {
  const c = mainCal(project);
  return { hpd: (c && c.hoursPerDay) || 8, deadline: project.deadlineWd == null ? null : project.deadlineWd, ld: project.penaltyPerDay || 0, dayCost: project.dayCost || 0 };
}

// ---------------------------------------------------------------- Portfolio page: the programme of F75
export function portfolioView(project) {
  const prog = project && project.ext && project.ext.F75;
  if (!prog || !Array.isArray(prog.members)) return { name: '', members: [] };
  const rank = (m) => (prog.priority && prog.priority[m.id] != null ? prog.priority[m.id] : 1e9);
  return { name: String(prog.name || ''), members: prog.members.map((m, i) => ({ id: m.id, name: m.name || m.id, version: m.version || '', priority: rank(m) === 1e9 ? null : rank(m), i })).sort((a, b) => (a.priority ?? 1e9) - (b.priority ?? 1e9) || a.i - b.i) };
}

// ---------------------------------------------------------------- Common risks page: the live re-band per risk
const bandOf = (score, lim) => (score >= lim.upper ? 'upper' : score >= lim.average ? 'average' : 'low');
/** score = probability class % / 20 x the impact coefficient of the risk's impact band; band against { upper, average } (rec.thresholds) and the old limits `was` */
export function rebandTable(register, rec, was = PROPS_DEFAULTS.thresholds) {
  const rows = [];
  for (const r of register || []) {
    if (!r || r.status === 'closed' || !Number.isFinite(+r.prob)) continue;
    const k = riskClass(+r.prob, rec.risk.classes), prob = k === 'vlow' ? 0 : rec.risk.classes[k];
    const coef = rec.risk.impact[r.weather || r.ml == null ? 1 : impactBand(r.ml)] ?? 1, score = Math.round(prob / 20 * coef * 100) / 100;
    const now = bandOf(score, rec.thresholds), old = bandOf(score, was);
    rows.push({ id: r.id, name: r.name || '', prob, coef, score, was: old, now, changed: old !== now });
  }
  return { rows, changed: rows.filter(r => r.changed).length };
}
