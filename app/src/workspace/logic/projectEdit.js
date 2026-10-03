// Shared helpers of the c01 editors (F01 properties, F09 table, F26 bulk edits): copy a project for an edit, keep the day grid
// long enough for it, and convert between calendar day indices (day 0 = project start) and ISO dates. Pure, node-testable.
// Every editor builds an edited copy with these and hands it to api.commit (the one commit path: undo, Spider source, re-solve).
import { growCalendars } from '../../state/shared.js';

const DAY = 86400000;

/** Deep enough copy for an edit: activities, their links and demand are new objects; calendars and the rest are shared (never mutated). */
export function cloneProject(p) {
  return { ...p, activities: p.activities.map(a => cloneAct(a)), resources: (p.resources || []).map(r => ({ ...r })), ext: p.ext ? { ...p.ext } : p.ext };
}
export const cloneAct = (a) => ({ ...a, preds: (a.preds || []).map(l => ({ ...l })), req: { ...(a.req || {}) }, ...(a.codes ? { codes: [...a.codes] } : {}) });

/** The day grid must reach past the latest possible finish: every activity in series after the latest date constraint or actual date
 *  (an upper bound, so the CPM never runs off the grid), grown with the Data tab's margin (x1.6 + 20) only when it is too short. */
export function withHorizon(E, p, before) {
  const total = (q) => q.activities.reduce((s, a) => s + Math.max(0, a.dur || 0), 0);
  const sum = total(p), grew = !before || sum > total(before);
  let anchor = 0;
  for (const a of p.activities) {
    for (const c of [a.cstr, a.cstr2]) if (c && c.day != null) anchor = Math.max(anchor, c.day);
    for (const d of [a.actStart, a.actFinish]) if (d != null) anchor = Math.max(anchor, d);
  }
  const tooShort = (grew && Math.ceil(sum * 1.6) + 20 > (p.horizon || 0)) || (anchor > 0 && anchor + Math.ceil(sum * 1.4) + 20 > (p.horizon || 0));
  const horizon = tooShort ? Math.max(p.horizon || 0, anchor + Math.ceil(sum * 1.6) + 20) : p.horizon;
  const usesBuiltin = p.activities.some(a => a.cal === 'wd5' || a.cal === 'all7');
  const day0 = ((p.calendars || {})[p.defaultCal] || {}).day0 || 0;
  if (horizon === p.horizon && !(usesBuiltin && (!p.calendars.wd5 || !p.calendars.all7))) return p;
  return { ...p, horizon, calendars: growCalendars(E, p.calendars, horizon, day0, usesBuiltin) };
}

export const isoOfDay = (day, day0ms) => new Date(day0ms + day * DAY).toISOString().slice(0, 10);
export function dayOfIso(iso, day0ms) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Number.isFinite(t) ? Math.round((t - day0ms) / DAY) : null;
}
/** Working days of `cal` in [from, to) (day indices). */
export function workDaysBetween(cal, from, to) {
  if (!cal || to <= from) return 0;
  const ib = cal.idxBefore, cap = (t) => Math.max(0, Math.min(t, cal.horizon + 1));
  return ib ? ib[cap(to)] - ib[cap(from)] : to - from;
}
/** The id rule of a project: the most common prefix before a trailing number ('A' for A1..A30); next free number after the largest. */
export function nextActivityId(project, taken) {
  const ids = project.activities.map(a => String(a.id)), used = new Set([...ids, ...(taken || [])]), count = new Map();
  let best = null;
  for (const id of ids) {
    const m = /^(.*?)(\d+)$/.exec(id); if (!m) continue;
    const c = (count.get(m[1]) || { n: 0, max: 0, w: 0 }); c.n++; c.max = Math.max(c.max, +m[2]);
    if (m[2].length > 1 && m[2][0] === '0') c.w = Math.max(c.w, m[2].length); // zero padded (J001): keep the width
    count.set(m[1], c);
  }
  for (const [k, c] of count) if (!best || c.n > best.c.n) best = { k, c };
  const prefix = best ? best.k : 'A';
  let n = best ? best.c.max + 1 : project.activities.length + 1;
  const pad = (v) => (best && best.c.w ? String(v).padStart(best.c.w, '0') : String(v));
  while (used.has(prefix + pad(n))) n++;
  return prefix + pad(n);
}
/** SP-05-51: a new activity is 5 working days (project property `defaultDur` when set), Duration type, ASAP, next id of the pattern. */
export function defaultNewActivity(project, opts = {}) {
  const dur = Number.isFinite(+project.defaultDur) && project.defaultDur !== '' && project.defaultDur != null ? Math.max(0, Math.round(+project.defaultDur)) : 5;
  return { id: opts.id || nextActivityId(project, opts.taken), name: opts.name || 'New activity', dur, preds: [], req: {}, crash: null, cal: opts.cal || project.defaultCal, wbs: opts.wbs !== undefined ? opts.wbs : undefined, codes: [] };
}
