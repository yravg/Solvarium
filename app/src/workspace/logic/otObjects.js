// Overtime objects (Spider help "Overtime Table", "Overtime properties", "Group of overtime properties", "Overtime Reference book"): a named overtime period
// = { code, name, calendar (the week with the overtime hours), notes, comps: { <cost component code>: percent more per hour }, resources: [resource ids] }.
// Kept in ext.F57.otObjects. STORED ONLY: the cost and time calculation still reads the tier rule (ext.F57.ot, overtime.js); wiring the objects into the
// calculation belongs to the engine wave (E1). ASSUMED: a resource belongs to at most one overtime object (the resource Overtime page selects one).
// Pure; every writer returns { project } | { error }.
import { extOf, withExt, str, num } from './resModel.js';
import * as CB from './calendarBook.js';
import * as CM from './costModel.js';

const CODE = /^[A-Za-z0-9_.-]{1,24}$/;
const f57 = (p) => JSON.parse(JSON.stringify(extOf(p, 'F57') || { v: 1 }));
export const readOt = (p) => (((extOf(p, 'F57') || {}).otObjects) || []).map(o => ({ code: str(o.code), name: str(o.name, o.code), calendar: str(o.calendar), notes: str(o.notes), comps: { ...(o.comps || {}) }, resources: [...(o.resources || [])] }));
const compCodes = (p) => new Map(CM.normalizeModel(p.ext && p.ext.F32, p).components.map(c => [c.code.toUpperCase(), c.code]));

/** the first problem of an overtime object against the project: null | 'code' | 'name' | 'calendar' | 'comp' | 'pct' | 'resource' */
export function checkOt(p, o) {
  if (!CODE.test(str(o.code))) return 'code';
  if (!str(o.name).trim()) return 'name';
  if (o.calendar && !CB.readBook(p).calendars.some(c => c.code === o.calendar)) return 'calendar';
  const known = compCodes(p);
  for (const [c, v] of Object.entries(o.comps || {})) { if (!known.has(c.toUpperCase())) return 'comp'; if (!(Number.isFinite(+v) && +v >= 0)) return 'pct'; }
  const have = new Set((p.resources || []).map(r => r.id));
  if ((o.resources || []).some(r => !have.has(r))) return 'resource';
  return null;
}
/** add or replace the object with this code (a resource named here leaves any other object) */
export function setOt(p, o) {
  const e = checkOt(p, o); if (e) return { error: e };
  const known = compCodes(p), mine = { code: str(o.code), name: str(o.name).trim(), calendar: str(o.calendar), notes: str(o.notes), comps: Object.fromEntries(Object.entries(o.comps || {}).map(([c, v]) => [known.get(c.toUpperCase()), num(v)])), resources: [...new Set(o.resources || [])] };
  const x = f57(p), rest = readOt(p).filter(r => r.code !== mine.code).map(r => ({ ...r, resources: r.resources.filter(id => !mine.resources.includes(id)) }));
  const at = readOt(p).findIndex(r => r.code === mine.code);
  x.otObjects = at < 0 ? [...rest, mine] : [...rest.slice(0, at), mine, ...rest.slice(at)];
  return { project: withExt(p, 'F57', x) };
}
export function removeOt(p, code) {
  if (!readOt(p).some(o => o.code === code)) return { error: 'unknown' };
  const x = f57(p); x.otObjects = readOt(p).filter(o => o.code !== code);
  return { project: withExt(p, 'F57', x) };
}
/** group edit (Spider "Group of overtime properties"): the same patch on several objects; comps are merged, other fields replaced */
export function setOtGroup(p, codes, patch) {
  let q = p;
  for (const code of codes) {
    const cur = readOt(q).find(o => o.code === code); if (!cur) return { error: 'unknown' };
    const r = setOt(q, { ...cur, ...patch, code, comps: { ...cur.comps, ...(patch.comps || {}) } }); if (r.error) return r; q = r.project;
  }
  return { project: q };
}
export const compsText = (comps) => Object.entries(comps || {}).map(([c, v]) => c + '=' + v).join('; ');
/** 'HIRE=50; FUEL=20' -> { HIRE: 50, FUEL: 20 } | null when a part is not code=number */
export function parseComps(text) {
  const out = {}; for (const part of str(text).split(/[;,]/).map(s => s.trim()).filter(Boolean)) { const m = /^([^=:]+)[=:]\s*(-?[0-9.]+)$/.exec(part); if (!m) return null; out[m[1].trim()] = Number(m[2]); }
  return out;
}
