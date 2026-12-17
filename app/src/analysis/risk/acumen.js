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
import { inverse, normInv } from './sample.js';
import { impactRange, probRange } from '../../io/acumenRisk.js';

const DAY = 86400000;
/** .NET Math.Round (half to even). */
export const roundEven = x => { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : f + (f % 2 === 0 ? 0 : 1); };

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
 * .NET Framework System.Random(seed).NextDouble() (Knuth's subtractive generator, the Reference Source algorithm): Acumen's sampler.
 * Read from the owner's run (Seed 1, uncertainty only): with these draws, one per uncertain activity in activity order each
 * iteration, every sampled activity's stored Duration histogram is reproduced exactly (639 activities x 1000 iterations).
 * With 15 events the uncertainty draws still take exactly one per activity per iteration (444 activities without an event match too):
 * each risk event draws from its own Random (simulateAcumen). ASSUMED: the Probability of Existence draw stays in this stream, after
 * the activity's own (no owner run has an existence below 100 %).
 */
export function dotnetRandom(seed) {
  const MBIG = 2147483647, a = new Int32Array(56);
  let mj = 161803398 - (seed === -2147483648 ? MBIG : Math.abs(seed)), mk = 1;
  a[55] = mj;
  for (let i = 1; i < 55; i++) { const ii = (21 * i) % 55; a[ii] = mk; mk = mj - mk; if (mk < 0) mk += MBIG; mj = a[ii]; }
  for (let k = 1; k < 5; k++) for (let i = 1; i < 56; i++) { a[i] -= a[1 + (i + 30) % 55]; if (a[i] < 0) a[i] += MBIG; }
  let inext = 0, inextp = 21;
  return () => {
    if (++inext >= 56) inext = 1;
    if (++inextp >= 56) inextp = 1;
    let r = a[inext] - a[inextp];
    if (r === MBIG) r--;
    if (r < 0) r += MBIG;
    a[inext] = r;
    return r * (1 / MBIG);
  };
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
 *   events: [{ prob (0..1), pMin, pMax (the probability level's range, optional), acts: [task index], impact: { dist, o, ml, p } in
 *              UNITS (absolute) or fractions of rem (relative), relative, absolute (mapping), opportunity, parallel: [bool per act]
 *              (optional), perAct: [spec in units] (optional: one impact per mapped activity, all read at the event's one draw, in
 *              place of impact + spread), overhead: [units per act] (optional: the mitigation duration, added when model.overhead) }],
 *   track:  [task index] (default: the net's finish-most task),
 *   probMode: 'bernoulli' (default) | 'multiply', overhead: bool
 * }
 * Events on one activity [Mapping Parallel Risks]: "Risks that cannot be recovered from simultaneously are considered in series.
 * This is the default mapping": the iteration's remaining duration = deterministic + uncertainty + max(each parallel threat,
 * sum of the series threats) - max(each parallel opportunity, sum of the series opportunities).
 * Event draws, read from the owner's run with 15 events (Seed 1): every event has its own System.Random(event Seed XOR run Seed) (the
 * event's Seed is stored in the workbook; e.seed, the event's index when unknown) and takes three NextDouble per iteration, whether
 * it occurs or not: u0 = the probability in the band (pMin + (pMax - pMin) u0), u1 = occurs when u1 < that probability, u2 = the
 * impact, one draw for all its activities, each activity's amount rounded to whole hours (.NET Math.Round, to even; model.hourUnits
 * net units per hour, no rounding without it). With these draws every event-linked activity's stored Duration histogram is equal,
 * bin for bin (244 of 244 activities, 15 events; Random(Seed), Random(Seed + 1) and Random(Seed - 1) do not fit). ASSUMED: XOR with
 * the run Seed; the only run Seed seen is 1, so any rule that gives Seed XOR 1 at run Seed 1 fits the evidence as well.
 * probMode 'bernoulli': the event occurs as above and then has its whole impact; 'multiply': [Monte Carlo Simulation Engine] the
 * probability drawn in the band times the impact, every iteration ("(47% * 53d) = an impact of 24.9d for the risk on this run").
 * opts: { iterations (1000), seed (1), trace (false), durations (false) }. durations adds durations: every task's sampled duration per iteration
 * (Float32Array, iteration x task, whole net units).
 * trace keeps, per iteration, the driving path back from every tracked task
 * (hourKernel drv) with each path activity's uncertainty and per-event delay, for acumenDrivers, and the criticality counts.
 * -> { det, detStart: [ms per tracked task], samples: [Float64Array of ms per tracked task], track, iterations, traces, crit, events } or null when the net does not solve.
 */
export function simulateAcumen(net, model, opts = {}) {
  const base = solveTimeCpm(net);
  if (!base || base.ok === false) return null;
  const hk = hourKernelFor(net);
  if (!hk) return null;
  const seed = opts.seed | 0 || 1, N = Math.max(1, opts.iterations | 0 || 1000), rng = dotnetRandom(seed), multiply = model.probMode === 'multiply';
  const hu = model.hourUnits, toHour = hu ? x => roundEven(x / hu) * hu : x => x;
  const tasks = net.tasks, n = tasks.length;
  const track = model.track && model.track.length ? model.track : [base.EF.reduce((b, v, i) => (v > base.EF[b] ? i : b), 0)];
  // one draw per uncertain activity in activity (net) order, as Acumen draws them
  const unc = [...(model.unc || new Map())].filter(([i, u]) => u && u.spec && tasks[i] && tasks[i].status !== 'Complete').sort((a, b) => a[0] - b[0]);
  const events = (model.events || []).map((e, ei) => {
    const keep = e.acts.map((i, k) => k).filter(k => tasks[e.acts[k]] && tasks[e.acts[k]].status !== 'Complete'), acts = keep.map(k => e.acts[k]);
    const pick = a => a && keep.map(k => a[k]);
    return { ...e, acts, perAct: pick(e.perAct), parallel: pick(e.parallel), overhead: pick(e.overhead), shares: spreadShares(acts.map(i => tasks[i].dur), e.absolute),
      draw: dotnetRandom((e.seed ?? ei) ^ seed) };
  }).filter(e => e.acts.length);
  const dur = new Float64Array(n), uDur = new Float64Array(n), on = new Array(n), hit = [];
  const samples = track.map(() => new Float64Array(N));
  const traces = opts.trace ? [] : null, crit = opts.trace ? track.map(() => new Uint32Array(n)) : null;
  const durations = opts.durations ? new Float32Array(N * n) : null;
  for (let it = 0; it < N; it++) {
    hk.begin();
    for (let i = 0; i < n; i++) dur[i] = tasks[i].dur;
    for (const [i, u] of unc) {
      const x = rng(); // drawn even when the activity drops out, so one activity's existence does not shift the others' draws
      dur[i] = u.poe != null && u.poe < 1 && rng() >= u.poe ? 0 : tasks[i].dur * acumenInverse(u.spec, x);
    }
    if (traces) uDur.set(dur);
    hit.length = 0;
    events.forEach((e, ei) => {
      const lo = e.pMin ?? e.prob, hi = e.pMax ?? e.prob, p = lo + (hi - lo) * e.draw(), occurs = e.draw() < p, u = e.draw();
      const scale = multiply ? p : occurs ? 1 : 0;
      if (!scale) return;
      const v = e.impact ? acumenInverse(e.impact, u) : 0;
      e.acts.forEach((i, k) => {
        const amt = toHour(scale * (e.perAct ? acumenInverse(e.perAct[k], u) : (e.relative ? v * tasks[i].dur : v) * e.shares[k]));
        if (!on[i]) { on[i] = []; hit.push(i); }
        on[i].push({ ei, amt, par: !!(e.parallel && e.parallel[k]), opp: !!e.opportunity });
      });
    });
    // per activity: max(each parallel, sum of series) for threats and for opportunities; the events that make it are its drivers
    const evOf = traces ? [] : null;
    for (const i of hit) {
      let delta = 0;
      for (const opp of [false, true]) {
        const xs = on[i].filter(x => x.opp === opp), ser = xs.filter(x => !x.par);
        const sum = ser.reduce((s, x) => s + x.amt, 0), top = xs.filter(x => x.par).reduce((b, x) => (!b || x.amt > b.amt ? x : b), null);
        const par = top && top.amt > sum, tot = par ? top.amt : sum;
        delta += opp ? -tot : tot;
        if (evOf) for (const x of par ? [top] : ser) if (x.amt) evOf.push(i, x.ei, opp ? -x.amt : x.amt);
      }
      dur[i] = Math.max(0, dur[i] + delta);
      on[i] = null;
    }
    if (model.overhead) for (const e of events) if (e.overhead) e.acts.forEach((i, k) => { dur[i] += e.overhead[k] || 0; });
    for (let i = 0; i < n; i++) {
      // the schedule takes whole net units cut down (on a minute net: 1765 activities' stored finish histograms of one run equal
      // with floor, 576 with round), the Duration histogram the rounded value (1322 of 1322 with round, 44 with floor)
      const d = Math.floor(dur[i]);
      if (d === tasks[i].dur) continue;
      hk.set(i, d, (tasks[i].type === 'start' || tasks[i].type === 'finish') && d > 0);
    }
    if (durations) for (let i = 0; i < n; i++) durations[it * n + i] = Math.round(dur[i]);
    hk.finish();
    track.forEach((t, k) => { samples[k][it] = hk.ef(t); });
    if (traces) {
      const paths = track.map((t, k) => {
        // own: the walk reaches j at its finish (the tracked task, or an FS / FF link out of j); through an SS / SF link out of j
        // only j's start drives, so j's own duration and events are not on the path
        const path = [], own = [];
        if (opts.coCritical && hk.drvs) {
          const seen = new Uint8Array(n), q = [t]; seen[t] = 2;
          for (let h = 0; h < q.length && q.length <= n; h++) {
            const j = q[h], ds = hk.drvs(j);
            for (let z = 0; z < ds.length; z += 2) {
              const p = ds[z], ty = ds[z + 1], st = ty === 0 || ty === 2 ? 2 : 1;
              if (!seen[p]) { seen[p] = st; q.push(p); } else if (st > seen[p]) seen[p] = st;
            }
          }
          for (const j of q) { path.push(j); own.push(seen[j] === 2 ? 1 : 0); crit[k][j]++; }
        } else {
          for (let j = t, fin = true; j >= 0 && path.length < n; j = hk.drv(j)) {
            path.push(j); own.push(fin ? 1 : 0); crit[k][j]++;
            const ty = hk.drvType(j);
            fin = ty === 0 || ty === 2;
          }
        }
        return { path: Int32Array.from(path), own: Uint8Array.from(own), unc: Float64Array.from(path, j => Math.floor(uDur[j]) - tasks[j].dur) }; // whole net units, as the schedule and Acumen's stored contributions take them (ProjectDurationContribution equals the floored sums)
      });
      traces.push({ paths, ev: Float64Array.from(evOf) });
    }
  }
  return { det: track.map(t => base.EF[t]), detStart: track.map(t => base.ES[t]), samples, track, iterations: N, traces, crit, events, durations };
}

/**
 * Risk drivers of tracked task k at P-value p [Risk Drivers]: "When you click on an activity in Risk Drivers, Acumen traces the
 * predecessors of the activity to see if they contribute to its risk exposure ... Acumen traces the per-iteration driving path.
 * Delay contributions are attributed to specific activities." and "To provide a risk driver Pxx value, Acumen looks at the 1% of
 * iterations centered at the requested P-value and averages the driver contributions from those iterations."
 * run: simulateAcumen(..., { trace: true }). Contributions are in net units, averaged over the window:
 *   acts:   [{ i, unc (own uncertainty), risk (sum of its event delays), total, events: Map(event index -> delay), crit }] largest
 *           total first (the Schedule Contribution tornado);
 *   events: [{ ei, id, total, acts, upTo (largest delay on one activity) }] largest first; acts = its activities it delayed while
 *           they were on the driving path in ANY of the N iterations, not only the window's (42 of 44 briefing counts over 3 runs;
 *           the 2 others are cells the golden gate certifies, a path our replay cannot place). An activity is on the path only
 *           where the walk reaches it at its finish (the tracked task, or a driving FS / FF link out of it): through SS / SF only
 *           its start drives, so its own duration and events do not count;
 *   crit:   Float64Array, the share of ALL iterations each task is on the driving path of k (% Criticality; ASSUMED: of the selected
 *           activity's driving path, which for the project finish is the classic criticality index).
 * Only activities with a non-zero contribution are listed, and only events with a contribution or an activity on the paths.
 */
export function acumenDrivers(run, k, p = 80) {
  const N = run.iterations, ord = Array.from({ length: N }, (_, i) => i).sort((a, b) => run.samples[k][a] - run.samples[k][b]);
  // ASSUMED: the window sits at rank (100 - p) % of the finishes in ascending order, i.e. Acumen counts the driver Pxx from the latest
  // finish down. The help says "centered at the requested P-value" without the direction; on the owner's P80 briefings the
  // descending window gives the reported event totals on 40 of 44 cells, the ascending one about 13 times the largest reported
  // activity total (activity X9 / event R1: about 441 h against 34 h).
  const w = Math.max(1, Math.round(N / 100)), kk = ((100 - p) / 100) * (N - 1);
  const a = Math.max(0, Math.min(N - w, Math.round(kk - (w - 1) / 2)));
  const act = new Map(), get = i => act.get(i) || act.set(i, { i, unc: 0, risk: 0, events: new Map() }).get(i);
  for (let r = a; r < a + w; r++) {
    const tr = run.traces[ord[r]], { path, own, unc } = tr.paths[k], onPath = new Set(path.filter((j, q) => own[q]));
    path.forEach((j, q) => { if (unc[q] && own[q]) get(j).unc += unc[q] / w; });
    for (let q = 0; q < tr.ev.length; q += 3) {
      const j = tr.ev[q], ei = tr.ev[q + 1], d = tr.ev[q + 2] / w;
      if (!onPath.has(j)) continue;
      const x = get(j); x.risk += d; x.events.set(ei, (x.events.get(ei) || 0) + d);
    }
  }
  // an event's activity count: those it delayed while on the driving path in ANY iteration (not only the window's)
  const hitOn = new Set();
  for (const tr of run.traces) {
    const { path, own } = tr.paths[k], on = new Set(path.filter((j, q) => own[q]));
    for (let q = 0; q < tr.ev.length; q += 3) if (on.has(tr.ev[q])) hitOn.add(tr.ev[q + 1] + ':' + tr.ev[q]);
  }
  const crit = Float64Array.from(run.crit[k], c => c / N);
  const acts = [...act.values()].map(x => ({ ...x, total: x.unc + x.risk, crit: crit[x.i] })).sort((x, y) => y.total - x.total);
  const events = run.events.map((e, ei) => ({ ei, id: e.id, total: 0, acts: e.acts.filter(j => hitOn.has(ei + ':' + j)).length, upTo: 0 }));
  for (const x of acts) for (const [ei, d] of x.events) { const e = events[ei]; e.total += d; e.upTo = Math.max(e.upTo, d); }
  return { acts, events: events.filter(e => e.total || e.acts).sort((x, y) => y.total - x.total), crit };
}

const dayOf = ms => Math.floor(ms / DAY);
/**
 * Acumen's per-activity summary of a sample (ms): { det, detP, mean, sd, meanP, p: { [P]: ms }, p0, p100, rangeDays, rrf }.
 * meanP = the share of iterations finishing on or before the mean, in % (the briefing's "Mean (P49)"); detP the same for the
 * deterministic finish (the briefing's "The Deterministic - 3% is ..."). ASSUMED: both rounded to whole %.
 * detStart (optional): the deterministic start, for the Risk Range Factor (riskRangeFactor).
 */
export function acumenSummary(sample, det, pValues = [50, 75], detStart = det) {
  const s = Float64Array.from(sample).sort(), N = s.length;
  let sum = 0, sq = 0;
  for (const v of s) sum += v;
  const mean = sum / N;
  for (const v of s) sq += (v - mean) ** 2;
  let le = 0, ld = 0;
  while (le < N && s[le] <= mean) le++;
  while (ld < N && s[ld] <= det) ld++;
  const p = {};
  for (const q of [0, ...pValues, 100]) p[q] = acumenPValue(s, q);
  return { det, detP: Math.round(100 * ld / N), mean, sd: Math.sqrt(sq / Math.max(1, N - 1)), meanP: Math.round(100 * le / N), p, p0: p[0], p100: p[100],
    rangeDays: dayOf(p[100]) - dayOf(p[0]), rrf: riskRangeFactor(p[100] - p[0], detStart, det) };
}

/**
 * Finish Risk Range Factor [Risk Range Factor] = Elapsed Risk Range (latest - earliest risk finish) / Elapsed Deterministic Duration
 * (deterministic finish - deterministic start), elapsed time, as a fraction. The help divides a finish milestone by its
 * deterministic finish - the status date instead; the owner's Executive Briefings do not: all 26 of them report "The Risk Range
 * Factor is 0%" on finish milestones whose ranges are 7 to 84 days (the status-date rule gives about 2 to 30 % there), which is
 * the activity rule on a zero-length milestone with 0 reported when the denominator is 0. Read from that evidence, not fitted.
 */
export const riskRangeFactor = (range, detStart, detFinish) => (detFinish > detStart ? range / (detFinish - detStart) : 0);

/**
 * Acumen's inputs (acumenRisk.js readers) -> the model simulateAcumen takes, on a timeCpm net whose tasks carry P6 codes.
 *   unc:      readActivityUncertainty rows (matched by Id = activity code; % columns are fractions of Rem. Dur.)
 *   register: readRiskRegister result (optional)
 *   scenario: [Run Risk Analysis > Scenarios] 'uncertainty' (Uncertainty Only, no risk events) | 'none' (Uncertainty and Risk Events,
 *             No Mitigation; default) | 'excl' (Mitigated, Excluding Overhead: the Mitigated columns) | 'incl' (Mitigated, Including
 *             Overhead: also the mitigation duration). mitigated: true is 'excl' (earlier callers).
 *   steps:    { id, upTo } (optional) [Comparing Risk Mitigation Steps]: event id runs with its mitigation steps 1..upTo (0 = no
 *             mitigation): the levels of step upTo and the summed duration of the enabled steps 1..upTo as overhead; every other
 *             event as the scenario says ("it always uses the Uncertainty and Risk Events (Mitigated, Including Overhead) option").
 *   hourUnits: net units per hour (60 on a minute net); hoursPerDay: for durations the register writes in days ('2d'), ASSUMED 8
 *   track:    activity codes to report
 *   template: the workbook's Risk Matrix (parseEventTemplate) when the export's Template sheet is not it (default: that sheet)
 *   probMode: passed through ('bernoulli' | 'multiply', see simulateAcumen)
 * Events: one per enabled register event with links. Probability: its level's range in the matrix (pMin / pMax, prob = the mean),
 * or its first link's Min / Max Probability when the matrix has no such level.
 * Impact: the links' own Min / Most Likely / Max durations when the register has them (the per-activity values Acumen simulates,
 * already spread, all read at the event's one draw: proven on the owner's workbook, see simulateAcumen); else the Risk Matrix range
 * of the event's Schedule level, turned into per-link values as Acumen fills them (absolute matrix) or a % of each activity's
 * remaining duration (relative matrix). e.seed (register event, from a workbook: readAcumenRiskResults register) = its Random seed.
 * Overhead (incl): the links' Mitigation Duration, else the event's spread like its impact (ASSUMED: the help does not say how
 * the event's mitigation duration reaches its activities). -> { unc, events, track, missing: [codes not in the net], probMode, overhead }
 */
export function acumenModel(net, { unc: rows = [], register = null, template = null, mitigated = false, scenario = mitigated ? 'excl' : 'none', steps = null,
  hourUnits = 1, hoursPerDay = 8, track = [], probMode } = {}) {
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
  const events = [], units = (v, unit) => (v || 0) * hourUnits * (unit === 'd' ? hoursPerDay : 1);
  const tpl = template || (register && register.template);
  const overhead = scenario === 'incl' || !!steps;
  if (register && scenario !== 'uncertainty') for (const e of register.events) {
    if (!e.enabled) continue;
    // ASSUMED: a second row linking the same activity is the same link (an export listed 6 activities in 10 rows of one event; the
    // workbook of that register holds 6 links)
    const links = register.links.filter(l => l.risk === e.id && at.has(l.act)).filter((l, k, ls) => ls.findIndex(x => x.act === l.act) === k);
    if (!links.length) continue;
    // the event's state: current, mitigated (the register's Mitigated columns), or mitigation step upTo
    let side = 'cur', lv = e, oh = 0;
    const own = steps && steps.id === e.id;
    if (own && steps.upTo > 0) {
      const done = (register.steps || []).filter(s => s.id === e.id && s.enabled && s.step <= steps.upTo).sort((a, b) => a.step - b.step);
      if (done.length) { side = 'post'; lv = done[done.length - 1]; oh = done.reduce((s, x) => s + units(x.duration, x.durationUnit), 0); }
    } else if (!own && scenario !== 'none' && e.mitigation.enabled) { side = 'post'; lv = e.post; oh = overhead ? units(e.mitigation.duration, e.mitigation.durationUnit) : 0; }
    const band = tpl && probRange(tpl, lv.prob), s = links[0][side];
    const pMin = band ? band.min : s.minProb ?? 0, pMax = band ? band.max : s.maxProb ?? s.minProb ?? 0, prob = (pMin + pMax) / 2;
    const dist = e.shape === 'uni' ? 'uni' : e.shape === 'pert' ? 'pert' : 'tri', acts = links.map(l => at.get(l.act));
    const opportunity = /opportunity/i.test(e.type), ev = { id: e.id, seed: e.seed, prob, pMin, pMax, acts, opportunity };
    if (overhead && side === 'post') {
      const perLink = links.map(l => units(l.mitDur, l.mitDurUnit)), rems = acts.map(i => net.tasks[i].dur);
      ev.overhead = perLink.some(v => v > 0) ? perLink : oh > 0 ? spreadShares(rems, e.absolute).map(f => oh * f) : null;
    }
    if (!(prob > 0)) { if (ev.overhead) events.push({ ...ev, prob: 0, pMin: 0, pMax: 0 }); continue; }
    if (links.some(l => l[side].maxDur > 0 || l[side].mlDur > 0)) {
      events.push({ ...ev, perAct: links.map(l => ({ dist, o: (l[side].minDur || 0) * hourUnits, ml: (l[side].mlDur || 0) * hourUnits, p: (l[side].maxDur || 0) * hourUnits })) });
      continue;
    }
    // no per-link values: the matrix level's range (acumenRisk.js impactRange). ASSUMED: the Most Likely of the event's
    // shape is the middle of that range (the help gives only its ends).
    const r = tpl && impactRange(tpl, 'Schedule', lv.sched);
    if (!r || !(r.hi > 0)) { if (ev.overhead) events.push({ ...ev, prob: 0, pMin: 0, pMax: 0 }); continue; }
    const k = r.relative ? 1 / 100 : hourUnits, impact = { dist, o: r.lo * k, ml: (r.lo + r.hi) / 2 * k, p: r.hi * k };
    if (r.relative) { events.push({ ...ev, relative: true, absolute: e.absolute, impact }); continue; }
    // an absolute level becomes per-link values the way Acumen fills the links (all 294 links of the owner's 15-event workbook):
    // Min / Max = the range x the link's share of the summed remaining durations (absolute mapping: 1, no remaining: 0), each
    // rounded to whole hours (to even), Most Likely = their middle
    const rems = acts.map(i => net.tasks[i].dur), tot = rems.reduce((a, b) => a + b, 0), hr = x => roundEven(x / hourUnits) * hourUnits;
    events.push({ ...ev, impact, perAct: rems.map(rem => {
      const f = e.absolute ? 1 : tot > 0 ? rem / tot : 0, o = hr(impact.o * f), p = hr(impact.p * f);
      return { dist, o, ml: (o + p) / 2, p };
    }) });
  }
  return { unc, events, track: track.map(c => at.get(c)).filter(i => i != null), missing, probMode, overhead, hourUnits };
}

/**
 * Risk Register > Mitigation Analysis [Comparing Risk Mitigation Steps]: "Acumen runs the analysis with no mitigation, then runs the
 * analysis using mitigation step 1, then steps 1 and 2 ... it always uses the Uncertainty and Risk Events (Mitigated, Including
 * Overhead) option." Each bar = the event's average contribution (acumenDrivers event total) to tracked activity k at P-value p.
 * inputs: the acumenModel options (unc, register, template, hourUnits, hoursPerDay, track, probMode). The enabled steps of event id.
 * -> { id, first: { i, start } (the first activity the event maps to by early start, "You need to have the mitigation complete
 *    before that date"), bars: [{ step (null = No Mitigation), contribution, cumDur, cumCost, reduction }] } in net units, or null.
 * ASSUMED: every run uses the same seed, so the bars differ by the mitigation only.
 */
export function acumenMitigation(net, inputs, id, { iterations = 1000, seed = 1, p = 50, k = 0 } = {}) {
  const { hourUnits = 1, hoursPerDay = 8 } = inputs, units = (v, unit) => (v || 0) * hourUnits * (unit === 'd' ? hoursPerDay : 1);
  const steps = ((inputs.register && inputs.register.steps) || []).filter(s => s.id === id && s.enabled).sort((a, b) => a.step - b.step);
  const base = solveTimeCpm(net), at = new Map(net.tasks.map((t, i) => [t.code, i]));
  if (!base || base.ok === false) return null;
  const acts = ((inputs.register && inputs.register.links) || []).filter(l => l.risk === id && at.has(l.act)).map(l => at.get(l.act));
  const firstI = acts.reduce((b, i) => (b == null || base.ES[i] < base.ES[b] ? i : b), null);
  const bars = [];
  let cumDur = 0, cumCost = 0;
  for (let n = 0; n <= steps.length; n++) {
    const s = n ? steps[n - 1] : null;
    if (s) { cumDur += units(s.duration, s.durationUnit); cumCost += s.cost || 0; }
    const m = acumenModel(net, { ...inputs, scenario: 'incl', steps: { id, upTo: s ? s.step : 0 } });
    const r = simulateAcumen(net, m, { iterations, seed, trace: true });
    if (!r) return null;
    const ei = m.events.findIndex(e => e.id === id), e = acumenDrivers(r, k, p).events.find(x => x.ei === ei);
    bars.push({ step: s, contribution: e ? e.total : 0, cumDur, cumCost });
  }
  for (const b of bars) b.reduction = bars[0].contribution - b.contribution;
  return { id, first: firstI == null ? null : { i: firstI, start: base.ES[firstI] }, bars };
}

/**
 * Risk Exposure histogram [Risk Exposure]: hits per bar of `width` ms (Configuration > Hits Bar Width; default one day) from the
 * sample's first bar, and the cumulative frequency at each bar's end. -> { x0, width, hits: [n], cum: [0..1] }.
 */
export function acumenHistogram(sample, width = DAY) {
  const s = Float64Array.from(sample).sort(), N = s.length;
  if (!N) return { x0: 0, width, hits: [], cum: [] };
  const x0 = Math.floor(s[0] / width) * width, n = Math.floor((s[N - 1] - x0) / width) + 1, hits = new Array(n).fill(0), cum = [];
  for (const v of s) hits[Math.min(n - 1, Math.floor((v - x0) / width))]++;
  let c = 0;
  for (const h of hits) cum.push((c += h) / N);
  return { x0, width, hits, cum };
}
