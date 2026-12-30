// I-06 the planner side of the hosted web viewer: what F67 publishes to app/webviewer.mjs for one round, and how the submitted entries come back as an F67 return.
// Pure over a day-grid project (CPM dates, like F67's own form); nothing here changes the schedule: a return goes through F67's Consolidate and Apply.
//
//   siteSlug(name)                         a viewer address from a project name
//   siteFrom(project, round, managers, users, o)   the publish body (o.auth 'codes' | 'users': access codes, or product users checked by the product server): rows per manager, read-only Gantt rows, KPIs, users (name, manager, access, password)
//   returnFor(ret)                         the server return of one manager as F67 entries ({ id, pct, actStart, actFinish }) and the notes
//   accessCode()                           a random access code (shown once; the server keeps only a hash)
import * as E from '../../engine/engine.js';
import { isoOf } from './projectProps.ts';
import { isWork, pctNow } from './perfInput.ts';
import * as M from './measure.ts';

export interface SiteActivity {
  id: string;
  name: string;
  dur: number;
  status?: string;
  [key: string]: unknown;
}

export interface SiteProject {
  name?: string;
  activities?: SiteActivity[];
  [key: string]: unknown;
}

export interface SiteRound {
  id: string;
  dataDate?: string;
  [key: string]: unknown;
}

export interface SiteManager {
  id: string;
}

export interface SiteUser {
  user: string;
  password?: string;
  managerId: string;
  name?: string;
  access: string;
}

export interface SiteRow {
  id: string;
  name: string;
  planStart: string;
  planFinish: string;
  now: number;
  status: string;
}

export interface SiteGanttRow {
  id: string;
  name: string;
  start: string;
  finish: string;
  pct: number;
  critical: boolean;
}

export interface SiteKpi {
  finish: string;
  pct: number;
  criticalLeft: number;
  dataDate: string;
}

export interface SitePayload {
  title: string;
  auth: 'codes' | 'users';
  round: { id: string; dataDate: string };
  rows: Record<string, SiteRow[]>;
  gantt: SiteGanttRow[];
  kpi: SiteKpi;
  users: Array<{ user: string; password: string; managerId: string; name: string; access: string }>;
}

export interface SiteFromOptions {
  startDate?: string;
  plan?: Record<string, unknown>;
  title?: string;
  auth?: string;
}

export interface RawSiteReturnEntry {
  id: string;
  pct?: number | null;
  actStart?: string;
  actFinish?: string;
  note?: string;
  remDays?: number | null;
}

export interface SiteReturnEntry {
  id: string;
  pct?: number;
  actStart?: string;
  actFinish?: string;
}

export interface SiteReturnNote {
  id: string;
  note?: string;
  rem?: number;
}

export interface SiteReturn {
  entries: SiteReturnEntry[];
  notes: SiteReturnNote[];
}

export const siteSlug = (name: unknown): string =>
  (String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'plan').padEnd(2, 'x');

const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0 O 1 l I
export function accessCode(n = 12, rnd: (k: number) => ArrayLike<number> = (k) => crypto.getRandomValues(new Uint32Array(k))): string {
  return Array.from(rnd(n), v => ALPHABET[v % ALPHABET.length]).join('');
}

export function siteFrom(
  project: SiteProject,
  round: SiteRound,
  managers: SiteManager[],
  users: SiteUser[],
  { startDate, plan = {}, title, auth = 'codes' }: SiteFromOptions = {},
): SitePayload {
  const cpm = E.solveCPM(project) as { ok?: boolean; S: Record<string, number>; F: Record<string, number>; critical?: Set<string> | string[] };
  const acts = project.activities || [];
  const byId = new Map(acts.map(a => [a.id, a]));
  const iso = (d: number | null | undefined): string => (d == null || !startDate ? '' : isoOf(d, startDate));
  const rows: Record<string, SiteRow[]> = {};
  for (const m of managers) {
    if (!users.some(u => u.managerId === m.id)) continue;
    const built = (M.buildForm as (p: unknown, r: unknown, m: unknown, o: unknown) => { rows: Array<{ id: string; name: string; planStart: string; planFinish: string }> })(project, round, m, { startDate, plan });
    rows[m.id] = built.rows.map(r => {
      const a = byId.get(r.id);
      return {
        id: r.id,
        name: r.name,
        planStart: r.planStart,
        planFinish: r.planFinish,
        now: a ? pctNow(a) : 0,
        status: a ? (a.status === 'Complete' ? 'complete' : a.status === 'Active' ? 'in progress' : 'not started') : '',
      };
    });
  }
  const work = acts.filter(isWork);
  const crit: Set<string> = cpm.critical instanceof Set ? cpm.critical : new Set(cpm.critical || []);
  const gantt: SiteGanttRow[] = work.slice(0, 2000).map(a => ({
    id: a.id,
    name: a.name,
    start: cpm.ok ? iso(cpm.S[a.id]) : '',
    finish: cpm.ok && cpm.F[a.id] != null ? iso(cpm.F[a.id] - (cpm.F[a.id] > cpm.S[a.id] ? 1 : 0)) : '',
    pct: pctNow(a),
    critical: crit.has(a.id),
  }));
  const dur = work.reduce((s, a) => s + a.dur, 0);
  const done = work.reduce((s, a) => s + a.dur * pctNow(a) / 100, 0);
  const kpi: SiteKpi = {
    finish: gantt.reduce((m, g) => (g.finish > m ? g.finish : m), ''),
    pct: dur ? Math.round(done / dur * 100) : 0,
    criticalLeft: work.filter(a => crit.has(a.id) && pctNow(a) < 100).length,
    dataDate: round.dataDate || '',
  };
  return {
    title: title || project.name || round.id,
    auth: auth === 'users' ? 'users' : 'codes',
    round: { id: round.id, dataDate: round.dataDate || '' },
    rows,
    gantt,
    kpi,
    users: users.map(u => ({ user: u.user, password: u.password || '', managerId: u.managerId, name: u.name || u.user, access: u.access })),
  };
}

export function returnFor(ret: { entries?: RawSiteReturnEntry[] } | null | undefined): SiteReturn {
  const list = (ret && ret.entries) || [];
  return {
    entries: list.map(e => {
      const o: SiteReturnEntry = { id: e.id };
      if (e.pct != null) o.pct = e.pct;
      if (e.actStart) o.actStart = e.actStart;
      if (e.actFinish) o.actFinish = e.actFinish;
      return o;
    }),
    notes: list
      .filter(e => e.note || e.remDays != null)
      .map(e => ({ id: e.id, ...(e.note ? { note: e.note } : {}), ...(e.remDays != null ? { rem: e.remDays } : {}) })),
  };   // F67 has no field for a remaining duration: it reaches the planner as a line, never into the schedule
}
