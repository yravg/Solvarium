// Acumen Risk semantics on the hour CPM (ACC-RISK.1). Pure, no React.
//
// What Acumen Risk 8.11 does (help topics in brackets) and how this module does the same:
//  - Activity uncertainty [Distribution Types]: a shape over the REMAINING duration, given in % of it: Triangle (default),
//    BetaPert, Uniform (Min / Most Likely / Max), Normal (Mean, Standard Deviation), TriGen (Min / Max read at the Lower /
//    Upper percentiles, e.g. 10 / 90). Probability of Existence: below 100 % the activity is left out of an iteration.
//  - Risk events [Monte Carlo Simulation Engine, Absolute Mapping]: each fires in an iteration with its probability; the
//    impact is drawn in the range the matrix level stands for (acumenRisk.js impactRange) or the link's Min / ML / Max;
//    a relative impact is a % of the activity's remaining duration; mapped to several activities it is SPREAD over them in
//    proportion to their remaining durations unless Absolute Mapping is on (then each gets the full impact).
//  - Outputs [Risk Analysis Results, P-Values]: per tracked activity the deterministic finish, the Mean and its percentile,
//    P-values ("Acumen looks at the 1% of iterations centered at the requested P-value and averages"), P0 best and P100
//    worst case, the Range in days.
// The network is the same hour CPM the P6 parity view solves (analysis/parity network + timeCpm); per iteration only the
// forward pass runs (hourKernel.js, identical to solveTimeCpm's early dates).
import { solveTimeCpm } from '../parity/timeCpm.js';
import { hourKernelFor } from './hourKernel.js';
import { inverse, makeRng, normInv } from './sample.js';
import { impactRange, probRange } from '../../io/acumenRisk.js';

const DAY = 86400000;

/**
 * TriGen -> the Triangle it stands for: o and p are the Lower / Upper percentile values (fractions L, U, e.g. 0.1 / 0.9),
 * ml the mode. Solves the triangle (a, ml, b) whose CDF is L at o and U at p:
 *   (o - a)^2 = L (b - a)(ml - a)  and  (b - p)^2 = (1 - U)(b - a)(b - ml),
 * by fixed-point iteration on ta = ml - a, tb = b - ml (converges in a few dozen steps for 0 <= L < U <= 1).
 */
export function trigenToTri(o, ml, p, L, U) {
  if (!(p > o)) return { o: ml, ml, p: ml };
  let ta = ml - o, tb = p - ml;
  for (let k = 0; k < 200; k++) {
    const W = ta + tb, na = (ml - o) + Math.sqrt(L * W * ta), nb = (p - ml) + Math.sqrt((1 - U) * W * tb);
    if (Math.abs(na - ta) + Math.abs(nb - tb) < 1e-12) { ta = na; tb = nb; break; }
    ta = na; tb = nb;
  }
  return { o: ml - ta, ml, p: ml + tb };
}

/**
 * Acumen uncertainty (values in % of the remaining duration, as the Uncertainty Factor Editor and the Activity Uncertainty
 * export give them) -> a sampler spec in FRACTIONS of the remaining duration: { dist, o, ml, p } or { dist: 'normal', mean, sd }.
 * shape: 'tri' | 'pert' | 'uni' | 'normal' | 'trigen'. null = no uncertainty.
 */
export function acumenSpec(shape, { min, ml, max, mean, sd, lower = 10, upper = 90 } = {}) {
  const f = v => (v == null ? null : v / 100);
  if (!shape) return null;
  if (shape === 'normal') return { dist: 'normal', mean: f(mean ?? 100), sd: f(sd ?? 1) };
  if (shape === 'trigen') return { dist: 'tri', ...trigenToTri(f(min), f(ml), f(max), lower / 100, upper / 100) };
  return { dist: shape === 'uni' ? 'uni' : shape === 'pert' ? 'pert' : 'tri', o: f(min), ml: f(ml ?? min), p: f(max) };
}

/** Value of a spec for a uniform u (Normal: never below 0; ASSUMED: Acumen truncates a negative Normal draw at 0). */
export function acumenInverse(spec, u) {
  if (spec.dist === 'normal') return Math.max(0, spec.mean + spec.sd * normInv(Math.min(1 - 1e-12, Math.max(1e-12, u))));
  return inverse(spec, u);
}

/**
 * Spread one event impact over its mapped activities [Absolute Mapping]: "a 120 to 150 day impact mapped to A (17 d) and
 * B (65 d) gives A 25 to 31 and B 95 to 119" = the impact x rem / sum of rem; absolute = the full impact on each.
 * rems: remaining durations of the mapped activities. -> shares (fractions summing to 1, or all 1 when absolute).
 */
export function spreadShares(rems, absolute) {
  if (absolute) return rems.map(() => 1);
  const tot = rems.reduce((s, r) => s + Math.max(0, r), 0);
  return tot > 0 ? rems.map(r => Math.max(0, r) / tot) : rems.map(() => 1 / rems.length);
}

/**
 * P-value of a sorted sample [P-Values]: the mean of the 1 % of iterations centred at the requested P-value (at least one).
 * P0 = the first iteration (best case), P100 = the last (worst case): ASSUMED: the window would run past the ends there
 * and the help calls them Best / Worst Case.
 */
export function acumenPValue(sorted, p) {
  const N = sorted.length;
  if (!N) return NaN;
  if (p <= 0) return sorted[0];
  if (p >= 100) return sorted[N - 1];
  const w = Math.max(1, Math.round(N / 100)), k = (p / 100) * (N - 1);
  let a = Math.round(k - (w - 1) / 2);
  a = Math.max(0, Math.min(N - w, a));
  let s = 0;
  for (let i = a; i < a + w; i++) s += sorted[i];
  return s / w;
}

/**
 * Run Acumen's Monte Carlo on a timeCpm net.
 * model: {
 *   unc:    Map(task index -> { spec (acumenSpec), poe (0..1, default 1) }),
 *   events: [{ prob (0..1), acts: [task index], impact: { dist, o, ml, p } in UNITS (absolute) or fractions of rem (relative),
 *              relative, absolute (mapping), opportunity, perAct: [spec in units] (optional: one impact per mapped activity,
 *              all read at the event's one draw, in place of impact + spread) }],
 *   track:  [task index] (default: the net's finish-most task)
 * }
 * opts: { iterations (1000), seed (1) }.
 * -> { det: [ms], samples: [Float64Array of ms per tracked task], iterations } or null when the net does not solve.
 */
export function simulateAcumen(net, model, opts = {}) {
  const base = solveTimeCpm(net);
  if (!base || base.ok === false) return null;
  const hk = hourKernelFor(net);
  if (!hk) return null;
  const N = Math.max(1, opts.iterations | 0 || 1000), rng = makeRng(opts.seed | 0 || 1);
  const tasks = net.tasks, n = tasks.length;
  const track = model.track && model.track.length ? model.track : [base.EF.reduce((b, v, i) => (v > base.EF[b] ? i : b), 0)];
  const unc = [...(model.unc || new Map())].filter(([i, u]) => u && u.spec && tasks[i] && tasks[i].status !== 'Complete');
  const events = (model.events || []).map(e => {
    const keep = e.acts.map((i, k) => k).filter(k => tasks[e.acts[k]] && tasks[e.acts[k]].status !== 'Complete'), acts = keep.map(k => e.acts[k]);
    return { ...e, acts, perAct: e.perAct && keep.map(k => e.perAct[k]), shares: spreadShares(acts.map(i => tasks[i].dur), e.absolute) };
  }).filter(e => e.acts.length);
  const dur = new Float64Array(n), up = new Float64Array(n).fill(NaN), dn = new Float64Array(n).fill(NaN), hit = [];
  const samples = track.map(() => new Float64Array(N));
  for (let it = 0; it < N; it++) {
    hk.begin();
    for (let i = 0; i < n; i++) dur[i] = tasks[i].dur;
    for (const [i, u] of unc) {
      const x = rng(); // drawn even when the activity drops out, so one activity's existence does not shift the others' draws
      dur[i] = u.poe != null && u.poe < 1 && rng() >= u.poe ? 0 : tasks[i].dur * acumenInverse(u.spec, x);
    }
    // events: per activity the largest threat and the largest opportunity of the iteration (ASSUMED: Acumen's "parallel
    // risks" rule, the help's max-of-parallel-threats / max-of-parallel-opportunities, read as risks on the same activity)
    hit.length = 0;
    for (const e of events) {
      const fire = rng() < e.prob, u = rng();
      if (!fire) continue;
      const v = e.impact ? acumenInverse(e.impact, u) : 0;
      e.acts.forEach((i, k) => {
        const amt = e.perAct ? acumenInverse(e.perAct[k], u) : (e.relative ? v * tasks[i].dur : v) * e.shares[k];
        if (Number.isNaN(up[i]) && Number.isNaN(dn[i])) hit.push(i);
        if (e.opportunity) dn[i] = Number.isNaN(dn[i]) ? amt : Math.max(dn[i], amt);
        else up[i] = Number.isNaN(up[i]) ? amt : Math.max(up[i], amt);
      });
    }
    for (const i of hit) { dur[i] = Math.max(0, dur[i] + (up[i] || 0) - (dn[i] || 0)); up[i] = NaN; dn[i] = NaN; }
    for (let i = 0; i < n; i++) {
      const d = Math.round(dur[i]); // whole units of the net (minutes on a minute net; ASSUMED: Acumen keeps no finer time)
      if (d === tasks[i].dur) continue;
      hk.set(i, d, (tasks[i].type === 'start' || tasks[i].type === 'finish') && d > 0);
    }
    hk.finish();
    track.forEach((t, k) => { samples[k][it] = hk.ef(t); });
  }
  return { det: track.map(t => base.EF[t]), samples, track, iterations: N };
}

const dayOf = ms => Math.floor(ms / DAY);
/**
 * Acumen's per-activity summary of a sample (ms): { det, mean, sd, meanP, p: { [P]: ms }, p0, p100, rangeDays }.
 * meanP = the share of iterations finishing on or before the mean, in % (the briefing's "Mean (P49)"). ASSUMED: rounded.
 */
export function acumenSummary(sample, det, pValues = [50, 75]) {
  const s = Float64Array.from(sample).sort(), N = s.length;
  let sum = 0, sq = 0;
  for (const v of s) sum += v;
  const mean = sum / N;
  for (const v of s) sq += (v - mean) ** 2;
  let le = 0;
  while (le < N && s[le] <= mean) le++;
  const p = {};
  for (const q of [0, ...pValues, 100]) p[q] = acumenPValue(s, q);
  return { det, mean, sd: Math.sqrt(sq / Math.max(1, N - 1)), meanP: Math.round(100 * le / N), p, p0: p[0], p100: p[100], rangeDays: dayOf(p[100]) - dayOf(p[0]) };
}

/**
 * Acumen's inputs (acumenRisk.js readers) -> the model simulateAcumen takes, on a timeCpm net whose tasks carry P6 codes.
 *   unc:      readActivityUncertainty rows (matched by Id = activity code; % columns are fractions of Rem. Dur.)
 *   register: readRiskRegister result (optional); mitigated: true = the Mitigated columns (post-mitigation run)
 *   hourUnits: net units per hour of the workbook's duration unit (60 on a minute net)
 *   track:    activity codes to report
 *   template: the workbook's Risk Matrix (parseEventTemplate) when the export's Template sheet is not it (default: that sheet)
 * Events: one per enabled register event with links; it fires once per iteration with the mean of its probability level's
 * range in the matrix [Monte Carlo Simulation Engine: the probability is drawn in the range, then the occurrence; the two
 * draws are one Bernoulli trial with the mean], or of its first link's range when the matrix has no such level.
 * Impact: the links' own Min / Most Likely / Max durations when the export has them (ASSUMED: per-activity values Acumen
 * simulates, already spread, so each linked activity gets its own, all read at the event's one draw); else the Risk
 * Matrix range of the event's Schedule level (a relative matrix = % of each activity's remaining duration). -> { unc, events, track, missing: [codes not in the net] }
 */
export function acumenModel(net, { unc: rows = [], register = null, template = null, mitigated = false, hourUnits = 1, track = [] } = {}) {
  const at = new Map(net.tasks.map((t, i) => [t.code, i])), missing = [];
  const unc = new Map();
  for (const r of rows) {
    const i = at.get(r.id);
    if (i == null) { missing.push(r.id); continue; }
    if (!r.shape) continue;
    const pc = v => (v == null ? null : v * 100);
    const sdPct = r.sd != null && r.rem ? 100 * r.sd / r.rem : null;
    unc.set(i, { spec: acumenSpec(r.shape, { min: pc(r.minPct), ml: pc(r.mlPct), max: pc(r.maxPct), mean: pc(r.meanPct), sd: sdPct }), poe: r.poe ?? 1 });
  }
  const events = [];
  const tpl = template || (register && register.template);
  if (register) for (const e of register.events) {
    if (!e.enabled) continue;
    const side = mitigated && e.mitigation.enabled ? 'post' : 'cur';
    const links = register.links.filter(l => l.risk === e.id && at.has(l.act));
    if (!links.length) continue;
    const lv = side === 'post' ? e.post : e, band = tpl && probRange(tpl, lv.prob), s = links[0][side];
    const prob = band ? (band.min + band.max) / 2 : ((s.minProb ?? 0) + (s.maxProb ?? s.minProb ?? 0)) / 2;
    if (!(prob > 0)) continue;
    const dist = e.shape === 'uni' ? 'uni' : e.shape === 'pert' ? 'pert' : 'tri', acts = links.map(l => at.get(l.act));
    const opportunity = /opportunity/i.test(e.type);
    if (links.some(l => l[side].maxDur > 0 || l[side].mlDur > 0)) {
      events.push({ id: e.id, prob, acts, opportunity,
        perAct: links.map(l => ({ dist, o: (l[side].minDur || 0) * hourUnits, ml: (l[side].mlDur || 0) * hourUnits, p: (l[side].maxDur || 0) * hourUnits })) });
      continue;
    }
    // no per-link values: the matrix level's range (acumenRisk.js impactRange). ASSUMED: the Most Likely of the event's
    // shape is the middle of that range (the help gives only its ends).
    const r = tpl && impactRange(tpl, 'Schedule', lv.sched);
    if (!r || !(r.hi > 0)) continue;
    const k = r.relative ? 1 / 100 : hourUnits;
    events.push({ id: e.id, prob, acts, opportunity, relative: r.relative, absolute: e.absolute,
      impact: { dist, o: r.lo * k, ml: (r.lo + r.hi) / 2 * k, p: r.hi * k } });
  }
  return { unc, events, track: track.map(c => at.get(c)).filter(i => i != null), missing };
}
