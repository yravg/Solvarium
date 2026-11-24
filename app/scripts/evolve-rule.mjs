// Learning-models step 2 (docs/roadmap/learning-models.md): evolve a priority rule offline on PSPLIB j30 + j60 and gate it on a frozen holdout.
// The rule is a weighted sum of per-activity features (smaller key goes first); it only produces an ORDER, which replays through plain airl().
//   node scripts/evolve-rule.mjs                 evolve (seed 12), score, write bench/evolved-rule.json
//   node scripts/evolve-rule.mjs --gens 300 --seed 7 --sample 120
//   node scripts/evolve-rule.mjs --check         re-score the stored weights on the holdout only (no evolution)
// Gate (roadmap step 2): holdout mean makespan at least 1 % below the best single rule of RULES (chosen on train), exact two-sided
// sign test p < 0.05, every plan feasible. Fitness uses train instances only: the holdout is never read while evolving.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';

const UP = new URL('../public/uploads/', import.meta.url);
const BOUNDS = new URL('../../docs/references/psplib-bounds.json', import.meta.url);
const OUT = new URL('../bench/evolved-rule.json', import.meta.url);
export const RULES = ['LST', 'LFT', 'SLK', 'ES', 'MTS'];
export const FEATURES = ['LST', 'LFT', 'TF', 'ES', 'negTransSucc', 'dur', 'work', 'nSucc'];
export const HOLDOUT_SHARE = 0.25; // frozen: an instance is holdout when the first byte of sha1(id) < 64
export const isHoldout = (id) => createHash('sha1').update(id).digest()[0] < 256 * HOLDOUT_SHARE;

/** Per-activity feature rows, each column scaled by its own instance maximum so weights transfer between sizes. */
export function featuresOf(project) {
  const cpm = E.solveCPM(project), acts = project.activities, cap = Object.fromEntries(project.resources.map(r => [r.id, r.cap || 1]));
  const succ = {}; for (const a of acts) succ[a.id] = [];
  for (const a of acts) for (const p of a.preds) if (succ[p.id]) succ[p.id].push(a.id);
  const trans = {};
  for (const a of acts) { const seen = new Set(), st = [a.id]; while (st.length) for (const s of succ[st.pop()]) if (!seen.has(s)) { seen.add(s); st.push(s); } trans[a.id] = seen.size; }
  const raw = acts.map(a => [cpm.LS[a.id], cpm.LF[a.id], cpm.TF[a.id], cpm.ES[a.id], -trans[a.id], a.dur,
    Object.entries(a.req || {}).reduce((s, [r, q]) => s + q / (cap[r] || 1), 0) * a.dur, succ[a.id].length]);
  const mx = FEATURES.map((_, j) => Math.max(1e-9, ...raw.map(r => Math.abs(r[j]))));
  return { ids: acts.map(a => a.id), rows: raw.map(r => r.map((v, j) => v / mx[j])), ls: acts.map(a => cpm.LS[a.id]) };
}

export function orderOf(F, w) {
  const k = F.rows.map((r, i) => ({ id: F.ids[i], k: r.reduce((s, v, j) => s + w[j] * v, 0), t: F.ls[i] }));
  k.sort((a, b) => a.k - b.k || a.t - b.t || (a.id > b.id ? 1 : -1));
  return k.map(x => x.id);
}

export function loadInstances() {
  const bounds = JSON.parse(readFileSync(BOUNDS, 'utf8')), out = [];
  for (const set of ['j30', 'j60']) {
    const dir = new URL(`${set}.sm/`, UP);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).filter(f => /^j\d+_\d+\.sm$/.test(f)).sort()) {
      const id = f.replace('.sm', ''), text = readFileSync(new URL(f, dir), 'utf8'), p = E.buildFromSMText(text, id);
      out.push({ id, set, p, F: featuresOf(p), bk: bounds[id]?.ub ?? null, hold: isHoldout(id), text });
    }
  }
  return out;
}

const run = (inst, order) => { const r = E.airl(inst.p, order); return r.ok && !(r.overloads || []).length ? r.makespan : Infinity; };
const rule = (inst, name) => run(inst, E.makeOrder(inst.p, name));
const dev = (ms, inst) => (ms - inst.bk) / inst.bk * 100;
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);

/** Exact two-sided binomial sign test (ties dropped). */
export function signTest(wins, losses) {
  const n = wins + losses; if (!n) return 1;
  const k = Math.min(wins, losses); let c = 1, cum = 0;
  for (let i = 0; i <= k; i++) { cum += c; c = c * (n - i) / (i + 1); }
  return Math.min(1, 2 * cum / 2 ** n);
}

function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-12)) * Math.cos(2 * Math.PI * r());

/** (1+lambda) evolution strategy with the 1/5-style step rule; starts from the plain LST rule so it can only improve on it. */
export function evolve(train, { seed = 12, gens = 200, lambda = 8, sample = 120 } = {}) {
  const r = mulberry(seed), step = Math.max(1, Math.floor(train.length / sample)), pick = train.filter((_, i) => i % step === 0).slice(0, sample);
  const fit = (w) => mean(pick.map(i => dev(run(i, orderOf(i.F, w)), i)));
  let best = FEATURES.map(f => (f === 'LST' ? 1 : 0)), bf = fit(best), sigma = 0.3; const hist = [bf];
  for (let g = 0; g < gens; g++) {
    let improved = 0;
    for (let l = 0; l < lambda; l++) {
      const c = best.map(x => x + (r() < 0.5 ? sigma * gauss(r) : 0)), f = fit(c);
      if (f < bf - 1e-12) { best = c; bf = f; improved++; }
    }
    sigma = Math.max(0.01, Math.min(1, sigma * (improved ? 1.1 : 0.9))); hist.push(+bf.toFixed(4));
  }
  const norm = Math.max(...best.map(Math.abs)) || 1;
  return { weights: best.map(x => +(x / norm).toFixed(6)), history: hist.filter((_, i) => i % 20 === 0) };
}

export function score(set, w, baselineRule) {
  const base = set.map(i => rule(i, baselineRule)), ev = set.map(i => run(i, orderOf(i.F, w)));
  let wins = 0, losses = 0; ev.forEach((m, i) => { if (m < base[i]) wins++; else if (m > base[i]) losses++; });
  const mEv = mean(ev), mBase = mean(base), bk = set.map((i, k) => [i, k]).filter(([i]) => i.bk);
  return { n: set.length, baselineRule, baselineMean: +mBase.toFixed(3), evolvedMean: +mEv.toFixed(3), gainPct: +((mBase - mEv) / mBase * 100).toFixed(3), wins, losses, ties: set.length - wins - losses,
    p: signTest(wins, losses), infeasible: ev.filter(x => !Number.isFinite(x)).length,
    devBestKnownBaselinePct: +mean(bk.map(([i, k]) => dev(base[k], i))).toFixed(3), devBestKnownEvolvedPct: +mean(bk.map(([i, k]) => dev(ev[k], i))).toFixed(3) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? Number(process.argv[i + 1]) : d; };
  const seed = arg('seed', 12), gens = arg('gens', 200), sample = arg('sample', 120), check = process.argv.includes('--check');
  const all = loadInstances(), train = all.filter(i => !i.hold), hold = all.filter(i => i.hold);
  if (!all.length) { console.log('SKIP: no PSPLIB .sm files under public/uploads'); process.exit(0); }
  const dataHash = createHash('sha1').update(all.map(i => i.id + ':' + createHash('sha1').update(i.text).digest('hex')).join('|')).digest('hex').slice(0, 12);
  const trainMeans = RULES.map(n => [n, mean(train.map(i => rule(i, n)))]).sort((a, b) => a[1] - b[1]), baseRule = trainMeans[0][0]; // best single rule, chosen on TRAIN only
  const evo = check ? null : evolve(train, { seed, gens, sample }), weights = check ? JSON.parse(readFileSync(OUT, 'utf8')).weights : evo.weights;
  const tr = score(train, weights, baseRule), ho = score(hold, weights, baseRule), gate = ho.gainPct >= 1 && ho.p < 0.05 && ho.infeasible === 0;
  const rec = { updated: new Date().toISOString().slice(0, 10), seed, gens, sample, features: FEATURES, weights, baselineRule: baseRule, trainRuleMeans: Object.fromEntries(trainMeans.map(([n, m]) => [n, +m.toFixed(3)])),
    dataHash, split: { train: train.length, holdout: hold.length, rule: 'sha1(id)[0] < 64' }, train: tr, holdout: ho, gate: gate ? 'PASS' : 'FAIL', history: evo?.history };
  if (!check) writeFileSync(OUT, JSON.stringify(rec, null, 1) + '\n');
  console.log(JSON.stringify(rec, null, 1));
  console.log(`\nholdout: evolved ${ho.evolvedMean} vs ${baseRule} ${ho.baselineMean} (${ho.gainPct} %), W/L/T ${ho.wins}/${ho.losses}/${ho.ties}, p=${ho.p.toExponential(2)} -> gate ${rec.gate}`);
}
