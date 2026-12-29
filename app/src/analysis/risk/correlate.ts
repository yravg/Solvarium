// Rank correlation groups (F31). Uncertainties that share a cause (all marine work, one crew)
// move together: a one-factor Gaussian copula per group, with the Pearson factor chosen so the
// Spearman rank correlation between any two members equals the group's target ρs.
import { normal, normCdf } from './sample.ts';
import { wasmCheckMatrix, wasmSpearman } from '../../engine/analysisWasmBridge.ts';

export interface CorrGroup {
  id?: string;
  name?: string;
  acts?: string[];
  rho?: number | string;
}

export interface CorrGroupLoading {
  g: number;
  w: number;
}

export interface RiskBranchStep {
  name?: string;
  o: number | string;
  ml: number | string;
  p: number | string;
}

export interface RiskBranch {
  id?: string;
  name?: string;
  prob?: number | string;
  after?: string;
  o?: number | string;
  ml?: number | string;
  p?: number | string;
  steps?: RiskBranchStep[];
  rejoin?: string;
}

export interface GroupConflict {
  a: string;
  b: string;
  groups: [string | undefined, string | undefined];
  values: [number, number];
}

export interface GroupMatrixResult {
  ids: string[];
  rho: number[][];
  conflicts: GroupConflict[];
}

export interface MatrixSuggestion {
  rho: number[][];
  changes: Array<{ a: string; b: string; from: number; to: number }>;
}

export interface CheckMatrixResult extends GroupMatrixResult {
  ok: boolean;
  minEig: number;
  suggestion: MatrixSuggestion | null;
}

// Spearman ρs → Pearson r of the underlying normals: r = 2·sin(π·ρs / 6).
export const pearsonFor = (rhoS: number): number => 2 * Math.sin(Math.PI * Math.max(-1, Math.min(1, rhoS)) / 6);

// groups: [{ id, name, acts: [actId], rho }] → Map actId → { g: index, w: ±sqrt(|r|) } (first group wins).
// A negative ρs alternates the loading sign between members, so a two-member group gets exactly ρs.
// ponytail: in a negative group of 3+ members, same-sign pairs move together (+|ρs|); only opposite-sign
// pairs get ρs. A full correlation matrix (Iman-Conover) would lift that if planners need it.
export function groupIndex(groups: CorrGroup[] | null | undefined): Map<string, CorrGroupLoading> {
  const m = new Map<string, CorrGroupLoading>();
  (groups || []).forEach((g, gi) => {
    const r = pearsonFor(+(g.rho as number) || 0);
    if (!r) return;
    let k = 0;
    for (const id of g.acts || []) if (!m.has(id)) m.set(id, { g: gi, w: (r < 0 && k++ % 2 ? -1 : 1) * Math.sqrt(Math.abs(r)) });
  });
  return m;
}

// Uniform draws for one iteration. ids: modelled activity ids, idx: groupIndex(), nGroups: group count.
// Uncorrelated activities take a plain uniform so results without groups match an independent sampler.
export function drawUniforms(rng: () => number, ids: string[], idx: Map<string, CorrGroupLoading>, nGroups: number): Float64Array {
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

function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i): [number, number] => [v, i]).sort((a, b) => a[0] - b[0]);
  const r: number[] = new Array(xs.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1; // ties take the mean rank
    i = j + 1;
  }
  return r;
}

// Spearman rank correlation of two equal-length arrays.
export function spearman(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const wasmVal = wasmSpearman(a, b);
  if (wasmVal !== null) return wasmVal;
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
//   'risk-branch' { id, name, prob (0 < p ≤ 1), after (actId), o, ml, p (wd, O ≤ ML ≤ P), steps?: [{ name, o, ml, p }], rejoin?: actId }
// Neither ever touches the deterministic schedule: branches exist only inside simulation iterations.
export const GROUP_KIND = 'corr-group', BRANCH_KIND = 'risk-branch';
export function checkGroup(g: CorrGroup, actIds?: Set<string> | null): string | null {
  if (!g.name || !String(g.name).trim()) return 'group name is empty';
  if (!Array.isArray(g.acts) || new Set(g.acts).size < 2) return `${g.name}: add at least two activities`;
  const bad = actIds ? g.acts.filter(a => !actIds.has(a)) : [];
  if (bad.length) return `${g.name}: unknown activity ${bad.join(', ')}`;
  if (g.rho === '' || g.rho == null || !(+g.rho >= -1 && +g.rho <= 1)) return `${g.name}: strength must be between −1.00 and +1.00`;
  return null;
}
export function checkBranch(b: RiskBranch, actIds?: Set<string> | null): string | null {
  if (!b.name || !String(b.name).trim()) return 'branch name is empty';
  if (!(+(b.prob as number) > 0 && +(b.prob as number) <= 1)) return `${b.name}: probability must be above 0 % and at most 100 %`;
  if (!b.after || (actIds && !actIds.has(b.after))) return `${b.name}: pick the activity the branch follows`;
  if (!(+(b.o as number) >= 0 && +(b.o as number) <= +(b.ml as number) && +(b.ml as number) <= +(b.p as number))) return `${b.name}: duration needs 0 ≤ O ≤ ML ≤ P`;
  const st = (b.steps || []).find(s => !(+s.o >= 0 && +s.o <= +s.ml && +s.ml <= +s.p));
  if (st) return `${b.name}: step ${st.name || ''} needs 0 ≤ O ≤ ML ≤ P`;
  if (b.rejoin && actIds && !actIds.has(b.rejoin)) return `${b.name}: unknown tie-back activity ${b.rejoin}`;
  return null;
}
export function riskModelStore(store: any, cid: string | number): any {
  const rows = (kind: string): any[] => { try { return store.loadRecords(cid, kind); } catch { return []; } };
  const put = <T>(kind: string, check: (x: T, actIds?: Set<string> | null) => string | null, fix: (x: T) => unknown) =>
    (x: T, actIds?: Set<string> | null): { error: string } | { row: any } => { const e = check(x, actIds); return e ? { error: e } : { row: store.saveRecord(cid, kind, fix(x), { carry: true }) }; };
  return {
    groups: () => rows(GROUP_KIND),
    saveGroup: put<CorrGroup>(GROUP_KIND, checkGroup, g => ({ ...g, name: String(g.name).trim(), acts: [...new Set(g.acts)], rho: +(g.rho as number) })),
    deleteGroup: (id: string) => store.deleteRecord(cid, GROUP_KIND, id),
    branches: () => rows(BRANCH_KIND),
    saveBranch: put<RiskBranch>(BRANCH_KIND, checkBranch, b => ({ ...b, name: String(b.name).trim(), prob: +(b.prob as number), o: +(b.o as number), ml: +(b.ml as number), p: +(b.p as number), ...(b.steps ? { steps: b.steps.map(s => ({ name: String(s.name || '').trim(), o: +s.o, ml: +s.ml, p: +s.p })) } : {}) })),
    deleteBranch: (id: string) => store.deleteRecord(cid, BRANCH_KIND, id),
  };
}

// ---------------------------------------------------------------- matrix consistency (F31)
// Groups imply a pairwise matrix over their members. It cannot be simulated when one pair gets two different
// strengths from two groups, or when the strengths contradict each other (A~B and B~C strongly positive, A~C
// strongly negative): the implied normal-copula matrix is then not positive semi-definite.
export const spearmanFor = (r: number): number => 6 / Math.PI * Math.asin(Math.max(-1, Math.min(1, r / 2)));

// Symmetric eigen-decomposition (cyclic Jacobi). Small n only: members of correlation groups.
export function eigSym(A: number[][]): { values: number[]; vectors: number[][] } {
  const n = A.length, a = A.map(r => r.slice()), V = a.map((_, i) => a.map((__, j) => +(i === j)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] * a[i][j];
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-15) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - s * y; V[k][q] = s * x + c * y; }
    }
  }
  return { values: a.map((r, i) => r[i]), vectors: V };
}

// groups → { ids, rho (Spearman, 0 = unrelated), conflicts: [{ a, b, groups: [id, id], values: [ρ, ρ] }] }
export function groupMatrix(groups: CorrGroup[] | null | undefined): GroupMatrixResult {
  const ids = [...new Set((groups || []).flatMap(g => g.acts || []))], at = new Map(ids.map((id, i) => [id, i]));
  const rho = ids.map((_, i) => ids.map((__, j) => +(i === j))), from: Record<string, { id: string | undefined; v: number }> = {}, conflicts: GroupConflict[] = [];
  for (const g of groups || []) {
    const m = [...new Set(g.acts || [])];
    for (let x = 0; x < m.length; x++) for (let y = x + 1; y < m.length; y++) {
      const i = at.get(m[x])!, j = at.get(m[y])!, k = i < j ? i + ':' + j : j + ':' + i, v = +(g.rho as number) || 0;
      if (from[k] && from[k].v !== v) conflicts.push({ a: m[x], b: m[y], groups: [from[k].id, g.id], values: [from[k].v, v] });
      else if (!from[k]) { from[k] = { id: g.id, v }; rho[i][j] = rho[j][i] = v; }
    }
  }
  return { ids, rho, conflicts };
}

// → { ok, conflicts, minEig, ids, rho, suggestion: null | { rho (valid Spearman matrix, 2 dp), changes: [{ a, b, from, to }] } }
// Suggestion: clip negative eigenvalues of the normal-copula matrix, rescale to a unit diagonal (Rebonato–Jäckel),
// convert back to Spearman. ponytail: one clip-and-rescale pass, not Higham's alternating projections; enough
// for a "nearest valid" hint on a handful of members, run Higham if planners need the true nearest matrix.
export function checkMatrix(groups: CorrGroup[] | null | undefined): CheckMatrixResult {
  const wasmRes = wasmCheckMatrix<CheckMatrixResult>(groups);
  if (wasmRes) return wasmRes;
  const { ids, rho, conflicts } = groupMatrix(groups);
  const R = rho.map(r => r.map(pearsonFor)), n = ids.length;
  const { values, vectors } = n ? eigSym(R) : { values: [], vectors: [] };
  const minEig = n ? Math.min(...values) : 1;
  let suggestion: MatrixSuggestion | null = null;
  if (minEig < -1e-9) {
    const lam = values.map(v => Math.max(v, 0.01));
    const B = ids.map((_, i) => ids.map((__, j) => { let s = 0; for (let k = 0; k < n; k++) s += vectors[i][k] * lam[k] * vectors[j][k]; return s; }));
    const S = B.map((r, i) => r.map((v, j) => (i === j ? 1 : Math.trunc(spearmanFor(v / Math.sqrt(B[i][i] * B[j][j])) * 100) / 100)));
    const changes: Array<{ a: string; b: string; from: number; to: number }> = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(S[i][j] - rho[i][j]) >= 0.005) changes.push({ a: ids[i], b: ids[j], from: rho[i][j], to: S[i][j] });
    suggestion = { rho: S, changes };
  }
  return { ok: !conflicts.length && minEig >= -1e-9, conflicts, minEig, ids, rho, suggestion };
}
