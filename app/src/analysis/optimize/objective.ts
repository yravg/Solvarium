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
//   rank      ALICE ranked objectives (G10): keys of RANK_KEYS in priority order; when set the score is the term vector in that order,
//             compared lexicographically (compareScores), and the weights are ignored. preset: a name of ALICE_PRESETS that fills rank.
//             crews = sum over resources of the peak units in use (the crews the plan needs); compact = sum over WBS groups of their span (days).
//   milestones  per-activity finish curve: `late` money (or weight units) per day finishing after `target`, `early` per day finishing before it
//               (negative `early` = a bonus for finishing early). The curve is evaluated on the activity's levelled finish day.
// Strict (Q-OPT-1, decided as: hard constraints are proven, not assumed): a plan is accepted only when the engine's own feasibility audit
// (auditSchedule: every link incl. lags and types, constraints, data date, resource capacity on every day) reports no problem; the search
// refuses any other plan, and the final plan is re-audited and returned with the audit. If the search plan fails the audit the best audited
// rule plan is returned instead and `strict.fallback` says so.
import * as E from '../../engine/engine.js';
import { wasmObjectiveMobilisation, wasmObjectiveRankMetrics } from '../../engine/analysisWasmBridge.ts';

export type RankKey = 'late' | 'makespan' | 'crews' | 'milestones' | 'compact' | 'idle' | 'peak' | 'cost' | 'mobil';
export type ObjectiveScore = number | number[];

export interface MilestoneCurveSpec {
  id: string;
  target: number;
  early: number;
  late: number;
}

export interface ObjectiveSpec {
  makespan: number;
  cost: number;
  idle: number;
  peak: number;
  late: number;
  mobil: number;
  mobilGap: number;
  milestones: MilestoneCurveSpec[];
  rank: RankKey[];
}

export interface ObjectiveSpecInput {
  makespan?: number;
  cost?: number;
  idle?: number;
  peak?: number;
  late?: number;
  mobil?: number;
  mobilGap?: number;
  milestones?: Array<{ id?: string; target?: number; early?: number; late?: number }>;
  rank?: string[];
  preset?: string;
}

export interface ObjectiveTerms {
  makespan: number;
  cost: number;
  idle: number;
  peak: number;
  late: number;
  mobil: number;
  milestones: number;
  msDetail: Array<{ id: string; finish: number; target: number; value: number }>;
  crews: number;
  compact: number;
}

export const DEFAULT_SPEC: ObjectiveSpec = { makespan: 1, cost: 0, idle: 0, peak: 0, late: 0, mobil: 0, mobilGap: 5, milestones: [], rank: [] };
export const RANK_KEYS: RankKey[] = ['late', 'makespan', 'crews', 'milestones', 'compact', 'idle', 'peak', 'cost', 'mobil'];
// ALICE's list: Minimize overall constraint tardiness (late), project duration (makespan), number of crews (crews), Prioritize end milestones
// (milestones), Maximize compactness by custom property / areas (compact), Minimize resource idle time (idle). "ALICE Default" = the ticked ones as shown.
export const ALICE_PRESETS: Record<string, RankKey[]> = { 'ALICE Default': ['late', 'makespan', 'crews', 'milestones', 'idle'], 'Duration': ['makespan', 'late'], 'Resources': ['crews', 'idle', 'makespan'], 'Cost': ['cost', 'makespan'] };
/** <0 when a is better. Numbers compare by value; vectors lexicographically (1e-9 tolerance); a failed plan (Infinity) is worst. */
export function compareScores(a: ObjectiveScore, b: ObjectiveScore): number {
  if (!Array.isArray(a) || !Array.isArray(b)) {
    const x = Array.isArray(a) ? 0 : a, y = Array.isArray(b) ? 0 : b;
    return x === y ? 0 : x === Infinity ? 1 : y === Infinity ? -1 : x - y;
  }
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 1e-9) return a[i] - b[i];
  return 0;
}
const num = (v: unknown, d = 0): number => (Number.isFinite(+(v as number)) ? +(v as number) : d);

export function normalizeSpec(spec: ObjectiveSpecInput = {}): ObjectiveSpec {
  const s: any = { ...DEFAULT_SPEC, ...spec };
  for (const k of ['makespan', 'cost', 'idle', 'peak', 'late', 'mobil'] as const) s[k] = Math.max(0, num(s[k], DEFAULT_SPEC[k]));
  s.mobilGap = Math.max(0, Math.round(num(s.mobilGap, DEFAULT_SPEC.mobilGap)));
  s.rank = [...new Set((spec.preset && ALICE_PRESETS[spec.preset]) || spec.rank || [])].filter((k): k is RankKey => RANK_KEYS.includes(k as RankKey));
  s.milestones = (spec.milestones || []).filter(m => m && m.id != null && Number.isFinite(+(m.target as number))).map(m => ({ id: m.id!, target: +(m.target as number), early: num(m.early), late: Math.max(0, num(m.late)) }));
  return s as ObjectiveSpec;
}

/** Mobilisations of a plan: per resource, the runs of use split by more than `gap` idle days (the first use counts). -> { events, byRes } */
export function mobilisation(project: any, res: any, gap = DEFAULT_SPEC.mobilGap): { events: number; byRes: Record<string, number> } {
  const resources = project.resources || [];
  const stride = Math.max(0, (res.makespan | 0) + 1);
  if (resources.length && stride > 0) {
    const flat = new Float64Array(resources.length * stride);
    const usage = res.usage || {};
    for (let r = 0; r < resources.length; r++) {
      const u = usage[resources[r].id];
      if (!u) continue;
      const base = r * stride;
      for (let t = 0; t < stride; t++) {
        const v = u[t];
        if (v > 0) flat[base + t] = v;
      }
    }
    const wr = wasmObjectiveMobilisation(flat, stride, resources.length, Math.max(0, gap | 0));
    if (wr) {
      const byRes: Record<string, number> = {};
      for (let r = 0; r < resources.length; r++) byRes[resources[r].id] = wr[r + 1];
      return { events: wr[0], byRes };
    }
  }
  const byRes: Record<string, number> = {}; let events = 0;
  for (const r of resources) {
    const u = (res.usage || {})[r.id] || {}; let n = 0, idle = gap + 1;
    for (let t = 0; t <= res.makespan; t++) { if (u[t] > 0) { if (idle > gap) n++; idle = 0; } else idle++; }
    byRes[r.id] = n; events += n;
  }
  return { events, byRes };
}

export function buildObjective(specIn?: ObjectiveSpecInput): { spec: ObjectiveSpec; score: (project: any, res: any) => ObjectiveScore; terms: (project: any, res: any) => ObjectiveTerms } {
  const spec = normalizeSpec(specIn);
  const terms = (project: any, res: any): ObjectiveTerms => {
    const c: any = spec.cost || spec.idle || spec.rank.length ? E.computeCosts(project, res) : null;
    let idle = 0, peak = 0;
    if (c) for (const r of project.resources) { const x = c.idleByRes[r.id]; if (x) { idle += x.idleUnitDays; peak += x.peak; } }
    const msDetail: Array<{ id: string; finish: number; target: number; value: number }> = [];
    let ms = 0, crews = 0, compact = 0;
    const needRank = spec.rank.length > 0;
    const validMs = spec.milestones.filter((m) => res.F[m.id] != null);
    let wasmDone = false;
    if (needRank || validMs.length) {
      const resources = needRank ? (project.resources || []) : [];
      let stride = 0;
      if (needRank) for (const r of resources) { const u: number[] | undefined = (res.usage || {})[r.id]; if (u && u.length > stride) stride = u.length; }
      const usageFlat = new Float64Array(resources.length * stride);
      if (needRank && stride > 0) {
        for (let ri = 0; ri < resources.length; ri++) {
          const u: number[] | undefined = (res.usage || {})[resources[ri].id];
          if (!u) continue;
          const base = ri * stride;
          for (let t = 0; t < u.length; t++) usageFlat[base + t] = u[t] || 0;
        }
      }
      const wbsMap = new Map<string, number>();
      const acts = needRank ? (project.activities || []) : [];
      const actWbs = new Int32Array(acts.length);
      const actS = new Float64Array(acts.length);
      const actF = new Float64Array(acts.length);
      for (let i = 0; i < acts.length; i++) {
        const a = acts[i];
        if (!a.wbs || res.S[a.id] == null) { actWbs[i] = -1; actS[i] = NaN; actF[i] = NaN; continue; }
        let wid = wbsMap.get(a.wbs);
        if (wid === undefined) { wid = wbsMap.size; wbsMap.set(a.wbs, wid); }
        actWbs[i] = wid; actS[i] = res.S[a.id]; actF[i] = res.F[a.id];
      }
      const msF = new Float64Array(validMs.length);
      const msT = new Float64Array(validMs.length);
      const msE = new Float64Array(validMs.length);
      const msL = new Float64Array(validMs.length);
      for (let i = 0; i < validMs.length; i++) {
        msF[i] = res.F[validMs[i].id]; msT[i] = validMs[i].target; msE[i] = validMs[i].early; msL[i] = validMs[i].late;
      }
      const wr = wasmObjectiveRankMetrics(usageFlat, stride, resources.length, actWbs, actS, actF, wbsMap.size, msF, msT, msE, msL);
      if (wr) {
        crews = wr[0]; compact = wr[1]; ms = wr[2];
        for (let i = 0; i < validMs.length; i++) msDetail.push({ id: validMs[i].id, finish: msF[i], target: validMs[i].target, value: wr[3 + i] });
        wasmDone = true;
      }
    }
    if (!wasmDone) {
      for (const m of spec.milestones) {
        const f = res.F[m.id]; if (f == null) continue;
        msDetail.push({ id: m.id, finish: f, target: m.target, value: f > m.target ? (f - m.target) * m.late : (m.target - f) * m.early });
      }
      ms = msDetail.reduce((s, x) => s + x.value, 0);
      if (spec.rank.length) {
        for (const r of project.resources) { const u: number[] | undefined = (res.usage || {})[r.id]; if (u) crews += Math.max(0, ...u); }
        const span: Record<string, [number, number]> = {};
        for (const a of project.activities) { if (!a.wbs || res.S[a.id] == null) continue; const g = (span[a.wbs] ||= [Infinity, -Infinity]); g[0] = Math.min(g[0], res.S[a.id]); g[1] = Math.max(g[1], res.F[a.id]); }
        for (const g of Object.values(span)) compact += g[1] - g[0];
      }
    }
    return { makespan: res.makespan, cost: c ? c.total : 0, idle, peak: c ? peak : 0, late: c ? c.lateWd : 0, mobil: spec.mobil || spec.rank.includes('mobil') ? mobilisation(project, res, spec.mobilGap).events : 0, milestones: ms, msDetail, crews, compact };
  };
  const score = (project: any, res: any): ObjectiveScore => {
    if (!res || !res.ok) return Infinity;
    const t = terms(project, res);
    if (spec.rank.length) return spec.rank.map(k => t[k]);
    return spec.makespan * t.makespan + spec.cost * t.cost + spec.idle * t.idle + spec.peak * t.peak + spec.late * t.late + spec.mobil * t.mobil + t.milestones;
  };
  return { spec, score, terms };
}

/** An audited, overload-free AIRL plan of `order`, or null. */
function plan(project: any, order: string[], strict: boolean): { res: any; audit?: any; rejected?: boolean } | null {
  const res: any = E.airl(project, order);
  if (!res.ok || (res.overloads || []).length) return null;
  if (strict) { const a = E.auditSchedule(project, res); if (!a.ok) return { res, audit: a, rejected: true }; return { res, audit: a }; }
  return { res };
}

export function optimizeObjective(project: any, specIn?: ObjectiveSpecInput, { seed = 12, iters = 400, strict = false, rules = ['LST', 'LFT', 'SLK', 'ES', 'MTS'], budgetMs = Infinity }: { seed?: number; iters?: number; strict?: boolean; rules?: string[]; budgetMs?: number } = {}): any {
  const t0 = Date.now(); // ALICE "Max run time": the search stops at the budget; the rule plans always run
  const obj = buildObjective(specIn), rnd = E.mulberry32(seed);
  type BestPlan = { order: string[]; res: any; score: ObjectiveScore; audit: any };
  let tried = 0, rejected = 0, best: BestPlan | null = null;
  const consider = (order: string[]): ObjectiveScore | null => {
    tried++;
    const p = plan(project, order, strict); if (!p) return null;
    if (p.rejected) { rejected++; return null; }
    const sc = obj.score(project, p.res);
    if (!best || compareScores(sc, best.score) < -1e-12) best = { order: order.slice(), res: p.res, score: sc, audit: p.audit || null };
    return sc;
  };
  const starts: string[][] = rules.map(r => E.makeOrder(project, r));
  let baseline: { rule: string; score: ObjectiveScore } | null = null;
  for (const o of starts) { const sc = consider(o); if (sc != null && (!baseline || compareScores(sc, baseline.score) < 0)) baseline = { rule: rules[starts.indexOf(o)], score: sc }; }
  if (!best) return { ok: false, error: strict ? 'no rule plan passes the feasibility audit' : 'no feasible plan', tried, strict: strict ? { rejected, fallback: false } : null };
  // seeded local search: swap / insert moves on the priority order, accept equal or better (never a worse score), same count of evaluations every run
  let cur = (best as BestPlan).order.slice(), curScore = (best as BestPlan).score;
  const n = cur.length;
  for (let k = 0; k < iters && n > 1 && Date.now() - t0 < budgetMs; k++) {
    const cand = cur.slice(), i = Math.floor(rnd() * n), j = Math.floor(rnd() * n);
    if (rnd() < 0.5) { const t = cand[i]; cand[i] = cand[j]; cand[j] = t; } else { const [x] = cand.splice(i, 1); cand.splice(j, 0, x); }
    const sc = consider(cand);
    if (sc != null && compareScores(sc, curScore) <= 0) { cur = cand; curScore = sc; }
  }
  const finalBest = best as BestPlan;
  const audit = E.auditSchedule(project, finalBest.res); // strict or not, the result carries its audit
  let out: any = { ok: true, order: finalBest.order, res: finalBest.res, score: finalBest.score, terms: obj.terms(project, finalBest.res), baseline, audit, tried, spec: obj.spec };
  if (strict) {
    if (!audit.ok) { // cannot happen when every accepted plan was audited; kept so that "strict" is a proof, not a hope
      const alt = starts.map(o => plan(project, o, true)).filter((p): p is { res: any; audit: any } => !!(p && !p.rejected)).sort((a, b) => compareScores(obj.score(project, a.res), obj.score(project, b.res)))[0];
      if (!alt) return { ok: false, error: 'strict: final plan fails the audit and no rule plan passes', tried, audit, strict: { rejected, fallback: false } };
      out = { ...out, res: alt.res, order: alt.res.order, score: obj.score(project, alt.res), terms: obj.terms(project, alt.res), audit: alt.audit };
      out.strict = { rejected, fallback: true };
    } else out.strict = { rejected, fallback: false, checkedLinks: audit.checkedLinks, checkedResDays: audit.checkedResDays };
  } else out.strict = null;
  return out;
}
