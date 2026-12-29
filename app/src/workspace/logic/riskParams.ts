// F43 Analyze risks: the parameter picker (Show Groups: General, Cost components, Cost centers, Materials, Material centers, Material sets, User fields), the chosen list
// with a required probability each (new ones start at 75 %), the calculation of the chosen parameters per project / phase / activity, and the calculation report.
// What is calculated: the three versions differ in durations and activities only, so every parameter has three-point values from the engine CPM of each version:
// Duration (own and cumulative), Start, Finish and Total Cost (finishTriples + start here), and the project's own data re-evaluated on each version (extraTriples):
// cost components (F32), cost centres (F58), material quantities, sets and centres (F59), numeric user fields. Pure, no state.
import { variantProject, evaluate, finishTriples, onlyIn, orderIssues, WHICH } from './riskScenarios.js';
import { measure, DEFAULT_PROB, clampProb } from './riskTargets.js';
import { normalizeModel, calcModel } from './costModel.js';
import { normalizeCentres, centreValues } from './costCentres.js';
import { normalizeMaterials, consumptionEvents } from './materials.js';
import { makeCtx } from './ctx.js';
import { userFieldKeys } from './loading.js';

export interface RiskParamItem {
  id: string;
  label?: string;
  calc: boolean;
  group?: string;
}

export interface RiskParamGroup {
  id: string;
  items: RiskParamItem[];
}

export interface ChosenRiskParam {
  id: string;
  prob: number;
}

export interface ThreePoint {
  o: number | null;
  ml: number | null;
  p: number | null;
}

export interface RiskCalcRow {
  key: string;
  kind: 'project' | 'wbs' | 'act';
  id: string;
  name: string;
  params: Record<string, Record<string, any> | null>;
}

export const GROUP_IDS = ['general', 'components', 'centres', 'materials', 'matcentres', 'matsets', 'userfields'];
export const GENERAL: RiskParamItem[] = [
  { id: 'dur_remaining', calc: true }, { id: 'dur_cum', calc: true }, { id: 'start', calc: true }, { id: 'finish', calc: true },
];
export const COST: RiskParamItem = { id: 'cost', calc: true };
export const DEFAULT_CHOSEN: readonly ChosenRiskParam[] = Object.freeze([{ id: 'dur_cum', prob: DEFAULT_PROB }, { id: 'finish', prob: DEFAULT_PROB }, { id: 'cost', prob: DEFAULT_PROB }]);
const ext = (p: Record<string, any>, k: string) => (p.ext && p.ext[k]) || null;

/** the picker: [{ id, items: [{ id, label?, calc }] }]. A general item has no label (the window translates its id); the rest carry the project's own names. */
export function parameterGroups(project: Record<string, any>): RiskParamGroup[] {
  let comps: any[] = [], cents: any[] = [], mats: any[] = [], msets: any[] = [], mcents: any[] = [];
  try { comps = normalizeModel(ext(project, 'F32'), project).components || []; } catch { /* a model that cannot be read adds nothing */ }
  try { cents = normalizeCentres(ext(project, 'F58')).centres || []; } catch { /* idem */ }
  try { const m = normalizeMaterials(ext(project, 'F59')); mats = m.materials; msets = m.sets; mcents = m.centres; } catch { /* idem */ }
  const nm = (x: any): string => x.name || x.code || x.id;
  return [
    { id: 'general', items: GENERAL.map(g => ({ ...g })) },
    { id: 'components', items: [{ ...COST }, ...comps.map(c => ({ id: 'comp:' + c.id, label: nm(c), calc: true }))] },
    { id: 'centres', items: cents.map(c => ({ id: 'centre:' + c.id, label: nm(c), calc: true })) },
    { id: 'materials', items: mats.map(m => ({ id: 'mat:' + m.id, label: nm(m), calc: true })) },
    { id: 'matcentres', items: mcents.map(c => ({ id: 'matcentre:' + c.id, label: nm(c), calc: true })) },
    { id: 'matsets', items: msets.map(s => ({ id: 'matset:' + s.id, label: nm(s), calc: true })) },
    { id: 'userfields', items: userFieldKeys(project).map((u: any) => ({ id: 'uf:' + u.key, label: u.key, calc: true })) },
  ];
}
export const itemOf = (groups: RiskParamGroup[], id: string): RiskParamItem | null => { for (const g of groups) { const it = g.items.find(x => x.id === id); if (it) return { ...it, group: g.id }; } return null; };

/** the chosen list, sanitised: known ids only, each once, probability clamped to 0-100, new ones at 75 */
export function cleanChosen(project: Record<string, any>, chosen?: readonly { id: string; prob?: number | null }[] | null): ChosenRiskParam[] {
  const groups = parameterGroups(project), seen = new Set<string>(), out: ChosenRiskParam[] = [];
  for (const c of chosen || DEFAULT_CHOSEN) {
    if (!c || seen.has(c.id) || !itemOf(groups, c.id)) continue;
    seen.add(c.id); out.push({ id: c.id, prob: c.prob == null ? DEFAULT_PROB : clampProb(c.prob) });
  }
  return out;
}
export const addChosen = (project: Record<string, any>, chosen: readonly ChosenRiskParam[] | null | undefined, id: string): ChosenRiskParam[] => cleanChosen(project, [...(chosen || []), { id, prob: DEFAULT_PROB }]);
export const removeChosen = (chosen: readonly ChosenRiskParam[] | null | undefined, id: string): ChosenRiskParam[] => (chosen || []).filter(c => c.id !== id);

// ---------------------------------------------------------------- three-point values of the project's own data
const wbsChain = (w: unknown): string[] => { const p = w && !String(w).startsWith('(') ? String(w).split(' / ') : []; return p.map((_, i) => p.slice(0, i + 1).join(' / ')); };
/** Values of the requested parameters in one version, by scope key ('project', 'wbs:<path>', 'act:<id>'): { vals: { id: Map }, has: Set(activity ids) }; null when the version cannot be scheduled. */
function versionValues(project: Record<string, any>, which: string, ids: string[]): { vals: Record<string, Map<string, number>>; has: Set<string> } | null {
  const v = variantProject(project, which), r = evaluate(v);
  if (!r.ok) return null;
  const vals: Record<string, Map<string, number>> = {}, extOf = (k: string) => (v.ext && v.ext[k]) || null, byId = new Map<string, any>(v.activities.map((a: any) => [a.id, a]));
  const inc = (id: string, key: string, x: number) => { const m = vals[id] || (vals[id] = new Map<string, number>()); m.set(key, (m.get(key) || 0) + x); };
  const add = (id: string, act: string | null | undefined, wbs: unknown, x: number) => { inc(id, 'project', x); if (act) inc(id, 'act:' + act, x); for (const p of wbsChain(wbs)) inc(id, 'wbs:' + p, x); };
  const ctx = makeCtx(v, r.res, v.startDate), mats = normalizeMaterials(extOf('F59')), want = (re: RegExp) => ids.some(i => re.test(i));
  if (want(/^(comp|centre):/)) {
    const calc = calcModel(normalizeModel(extOf('F32'), v), ctx, { materials: mats }), cs = normalizeCentres(extOf('F58')), groups = new Map<string, any[]>();
    const push = (k: string, ln: any) => { if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(ln); };
    for (const ln of calc.lines) {
      add('comp:' + ln.comp, ln.act, ln.phase, ln.total);
      push('project', ln); if (ln.act) push('act:' + ln.act, ln); for (const p of wbsChain(ln.phase)) push('wbs:' + p, ln);
    }
    // a centre is read as the F58 screen shows it ('shown': money, or the quantity when the centre ignores the unit cost), derived centres included
    for (const [k, lines] of groups) { const cv: Record<string, any> = centreValues({ lines, components: {} }, cs); for (const c of cs.centres) if (cv[c.id]) inc('centre:' + c.id, k, cv[c.id].shown); }
  }
  if (want(/^mat/)) {
    // ASSUMED: a material parameter is the quantity consumed (supply is not counted); a set or a centre is the sum of its members' quantities (units are not converted)
    for (const e of consumptionEvents(mats, ctx)) {
      if (!(e.qty > 0)) continue;
      const wbs = (byId.get(e.act) || {}).wbs;
      add('mat:' + e.mat, e.act, wbs, e.qty);
      for (const s of mats.sets) if ((s.members || []).includes(e.mat)) add('matset:' + s.id, e.act, wbs, e.qty);
      for (const g of mats.centres) if ((g.members || []).includes(e.mat)) add('matcentre:' + g.id, e.act, wbs, e.qty);
    }
  }
  if (want(/^uf:/)) for (const a of v.activities) for (const [k, x] of Object.entries(a.uf || {})) if (x !== '' && x !== null && Number.isFinite(+(x as any))) add('uf:' + k, a.id, a.wbs, +(x as any)); // ASSUMED: summed over a phase and the project
  return { vals, has: new Set<string>(v.activities.map((a: any) => a.id)) };
}
/**
 * O / ML / P of the cost components, centres, materials, sets, material centres and user fields among `ids`, as a function (id, scope, key) -> { o, ml, p } where scope is
 * 'project' | 'wbs' | 'act'. An activity missing from a version has null there; a phase or the project is 0 where the version has no value.
 */
export function extraTriples(project: Record<string, any>, ids: string[]): (id: string, scope: string, key: string) => ThreePoint {
  const per = WHICH.map((w: string) => versionValues(project, w, ids)), slot = ['o', 'ml', 'p'] as const;
  return (id, scope, key) => Object.fromEntries(slot.map((k, i) => {
    const r = per[i], where = scope === 'project' ? 'project' : scope + ':' + key;
    return [k, !r || (scope === 'act' && !r.has.has(key)) ? null : +(((r.vals[id] && r.vals[id].get(where)) || 0).toFixed(6))];
  })) as unknown as ThreePoint;
}

// ---------------------------------------------------------------- three-point values of Start (cumulative working days at the start of the work)
/** { project: tp, phases: { wbs: tp }, acts: { id: tp } }, tp = { o, ml, p } (null where a version lacks the activity); a phase starts with its earliest activity */
export function startTriples(project: Record<string, any>): { project: ThreePoint; phases: Record<string, ThreePoint>; acts: Record<string, ThreePoint> } {
  const per: Record<string, { v: any; by: Map<string, any>; at: (id: string) => number }> = {};
  for (const w of WHICH) {
    const v = variantProject(project, w), r = evaluate(v), cal = v.calendars[v.defaultCal];
    per[w] = { v, by: new Map(v.activities.map((a: any) => [a.id, a])), at: (id: string) => cal.idxBefore[r.res.ES[id]] };
  }
  const key: Record<string, 'o' | 'ml' | 'p'> = { opt: 'o', exp: 'ml', pes: 'p' }, acts: Record<string, ThreePoint> = {}, phases: Record<string, ThreePoint> = {};
  const ids: string[] = [...new Set<string>(WHICH.flatMap((w: string) => per[w].v.activities.map((a: any) => a.id)))];
  for (const id of ids) {
    acts[id] = Object.fromEntries(WHICH.map((w: string) => [key[w], per[w].by.has(id) ? per[w].at(id) : null])) as unknown as ThreePoint;
    const a = WHICH.map((w: string) => per[w].by.get(id)).find(Boolean);
    if (!a || !a.wbs) continue;
    const parts = a.wbs.split(' / ');
    for (let i = 1; i <= parts.length; i++) {
      const g = phases[parts.slice(0, i).join(' / ')] || (phases[parts.slice(0, i).join(' / ')] = { o: null, ml: null, p: null });
      for (const k of ['o', 'ml', 'p'] as const) { const st = acts[id][k]; if (st != null && (g[k] == null || st < g[k]!)) g[k] = st; }
    }
  }
  return { project: { o: 0, ml: 0, p: 0 }, phases, acts };
}

const sub = (a: ThreePoint | null, b: ThreePoint | null): ThreePoint | null => (a && b && a.o != null && b.o != null && a.ml != null && b.ml != null && a.p != null && b.p != null ? { o: a.o - b.o, ml: a.ml - b.ml, p: a.p - b.p } : null);
/**
 * The chosen calculable parameters for the project, every phase and every activity: [{ key, kind, id, name, params: { <id>: { prob, plan, target, buffer, planProb, tp } | null } }].
 * Finish and Duration [Cumulative] are the same quantity (working days from the start of the project); Finish also gives the date of the target in the window.
 * Duration, Days remaining: an activity's own duration; a phase or the project: its span (finish - start). Start: cumulative working days at the start of the work.
 */
export function calcRows(
  project: Record<string, any>,
  chosen: readonly ChosenRiskParam[] | null | undefined,
  { model = 'spider', base = 'ml', triples, starts }: { model?: string; base?: string; triples?: any; starts?: any } = {},
): RiskCalcRow[] {
  const list = cleanChosen(project, chosen).filter(c => (itemOf(parameterGroups(project), c.id) || { calc: false }).calc);
  const tr = triples || finishTriples(project), st = starts || startTriples(project), names = new Map<string, string>(project.activities.map((a: any) => [a.id, a.name]));
  const ex = extraTriples(project, list.map(c => c.id).filter(id => !GENERAL.some(g => g.id === id) && id !== 'cost'));
  const tp = (scope: string, id: string, p: string): ThreePoint | null => {
    const fin = scope === 'project' ? tr.project.finish : scope === 'wbs' ? tr.phases[id].finish : tr.acts[id].finish;
    const beg = scope === 'project' ? st.project : scope === 'wbs' ? st.phases[id] : st.acts[id];
    switch (p) {
      case 'dur_cum': case 'finish': return fin;
      case 'start': return beg;
      case 'dur_remaining': return scope === 'act' ? tr.acts[id].dur : sub(fin, beg);
      case 'cost': return scope === 'project' ? tr.project.cost : scope === 'wbs' ? tr.phases[id].cost : tr.acts[id].cost;
      default: return ex(p, scope, id);
    }
  };
  const row = (key: string, kind: 'project' | 'wbs' | 'act', id: string, name: string): RiskCalcRow => ({ key, kind, id, name, params: Object.fromEntries(list.map(c => { const m = measure(tp(kind, id, c.id), c.prob, model, base); return [c.id, m && { prob: c.prob, ...m }]; })) });
  return [
    row('project', 'project', '', project.name || ''),
    ...Object.keys(tr.phases).sort().map(w => row('wbs:' + w, 'wbs', w, w)),
    ...Object.keys(tr.acts).map(id => row('act:' + id, 'act', id, names.get(id) || id)),
  ];
}

/** the calculation report shown after the run (switch "Show calculation report"): what was calculated and the warnings */
export function analysisReport(project: Record<string, any>, chosen: readonly ChosenRiskParam[] | null | undefined, rows: RiskCalcRow[]) {
  const groups = parameterGroups(project), list = cleanChosen(project, chosen), warnings: Array<{ code: string; ids: string[] }> = [];
  const skipped = list.filter(c => !(itemOf(groups, c.id) || { calc: false }).calc).map(c => c.id);
  if (skipped.length) warnings.push({ code: 'not_calculated', ids: skipped });
  const noThree = rows.filter(r => r.kind === 'act' && list.some(c => (itemOf(groups, c.id) || { calc: false }).calc && !r.params[c.id])).map(r => r.id);
  if (noThree.length) warnings.push({ code: 'no_three', ids: noThree });
  const some = onlyIn(project).map((o: any) => o.id);
  if (some.length) warnings.push({ code: 'only_some', ids: some });
  const order = orderIssues(project).map((o: any) => o.id);
  if (order.length) warnings.push({ code: 'order', ids: [...new Set<string>(order)] });
  return {
    versions: 3, project: rows.filter(r => r.kind === 'project').length, phases: rows.filter(r => r.kind === 'wbs').length, activities: rows.filter(r => r.kind === 'act').length,
    calculated: list.filter(c => (itemOf(groups, c.id) || { calc: false }).calc).map(c => c.id), warnings,
  };
}
