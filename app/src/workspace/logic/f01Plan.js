// F01 Cost components and Materials pages (board T-08): the numbers the two pages print beside the entries an activity carries.
// Pure: reads the project (ext F32 / F17 / F59) and a cost ctx (logic/ctx.js makeCtx), never writes.
import * as RM from './resModel.js';
import * as CR from './crews.js';
import { costCentreOf } from './activityProps.js';
import { consumptionEvents } from './materials.js';

const r2 = (v) => Math.round(v * 100) / 100;
const isCalc = (c) => c.basis === 'formula' || !!c.formula || !!c.spiderByFormula;

/** The cost components the page lists: every component the user can price (a system one, hire / time / penalty, has its own page). */
export const costComps = (project) => (((RM.extOf(project, 'F32') || {}).components) || []).filter(c => !c.system);

/** Cost of the activity's assignments per component: hours x the resource's per-hour amount of that component (F17 costs, Spider's resource cost split). */
function costFromResources(project, id) {
  const a = project.activities.find(x => x.id === id), out = new Map();
  if (!a) return out;
  const rows = (RM.readAssignments({ ...project, activities: [a] }).byAct.get(id) || []).filter(r => r.kind === 'res');
  const res = new Map(RM.readResources(project).map(r => [r.id, r]));
  for (const row of rows) {
    const r = res.get(row.code);
    if (r && r.costsSet) for (const c of r.costs) out.set(c.comp, (out.get(c.comp) || 0) + row.hours * c.perHour);
  }
  return out;
}

/**
 * One row per component for activity `id`: From resources, the activity's own entry (Fixed / Per hour / Per volume, from `entries` = the form's
 * cost entries, the one that applies to the activity itself), the cost centre and Total = From resources + the entries' planned and actual cost
 * (`calc` = costModel.calcModel of the project with those entries; null = Total unknown). A calculated (formula) component takes no entry.
 */
export function costComponentRows(project, id, entries, calc) {
  const fromRes = costFromResources(project, id);
  return costComps(project).map(c => {
    const idx = entries.findIndex(e => e.comp === c.id && !e.res), own = idx >= 0 ? entries[idx] : null;
    const lines = calc ? calc.lines.filter(l => l.comp === c.id && l.act === id) : null, res = r2(fromRes.get(c.id) || 0);
    return { id: c.id, code: c.code, name: c.name, calculated: isCalc(c), fromRes: res, entry: idx, fix: own ? own.fix : '', hour: own ? own.hour : '', vol: own ? own.vol : '',
      centre: costCentreOf(project, c.id), total: lines ? r2(res + lines.reduce((s, l) => s + l.total, 0)) : null };
  });
}

/**
 * Materials this activity uses, from every entry that reaches it (its own, its assignments' and its resources'): per material the modes,
 * Consumption, Supply (negative quantities) and Plan total = Consumption - Supply. [] without F59.
 */
export function materialPlanRows(project, id, ctx) {
  const f59 = RM.extOf(project, 'F59');
  if (!f59 || !ctx) return [];
  const rows = new Map();
  for (const e of consumptionEvents(f59, ctx)) {
    if (e.act !== id) continue;
    const r = rows.get(e.mat) || { mat: e.mat, modes: [], consumption: 0, supply: 0, total: 0 };
    if (!r.modes.includes(e.mode)) r.modes.push(e.mode);
    if (e.qty > 0) r.consumption += e.qty; else r.supply -= e.qty;
    rows.set(e.mat, r);
  }
  return [...rows.values()].map(r => ({ ...r, total: r.consumption - r.supply }));
}

/** Assigned as (board T-08): the crews and skills (a crew of one skill pool) a plain resource row can be swapped for: { crew: [codes], skill: [codes] }; `used` = crews already on the activity. */
export function assignAsOptions(project, rid, used = []) {
  const skills = new Map(CR.readSkills(project).map(s => [s.code, s])), out = { crew: [], skill: [] };
  for (const c of CR.readCrews(project)) {
    if (used.includes(c.code)) continue;
    const pool = c.members.length === 1 && c.members[0].kind === 'P' ? skills.get(c.members[0].code) : null;
    if (pool) { if (pool.resolves.includes(rid)) out.skill.push(c.code); } else if (c.members.some(m => m.kind !== 'P' && m.code === rid)) out.crew.push(c.code);
  }
  return out;
}
