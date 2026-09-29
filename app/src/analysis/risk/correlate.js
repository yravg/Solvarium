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

// Correlation groups and conditional branches per Projects-store version (F31), both carried into the next
// saved version. Same shapes the simulation reads (cfg.groups / cfg.branches):
//   'corr-group'  { id, name, acts: [actId, ≥ 2], rho (−1 … +1, Spearman) }
//   'risk-branch' { id, name, prob (0 < p ≤ 1), after (actId), o, ml, p (wd, O ≤ ML ≤ P) }
// Neither ever touches the deterministic schedule: branches exist only inside simulation iterations.
export const GROUP_KIND = 'corr-group', BRANCH_KIND = 'risk-branch';
export function checkGroup(g, actIds) {
  if (!g.name || !String(g.name).trim()) return 'group name is empty';
  if (!Array.isArray(g.acts) || new Set(g.acts).size < 2) return `${g.name}: add at least two activities`;
  const bad = actIds ? g.acts.filter(a => !actIds.has(a)) : [];
  if (bad.length) return `${g.name}: unknown activity ${bad.join(', ')}`;
  if (g.rho === '' || g.rho == null || !(+g.rho >= -1 && +g.rho <= 1)) return `${g.name}: strength must be between −1.00 and +1.00`;
  return null;
}
export function checkBranch(b, actIds) {
  if (!b.name || !String(b.name).trim()) return 'branch name is empty';
  if (!(+b.prob > 0 && +b.prob <= 1)) return `${b.name}: probability must be above 0 % and at most 100 %`;
  if (!b.after || (actIds && !actIds.has(b.after))) return `${b.name}: pick the activity the branch follows`;
  if (!(+b.o >= 0 && +b.o <= +b.ml && +b.ml <= +b.p)) return `${b.name}: duration needs 0 ≤ O ≤ ML ≤ P`;
  return null;
}
export function riskModelStore(store, cid) {
  const rows = kind => { try { return store.loadRecords(cid, kind); } catch { return []; } };
  const put = (kind, check, fix) => (x, actIds) => { const e = check(x, actIds); return e ? { error: e } : { row: store.saveRecord(cid, kind, fix(x), { carry: true }) }; };
  return {
    groups: () => rows(GROUP_KIND),
    saveGroup: put(GROUP_KIND, checkGroup, g => ({ ...g, name: String(g.name).trim(), acts: [...new Set(g.acts)], rho: +g.rho })),
    deleteGroup: id => store.deleteRecord(cid, GROUP_KIND, id),
    branches: () => rows(BRANCH_KIND),
    saveBranch: put(BRANCH_KIND, checkBranch, b => ({ ...b, name: String(b.name).trim(), prob: +b.prob, o: +b.o, ml: +b.ml, p: +b.p })),
    deleteBranch: id => store.deleteRecord(cid, BRANCH_KIND, id),
  };
}
