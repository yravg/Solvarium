// Rank correlation groups (F31). Uncertainties that share a cause (all marine work, one crew)
// move together: a one-factor Gaussian copula per group, with the Pearson factor chosen so the
// Spearman rank correlation between any two members equals the group's target ρs.
import { normal, normCdf } from './sample.js';

// Spearman ρs → Pearson r of the underlying normals: r = 2·sin(π·ρs / 6).
export const pearsonFor = rhoS => 2 * Math.sin(Math.PI * Math.max(-1, Math.min(1, rhoS)) / 6);

// groups: [{ id, name, acts: [actId], rho }] → Map actId → { g: index, w: ±sqrt(|r|) } (first group wins).
// A negative ρs alternates the loading sign between members, so a two-member group gets exactly ρs.
// ponytail: in a negative group of 3+ members, same-sign pairs move together (+|ρs|); only opposite-sign
// pairs get ρs. A full correlation matrix (Iman-Conover) would lift that if planners need it.
export function groupIndex(groups) {
  const m = new Map();
  (groups || []).forEach((g, gi) => {
    const r = pearsonFor(+g.rho || 0);
    if (!r) return;
    let k = 0;
    for (const id of g.acts || []) if (!m.has(id)) m.set(id, { g: gi, w: (r < 0 && k++ % 2 ? -1 : 1) * Math.sqrt(Math.abs(r)) });
  });
  return m;
}

// Uniform draws for one iteration. ids: modelled activity ids, idx: groupIndex(), nGroups: group count.
// Uncorrelated activities take a plain uniform so results without groups match an independent sampler.
export function drawUniforms(rng, ids, idx, nGroups) {
  const common = new Float64Array(nGroups);
  for (let g = 0; g < nGroups; g++) common[g] = normal(rng);
  const out = new Float64Array(ids.length);
  for (let i = 0; i < ids.length; i++) {
    const c = idx.get(ids[i]);
    if (!c) { out[i] = rng(); continue; }
    out[i] = normCdf(c.w * common[c.g] + Math.sqrt(1 - c.w * c.w) * normal(rng));
  }
  return out;
}

function ranks(xs) {
  const idx = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; // ties take the mean rank
    i = j + 1;
  }
  return r;
}

// Spearman rank correlation of two equal-length arrays.
export function spearman(a, b) {
  const ra = ranks(Array.from(a)), rb = ranks(Array.from(b)), n = ra.length;
  if (n < 2) return 0;
  const ma = ra.reduce((s, v) => s + v, 0) / n, mb = rb.reduce((s, v) => s + v, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { const x = ra[i] - ma, y = rb[i] - mb; num += x * y; da += x * x; db += y * y; }
  return da && db ? num / Math.sqrt(da * db) : 0;
}
