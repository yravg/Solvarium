// RS-FLD.2: the activity cost fields of a Spider project (CostPlan = remaining, CostFact = actual, CostTotal = both), computed from the cost tables
// of the Spider file (the reduced source with its fileRows, plus the carry ext.F13j when it was kept) and the remaining hours the Spider CPM schedules. Pure.
//   spiderCosts(project, hoursOf) -> Map activity code -> { plan, fact, total, comps: { component: remaining } } | null (no cost tables: the day grid's rule)
// Rule read from the owner's exports (activitiesCosts.Plan, every component of every activity of the CPM and RSC exports but two stale cells):
//   component c of activity a = activitiesCosts Fix + PerVolume x VolPlan + Hour x hours
//     + each activitiesMaterials row (Fix + PerVolume x VolPlan + Hour x hours) x the material's price for c (materialsCosts Fix)
//     + each assignment with a Number: resource-hours (Number x Load / 100 x hours) x (resourcesCosts Hour of c + resourcesMaterials Hour x price for c)
//       + its assignsCosts / assignsMaterials entries (Fix + PerVolume x the assignment's volume + Hour x resource-hours);
//   a formula component (ByFormula) is its formula over the other components of the activity, its own rates ignored (help idh_costformula:
//   without unit costs); CostPlan = sum of c x the unit cost of c (costs.Cost; negative = income, help idh_costs).
//   CostFact = the activity rows of the performance table (no ResCode): the actual Spider recorded; Fix / VolPlan of a started activity are the
//   remaining ones the file already holds.
// The CPM exports of the 1 km road leave drc's cost from an earlier pool pick (exc at 125 h; the CPM schedules ex1 at 148 h, its WorkLoadPlan
// is stale the same way): Spider did not rerun Cost and material calculation after scheduling.
// ASSUMED (no export has them): an activity or material Hour rate x the activity's hours; assignment entries are not multiplied by Number;
// a blank unit cost is 1; Load scales resource-hours as it does WorkLoadPlan. Not modelled: cost periods (costsPeriods, resourcesPeriodsCosts,
// materialsPeriodsCosts: empty in every export) and overtime.
import { spiderFromSource } from '../../../io/spiderCarry.ts';
import { spiderLoad } from '../../../io/spider.js';
import { evaluate } from '../costFormula.ts';

export type SpiderTableRow = Record<string, unknown>;
export type SpiderCostTables = Record<string, SpiderTableRow[]>;

export interface SpiderCostActInput {
  code: string;
  hours: number;
}

export interface SpiderCostRowOut {
  plan: number;
  fact: number;
  total: number;
  comps: Array<[string, number]>;
}

export interface SpiderActivityCost {
  plan: number;
  fact: number;
  total: number;
  comps: Record<string, number>;
}

export interface SpiderCostProject {
  spiderSource?: unknown;
  ext?: Record<string, unknown> | null;
  activities?: Array<{ id: string | number; [k: string]: unknown }>;
  [k: string]: unknown;
}

export type SpiderCostRowsFn = (input: { tables: SpiderCostTables; acts: SpiderCostActInput[] }) => SpiderCostRowOut[] | null;

const n = (v: unknown): number => { const x = parseFloat(String(v)); return Number.isFinite(x) ? x : 0; };
const by = (rows: SpiderTableRow[] | undefined, key: (r: SpiderTableRow) => string): Map<string, SpiderTableRow[]> => {
  const m = new Map<string, SpiderTableRow[]>();
  for (const r of rows || []) { const k = key(r); const arr = m.get(k); if (arr) arr.push(r); else m.set(k, [r]); }
  return m;
};
// RS-FLD.4: the tables the rule reads (the input of spiderCostRows and of the Rust port, engine-rs solvarium-fields cost.rs), one object per source and carry
const COST_TABLES = ['costs', 'materialsCosts', 'resourcesCosts', 'resourcesMaterials', 'activitiesCosts', 'activitiesMaterials', 'assigns', 'assignsCosts', 'assignsMaterials', 'performance', 'activities'] as const;
const rawCache = new WeakMap<object, { carry: unknown; raw: SpiderCostTables }>();
function rawTables(project: SpiderCostProject): SpiderCostTables | null {
  const src = project.spiderSource as { fileRows?: Record<string, SpiderTableRow[]>; [k: string]: unknown } | null | undefined, carry = (project.ext || {}).F13j;
  if (!src || typeof src !== 'object') return null;
  const hit = rawCache.get(src); if (hit && hit.carry === carry) return hit.raw;
  const sp: Record<string, SpiderTableRow[]> = { ...(src.fileRows || {}), ...(spiderFromSource(src, carry) as Record<string, SpiderTableRow[]>) };
  const raw: SpiderCostTables = Object.fromEntries(COST_TABLES.map(k => [k, sp[k] || []]));
  rawCache.set(src, { carry, raw }); return raw;
}

interface ParsedCostTables {
  comps: Array<{ id: string; code: string; name: string; unit: number; formula: string | null }>;
  price: Map<string, number>;
  resCost: Map<string, SpiderTableRow[]>;
  resMat: Map<string, SpiderTableRow[]>;
  actCost: Map<string, SpiderTableRow[]>;
  actMat: Map<string, SpiderTableRow[]>;
  asg: Map<string, SpiderTableRow[]>;
  asgCost: Map<string, SpiderTableRow[]>;
  asgMat: Map<string, SpiderTableRow[]>;
  fact: Map<string, SpiderTableRow[]>;
  vol: Map<string, number>;
}

const tblCache = new WeakMap<SpiderCostTables, ParsedCostTables | null>();
function tables(sp: SpiderCostTables): ParsedCostTables | null {
  const hit = tblCache.get(sp); if (hit !== undefined) return hit;
  const comps = (sp.costs || []).map(c => ({ id: String(c.Code), code: String(c.Code), name: String(c.Name || c.Code), unit: c.Cost == null || c.Cost === '' ? 1 : n(c.Cost), formula: c.ByFormula === 'Yes' ? String(c.Formula || '') : null }));
  const t: ParsedCostTables | null = !comps.length ? null : {
    comps, price: new Map((sp.materialsCosts || []).map(r => [r.MatCode + '|' + r.CostCode, n(r.Fix)])),
    resCost: by(sp.resourcesCosts, r => String(r.ResCode)), resMat: by(sp.resourcesMaterials, r => String(r.ResCode)),
    actCost: by(sp.activitiesCosts, r => String(r.OperCode)), actMat: by(sp.activitiesMaterials, r => String(r.OperCode)),
    asg: by(sp.assigns, r => String(r.OperCode)), asgCost: by(sp.assignsCosts, r => r.OperCode + '|' + r.ResCode), asgMat: by(sp.assignsMaterials, r => r.OperCode + '|' + r.ResCode),
    fact: by((sp.performance || []).filter(r => !r.ResCode), r => String(r.OperCode)), vol: new Map((sp.activities || []).map(r => [String(r.Code), n(r.VolPlan)])),
  };
  tblCache.set(sp, t); return t;
}

/** The rule over plain data: { tables (COST_TABLES rows), acts: [{ code, hours }] } -> [{ plan, fact, total, comps: [[component, remaining]] }] in acts order | null (no cost tables). */
export function spiderCostRows({ tables: sp, acts }: { tables: SpiderCostTables; acts: SpiderCostActInput[] }): SpiderCostRowOut[] | null {
  const t = tables(sp); if (!t) return null;
  return acts.map(({ code, hours: h }) => {
    const vol = t.vol.get(code) || 0, val: Record<string, number> = Object.fromEntries(t.comps.map(c => [c.id, 0]));
    const add = (c: string, v: number): void => { if (c in val) val[c] += v; };
    const entry = (r: SpiderTableRow, hours: number, volume: number): number => n(r.Fix) + n(r.PerVolume) * volume + n(r.Hour) * hours;
    const material = (mat: unknown, qty: number): void => { for (const c of t.comps) add(c.id, qty * (t.price.get(mat + '|' + c.id) || 0)); };
    for (const r of t.actCost.get(code) || []) add(String(r.CostCode), entry(r, h, vol));
    for (const r of t.actMat.get(code) || []) material(r.MatCode, entry(r, h, vol));
    for (const r of t.asg.get(code) || []) {
      if (!n(r.Number)) continue; // a pool or crew placeholder row: its members carry the work
      const rh = n(r.Number) * spiderLoad(r) / 100 * h, av = r.VolPlan != null && r.VolPlan !== '' ? n(r.VolPlan) : vol, k = code + '|' + r.ResCode;
      for (const q of t.resCost.get(String(r.ResCode)) || []) add(String(q.CostCode), n(q.Hour) * rh);
      for (const q of t.resMat.get(String(r.ResCode)) || []) material(q.MatCode, n(q.Hour) * rh);
      for (const q of t.asgCost.get(k) || []) add(String(q.CostCode), entry(q, rh, av));
      for (const q of t.asgMat.get(k) || []) material(q.MatCode, entry(q, rh, av));
    }
    // ASSUMED: formula components in table order (none of the exports chains one formula on another)
    for (const c of t.comps) if (c.formula) { const e = evaluate(c.formula, t.comps, (id: string) => val[id] || 0); val[c.id] = e.ok ? e.value : 0; }
    const plan = t.comps.reduce((s, c) => s + val[c.id] * c.unit, 0), fact = (t.fact.get(code) || []).reduce((s, r) => s + n(r.CostFact), 0);
    return { plan, fact, total: plan + fact, comps: t.comps.map(c => [c.id, val[c.id]] as [string, number]) };
  });
}

const memo = new WeakMap<SpiderCostProject, { hoursOf: (a: { id: string | number; [k: string]: unknown }) => number; rows: SpiderCostRowsFn; out: Map<string | number, SpiderActivityCost> | null }>(); // per project and hours function (the schedule on screen)
/** Map activity id -> { plan, fact, total, comps: { component: remaining } } | null. rows = spiderCostRows, or engineApi.fieldsCost (the Rust port, JS fallback). */
export function spiderCosts(
  project: SpiderCostProject,
  hoursOf: (a: { id: string | number; [k: string]: unknown }) => number,
  rows: SpiderCostRowsFn = spiderCostRows,
): Map<string | number, SpiderActivityCost> | null {
  const raw = rawTables(project); if (!raw) return null;
  const m = memo.get(project); if (m && m.hoursOf === hoursOf && m.rows === rows) return m.out;
  const acts = project.activities || [], r = rows({ tables: raw, acts: acts.map(a => ({ code: String(a.id), hours: hoursOf(a) || 0 })) });
  const out = r && new Map<string | number, SpiderActivityCost>(acts.map((a, i) => [a.id, { plan: r[i].plan, fact: r[i].fact, total: r[i].total, comps: Object.fromEntries(r[i].comps) }]));
  memo.set(project, { hoursOf, rows, out }); return out;
}
