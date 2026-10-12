// OPT-004 objective builder + OPT-001 "strict" mode. Pure logic over the AIRL engine: nothing here changes engine.js or any AIRL result;
// with the default spec (only the makespan term) the search is the plain time objective.
//
//   buildObjective(spec)            -> { score(project, res), terms(project, res), spec }  lower is better
//   optimizeObjective(project, spec, { seed, iters, strict })
//                                   -> { ok, order, res, score, terms, baseline, strict, audit, tried }
//
// spec = { makespan: w, cost: w, idle: w, peak: w, late: w, mobil: w, mobilGap: days, milestones: [{ id, target, early?, late? }] }
//   makespan  weight on the levelled finish (days)
//   cost      weight on computeCosts().total (time cost + idle cost + deadline penalty, in the project's money)
//   idle      weight on idle unit-days of resources (cost of idle capacity at their rates is inside `cost`)
//   peak      weight on the sum of peak usage over resources (smooths demand)
//   late      weight on days past project.deadlineWd (zero when no deadline)
//   mobil     weight per mobilisation: a resource idle for more than `mobilGap` days (default 5) that comes back counts one more (`mobilisation`)
//   milestones  per-activity finish curve: `late` money (or weight units) per day finishing after `target`, `early` per day finishing before it
//               (negative `early` = a bonus for finishing early). The curve is evaluated on the activity's levelled finish day.
// Strict (Q-OPT-1, decided as: hard constraints are proven, not assumed): a plan is accepted only when the engine's own feasibility audit
// (auditSchedule: every link incl. lags and types, constraints, data date, resource capacity on every day) reports no problem; the search
// refuses any other plan, and the final plan is re-audited and returned with the audit. If the search plan fails the audit the best audited
// rule plan is returned instead and `strict.fallback` says so.
import * as E from '../../engine/engine.js';

export const DEFAULT_SPEC = { makespan: 1, cost: 0, idle: 0, peak: 0, late: 0, mobil: 0, mobilGap: 5, milestones: [] };
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

export function normalizeSpec(spec = {}) {
  const s = { ...DEFAULT_SPEC, ...spec };
  for (const k of ['makespan', 'cost', 'idle', 'peak', 'late', 'mobil']) s[k] = Math.max(0, num(s[k], DEFAULT_SPEC[k]));
  s.mobilGap = Math.max(0, Math.round(num(s.mobilGap, DEFAULT_SPEC.mobilGap)));
  s.milestones = (spec.milestones || []).filter(m => m && m.id != null && Number.isFinite(+m.target)).map(m => ({ id: m.id, target: +m.target, early: num(m.early), late: Math.max(0, num(m.late)) }));
  return s;
}

/** Mobilisations of a plan: per resource, the runs of use split by more than `gap` idle days (the first use counts). -> { events, byRes } */
export function mobilisation(project, res, gap = DEFAULT_SPEC.mobilGap) {
  const byRes = {}; let events = 0;
  for (const r of project.resources || []) {
    const u = (res.usage || {})[r.id] || {}; let n = 0, idle = gap + 1;
    for (let t = 0; t <= res.makespan; t++) { if (u[t] > 0) { if (idle > gap) n++; idle = 0; } else idle++; }
    byRes[r.id] = n; events += n;
  }
  return { events, byRes };
}

export function buildObjective(specIn) {
  const spec = normalizeSpec(specIn);
  const terms = (project, res) => {
    const c = spec.cost || spec.idle ? E.computeCosts(project, res) : null;
    let idle = 0, peak = 0;
    if (c) for (const r of project.resources) { const x = c.idleByRes[r.id]; if (x) { idle += x.idleUnitDays; peak += x.peak; } }
    const msDetail = [];
    for (const m of spec.milestones) {
      const f = res.F[m.id]; if (f == null) continue;
      msDetail.push({ id: m.id, finish: f, target: m.target, value: f > m.target ? (f - m.target) * m.late : (m.target - f) * m.early });
    }
    const ms = msDetail.reduce((s, x) => s + x.value, 0);
    return { makespan: res.makespan, cost: c ? c.total : 0, idle, peak: c ? peak : 0, late: c ? c.lateWd : 0, mobil: spec.mobil ? mobilisation(project, res, spec.mobilGap).events : 0, milestones: ms, msDetail };
  };
  const score = (project, res) => {
    if (!res || !res.ok) return Infinity;
    const t = terms(project, res);
    return spec.makespan * t.makespan + spec.cost * t.cost + spec.idle * t.idle + spec.peak * t.peak + spec.late * t.late + spec.mobil * t.mobil + t.milestones;
  };
  return { spec, score, terms };
}

/** An audited, overload-free AIRL plan of `order`, or null. */
function plan(project, order, strict) {
  const res = E.airl(project, order);
  if (!res.ok || (res.overloads || []).length) return null;
  if (strict) { const a = E.auditSchedule(project, res); if (!a.ok) return { res, audit: a, rejected: true }; return { res, audit: a }; }
  return { res };
}

export function optimizeObjective(project, specIn, { seed = 12, iters = 400, strict = false, rules = ['LST', 'LFT', 'SLK', 'ES', 'MTS'] } = {}) {
  const obj = buildObjective(specIn), rnd = E.mulberry32(seed);
  let tried = 0, rejected = 0, best = null;
  const consider = (order) => {
    tried++;
    const p = plan(project, order, strict); if (!p) return null;
    if (p.rejected) { rejected++; return null; }
    const sc = obj.score(project, p.res);
    if (!best || sc < best.score - 1e-12) best = { order: order.slice(), res: p.res, score: sc, audit: p.audit || null };
    return sc;
  };
  const starts = rules.map(r => E.makeOrder(project, r));
  let baseline = null;
  for (const o of starts) { const sc = consider(o); if (sc != null && (!baseline || sc < baseline.score)) baseline = { rule: rules[starts.indexOf(o)], score: sc }; }
  if (!best) return { ok: false, error: strict ? 'no rule plan passes the feasibility audit' : 'no feasible plan', tried, strict: strict ? { rejected, fallback: false } : null };
  // seeded local search: swap / insert moves on the priority order, accept equal or better (never a worse score), same count of evaluations every run
  let cur = best.order.slice(), curScore = best.score;
  const n = cur.length;
  for (let k = 0; k < iters && n > 1; k++) {
    const cand = cur.slice(), i = Math.floor(rnd() * n), j = Math.floor(rnd() * n);
    if (rnd() < 0.5) { const t = cand[i]; cand[i] = cand[j]; cand[j] = t; } else { const [x] = cand.splice(i, 1); cand.splice(j, 0, x); }
    const sc = consider(cand);
    if (sc != null && sc <= curScore) { cur = cand; curScore = sc; }
  }
  const audit = E.auditSchedule(project, best.res); // strict or not, the result carries its audit
  let out = { ok: true, order: best.order, res: best.res, score: best.score, terms: obj.terms(project, best.res), baseline, audit, tried, spec: obj.spec };
  if (strict) {
    if (!audit.ok) { // cannot happen when every accepted plan was audited; kept so that "strict" is a proof, not a hope
      const alt = starts.map(o => plan(project, o, true)).filter(p => p && !p.rejected).sort((a, b) => obj.score(project, a.res) - obj.score(project, b.res))[0];
      if (!alt) return { ok: false, error: 'strict: final plan fails the audit and no rule plan passes', tried, audit, strict: { rejected, fallback: false } };
      out = { ...out, res: alt.res, order: alt.res.order, score: obj.score(project, alt.res), terms: obj.terms(project, alt.res), audit: alt.audit };
      out.strict = { rejected, fallback: true };
    } else out.strict = { rejected, fallback: false, checkedLinks: audit.checkedLinks, checkedResDays: audit.checkedResDays };
  } else out.strict = null;
  return out;
}
