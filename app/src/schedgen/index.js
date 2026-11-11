// SchedGen: the generative scheduling model (docs/requirements/schedgen.prd.md, handoff docs/handoff/schedgen.md). One door for the chat, the New
// schedule wizard, the bridge (MCP solv.gen.*) and the scripts. Pure JS: no DOM, no Node modules, deterministic (one seeded RNG per call).
//
// Contract
//   loadLibrary()                        -> Promise<library>  the committed model (model/library.js: Spider samples, P6 demo projects, industry packs);
//                                           the local model trained on client files is merged over it by Node callers only (scripts/lib-schedgen.mjs)
//   industries()                         -> [{ id, label, driver: { key, unit, dflt, min, max }, zone, calendar: '6x10' }]
//   generate(spec, { library, mc = true, iterations = 300 }) -> { ok, spec, project, versions, scenarios, tp, risk, spider, realism, problems }
//     spec.months (target duration) without size or budget: the size is fitted to it (bisection on the size driver)
//     project.ext: SG (quantities, costs, three-point, baseline), F49 user fields, F108 formulas, F24 filters, F71 scripts with triggers
//     spider: Spider JSON of the latest version (every table a detailed Spider project carries), risk: { pct, finish, trend }
//   spiderOf(gen, version)               -> Spider JSON of one version (null = the baseline plan)
//   enrich(project, opts)                -> enrich/enrich.js proposal;  applyEnrichment(project, proposal, { links }) -> project
//   evaluate(gen, { library })           -> eval/realism.js report
import { INDUSTRIES } from './knowledge.js';
import { generateProject, resolveSpec } from './generate/generate.js';
import { solveCPM } from '../engine/engine.js';
import { automation } from './generate/rules.js';
import { toSpiderJSON } from './generate/spiderOut.js';
import { realism } from './eval/realism.js';
import { simulate } from '../analysis/risk/mc.js';
import { percentiles } from '../analysis/risk/sensitivity.js';

export { enrichProposal as enrich } from './enrich/enrich.js';
export { applyEnrichment } from './enrich/apply.js';

export const loadLibrary = () => import('./model/library.js').then(m => m.default);

export const industries = () => Object.entries(INDUSTRIES).map(([id, x]) => ({ id, label: x.label, driver: { key: x.driver.key, unit: x.driver.unit, dflt: x.driver.dflt, min: x.driver.min, max: x.driver.max }, zone: x.zone.name, calendar: x.cal.week.filter(Boolean).length + 'x' + x.cal.hours }));

function riskOf(gen, iterations, seed) {
  const inputs = Object.fromEntries(Object.entries(gen.tp).map(([id, t]) => [id, { o: t.o, ml: t.ml, p: t.p, dist: 'tri' }]));
  const plan = { ...gen.project, activities: gen.project.activities.map(a => (a.status ? { ...a, status: undefined, actStart: undefined, actFinish: undefined } : a)) };
  const r = simulate(plan, { inputs }, { iterations, seed });
  if (!r || r.ok === false || !r.finish) return null;
  const pct = percentiles(r, 0), p80 = pct[80], trend = [];
  for (const v of gen.versions) {
    const left = {}; // what is left: not-started work keeps its range, work in progress the range scaled to its remaining days, finished work none
    for (const a of v.project.activities) { const t = inputs[a.id]; if (!t || a.status === 'Complete') continue; const k = a.status === 'Active' ? (a.remain || 1) / Math.max(1, a.dur) : 1; left[a.id] = { o: Math.round(t.o * k), ml: Math.round(t.ml * k), p: Math.max(1, Math.round(t.p * k)), dist: 'tri' }; }
    const rv = simulate(v.project, { inputs: left }, { iterations: Math.max(100, iterations >> 1), seed });
    if (rv && rv.finish) trend.push([v.dataDate, Math.round((1000 * rv.finish[0].filter(f => f <= p80).length) / rv.finish[0].length) / 10]);
  }
  return { pct: Object.fromEntries(Object.entries(pct).map(([k, v]) => [k, Math.round(v)])), finish: r.finish[0], trend };
}

/** spec.months without a size: the size whose plan finishes closest to that many months (a bisection on the driver's range; whole units for
 *  counted drivers such as floors or wards). */
function fitMonths(spec, library) {
  const d = INDUSTRIES[resolveSpec(spec).industry].driver, target = spec.months * 30.44, whole = !['km', 'MWp', 'Mtpa'].includes(d.unit);
  const fix = (x) => (whole ? Math.max(d.min, Math.round(x)) : Math.round(x * 10) / 10);
  const span = (size) => { const g = generateProject({ ...spec, size, versions: 0 }, { library }); return g.project ? solveCPM(g.project).makespan : Infinity; };
  let lo = d.min, hi = d.max, best = { size: fix(d.dflt), err: Infinity };
  for (let i = 0; i < 12 && hi / lo > 1.02; i++) {
    const mid = fix(Math.sqrt(lo * hi)), ms = span(mid), err = Math.abs(Math.log(ms / target));
    if (err < best.err) best = { size: mid, err };
    if (ms < target) lo = mid; else hi = mid;
    if (whole && hi - lo <= 1) break;
  }
  for (const x of [fix(lo), fix(hi)]) { const err = Math.abs(Math.log(span(x) / target)); if (err < best.err) best = { size: x, err }; }
  return { ...spec, size: best.size };
}

export function generate(spec, { library, mc = true, iterations = 300 } = {}) {
  const gen = generateProject(spec.months > 0 && !(spec.size > 0) && !(spec.budget > 0) ? fitMonths(spec, library) : spec, { library });
  if (!gen.ok && !gen.project) return { ...gen, risk: null, spider: null, realism: null };
  const auto = automation(gen.project, gen.project.ext.SG, { lib: library });
  Object.assign(gen.project.ext, { F49: auto.F49, F108: auto.F108, F24: auto.F24, F71: auto.F71 });
  for (const v of gen.versions) v.project.ext = gen.project.ext;
  const risk = mc ? riskOf(gen, iterations, gen.spec.seed || 1) : null;
  gen.auto = auto; gen.risk = risk;
  gen.spider = toSpiderJSON(gen, { auto, risk, version: gen.versions.length ? gen.versions.length - 1 : null });
  gen.realism = realism(gen, { lib: library, spider: gen.spider, mc: risk });
  return gen;
}

export const spiderOf = (gen, version = null) => toSpiderJSON(gen, { auto: gen.auto, risk: gen.risk, version });
export const evaluate = (gen, { library }) => realism(gen, { lib: library, spider: gen.spider, mc: gen.risk });

