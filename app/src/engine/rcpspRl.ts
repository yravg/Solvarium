import { mulberry32, solveCPM, airl, auditSchedule } from './engine.js';

const FEAT_DIM = 14;
const HIDDEN_DIM = 24;

interface Policy {
  w1: Float64Array[];
  b1: Float64Array;
  w2: Float64Array;
  b2: number;
  wSkip: Float64Array;
}

function randNormal(rnd: () => number): number {
  let s = 0;
  for (let i = 0; i < 12; i++) s += rnd();
  return s - 6;
}

function makePolicy(rnd: () => number): Policy {
  const scale = Math.sqrt(2 / FEAT_DIM);
  const w1 = Array.from({ length: FEAT_DIM }, () => Float64Array.from({ length: HIDDEN_DIM }, () => randNormal(rnd) * scale));
  const b1 = new Float64Array(HIDDEN_DIM);
  const w2 = Float64Array.from({ length: HIDDEN_DIM }, () => randNormal(rnd) * 0.08);
  const wSkip = new Float64Array(FEAT_DIM);
  wSkip[3] = -1.5;
  wSkip[7] = 1.0;
  wSkip[10] = -0.8;
  return { w1, b1, w2, b2: 0, wSkip };
}

function clonePolicy(p: Policy): Policy {
  return {
    w1: p.w1.map(r => r.slice()),
    b1: p.b1.slice(),
    w2: p.w2.slice(),
    b2: p.b2,
    wSkip: p.wSkip.slice(),
  };
}

function zeroGrads(): Policy {
  return {
    w1: Array.from({ length: FEAT_DIM }, () => new Float64Array(HIDDEN_DIM)),
    b1: new Float64Array(HIDDEN_DIM),
    w2: new Float64Array(HIDDEN_DIM),
    b2: 0,
    wSkip: new Float64Array(FEAT_DIM),
  };
}

function forwardOne(p: Policy, feat: Float64Array) {
  const h = new Float64Array(HIDDEN_DIM);
  for (let j = 0; j < HIDDEN_DIM; j++) {
    let z = p.b1[j];
    for (let d = 0; d < FEAT_DIM; d++) z += feat[d] * p.w1[d][j];
    h[j] = Math.tanh(z);
  }
  let logit = p.b2;
  for (let j = 0; j < HIDDEN_DIM; j++) logit += h[j] * p.w2[j];
  for (let d = 0; d < FEAT_DIM; d++) logit += feat[d] * p.wSkip[d];
  return { logit, h };
}

function softmax(logits: Float64Array, temp: number): Float64Array {
  const invT = 1 / Math.max(1e-3, temp);
  let mx = -Infinity;
  for (let i = 0; i < logits.length; i++) if (logits[i] > mx) mx = logits[i];
  const exps = new Float64Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) {
    const e = Math.exp((logits[i] - mx) * invT);
    exps[i] = e;
    sum += e;
  }
  const den = Math.max(1e-12, sum);
  for (let i = 0; i < exps.length; i++) exps[i] /= den;
  return exps;
}

function logpAndGrad(p: Policy, feats: Float64Array[], action: number, acc: Policy | null, coeff: number): number {
  const k = feats.length;
  const logits = new Float64Array(k);
  const hiddens: Float64Array[] = new Array(k);
  for (let i = 0; i < k; i++) {
    const r = forwardOne(p, feats[i]);
    logits[i] = r.logit;
    hiddens[i] = r.h;
  }
  const probs = softmax(logits, 1.0);
  const logp = Math.log((probs[action] ?? 1e-12) + 1e-12);
  if (!acc) return logp;
  for (let i = 0; i < k; i++) {
    const dl = ((i === action ? 1 : 0) - probs[i]) * coeff;
    acc.b2 += dl;
    const f = feats[i];
    const h = hiddens[i];
    for (let d = 0; d < FEAT_DIM; d++) acc.wSkip[d] += f[d] * dl;
    for (let j = 0; j < HIDDEN_DIM; j++) {
      const hj = h[j];
      acc.w2[j] += hj * dl;
      const dh = dl * p.w2[j] * (1 - hj * hj);
      acc.b1[j] += dh;
      for (let d = 0; d < FEAT_DIM; d++) acc.w1[d][j] += f[d] * dh;
    }
  }
  return logp;
}

function makeAdam(lr: number) {
  const m = zeroGrads(), v = zeroGrads();
  let t = 0;
  return (p: Policy, g: Policy, nSteps: number) => {
    if (!(nSteps > 0)) return;
    t++;
    let nsq = g.b2 * g.b2;
    for (let d = 0; d < FEAT_DIM; d++) {
      nsq += g.wSkip[d] * g.wSkip[d];
      for (let j = 0; j < HIDDEN_DIM; j++) nsq += g.w1[d][j] * g.w1[d][j];
    }
    for (let j = 0; j < HIDDEN_DIM; j++) nsq += g.b1[j] * g.b1[j] + g.w2[j] * g.w2[j];
    const invN = 1 / nSteps;
    const norm = Math.sqrt(nsq) * invN;
    const clip = norm > 1 ? invN / norm : invN;
    const bc1 = 1 - Math.pow(0.9, t), bc2 = 1 - Math.pow(0.999, t);
    const step1 = (val: number, mv: number, vv: number, gr: number): [number, number, number] => {
      const gc = gr * clip;
      const nm = 0.9 * mv + 0.1 * gc;
      const nv = 0.999 * vv + 0.001 * gc * gc;
      const nvVal = val + lr * (nm / bc1) / (Math.sqrt(nv / bc2) + 1e-8);
      return [nvVal, nm, nv];
    };
    for (let d = 0; d < FEAT_DIM; d++) {
      [p.wSkip[d], m.wSkip[d], v.wSkip[d]] = step1(p.wSkip[d], m.wSkip[d], v.wSkip[d], g.wSkip[d]);
      for (let j = 0; j < HIDDEN_DIM; j++) {
        [p.w1[d][j], m.w1[d][j], v.w1[d][j]] = step1(p.w1[d][j], m.w1[d][j], v.w1[d][j], g.w1[d][j]);
      }
    }
    for (let j = 0; j < HIDDEN_DIM; j++) {
      [p.b1[j], m.b1[j], v.b1[j]] = step1(p.b1[j], m.b1[j], v.b1[j], g.b1[j]);
      [p.w2[j], m.w2[j], v.w2[j]] = step1(p.w2[j], m.w2[j], v.w2[j], g.w2[j]);
    }
    [p.b2, m.b2, v.b2] = step1(p.b2, m.b2, v.b2, g.b2);
  };
}

export function solveRcpspRlJs(project: any, opts: any = {}): any {
  const cpm: any = solveCPM(project);
  if (!cpm || cpm.ok === false) return { ok: false, error: (cpm && cpm.error) || 'CPM failed' };
  const acts = project.activities || [];
  const resList = project.resources || [];
  const m = acts.length, k = resList.length;
  if (!m) return { ok: false, error: 'no activities' };
  const seed = Number.isInteger(opts.seed) ? (opts.seed >>> 0) : 12;
  const budget = Math.min(200000, Math.max(1, Math.round(+(opts.schedules ?? 400) || 400)));
  const idIdx = new Map<string, number>(acts.map((a: any, i: number) => [a.id, i]));
  const resIdx = new Map<string, number>(resList.map((r: any, i: number) => [r.id, i]));
  const cap = Int32Array.from(resList, (r: any) => Math.max(0, r.cap | 0));
  const dur = Int32Array.from(acts, (a: any) => Math.max(0, a.dur | 0));
  const req = new Int32Array(m * Math.max(1, k));
  const preds: number[][] = Array.from({ length: m }, () => []);
  const succs: number[][] = Array.from({ length: m }, () => []);
  for (let i = 0; i < m; i++) {
    for (const [rk, q] of Object.entries(acts[i].req || {})) {
      const r = resIdx.get(rk);
      if (r !== undefined) req[i * k + r] = Math.max(0, (q as number) | 0);
    }
    for (const pr of acts[i].preds || []) {
      const pid = typeof pr === 'string' ? pr : pr && pr.id;
      const u = idIdx.get(pid);
      if (u !== undefined && u !== i && !succs[u].includes(i)) {
        succs[u].push(i);
        preds[i].push(u);
      }
    }
  }
  const cpLb = Math.max(1, cpm.makespan || 1);
  let rcLb = cpLb;
  for (let r = 0; r < k; r++) {
    if (cap[r] > 0) {
      let work = 0;
      for (let i = 0; i < m; i++) work += dur[i] * req[i * k + r];
      rcLb = Math.max(rcLb, Math.ceil(work / cap[r]));
    }
  }
  const totalSucc = new Float64Array(m), rpw = new Float64Array(m), cpTail = new Float64Array(m);
  const lfArr = Float64Array.from({ length: m }, (_, i) => cpm.LF[acts[i].id] ?? cpLb);
  const esArr = Float64Array.from({ length: m }, (_, i) => cpm.ES[acts[i].id] ?? 0);
  const lsArr = Float64Array.from({ length: m }, (_, i) => cpm.LS[acts[i].id] ?? 0);
  for (let i = 0; i < m; i++) {
    cpTail[i] = Math.max(0, cpLb - lfArr[i]);
    const seen = new Uint8Array(m);
    const st = [...succs[i]];
    let cnt = 0, pw = dur[i];
    while (st.length) {
      const v = st.pop()!;
      if (seen[v]) continue;
      seen[v] = 1;
      cnt++;
      pw += dur[v];
      for (const w of succs[v]) if (!seen[w]) st.push(w);
    }
    totalSucc[i] = cnt;
    rpw[i] = pw;
  }
  const maxDur = Math.max(1, ...dur);
  const maxSucc = Math.max(1, ...totalSucc);
  const maxRpw = Math.max(1, ...rpw);
  const maxDsucc = Math.max(1, ...succs.map(s => s.length));
  const scarcity = new Float64Array(k);
  let maxSc = 0;
  for (let r = 0; r < k; r++) {
    if (cap[r] > 0) {
      let w = 0;
      for (let i = 0; i < m; i++) w += dur[i] * req[i * k + r];
      scarcity[r] = w / (cap[r] * cpLb);
      if (scarcity[r] > maxSc) maxSc = scarcity[r];
    }
  }
  if (maxSc > 1e-9) for (let r = 0; r < k; r++) scarcity[r] /= maxSc;
  const staticFeats: Float64Array[] = acts.map((a: any, i: number) => {
    let meanReq = 0, wReq = 0;
    if (k > 0) {
      for (let r = 0; r < k; r++) {
        const ratio = cap[r] > 0 ? req[i * k + r] / cap[r] : 0;
        meanReq += ratio;
        wReq += ratio * scarcity[r];
      }
      meanReq /= k;
    }
    const tf = Math.max(0, cpm.TF[a.id] ?? 0);
    return Float64Array.of(dur[i] / maxDur, esArr[i] / cpLb, lsArr[i] / cpLb, lfArr[i] / cpLb, Math.min(1, tf / cpLb), totalSucc[i] / maxSucc, succs[i].length / maxDsucc, rpw[i] / maxRpw, meanReq, wReq);
  });
  let sumDur = 2;
  for (let i = 0; i < m; i++) sumDur += dur[i];
  const avail = new Int32Array(sumDur * Math.max(1, k));
  const earliestStart = (u: number, starts: Int32Array): [number, number] => {
    let est = 0;
    for (const pr of preds[u]) if (starts[pr] + dur[pr] > est) est = starts[pr] + dur[pr];
    const d = dur[u];
    if (!d || !k) return [est, 0];
    let hasReq = false;
    for (let r = 0; r < k; r++) if (req[u * k + r] > 0) { hasReq = true; break; }
    if (!hasReq) return [est, 0];
    let t = est;
    scan: while (t + d < sumDur) {
      for (let tau = t + d - 1; tau >= t; tau--) {
        const base = tau * k, uBase = u * k;
        for (let r = 0; r < k; r++) if (avail[base + r] < req[uBase + r]) { t = tau + 1; continue scan; }
      }
      break;
    }
    return [t, t - est];
  };
  const decodeOrder = (order: number[], back: boolean) => {
    for (let t = 0; t < sumDur; t++) for (let r = 0; r < k; r++) avail[t * k + r] = cap[r];
    const st = new Int32Array(m);
    let mk = 0;
    for (const u of order) {
      const bef = back ? succs[u] : preds[u];
      let t = 0;
      for (const j of bef) if (st[j] + dur[j] > t) t = st[j] + dur[j];
      const d = dur[u];
      if (d > 0 && k > 0) {
        scan2: while (t + d < sumDur) {
          for (let tau = t + d - 1; tau >= t; tau--) {
            for (let r = 0; r < k; r++) if (avail[tau * k + r] < req[u * k + r]) { t = tau + 1; continue scan2; }
          }
          break;
        }
        const end = Math.min(sumDur, t + d);
        for (let tau = t; tau < end; tau++) for (let r = 0; r < k; r++) avail[tau * k + r] -= req[u * k + r];
      }
      st[u] = t;
      if (t + d > mk) mk = t + d;
    }
    return { st, mk };
  };
  const topoSortByRank = (ranks: Float64Array | Int32Array, reverse: boolean): number[] => {
    const rem = Int32Array.from({ length: m }, (_, i) => (reverse ? succs[i].length : preds[i].length));
    const done = new Uint8Array(m);
    const out: number[] = [];
    for (let step = 0; step < m; step++) {
      let pick = -1, bestR = Infinity;
      for (let u = 0; u < m; u++) if (!done[u] && rem[u] === 0 && ranks[u] < bestR) { bestR = ranks[u]; pick = u; }
      if (pick < 0) break;
      done[pick] = 1;
      out.push(pick);
      for (const nb of (reverse ? preds[pick] : succs[pick])) rem[nb]--;
    }
    return out;
  };
  const orderFromStarts = (starts: Int32Array): number[] => {
    const ranks = Float64Array.from({ length: m }, (_, i) => starts[i] * 1e6 + lfArr[i] * 1e2 + i * 1e-3);
    return topoSortByRank(ranks, false);
  };
  const applyFbiBounded = (starts: Int32Array, rawMk: number, maxPasses: number, remBudget: number, jitterRnd: (() => number) | null) => {
    let bestS = starts, bestMk = rawMk, extra = 0;
    const idx = Array.from({ length: m }, (_, i) => i);
    const ranks = new Int32Array(m);
    let bestOrder = orderFromStarts(starts);
    for (let it = 0; it < maxPasses; it++) {
      if (extra + 2 > remBudget) break;
      if (jitterRnd) {
        const tie = Float64Array.from({ length: m }, () => jitterRnd());
        idx.sort((a, b) => ((bestS[b] + dur[b]) - (bestS[a] + dur[a])) || (tie[a] - tie[b]));
      } else {
        idx.sort((a, b) => (bestS[b] + dur[b]) - (bestS[a] + dur[a]));
      }
      idx.forEach((u, p) => { ranks[u] = p; });
      const bOrd = topoSortByRank(ranks, true);
      const bRes = decodeOrder(bOrd, true);
      extra++;
      const rStart = Int32Array.from({ length: m }, (_, i) => bRes.mk - bRes.st[i] - dur[i]);
      if (jitterRnd) {
        const tie = Float64Array.from({ length: m }, () => jitterRnd());
        idx.sort((a, b) => (rStart[a] - rStart[b]) || (tie[a] - tie[b]));
      } else {
        idx.sort((a, b) => rStart[a] - rStart[b]);
      }
      idx.forEach((u, p) => { ranks[u] = p; });
      const fOrd = topoSortByRank(ranks, false);
      const fRes = decodeOrder(fOrd, false);
      extra++;
      if (fRes.mk < bestMk || (jitterRnd && fRes.mk === bestMk)) {
        bestMk = fRes.mk; bestS = fRes.st; bestOrder = fOrd;
        if (jitterRnd) break;
      } else break;
    }
    return { starts: bestS, mk: bestMk, order: bestOrder, extra };
  };
  const rnd = mulberry32(seed);
  const policy = makePolicy(rnd);
  const refPolicy = clonePolicy(policy);
  const adamStep = makeAdam(0.0055);
  const rolloutRaw = (temp: number, greedy: boolean) => {
    for (let t = 0; t < sumDur; t++) for (let r = 0; r < k; r++) avail[t * k + r] = cap[r];
    const starts = new Int32Array(m), done = new Uint8Array(m);
    const rem = Int32Array.from({ length: m }, (_, i) => preds[i].length);
    let curMk = 0;
    const stepsFeats: Float64Array[][] = [], actions: number[] = [], oldLogps: number[] = [], rawOrder: number[] = [];
    for (let step = 0; step < m; step++) {
      const elig: number[] = [];
      for (let u = 0; u < m; u++) if (!done[u] && rem[u] === 0) elig.push(u);
      if (!elig.length) break;
      const candS = new Int32Array(elig.length);
      const prog = step / Math.max(1, m);
      const feats = elig.map((u, ix) => {
        const [ts, delay] = earliestStart(u, starts);
        candS[ix] = ts;
        const sf = staticFeats[u];
        const dMk = Math.max(0, ts + dur[u] - curMk) / cpLb;
        const f = new Float64Array(FEAT_DIM);
        f.set(sf, 0);
        f[10] = ts / cpLb; f[11] = Math.min(1, delay / cpLb); f[12] = dMk; f[13] = prog;
        return f;
      });
      let pick = 0, lp = 0;
      if (elig.length > 1) {
        const logits = Float64Array.from(feats, f => forwardOne(policy, f).logit);
        if (greedy) {
          let bv = -Infinity;
          for (let i = 0; i < logits.length; i++) if (logits[i] > bv) { bv = logits[i]; pick = i; }
        } else {
          const probs = softmax(logits, temp), probs1 = softmax(logits, 1.0);
          let draw = rnd();
          pick = probs.length - 1;
          for (let i = 0; i < probs.length; i++) { if (draw < probs[i]) { pick = i; break; } draw -= probs[i]; }
          lp = Math.log(probs1[pick] + 1e-12);
          stepsFeats.push(feats); actions.push(pick); oldLogps.push(lp);
        }
      }
      const u = elig[pick], ts = candS[pick], d = dur[u];
      if (d > 0 && k > 0) {
        const end = Math.min(sumDur, ts + d);
        for (let tau = ts; tau < end; tau++) for (let r = 0; r < k; r++) avail[tau * k + r] -= req[u * k + r];
      }
      starts[u] = ts; done[u] = 1; rawOrder.push(u);
      if (ts + d > curMk) curMk = ts + d;
      for (const sc of succs[u]) rem[sc]--;
    }
    return { stepsFeats, actions, oldLogps, rawMk: curMk, rawStarts: starts, rawOrder };
  };

  // 1. Multi-rule warm start (LFT, LST, GRPW, MTS) + bounded FBI
  const lftRanks = Float64Array.from({ length: m }, (_, i) => lfArr[i] * 1e6 + esArr[i] * 1e3 + i);
  const lftOrder = topoSortByRank(lftRanks, false);
  const lftRes = decodeOrder(lftOrder, false);
  let totalScheds = 1, bestAt = 1;
  let bestMk = lftRes.mk, bestOrder = lftOrder, bestStarts = lftRes.st;
  if (totalScheds + 2 <= budget && bestMk > rcLb) {
    const f0 = applyFbiBounded(bestStarts, bestMk, 2, budget - totalScheds, null);
    totalScheds += f0.extra;
    if (f0.mk < bestMk) { bestMk = f0.mk; bestOrder = f0.order; bestStarts = f0.starts; bestAt = totalScheds; }
  }
  if (budget >= 16 && bestMk > rcLb) {
    const ruleArrays = [
      Float64Array.from({ length: m }, (_, i) => lsArr[i] * 1e6 + esArr[i] * 1e3 + i),
      Float64Array.from({ length: m }, (_, i) => -rpw[i] * 1e6 + esArr[i] * 1e3 + i),
      Float64Array.from({ length: m }, (_, i) => -totalSucc[i] * 1e6 + esArr[i] * 1e3 + i),
    ];
    for (const rArr of ruleArrays) {
      if (totalScheds >= budget || bestMk <= rcLb) break;
      const ord = topoSortByRank(rArr, false);
      const dec = decodeOrder(ord, false);
      totalScheds++;
      let mk = dec.mk, st = dec.st, o = ord;
      if (mk <= bestMk + 4 && totalScheds + 2 <= budget) {
        const fb = applyFbiBounded(st, mk, 2, budget - totalScheds, null);
        totalScheds += fb.extra;
        if (fb.mk < mk) { mk = fb.mk; st = fb.starts; o = fb.order; }
      }
      if (mk < bestMk) { bestMk = mk; bestStarts = st; bestOrder = o; bestAt = totalScheds; }
    }
  }

  // 2. Sample-efficient GRPO + DAPO policy search (60% of budget)
  const rlCap = budget >= 40 ? Math.floor(budget * 0.60) : budget;
  if (totalScheds < rlCap && bestMk > rcLb) {
    const g0 = rolloutRaw(1.0, true);
    totalScheds++;
    if (g0.rawMk < bestMk) { bestMk = g0.rawMk; bestOrder = g0.rawOrder; bestStarts = g0.rawStarts; bestAt = totalScheds; }
    if (totalScheds + 2 <= rlCap) {
      const fb = applyFbiBounded(g0.rawStarts, g0.rawMk, 2, rlCap - totalScheds, null);
      totalScheds += fb.extra;
      if (fb.mk < bestMk) { bestMk = fb.mk; bestOrder = fb.order; bestStarts = fb.starts; bestAt = totalScheds; }
    }
  }
  const groupSize = m <= 80 ? 8 : 6, maxUpdates = m <= 80 ? 24 : 16;
  for (let upd = 0; upd < maxUpdates && totalScheds < rlCap && bestMk > rcLb; upd++) {
    const temp = Math.max(0.35, 1.2 - 0.8 * (upd / Math.max(1, maxUpdates - 1)));
    const group: ReturnType<typeof rolloutRaw>[] = [];
    for (let g = 0; g < groupSize && totalScheds < rlCap; g++) {
      const tr = rolloutRaw(temp, false);
      totalScheds++;
      if (tr.rawMk < bestMk) { bestMk = tr.rawMk; bestOrder = tr.rawOrder; bestStarts = tr.rawStarts; bestAt = totalScheds; }
      group.push(tr);
    }
    const orderIx = group.map((_, i) => i).sort((a, b) => group[a].rawMk - group[b].rawMk);
    const effMks = group.map(t => t.rawMk);
    for (const idx of orderIx.slice(0, 2)) {
      if (totalScheds + 2 > rlCap || bestMk <= rcLb) break;
      const fb = applyFbiBounded(group[idx].rawStarts, group[idx].rawMk, 2, rlCap - totalScheds, null);
      totalScheds += fb.extra;
      effMks[idx] = fb.mk;
      if (fb.mk < bestMk) { bestMk = fb.mk; bestOrder = fb.order; bestStarts = fb.starts; bestAt = totalScheds; }
    }
    const rewards = group.map((t, i) => -effMks[i] - 0.1 * t.rawMk);
    if (rewards.length >= 2) {
      const mean = rewards.reduce((s, x) => s + x, 0) / rewards.length;
      const std = Math.sqrt(rewards.reduce((s, x) => s + (x - mean) * (x - mean), 0) / rewards.length);
      if (std > 1e-6) {
        const grads = zeroGrads();
        let nDec = 0;
        for (let g = 0; g < group.length; g++) {
          const adv = (rewards[g] - mean) / (std + 1e-8), tr = group[g];
          for (let s = 0; s < tr.stepsFeats.length; s++) {
            const feats = tr.stepsFeats[s], act = tr.actions[s], oldLp = tr.oldLogps[s];
            const newLp = logpAndGrad(policy, feats, act, null, 0);
            const refLp = logpAndGrad(refPolicy, feats, act, null, 0);
            const ratio = Math.exp(Math.max(-5, Math.min(5, newLp - oldLp)));
            if ((adv >= 0 && ratio <= 1.28) || (adv < 0 && ratio >= 0.80)) {
              logpAndGrad(policy, feats, act, grads, ratio * adv - 0.015 * (newLp - refLp));
            }
            nDec++;
          }
        }
        adamStep(policy, grads, nDec);
      }
    }
    if (totalScheds < rlCap && bestMk > rcLb) {
      const gt = rolloutRaw(1.0, true);
      totalScheds++;
      if (gt.rawMk < bestMk) { bestMk = gt.rawMk; bestOrder = gt.rawOrder; bestStarts = gt.rawStarts; bestAt = totalScheds; }
      if (gt.rawMk <= bestMk + 4 && totalScheds + 2 <= rlCap) {
        const fb = applyFbiBounded(gt.rawStarts, gt.rawMk, 2, rlCap - totalScheds, null);
        totalScheds += fb.extra;
        if (fb.mk < bestMk) { bestMk = fb.mk; bestOrder = fb.order; bestStarts = fb.starts; bestAt = totalScheds; }
      }
    }
  }

  // 3. Post-policy Bottleneck-Pull & Bidirectional Justification Hill-Climber
  let curS = bestStarts, curMk = bestMk, curList = [...bestOrder];
  let stale = 0, step = 0;
  const pos = new Int32Array(m);
  while (totalScheds < budget && bestMk > rcLb) {
    step++;
    stale++;
    if (stale >= 16) {
      curS = bestStarts; curMk = bestMk; curList = [...bestOrder]; stale = 0;
    }
    if (step % 5 === 0 && totalScheds + 2 <= budget) {
      const sh = applyFbiBounded(curS, curMk, 1, budget - totalScheds, rnd);
      totalScheds += sh.extra;
      if (sh.mk < bestMk) {
        bestMk = sh.mk; bestStarts = sh.starts; bestOrder = sh.order; bestAt = totalScheds;
        curMk = sh.mk; curS = sh.starts; curList = [...sh.order]; stale = 0;
      } else if (sh.mk <= curMk && rnd() < 0.5) {
        curMk = sh.mk; curS = sh.starts; curList = [...sh.order];
      }
      continue;
    }
    const delayed: Array<{ score: number; idx: number }> = [];
    for (let idx = 0; idx < curList.length; idx++) {
      const u = curList[idx];
      if (dur[u] <= 0) continue;
      let esU = 0;
      for (const pr of preds[u]) if (curS[pr] + dur[pr] > esU) esU = curS[pr] + dur[pr];
      const delay = curS[u] - esU;
      if (delay > 0) delayed.push({ score: (curS[u] + dur[u] + cpTail[u]) * 4 + delay, idx });
    }
    const candList = [...curList];
    for (let i = 0; i < candList.length; i++) pos[candList[i]] = i;
    if (delayed.length) {
      delayed.sort((a, b) => b.score - a.score);
      const moves = 1 + ((rnd() * 2) | 0);
      for (let mv = 0; mv < moves; mv++) {
        const c1 = (rnd() * delayed.length) | 0, c2 = (rnd() * delayed.length) | 0;
        const u = candList[delayed[Math.min(c1, c2)].idx];
        const curIdx = pos[u];
        let lo = 0;
        for (const pr of preds[u]) if (pos[pr] + 1 > lo) lo = pos[pr] + 1;
        if (curIdx <= lo) continue;
        const span = curIdx - lo;
        const tgt = rnd() < 0.55 ? lo + ((rnd() * Math.min(4, span)) | 0) : lo + ((rnd() * span) | 0);
        for (let q = curIdx - 1; q >= tgt; q--) { candList[q + 1] = candList[q]; pos[candList[q + 1]] = q + 1; }
        candList[tgt] = u; pos[u] = tgt;
      }
    }
    const dec = decodeOrder(candList, false);
    totalScheds++;
    let cmk = dec.mk, cs = dec.st, cord = candList;
    if (cmk <= curMk + 3 && totalScheds + 2 <= budget) {
      const fb = applyFbiBounded(cs, cmk, 2, budget - totalScheds, null);
      totalScheds += fb.extra;
      if (fb.mk <= cmk) { cmk = fb.mk; cs = fb.starts; cord = fb.order; }
    }
    if (cmk < bestMk) {
      bestMk = cmk; bestStarts = cs; bestOrder = cord; bestAt = totalScheds;
      curMk = cmk; curS = cs; curList = [...cord]; stale = 0;
    } else if (cmk < curMk || (cmk === curMk && rnd() < 0.45)) {
      curMk = cmk; curS = cs; curList = [...cord];
    }
  }

  const idOrder = bestOrder.map(i => acts[i].id);
  const res: any = airl(project, idOrder);
  if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'airl replay failed' };
  const aud: any = auditSchedule(project, res);
  if (!aud.ok) {
    return {
      ok: false,
      engine: 'rcpsp-rl',
      verified: false,
      error: aud.problems[0] || 'schedule failed auditSchedule',
      problems: aud.problems,
    };
  }
  const start: Record<string, number> = {}, finish: Record<string, number> = {};
  for (const a of acts) { start[a.id] = res.S[a.id]; finish[a.id] = res.F[a.id]; }
  return {
    ok: true,
    engine: 'rcpsp-rl',
    reason: 'JS GRPO + DAPO + bottleneck hill-climbing solver (wasm fallback)',
    verified: true,
    makespan: res.makespan,
    lowerBound: rcLb,
    cpm: cpm.makespan,
    provenOptimal: res.makespan === rcLb,
    schedules: totalScheds,
    schedulesToBest: bestAt,
    features: { n: m + 2, k, disjunctive: false },
    order: idOrder,
    start,
    finish,
  };
}
