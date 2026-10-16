// Overtime objects (Spider help 'Overtime simulation' / 'Overtime properties', audit 256-259; help wave E1). An object = Code, Name, Calendar (its working
// periods are the overtime periods), cost components with a Percentage per hour, and the resources it is assigned to. A resource's hour that falls in the
// object's calendar costs `pct` % more on that component. Stored in ext.F57.otObjects; they become overtime.js tiers for the assigned resources only, so the
// existing cost path (resModel.otFactor) prices them. Same rule as the tiers: the largest percentage of a minute wins, percentages do not add up.
// No imports from resModel (resModel imports this).
import { weekShifts } from './calShifts.js';
import { normalizeRule, fmtMin } from './overtime.js';

// Stored shape (shared with otObjects.js of the reference-book wave): comps is a map { component code: percent }; an older array [{ comp, pct }] is read too.
const compList = (c) => (Array.isArray(c) ? c.map(x => ({ comp: String(x.comp || '*'), pct: Number(x.pct) })) : Object.entries(c || {}).map(([comp, pct]) => ({ comp, pct: Number(pct) })));
export const readOvertimeObjects = (project) => ((project && project.ext && project.ext.F57 && project.ext.F57.otObjects) || []).map(o => ({ ...o, comps: compList(o.comps), resources: o.resources || [] }));
const calIds = (p) => new Set([...Object.keys(p.calendars || {}), ...(((p.spiderSource || {}).calendars) || []).map(c => String(c.Code))]);
const resIds = (p) => new Set([...(p.resources || []).map(r => r.id), ...(((p.spiderSource || {}).resources) || []).map(r => String(r.Code))]);

/** replace the list of overtime objects. -> { project } | { error: 'code' | 'calendar' | 'pct' | 'resource' } (nothing is written on an error) */
export function setOvertimeObjects(project, list) {
  const cals = calIds(project), res = resIds(project), codes = new Set(), out = [];
  for (const o of list || []) {
    const code = String(o.code == null ? '' : o.code).trim();
    if (!code || codes.has(code.toLowerCase())) return { error: 'code' };
    codes.add(code.toLowerCase());
    if (!cals.has(String(o.calendar))) return { error: 'calendar' };
    const comps = (o.comps || []).map(c => ({ comp: String(c.comp || '*'), pct: Number(c.pct) }));
    if (comps.some(c => !(Number.isFinite(c.pct) && c.pct >= 0))) return { error: 'pct' };
    const resources = [...new Set((o.resources || []).map(String))];
    if (resources.some(r => !res.has(r))) return { error: 'resource' };
    out.push({ code, name: String(o.name || code), calendar: String(o.calendar), comps: Object.fromEntries(comps.map(c => [c.comp, c.pct])), resources });
  }
  const f57 = { ...((project.ext && project.ext.F57) || {}) };
  if (out.length) f57.otObjects = out; else delete f57.otObjects;
  const ext = { ...(project.ext || {}) };
  if (Object.keys(f57).length) ext.F57 = f57; else delete ext.F57;
  return { project: { ...project, ext } };
}

/** the object's overtime periods as overtime.js tiers: one per weekday, shift and cost component */
function tiersOf(project, o) {
  const tiers = [];
  weekShifts(project, o.calendar).forEach((list, day) => {
    for (const [s, e] of list || []) if (e > s) for (const c of o.comps) if (c.pct > 0) tiers.push({ comp: c.comp, from: fmtMin(s), to: fmtMin(Math.min(e, 1440)), days: [day], pct: c.pct });
  });
  return tiers;
}
/** the rule that prices a resource: the project rule (or none) plus the tiers of the objects the resource is assigned to; `base` itself when it has none */
export function ruleForResource(project, rid, base) {
  const mine = readOvertimeObjects(project).filter(o => o.resources.includes(rid));
  if (!mine.length) return base;
  const b = base || normalizeRule({});
  return { ...b, tiers: [...b.tiers, ...mine.flatMap(o => tiersOf(project, o))] };
}
