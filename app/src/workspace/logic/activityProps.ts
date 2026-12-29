// F01 Activity properties: the pure model behind the 14-page dialog (no React). Everything the dialog shows or changes goes
// through here, so node tests cover it:
//
//   checkCode(code, project, selfId)        -> { ok, reason, key }   SP-05-50 / SP-21-03 / SP-05-01: identity by code, dotted codes
//   activityState(a, project)               -> { key, factStart, factFin }   SP-05-48: Not started / In progress / Interrupted / Completed / Cancelled
//   propsOf(project, id, ctx)               -> the editable values of one activity (form shape: strings and booleans)
//   applyProps(project, id, form, ctx)      -> { project, errors, changed, notCarried }   writes only what differs from propsOf
//   renameActivity(project, oldId, newId)   -> project with the id and every link / user-field value that names it renamed
//   pagesFor(project, id, ext)              -> the 14 pages, the data-dependent ones hidden when the project has no such data
//
// ctx = { E, day0 (ms of day 0), spider (true when the project carries a Spider source) }. Day indices: day 0 = project start,
// actual finish and NLT finish are stored exclusive on the day grid (the engine's convention) and shown inclusive (the last working day).
import { cloneProject, withHorizon, isoOfDay, dayOfIso, workDaysBetween } from './projectEdit.ts';
import { freeFloats } from '../../analysis/gantt/layers.ts';
import { moveKept } from '../../agent/agent.ts';
import * as AT from './activityTypes.ts';
import * as SW from './switches.ts';
import * as LE from './linkEdit.ts';
import * as ST from './structures.ts';
import * as IN from './interruptions.js';
import { linkOf } from './userFields.js';
import * as RM from './resModel.js';
import * as CR from './crews.ts';
import { setAdjustable } from './dayAdjust.ts';
import { calculate } from './assignCalc.ts';
import { useProduction } from './engineOptions.ts';
import { actRowOf, cloneSrc } from './c02common.ts';
import * as PE from './periods.ts';
import * as CM from './costModel.js';
import * as MT from './materials.js';
import * as PI from './perfInput.ts';
import { spiderCell } from '../../analysis/gantt/spiderCols.ts';
import { rawTable } from './tableViews.ts';

export const CODE_CHARS = 'letters, digits, # $ % & @ _ - ~ and dots';
const CODE_RE = /^[A-Za-z0-9#$%&@_\-~.]+$/;

/** SP-05-50: a code is letters, digits, # $ % & @ _ - ~ and dots (4.3.1 is fine); no space, no empty dotted segment, unique in the project. */
export function checkCode(code?: any, project?: any, selfId?: any) {
  const c = String(code == null ? '' : code);
  if (!c.trim()) return { ok: false, key: 'empty', reason: 'A code is required' };
  if (/\s/.test(c)) return { ok: false, key: 'space', reason: 'Space is not allowed in a code' };
  if (!CODE_RE.test(c)) { const bad = [...c].find((ch?: any) => !CODE_RE.test(ch)); return { ok: false, key: 'char', reason: 'Character "' + bad + '" is not allowed in a code (' + CODE_CHARS + ')' }; }
  if (/^\.|\.$|\.\./.test(c)) return { ok: false, key: 'dots', reason: 'A dotted code needs text between the dots (4.3.1)' };
  const other = project.activities.find((a?: any) => String(a.id) === c && a.id !== selfId);
  if (other) return { ok: false, key: 'dup', reason: 'Code ' + c + ' is already used by "' + other.name + '"', by: other.id };
  return { ok: true, key: 'ok', reason: '' };
}

/** SP-05-48: the state is derived, never edited. Cancelled = a switch branch not taken (a.cancelled); Interrupted = in progress and suspended
 *  (a.suspendDay set, not resumed by the data date); Completed = actual finish; In progress = actual start; else Not started. */
export function activityState(a?: any, project?: any) {
  const dd = (project && project.dataDate) | 0;
  const factStart = a.actStart != null ? a.actStart : null, factFin = a.status === 'Complete' ? (a.actFinish != null ? a.actFinish : null) : null;
  let key = 'notStarted';
  if (a.cancelled) key = 'cancelled';
  else if (a.status === 'Complete') key = 'completed';
  else if (a.status === 'Active' || factStart != null) key = (a.suspendDay != null && a.suspendDay <= dd && !(a.resumeDay != null && a.resumeDay <= dd)) ? 'interrupted' : 'inProgress';
  return { key, factStart, factFin };
}
export const STATE_KEYS = ['notStarted', 'inProgress', 'interrupted', 'completed', 'cancelled'];

const cstrs = (a?: any) => [a.cstr, a.cstr2].filter((c?: any) => c && c.type);
const cstrDay = (a?: any, type?: any) => { const c = cstrs(a).find((x?: any) => x.type === type); return c ? c.day : null; };
export const dphOf = (a?: any) => (a.dph === 'Switch' || a.dph === 'Trigger' ? a.dph : a.dph === 'Productivity' && a.kind !== 'LOE' ? 'Productivity' : a.kind === 'LOE' ? 'Hammock' : (a.dur || 0) === 0 ? 'Milestone' : 'Duration');
const s = (v?: any) => (v == null ? '' : String(v));

/** The form of one activity (every value a string or boolean, so a field compares as typed). */
const spiderRel = (project?: any, id?: any) => { const r = project.spiderSource ? actRowOf(project.spiderSource, id) : null; return r && r.f_PriorRelative != null ? r.f_PriorRelative : ''; };
export function propsOf(project?: any, id?: any, ctx: any = {}) {
  const a = project.activities.find((x?: any) => x.id === id);
  if (!a) return null;
  const d0 = ctx.day0 || 0, iso = (d?: any) => (d == null ? '' : isoOfDay(d, d0));
  const fnlt = cstrDay(a, 'FNLT'), st = activityState(a, project), dph = dphOf(a);
  const mine = RM.readAssignments({ ...project, activities: [a] }).byAct.get(a.id) || [], rowOf = Object.fromEntries(mine.filter((r?: any) => r.kind === 'res').map((r?: any) => [r.code, r]));
  const sw = a.sw || {}, trig = a.trig || {}, vol = a.vol || {}, volPlan = a.volume != null ? a.volume : a.spider && a.spider.volPlan != null ? a.spider.volPlan : vol.plan != null ? vol.plan : '';
  const volDone = vol.done != null ? vol.done : '';
  const assigned = new Set([...Object.keys(rowOf), ...Object.entries(a.req || {}).filter(([, u]: any) => u > 0).map(([r]: any) => r)]);
  const prodEvents = Object.entries((RM.extOf(project, 'F57') || {}).events || {}).flatMap(([rid, list]: any) => (list || []).filter((e?: any) => e.act === a.id || (e.kind === 'date' && assigned.has(rid))).map((e?: any) => ({ id: s(e.id), rid, kind: e.kind, date: s(e.date), offset: e.kind === 'date' ? '' : s(e.offset || 0), delta: s(e.delta) })));
  const mineEntry = (e?: any) => (e.kind === 'activity' || e.kind === 'assignment') && (e.obj === a.id || String(e.obj).startsWith(a.id + '|')), resOfEntry = (e?: any) => (e.kind === 'assignment' ? String(e.obj).slice(a.id.length + 1) : '');
  const costEntries = ((RM.extOf(project, 'F32') || {}).entries || []).filter(mineEntry).map((e?: any) => ({ id: e.id, comp: e.comp, res: resOfEntry(e), fix: s(e.fix), hour: s(e.hour), vol: s(e.vol), volume: s(e.volume), fact: s(e.fact) }));
  const matEntries = ((RM.extOf(project, 'F59') || {}).entries || []).filter(mineEntry).map((e?: any) => ({ id: e.id, mat: e.mat, res: resOfEntry(e), mode: s(e.mode), qty: s(e.qty), rate: s(e.rate), timing: s(e.timing), atStart: s(e.atStart), atFinish: s(e.atFinish), volume: s(e.volume) }));
  const prow = PI.readRecord(project).input.rows[a.id] || {};
  return {
    id: a.id, name: s(a.name), code: s(a.id), shortName: s(a.shortName), typeCode: s((a.codes || [])[1] || (a.codes || [])[0] || ''),
    snet: iso(cstrDay(a, 'SNET')), fnlt: fnlt == null ? '' : iso(fnlt - 1),
    factStart: iso(st.factStart), factFin: st.factFin == null ? '' : iso(st.factFin - 1),
    volume: s(volPlan), volDone: s(volDone), volRem: volPlan === '' ? '' : s(Math.max(0, (+volPlan || 0) - (+volDone || 0))), volUnit: s(a.volUnit != null ? a.volUnit : a.spider && a.spider.unit ? a.spider.unit : ''),
    priority: s(a.priority != null ? a.priority : ''), relPriority: s(a.relPriority != null ? a.relPriority : spiderRel(project, id)), dph, dur: s(a.dur), remain: s(a.status === 'Active' ? (a.remain != null ? a.remain : a.dur) : a.status === 'Complete' ? 0 : a.dur),
    cal: s(a.cal || project.defaultCal), alap: cstrs(a).some((c?: any) => c.type === 'ALAP'), scalable: !!a.scalable, keyVolume: !!a.keyVol, adjustable: a.adjustable !== false,
    color: s(a.color), font: s(a.font), fontDefault: !a.font, notes: s(a.notes), wbs: s(a.wbs), contract: !!a.contract,
    struct: Object.fromEntries(ST.structureList(project).filter((x?: any) => x.kind === 'manual').map((x?: any) => [x.code, s((a.struct || {})[x.code])])),
    mgr: managerOf(project, a),
    stages: IN.stageRows(project, a).map((r?: any) => ({ vol: s(+(r.pct * (+volPlan || 100) / 100).toFixed(6)), lag: s(r.lag) })),
    refs: (a.refs || []).map((r?: any) => ({ kind: s(r.kind), target: s(r.target), note: s(r.note) })),
    targetStart: iso(a.targetStart), targetFin: a.targetFin == null ? '' : iso(a.targetFin - 1), targetStartT: s(a.targetStartT), targetFinT: s(a.targetFinT), riskCode: s(a.riskCode), mc: dph === 'Trigger' ? trig.mc !== false : !!a.mc,
    req: Object.fromEntries((project.resources || []).map((r?: any) => [r.id, s(rowOf[r.id] ? rowOf[r.id].number : (a.req || {})[r.id] || '')])),
    asg: Object.fromEntries(Object.entries(rowOf).map(([rid, r]: any) => [rid, { prod: s(r.prod), load: s(r.load), loadMin: s(r.loadMin), variable: !!r.variable, numberMin: s(r.numberMin), team: s(r.team), typeKey: s(r.typeKey) }])),
    crews: CR.readCrews(project).filter((c?: any) => c.usedBy.includes(a.id)).map((c?: any) => c.code),
    swState: dph === 'Switch' ? SW.switchState(project, a) : 'Yes', swMode: sw.mode === 'formula' ? 'formula' : 'manual', swFormula: s(sw.formula),
    trigProb: dph === 'Trigger' ? s(trig.prob != null ? trig.prob : '') : '', trigMc: trig.mc !== false, trigDesc: s(trig.desc),
    cond: dph === 'Switch' || dph === 'Trigger' ? Object.fromEntries(SW.outgoing(project, a.id).map((o?: any) => [o.succ + '|' + o.type, o.cond])) : {},
    crashCut: a.crash ? s(a.crash.maxCut) : '', crashCost: a.crash ? s(a.crash.costPerDay) : '',
    preds: (a.preds || []).map((l?: any) => ({ id: l.id, type: l.type || 'FS', lag: s(l.lag || 0) })),
    // Links page cells besides type and lag: pcond = the condition of a link out of a Switch / Trigger predecessor ('pred|type'), lx = unit / calendar / 2nd lag of a
    // Spider link ('pred>succ|type' -> { lagUnit, calendar, lag2 }), sx = type / lag of a link seen from this activity as predecessor ('succ|type' -> { type, lag }). lx and sx are sparse patches.
    pcond: Object.fromEntries((a.preds || []).filter((l?: any) => ['Switch', 'Trigger'].includes(AT.dphOf(project.activities.find((x?: any) => x.id === l.id) || {}))).map((l?: any) => [l.id + '|' + (l.type || 'FS'), l.cond || 'Always'])), lx: {}, sx: {},
    prodEvents, costEntries, matEntries, perf: Object.fromEntries(PERF_KEYS.map((k?: any) => [k, s(prow[k])])),
  };
}
const PERF_KEYS = ['durSpentH', 'qtyActual', 'resHours', 'workload', 'matConsumed', 'matFixed'];

/** Old id -> new id everywhere it is named: the activity, every link, user-field values (ext.F49), the kept import data (ext.F16) and group-property memory. */
export function renameActivity(project?: any, oldId?: any, newId?: any) {
  const p = cloneProject(project);
  for (const a of p.activities) { if (a.id === oldId) a.id = newId; for (const l of a.preds) if (l.id === oldId) l.id = newId; }
  const uf = p.ext && p.ext.F49;
  if (uf && uf.values && uf.values[oldId]) { const values = { ...uf.values, [newId]: uf.values[oldId] }; delete values[oldId]; p.ext = { ...p.ext, F49: { ...uf, values } }; }
  return moveKept(p, oldId, newId);
}

const num = (v?: any) => { const t = String(v == null ? '' : v).trim().replace(',', '.'); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : NaN; };

const MSG = { fraction: 'Units must be a whole number', 'crew-number': 'A crew demand is changed in the crew', load: 'Load must be between 0 and 100.', loadMin: 'Load min must be between 0 and 100.', prod: 'Productivity must be above 0', numberMin: 'Minimum number must be 0 or more', number: 'Units must be 0 or more', unknown: 'Not found', exists: 'Already assigned' };

/** the Monte Carlo flag of a plain activity (a Trigger keeps it in a.trig.mc): the day grid and the Spider source (f_DoMC) */
function setMc(project?: any, id?: any, on?: any) {
  let p = { ...project, activities: project.activities.map((a?: any) => { if (a.id !== id) return a; const b = { ...a }; if (on) b.mc = true; else delete b.mc; return b; }) };
  if (p.spiderSource) { const src = cloneSrc(p.spiderSource), row = actRowOf(src, id); if (row) { row.f_DoMC = on ? 'Yes' : 'No'; p = { ...p, spiderSource: src }; } }
  return p;
}

/** Calculate workload / productivity of one assignment from the form (ASG-002): volume remaining over the activity's working hours -> assignCalc.calculate. */
export function calcAssignment(project?: any, id?: any, form?: any, rid?: any, calc?: any) {
  const a = project.activities.find((x?: any) => x.id === id);
  if (!a) return { ok: false, calc, reason: 'missing' };
  const row = (form.asg && form.asg[rid]) || {}, vol = (num(form.volume) || 0) - (num(form.volDone) || 0), dur = num(form.dur);
  const hours = a.durH > 0 && dur === a.dur ? a.durH : dur == null ? null : dur * AT.hpdFor(project, form.cal || a.cal);
  return calculate({ vol: vol > 0 ? vol : null, hours, number: num(form.req && form.req[rid]), load: num(row.load), prod: num(row.prod) }, calc);
}

/** ASSUMED: the Pro edition gate of the Data page kind row (the mock names Switch and Trigger; which kinds need Pro is not documented). Free and Lite lock them. */
export const PRO_KINDS = ['Switch', 'Trigger'];
export const kindLocked = (kind?: any, edition?: any) => PRO_KINDS.includes(kind) && (edition === 'free' || edition === 'lite');
/** Volume [Remaining] of the Data page form: { value, editable, why }. Editable (it writes the plan volume) until progress exists, then it follows Performance; Milestone and Trigger have no volume. */
export function volRemOf(form?: any) {
  if (form.dph === 'Milestone' || form.dph === 'Trigger') return { value: '0', editable: false, why: 'novol' };
  if (+form.volDone > 0) return { value: String(Math.max(0, (+form.volume || 0) - (+form.volDone || 0))), editable: false, why: 'progress' };
  return { value: String(form.volume), editable: true, why: 'plan' };
}
/** Productivity of the Data page: the sum of Prod x Number x Load / 100 over the form's assignments (units per hour), and the one assignment it can be edited through (null with none or several). */
export function prodOf(form?: any) {
  const n = (v?: any) => (+v > 0 ? +v : 0), ids = Object.keys(form.req || {}).filter((r?: any) => n(form.req[r]) > 0), row = (r?: any) => (form.asg && form.asg[r]) || {};
  return { total: ids.reduce((t?: any, r?: any) => t + n(row(r).prod) * n(form.req[r]) * (row(r).load === '' || row(r).load == null ? 100 : n(row(r).load)) / 100, 0), single: ids.length === 1 ? ids[0] : null };
}
/** The `asg` of the form after the Data-page productivity is typed (single assignment: its Prod = total / (Number x Load / 100)); null when it cannot be set. */
export function prodSet(form?: any, total?: any) {
  const { single } = prodOf(form), t = +total;
  if (!single || !(t >= 0) || String(total).trim() === '') return null;
  const row = form.asg[single] || {}, load = row.load === '' || row.load == null ? 100 : +row.load, k = +form.req[single] * load / 100;
  return k > 0 ? { ...form.asg, [single]: { ...row, prod: String(Math.round(t / k * 1e6) / 1e6) } } : null;
}
/** The risk codes a project defines (the carried `risks` table, Code column; ASSUMED: the first column when none is named Code). */
export const riskCodes = (project?: any) => { const t = rawTable(project, 'risks'); if (!t) return []; const f = t.fields.includes('Code') ? 'Code' : t.fields[0]; return [...new Set(t.rows.map((r?: any) => String(r.c[f] == null ? '' : r.c[f]).trim()).filter(Boolean))]; };

/** T-08: with ext.F01.useProduction on, copy the Prod / Load of one assignment (F11) to a Productivity activity so its duration follows quantity / productivity (AT.setProductivity).
 *  Off, a Duration activity, or no productivity typed: the project comes back unchanged. -> { project } | { error } */
export function mirrorProduction(project?: any, id?: any, rid?: any) {
  const a = project.activities.find((x?: any) => x.id === id);
  if (!useProduction(project) || !a || AT.dphOf(a) !== 'Productivity') return { project };
  const row = RM.readAssignments(project).rows.find((r?: any) => r.kind === 'res' && r.act === id && r.code === rid);
  return row && row.prod > 0 ? AT.setProductivity(project, id, rid, row.prod, row.load) : { project };
}
/** the same for every Productivity activity, when the switch goes on. An activity whose duration cannot be calculated keeps its own. */
export function syncProduction(project?: any) {
  let p = project;
  for (const r of RM.readAssignments(project).rows) { if (r.kind !== 'res') continue; const m = mirrorProduction(p, r.act, r.code); if ((m as any).project) p = (m as any).project; }
  return { project: p };
}

/** The Data-page fields the engine does not run (Split, continuous work, adjustable duration, relative priority): shown read-only, never faked.
 *  Values come from the Spider source when the project has one. */
export function engineGated(project?: any, id?: any) {
  const row = project.spiderSource ? actRowOf(project.spiderSource, id) : null, own = project.activities.find((x?: any) => x.id === id), v = (k?: any) => (k === 'f_PriorRelative' && own && own.relPriority != null ? String(own.relPriority) : row && row[k] != null ? String(row[k]) : '');
  return [['split', 'Split'], ['continuous', 'f_ContinuousWork'], ['adjust', 'f_Adjusted'], ['relPriority', 'f_PriorRelative']].map(([key, col]: any) => ({ key, value: v(col), engine: 'off' }));
}

/** the phase manager written on the activity's WBS node ('' when it has none) */
export function managerOf(project?: any, a?: any) {
  const n = ST.membership(project, a).struct_main, at = (RM.extOf(project, 'F21') || {}).attrs;
  return n && at && at.struct_main && at.struct_main[n.code] && at.struct_main[n.code].manager ? String(at.struct_main[n.code].manager) : '';
}

/**
 * Write the form back: only the fields that differ from propsOf(project, id) change, everything else the activity carries rides along.
 * Returns { project, errors: [{ field, msg }], changed: [field...], notCarried: [field...] }. With errors the project is the input.
 * notCarried names edits the Spider source cannot hold (they stay on the day grid, the Spider view is flagged stale when the CPM depends on them).
 */
export function applyProps(project?: any, id?: any, form?: any, ctx: any = {}) {
  const base = propsOf(project, id, ctx), errors: any[] = [], changed: any[] = [], notCarried: any[] = [];
  if (!base) return { project, errors: [{ field: 'id', msg: 'Activity ' + id + ' not found' }], changed, notCarried };
  const d0 = ctx.day0 || 0, err = (field?: any, msg?: any, key?: any, params?: any) => errors.push(key ? { field, msg, key, params } : { field, msg });
  const diff = (k?: any) => form[k] !== undefined && String(form[k]) !== String((base as Record<string, any>)[k]);
  let p = cloneProject(project), a = p.activities.find((x?: any) => x.id === id);
  const dd = project.dataDate | 0;
  const later: any[] = []; // [field, p => { project } | { error }]: writes that go through the models (types, assignments, crews, switches), run on the finished day-grid edit

  if (diff('name')) { if (!String(form.name).trim()) err('name', 'A name is required'); else { a.name = String(form.name); changed.push('name'); } }
  if (diff('shortName')) { a.shortName = String(form.shortName).trim() || undefined; if (!a.shortName) delete a.shortName; changed.push('shortName'); }
  if (diff('typeCode')) {
    const code = String(form.typeCode).trim(), known = project.activities.find((x?: any) => (x.codes || [])[1] === code || (x.codes || [])[0] === code);
    a.codes = code ? (known && known.codes[1] === code ? [...known.codes] : [code.toLowerCase(), code]) : [];
    changed.push('typeCode'); if (ctx.spider) notCarried.push('typeCode');
  }
  if (diff('wbs')) { const w = String(form.wbs).split('/').map((x?: any) => x.trim()).filter(Boolean).join(' / '); if (w) a.wbs = w; else delete a.wbs; changed.push('wbs'); if (ctx.spider) notCarried.push('wbs'); }
  for (const k of ['volUnit', 'color', 'font', 'notes']) if (diff(k)) { const v = String(form[k]); if (v) a[k] = v; else delete a[k]; changed.push(k); }
  if (form.fontDefault === true && a.font) { delete a.font; if (!changed.includes('font')) changed.push('font'); }
  for (const [k, prop] of [['scalable', 'scalable'], ['keyVolume', 'keyVol']]) if (form[k] !== undefined && !!form[k] !== !!(base as Record<string, any>)[k]) { if (form[k]) a[prop] = true; else delete a[prop]; changed.push(k); } // keyVol is the flag F04 and the structures read
  if (form.adjustable !== undefined && !!form.adjustable !== !!base.adjustable) { changed.push('adjustable'); later.push(['adjustable', (q?: any) => ({ project: setAdjustable(q, id, !!form.adjustable) })]); } // L-04: the Adjust durations flag, written to both stores (flag + F19 list)
  for (const k of ['volume', 'priority']) if (diff(k)) {
    const n = num(form[k]);
    if (n === null) { delete a[k]; changed.push(k); } else if (Number.isNaN(n) || n < 0) err(k, (k === 'volume' ? 'Volume' : 'Priority') + ' must be a number of 0 or more'); else { a[k] = n; changed.push(k); }
    if (ctx.spider && k === 'priority') notCarried.push('priority');
  }
  if (diff('relPriority')) { // stored on the activity and ignored by the schedule (engine support off); the Spider source does not carry it
    const n = num(form.relPriority);
    if (n === null) { delete a.relPriority; changed.push('relPriority'); } else if (Number.isNaN(n)) err('relPriority', 'Relative priority must be a number'); else { a.relPriority = n; changed.push('relPriority'); }
    if (ctx.spider) notCarried.push('relPriority');
  }
  // Additional page: contract flag, one node per manual structure (the old node loses the activity), work interruption stages (volumes that add up to the plan), References page rows
  if (form.contract !== undefined && !!form.contract !== !!base.contract) { if (form.contract) a.contract = true; else { delete a.contract; delete a.contractDate; } changed.push('contract'); }
  if (diff('mgr')) { changed.push('mgr'); later.push(['mgr', (q?: any) => { const n = ST.membership(q, q.activities.find((x?: any) => x.id === id)).struct_main; return n ? ST.setPhaseAttrs(q, 'struct_main', n.code, { manager: String(form.mgr) }) : { error: 'The activity has no WBS node to hold a phase manager' }; }]); } // the manager is kept per WBS node (F21), set after the wbs edit so it lands on the new node
  for (const [code, node] of Object.entries(form.struct || {})) if (String(node) !== String((base.struct || {})[code])) { changed.push('struct'); if (ctx.spider) notCarried.push('struct'); later.push(['struct', (q?: any) => ST.assignMember(q, code, id, String(node))]); }
  if (form.stages !== undefined && JSON.stringify(form.stages) !== JSON.stringify(base.stages)) {
    const plan = num(form.volume !== undefined ? form.volume : base.volume) || 0, rows = form.stages, vol = (x?: any) => num(x.vol), lagOf = (x?: any) => num(x.lag);
    if (!rows.length) { changed.push('stages'); later.push(['stages', (q?: any) => IN.setStages(q, id, null)]); }
    else if (!(plan > 0)) err('stages', 'Set the plan volume before editing stages.');
    else if (rows.some((x?: any) => vol(x) === null || Number.isNaN(vol(x)) || (vol as any)(x) <= 0)) err('stages', 'Each stage needs a volume above 0.');
    else if (rows.some((x?: any) => lagOf(x) === null || Number.isNaN(lagOf(x)) || (lagOf as any)(x) < 0 || Math.round(lagOf(x) as number) !== lagOf(x))) err('stages', 'A stage lag is a whole number of days, 0 or more.');
    else if (Math.abs(rows.reduce((t?: any, x?: any) => t + vol(x), 0) - plan) > 1e-6) err('stages', 'Stages must add up to the plan volume (' + plan + ').');
    else { changed.push('stages'); later.push(['stages', (q?: any) => IN.setStages(q, id, rows.map((x?: any) => ({ pct: (vol as any)(x) * 100 / plan, lag: lagOf(x) })))]); }
  }
  if (form.refs !== undefined && JSON.stringify(form.refs) !== JSON.stringify(base.refs)) {
    const ids = new Set(project.activities.map((x?: any) => x.id)), bad = form.refs.find((r?: any) => !['document', 'activity'].includes(r.kind) || !String(r.target).trim() || (r.kind === 'activity' && (!ids.has(r.target) || r.target === id)) || (r.kind === 'document' && linkOf(r.target).kind === 'unsafe'));
    if (bad) err('refs', !String(bad.target).trim() ? 'A reference needs a target.' : bad.kind === 'document' ? 'A document link can be http, https, mailto or an address without a scheme.' : 'The target must be another activity of this project.');
    else { if (form.refs.length) a.refs = form.refs.map((r?: any) => ({ kind: r.kind, target: String(r.target).trim(), ...(String(r.note).trim() ? { note: String(r.note).trim() } : {}) })); else delete a.refs; changed.push('refs'); }
  }
  // type and duration (Duration / Milestone / Hammock = level of effort on the day grid)
  let dur = a.dur;
  if (diff('dur')) { const n = num(form.dur); if (n === null || Number.isNaN(n) || n < 0 || Math.round(n) !== n) err('dur', 'Duration must be a whole number of working days, 0 or more'); else { dur = n; changed.push('dur'); } }
  const dph = form.dph !== undefined ? form.dph : base.dph;
  if (dph !== base.dph) {
    changed.push('dph');
    delete a.dph; if (base.dph === 'Productivity') delete a.durH;
    if (base.dph === 'Switch' || base.dph === 'Trigger') { if (ctx.spider) notCarried.push('dph'); }
    if (dph === 'Switch' || dph === 'Trigger') { dur = 0; delete a.kind; later.push(['dph', (q?: any) => (dph === 'Switch' ? SW.makeSwitch(q, id) : SW.makeTrigger(q, id))]); }
    else if (dph === 'Milestone') { dur = 0; delete a.kind; }
    else if (dph === 'Hammock') { a.kind = 'LOE'; if (ctx.spider) notCarried.push('dph'); }
    else { delete a.kind; if (!(dur > 0)) dur = 5; if (dph === 'Productivity') { a.dph = 'Productivity'; if (!a.vol) a.vol = { plan: a.volume || 0, done: 0, unit: a.volUnit || '' }; if (ctx.spider) notCarried.push('dph'); } }
  } else if (dph === 'Milestone' && dur > 0) { err('dur', 'A milestone has no duration: change Type to Duration first'); }
  a.dur = dur;
  if (diff('cal')) { if (!(project.calendars || {})[form.cal] && form.cal !== 'wd5' && form.cal !== 'all7') err('cal', 'Unknown calendar ' + form.cal); else { a.cal = form.cal; changed.push('cal'); } }
  // date imposition (NET / NLT) and ASAP / ALAP: the engine holds two constraints per activity (P6); other types an import brought stay
  const dayOf = (k?: any) => { const v = String(form[k] || '').trim(); if (!v) return null; const d = dayOfIso(v, d0); if (d == null) err(k, 'Date must be YYYY-MM-DD'); return d; };
  const cs = { snet: diff('snet') ? dayOf('snet') : cstrDay(a, 'SNET'), fnltIncl: diff('fnlt') ? dayOf('fnlt') : null };
  const fnlt = diff('fnlt') ? (cs.fnltIncl == null ? null : cs.fnltIncl + 1) : cstrDay(a, 'FNLT');
  const alap = form.alap !== undefined ? !!form.alap : base.alap;
  if (diff('snet')) changed.push('snet');
  if (diff('fnlt')) changed.push('fnlt');
  if (alap !== base.alap) { changed.push('alap'); if (ctx.spider) notCarried.push('alap'); }
  if (cs.snet != null && fnlt != null && cs.snet >= fnlt) err('fnlt', 'Finish [NLT] must be on or after Start [NET]');
  if (diff('snet') || diff('fnlt') || alap !== base.alap) {
    const keep = cstrs(a).filter((c?: any) => !['SNET', 'FNLT', 'ALAP'].includes(c.type));
    if (cs.snet != null) keep.push({ type: 'SNET', day: cs.snet });
    if (fnlt != null) keep.push({ type: 'FNLT', day: fnlt });
    if (alap) keep.push({ type: 'ALAP', day: 0 });
    if (keep.length > 2) err(alap ? 'alap' : 'snet', 'An activity holds at most two constraints (' + keep.map((c?: any) => c.type).join(', ') + ')');
    delete a.cstr; delete a.cstr2;
    if (keep[0]) a.cstr = keep[0];
    if (keep[1]) a.cstr2 = keep[1];
  }
  // actual dates (SP-05-20): FactStart makes it In progress, FactFin Completed; both on or before the data date
  if (diff('factStart') || diff('factFin') || diff('remain')) {
    const fs = dayOf('factStart'), ffIncl = dayOf('factFin'), cal = (project.calendars || {})[a.cal || project.defaultCal];
    if (ffIncl != null && fs == null) err('factStart', 'An actual finish needs an actual start');
    else if (fs != null && ffIncl != null && ffIncl < fs) err('factFin', 'FactFin must be on or after FactStart');
    else if (fs != null && fs > dd) err('factStart', 'FactStart ' + isoOfDay(fs, d0) + ' is after the data date ' + isoOfDay(dd, d0) + ': move the data date first');
    else if (ffIncl != null && ffIncl + 1 > dd) err('factFin', 'FactFin ' + isoOfDay(ffIncl, d0) + ' is not before the data date ' + isoOfDay(dd, d0));
    else {
      delete a.actStart; delete a.actFinish; delete a.remain; delete a.status;
      if (fs != null && ffIncl != null) { a.status = 'Complete'; a.actStart = fs; a.actFinish = ffIncl + 1; }
      else if (fs != null) {
        a.status = 'Active'; a.actStart = fs;
        const done = workDaysBetween(cal, fs, dd), r = diff('remain') ? num(form.remain) : null;
        if (r != null && (Number.isNaN(r) || r < 0)) err('remain', 'Remaining duration must be 0 or more');
        a.remain = r != null && !Number.isNaN(r) ? Math.round(r) : Math.max(0, a.dur - done);
      }
      changed.push('actuals'); if (ctx.spider) notCarried.push('actuals');
    }
  }
  // resources (demand) and crash
  // resources: Number, the assignment fields (F11 store / Spider assigns) and crews; every write goes through resModel / crews
  for (const r of project.resources || []) {
    const rid = r.id, key = RM.keyOf ? RM.keyOf(id, 'r', rid) : id + '|r|' + rid, had = !!base.asg[rid], field = 'req.' + rid;
    const v = form.req ? form.req[rid] : undefined;
    let present = had || (num(base.req[rid]) || 0) > 0;
    if (v !== undefined && String(v) !== String(base.req[rid])) {
      const n = num(v);
      if (n !== null && (Number.isNaN(n) || n < 0 || (!ctx.spider && Math.round(n) !== n))) { err(field, rid + ': units must be a whole number'); continue; }
      changed.push(field);
      if (n === null || n === 0) { if (had) later.push([field, (q?: any) => RM.removeAssignment(q, key)]); else delete a.req[rid]; present = false; continue; }
      present = true;
      later.push([field, (q?: any) => (had ? RM.setAssignment(q, key, { number: n }) : RM.addAssignment(q, id, rid, n))]);
    }
    const nowRow = form.asg && form.asg[rid], was = base.asg[rid] || { prod: '', load: '100', loadMin: '', variable: false, numberMin: '', team: '', typeKey: '' };
    if (!nowRow || !present) continue;
    const patch: Record<string, any> = {}, opt = (k?: any) => (String(nowRow[k]).trim() === '' ? null : num(nowRow[k]));
    // L-11: a minimum above the full value is no range (Spider's NumberMin / LoadMin are floors)
    const full = num(form.req ? form.req[rid] : base.req[rid]), ldFull = num(nowRow.load) ?? 100, nMin = num(nowRow.numberMin), lMin = num(nowRow.loadMin);
    if (full !== null && nMin !== null && nMin > full) { err('asg.' + rid + '.numberMin', rid + ': Number min cannot be above Number (' + full + ')', 'err_nmin', { n: full }); continue; }
    if (lMin !== null && lMin > ldFull) { err('asg.' + rid + '.loadMin', rid + ': Load min cannot be above Load (' + ldFull + ' %)', 'err_lmin', { n: ldFull }); continue; }
    for (const k of ['prod', 'loadMin', 'numberMin', 'load']) if (String(nowRow[k]) !== String(was[k])) patch[k] = opt(k);
    for (const k of ['team', 'typeKey']) if (String(nowRow[k]) !== String(was[k])) patch[k] = String(nowRow[k]).trim() || null;
    if (!!nowRow.variable !== !!was.variable) patch.variable = !!nowRow.variable;
    if (Object.keys(patch).length) { changed.push('asg.' + rid); later.push(['asg.' + rid, (q?: any) => { const r = RM.setAssignment(q, key, patch); return r.error || !('prod' in patch || 'load' in patch) ? r : mirrorProduction(r.project, id, rid); }]); }
  }
  if (form.crews && JSON.stringify(form.crews) !== JSON.stringify(base.crews)) {
    for (const c of form.crews) if (!base.crews.includes(c)) later.push(['crews', (q?: any) => CR.assignCrew(q, id, c)]);
    for (const c of base.crews) if (!form.crews.includes(c)) later.push(['crews', (q?: any) => CR.unassignCrew(q, id, c)]);
    changed.push('crews');
  }
  if (diff('crashCut') || diff('crashCost')) {
    const c = num(form.crashCut), k = num(form.crashCost);
    if (c === null && k === null) a.crash = null;
    else if (Number.isNaN(c) || Number.isNaN(k) || c == null || k == null || c < 0 || k < 0) err('crash', 'Crash needs a max cut (days) and a cost per day');
    else if (c > a.dur) err('crash', 'Max cut ' + c + ' is longer than the duration ' + a.dur);
    else a.crash = { ...(a.crash || {}), maxCut: Math.round(c), costPerDay: k };
    changed.push('crash');
  }
  // links (predecessors) from the Links page
  if (form.preds) {
    const before = JSON.stringify(base.preds), now = JSON.stringify(form.preds.map((l?: any) => ({ id: l.id, type: l.type || 'FS', lag: s(l.lag) })));
    if (before !== now) {
      const ids = new Set(project.activities.map((x?: any) => x.id)), out: any[] = [];
      for (const l of form.preds) {
        const lag = num(l.lag);
        if (!ids.has(l.id) || l.id === id) { err('preds', 'Unknown predecessor ' + l.id); continue; }
        if (!['FS', 'SS', 'FF', 'SF'].includes(l.type || 'FS')) { err('preds', 'Link type must be FS, SS, FF or SF'); continue; }
        if (lag === null || Number.isNaN(lag)) { err('preds', 'Lag must be a number. Use a negative number for lead.'); continue; }
        if (Math.round(lag) !== lag) { err('preds', 'Lag of ' + l.id + ' must be whole working days'); continue; }
        const old = (a.preds || []).find((x?: any) => x.id === l.id && (x.type || 'FS') === (l.type || 'FS'));
        out.push({ ...(old || {}), id: l.id, type: l.type || 'FS', lag });
      }
      a.preds = out; changed.push('preds');
    }
  }
  // Data page: volume done (with the plan: a.vol, mirrored to VolPlan / VolDone), target dates, risk code, Monte Carlo flag
  if (diff('volume') || diff('volDone') || diff('volUnit')) {
    const plan = num(form.volume !== undefined ? form.volume : base.volume) || 0, done = num(form.volDone !== undefined ? form.volDone : base.volDone) || 0;
    if (Number.isNaN(num(form.volDone)) || done < 0) err('volDone', 'Volume done must be a number of 0 or more');
    else if (done > plan) err('volDone', 'Volume done ' + done + ' is above the plan ' + plan);
    else if (!errors.some((e?: any) => e.field === 'volume')) later.push(['volume', (q?: any) => AT.setVolume(q, id, { plan, done, unit: String(form.volUnit !== undefined ? form.volUnit : base.volUnit) })]);
    if (diff('volDone') && !changed.includes('volDone')) changed.push('volDone');
  }
  for (const k of ['targetStart', 'targetFin']) if (diff(k)) {
    changed.push(k); if (ctx.spider) notCarried.push(k);
    if (!String(form[k] || '').trim()) delete a[k]; else { const d = dayOf(k); if (d != null) a[k] = k === 'targetFin' ? d + 1 : d; }
  }
  for (const k of ['targetStartT', 'targetFinT']) if (diff(k)) { // time of day of the target, stored beside the day (the schedule ignores both)
    const v = String(form[k] || '').trim();
    if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) err(k, 'Time must be hh:mm'); else { if (v) a[k] = v; else delete a[k]; changed.push(k); if (ctx.spider) notCarried.push(k); }
  }
  if (['targetStart', 'targetFin', 'targetStartT', 'targetFinT'].some(diff) && a.targetStart != null && a.targetFin != null && (a.targetFin <= a.targetStart || (a.targetFin === a.targetStart + 1 && a.targetStartT && a.targetFinT && a.targetFinT < a.targetStartT))) err('targetFin', 'Target finish is before target start.');
  if (diff('riskCode')) { const v = String(form.riskCode).trim(); if (v) a.riskCode = v; else delete a.riskCode; changed.push('riskCode'); if (ctx.spider) notCarried.push('riskCode'); }
  if (form.mc !== undefined && !!form.mc !== !!base.mc) {
    changed.push('mc');
    if (dph === 'Trigger') later.push(['mc', (q?: any) => SW.setTrigger(q, id, { mc: !!form.mc })]);
    else later.push(['mc', (q?: any) => ({ project: setMc(q, id, !!form.mc) })]);
  }
  // Switch / Trigger page
  if (dph === 'Switch' && (diff('swState') || diff('swMode') || diff('swFormula'))) {
    const mode = (form.swMode || base.swMode) === 'formula' ? 'formula' : 'manual', patch = { mode };
    if (mode === 'formula') (patch as any).formula = String(form.swFormula !== undefined ? form.swFormula : base.swFormula); else (patch as any).state = (form.swState || base.swState) === 'No' ? 'No' : 'Yes';
    changed.push('sw'); later.push(['swFormula', (q?: any) => SW.setSwitch(q, id, patch)]);
  }
  if (dph === 'Trigger' && (diff('trigProb') || diff('trigMc') || diff('trigDesc'))) {
    const patch: Record<string, any> = {};
    if (diff('trigProb')) patch.prob = form.trigProb;
    if (form.trigMc !== undefined && !!form.trigMc !== !!base.trigMc) patch.mc = !!form.trigMc;
    if (diff('trigDesc')) patch.desc = String(form.trigDesc);
    if (patch.prob !== undefined && (String(patch.prob).trim() === '' || Number.isNaN(num(patch.prob)))) err('trigProb', 'A probability is a number between 0 and 100 %');
    else { if (patch.prob !== undefined) patch.prob = num(patch.prob); changed.push('trig'); later.push(['trigProb', (q?: any) => SW.setTrigger(q, id, patch)]); }
  }
  // Links page: the condition of a link into this activity (only a link out of a Switch / Trigger has one), unit / calendar / 2nd lag of Spider links, type / lag of successor rows
  const baseTriples = new Set(base.preds.map((b?: any) => `${b.id}|${b.type}|${b.lag}`)); // rows whose type or lag is edited in this same Apply: their Spider cells wait for the next one
  const touched = new Set(changed.includes('preds') ? form.preds.filter((l?: any) => !baseTriples.has(`${l.id}|${l.type || 'FS'}|${s(l.lag)}`)).map((l?: any) => l.id + '>' + id + '|' + (l.type || 'FS')) : []);
  for (const [k, c] of Object.entries(form.pcond || {})) if (c !== (base.pcond || {})[k]) {
    const [pid, type] = k.split('|');
    if (!['Switch', 'Trigger'].includes(AT.dphOf(project.activities.find((x?: any) => x.id === pid) || {}))) { err('pcond', 'Only a link out of a Switch or Trigger has a condition'); continue; }
    changed.push('pcond'); later.push(['pcond', (q?: any) => SW.setLinkCond(q, pid, id, type, c)]);
  }
  for (const [k, patch] of Object.entries(form.lx || {})) if (patch && Object.keys(patch).length) {
    const [pair, type] = k.split('|'), [pid, sid] = pair.split('>');
    if (touched.has(k) || (sid !== id && Object.keys((form.sx || {})[sid + '|' + type] || {}).length)) { err('lx', 'Apply the type or lag of the link ' + pid + ' > ' + sid + ' first, then its unit, calendar or 2nd lag'); continue; }
    changed.push('lx'); later.push(['lx', (q?: any) => LE.setLinkSource(q, pid, sid, type, patch)]);
  }
  for (const [k, patch] of Object.entries(form.sx || {})) if (patch && Object.keys(patch).length) {
    const [sid, type] = k.split('|');
    changed.push('sx'); later.push(['sx', (q?: any) => LE.setSuccLink(q, id, sid, type, patch)]);
  }
  if (form.cond) for (const [k, c] of Object.entries(form.cond)) if (c !== (base.cond || {})[k]) {
    const [succ, type] = k.split('|'); changed.push('cond'); later.push(['cond', (q?: any) => SW.setLinkCond(q, id, succ, type, c)]);
  }
  // Part B pages: rows written through the models (F57 events, F32 cost entries, F59 materials, F34 performance input)
  const rowsChanged = (k?: any) => Array.isArray(form[k]) && JSON.stringify(form[k]) !== JSON.stringify((base as Record<string, any>)[k]);
  if (rowsChanged('prodEvents')) {
    changed.push('prodEvents');
    for (const rid of new Set([...form.prodEvents, ...base.prodEvents].map((e?: any) => e.rid))) later.push(['prodEvents', (q?: any) => {
      const cur = ((RM.extOf(q, 'F57') || {}).events || {})[rid] || [], keep = cur.filter((e?: any) => !(e.act === id || e.kind === 'date')), used = new Set(keep.map((e?: any) => e.id)); let n = 0;
      const mine = form.prodEvents.filter((e?: any) => e.rid === rid).map((e?: any) => { let eid = e.id; while (!eid || used.has(eid)) eid = 'e' + (++n); used.add(eid); return { id: eid, kind: e.kind, date: e.date, act: id, offset: e.offset, delta: e.delta }; });
      return PE.setEvents(q, rid, [...keep, ...mine]);
    }]);
  }
  if (rowsChanged('costEntries')) { changed.push('costEntries'); later.push(['costEntries', (q?: any) => editEntries(q, id, 'F32', CM, form.costEntries, base.costEntries, costRow)]); }
  if (rowsChanged('matEntries')) { changed.push('matEntries'); later.push(['matEntries', (q?: any) => editEntries(q, id, 'F59', MT, form.matEntries, base.matEntries, matRow)]); }
  if (form.perf && PERF_KEYS.some((k?: any) => String(form.perf[k]) !== String(base.perf[k]))) {
    changed.push('perf');
    later.push(['perf', (q?: any) => {
      const rec = PI.readRecord(q), row = { ...(rec.input.rows[id] || {}) };
      for (const k of PERF_KEYS) { const v = num(form.perf[k]); if (Number.isNaN(v) || (v != null && v < 0)) return { error: 'Performance values are numbers of 0 or more' }; if (v == null) delete row[k]; else row[k] = v; }
      const rows = { ...rec.input.rows }; if (Object.keys(row).length) rows[id] = row; else delete rows[id];
      const ids = Object.keys(row).length ? [...new Set([...rec.input.ids, id])] : rec.input.ids;
      return { project: PI.withRecord(q, { ...rec, input: { ...rec.input, rows, ids } }) };
    }]);
  }
  // a cell error (Load, Prod, ...) marks that cell only (board T-08)
  if (!errors.length) for (const [field, fn] of later) { const r = fn(p); if (r.error) { const cellErr = ['load', 'loadMin', 'prod', 'numberMin'].includes(r.error); err(cellErr ? field + '.' + r.error : field, (MSG as Record<string, any>)[r.error] || r.error, cellErr ? 'err_' + r.error.toLowerCase() : undefined); } else p = r.project; }
  // the code last: it renames the activity everywhere
  if (diff('code')) {
    const chk = checkCode(form.code, project, id);
    if (!chk.ok) err('code', chk.reason);
    else if (ctx.spider) err('code', 'The Spider source keys activities by Code: rename it in Spider and import again');
    else { p = renameActivity(p, id, String(form.code)); changed.push('code'); }
  }
  if (errors.length) return { project, errors, changed, notCarried };
  if (!changed.length) return { project, errors, changed, notCarried };
  return { project: ctx.E ? withHorizon(ctx.E, p, project) : p, errors, changed, notCarried: [...new Set(notCarried)] };
}

const blank = (v?: any) => (String(v == null ? '' : v).trim() === '' ? null : num(v));
const orZero = (v?: any) => (blank(v) == null ? 0 : blank(v));
const costRow = (id?: any, r?: any) => ({ comp: r.comp, kind: r.res ? 'assignment' : 'activity', obj: r.res ? id + '|' + r.res : id, fix: orZero(r.fix), hour: blank(r.hour), vol: blank(r.vol), volume: blank(r.volume), fact: blank(r.fact) });
const matRow = (id?: any, r?: any) => ({ mat: r.mat, kind: r.res ? 'assignment' : 'activity', obj: r.res ? id + '|' + r.res : id, mode: r.mode || 'fixed', timing: r.timing || 'even', qty: orZero(r.qty), rate: orZero(r.rate), atStart: orZero(r.atStart), atFinish: orZero(r.atFinish), volume: blank(r.volume) });
/** add / update / remove the rows of one activity in a model (F32 cost entries, F59 material entries) with the model's own add / update / remove checks. */
function editEntries(project?: any, id?: any, extId?: any, M?: any, now?: any, was?: any, toEntry?: any) {
  let m = RM.extOf(project, extId);
  if (!m) return { error: extId === 'F32' ? 'The project has no cost model' : 'The project has no materials' };
  m = extId === 'F32' ? CM.normalizeModel(m, project) : MT.normalizeMaterials(m);
  const byId = new Map(was.map((r?: any) => [r.id, r]));
  const bad = (r?: any) => {
    if (Object.values(toEntry(id, r)).some((v?: any) => typeof v === 'number' && Number.isNaN(v))) return 'Amounts must be numbers';
    if (extId === 'F32') { const c = m.components.find((x?: any) => x.id === r.comp); return !c ? 'No cost component ' + r.comp : c.system || c.basis === 'amount' || c.basis === 'formula' ? c.code + ' is calculated (' + (c.system ? 'default component' : c.basis) + '): it takes no entries' : null; }
    return m.materials.some((x?: any) => x.id === r.mat) || m.sets.some((x?: any) => x.id === r.mat) ? null : 'No material or set ' + r.mat;
  };
  for (const r of now) { const b = bad(r); if (b) return { error: b }; }
  const nowIds = new Set(now.map((r?: any) => r.id));
  for (const r of was) if (!nowIds.has(r.id)) m = M.removeEntry(m, r.id);
  for (const r of now) {
    const old = r.id && byId.get(r.id), res = old ? (JSON.stringify(old) === JSON.stringify(r) ? { ok: true, model: m } : M.updateEntry(m, r.id, toEntry(id, r))) : M.addEntry(m, toEntry(id, r));
    if (!res.ok) return { error: res.error };
    m = res.model;
  }
  return { project: RM.withExt(project, extId, m) };
}

/** Component's cost centre (F58): { code, mode: 'applied' | 'ignored' } (ignored = the centre sums quantities, not the unit cost), null when none. */
export function costCentreOf(project?: any, compId?: any) {
  const c = ((RM.extOf(project, 'F58') || {}).centres || []).find((x?: any) => !x.derived && (x.members || []).some((m?: any) => m.type === 'component' && m.id === compId));
  return c ? { code: c.code, mode: c.ignoreUnitCost ? 'ignored' : 'applied' } : null;
}
/** The calculated components (formula; no entries of their own) of the cost model, for the read-only list on the Cost components page. */
export const costFormulaComps = (project?: any) => (((RM.extOf(project, 'F32') || {}).components) || []).filter((c?: any) => !c.system && (c.basis === 'formula' || c.formula || c.spiderByFormula));
/** Total and free float of a Spider row as the Gantt cells print them (same formatter, unit 'h' | 'd'). */
export const floatCells = (row?: any, unit?: any) => ({ tf: spiderCell('tf', row, { unit }).text, ff: spiderCell('ff', row, { unit }).text });

/** The page tree (SP-17-16): 14 pages; Resources / Resource production / Cost components / Materials / Material sets / User fields show only
 *  when the project has that data (hidden pages are listed dimmed with `none`). */
export const PAGE_IDS = ['data', 'additional', 'links', 'resources', 'production', 'costs', 'materials', 'materialSets', 'userFields', 'switch', 'performance', 'references', 'calculated', 'notes'];
export function pagesFor(project?: any, id?: any, ext?: any) {
  const a = project.activities.find((x?: any) => x.id === id) || {};
  const res = (project.resources || []).length > 0, cost = res && (project.resources || []).some((r?: any) => r.rate > 0) || !!a.crash;
  const x = ext || project.ext || {}, f32 = x.F32 || {}, f59 = x.F59 || {};
  const has = { resources: res, production: res, costs: cost || (f32.components || []).some((c?: any) => !c.system) || (f32.entries || []).length > 0, materials: (f59.materials || []).length > 0, materialSets: (f59.sets || []).length > 0, userFields: !!(x.F49 && (x.F49.fields || []).length) };
  return PAGE_IDS.map((pid?: any, i?: any) => ({ id: pid, n: i + 1, available: (has as Record<string, any>)[pid] !== undefined ? (has as Record<string, any>)[pid] : true, readOnly: pid === 'calculated' }));
}

/** Read-only numbers of the Calculated data page from the CPM the screens show (api.cpm(): Spider under the Spider profile). */
export function calculatedOf(project?: any, cpm?: any, id?: any) {
  if (!cpm || !cpm.S || cpm.S[id] === undefined) return null;
  const a = project.activities.find((x?: any) => x.id === id) || {};
  const S = cpm.S[id], F = cpm.F[id], LS = cpm.LS ? cpm.LS[id] : null, LF = cpm.LF ? cpm.LF[id] : null;
  const ff = cpm.ES && cpm.EF ? freeFloats(project, cpm)[id] : null; // the Gantt's free float (layers.js, per link type, working days)
  return { S, F, LS, LF, TF: cpm.TF ? cpm.TF[id] : null, FF: ff == null ? null : ff, critical: !!(cpm.critical && (cpm.critical.has ? cpm.critical.has(id) : cpm.critical[id])), dur: a.dur };
}
