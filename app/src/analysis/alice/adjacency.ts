// ALICE adjacency constraint (G8, docs/roadmap/alice-parity.md; Adjacency video 0:43-8:35): a group = elements, undirected links, starting points.
// An element may start only when it is a starting point or a linked neighbour is completed (OR precedence); ALICE picks the direction and where
// the fronts meet. Here every solution is a spanning forest rooted at the starting points: each other element gets one linked neighbour as its
// opener, written as soft FS links (run 'adj') from that neighbour's last operations to the element's first ones; AIRL scores each forest
// (seeded random forests, the balanced breadth-first one first) and the earliest finish wins. The engine is not changed.
// "Completed" = every operation of the neighbour element (the video's default without cross-element links; ASSUMED for all cases).
// Elements: a.alice.element, else a.wbs. Feasibility: ALICE checks only "starting points > 0"; we also require one start per connected part.
import { airl, makeOrder, mulberry32, findCycle } from '../../engine/engine.js';
import { wasmAliceCheckGroup, wasmAliceSpanningForest } from '../../engine/analysisWasmBridge.ts';

export interface AdjacencyPredLink {
  id: string;
  type: string;
  lag: number;
  soft?: boolean;
  run?: string;
}

export interface AdjacencyActivity {
  id: string;
  wbs?: string | null;
  alice?: { element?: string | null; [k: string]: unknown };
  preds: AdjacencyPredLink[];
  [k: string]: unknown;
}

export interface AdjacencyProject {
  activities: AdjacencyActivity[];
  [k: string]: unknown;
}

export interface AdjacencyGroup {
  name: string;
  elements?: string[];
  starts?: string[];
  links?: Array<[string, string]>;
}

export interface AdjacencyCheckResult {
  feasible: boolean;
  errors: string[];
}

export interface AdjacencySolveOptions {
  seed?: number;
  tries?: number;
}

export type AdjacencySolveResult =
  | {
      ok: true;
      project: AdjacencyProject;
      order: string[];
      finish: number;
      parents: Array<Record<string, string>>;
      tried: number;
      errors: string[];
    }
  | {
      ok: false;
      errors: string[];
      tried?: number;
    };

export function elementsOf(project: AdjacencyProject): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const a of project.activities) {
    const e = (a.alice && a.alice.element) || a.wbs;
    if (e == null) continue;
    if (!m.has(e)) m.set(e, []);
    m.get(e)!.push(a.id);
  }
  return m;
}

export function checkGroups(groups: AdjacencyGroup[]): AdjacencyCheckResult {
  const errors: string[] = [], owner = new Map<string, string>();
  for (const g of groups) for (const e of g.elements || []) owner.set(e, g.name);
  for (const g of groups) {
    const elems = [...new Set(g.elements || [])];
    const idxMap = new Map(elems.map((e, i) => [e, i]));
    const starts = (g.starts || []).filter((s) => idxMap.has(s));
    if (!starts.length) { errors.push(`${g.name}: infeasible, no starting point`); continue; }
    const eu: number[] = [], ev: number[] = [];
    for (const [a, b] of g.links || []) {
      const ia = idxMap.get(a), ib = idxMap.get(b);
      if (ia === undefined || ib === undefined) { errors.push(`${g.name}: link ${a}-${b} ${owner.has(a) && owner.has(b) ? 'across groups' : 'not in group'}`); continue; }
      eu.push(ia); ev.push(ib);
    }
    const wr = wasmAliceCheckGroup(elems.length, Uint32Array.from(starts.map((s) => idxMap.get(s)!)), Uint32Array.from(eu), Uint32Array.from(ev));
    if (wr) {
      if (wr.length) errors.push(`${g.name}: infeasible, ${Array.from(wr, (i) => elems[i]).join(', ')} cannot be reached from a starting point`);
      continue;
    }
    const adj = new Map<string, string[]>(elems.map((e) => [e, []]));
    for (let k = 0; k < eu.length; k++) { const a = elems[eu[k]], b = elems[ev[k]]; adj.get(a)!.push(b); adj.get(b)!.push(a); }
    const seen = new Set(starts), st = [...starts];
    while (st.length) for (const x of adj.get(st.pop()!)!) if (!seen.has(x)) { seen.add(x); st.push(x); }
    const cut = elems.filter((e) => !seen.has(e));
    if (cut.length) errors.push(`${g.name}: infeasible, ${cut.join(', ')} cannot be reached from a starting point`);
  }
  return { feasible: errors.length === 0, errors };
}

function forestWasm(g: AdjacencyGroup, useRandom: boolean, seedState: { a: number }): Record<string, string> | null {
  const elems = [...new Set(g.elements || [])];
  const idxMap = new Map(elems.map((e, i) => [e, i]));
  const starts: number[] = [];
  for (const s of g.starts || []) { const idx = idxMap.get(s); if (idx !== undefined) starts.push(idx); }
  const eu: number[] = [], ev: number[] = [];
  for (const [a, b] of g.links || []) {
    const ia = idxMap.get(a), ib = idxMap.get(b);
    if (ia !== undefined && ib !== undefined) { eu.push(ia); ev.push(ib); }
  }
  const wr = wasmAliceSpanningForest(elems.length, Uint32Array.from(starts), Uint32Array.from(eu), Uint32Array.from(ev), useRandom, seedState.a >>> 0);
  if (!wr) return null;
  seedState.a = wr[elems.length] >>> 0;
  const parent: Record<string, string> = {};
  for (let i = 0; i < elems.length; i++) if (wr[i] >= 0) parent[elems[i]] = elems[wr[i]];
  return parent;
}

function forest(g: AdjacencyGroup, rnd: (() => number) | null): Record<string, string> {
  const adj = new Map<string, string[]>((g.elements || []).map((e) => [e, []]));
  for (const [a, b] of g.links || []) { adj.get(a)!.push(b); adj.get(b)!.push(a); }
  const parent: Record<string, string> = {}, done = new Set(g.starts || []);
  let front = [...(g.starts || [])];
  if (!rnd) { // balanced: every front advances one element per round
    while (front.length) {
      const next: string[] = [];
      for (const u of front) for (const v of adj.get(u)!) if (!done.has(v)) { done.add(v); parent[v] = u; next.push(v); }
      front = next;
    }
    return parent;
  }
  const edges = (): Array<[string, string]> => [...done].flatMap((u) => adj.get(u)!.filter((v) => !done.has(v)).map((v): [string, string] => [u, v]));
  for (let es = edges(); es.length; es = edges()) { const [u, v] = es[Math.floor(rnd() * es.length)]; done.add(v); parent[v] = u; }
  return parent;
}

function withLinks(project: AdjacencyProject, _groups: AdjacencyGroup[], parents: Array<Record<string, string>>, els: Map<string, string[]>): AdjacencyProject {
  const acts = project.activities.map((a) => ({ ...a, preds: a.preds.filter((l) => l.run !== 'adj') }));
  const by = new Map(acts.map((a) => [a.id, a]));
  const inEl = (e: string): Set<string> => new Set(els.get(e) || []);
  const firsts = (e: string): string[] => { const s = inEl(e); return [...s].filter((id) => !by.get(id)!.preds.some((l) => s.has(l.id))); };
  const lasts = (e: string): string[] => { const s = inEl(e); return [...s].filter((id) => ![...s].some((o) => by.get(o)!.preds.some((l) => l.id === id))); };
  for (const parent of parents) for (const [v, u] of Object.entries(parent)) for (const to of firsts(v)) for (const from of lasts(u)) by.get(to)!.preds.push({ id: from, type: 'FS', lag: 0, soft: true, run: 'adj' });
  return { ...project, activities: acts };
}

/** groups -> { ok, project, order, finish, parents, tried, errors } ; the forest with the earliest levelled finish. */
export function solveAdjacency(project: AdjacencyProject, groups: AdjacencyGroup[], { seed = 1, tries = 60 }: AdjacencySolveOptions = {}): AdjacencySolveResult {
  const chk = checkGroups(groups);
  if (!chk.feasible) return { ok: false, errors: chk.errors };
  const els = elementsOf(project), rnd = mulberry32(seed), seedState = { a: seed >>> 0 };
  let best: { project: AdjacencyProject; order: string[]; finish: number; parents: Array<Record<string, string>> } | null = null, tried = 0;
  for (let k = 0; k < tries; k++) {
    let parents: Array<Record<string, string>> | null = [];
    for (const g of groups) {
      const fp = forestWasm(g, k > 0, seedState);
      if (!fp) { parents = null; break; }
      parents.push(fp);
    }
    if (!parents) parents = groups.map((g) => forest(g, k === 0 ? null : rnd));
    const p = withLinks(project, groups, parents, els);
    if (findCycle(p.activities)) continue; // a forest against the hard logic of the recipes
    const order = makeOrder(p, 'LST') as string[], res = airl(p, order) as { ok: boolean; makespanWd: number }; tried++;
    if (res.ok && (!best || res.makespanWd < best.finish)) best = { project: p, order, finish: res.makespanWd, parents };
  }
  return best ? { ok: true, ...best, tried, errors: [] } : { ok: false, errors: ['no forest fits the existing logic'], tried };
}
