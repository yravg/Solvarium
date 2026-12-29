// Shared helpers of the c01 editors (F01 properties, F09 table, F26 bulk edits): copy a project for an edit, keep the day grid
// long enough for it, and convert between calendar day indices (day 0 = project start) and ISO dates. Pure, node-testable.
// Every editor builds an edited copy with these and hands it to api.commit (the one commit path: undo, Spider source, re-solve).

const DAY = 86400000;

export interface EditCalendar {
  id: string;
  name: string;
  week: number[];
  day0: number;
  horizon: number;
  idxBefore?: ArrayLike<number>;
  exceptions?: unknown;
  workExceptions?: unknown;
  [key: string]: unknown;
}

export interface EditActivity {
  id?: string;
  name?: string;
  dur?: number;
  preds?: Array<Record<string, unknown>>;
  req?: Record<string, number>;
  crash?: unknown;
  cal?: string;
  wbs?: string;
  codes?: unknown[];
  cstr?: { day?: number | null; [key: string]: unknown } | null;
  cstr2?: { day?: number | null; [key: string]: unknown } | null;
  actStart?: number | null;
  actFinish?: number | null;
  [key: string]: unknown;
}

export interface EditProject {
  activities?: EditActivity[];
  resources?: Array<Record<string, unknown>>;
  calendars?: Record<string, EditCalendar>;
  defaultCal?: string;
  defaultDur?: number | string | null;
  horizon?: number;
  ext?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface NewActivityOptions {
  id?: string;
  name?: string;
  taken?: Iterable<string>;
  cal?: string;
  wbs?: string;
}

/** Deep enough copy for an edit: activities, their links and demand are new objects; calendars and the rest are shared (never mutated). */
export function cloneProject<P extends EditProject>(p: P): P {
  return { ...p, activities: (p.activities || []).map(a => cloneAct(a)), resources: (p.resources || []).map(r => ({ ...r })), ext: p.ext ? { ...p.ext } : p.ext };
}
export const cloneAct = <A extends EditActivity>(a: A): A =>
  ({ ...a, preds: (a.preds || []).map(l => ({ ...l })), req: { ...(a.req || {}) }, ...(a.codes ? { codes: [...a.codes] } : {}) });

/** The day grid must reach past the latest possible finish: every activity in series after the latest date constraint or actual date
 *  (an upper bound, so the CPM never runs off the grid), grown with the Data tab's margin (x1.6 + 20) only when it is too short. */
export function withHorizon<P extends EditProject>(
  E: { makeCalendar: (...args: any[]) => EditCalendar },
  p: P,
  before?: EditProject | null,
): P {
  const total = (q: EditProject): number => (q.activities || []).reduce((s, a) => s + Math.max(0, a.dur || 0), 0);
  const sum = total(p), grew = !before || sum > total(before);
  let anchor = 0;
  for (const a of p.activities || []) {
    for (const c of [a.cstr, a.cstr2]) if (c && c.day != null) anchor = Math.max(anchor, c.day);
    for (const d of [a.actStart, a.actFinish]) if (d != null) anchor = Math.max(anchor, d);
  }
  const tooShort = (grew && Math.ceil(sum * 1.6) + 20 > (p.horizon || 0)) || (anchor > 0 && anchor + Math.ceil(sum * 1.4) + 20 > (p.horizon || 0));
  const horizon = tooShort ? Math.max(p.horizon || 0, anchor + Math.ceil(sum * 1.6) + 20) : (p.horizon || 0);
  const usesBuiltin = (p.activities || []).some(a => a.cal === 'wd5' || a.cal === 'all7');
  const day0 = ((p.calendars || {})[p.defaultCal || ''] || ({} as Partial<EditCalendar>)).day0 || 0;
  if (horizon === p.horizon && !(usesBuiltin && (!p.calendars?.wd5 || !p.calendars?.all7))) return p;
  return { ...p, horizon, calendars: growCalendars(E, p.calendars, horizon, day0, usesBuiltin) };
}

export const isoOfDay = (day: number, day0ms: number): string => new Date(day0ms + day * DAY).toISOString().slice(0, 10);
export function dayOfIso(iso: unknown, day0ms: number): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Number.isFinite(t) ? Math.round((t - day0ms) / DAY) : null;
}
/** Working days of `cal` in [from, to) (day indices). */
export function workDaysBetween(cal: { idxBefore?: ArrayLike<number>; horizon: number } | null | undefined, from: number, to: number): number {
  if (!cal || to <= from) return 0;
  const ib = cal.idxBefore, cap = (t: number): number => Math.max(0, Math.min(t, cal.horizon + 1));
  return ib ? ib[cap(to)] - ib[cap(from)] : to - from;
}
/** The id rule of a project: the most common prefix before a trailing number ('A' for A1..A30); next free number after the largest. */
export function nextActivityId(project: { activities?: Array<{ id?: string | number }> }, taken?: Iterable<string>): string {
  const acts = project.activities || [];
  const ids = acts.map(a => String(a.id)), used = new Set([...ids, ...(taken || [])]), count = new Map<string, { n: number; max: number; w: number }>();
  let best: { k: string; c: { n: number; max: number; w: number } } | null = null;
  for (const id of ids) {
    const m = /^(.*?)(\d+)$/.exec(id); if (!m) continue;
    const c = (count.get(m[1]) || { n: 0, max: 0, w: 0 }); c.n++; c.max = Math.max(c.max, +m[2]);
    if (m[2].length > 1 && m[2][0] === '0') c.w = Math.max(c.w, m[2].length); // zero padded (J001): keep the width
    count.set(m[1], c);
  }
  for (const [k, c] of count) if (!best || c.n > best.c.n) best = { k, c };
  const prefix = best ? best.k : 'A';
  let n = best ? best.c.max + 1 : acts.length + 1;
  const pad = (v: number): string => (best && best.c.w ? String(v).padStart(best.c.w, '0') : String(v));
  while (used.has(prefix + pad(n))) n++;
  return prefix + pad(n);
}
/** SP-05-51: a new activity is 5 working days (project property `defaultDur` when set), Duration type, ASAP, next id of the pattern. */
export function defaultNewActivity(project: EditProject, opts: NewActivityOptions = {}): EditActivity {
  const dur = project.defaultDur !== '' && project.defaultDur != null && Number.isFinite(+project.defaultDur) ? Math.max(0, Math.round(+project.defaultDur)) : 5;
  return { id: opts.id || nextActivityId(project, opts.taken), name: opts.name || 'New activity', dur, preds: [], req: {}, crash: null, cal: opts.cal || project.defaultCal, wbs: opts.wbs !== undefined ? opts.wbs : undefined, codes: [] };
}

// Calendars for a (possibly longer) horizon. A project keeps every calendar it has (imported ids, weeks, holidays, extra
// fields); one that ends before `horizon` is rebuilt to it from its own week and exception days. `wd5` / `all7` are added
// when `needDefaults` asks for them (the built-in 5-day and 24/7 calendars the Data tab and the agent can name).
export function growCalendars(
  E: { makeCalendar: (...args: any[]) => EditCalendar },
  calendars: Record<string, EditCalendar> | null | undefined,
  horizon: number,
  day0: number,
  needDefaults?: boolean,
): Record<string, EditCalendar> {
  const out: Record<string, EditCalendar> = {};
  for (const [k, c] of Object.entries(calendars || {})) {
    out[k] = c.horizon >= horizon ? c
      : { ...c, ...E.makeCalendar(c.id, c.name, c.week, c.day0, horizon, { nonWorkDays: c.exceptions, workDays: c.workExceptions }) };
  }
  if (needDefaults) {
    if (!out.wd5) out.wd5 = E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], day0, horizon);
    if (!out.all7) out.all7 = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], day0, horizon);
  }
  return out;
}
