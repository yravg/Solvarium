// ALICE "trickle down" (N6 / G4, docs/roadmap/alice-parity.md; ETH talk 38:45): with unlimited crews the levelled plan is the CPM plan; then each
// crew type is lowered to the fewest units that still finish by the target. Plain AIRL (LST order) per try, the engine stays untouched.
// Sweeps repeat until no cap moves, so at the result one unit fewer of any resource misses the target (AIRL is a heuristic, not monotone).
import { airl, makeOrder, solveCPM } from '../../engine/engine.js';

export interface MinCrewsActivity {
  req?: Record<string, number>;
}

export interface MinCrewsResource {
  id: string;
}

export interface MinCrewsProject {
  resources: MinCrewsResource[];
  activities: MinCrewsActivity[];
}

export interface MinCrewsOptions {
  target?: number;
}

export interface MinCrewsResult {
  ok: boolean;
  why?: string;
  target?: number;
  caps: Record<string, number>;
}

export function minCrews(project: MinCrewsProject, { target }: MinCrewsOptions = {}): MinCrewsResult {
  const cpm = solveCPM(project) as { ok: boolean; makespanWd: number };
  if (!cpm.ok) return { ok: false, why: 'cpm', target, caps: {} };
  const goal = target ?? cpm.makespanWd;
  if (goal < cpm.makespanWd) return { ok: false, why: 'before CPM finish ' + cpm.makespanWd, target: goal, caps: {} };
  const order = makeOrder(project, 'LST');
  const ids = project.resources.map((r) => r.id).sort();
  const floor: Record<string, number> = {}, caps: Record<string, number> = {};
  for (const id of ids) {
    let sum = 0, one = 0;
    for (const a of project.activities) { const u = (a.req && a.req[id]) || 0; sum += u; one = Math.max(one, u); }
    floor[id] = one; caps[id] = Math.max(one, sum);
  }
  const meets = (c: Record<string, number>): boolean => (airl(project, order, { capOverride: c }) as { makespanWd: number }).makespanWd <= goal;
  for (let moved = true; moved;) {
    moved = false;
    for (const id of ids) {
      for (let c = floor[id]; c < caps[id]; c++) if (meets({ ...caps, [id]: c })) { caps[id] = c; moved = true; break; }
    }
  }
  return { ok: true, target: goal, caps };
}
