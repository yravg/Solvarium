// F01 Cost components and Materials pages (board T-08): the numbers the two pages print beside the entries an activity carries.
// Pure: reads the project (ext F32 / F17 / F59) and a cost ctx (logic/ctx.js makeCtx), never writes.
import * as RM from './resModel.js';
import * as CR from './crews.ts';
import { costCentreOf } from './activityProps.ts';
import { consumptionEvents } from './materials.js';

export interface F01CostComp {
  id: string;
  code: string;
  name: string;
  system?: boolean;
  basis?: string;
  formula?: string;
  spiderByFormula?: boolean;
}

export interface F01CostEntry {
  comp: string;
  res?: string;
  fix?: string | number;
  hour?: string | number;
  vol?: string | number;
}

export interface F01CostComponentRow {
  id: string;
  code: string;
  name: string;
  calculated: boolean;
  fromRes: number;
  entry: number;
  fix: string | number;
  hour: string | number;
  vol: string | number;
  centre: unknown;
  total: number | null;
}

export interface F01MaterialPlanRow {
  mat: string;
  modes: string[];
  consumption: number;
  supply: number;
  total: number;
}

export interface AssignAsOptions {
  crew: string[];
  skill: string[];
}

export interface F01PlanProject {
  activities: Array<{ id: string; [key: string]: unknown }>;
  [key: string]: unknown;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;
const isCalc = (c: F01CostComp): boolean => c.basis === 'formula' || !!c.formula || !!c.spiderByFormula;

/** The cost components the page lists: every component the user can price (a system one, hire / time / penalty, has its own page). */
export const costComps = (project: F01PlanProject): F01CostComp[] =>
  (((RM.extOf(project, 'F32') || {}) as { components?: F01CostComp[] }).components || []).filter(c => !c.system);

/** Cost of the activity's assignments per component: hours x the resource's per-hour amount of that component (F17 costs, Spider's resource cost split). */
function costFromResources(project: F01PlanProject, id: string): Map<string, number> {
  const a = project.activities.find(x => x.id === id), out = new Map<string, number>();
  if (!a) return out;
  const asg = RM.readAssignments({ ...project, activities: [a] }) as { byAct: Map<string, Array<{ kind: string; code: string; hours: number }>> };
  const rows = (asg.byAct.get(id) || []).filter(r => r.kind === 'res');
  const res = new Map((RM.readResources(project) as Array<{ id: string; costsSet?: boolean; costs: Array<{ comp: string; perHour: number }> }>).map(r => [r.id, r]));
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
export function costComponentRows(
  project: F01PlanProject,
  id: string,
  entries: F01CostEntry[],
  calc: { lines: Array<{ comp: string; act: string; total: number }> } | null | undefined,
): F01CostComponentRow[] {
  const fromRes = costFromResources(project, id);
  return costComps(project).map(c => {
    const idx = entries.findIndex(e => e.comp === c.id && !e.res), own = idx >= 0 ? entries[idx] : null;
    const lines = calc ? calc.lines.filter(l => l.comp === c.id && l.act === id) : null, res = r2(fromRes.get(c.id) || 0);
    return {
      id: c.id, code: c.code, name: c.name, calculated: isCalc(c), fromRes: res, entry: idx, fix: own ? (own.fix ?? '') : '', hour: own ? (own.hour ?? '') : '', vol: own ? (own.vol ?? '') : '',
      centre: costCentreOf(project, c.id), total: lines ? r2(res + lines.reduce((s, l) => s + l.total, 0)) : null,
    };
  });
}

/**
 * Materials this activity uses, from every entry that reaches it (its own, its assignments' and its resources'): per material the modes,
 * Consumption, Supply (negative quantities) and Plan total = Consumption - Supply. [] without F59.
 */
export function materialPlanRows(project: F01PlanProject, id: string, ctx: unknown): F01MaterialPlanRow[] {
  const f59 = RM.extOf(project, 'F59');
  if (!f59 || !ctx) return [];
  const rows = new Map<string, F01MaterialPlanRow>();
  for (const e of consumptionEvents(f59, ctx) as Array<{ act: string; mat: string; mode: string; qty: number }>) {
    if (e.act !== id) continue;
    const r = rows.get(e.mat) || { mat: e.mat, modes: [], consumption: 0, supply: 0, total: 0 };
    if (!r.modes.includes(e.mode)) r.modes.push(e.mode);
    if (e.qty > 0) r.consumption += e.qty; else r.supply -= e.qty;
    rows.set(e.mat, r);
  }
  return [...rows.values()].map(r => ({ ...r, total: r.consumption - r.supply }));
}

/** Assigned as (board T-08): the crews and skills (a crew of one skill pool) a plain resource row can be swapped for: { crew: [codes], skill: [codes] }; `used` = crews already on the activity. */
export function assignAsOptions(project: F01PlanProject, rid: string, used: string[] = []): AssignAsOptions {
  const skills = new Map((CR.readSkills(project) as Array<{ code: string; resolves: string[] }>).map(s => [s.code, s]));
  const out: AssignAsOptions = { crew: [], skill: [] };
  for (const c of CR.readCrews(project) as Array<{ code: string; members: Array<{ kind: string; code: string }> }>) {
    if (used.includes(c.code)) continue;
    const pool = c.members.length === 1 && c.members[0].kind === 'P' ? skills.get(c.members[0].code) : null;
    if (pool) { if (pool.resolves.includes(rid)) out.skill.push(c.code); } else if (c.members.some(m => m.kind !== 'P' && m.code === rid)) out.crew.push(c.code);
  }
  return out;
}
