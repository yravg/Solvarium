// Repro pack (COM-003, PRD 7.3): a schedule question that anyone can reproduce. Pure: no React, no DOM, no storage.
//   buildReproPack(project, opts)  the pack of the open version: logic, durations, lags, calendars, constraints, resources and
//                                  demands, the calc options and stamp, with names and codes replaced (default on), dates moved to a
//                                  fixed epoch and notes, user fields and file paths dropped. Carries the CPM result hash of the pack.
//   openInSandbox(pack)            a sandbox project from the pack (never synced back), solved; `same` = it gives the poster's hash
//   leaks(pack, project)           the original names and codes that would leave the computer (empty = safe to post)
//   packHash(pack)                 the content hash the server checks (server/community.mjs)
//   validatePack(pack)             throws unless the pack is well formed and small enough to solve (server create() and openInSandbox)
// Scope: 'whole' | 'selection' (opts.ids) | 'driving' (opts.target, default the activity that finishes last, the later one on a tie: the target and every
// ancestor reached through driving links, the same drivingPreds() test the F14 longest path uses). Links to activities left out are dropped
// and counted in `counts.cutLinks`.
import { makeCalendar, solveCPM } from '../engine/engine.js';
import { drivingPreds } from '../analysis/forensics/windows.js';

export const FORMAT = 'solvarium-repro';
const EPOCH = '2000-01-03'; // a Monday; day 0 of an anonymised pack falls on the calendar's own weekday after it
const ACT_KEYS = ['dur', 'cstr', 'cstr2', 'intr', 'actStart', 'actFinish', 'status', 'remain', 'kind', 'msKind'];
const COST_ACT_KEYS = ['crash', 'timeCost', 'penalty'];
const GENERIC = /^(A|ACT|M|MS|T|TASK|ID|WBS|R|RISK|P|PRJ|PROJECT|K|C|W)\d+$/i; // collides with the pack's own labels

// ---- hashing: canonical JSON (sorted keys), two FNV-1a 32 lanes -> 16 hex characters, the same in node and the browser
const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
  : JSON.stringify(v === undefined ? null : v);
function hashText(s) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 13); }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
export const hashOf = (v) => hashText(canon(v));
export const packHash = (pack) => { const { packHash: _h, ...rest } = pack || {}; return hashOf(rest); };

/** The CPM numbers a reader compares: per activity ES / EF / LS / LF / TF, and the finish. */
function resultHash(project, cpm) {
  return hashOf({ finish: cpm.makespan, rows: project.activities.map(a => [a.id, cpm.ES[a.id], cpm.EF[a.id], cpm.LS[a.id], cpm.LF[a.id], cpm.TF[a.id]]) });
}

function drivingSet(project, cpm, target) {
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const t = target && byId.has(target) ? target : project.activities.reduce((m, a) => (m == null || cpm.EF[a.id] >= cpm.EF[m] ? a.id : m), null);
  const keep = new Set([t]), todo = [t], rev = { project, cpm, byId };
  while (todo.length) for (const id of drivingPreds(rev, todo.pop())) if (!keep.has(id)) { keep.add(id); todo.push(id); }
  return keep;
}

const isoAdd = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

/**
 * opts: { scope = 'whole', ids, target, anonymise = true, calendars = true, resources = true, costs = false, notes = false,
 *         stamp = '', profile = 'day', startDate, engine = 'js', cpm (the source's solveCPM result, else solved here) }
 */
export function buildReproPack(project, opts = {}) {
  const o = { scope: 'whole', anonymise: true, calendars: true, resources: true, costs: false, notes: false, stamp: '', profile: 'day', engine: 'js', ...opts };
  const src = o.cpm || solveCPM(project);
  const keep = o.scope === 'selection' ? new Set((o.ids || []).map(String)) : o.scope === 'driving' ? drivingSet(project, src, o.target) : new Set(project.activities.map(a => a.id));
  const acts = project.activities.filter(a => keep.has(a.id));
  if (!acts.length) throw new Error('The repro pack has no activity: pick a selection or another scope.');
  const anon = o.anonymise;
  const actId = new Map(acts.map((a, i) => [a.id, anon ? 'A' + (i + 1) : a.id]));
  const cals = Object.values(project.calendars || {});
  const calId = new Map(cals.map((c, i) => [c.id, anon ? 'K' + (i + 1) : c.id]));
  const res = project.resources || [];
  const resId = new Map(res.map((r, i) => [r.id, anon ? 'R' + (i + 1) : r.id]));
  const label = (prefix) => { const m = new Map(); return (v) => { if (v == null || v === '') return v; if (!anon) return v; if (!m.has(v)) m.set(v, prefix + (m.size + 1)); return m.get(v); }; };
  const wbs = label('W'), code = label('C');
  let cutLinks = 0;
  const activities = acts.map(a => {
    const x = { id: actId.get(a.id), name: anon ? actId.get(a.id) : a.name };
    for (const k of ACT_KEYS) if (a[k] !== undefined) x[k] = JSON.parse(JSON.stringify(a[k]));
    if (o.costs) for (const k of COST_ACT_KEYS) if (a[k] !== undefined) x[k] = JSON.parse(JSON.stringify(a[k]));
    x.preds = (a.preds || []).filter(p => { const ok = keep.has(p.id); if (!ok) cutLinks++; return ok; }).map(p => ({ id: actId.get(p.id), type: p.type || 'FS', lag: p.lag || 0 }));
    x.req = o.resources ? Object.fromEntries(Object.entries(a.req || {}).filter(([r]) => resId.has(r)).map(([r, n]) => [resId.get(r), n])) : {};
    x.crash = o.costs && a.crash ? a.crash : null;
    x.cal = calId.get(a.cal || project.defaultCal) || a.cal;
    if (a.wbs) x.wbs = wbs(a.wbs);
    if (Array.isArray(a.codes)) x.codes = a.codes.map(code);
    if (o.notes && a.note) x.note = a.note;
    return x;
  });
  const calendars = Object.fromEntries(cals.map((c, i) => [calId.get(c.id), {
    id: calId.get(c.id), name: anon ? 'Calendar ' + (i + 1) : c.name, week: [...c.week], day0: c.day0, horizon: c.horizon,
    exceptions: o.calendars ? [...(c.exceptions || [])] : [], workExceptions: o.calendars ? [...(c.workExceptions || [])] : [],
  }]));
  const resources = o.resources ? res.map((r, i) => ({ id: resId.get(r.id), name: anon ? 'Resource ' + (i + 1) : r.name, cap: r.cap, ...(o.costs && r.rate != null ? { rate: r.rate } : {}) })) : [];
  const day0 = (project.calendars && project.calendars[project.defaultCal] || cals[0] || { day0: 0 }).day0 || 0;
  const body = {
    key: 'repro', name: 'Repro pack', unit: project.unit || 'wd', horizon: project.horizon, defaultCal: calId.get(project.defaultCal) || project.defaultCal,
    dataDate: project.dataDate | 0, startDate: anon || !o.startDate ? isoAdd(EPOCH, day0) : o.startDate,
    ...(project.deadlineWd != null ? { deadlineWd: project.deadlineWd } : {}),
    ...(o.costs ? { dayCost: project.dayCost || 0, penaltyPerDay: project.penaltyPerDay || 0, currency: project.currency } : {}),
    ...(project.ext && project.ext.F69 ? { ext: { F69: JSON.parse(JSON.stringify(project.ext.F69)) } } : {}), // the interruption option the CPM reads
    ...(o.notes && project.note ? { note: project.note } : {}),
    calendars, resources, activities,
  };
  // shortcut: the F03 calendar book and the Spider source are left out (they carry real names); a project that needs them for its
  // dates solves on the materialised calendars above, and `sameAsSource` says when that changed a number.
  const sandbox = projectFromBody(body), cpm = solveCPM(sandbox);
  const sameAsSource = acts.every(a => { const b = actId.get(a.id); return cpm.ES[b] === src.ES[a.id] && cpm.EF[b] === src.EF[a.id] && cpm.TF[b] === src.TF[a.id]; });
  let stamp = String(o.stamp || '');
  if (anon) for (const s of namesOf(project)) stamp = stamp.replace(wordRe(s, 'gi'), '$1Repro pack$2');
  const pack = {
    format: FORMAT, v: 1, scope: o.scope, options: { anonymise: anon, calendars: o.calendars, resources: o.resources, costs: o.costs, notes: o.notes },
    engine: o.engine, profile: o.profile, stamp, dataDate: body.startDate,
    counts: { activities: activities.length, links: activities.reduce((n, a) => n + a.preds.length, 0), cutLinks, resources: resources.length, calendars: Object.keys(calendars).length },
    finish: cpm.makespan, resultHash: resultHash(sandbox, cpm), sameAsSource, project: body,
  };
  pack.packHash = packHash(pack);
  return pack;
}

function projectFromBody(body) {
  const p = JSON.parse(JSON.stringify(body));
  p.calendars = Object.fromEntries(Object.entries(body.calendars).map(([k, c]) => [k, makeCalendar(c.id, c.name, c.week, c.day0, c.horizon, { nonWorkDays: c.exceptions, workDays: c.workExceptions })]));
  return p;
}

// packHash is a plain content hash anyone can recompute, so the shape and size are checked before a reader's tab solves a pack
export const LIMITS = { horizon: 20000, activities: 20000, links: 100000, resources: 2000, calendars: 200 };
const LINK_TYPES = new Set(['FS', 'SS', 'FF', 'SF']);
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const days = (v) => v == null || (Array.isArray(v) && v.length <= LIMITS.horizon + 2 && v.every(t => Number.isInteger(t) && t >= 0 && t <= LIMITS.horizon + 1));

/** Throws an Error naming the first problem; returns the pack when it is a well-formed repro pack within LIMITS. */
export function validatePack(pack) {
  const bad = (why) => { throw new Error('This is not a valid repro pack: ' + why + '.'); };
  if (!pack || typeof pack !== 'object' || pack.format !== FORMAT) bad('wrong format');
  const p = pack.project;
  if (!p || typeof p !== 'object' || !Array.isArray(p.activities) || !p.activities.length) bad('no activities');
  if (!Number.isInteger(p.horizon) || p.horizon < 1 || p.horizon > LIMITS.horizon) bad('horizon must be 1 to ' + LIMITS.horizon + ' days');
  if (p.activities.length > LIMITS.activities) bad('more than ' + LIMITS.activities + ' activities');
  const cals = p.calendars && typeof p.calendars === 'object' && !Array.isArray(p.calendars) ? Object.values(p.calendars) : bad('no calendars');
  if (!cals.length || cals.length > LIMITS.calendars) bad('1 to ' + LIMITS.calendars + ' calendars');
  for (const c of cals) {
    if (!c || !Array.isArray(c.week) || c.week.length !== 7 || !c.week.every(w => typeof w === 'boolean' || w === 0 || w === 1)) bad('a calendar week must be 7 booleans');
    if (!Number.isInteger(c.day0) || c.day0 < 0 || c.day0 > 6) bad('a calendar day0 must be 0 to 6');
    if (!Number.isInteger(c.horizon) || c.horizon < 1 || c.horizon > LIMITS.horizon) bad('a calendar horizon must be 1 to ' + LIMITS.horizon + ' days');
    if (!days(c.exceptions) || !days(c.workExceptions)) bad('calendar exceptions must be day numbers inside the horizon');
  }
  if (!Array.isArray(p.resources || []) || (p.resources || []).length > LIMITS.resources) bad('more than ' + LIMITS.resources + ' resources');
  for (const r of p.resources || []) if (!r || typeof r.id !== 'string' || !num(r.cap, 0, 1e6)) bad('a resource needs an id and a capacity');
  const ids = new Set(p.activities.map(a => a && a.id));
  if (ids.size !== p.activities.length || [...ids].some(id => typeof id !== 'string' || !id)) bad('activity ids must be distinct strings');
  let links = 0;
  for (const a of p.activities) {
    if (!num(a.dur, 0, LIMITS.horizon)) bad('activity ' + a.id + ' needs a duration of 0 to ' + LIMITS.horizon + ' days');
    if (a.cal != null && !(p.calendars[a.cal])) bad('activity ' + a.id + ' uses a calendar the pack does not have');
    if (!Array.isArray(a.preds || [])) bad('activity ' + a.id + ' has bad links');
    for (const l of a.preds || []) {
      if (!l || !ids.has(l.id) || !LINK_TYPES.has(l.type || 'FS') || !num(l.lag || 0, -LIMITS.horizon, LIMITS.horizon)) bad('activity ' + a.id + ' has a link to a missing activity or a bad type or lag');
      if (++links > LIMITS.links) bad('more than ' + LIMITS.links + ' links');
    }
    if (a.req != null && (typeof a.req !== 'object' || !Object.values(a.req).every(n => num(n, 0, 1e6)))) bad('activity ' + a.id + ' has a bad resource demand');
  }
  if (p.defaultCal != null && !p.calendars[p.defaultCal]) bad('the default calendar is missing');
  return pack;
}

/** -> { project, cpm, resultHash, same } ; throws on a file that is not a repro pack or was changed after it was built. */
export function openInSandbox(pack) {
  if (!pack || pack.format !== FORMAT || !pack.project || !Array.isArray(pack.project.activities)) throw new Error('This is not a Solvarium repro pack.');
  if (pack.packHash !== packHash(pack)) throw new Error('The repro pack was changed after it was built: its hash does not match.');
  validatePack(pack);
  const project = { ...projectFromBody(pack.project), key: 'repro-sandbox', name: 'Sandbox: repro pack', sandbox: true };
  const cpm = solveCPM(project), h = resultHash(project, cpm);
  return { project, cpm, resultHash: h, same: h === pack.resultHash };
}

function namesOf(project) {
  const out = new Set([project.name, project.code, project.key !== 'construction' && project.key, project.note]);
  for (const a of project.activities || []) { out.add(a.name); out.add(a.id); out.add(a.wbs); for (const c of a.codes || []) out.add(c); if (a.note) out.add(a.note); }
  for (const r of project.resources || []) { out.add(r.name); out.add(r.id); }
  for (const c of Object.values(project.calendars || {})) { out.add(c.name); out.add(c.id); }
  return [...out].filter(s => typeof s === 'string' && s.trim().length >= 3 && !GENERIC.test(s.trim()) && !/^\d+$/.test(s.trim())).sort((a, b) => b.length - a.length);
}

// a name as a whole word: 'EXC' is a resource code, never the start of "exceptions"
const wordRe = (s, f = 'i') => new RegExp('(^|[^a-z0-9])' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)', f);

/** The original names and codes found in the pack (whole words, case-insensitive). The composer refuses to send while this is not empty. */
export function leaks(pack, project) {
  const text = JSON.stringify(pack);
  return namesOf(project).filter(s => wordRe(s).test(text));
}
