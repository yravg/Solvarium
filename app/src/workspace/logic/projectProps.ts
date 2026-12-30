// F23 Project properties: the record kept on the project (api.setExt('F23'), saved with every version) for what the day-grid project has no field for,
// and the conversions between the dialog and the fields it does have (name, data date, target finish = deadlineWd, main calendar). Pure.
//
//   normalizeProps(rec)                       untrusted saved record -> complete record (defaults: 08:00, critical 0 h on finish float, 5 wd, decimals 2 ...)
//                                             W-01 text fields kept for the dialog only (no engine reads them): defaultTeam, keyNumber, ifcPath, chat, currentUser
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
//   checkProjectCode(code, others, opt)       T-05 live rule check of a project code: 1 to 20 characters, letters digits - _ only, not used by another project (ASSUMED rules)
//   newProjectPayload(E, o)                   the engine project of the New project step: an empty plan with a root phase
import { wdBefore } from '../../engine/engine.js';
import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { DEFAULT_BASIS } from './critThreshold.ts';
import { runScheme, DEFAULT_SCHEME } from '../../analysis/quality/metrics.ts';
import { scheduleOf } from '../../analysis/quality/schedule.ts';
import { impactBand } from '../../analysis/risk/bands.ts';

export const PROPS_DEFAULTS = Object.freeze({
  dataTime: '08:00', targetTime: '08:00', critical: { hours: 0, basis: DEFAULT_BASIS }, defaultDur: 5, autoRecalc: true, incremental: true,
  format: { date: 'dd/mm/yyyy', time: 'HH:mm', decimals: 2 }, baseline: { code: '', version: '', storage: '' },
  thresholds: { highFloat: 44, upper: 20, average: 8 }, risk: { classes: { vhigh: 80, high: 60, average: 40, low: 20 }, impact: [1, 2, 3, 4, 5] },
  portfolio: { member: false, name: '', priority: 50, manager: '', include: true, share: false, lock: false },
});
const time = (v: any, d: any) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : d);
const text = (v: any) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const nonNeg = (v: any, d: any) => (Number.isFinite(+v) && +v >= 0 && v !== '' && v !== null ? +v : d);
export function normalizeProps(rec?: any) {
  const r = rec && typeof rec === 'object' ? rec : {}, D = PROPS_DEFAULTS;
  const c = r.critical || {}, f = r.format || {}, b = r.baseline || {}, th = r.thresholds || {}, rk = r.risk || {}, cl = rk.classes || {}, pf = r.portfolio || {};
  return {
    dataTime: time(r.dataTime, D.dataTime), targetTime: time(r.targetTime, D.targetTime),
    critical: { hours: nonNeg(c.hours, 0), basis: c.basis === 'start' || c.basis === 'finish' ? c.basis : DEFAULT_BASIS },
    defaultDur: Math.round(nonNeg(r.defaultDur, 5)), autoRecalc: r.autoRecalc !== false, incremental: r.incremental !== false,
    format: { date: ['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd', 'dd-Mon-yy'].includes(f.date) ? f.date : D.format.date, time: f.time === 'none' ? 'none' : 'HH:mm', decimals: Math.max(0, Math.min(6, Math.round(nonNeg(f.decimals, 2)))) },
    baseline: { code: String(b.code || ''), version: String(b.version || ''), storage: String(b.storage || '') },
    thresholds: { highFloat: nonNeg(th.highFloat, 44), upper: nonNeg(th.upper, 20), average: nonNeg(th.average, 8) },
    risk: { classes: { vhigh: nonNeg(cl.vhigh, 80), high: nonNeg(cl.high, 60), average: nonNeg(cl.average, 40), low: nonNeg(cl.low, 20) }, impact: Array.isArray(rk.impact) && rk.impact.length === 5 ? rk.impact.map((x: any) => nonNeg(x, 1)) : D.risk.impact.slice() },
    defaultTeam: text(r.defaultTeam), keyNumber: text(r.keyNumber), ifcPath: text(r.ifcPath), chat: r.chat === true, currentUser: text(r.currentUser),
    portfolio: { member: !!pf.member, name: String(pf.name || ''), priority: Math.max(1, Math.min(100, Math.round(nonNeg(pf.priority, 50)) || 50)), manager: String(pf.manager || ''), include: pf.include !== false, share: !!pf.share, lock: !!pf.lock },
  };
}

const utc = (iso: any) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
export const dayOf = (iso: any, startIso: any) => { const a = utc(iso), b = utc(startIso); return a == null || b == null ? null : Math.round((a - b) / 86400000); };
export const isoOf = (day: any, startIso: any) => { const b = utc(startIso); return b == null || day == null ? '' : new Date(b + day * 86400000).toISOString().slice(0, 10); };
const mainCal = (project: any) => project.calendars && project.calendars[project.defaultCal];
/** the engine's deadlineWd = working days of the main calendar up to and including the finish day (makespanWd counts them the same way) */
export const deadlineWdOf = (project: any, finishDay: any) => { const c = mainCal(project); return c && finishDay != null && finishDay >= 0 ? wdBefore(c, Math.min(finishDay + 1, c.horizon + 1)) : null; };
export function finishDayOfWd(project: any, wd: any) {
  const c = mainCal(project); if (!c || wd == null) return null;
  for (let d = 0; d <= c.horizon + 1; d++) if (wdBefore(c, d) >= wd) return d - 1;
  return null;
}

export function floatRows(app: any) {
  const p = app.project, spider = app.spiderOn && app.spiderOn();
  const a: any = spider && p.spiderSource ? spiderAnalysis(p) : null;
  if (a && a.ok && !a.stale) return a.rows.filter((r: any) => !r.hammock).map((r: any) => ({ id: r.code, tfH: r.tfH, ffH: r.finFloatH, tfWd: r.tfD }));
  const cpm = app.baseline || {};
  return p.activities.map((x: any) => { const tf = (cpm.TF || {})[x.id]; return { id: x.id, tfH: tf == null ? null : tf * 8, ffH: tf == null ? null : tf * 8, tfWd: tf }; });
}
export const criticalCount = (rows: any[], c: any) => rows.filter(r => { const v = c.basis === 'start' ? r.tfH : r.ffH; return v != null && v <= c.hours + 1e-9; }).length;
export const LIMIT_STEPS = [0, 8, 16, 40, 80];
export const limitStrip = (rows: any[], basis: any, steps = LIMIT_STEPS) => steps.map(hours => ({ hours, n: criticalCount(rows, { hours, basis }) }));
export const thresholdCounts = (rows: any[], t: any) => ({
  highFloat: rows.filter(r => r.tfWd != null && r.tfWd > t.highFloat).length,
  upper: rows.filter(r => r.tfWd != null && r.tfWd > t.upper).length,
  average: rows.filter(r => r.tfWd != null && r.tfWd > t.average && r.tfWd <= t.upper).length,
});

export const RISK_CLASSES = ['vhigh', 'high', 'average', 'low', 'vlow'];
export function riskClass(p: number, classes: any) {
  if (p >= classes.vhigh) return 'vhigh';
  if (p >= classes.high) return 'high';
  if (p >= classes.average) return 'average';
  if (p >= classes.low) return 'low';
  return 'vlow';
}
export function rebandRegister(register: any, classes: any) {
  const out = Object.fromEntries(RISK_CLASSES.map(k => [k, 0]));
  for (const r of register || []) if (r && r.status !== 'closed' && Number.isFinite(+r.prob)) out[riskClass(+r.prob, classes)]++;
  return out;
}

// New project starter templates (owner request, 2026-10-05: "like FinMat / SDPM Layout"): a few built-in starting
// points shown in the New project step 1 "Start from" picker, next to Blank. Each builds its own activities/resources on
// the calendars newProjectPayload already makes; `blank` keeps exactly the old one-root-phase-milestone behaviour.
export const NEW_PROJECT_TEMPLATES = [
  { id: 'blank', labelKey: 'ws.props.from_blank' },
  { id: 'civil', labelKey: 'ws.props.from_civil' },
  { id: 'marine', labelKey: 'ws.props.from_marine' },
];

const pr = (s: string) => s.split(',').filter(Boolean).map(tok => {
  const m = tok.trim().match(/^(\d+)(FS|SS|FF|SF)?([+-]\d+)?$/)!;
  return { id: 'A' + m[1], type: m[2] || 'FS', lag: m[3] ? parseInt(m[3], 10) : 0 };
});
const act = (id: string, name: string, dur: number, preds: any[], req?: any, crash?: any): any => ({ id, name, dur, preds, req: req || {}, crash: crash || null });
const byWbs = (acts: any[], wbsMap: Record<string, string[]>) => { for (const [w, list] of Object.entries(wbsMap)) for (const id of list) { const a = acts.find(x => x.id === id); if (a) a.wbs = w; } return acts; };

// Civil / building template: the engine's own buildConstruction() sample (engine/engine.js), as a starter rather than a read-only demo.
function civilActivities() {
  const acts = [
    act('A1', 'Notice to proceed', 0, [], {}),
    act('A2', 'Mobilise & site setup', 5, pr('1'), { LAB: 3 }),
    act('A3', 'Site clearing', 6, pr('2'), { LAB: 4, EXC: 1 }),
    act('A4', 'Bulk excavation — zone A', 8, pr('3'), { EXC: 2, LAB: 3 }, { maxCut: 2, costPerDay: 1800 }),
    act('A5', 'Bulk excavation — zone B', 7, pr('3'), { EXC: 2, LAB: 3 }),
    act('A6', 'Drainage trenching', 6, pr('4SS+3'), { EXC: 1, LAB: 2 }),
    act('A7', 'Piling — zone A', 9, pr('4'), { PIL: 1, LAB: 2 }, { maxCut: 2, costPerDay: 2600 }),
    act('A8', 'Piling — zone B', 8, pr('5'), { PIL: 1, LAB: 2 }),
    act('A9', 'Pile caps & beams A', 7, pr('7'), { LAB: 4, CRP: 2 }),
    act('A10', 'Pile caps & beams B', 6, pr('8'), { LAB: 4, CRP: 2 }),
    act('A11', 'U/G drainage install', 5, pr('6'), { LAB: 3 }),
    act('A12', 'Ground slab A', 6, pr('9,11'), { LAB: 4, CRP: 2 }),
    act('A13', 'Ground slab B', 6, pr('10,11'), { LAB: 4, CRP: 2 }),
    act('A14', 'Steel frame A', 10, pr('12'), { STL: 2 }, { maxCut: 3, costPerDay: 2200 }),
    act('A15', 'Steel frame B', 9, pr('13'), { STL: 2 }),
    act('A16', 'Roof structure', 8, pr('14,15'), { STL: 2, CRP: 1 }, { maxCut: 2, costPerDay: 2400 }),
    act('A17', 'Roof covering', 6, pr('16'), { LAB: 2, CRP: 2 }),
    act('A18', 'Envelope — elevation A', 9, pr('14'), { LAB: 3, CRP: 2 }),
    act('A19', 'Envelope — elevation B', 8, pr('15'), { LAB: 3, CRP: 2 }),
    act('A20', 'Windows & doors', 6, pr('18,19'), { CRP: 2 }),
    act('A21', 'MEP first fix A', 8, pr('14'), { MEP: 2 }),
    act('A22', 'MEP first fix B', 7, pr('15'), { MEP: 2 }),
    act('A23', 'Internal partitions', 8, pr('17,18'), { CRP: 3, LAB: 2 }),
    act('A24', 'Plastering & linings', 7, pr('23,22'), { LAB: 4 }, { maxCut: 2, costPerDay: 1500 }),
    act('A25', 'MEP second fix', 7, pr('21,22,23SS+3'), { MEP: 3 }),
    act('A26', 'Floor finishes', 6, pr('24'), { LAB: 3, CRP: 1 }),
    act('A27', 'Decorations', 5, pr('24FS+2'), { LAB: 3 }),
    act('A28', 'External works', 9, pr('20,6'), { LAB: 4, EXC: 1 }, { maxCut: 3, costPerDay: 900 }),
    act('A29', 'Test & commissioning', 6, pr('25,26,27'), { MEP: 2 }, { maxCut: 2, costPerDay: 2000 }),
    act('A30', 'Handover', 0, pr('28,29'), {}),
  ];
  return byWbs(acts, {
    'Set-up & enabling': ['A1', 'A2', 'A3'],
    'Groundworks & foundations': ['A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13'],
    'Superstructure': ['A14', 'A15', 'A16', 'A17'],
    'Envelope': ['A18', 'A19', 'A20'],
    'Internals & MEP': ['A21', 'A22', 'A23', 'A24', 'A25', 'A26', 'A27'],
    'Externals & handover': ['A28', 'A29', 'A30'],
  });
}
const CIVIL_RES = [
  { id: 'LAB', name: 'Laborers', cap: 8, rate: 220, color: '#3E7CB1' },
  { id: 'EXC', name: 'Excavators', cap: 2, rate: 600, color: '#C88A2D' },
  { id: 'PIL', name: 'Piling rig', cap: 1, rate: 1400, color: '#B04A5A' },
  { id: 'CRP', name: 'Carpenters', cap: 4, rate: 260, color: '#2F6B4F' },
  { id: 'STL', name: 'Steel crew', cap: 3, rate: 340, color: '#7D5BA6' },
  { id: 'MEP', name: 'MEP crew', cap: 3, rate: 310, color: '#4A8C8C' },
];

// Offshore marine T&I template (two wellhead platforms, HLV/support spread): the owner's own domain (P1 / P5 style campaigns).
function marineActivities() {
  const acts = [
    act('A1', 'Notice to proceed', 0, [], {}),
    act('A2', 'Mobilise installation spread', 4, pr('1'), { CREW: 6 }),
    act('A3', 'Mobilise support vessels', 3, pr('1'), { CREW: 4 }),
    act('A4', 'Transit to field', 2, pr('2,3'), { HLV: 1, PLB: 1 }),
    act('A5', 'Survey & positioning — WHP-1', 1, pr('4'), { CREW: 4 }),
    act('A6', 'Pile driving — WHP-1', 3, pr('5'), { HLV: 1, CREW: 6 }),
    act('A7', 'Jacket installation — WHP-1', 2, pr('6'), { HLV: 1, CREW: 6 }),
    act('A8', 'Topside lift — WHP-1', 2, pr('7'), { HLV: 1, CREW: 6 }),
    act('A9', 'Hook-up & commissioning — WHP-1', 4, pr('8'), { DSV: 1, CREW: 8 }),
    act('A10', 'Survey & positioning — WHP-2', 1, pr('4'), { CREW: 4 }),
    act('A11', 'Pile driving — WHP-2', 3, pr('10'), { HLV: 1, CREW: 6 }),
    act('A12', 'Jacket installation — WHP-2', 2, pr('11'), { HLV: 1, CREW: 6 }),
    act('A13', 'Topside lift — WHP-2', 2, pr('12'), { HLV: 1, CREW: 6 }),
    act('A14', 'Hook-up & commissioning — WHP-2', 4, pr('13'), { DSV: 1, CREW: 8 }),
    act('A15', 'Pre-commissioning & system test', 3, pr('9,14'), { CREW: 6 }),
    act('A16', 'Demobilise spread', 2, pr('15'), { HLV: 1, PLB: 1, CREW: 6 }),
    act('A17', 'Handover', 0, pr('16'), {}),
  ];
  return byWbs(acts, {
    'Mobilisation': ['A1', 'A2', 'A3', 'A4'],
    'WHP-1 installation': ['A5', 'A6', 'A7', 'A8', 'A9'],
    'WHP-2 installation': ['A10', 'A11', 'A12', 'A13', 'A14'],
    'Commissioning & demobilisation': ['A15', 'A16', 'A17'],
  });
}
const MARINE_RES = [
  { id: 'HLV', name: 'Heavy-lift vessel', cap: 1, rate: 45000, color: '#2F6B8C' },
  { id: 'PLB', name: 'Pipe / support barge', cap: 1, rate: 18000, color: '#B5542A' },
  { id: 'DSV', name: 'Dive support vessel', cap: 1, rate: 22000, color: '#7D5BA6' },
  { id: 'CREW', name: 'Installation crew', cap: 20, rate: 180, color: '#3E7CB1' },
];

/** o: { code, name, dataDate (yyyy-mm-dd), targetDate, calendar, template } -> engine project: day 0 = the data date,
 *  deadlineWd from the target. `template` picks the starting activities/resources ('blank' default: a root phase milestone). */
export function newProjectPayload(E: any, o: any) {
  const d0 = utc(o.dataDate); if (d0 == null) throw new Error('data date must be yyyy-mm-dd');
  const days = o.targetDate ? Math.max(0, dayOf(o.targetDate, o.dataDate) ?? 0) : 30;
  const wd = (new Date(d0).getUTCDay() + 6) % 7; // weekday of day 0, Monday = 0
  const root = String(o.name || o.code || 'Project');
  const tplActs = o.template === 'civil' ? civilActivities() : o.template === 'marine' ? marineActivities() : null;
  const tplRes = o.template === 'civil' ? CIVIL_RES : o.template === 'marine' ? MARINE_RES : [];
  const H = Math.max(tplActs ? 260 : 60, days + 60);
  const cal = E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], wd, H), all7 = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], wd, H);
  const main = o.calendar === 'all7' ? 'all7' : 'wd5', mainCal = main === 'all7' ? all7 : cal;
  const activities = tplActs ? tplActs.map((a: any) => ({ ...a, cal: main })) : [{ id: 'A1', name: root, dur: 0, preds: [], req: {}, crash: null, cal: main, wbs: root }];
  const p = {
    key: 'custom', name: root, unit: 'wd', horizon: H, defaultCal: main, // 'custom' like an import: every screen treats it as a saved project
    calendars: { wd5: cal, all7 },
    resources: tplRes,
    activities,
    dayCost: 0, deadlineWd: o.targetDate ? wdBefore(mainCal, days + 1) : null, penaltyPerDay: 0, currency: '£',
  };
  return p;
}

// ---------------------------------------------------------------- Additional page: DCMA bands, time units
/** The metric set of the version (the one the health check uses) with its bands: [{ code, name, pass, warn, now, status }] */
export function dcmaBands(project: any, cpm: any, scheme?: any) {
  const s = scheduleOf(project, cpm);
  if (!s) return [];
  return runScheme(scheme || (project.assurance && project.assurance.scheme) || DEFAULT_SCHEME, s).rows
    .filter((r: any) => r.result !== 'report')
    .map((r: any) => ({ code: r.def.code, name: r.def.name, pass: r.def.bands ? r.def.bands.pass : null, warn: r.def.bands ? r.def.bands.warn : null, now: r.text, status: r.result }));
}
export function timeUnits(project: any) {
  const c = mainCal(project);
  return { hpd: (c && c.hoursPerDay) || 8, deadline: project.deadlineWd == null ? null : project.deadlineWd, ld: project.penaltyPerDay || 0, dayCost: project.dayCost || 0 };
}

// ---------------------------------------------------------------- Portfolio page: the programme of F75
export function portfolioView(project: any) {
  const prog = project && project.ext && project.ext.F75;
  if (!prog || !Array.isArray(prog.members)) return { name: '', members: [] };
  const rank = (m: any) => (prog.priority && prog.priority[m.id] != null ? prog.priority[m.id] : 1e9);
  return { name: String(prog.name || ''), members: prog.members.map((m: any, i: number) => ({ id: m.id, name: m.name || m.id, version: m.version || '', priority: rank(m) === 1e9 ? null : rank(m), i })).sort((a: any, b: any) => (a.priority ?? 1e9) - (b.priority ?? 1e9) || a.i - b.i) };
}

// ---------------------------------------------------------------- Common risks page: the live re-band per risk
const bandOf = (score: number, lim: any) => (score >= lim.upper ? 'upper' : score >= lim.average ? 'average' : 'low');
/** score = probability class % / 20 x the impact coefficient of the risk's impact band; band against { upper, average } (rec.thresholds) and the old limits `was` */
export function rebandTable(register: any, rec: any, was: any = PROPS_DEFAULTS.thresholds) {
  const rows: any[] = [];
  for (const r of register || []) {
    if (!r || r.status === 'closed' || !Number.isFinite(+r.prob)) continue;
    const k = riskClass(+r.prob, rec.risk.classes), prob = k === 'vlow' ? 0 : rec.risk.classes[k];
    const coef = rec.risk.impact[r.weather || r.ml == null ? 1 : impactBand(r.ml)] ?? 1, score = Math.round(prob / 20 * coef * 100) / 100;
    const now = bandOf(score, rec.thresholds), old = bandOf(score, was);
    rows.push({ id: r.id, name: r.name || '', prob, coef, score, was: old, now, changed: old !== now });
  }
  return { rows, changed: rows.filter(r => r.changed).length };
}

export const PROJECT_CODE_MAX = 20;
/**
 * T-05 the rules of a project code, checked while typing. ASSUMED (Spider does not document them): 1 to 20 characters, letters, digits, - and _ only,
 * not used by another project of the portfolio (upper case compared, as the code is stored). opt.unique = false skips the portfolio rule (the baseline
 * code names another project on purpose), opt.allowEmpty = true accepts an empty value (an optional field).
 * -> { ok, rules: { len, chars, unique }, key: 'empty' | 'long' | 'space' | 'char' | 'dup' | '', bad (the first bad character) }
 */
export function checkProjectCode(code: any, others: any[] = [], opt: any = {}) {
  const c = String(code == null ? '' : code);
  if (c === '' && opt.allowEmpty) return { ok: true, rules: { len: true, chars: true, unique: true }, key: '', bad: '' };
  const bad = [...c].find(ch => !/[A-Za-z0-9_-]/.test(ch)) || '';
  const rules = { len: c.length >= 1 && c.length <= PROJECT_CODE_MAX, chars: !bad, unique: opt.unique === false || !c || !others.some(o => String(o).toUpperCase() === c.toUpperCase()) };
  const key = c.length === 0 ? 'empty' : c.length > PROJECT_CODE_MAX ? 'long' : /\s/.test(bad) ? 'space' : bad ? 'char' : !rules.unique ? 'dup' : '';
  return { ok: rules.len && rules.chars && rules.unique, rules, key, bad };
}

/** T-05 loading state: the uniqueness rule needs the portfolio list. `open` = the saved project version that is open ({ id }), null for an unsaved one: pending until the list holds its row. */
export const portfolioPending = (open: any, rows: any) => !!open && !(rows || []).some((r: any) => r.id === open.id);
