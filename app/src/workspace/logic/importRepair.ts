// F16: the inline logic repair offered right after an import. Open ends (an activity with no predecessor, or no successor) are tied to the
// project's own milestones: every other open start gets the start milestone as predecessor, every other open end gets the finish milestone as
// successor, all finish-to-start with no lag. Nothing is applied here: the result is the change list the planner accepts (api.commit, one undo
// step) or declines ("keep the logic as imported"). The AI repair of the Logic panel stays the other route. Pure.
import { openCounts, applyLogic } from '../../analysis/logic/generate.ts';

export interface RepairLink {
  from: string;
  to: string;
  type: 'FS';
  lag: number;
  rule: 'tie-open-start' | 'tie-open-end';
}

export interface TieOpenEndsResult {
  links: RepairLink[];
  notes: string[];
  startId: string | null;
  finishId: string | null;
  openStarts: number;
  openEnds: number;
}

export interface RepairActivityLike {
  id: string;
  dur?: number;
  kind?: string;
  status?: string;
  preds?: Array<{ id: string }>;
}

const skip = (a: RepairActivityLike): boolean => a.kind === 'LOE' || a.status === 'Complete';

/** -> { links: [{ from, to, type: 'FS', lag: 0, rule }], notes: ['A3 gets predecessor A1', ...], startId, finishId, openStarts, openEnds } */
export function tieOpenEnds(project: { activities?: RepairActivityLike[] }): TieOpenEndsResult {
  const acts = (project.activities || []).filter(a => !skip(a)), ids = new Set(acts.map(a => a.id)), hasSucc = new Set<string>();
  for (const a of acts) for (const p of a.preds || []) if (ids.has(p.id)) hasSucc.add(p.id);
  const starts = acts.filter(a => !(a.preds || []).some(p => ids.has(p.id))), ends = acts.filter(a => !hasSucc.has(a.id));
  const start = starts.find(a => a.dur === 0) || starts[0] || null, finish = [...ends].reverse().find(a => a.dur === 0) || ends[ends.length - 1] || null;
  const links: RepairLink[] = [], notes: string[] = [];
  if (start) for (const a of starts) if (a.id !== start.id && (!finish || a.id !== finish.id)) { links.push({ from: start.id, to: a.id, type: 'FS', lag: 0, rule: 'tie-open-start' }); notes.push(a.id + ' gets predecessor ' + start.id); }
  if (finish) for (const a of ends) if (a.id !== finish.id && (!start || a.id !== start.id)) { links.push({ from: a.id, to: finish.id, type: 'FS', lag: 0, rule: 'tie-open-end' }); notes.push(a.id + ' gets successor ' + finish.id); }
  const c = openCounts(project as never);
  return { links, notes, startId: start ? start.id : null, finishId: finish ? finish.id : null, openStarts: c.openStarts, openEnds: c.openEnds };
}

/** the repaired project: the links added as ordinary FS predecessors (applyLogic tags them ai: true so the change list can find them) */
export const repairProject = applyLogic;
