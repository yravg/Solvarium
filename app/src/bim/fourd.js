// IFC / BIM 3D step 6 (boards BM06, BM07, BM19; matrix BIM-050, BIM-052, BIM-054, BIM-060, BIM-183, BIM-184): 4D on the model, pure.
// The state of an element is the state of its linked activity on the day, from the CPM dates exactly as the IFC tab's fourD
// (workspace/logic/ifcBind.js stateAt): done at its finish, in progress between start and finish, a milestone done on its day.
//   statesAt(project, cpm, byId, day) -> { states: Map elementId -> state, counts: { done, progress, notstarted, unlinked } }
//   overlayAt(project, cpm, startIso, day) -> { week, month, pct }  the Schedule Viewer line (planned % complete, duration weighted)
import { stateAt } from '../workspace/logic/ifcBind.js';

export const STATES = ['done', 'progress', 'notstarted', 'unlinked'];

/** byId = links.js linksOf(...).byId; elementIds = every element of the model (the unlinked ones are counted) */
export function statesAt(project, cpm, byId, day, elementIds) {
  const acts = new Map(((project && project.activities) || []).map(a => [a.id, a])), states = new Map();
  const counts = { done: 0, progress: 0, notstarted: 0, unlinked: 0 };
  for (const id of elementIds || []) {
    const a = byId && byId.get(id) ? acts.get(byId.get(id)) : null;
    if (!a) { counts.unlinked++; continue; }
    const st = stateAt(a, cpm, day);
    states.set(id, st); counts[st]++;
  }
  return { states, counts };
}

export function overlayAt(project, cpm, startIso, day) {
  const d = Math.max(0, day | 0);
  let month = Math.floor(d / 30) + 1;
  const b = Date.parse(startIso + 'T00:00:00Z');
  if (!Number.isNaN(b)) { const s = new Date(b), t = new Date(b + d * 86400000); month = (t.getUTCFullYear() - s.getUTCFullYear()) * 12 + t.getUTCMonth() - s.getUTCMonth() + 1; }
  let w = 0, got = 0;
  for (const a of (project && project.activities) || []) {
    if (!cpm || !cpm.S || cpm.S[a.id] == null || !(a.dur > 0)) continue;
    const s = cpm.S[a.id], f = cpm.F[a.id] == null ? s + a.dur : cpm.F[a.id];
    w += a.dur; got += a.dur * Math.min(1, Math.max(0, (d - s) / Math.max(1, f - s)));
  }
  return { week: Math.floor(d / 7) + 1, month, pct: w ? Math.round(got / w * 1000) / 10 : 0 };
}
