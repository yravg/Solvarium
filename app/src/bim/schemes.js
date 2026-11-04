// Assignment and Baseline Schedule views (IFC / BIM 3D stage B2, boards BM06 / BM19; matrix BIM-186, BIM-051), pure. Both colour the
// model in the 3D view and give the legend groups with their element ids:
//   assignmentOf(byId, elementIds)                    -> assigned (linked to an activity) / not assigned
//   baselineOf(project, cpm, byId, day, elementIds)   -> ahead / on time / behind the baseline on the day, no baseline, not linked
// "Behind" compares the element's state from the current CPM dates (done, in progress, not started; ifcBind stateAt, the same
// rule as the 4D view) with its state from the activity's baseline dates (blStart / blFinish, day indices) on the same day.
import { stateAt } from '../workspace/logic/ifcBind.js';

export const ASSIGN_COLOURS = { assigned: '#16A34A', unassigned: '#EA580C' };
export const BASELINE_COLOURS = { ahead: '#2563EB', ontime: '#16A34A', behind: '#DC2626', nobaseline: '#A3A3A3', unlinked: '#E5E5E5' };
const RANK = { notstarted: 0, progress: 1, done: 2 };
const group = (order, colours, by) => order.map(k => ({ key: k, colour: colours[k], ids: by[k] || [] }));

export function assignmentOf(byId, elementIds) {
  const by = { assigned: [], unassigned: [] };
  for (const id of elementIds || []) by[byId && byId.get(id) ? 'assigned' : 'unassigned'].push(id);
  return group(['assigned', 'unassigned'], ASSIGN_COLOURS, by);
}

/** the groups in a fixed order; "no baseline" and "not linked" only when they hold elements */
export function baselineOf(project, cpm, byId, day, elementIds) {
  const acts = new Map(((project && project.activities) || []).map(a => [a.id, a])), by = {};
  const put = (k, id) => (by[k] || (by[k] = [])).push(id);
  for (const id of elementIds || []) {
    const a = byId && byId.get(id) ? acts.get(byId.get(id)) : null;
    if (!a) { put('unlinked', id); continue; }
    if (a.blStart == null && a.blFinish == null) { put('nobaseline', id); continue; }
    const bs = a.blStart != null ? a.blStart : a.blFinish, bf = a.blFinish != null ? a.blFinish : bs;
    const d = RANK[stateAt(a, cpm, day)] - RANK[stateAt(a, { S: { [a.id]: bs }, F: { [a.id]: bf } }, day)];
    put(d > 0 ? 'ahead' : d < 0 ? 'behind' : 'ontime', id);
  }
  return group(['ahead', 'ontime', 'behind', 'nobaseline', 'unlinked'], BASELINE_COLOURS, by).filter(g => g.ids.length || ['ahead', 'ontime', 'behind'].includes(g.key));
}
