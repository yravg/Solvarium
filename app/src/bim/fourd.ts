// IFC / BIM 3D step 6 (boards BM06, BM07, BM19; matrix BIM-050, BIM-052, BIM-054, BIM-060, BIM-183, BIM-184): 4D on the model, pure.
import { stateAt } from '../workspace/logic/ifcBind.js';

export const STATES = ['done', 'progress', 'notstarted', 'unlinked'] as const;
export type FourDState = (typeof STATES)[number];

export interface FourDCounts {
  done: number;
  progress: number;
  notstarted: number;
  unlinked: number;
}

export interface FourDActivity {
  id: string;
  dur?: number;
  [k: string]: unknown;
}

export interface FourDProject {
  activities?: FourDActivity[];
}

export interface FourDCpm {
  S?: Record<string, number>;
  F?: Record<string, number>;
}

export interface FourDOverlay {
  week: number;
  month: number;
  pct: number;
}

export function statesAt(
  project: FourDProject | null | undefined,
  cpm: FourDCpm | null | undefined,
  byId: Map<number, string> | null | undefined,
  day: number,
  elementIds: Iterable<number> | null | undefined,
): { states: Map<number, FourDState>; counts: FourDCounts } {
  const acts = new Map(((project && project.activities) || []).map((a) => [a.id, a]));
  const states = new Map<number, FourDState>();
  const counts: FourDCounts = { done: 0, progress: 0, notstarted: 0, unlinked: 0 };
  for (const id of elementIds || []) {
    const actId = byId && byId.get(id);
    const a = actId ? acts.get(actId) : null;
    if (!a) { counts.unlinked++; continue; }
    const st = stateAt(a, cpm, day) as FourDState;
    states.set(id, st);
    counts[st]++;
  }
  return { states, counts };
}

export function overlayAt(
  project: FourDProject | null | undefined,
  cpm: FourDCpm | null | undefined,
  startIso: string,
  day: number,
): FourDOverlay {
  const d = Math.max(0, day | 0);
  let month = Math.floor(d / 30) + 1;
  const b = Date.parse(startIso + 'T00:00:00Z');
  if (!Number.isNaN(b)) {
    const s = new Date(b), t = new Date(b + d * 86400000);
    month = (t.getUTCFullYear() - s.getUTCFullYear()) * 12 + t.getUTCMonth() - s.getUTCMonth() + 1;
  }
  let w = 0, got = 0;
  for (const a of (project && project.activities) || []) {
    if (!cpm || !cpm.S || cpm.S[a.id] == null || !((a.dur ?? 0) > 0)) continue;
    const dur = a.dur as number;
    const s = cpm.S[a.id], f = cpm.F && cpm.F[a.id] != null ? cpm.F[a.id] : s + dur;
    w += dur;
    got += dur * Math.min(1, Math.max(0, (d - s) / Math.max(1, f - s)));
  }
  return { week: Math.floor(d / 7) + 1, month, pct: w ? Math.round((got / w) * 1000) / 10 : 0 };
}
