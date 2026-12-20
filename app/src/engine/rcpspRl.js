import { mulberry32, solveCPM, airl, auditSchedule } from './engine.js';

const FEAT_DIM = 14;
const HIDDEN_DIM = 24;

function randNormal(rnd) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += rnd();
  return s - 6;
}

function makePolicy(rnd) {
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

function clonePolicy(p) {
  return {
    w1: p.w1.map(r => r.slice()),
    b1: p.b1.slice(),
    w2: p.w2.slice(),
    b2: p.b2,
    wSkip: p.wSkip.slice(),
  };
}

function zeroGrads() {
  return {
    w1: Array.from({ length: FEAT_DIM }, () => new Float64Array(HIDDEN_DIM)),
    b1: new Float64Array(HIDDEN_DIM),
    w2: new Float64Array(HIDDEN_DIM),
    b2: 0,
    wSkip: new Float64Array(FEAT_DIM),
  };
}

function forwardOne(p, feat) {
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

function softmax(logits, temp) {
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

function logpAndGrad(p, feats, action, acc, coeff) {
  const k = feats.length;
  const logits = new Float64Array(k);
  const hiddens = new Array(k);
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

function makeAdam(lr) {
  const m = zeroGrads(), v = zeroGrads();
  let t = 0;
  return (p, g, nSteps) => {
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
    const step1 = (val, mv, vv, gr) => {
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

export function solveRcpspRlJs(project, opts = {}) {
  const cpm = solveCPM(project);
  if (!cpm || cpm.ok === false) return { ok: false, error: (cpm && cpm.error) || 'CPM failed' };
  const acts = project.activities || [];
  const resList = project.resources || [];
  const m = acts.length, k = resList.length;
  if (!m) return { ok: false, error: 'no activities' };
  const seed = Number.isInteger(opts.seed) ? (opts.seed >>> 0) : 12;
  const budget = Math.min(200000, Math.max(4, Math.round(+(opts.schedules ?? 400) || 400)));
  const idIdx = new Map(acts.map((a, i) => [a.id, i]));
  const resIdx = new Map(resList.map((r, i) => [r.id, i]));
  const cap = Int32Array.from(resList, r => Math.max(0, r.cap | 0));
  const dur = Int32Array.from(acts, a => Math.max(0, a.dur | 0));
  const req = new Int32Array(m * Math.max(1, k));
  const preds = Array.from({ length: m }, () => []);
  const succs = Array.from({ length: m }, () => []);
  for (let i = 0; i < m; i++) {
    for (const [rk, q] of Object.entries(acts[i].req || {})) {
      const r = resIdx.get(rk);
      if (r !== undefined) req[i * k + r] = Math.max(0, q | 0);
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
  const totalSucc = new Float64Array(m), rpw = new Float64Array(m);
  for (let i = 0; i < m; i++) {
    const seen = new Uint8Array(m);
    const st = [...succs[i]];
    let cnt = 0, pw = dur[i];
    while (st.length) {
      const v = st.pop();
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
  const staticFeats = acts.map((a, i) => {
    let meanReq = 0, wReq = 0;
    if (k > 0) {
      for (let r = 0; r < k; r++) {
        const ratio = cap[r] > 0 ? req[i * k + r] / cap[r] : 0;
        meanReq += ratio;
        wReq += ratio * scarcity[r];
      }
      meanReq /= k;
    }
    const es = cpm.ES[a.id] ?? 0, ls = cpm.LS[a.id] ?? 0, lf = cpm.LF[a.id] ?? cpLb, tf = Math.max(0, cpm.TF[a.id] ?? 0);
    return Float64Array.of(dur[i] / maxDur, es / cpLb, ls / cpLb, lf / cpLb, Math.min(1, tf / cpLb), totalSucc[i] / maxSucc, succs[i].length / maxDsucc, rpw[i] / maxRpw, meanReq, wReq);
  });
  let sumDur = 2;
  for (let i = 0; i < m; i++) sumDur += dur[i];
  const avail = new Int32Array(sumDur * Math.max(1, k));
  const earliestStart = (u, starts) => {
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
  const decodeOrder = (order, back) => {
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
  const topoSortByRank = (ranks, reverse) => {
    const rem = Int32Array.from({ length: m }, (_, i) => (reverse ? succs[i].length : preds[i].length));
    const done = new Uint8Array(m);
    const out = [];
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
  const applyFbi = (starts, rawMk) => {
    let bestS = starts, bestMk = rawMk, extra = 0;
    const idx = Array.from({ length: m }, (_, i) => i);
    const ranks = new Int32Array(m);
    let bestOrder = topoSortByRank(starts, false);
    for (let it = 0; it < 2; it++) {
      idx.sort((a, b) => (bestS[b] + dur[b]) - (bestS[a] + dur[a]));
      idx.forEach((u, p) => { ranks[u] = p; });
      const bOrd = topoSortByRank(ranks, true);
      const bRes = decodeOrder(bOrd, true);
      extra++;
      const rStart = Int32Array.from({ length: m }, (_, i) => bRes.mk - bRes.st[i] - dur[i]);
      idx.sort((a, b) => rStart[a] - rStart[b]);
      idx.forEach((u, p) => { ranks[u] = p; });
      const fOrd = topoSortByRank(ranks, false);
      const fRes = decodeOrder(fOrd, false);
      extra++;
      if (fRes.mk < bestMk) { bestMk = fRes.mk; bestS = fRes.st; bestOrder = fOrd; } else break;
    }
    return { starts: bestS, mk: bestMk, order: bestOrder, extra };
  };
  const rnd = mulberry32(seed);
  const policy = makePolicy(rnd);
  const refPolicy = clonePolicy(policy);
  const adamStep = makeAdam(0.005);
  const rollout = (temp, greedy) => {
    for (let t = 0; t < sumDur; t++) for (let r = 0; r < k; r++) avail[t * k + r] = cap[r];
    const starts = new Int32Array(m), done = new Uint8Array(m);
    const rem = Int32Array.from({ length: m }, (_, i) => preds[i].length);
    let curMk = 0;
    const stepsFeats = [], actions = [], oldLogps = [], rawOrder = [];
    for (let step = 0; step < m; step++) {
      const elig = [];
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
    const fbi = applyFbi(starts, curMk);
    return { stepsFeats, actions, oldLogps, rawMk: curMk, fbiMk: fbi.mk, fbiStarts: fbi.starts, order: fbi.mk < curMk ? fbi.order : rawOrder, used: 1 + fbi.extra };
  };
  const lftRanks = Float64Array.from({ length: m }, (_, i) => ((cpm.LF[acts[i].id] ?? cpLb) * 1e6) + ((cpm.ES[acts[i].id] ?? 0) * 1e3) + i);
  const lftOrder = topoSortByRank(lftRanks, false);
  const lftRes = decodeOrder(lftOrder, false);
  let totalScheds = 1, bestAt = 1;
  let bestMk = lftRes.mk, bestOrder = lftOrder;
  if (totalScheds < budget && bestMk > rcLb) {
    const g0 = rollout(1.0, true);
    totalScheds += g0.used;
    if (g0.fbiMk < bestMk) { bestMk = g0.fbiMk; bestOrder = g0.order; bestAt = totalScheds; }
  }
  const groupSize = m <= 80 ? 8 : 6, maxUpdates = m <= 80 ? 18 : 12;
  for (let upd = 0; upd < maxUpdates && totalScheds < budget && bestMk > rcLb; upd++) {
    const temp = Math.max(0.35, 1.2 - 0.8 * (upd / Math.max(1, maxUpdates - 1)));
    const group = [], rewards = [];
    for (let g = 0; g < groupSize && totalScheds < budget; g++) {
      const tr = rollout(temp, false);
      totalScheds += tr.used;
      rewards.push(-tr.fbiMk - 0.1 * tr.rawMk);
      group.push(tr);
      if (tr.fbiMk < bestMk) { bestMk = tr.fbiMk; bestOrder = tr.order; bestAt = totalScheds; }
    }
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
    if (totalScheds < budget && bestMk > rcLb) {
      const gt = rollout(1.0, true);
      totalScheds += gt.used;
      if (gt.fbiMk < bestMk) { bestMk = gt.fbiMk; bestOrder = gt.order; bestAt = totalScheds; }
    }
  }
  const idOrder = bestOrder.map(i => acts[i].id);
  const res = airl(project, idOrder);
  if (!res || !res.ok) return { ok: false, error: (res && res.error) || 'airl replay failed' };
  const aud = auditSchedule(project, res);
  if (!aud.ok) {
    return {
      ok: false,
      engine: 'rcpsp-rl',
      verified: false,
      error: aud.problems[0] || 'schedule failed auditSchedule',
      problems: aud.problems,
    };
  }
  const start = {}, finish = {};
  for (const a of acts) { start[a.id] = res.S[a.id]; finish[a.id] = res.F[a.id]; }
  return {
    ok: true,
    engine: 'rcpsp-rl',
    reason: 'JS GRPO + DAPO + FBI policy solver (wasm fallback)',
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
