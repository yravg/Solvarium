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
import { detachedSchedule } from './scheduleApi.ts';
import { runHealth, dcmaSummary } from './dcma.js';
import { requireAgentWasm, wasmAgentBuilderScore } from '../engine/agentWasmBridge.ts';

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

export function openEndCount(project: BuilderProjectLike): number {
  return requireAgentWasm('openEndCount', wasmAgentBuilderScore<number>({ fn: 'open_end_count', activities: project.activities }));
}

const cpmOf = (project: BuilderProjectLike): CpmResultLike => { try { return detachedSchedule.cpm(project) as CpmResultLike; } catch { return { ok: false }; } };
const dcmaFails = (project: BuilderProjectLike): number => { try { return (dcmaSummary(runHealth(project, cpmOf(project))) as { fail: number }).fail; } catch { return 999999; } };

export function scoreBuild(reference: BuilderTarget, got: BuilderTarget): BuilderScoreResult {
  const rc1 = cpmOf(reference.project), gc1 = cpmOf(got.project);
  const rfails = rc1.ok ? dcmaFails(reference.project) : 0;
  const gfails = gc1.ok ? dcmaFails(got.project) : 999999;
  const w = requireAgentWasm(
    'scoreBuild',
    wasmAgentBuilderScore<BuilderScoreResult>({
      fn: 'score_build',
      refSpec: reference.spec,
      gotSpec: got.spec,
      gotActs: got.project.activities,
      refCpm: { ok: Boolean(rc1.ok), makespan: rc1.makespan ?? null, S: rc1.S || {}, dcmaFails: rfails },
      gotCpm: { ok: Boolean(gc1.ok), makespan: gc1.makespan ?? null, S: gc1.S || {}, dcmaFails: gfails },
    }),
  );
  if (!gc1.ok && w.got) w.got.dcmaFails = Infinity;
  return w;
}

export { WEIGHTS };
