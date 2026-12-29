// Overtime objects (Spider help 'Overtime simulation' / 'Overtime properties', audit 256-259; help wave E1). An object = Code, Name, Calendar (its working
// periods are the overtime periods), cost components with a Percentage per hour, and the resources it is assigned to. A resource's hour that falls in the
// object's calendar costs `pct` % more on that component. Stored in ext.F57.otObjects; they become overtime.js tiers for the assigned resources only, so the
// existing cost path (resModel.otFactor) prices them. Same rule as the tiers: the largest percentage of a minute wins, percentages do not add up.
// No imports from resModel (resModel imports this).
import { weekShifts } from './calShifts.ts';
import { normalizeRule, fmtMin } from './overtime.js';
import * as CM from './costModel.js';

export interface OvertimeCompEntry {
  comp: string;
  pct: number;
}

export interface OvertimeObject {
  code: string;
  name: string;
  calendar: string;
  notes?: string;
  comps: OvertimeCompEntry[];
  resources: string[];
}

export interface OvertimeObjectMap {
  code: string;
  name: string;
  calendar: string;
  notes: string;
  comps: Record<string, number>;
  resources: string[];
}

export type OvertimeEditResult = { project: any; error?: undefined } | { error: string; project?: undefined };

// Stored shape (also edited by the F57 card and the Overtime book, the helpers at the end): comps is a map { component code: percent }; an older array [{ comp, pct }] is read too.
const compList = (c: any): OvertimeCompEntry[] => (Array.isArray(c) ? c.map(x => ({ comp: String(x.comp || '*'), pct: Number(x.pct) })) : Object.entries(c || {}).map(([comp, pct]) => ({ comp, pct: Number(pct) })));
export const readOvertimeObjects = (project: any): OvertimeObject[] => ((project && project.ext && project.ext.F57 && project.ext.F57.otObjects) || []).map((o: any) => ({ ...o, comps: compList(o.comps), resources: o.resources || [] }));
const calIds = (p: any): Set<string> => new Set([...Object.keys(p.calendars || {}), ...(((p.spiderSource || {}).calendars) || []).map((c: any) => String(c.Code))]);
const resIds = (p: any): Set<string> => new Set([...(p.resources || []).map((r: any) => r.id), ...(((p.spiderSource || {}).resources) || []).map((r: any) => String(r.Code))]);

/** replace the list of overtime objects. -> { project } | { error: 'code' | 'calendar' | 'pct' | 'resource' } (nothing is written on an error) */
export function setOvertimeObjects(project: any, list: any[] | null | undefined): OvertimeEditResult {
  const cals = calIds(project), res = resIds(project), codes = new Set<string>(), out: any[] = [];
  for (const o of list || []) {
    const code = String(o.code == null ? '' : o.code).trim();
    if (!code || codes.has(code.toLowerCase())) return { error: 'code' };
    codes.add(code.toLowerCase());
    if (!cals.has(String(o.calendar))) return { error: 'calendar' };
    const comps = (o.comps || []).map((c: any) => ({ comp: String(c.comp || '*'), pct: Number(c.pct) }));
    if (comps.some((c: OvertimeCompEntry) => !(Number.isFinite(c.pct) && c.pct >= 0))) return { error: 'pct' };
    const resources = [...new Set<string>((o.resources || []).map(String))];
    if (resources.some(r => !res.has(r))) return { error: 'resource' };
    out.push({ code, name: String(o.name || code), calendar: String(o.calendar), ...(o.notes ? { notes: String(o.notes) } : {}), comps: Object.fromEntries(comps.map((c: OvertimeCompEntry) => [c.comp, c.pct])), resources });
  }
  const f57 = { ...((project.ext && project.ext.F57) || {}) };
  if (out.length) f57.otObjects = out; else delete f57.otObjects;
  const ext = { ...(project.ext || {}) };
  if (Object.keys(f57).length) ext.F57 = f57; else delete ext.F57;
  return { project: { ...project, ext } };
}

/** the object's overtime periods as overtime.js tiers: one per weekday, shift and cost component */
function tiersOf(project: any, o: OvertimeObject): any[] {
  const tiers: any[] = [];
  weekShifts(project, o.calendar).forEach((list: any, day: number) => {
    for (const [s, e] of list || []) if (e > s) for (const c of o.comps) if (c.pct > 0) tiers.push({ comp: c.comp, from: fmtMin(s), to: fmtMin(Math.min(e, 1440)), days: [day], pct: c.pct });
  });
  return tiers;
}
/** the rule that prices a resource: the project rule (or none) plus the tiers of the objects the resource is assigned to; `base` itself when it has none */
export function ruleForResource(project: any, rid: string, base: any): any {
  const mine = readOvertimeObjects(project).filter(o => o.resources.includes(rid));
  if (!mine.length) return base;
  const b = base || normalizeRule({});
  return { ...b, tiers: [...b.tiers, ...mine.flatMap(o => tiersOf(project, o))] };
}

// ---- editing helpers of the F57 card and the Overtime book (help wave E3): one object by code, a group, text <-> components. Pure; { project } | { error }.
// A cost component must exist in the cost model (or be '*' = all); ASSUMED: a resource belongs to at most one object, naming it on one object takes it off the others.
const str = (v: unknown, d = ''): string => (v == null ? d : String(v));
const toMap = (o: OvertimeObject): OvertimeObjectMap => ({ code: o.code, name: o.name, calendar: o.calendar, notes: str(o.notes), comps: Object.fromEntries(o.comps.map(c => [c.comp, c.pct])), resources: [...o.resources] });
export const readOt = (p: any): OvertimeObjectMap[] => readOvertimeObjects(p).map(toMap);
const fromMap = (o: OvertimeObjectMap): any => ({ ...o, comps: Object.entries(o.comps || {}).map(([comp, pct]) => ({ comp, pct })) });
function write(p: any, list: OvertimeObjectMap[]): OvertimeEditResult { return setOvertimeObjects(p, list.map(fromMap)); }
function compsKnown(p: any, comps: Record<string, number> | null | undefined): Record<string, number> | null {
  const known = new Map<string, string>(CM.normalizeModel(p.ext && p.ext.F32, p).components.map((c: any) => [c.code.toUpperCase(), c.code]));
  const out: Record<string, number> = {};
  for (const [c, v] of Object.entries(comps || {})) { const k = c === '*' ? '*' : known.get(c.toUpperCase()); if (!k) return null; out[k] = v; }
  return out;
}
/** add or replace the object with this code; { error: 'code'|'name'|'calendar'|'comp'|'pct'|'resource' } */
export function setOt(p: any, o: any): OvertimeEditResult {
  if (!str(o.name).trim()) return { error: 'name' };
  const comps = compsKnown(p, o.comps); if (!comps) return { error: 'comp' };
  const mine: OvertimeObjectMap = { ...o, code: str(o.code).trim(), name: str(o.name).trim(), comps, resources: [...new Set<string>(o.resources || [])] };
  if (!/^[A-Za-z0-9_.-]{1,24}$/.test(mine.code)) return { error: 'code' };
  const cur = readOt(p), at = cur.findIndex(r => r.code === mine.code);
  const rest = cur.filter(r => r.code !== mine.code).map(r => ({ ...r, resources: r.resources.filter(id => !mine.resources.includes(id)) }));
  return write(p, at < 0 ? [...rest, mine] : [...rest.slice(0, at), mine, ...rest.slice(at)]);
}
export function removeOt(p: any, code: string): OvertimeEditResult {
  const cur = readOt(p); if (!cur.some(o => o.code === code)) return { error: 'unknown' };
  return write(p, cur.filter(o => o.code !== code));
}
/** group edit (Spider "Group of overtime properties"): one patch on several objects; comps are merged, other fields replaced */
export function setOtGroup(p: any, codes: string[], patch: Record<string, any>): OvertimeEditResult {
  let q = p;
  for (const code of codes) {
    const cur = readOt(q).find(o => o.code === code); if (!cur) return { error: 'unknown' };
    const r = setOt(q, { ...cur, ...patch, code, comps: { ...cur.comps, ...(patch.comps || {}) } }); if (r.error) return r; q = r.project;
  }
  return { project: q };
}
export const compsText = (comps: Record<string, number> | null | undefined): string => Object.entries(comps || {}).map(([c, v]) => c + '=' + v).join('; ');
/** 'HIRE=50; FUEL=20' -> { HIRE: 50, FUEL: 20 } | null when a part is not code=number */
export function parseComps(text: unknown): Record<string, number> | null {
  const out: Record<string, number> = {}; for (const part of str(text).split(/[;,]/).map(s => s.trim()).filter(Boolean)) { const m = /^([^=:]+)[=:]\s*(-?[0-9.]+)$/.exec(part); if (!m) return null; out[m[1].trim()] = Number(m[2]); }
  return out;
}
