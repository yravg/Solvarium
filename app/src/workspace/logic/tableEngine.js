// F09 table engine: one field catalogue per object view (activities, links, resources, calendars, assignments) with Spider alternative names,
// groups and modifier families, the row model (filter -> sort inside the WBS parent -> phase rows -> collapse / expand level), cell editing with
// validation (the same rules as the property dialog: activityProps.applyProps), autofit and selection statistics. Pure; the window renders it.
//
//   catalog(view, project, ctx)         -> [field]  field = { key, name, alt, group, type, num, unit, editable, w, mods: { exp, cmp, risk }, get(row, mod) }
//   rowsOf(view, project)               -> the object rows (activities, link rows, resources, calendars, assignment rows), each with a stable `id`
//   buildRows(view, project, opts, ctx) -> [{ kind: 'row' | 'group', ... }]   opts = { filterIds, sort: { key, dir }, structure: 'wbs'|'none', collapsed, level }
//   editCell(view, project, rowId, key, text, ctx) -> { project, error }   project = the edited copy (or the input with an error)
// Object views (materials, cost components, cost centres) are in tableObjects.js; opts.sort is one { key, dir, col } or a list of them (multi-column).
//   colId / parseCol                   'cost|actual|baseline' <-> { key, exp, cmp }
//   autofit(field, rows, fmt), stats(values), formatValue(field, v)
// ctx = { E, cpm, day0, fmtDay(day), unit, compared (a CPM-shaped { S, F } to compare with), spider (true with a Spider source), uf (userFields.computeTable) }
import { applyProps, propsOf, activityState, dphOf } from './activityProps.js';
import { cloneProject, workDaysBetween } from './projectEdit.js';
import { extOf, setUserValue, coerce, display as ufDisplay } from './userFields.js';
import { pathChain, levelOf, groupKeyOf } from '../../analysis/gantt/filters.js';
import { drivingPreds } from '../../analysis/forensics/windows.js';
import { isoOfDay } from '../../util/dates.js';
import { OBJECT_VIEWS, objectCols, objectFields, objectRows, editObject } from './tableObjects.js';

export const VIEWS = ['activities', 'links', 'resources', 'calendars', 'assignments', ...OBJECT_VIEWS];
export const GROUPS = ['primary', 'assign', 'materials', 'reserves', 'investment', 'eva', 'risk', 'other', 'user'];
export const EXP_MODS = ['plan', 'remaining', 'actual', 'cumulative', 'fixed', 'perHour', 'perVolume', 'profile'];
export const CMP_MODS = ['current', 'baseline', 'compared', 'difference'];
export const RISK_MODS = ['probable', 'optimistic', 'pessimistic'];

export const colId = (c) => [c.key, c.exp && c.exp !== 'plan' ? c.exp : '', c.cmp && c.cmp !== 'current' ? c.cmp : ''].join('|').replace(/\|+$/, '');
export const parseCol = (id) => { const [key, exp, cmp] = String(id).split('|'); return { key, exp: exp || 'plan', cmp: cmp || 'current' }; };

const done = (a) => (a.status === 'Complete' ? a.dur : a.status === 'Active' ? Math.max(0, a.dur - (a.remain != null ? a.remain : a.dur)) : 0);
const rem = (a) => (a.status === 'Complete' ? 0 : a.status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.dur);
const costPlan = (p, a) => Object.entries(a.req || {}).reduce((s, [r, u]) => { const res = (p.resources || []).find(x => x.id === r); return s + u * ((res && res.rate) || 0) * (a.dur || 0); }, 0);
const volOf = (a) => (a.volume != null ? a.volume : a.spider && a.spider.volPlan != null ? a.spider.volPlan : null);
const calOf = (p, a) => (p.calendars || {})[a.cal || p.defaultCal] || (p.calendars || {})[p.defaultCal];

/** Which modifier families a project can honour, with the reason when not (shown disabled in the chooser). */
export function modAvailability(project, ctx = {}) {
  const acts = project.activities || [];
  return {
    fixed: acts.some(a => a.fixedCost != null) ? '' : 'no fixed costs in this project',
    profile: 'cost profiles are not part of the day-grid model',
    perVolume: acts.some(a => volOf(a) != null) ? '' : 'no volumes in this project',
    baseline: acts.some(a => a.blStart != null || a.blFinish != null) ? '' : 'no baseline dates (import a P6 file with a baseline)',
    compared: ctx.compared && ctx.compared.S ? '' : 'no compared schedule (accept an agent proposal or restore a scenario)',
    difference: acts.some(a => a.blStart != null) || (ctx.compared && ctx.compared.S) ? '' : 'needs a baseline or a compared schedule',
    risk: 'needs a Monte Carlo run (Risk)',
  };
}

// expenditure modifier of a plan value (cost or volume) on one activity
function expVal(p, a, plan, mod, ctx) {
  if (plan == null) return null;
  const f = a.dur > 0 ? done(a) / a.dur : (a.status === 'Complete' ? 1 : 0);
  switch (mod) {
    case 'actual': return plan * f;
    case 'remaining': return plan * (1 - f);
    case 'cumulative': return plan;
    case 'fixed': return a.fixedCost != null ? a.fixedCost : 0;
    case 'perHour': { const h = (a.dur || 0) * ((ctx.hpd && ctx.hpd(a)) || 8); return h ? plan / h : null; }
    case 'perVolume': { const v = volOf(a); return v ? plan / v : null; }
    default: return plan;
  }
}
// comparison modifier of a day-index date or a duration
function cmpDay(p, a, cur, kind, mod, ctx) {
  if (mod === 'current' || !mod) return cur;
  const bl = kind === 'start' ? a.blStart : kind === 'finish' ? (a.blFinish != null ? (a.dur > 0 ? a.blFinish - 1 : a.blFinish) : null) : (a.blStart != null && a.blFinish != null ? workDaysBetween(calOf(p, a), a.blStart, a.blFinish) : null);
  const cmpv = ctx.compared && ctx.compared.S ? (kind === 'start' ? ctx.compared.S[a.id] : kind === 'finish' ? (ctx.compared.F[a.id] != null ? (a.dur > 0 ? ctx.compared.F[a.id] - 1 : ctx.compared.F[a.id]) : null) : (ctx.compared.F[a.id] != null ? workDaysBetween(calOf(p, a), ctx.compared.S[a.id], ctx.compared.F[a.id]) : null)) : null;
  if (mod === 'baseline') return bl != null ? bl : null;
  if (mod === 'compared') return cmpv != null ? cmpv : null;
  const ref = bl != null ? bl : cmpv;
  if (ref == null || cur == null) return null;
  return kind === 'dur' ? cur - ref : (cur >= ref ? workDaysBetween(calOf(p, a), ref, cur) : -workDaysBetween(calOf(p, a), cur, ref)); // difference in working days, + = later
}

/** The field catalogue of a view. Every field: key (stable), name, alt (Spider field name), group, type, editable, default width. */
export function catalog(view, project, ctx = {}) {
  const F = (key, name, alt, group, type, o = {}) => ({ key, name, alt, group, type, num: type === 'number' || type === 'duration' || type === 'money', editable: false, w: 90, mods: {}, ...o });
  const cpm = ctx.cpm || {}, unit = ctx.unit || 'wd';
  if (view === 'activities') {
    const S = (a) => (cpm.S ? cpm.S[a.id] : null), Fi = (a) => (cpm.F && cpm.F[a.id] != null ? (a.dur > 0 ? cpm.F[a.id] - 1 : cpm.F[a.id]) : null);
    const list = [
      F('id', 'ID', 'Code', 'primary', 'text', { editable: !ctx.spider, w: 64, frozen: true, form: 'code' }),
      F('name', 'Activity', 'Name', 'primary', 'text', { editable: true, w: 220, frozen: true, form: 'name' }),
      F('shortName', 'Short name', 'ShortName', 'primary', 'text', { editable: true, w: 90, form: 'shortName' }),
      F('dur', 'Dur', 'DurPlan', 'primary', 'duration', { editable: true, w: 56, unit, form: 'dur', mods: { cmp: true, risk: true }, get: (a, m) => cmpDay(project, a, a.dur, 'dur', m.cmp, ctx) }),
      F('durFact', 'Duration, fact', 'DurFact', 'primary', 'duration', { w: 64, unit, get: (a) => done(a) }),
      F('durSum', 'Duration, total', 'DurSum', 'primary', 'duration', { w: 64, unit, get: (a) => done(a) + rem(a) }),
      F('remain', 'Duration, remaining', 'DurRem', 'primary', 'duration', { w: 64, unit, get: (a) => rem(a) }),
      F('start', 'Start', 'Start', 'primary', 'date', { w: 84, mods: { cmp: true }, get: (a, m) => cmpDay(project, a, S(a), 'start', m.cmp, ctx) }),
      F('finish', 'Finish', 'Fin', 'primary', 'date', { w: 84, mods: { cmp: true, risk: true }, get: (a, m) => cmpDay(project, a, Fi(a), 'finish', m.cmp, ctx) }),
      F('snet', 'Start [NET]', 'StartDir', 'primary', 'isodate', { editable: true, w: 96, form: 'snet' }),
      F('fnlt', 'Finish [NLT]', 'FinDir', 'primary', 'isodate', { editable: true, w: 96, form: 'fnlt' }),
      F('cal', 'Calendar', 'Calen', 'primary', 'enum', { editable: true, w: 80, form: 'cal', options: Object.values(project.calendars || {}).map(c => ({ value: c.id, label: c.id + ' · ' + (c.name || c.id) })) }),
      F('alap', 'Scheduling', 'Alap', 'primary', 'enum', { editable: true, w: 70, form: 'alap', options: [{ value: 'ASAP', label: 'ASAP' }, { value: 'ALAP', label: 'ALAP' }], get: (a) => ([a.cstr, a.cstr2].some(c => c && c.type === 'ALAP') ? 'ALAP' : 'ASAP') }),
      F('dph', 'Type', 'DPH', 'primary', 'enum', { editable: true, w: 80, form: 'dph', options: ['Duration', 'Productivity', 'Milestone', 'Hammock'].map(v => ({ value: v, label: v })), get: (a) => dphOf(a) }),
      F('priority', 'Priority', 'Prior', 'primary', 'number', { editable: true, w: 60, form: 'priority' }),
      F('volume', 'Volume', 'VolPlan', 'primary', 'number', { editable: true, w: 70, form: 'volume', mods: { exp: true }, get: (a, m) => expVal(project, a, volOf(a), m.exp, ctx) }),
      F('volFact', 'Volume, fact', 'VolFact', 'primary', 'number', { w: 70, get: (a) => expVal(project, a, volOf(a), 'actual', ctx) }),
      F('volSum', 'Volume, total', 'VolSum', 'primary', 'number', { w: 70, get: (a) => volOf(a) }),
      F('volUnit', 'Volume unit', 'Unit', 'primary', 'text', { editable: true, w: 60, form: 'volUnit' }),
      F('wbs', 'WBS', 'WBS', 'primary', 'text', { editable: true, w: 160, form: 'wbs' }),
      F('state', 'State', 'State', 'primary', 'text', { w: 86, get: (a) => ({ notStarted: 'Not started', inProgress: 'In progress', interrupted: 'Interrupted', completed: 'Completed', cancelled: 'Cancelled' })[activityState(a, project).key] }),
      F('factStart', 'FactStart', 'FactStart', 'primary', 'isodate', { editable: true, w: 96, form: 'factStart' }),
      F('factFin', 'FactFin', 'FactFin', 'primary', 'isodate', { editable: true, w: 96, form: 'factFin' }),
      F('color', 'Colour', 'Color', 'primary', 'color', { editable: true, w: 70, form: 'color' }),
      F('notes', 'Notes', 'Notes', 'primary', 'text', { editable: true, w: 160, form: 'notes' }),
      F('tf', 'TF', 'Reserv', 'reserves', 'duration', { w: 48, unit, get: (a) => (cpm.TF ? cpm.TF[a.id] : null) }),
      F('ff', 'Free float', 'f_FreeReservH', 'reserves', 'duration', { short: 'FF', w: 56, unit, get: (a) => (ctx.ff ? ctx.ff[a.id] : null) }),
      F('critical', 'Critical', 'f_Critical', 'reserves', 'bool', { w: 56, get: (a) => !!(cpm.critical && (cpm.critical.has ? cpm.critical.has(a.id) : cpm.critical[a.id])) }),
      F('cost', 'Cost', 'CostPlan', 'investment', 'money', { w: 84, mods: { exp: true }, get: (a, m) => expVal(project, a, costPlan(project, a), m.exp, ctx) }),
      F('costFact', 'Cost, fact', 'CostFact', 'investment', 'money', { w: 84, get: (a) => expVal(project, a, costPlan(project, a), 'actual', ctx) }),
      F('costTotal', 'Cost, total', 'CostTotal', 'investment', 'money', { w: 84, get: (a) => costPlan(project, a) }),
      F('crashCut', 'Crash max cut', 'CrashCut', 'investment', 'duration', { editable: true, w: 64, unit, form: 'crashCut', get: (a) => (a.crash ? a.crash.maxCut : null) }),
      F('crashCost', 'Crash cost / day', 'CrashCost', 'investment', 'money', { editable: true, w: 80, form: 'crashCost', get: (a) => (a.crash ? a.crash.costPerDay : null) }),
      F('bac', 'BAC', 'BAC', 'eva', 'money', { w: 84, get: (a) => costPlan(project, a) }),
      F('ev', 'Earned value', 'EV', 'eva', 'money', { w: 84, get: (a) => expVal(project, a, costPlan(project, a), 'actual', ctx) }),
      F('pv', 'Planned value', 'PV', 'eva', 'money', { w: 84, get: (a) => { const s = S(a), dd = project.dataDate | 0, c = costPlan(project, a); if (s == null || !a.dur) return s != null && s < dd ? c : 0; return c * Math.min(1, workDaysBetween(calOf(project, a), s, Math.max(s, dd)) / a.dur); } }),
      F('sv', 'Schedule variance', 'SV', 'eva', 'money', { w: 84, get: (a, m, row) => null }),
      F('codes', 'Activity code', 'Code1', 'other', 'text', { w: 90, get: (a) => (a.codes || [])[1] || (a.codes || [])[0] || '' }),
      F('preds', 'Predecessors', 'Preds', 'other', 'text', { w: 120, get: (a) => (a.preds || []).map(l => l.id + ((l.type && l.type !== 'FS') ? l.type : '') + (l.lag ? (l.lag > 0 ? '+' : '') + l.lag : '')).join(', ') }),
      F('change', 'Change', 'Change', 'other', 'duration', { w: 64, unit, get: (a) => (ctx.compared && ctx.compared.F && cpm.F && ctx.compared.F[a.id] != null ? cmpDay(project, a, Fi(a), 'finish', 'difference', { ...ctx, compared: ctx.compared }) : null) }),
    ];
    const sv = list.find(f => f.key === 'sv'); sv.get = (a) => { const ev = list.find(f => f.key === 'ev').get(a, {}), pv = list.find(f => f.key === 'pv').get(a, {}); return ev - pv; };
    for (const r of project.resources || []) list.push(F('req.' + r.id, r.id + ' u', 'Number:' + r.id, 'assign', 'number', { editable: true, w: 56, res: r.id, get: (a) => (a.req || {})[r.id] || 0 }));
    for (const k of ['materials']) if ((project.materials || []).length) list.push(F('mat', 'Materials', 'Materials', k, 'text', { w: 120, get: () => '' }));
    const ext = extOf(project);
    for (const d of ext.fields) list.push(F('uf.' + d.code, d.name, d.code, 'user', d.type === 'number' || d.type === 'signal' ? 'number' : d.type === 'date' ? 'isodate' : d.type === 'enum' ? 'enum' : 'text', {
      editable: !d.byFormula, w: 96, uf: d, options: d.type === 'enum' ? (d.options || []).map(o => ({ value: String(o.value), label: o.label || String(o.value) })) : undefined,
      get: (a) => { const v = ctx.uf ? (ctx.uf.values.get(a.id) || {})[d.code] : (ext.values[a.id] || {})[d.code]; return v instanceof Error ? v : v; },
    }));
    for (const f of list) { const rn = ext.renames[f.alt] || ext.renames[f.name]; if (rn && rn.alt) f.name = rn.alt; if (rn && rn.short) f.short = rn.short;
      const el = rn && rn.enumLabels; if (!el) continue; // enum labels of a standard field: display only, stored values keep the standard name
      if (f.options) f.options = f.options.map(o => ({ ...o, label: el[o.value] || o.label }));
      else if (f.key === 'state') { const g = f.get; f.get = (a, m) => { const v = g(a, m); return el[v] || v; }; } }
    return list;
  }
  if (view === 'links') return [
    F('from', 'From', 'PredCode', 'primary', 'text', { w: 70, frozen: true }), F('to', 'To', 'SuccCode', 'primary', 'text', { w: 70, frozen: true }),
    F('fromName', 'Predecessor', 'PredName', 'primary', 'text', { w: 180 }), F('toName', 'Successor', 'SuccName', 'primary', 'text', { w: 180 }),
    F('type', 'Type', 'TypeSF', 'primary', 'enum', { editable: true, w: 56, options: ['FS', 'SS', 'FF', 'SF'].map(v => ({ value: v, label: v })) }),
    F('lag', 'Lag', 'Lag', 'primary', 'duration', { editable: true, w: 56, unit }),
    F('driving', 'Driving', 'Driving', 'reserves', 'bool', { w: 60 }),
  ];
  if (view === 'resources') return [
    F('id', 'Code', 'Code', 'primary', 'text', { w: 70, frozen: true }), F('name', 'Resource', 'Name', 'primary', 'text', { editable: true, w: 180, frozen: true }),
    F('cap', 'Capacity', 'Number', 'primary', 'number', { editable: true, w: 70 }), F('rate', 'Rate / day', 'Rate', 'investment', 'money', { editable: true, w: 80 }),
    F('acts', 'Activities', 'Activities', 'assign', 'number', { w: 70 }), F('unitDays', 'Unit-days', 'Work', 'assign', 'number', { w: 80 }), F('cost', 'Cost', 'Cost', 'investment', 'money', { w: 90 }),
  ];
  if (view === 'calendars') return [
    F('id', 'Code', 'Code', 'primary', 'text', { w: 70, frozen: true }), F('name', 'Calendar', 'Name', 'primary', 'text', { w: 180, frozen: true }),
    F('week', 'Working week', 'WeekCode', 'primary', 'text', { w: 120 }), F('days', 'Days / week', 'WorkDays', 'primary', 'number', { w: 80 }),
    F('exceptions', 'Exceptions', 'Excepts', 'primary', 'number', { w: 80 }), F('used', 'Activities', 'Activities', 'other', 'number', { w: 80 }),
  ];
  if (view === 'assignments') return [
    F('act', 'Activity', 'OperCode', 'primary', 'text', { w: 70, frozen: true }), F('actName', 'Activity name', 'OperName', 'primary', 'text', { w: 200, frozen: true }),
    F('res', 'Resource', 'ResCode', 'primary', 'text', { w: 70 }), F('units', 'Units', 'Number', 'primary', 'number', { editable: true, w: 60 }),
    F('dur', 'Days', 'DurPlan', 'primary', 'duration', { w: 56, unit }), F('unitDays', 'Unit-days', 'Work', 'primary', 'number', { w: 76 }), F('cost', 'Cost', 'Cost', 'investment', 'money', { w: 90 }),
  ];
  return OBJECT_VIEWS.includes(view) ? objectFields(view, F) : [];
}

/** The object rows of a view; every row has a stable id. */
export function rowsOf(view, project, ctx = {}) {
  const acts = project.activities || [], byId = new Map(acts.map(a => [a.id, a]));
  if (view === 'activities') return acts;
  if (view === 'links') {
    const out = [], cpm = ctx.cpm, prepared = cpm && cpm.ES && cpm.RS ? { project, cpm, byId } : null;
    for (const a of acts) {
      const drv = prepared ? new Set(drivingPreds(prepared, a.id)) : null; // the forensics rule = the engine's forward pass
      for (const l of a.preds || []) {
        const p = byId.get(l.id), t = l.type || 'FS';
        out.push({ id: a.id + '<' + l.id + ':' + t, from: l.id, to: a.id, fromName: p ? p.name : '?', toName: a.name, type: t, lag: l.lag || 0, driving: drv ? drv.has(l.id) : null, wbs: a.wbs });
      }
    }
    return out;
  }
  if (view === 'resources') return (project.resources || []).map(r => {
    const using = acts.filter(a => (a.req || {})[r.id] > 0), ud = using.reduce((s, a) => s + a.req[r.id] * a.dur, 0);
    return { id: r.id, name: r.name, cap: r.cap, rate: r.rate || 0, acts: using.length, unitDays: ud, cost: ud * (r.rate || 0) };
  });
  if (view === 'calendars') return Object.values(project.calendars || {}).map(c => ({ id: c.id, name: c.name || c.id, week: (c.week || []).map((w, i) => (w ? 'MTWTFSS'[i] : '-')).join(''), days: (c.week || []).filter(Boolean).length, exceptions: (c.exceptions || []).length, used: acts.filter(a => (a.cal || project.defaultCal) === c.id).length }));
  if (view === 'assignments') {
    const out = [];
    for (const a of acts) for (const [r, u] of Object.entries(a.req || {})) if (u > 0) { const res = (project.resources || []).find(x => x.id === r) || {}; out.push({ id: a.id + '|' + r, act: a.id, actName: a.name, res: r, units: u, dur: a.dur, unitDays: u * a.dur, cost: u * a.dur * (res.rate || 0), wbs: a.wbs }); }
    return out;
  }
  return OBJECT_VIEWS.includes(view) ? objectRows(view, project) : [];
}
/** Value of a field on a row with the column's modifiers. */
export function valueOf(field, row, col) {
  if (field.get) return field.get(row, col || {}, row);
  return row[field.key];
}

const isoOf = (d, day0) => isoOfDay(day0, d); // util/dates.js
/** Text of a value for the cell (and for autofit / copy). */
export function formatValue(field, v, ctx = {}) {
  if (v instanceof Error) return '#ERR';
  if (v == null || v === '') return '';
  if (field.uf) return ufDisplay(field.uf, v);
  if (field.type === 'date') return ctx.fmtDay ? ctx.fmtDay(v) : isoOf(v, ctx.day0 || 0);
  if (field.type === 'bool') return v ? 'Yes' : 'No';
  if (field.type === 'money') return (ctx.currency || '') + Math.round(v).toLocaleString('en-GB');
  if (typeof v === 'number') return String(Math.round(v * 100) / 100);
  if (field.type === 'enum' && field.options) { const o = field.options.find(x => String(x.value) === String(v)); return o ? (field.key === 'cal' ? String(v) : o.label) : String(v); }
  return String(v);
}

/** Raw editable text of a cell (what the editor starts with). */
export function editText(field, row, project, ctx = {}) {
  if (field.uf) return String((extOf(project).values[row.id] || {})[field.uf.code] ?? '');
  if (field.form) { const f = propsOf(project, row.id, ctx); if (field.key === 'alap') return f.alap ? 'ALAP' : 'ASAP'; return String(f[field.form] ?? ''); }
  if (field.res) return String((row.req || {})[field.res] || 0);
  const v = valueOf(field, row, {});
  return v == null ? '' : String(v);
}

/**
 * Write one cell. Activities go through applyProps (the property dialog's rules, so the table can never store what the dialog would refuse);
 * user fields through setUserValue with the field's type; links / resources / assignments here. Returns { project, error }.
 */
export function editCell(view, project, rowId, key, text, ctx = {}) {
  const t = String(text == null ? '' : text).trim();
  const fail = (error) => ({ project, error });
  if (view === 'activities') {
    const fields = catalog('activities', project, ctx), f = fields.find(x => x.key === key);
    if (!f || !f.editable) return fail((f ? f.name : key) + ' is computed: it cannot be edited here');
    if (f.uf) {
      if (t !== '') { const v = coerce(f.uf, t); if (v instanceof Error) return fail(v.message); if (f.uf.type === 'enum' && !(f.uf.options || []).some(o => String(o.value) === t)) return fail('"' + t + '" is not a value of ' + f.uf.code); }
      return { project: setUserValue(project, rowId, f.uf.code, t), error: '' };
    }
    const form = propsOf(project, rowId, ctx); if (!form) return fail('Unknown activity ' + rowId);
    if (f.res) { const r = applyProps(project, rowId, { ...form, req: { ...form.req, [f.res]: t } }, ctx); return r.errors.length ? fail(r.errors[0].msg) : { project: r.project, error: '' }; }
    const val = f.key === 'alap' ? (/^alap$/i.test(t) ? true : /^asap$/i.test(t) || t === '' ? false : null) : t;
    if (val === null) return fail('Scheduling is ASAP or ALAP');
    if (f.key === 'cal' && !(project.calendars || {})[t]) return fail('Unknown calendar ' + t);
    if (f.key === 'dph' && !['Duration', 'Productivity', 'Milestone', 'Hammock'].includes(t)) return fail('Type is Duration, Productivity, Milestone or Hammock');
    const r = applyProps(project, rowId, { ...form, [f.form]: val }, ctx);
    return r.errors.length ? fail(r.errors[0].msg) : { project: r.project, error: '' };
  }
  if (view === 'links') {
    const [to, rest] = rowId.split('<'), [from, type] = rest.split(':');
    const p = cloneProject(project), a = p.activities.find(x => x.id === to), l = a && a.preds.find(x => x.id === from && (x.type || 'FS') === type);
    if (!l) return fail('Link not found');
    if (key === 'lag') { const n = Number(t); if (t === '' || !Number.isInteger(n)) return fail('Lag must be whole working days'); l.lag = n; }
    else if (key === 'type') { if (!['FS', 'SS', 'FF', 'SF'].includes(t)) return fail('Link type is FS, SS, FF or SF'); if (a.preds.some(x => x !== l && x.id === from && (x.type || 'FS') === t)) return fail('A ' + t + ' link ' + from + ' -> ' + to + ' already exists'); l.type = t; }
    else return fail(key + ' cannot be edited');
    return { project: p, error: '' };
  }
  if (view === 'resources') {
    const p = cloneProject(project), r = p.resources.find(x => x.id === rowId);
    if (!r) return fail('Resource not found');
    if (key === 'name') { if (!t) return fail('A name is required'); r.name = t; }
    else if (key === 'cap') { const n = Number(t); if (!Number.isInteger(n) || n < 1) return fail('Capacity must be a whole number of 1 or more'); r.cap = n; }
    else if (key === 'rate') { const n = Number(t); if (!Number.isFinite(n) || n < 0 || t === '') return fail('Rate must be 0 or more'); r.rate = n; }
    else return fail(key + ' cannot be edited');
    return { project: p, error: '' };
  }
  if (view === 'assignments') {
    if (key !== 'units') return fail(key + ' cannot be edited');
    const [act, res] = rowId.split('|'), form = propsOf(project, act, ctx);
    if (!form) return fail('Unknown activity ' + act);
    const r = applyProps(project, act, { ...form, req: { ...form.req, [res]: t } }, ctx);
    return r.errors.length ? fail(r.errors[0].msg) : { project: r.project, error: '' };
  }
  if (OBJECT_VIEWS.includes(view)) return editObject(view, project, rowId, key, t);
  return fail('This table is read-only');
}

/**
 * Display rows: filtered (filterIds: Set or null), sorted (sort: { key, dir, col } inside each WBS parent; no sort = initial order), grouped by
 * WBS phase rows when structure = 'wbs' (collapsed: { path: true }, level: expand to level N, deeper phases collapsed).
 */
export function buildRows(view, project, opts = {}, ctx = {}) {
  let rows = rowsOf(view, project, ctx);
  if (opts.filterIds) rows = rows.filter(r => opts.filterIds.has(r.id));
  const fields = opts.fields || catalog(view, project, ctx);
  const keys = [].concat(opts.sort || []).filter(s => s && s.key).map(s => ({ f: fields.find(x => x.key === s.key), col: s.col || {}, dir: s.dir === 'desc' ? -1 : 1 })).filter(k => k.f);
  if (keys.length) { // blanks last whatever the direction; a tie on every key keeps the initial order
    const vals = new Map(rows.map((r, i) => [r.id, { i, v: keys.map(k => { const v = valueOf(k.f, r, k.col); return v instanceof Error || v === '' ? null : v; }) }]));
    rows = rows.slice().sort((x, y) => {
      const a = vals.get(x.id), b = vals.get(y.id);
      for (let j = 0; j < keys.length; j++) {
        const p = a.v[j], q = b.v[j];
        if (p == null || q == null) { if (p == null && q == null) continue; return p == null ? 1 : -1; }
        const c = typeof p === 'number' && typeof q === 'number' ? p - q : String(p).localeCompare(String(q), undefined, { numeric: true });
        if (c) return c * keys[j].dir;
      }
      return a.i - b.i;
    });
  }
  // one-level grouping by activity code, main resource (OBS) or an enumerated user field (the selector bar's code dimensions)
  if (view === 'activities' && opts.structure && opts.structure !== 'wbs' && opts.structure !== 'none') {
    const ufc = opts.structure.startsWith('uf.') ? opts.structure.slice(3) : null, vals = ufc ? extOf(project).values : null;
    const keyOf = (a) => (ufc ? String((vals[a.id] || {})[ufc] ?? '') || '(none)' : groupKeyOf(opts.structure, a));
    const order = [], members = new Map();
    for (const r of rows) { const k = keyOf(r); if (!members.has(k)) { members.set(k, []); order.push(k); } members.get(k).push(r); }
    const out = []; let n = 0; const collapsed = opts.collapsed || {};
    for (const k of order) {
      const closed = !!collapsed[k] || opts.level === 1;
      out.push({ kind: 'group', path: k, name: k, depth: 0, count: members.get(k).length, closed, n: ++n });
      if (!closed) for (const r of members.get(k)) out.push({ kind: 'row', row: r, n: ++n, depth: 1 });
    }
    return out;
  }
  const grouped = opts.structure === 'wbs' && (view === 'activities' || view === 'assignments' || view === 'links') && rows.some(r => r.wbs);
  if (!grouped) return rows.map((r, i) => ({ kind: 'row', row: r, n: i + 1, depth: 0 }));
  // phase rows in order of first appearance (initial order), activities stay inside their parent whatever the sort
  const order = [], seen = new Set(), members = new Map();
  for (const r of rowsOf(view, project, ctx)) for (const p of r.wbs ? pathChain(r.wbs) : []) if (!seen.has(p)) { seen.add(p); order.push(p); }
  for (const r of rows) { const k = r.wbs || ''; if (!members.has(k)) members.set(k, []); members.get(k).push(r); }
  const count = new Map(); for (const r of rows) for (const p of r.wbs ? pathChain(r.wbs) : []) count.set(p, (count.get(p) || 0) + 1);
  const out = [], collapsed = opts.collapsed || {}, level = opts.level == null ? null : opts.level;
  let n = 0;
  const hiddenBy = (path) => pathChain(path).slice(0, -1).some(p => collapsed[p] || (level != null && levelOf(p) >= level));
  const isClosed = (path) => !!collapsed[path] || (level != null && levelOf(path) >= level);
  for (const r of members.get('') || []) out.push({ kind: 'row', row: r, n: ++n, depth: 0 });
  for (const path of order) {
    if (!count.get(path)) continue;
    if (hiddenBy(path)) continue;
    out.push({ kind: 'group', path, name: path.split(' / ').pop(), depth: levelOf(path) - 1, count: count.get(path), closed: isClosed(path), n: ++n });
    if (isClosed(path)) continue;
    for (const r of members.get(path) || []) out.push({ kind: 'row', row: r, n: ++n, depth: levelOf(path) });
  }
  return out;
}

/** Column width that shows the longest text of the column (header included), 28..700 px; ~7 px per character of the 12 px table font. */
export function autofit(field, texts, label) {
  const longest = Math.max(String(label || field.name).length + 2, ...texts.map(s => String(s).length));
  return Math.max(28, Math.min(700, Math.round(longest * 7 + 16)));
}
/** Statistics of the numeric values of a selection (non-numeric values are counted, not summed). */
export function stats(values) {
  const nums = values.filter(v => typeof v === 'number' && Number.isFinite(v));
  if (!nums.length) return { n: values.length, numeric: 0, sum: null, min: null, max: null, avg: null };
  const sum = nums.reduce((s, v) => s + v, 0);
  return { n: values.length, numeric: nums.length, sum: Math.round(sum * 1e6) / 1e6, min: Math.min(...nums), max: Math.max(...nums), avg: Math.round(sum / nums.length * 100) / 100 };
}
export const DEFAULT_COLS = {
  activities: ['id', 'name', 'dur', 'start', 'finish', 'tf', 'ff', 'cost'],
  links: ['from', 'fromName', 'to', 'toName', 'type', 'lag', 'driving'],
  resources: ['id', 'name', 'cap', 'rate', 'acts', 'unitDays', 'cost'],
  calendars: ['id', 'name', 'week', 'days', 'exceptions', 'used'],
  assignments: ['act', 'actName', 'res', 'units', 'dur', 'unitDays', 'cost'],
  ...Object.fromEntries(OBJECT_VIEWS.map(v => [v, objectCols(v)])),
};
