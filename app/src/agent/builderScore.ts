// SKA S5 / SKA-020: the builder accuracy scorer. Pure: it takes a reference
// schedule and a generated one (each { spec, project }, in the builder's own
// spec shape) and scores the generated one 0..100 against the reference across
// six parts, returning the parts too:
//   phases    required WBS phases present           (weight 20)
//   count     activity count within a band          (weight 15)
//   openEnds  one start, one finish, no orphan link (weight 15)
//   cpm       CPM makespan within 15 %              (weight 20)
//   sequences key (before) pairs in the right order  (weight 15)
//   dcma      no NEW DCMA FAIL vs the reference      (weight 15)
// The engine (solveCPM) and the DCMA suite are pure, so no model and no I/O.
import * as E from '../engine/engine.js';
import { runHealth, dcmaSummary } from './dcma.js';

export type BuilderScorePartKey = 'phases' | 'count' | 'openEnds' | 'cpm' | 'sequences' | 'dcma';

export interface BuilderPredRef {
  id: string;
}

export interface BuilderActivityLike {
  id: string;
  preds?: ReadonlyArray<string | BuilderPredRef> | null;
  wbs?: string | number | null;
}

export interface BuilderProjectLike {
  activities: ReadonlyArray<BuilderActivityLike>;
  [key: string]: unknown;
}

export interface BuilderSpecLike {
  wbs?: ReadonlyArray<string>;
  activities?: ReadonlyArray<{ wbs?: string | number | null; [key: string]: unknown }>;
  sequences?: ReadonlyArray<readonly [beforeId: string, afterId: string]>;
  [key: string]: unknown;
}

export interface BuilderTarget {
  spec: BuilderSpecLike;
  project: BuilderProjectLike;
}

export interface BuilderScoreStats {
  phases: number;
  count: number;
  makespan: number | undefined;
  dcmaFails: number;
}

export interface BuilderScoreResult {
  score: number;
  parts: Record<BuilderScorePartKey, number>;
  ref: BuilderScoreStats;
  got: BuilderScoreStats;
}

interface CpmResultLike {
  ok: boolean;
  makespan?: number;
  S?: Record<string, number>;
}

const WEIGHTS: Record<BuilderScorePartKey, number> = { phases: 20, count: 15, openEnds: 15, cpm: 20, sequences: 15, dcma: 15 };
const BAND = 0.25;        // activity count within +/- 25 % of the reference is a full mark
const CPM_TOL = 0.15;     // CPM makespan within 15 % is a full mark
const round = (x: number): number => Math.round(x * 1000) / 1000;
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** activities with no predecessor, excluding the single first (start) activity, plus those with no successor excluding the single last. */
export function openEndCount(project: BuilderProjectLike): number {
  const acts = project.activities;
  const hasSucc = new Set<string>(acts.flatMap(a => (a.preds || []).map(p => (typeof p === 'object' ? p.id : p))));
  const starts = acts.filter(a => !(a.preds || []).length).length;
  const ends = acts.filter(a => !hasSucc.has(a.id)).length;
  return Math.max(0, starts - 1) + Math.max(0, ends - 1);
}

const specPhases = (spec: BuilderSpecLike): Set<string> => {
  const s = new Set<string>(spec.wbs || []);
  for (const a of spec.activities || []) if (a.wbs) s.add(String(a.wbs));
  return s;
};

/** CPM of a built project; { ok:false } never throws. */
const cpmOf = (project: BuilderProjectLike): CpmResultLike => { try { return E.solveCPM(project) as CpmResultLike; } catch { return { ok: false }; } };
const dcmaFails = (project: BuilderProjectLike): number => { try { return (dcmaSummary(runHealth(project, cpmOf(project))) as { fail: number }).fail; } catch { return Infinity; } };

/**
 * scoreBuild(reference, got) → { score, parts: { phases, count, openEnds, cpm, sequences, dcma } }
 * reference and got are each { spec, project } as checkSpec / generate produce.
 * reference.spec.sequences = [[beforeId, afterId], ...] key orderings to respect.
 */
export function scoreBuild(reference: BuilderTarget, got: BuilderTarget): BuilderScoreResult {
  const rSpec = reference.spec, gSpec = got.spec;
  const reqPhases = (rSpec.wbs && rSpec.wbs.length ? rSpec.wbs : [...specPhases(rSpec)]);
  const gPhases = specPhases(gSpec);
  const phases = reqPhases.length ? round(reqPhases.filter(p => gPhases.has(p)).length / reqPhases.length) : 1;

  const rc = (rSpec.activities || []).length, gc = (gSpec.activities || []).length;
  const ratio = rc ? Math.abs(gc - rc) / rc : 0;
  const count = round(ratio <= BAND ? 1 : clamp01(1 - (ratio - BAND) / 0.5));

  const openEnds = openEndCount(got.project) === 0 ? 1 : 0;

  const rc1 = cpmOf(reference.project), gc1 = cpmOf(got.project);
  let cpm: number;
  if (!rc1.ok || !gc1.ok || !(rc1.makespan && rc1.makespan > 0) || gc1.makespan == null) cpm = 0;
  else { const cr = Math.abs(gc1.makespan - rc1.makespan) / rc1.makespan; cpm = round(cr <= CPM_TOL ? 1 : clamp01(1 - (cr - CPM_TOL) / CPM_TOL)); }

  const seq = rSpec.sequences || [];
  let sequences = 1;
  if (seq.length) {
    const inOrder = seq.filter(([a, b]) => Number.isFinite(gc1.S?.[a]) && Number.isFinite(gc1.S?.[b]) && gc1.S![a] < gc1.S![b]).length;
    sequences = round(inOrder / seq.length);
  }

  const rfails = rc1.ok ? dcmaFails(reference.project) : 0;
  const gfails = gc1.ok ? dcmaFails(got.project) : Infinity;
  const dcma = gfails <= rfails ? 1 : 0;

  const parts: Record<BuilderScorePartKey, number> = { phases, count, openEnds, cpm, sequences, dcma };
  const score = Math.round((Object.keys(WEIGHTS) as BuilderScorePartKey[]).reduce((s, k) => s + WEIGHTS[k] * parts[k], 0));
  return { score, parts, ref: { phases: reqPhases.length, count: rc, makespan: rc1.makespan, dcmaFails: rfails }, got: { phases: gPhases.size, count: gc, makespan: gc1.makespan, dcmaFails: gfails } };
}

export { WEIGHTS };
