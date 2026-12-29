// E-03 delete-to-fit for the activity cap of the Free edition. Pure: reads a project and the edition record, returns what the dialog shows and the project
// with the chosen activities removed. editions.js owns the rule (capOf, checkEdit lets a smaller project through); this file only helps to get down to it.
// Milestones (duration 0) count against the cap by default (gap G-15); the edition option countMilestones=false counts work activities only, and the quick picks then skip milestones (they free no room);
// ASSUMED: links to a deleted activity are removed and nothing is re-wired (payments.removeActivities);
// the quick picks and the "links lost" column are ours (Spider's own cap dialog is not documented).
import { capState, isMilestone } from './editions.js';
import { removeActivities } from './payments.js';

export interface CapFitActivity {
  id: string;
  name?: string;
  status?: string;
  dur?: number;
  preds?: Array<{ id: string }>;
  [key: string]: unknown;
}

export interface CapFitProject {
  activities?: CapFitActivity[];
  [key: string]: unknown;
}

export interface CapFitRow {
  id: string;
  name: string;
  status: string;
  milestone: boolean;
  links: number;
}

export interface CapFitPlanResult<P = CapFitProject> {
  project: P;
  removed: number;
  linksGone: number;
  left: number;
}

export interface CapFitState {
  cap: number | null;
  mustDelete: number;
}

const acts = (p: CapFitProject | null | undefined): CapFitActivity[] => (p && Array.isArray(p.activities) ? p.activities : []);
export { capState, capHint, lockedTools, LOCKED_TOOLS } from './editions.js'; // the shell reads these without pulling in the delete maths
const started = (a: CapFitActivity): boolean => !!a.status && a.status !== 'NotStart';

/** links that go with each activity: its own predecessors plus the links that name it as a predecessor */
export function linkCounts(project: CapFitProject | null | undefined): Map<string, number> {
  const out = new Map<string, number>(acts(project).map(a => [a.id, (a.preds || []).length]));
  for (const a of acts(project)) for (const p of a.preds || []) if (out.has(p.id)) out.set(p.id, out.get(p.id)! + 1);
  return out;
}

/** the dialog's rows, in project order */
export function fitRows(project: CapFitProject | null | undefined): CapFitRow[] {
  const links = linkCounts(project);
  return acts(project).map(a => ({ id: a.id, name: a.name || a.id, status: a.status || 'NotStart', milestone: isMilestone(a), links: links.get(a.id) || 0 }));
}

/**
 * Quick picks. 'last': the last n by project order; 'notStarted': not-started activities from the end first, then the rest from the end; 'noPreds': activities
 * without predecessors (not started first, from the end). Always n ids (fewer only when the project has fewer). The planner reviews the checked list.
 */
export function pickIds(project: CapFitProject | null | undefined, kind: 'last' | 'notStarted' | 'noPreds' | string, n: number, skipMilestones = false): string[] {
  const list = skipMilestones ? acts(project).filter(a => !isMilestone(a)) : acts(project), want = Math.max(0, n | 0);
  const back = (xs: CapFitActivity[]): CapFitActivity[] => xs.slice().reverse();
  let order: CapFitActivity[];
  if (kind === 'notStarted') order = [...back(list.filter(a => !started(a))), ...back(list.filter(started))];
  else if (kind === 'noPreds') order = [...back(list.filter(a => !(a.preds || []).length && !started(a))), ...back(list.filter(a => !(a.preds || []).length && started(a)))];
  else order = back(list);
  return order.slice(0, want).map(a => a.id);
}

/** the checked ids -> { project, removed, linksGone, left }; ids that are not in the project are ignored */
export function fitPlan<P extends CapFitProject>(project: P, ids: string[]): CapFitPlanResult<P> {
  const have = new Set(acts(project).map(a => a.id)), gone = [...new Set(ids)].filter(id => have.has(id));
  let linksGone = 0;
  const goneSet = new Set(gone);
  for (const a of acts(project)) for (const p of a.preds || []) if (goneSet.has(a.id) || goneSet.has(p.id)) linksGone++;
  return { project: removeActivities(project, gone) as P, removed: gone.length, linksGone, left: acts(project).length - gone.length };
}

/** the Delete button: ready when the project would fit; need = how many more to select */
export function fitReady(state: CapFitState, selected: number): { ready: boolean; need: number } {
  const need = Math.max(0, state.mustDelete - selected);
  return { ready: state.cap != null && state.mustDelete > 0 && need === 0, need };
}

/** ASSUMED: from this many activities the counts and the link impact show a skeleton for the first paint (the same size the generative engine moves off the page) */
export const BIG_PROJECT = 2000;
export const isBig = (project: CapFitProject | null | undefined): boolean => acts(project).length >= BIG_PROJECT;
