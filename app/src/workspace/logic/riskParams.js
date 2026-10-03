// F43 Analyze risks: the parameter picker (Show Groups: General, Cost components, Cost centers, Materials, Material centers, Material sets, User fields), the chosen list
// with a required probability each (new ones start at 75 %), the calculation of the chosen parameters per project / phase / activity, and the calculation report.
// What can be calculated: the three versions differ in durations and activities only, so Duration (own and cumulative), Start, Finish and Total Cost have three-point values
// (the engine CPM of each version, finishTriples + start here); a cost component, centre, material, set or user field is LISTED from the project's own data and
// stays "not calculated in this build" (calc: false), never given an invented number. Pure, no state.
import { variantProject, evaluate, finishTriples, onlyIn, orderIssues, WHICH } from './riskScenarios.js';
import { measure, DEFAULT_PROB, clampProb } from './riskTargets.js';
import { normalizeModel } from './costModel.js';
import { normalizeCentres } from './costCentres.js';
import { normalizeMaterials } from './materials.js';
import { userFieldKeys } from './loading.js';

export const GROUP_IDS = ['general', 'components', 'centres', 'materials', 'matcentres', 'matsets', 'userfields'];
export const GENERAL = [
  { id: 'dur_remaining', calc: true }, { id: 'dur_cum', calc: true }, { id: 'start', calc: true }, { id: 'finish', calc: true },
];
export const COST = { id: 'cost', calc: true };
export const DEFAULT_CHOSEN = Object.freeze([{ id: 'dur_cum', prob: DEFAULT_PROB }, { id: 'finish', prob: DEFAULT_PROB }, { id: 'cost', prob: DEFAULT_PROB }]);
const ext = (p, k) => (p.ext && p.ext[k]) || null;

/** the picker: [{ id, items: [{ id, label?, calc }] }]. A general item has no label (the window translates its id); the rest carry the project's own names. */
export function parameterGroups(project) {
  let comps = [], cents = [], mats = [], msets = [], mcents = [];
  try { comps = normalizeModel(ext(project, 'F32'), project).components || []; } catch { /* a model that cannot be read adds nothing */ }
  try { cents = normalizeCentres(ext(project, 'F58')).centres || []; } catch { /* idem */ }
  try { const m = normalizeMaterials(ext(project, 'F59')); mats = m.materials; msets = m.sets; mcents = m.centres; } catch { /* idem */ }
  const nm = (x) => x.name || x.code || x.id;
  return [
    { id: 'general', items: GENERAL.map(g => ({ ...g })) },
    { id: 'components', items: [{ ...COST }, ...comps.map(c => ({ id: 'comp:' + c.id, label: nm(c), calc: false }))] },
    { id: 'centres', items: cents.map(c => ({ id: 'centre:' + c.id, label: nm(c), calc: false })) },
    { id: 'materials', items: mats.map(m => ({ id: 'mat:' + m.id, label: nm(m), calc: false })) },
    { id: 'matcentres', items: mcents.map(c => ({ id: 'matcentre:' + c.id, label: nm(c), calc: false })) },
    { id: 'matsets', items: msets.map(s => ({ id: 'matset:' + s.id, label: nm(s), calc: false })) },
    { id: 'userfields', items: userFieldKeys(project).map(u => ({ id: 'uf:' + u.key, label: u.key, calc: false })) },
  ];
}
export const itemOf = (groups, id) => { for (const g of groups) { const it = g.items.find(x => x.id === id); if (it) return { ...it, group: g.id }; } return null; };

/** the chosen list, sanitised: known ids only, each once, probability clamped to 0-100, new ones at 75 */
export function cleanChosen(project, chosen) {
  const groups = parameterGroups(project), seen = new Set(), out = [];
  for (const c of chosen || DEFAULT_CHOSEN) {
    if (!c || seen.has(c.id) || !itemOf(groups, c.id)) continue;
    seen.add(c.id); out.push({ id: c.id, prob: c.prob == null ? DEFAULT_PROB : clampProb(c.prob) });
  }
  return out;
}
export const addChosen = (project, chosen, id) => cleanChosen(project, [...(chosen || []), { id, prob: DEFAULT_PROB }]);
export const removeChosen = (chosen, id) => (chosen || []).filter(c => c.id !== id);

// ---------------------------------------------------------------- three-point values of Start (cumulative working days at the start of the work)
/** { project: tp, phases: { wbs: tp }, acts: { id: tp } }, tp = { o, ml, p } (null where a version lacks the activity); a phase starts with its earliest activity */
export function startTriples(project) {
  const per = {};
  for (const w of WHICH) {
    const v = variantProject(project, w), r = evaluate(v), cal = v.calendars[v.defaultCal];
    per[w] = { v, by: new Map(v.activities.map(a => [a.id, a])), at: (id) => cal.idxBefore[r.res.ES[id]] };
  }
  const key = { opt: 'o', exp: 'ml', pes: 'p' }, acts = {}, phases = {};
  const ids = [...new Set(WHICH.flatMap(w => per[w].v.activities.map(a => a.id)))];
  for (const id of ids) {
    acts[id] = Object.fromEntries(WHICH.map(w => [key[w], per[w].by.has(id) ? per[w].at(id) : null]));
    const a = WHICH.map(w => per[w].by.get(id)).find(Boolean);
    if (!a || !a.wbs) continue;
    const parts = a.wbs.split(' / ');
    for (let i = 1; i <= parts.length; i++) {
      const g = phases[parts.slice(0, i).join(' / ')] || (phases[parts.slice(0, i).join(' / ')] = { o: null, ml: null, p: null });
      for (const k of ['o', 'ml', 'p']) { const st = acts[id][k]; if (st != null && (g[k] == null || st < g[k])) g[k] = st; }
    }
  }
  return { project: { o: 0, ml: 0, p: 0 }, phases, acts };
}

const sub = (a, b) => (a && b && a.o != null && b.o != null && a.ml != null && b.ml != null && a.p != null && b.p != null ? { o: a.o - b.o, ml: a.ml - b.ml, p: a.p - b.p } : null);
/**
 * The chosen calculable parameters for the project, every phase and every activity: [{ key, kind, id, name, params: { <id>: { prob, plan, target, buffer, planProb, tp } | null } }].
 * Finish and Duration [Cumulative] are the same quantity (working days from the start of the project); Finish also gives the date of the target in the window.
 * Duration, Days remaining: an activity's own duration; a phase or the project: its span (finish - start). Start: cumulative working days at the start of the work.
 */
export function calcRows(project, chosen, { model = 'spider', base = 'ml', triples, starts } = {}) {
  const list = cleanChosen(project, chosen).filter(c => (itemOf(parameterGroups(project), c.id) || {}).calc);
  const tr = triples || finishTriples(project), st = starts || startTriples(project), names = new Map(project.activities.map(a => [a.id, a.name]));
  const tp = (scope, id, p) => {
    const fin = scope === 'project' ? tr.project.finish : scope === 'wbs' ? tr.phases[id].finish : tr.acts[id].finish;
    const beg = scope === 'project' ? st.project : scope === 'wbs' ? st.phases[id] : st.acts[id];
    switch (p) {
      case 'dur_cum': case 'finish': return fin;
      case 'start': return beg;
      case 'dur_remaining': return scope === 'act' ? tr.acts[id].dur : sub(fin, beg);
      case 'cost': return scope === 'project' ? tr.project.cost : scope === 'wbs' ? tr.phases[id].cost : tr.acts[id].cost;
      default: return null;
    }
  };
  const row = (key, kind, id, name) => ({ key, kind, id, name, params: Object.fromEntries(list.map(c => [c.id, measure(tp(kind, id, c.id), c.prob, model, base) && { prob: c.prob, ...measure(tp(kind, id, c.id), c.prob, model, base) }])) });
  return [
    row('project', 'project', '', project.name || ''),
    ...Object.keys(tr.phases).sort().map(w => row('wbs:' + w, 'wbs', w, w)),
    ...Object.keys(tr.acts).map(id => row('act:' + id, 'act', id, names.get(id) || id)),
  ];
}

/** the calculation report shown after the run (switch "Show calculation report"): what was calculated and the warnings */
export function analysisReport(project, chosen, rows) {
  const groups = parameterGroups(project), list = cleanChosen(project, chosen), warnings = [];
  const skipped = list.filter(c => !(itemOf(groups, c.id) || {}).calc).map(c => c.id);
  if (skipped.length) warnings.push({ code: 'not_calculated', ids: skipped });
  const noThree = rows.filter(r => r.kind === 'act' && list.some(c => (itemOf(groups, c.id) || {}).calc && !r.params[c.id])).map(r => r.id);
  if (noThree.length) warnings.push({ code: 'no_three', ids: noThree });
  const some = onlyIn(project).map(o => o.id);
  if (some.length) warnings.push({ code: 'only_some', ids: some });
  const order = orderIssues(project).map(o => o.id);
  if (order.length) warnings.push({ code: 'order', ids: [...new Set(order)] });
  return {
    versions: 3, project: rows.filter(r => r.kind === 'project').length, phases: rows.filter(r => r.kind === 'wbs').length, activities: rows.filter(r => r.kind === 'act').length,
    calculated: list.filter(c => (itemOf(groups, c.id) || {}).calc).map(c => c.id), warnings,
  };
}
