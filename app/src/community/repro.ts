// Repro pack (COM-003, PRD 7.3): a schedule question that anyone can reproduce. Pure: no React, no DOM, no storage.
import { makeCalendar, solveCPM } from '../engine/engine.js';
import { drivingPreds } from '../analysis/forensics/windows.ts';
import { isoAddDays } from '../util/dates.ts';

export const FORMAT = 'solvarium-repro';
export const LIMITS = { horizon: 20000, activities: 20000, links: 100000, resources: 2000, calendars: 200 } as const;

export type ReproScope = 'whole' | 'selection' | 'driving' | string;

export interface ReproBuildOptions {
  scope?: ReproScope;
  ids?: Array<string | number>;
  target?: string;
  anonymise?: boolean;
  calendars?: boolean;
  resources?: boolean;
  costs?: boolean;
  notes?: boolean;
  stamp?: string;
  profile?: string;
  startDate?: string;
  engine?: string;
  cpm?: any;
}

export interface ReproPack {
  format: typeof FORMAT;
  v: number;
  scope: ReproScope;
  options: { anonymise: boolean; calendars: boolean; resources: boolean; costs: boolean; notes: boolean };
  engine: string;
  profile: string;
  stamp: string;
  dataDate: string;
  counts: { activities: number; links: number; cutLinks: number; resources: number; calendars: number };
  finish: number;
  resultHash: string;
  sameAsSource: boolean;
  project: any;
  packHash?: string;
}

const EPOCH = '2000-01-03';
const ACT_KEYS = ['dur', 'cstr', 'cstr2', 'intr', 'actStart', 'actFinish', 'status', 'remain', 'kind', 'msKind'] as const;
const COST_ACT_KEYS = ['crash', 'timeCost', 'penalty'] as const;
const GENERIC = /^(A|ACT|M|MS|T|TASK|ID|WBS|R|RISK|P|PRJ|PROJECT|K|C|W)\d+$/i;

const canon = (v: unknown): string => Array.isArray(v)
  ? '[' + v.map(canon).join(',') + ']'
  : v && typeof v === 'object'
    ? '{' + Object.keys(v as Record<string, unknown>).filter((k) => (v as Record<string, unknown>)[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon((v as Record<string, unknown>)[k])).join(',') + '}'
    : JSON.stringify(v === undefined ? null : v);

function hashText(s: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 13);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export const hashOf = (v: unknown): string => hashText(canon(v));
export const packHash = (pack: Record<string, unknown> | null | undefined): string => {
  const { packHash: _h, ...rest } = pack || {};
  void _h;
  return hashOf(rest);
};

function resultHash(project: any, cpm: any): string {
  return hashOf({ finish: cpm.makespan, rows: project.activities.map((a: any) => [a.id, cpm.ES[a.id], cpm.EF[a.id], cpm.LS[a.id], cpm.LF[a.id], cpm.TF[a.id]]) });
}

function drivingSet(project: any, cpm: any, target?: string): Set<string> {
  const byId = new Map(project.activities.map((a: any) => [a.id, a]));
  const t: string = target && byId.has(target)
    ? target
    : project.activities.reduce((m: string | null, a: any) => (m == null || cpm.EF[a.id] >= cpm.EF[m] ? a.id : m), null);
  const keep = new Set<string>([t]), todo: string[] = [t], rev = { project, cpm, byId };
  while (todo.length) for (const id of drivingPreds(rev, todo.pop()!)) if (!keep.has(id)) { keep.add(id); todo.push(id); }
  return keep;
}

export function buildReproPack(project: any, opts: ReproBuildOptions = {}): ReproPack {
  const o = { scope: 'whole' as ReproScope, anonymise: true, calendars: true, resources: true, costs: false, notes: false, stamp: '', profile: 'day', engine: 'js', ...opts };
  const src = o.cpm || solveCPM(project);
  const keep = o.scope === 'selection' ? new Set((o.ids || []).map(String)) : o.scope === 'driving' ? drivingSet(project, src, o.target) : new Set<string>(project.activities.map((a: any) => a.id));
  const acts = project.activities.filter((a: any) => keep.has(a.id));
  if (!acts.length) throw new Error('The repro pack has no activity: pick a selection or another scope.');
  const anon = o.anonymise;
  const actId = new Map<string, string>(acts.map((a: any, i: number) => [a.id, anon ? 'A' + (i + 1) : a.id]));
  const cals = Object.values(project.calendars || {}) as any[];
  const calId = new Map<string, string>(cals.map((c, i) => [c.id, anon ? 'K' + (i + 1) : c.id]));
  const res = (project.resources || []) as any[];
  const resId = new Map<string, string>(res.map((r, i) => [r.id, anon ? 'R' + (i + 1) : r.id]));
  const label = (prefix: string) => {
    const m = new Map<string, string>();
    return (v: string | null | undefined): string | null | undefined => {
      if (v == null || v === '') return v;
      if (!anon) return v;
      if (!m.has(v)) m.set(v, prefix + (m.size + 1));
      return m.get(v);
    };
  };
  const wbs = label('W'), code = label('C');
  let cutLinks = 0;
  const activities = acts.map((a: any) => {
    const x: Record<string, any> = { id: actId.get(a.id), name: anon ? actId.get(a.id) : a.name };
    for (const k of ACT_KEYS) if (a[k] !== undefined) x[k] = JSON.parse(JSON.stringify(a[k]));
    if (o.costs) for (const k of COST_ACT_KEYS) if (a[k] !== undefined) x[k] = JSON.parse(JSON.stringify(a[k]));
    x.preds = (a.preds || []).filter((p: any) => { const ok = keep.has(p.id); if (!ok) cutLinks++; return ok; }).map((p: any) => ({ id: actId.get(p.id), type: p.type || 'FS', lag: p.lag || 0 }));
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
  const day0 = ((project.calendars && project.calendars[project.defaultCal]) || cals[0] || { day0: 0 }).day0 || 0;
  const body = {
    key: 'repro', name: 'Repro pack', unit: project.unit || 'wd', horizon: project.horizon, defaultCal: calId.get(project.defaultCal) || project.defaultCal,
    dataDate: project.dataDate | 0, startDate: anon || !o.startDate ? isoAddDays(EPOCH, day0) : o.startDate,
    ...(project.deadlineWd != null ? { deadlineWd: project.deadlineWd } : {}),
    ...(o.costs ? { dayCost: project.dayCost || 0, penaltyPerDay: project.penaltyPerDay || 0, currency: project.currency } : {}),
    ...(project.ext && project.ext.F69 ? { ext: { F69: JSON.parse(JSON.stringify(project.ext.F69)) } } : {}),
    ...(o.notes && project.note ? { note: project.note } : {}),
    calendars, resources, activities,
  };
  const sandbox = projectFromBody(body), cpm = solveCPM(sandbox);
  const sameAsSource = acts.every((a: any) => { const b = actId.get(a.id)!; return cpm.ES[b] === src.ES[a.id] && cpm.EF[b] === src.EF[a.id] && cpm.TF[b] === src.TF[a.id]; });
  let stamp = String(o.stamp || '');
  if (anon) for (const s of namesOf(project)) stamp = stamp.replace(wordRe(s, 'gi'), '$1Repro pack$2');
  const pack: ReproPack = {
    format: FORMAT, v: 1, scope: o.scope, options: { anonymise: anon, calendars: o.calendars, resources: o.resources, costs: o.costs, notes: o.notes },
    engine: o.engine, profile: o.profile, stamp, dataDate: body.startDate,
    counts: { activities: activities.length, links: activities.reduce((n: number, a: any) => n + a.preds.length, 0), cutLinks, resources: resources.length, calendars: Object.keys(calendars).length },
    finish: cpm.makespan, resultHash: resultHash(sandbox, cpm), sameAsSource, project: body,
  };
  pack.packHash = packHash(pack as unknown as Record<string, unknown>);
  return pack;
}

function projectFromBody(body: any): any {
  const p = JSON.parse(JSON.stringify(body));
  p.calendars = Object.fromEntries(Object.entries(body.calendars).map(([k, c]: [string, any]) => [k, makeCalendar(c.id, c.name, c.week, c.day0, c.horizon, { nonWorkDays: c.exceptions, workDays: c.workExceptions })]));
  return p;
}

const LINK_TYPES = new Set(['FS', 'SS', 'FF', 'SF']);
const num = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const days = (v: unknown): boolean => v == null || (Array.isArray(v) && v.length <= LIMITS.horizon + 2 && v.every((t) => Number.isInteger(t) && (t as number) >= 0 && (t as number) <= LIMITS.horizon + 1));

export function validatePack(pack: any): ReproPack {
  const bad = (why: string): never => { throw new Error('This is not a valid repro pack: ' + why + '.'); };
  if (!pack || typeof pack !== 'object' || pack.format !== FORMAT) bad('wrong format');
  const p = pack.project;
  if (!p || typeof p !== 'object' || !Array.isArray(p.activities) || !p.activities.length) bad('no activities');
  if (!Number.isInteger(p.horizon) || p.horizon < 1 || p.horizon > LIMITS.horizon) bad('horizon must be 1 to ' + LIMITS.horizon + ' days');
  if (p.activities.length > LIMITS.activities) bad('more than ' + LIMITS.activities + ' activities');
  const cals = (p.calendars && typeof p.calendars === 'object' && !Array.isArray(p.calendars) ? Object.values(p.calendars) : bad('no calendars')) as any[];
  if (!cals.length || cals.length > LIMITS.calendars) bad('1 to ' + LIMITS.calendars + ' calendars');
  for (const c of cals) {
    if (!c || !Array.isArray(c.week) || c.week.length !== 7 || !c.week.every((w: unknown) => typeof w === 'boolean' || w === 0 || w === 1)) bad('a calendar week must be 7 booleans');
    if (!Number.isInteger(c.day0) || c.day0 < 0 || c.day0 > 6) bad('a calendar day0 must be 0 to 6');
    if (!Number.isInteger(c.horizon) || c.horizon < 1 || c.horizon > LIMITS.horizon) bad('a calendar horizon must be 1 to ' + LIMITS.horizon + ' days');
    if (!days(c.exceptions) || !days(c.workExceptions)) bad('calendar exceptions must be day numbers inside the horizon');
  }
  if (!Array.isArray(p.resources || []) || (p.resources || []).length > LIMITS.resources) bad('more than ' + LIMITS.resources + ' resources');
  for (const r of p.resources || []) if (!r || typeof r.id !== 'string' || !num(r.cap, 0, 1e6)) bad('a resource needs an id and a capacity');
  const ids = new Set(p.activities.map((a: any) => a && a.id));
  if (ids.size !== p.activities.length || [...ids].some((id) => typeof id !== 'string' || !id)) bad('activity ids must be distinct strings');
  let links = 0;
  for (const a of p.activities) {
    if (!num(a.dur, 0, LIMITS.horizon)) bad('activity ' + a.id + ' needs a duration of 0 to ' + LIMITS.horizon + ' days');
    if (a.cal != null && !(p.calendars[a.cal])) bad('activity ' + a.id + ' uses a calendar the pack does not have');
    if (!Array.isArray(a.preds || [])) bad('activity ' + a.id + ' has bad links');
    for (const l of a.preds || []) {
      if (!l || !ids.has(l.id) || !LINK_TYPES.has(l.type || 'FS') || !num(l.lag || 0, -LIMITS.horizon, LIMITS.horizon)) bad('activity ' + a.id + ' has a link to a missing activity or a bad type or lag');
      if (++links > LIMITS.links) bad('more than ' + LIMITS.links + ' links');
    }
    if (a.req != null && (typeof a.req !== 'object' || !Object.values(a.req).every((n) => num(n, 0, 1e6)))) bad('activity ' + a.id + ' has a bad resource demand');
  }
  if (p.defaultCal != null && !p.calendars[p.defaultCal]) bad('the default calendar is missing');
  return pack as ReproPack;
}

export function openInSandbox(pack: any): { project: any; cpm: any; resultHash: string; same: boolean } {
  if (!pack || pack.format !== FORMAT || !pack.project || !Array.isArray(pack.project.activities)) throw new Error('This is not a Solvarium repro pack.');
  if (pack.packHash !== packHash(pack)) throw new Error('The repro pack was changed after it was built: its hash does not match.');
  validatePack(pack);
  const project = { ...projectFromBody(pack.project), key: 'repro-sandbox', name: 'Sandbox: repro pack', sandbox: true };
  const cpm = solveCPM(project), h = resultHash(project, cpm);
  return { project, cpm, resultHash: h, same: h === pack.resultHash };
}

function namesOf(project: any): string[] {
  const out = new Set<unknown>([project.name, project.code, project.key !== 'construction' && project.key, project.note]);
  for (const a of project.activities || []) { out.add(a.name); out.add(a.id); out.add(a.wbs); for (const c of a.codes || []) out.add(c); if (a.note) out.add(a.note); }
  for (const r of project.resources || []) { out.add(r.name); out.add(r.id); }
  for (const c of Object.values(project.calendars || {}) as any[]) { out.add(c.name); out.add(c.id); }
  return [...out].filter((s): s is string => typeof s === 'string' && s.trim().length >= 3 && !GENERIC.test(s.trim()) && !/^\d+$/.test(s.trim())).sort((a, b) => b.length - a.length);
}

const wordRe = (s: string, f = 'i'): RegExp => new RegExp('(^|[^a-z0-9])' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)', f);

export function leaks(pack: unknown, project: any): string[] {
  const text = JSON.stringify(pack);
  return namesOf(project).filter((s) => wordRe(s).test(text));
}
