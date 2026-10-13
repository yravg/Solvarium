// E-03 delete-to-fit for the activity cap of the Free edition. Pure: reads a project and the edition record, returns what the dialog shows and the project
// with the chosen activities removed. editions.js owns the rule (capOf, checkEdit lets a smaller project through); this file only helps to get down to it.
// ASSUMED: milestones (duration 0) count against the cap (gap G-15); links to a deleted activity are removed and nothing is re-wired (payments.removeActivities);
// the quick picks and the "links lost" column are ours (Spider's own cap dialog is not documented).
import { capOf } from './editions.js';
import { removeActivities } from './payments.js';

const acts = (p) => (p && Array.isArray(p.activities) ? p.activities : []);
const isMilestone = (a) => !(a.dur > 0);
const started = (a) => !!a.status && a.status !== 'NotStart';

/** where the open project stands against the cap: cap null = no cap under this edition */
export function capState(rec, project) {
  const cap = capOf(rec), list = acts(project), n = list.length;
  return { cap, count: n, over: cap != null && n > cap, atCap: cap != null && n === cap, mustDelete: cap == null ? 0 : Math.max(0, n - cap), milestones: list.filter(isMilestone).length };
}

/** links that go with each activity: its own predecessors plus the links that name it as a predecessor */
export function linkCounts(project) {
  const out = new Map(acts(project).map(a => [a.id, (a.preds || []).length]));
  for (const a of acts(project)) for (const p of a.preds || []) if (out.has(p.id)) out.set(p.id, out.get(p.id) + 1);
  return out;
}

/** the dialog's rows, in project order */
export function fitRows(project) {
  const links = linkCounts(project);
  return acts(project).map(a => ({ id: a.id, name: a.name || a.id, status: a.status || 'NotStart', milestone: isMilestone(a), links: links.get(a.id) || 0 }));
}

/**
 * Quick picks. 'last': the last n by project order; 'notStarted': not-started activities from the end first, then the rest from the end; 'noPreds': activities
 * without predecessors (not started first, from the end). Always n ids (fewer only when the project has fewer). The planner reviews the checked list.
 */
export function pickIds(project, kind, n) {
  const list = acts(project), want = Math.max(0, n | 0);
  const back = (xs) => xs.slice().reverse();
  let order;
  if (kind === 'notStarted') order = [...back(list.filter(a => !started(a))), ...back(list.filter(started))];
  else if (kind === 'noPreds') order = [...back(list.filter(a => !(a.preds || []).length && !started(a))), ...back(list.filter(a => !(a.preds || []).length && started(a)))];
  else order = back(list);
  return order.slice(0, want).map(a => a.id);
}

/** the checked ids -> { project, removed, linksGone, left }; ids that are not in the project are ignored */
export function fitPlan(project, ids) {
  const have = new Set(acts(project).map(a => a.id)), gone = [...new Set(ids)].filter(id => have.has(id));
  let linksGone = 0;
  const goneSet = new Set(gone);
  for (const a of acts(project)) for (const p of a.preds || []) if (goneSet.has(a.id) || goneSet.has(p.id)) linksGone++;
  return { project: removeActivities(project, gone), removed: gone.length, linksGone, left: acts(project).length - gone.length };
}

/** the Delete button: ready when the project would fit; need = how many more to select */
export function fitReady(state, selected) {
  const need = Math.max(0, state.mustDelete - selected);
  return { ready: state.cap != null && state.mustDelete > 0 && need === 0, need };
}
