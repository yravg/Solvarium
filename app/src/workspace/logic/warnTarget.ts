// L-10: where a calculation warning (F10) leads. One target per warning row: the object type and the window (or the Gantt) that fixes it.
//
//   warnTarget(w, project)  -> { type, dest, ids?, open?: { id, props? }, gone, obj }
//     type  'resource' | 'activity' | 'activities' | 'assignment' | 'project'   (the type chip text)
//     dest  the ws.calc.dest_* key suffix of the button text (and ws.calc.sel_* of the Selected line): 'gantt' | 'gantt_n' | 'f17' | 'f01' | 'f23' | 'f18'
//     gone  the object no longer exists in the project (deleted since the run): the row is disabled with "Recalculate first"
//   null when the warning has no object to go to (a Spider note).
//
// ASSUMED (the mock leaves the map to us): overload -> F17 resource row; overAssigned and variableLoad -> F01 Resources page of the activity; negative float, constraint, workload -> Gantt
// selection; material / funding limit overrun -> F18 scheduling page; the F01 Resources page and F23 / F18 page props are ours.
export interface CalcWarningLike {
  rule: string;
  res?: string;
  ids?: string[];
  vals?: { limit?: string };
}

export interface WarnTargetProjectLike {
  id?: string;
  name?: string;
  activities?: Array<{ id: string }>;
  resources?: Array<{ id: string }>;
}

export interface WarnTargetResult {
  type: 'resource' | 'activity' | 'activities' | 'assignment' | 'project';
  dest: 'gantt' | 'gantt_n' | 'f17' | 'f01' | 'f23' | 'f18';
  ids?: string[];
  n?: number;
  open?: { id: string; props?: Record<string, unknown> };
  gone: boolean;
  obj: string;
}

const acts = (p: WarnTargetProjectLike | null | undefined): Set<string> => new Set(((p && p.activities) || []).map(a => a.id));

/** the activity ids once: a list of warnings passes this to warnTarget instead of a fresh Set per row */
export const warnIndex = (p: WarnTargetProjectLike | null | undefined): Set<string> => acts(p);

export function warnTarget(w: CalcWarningLike, project: WarnTargetProjectLike | null | undefined, known?: Set<string>): WarnTargetResult | null {
  const A = known || acts(project), ids = w.ids || [];
  switch (w.rule) {
    case 'overload': { const gone = !((project && project.resources) || []).some(r => r.id === w.res); return { type: 'resource', dest: 'f17', open: { id: 'F17', props: { tab: 'resources', id: w.res } }, gone, obj: w.res || '' }; }
    case 'overAssigned': case 'variableLoad': { const id = ids[0]; return id == null ? null : { type: 'assignment', dest: 'f01', open: { id: 'F01', props: { id, page: 'resources' } }, gone: !A.has(id), obj: id }; }
    case 'constraintViolation': case 'workloadOver': { const id = ids[0]; return id == null ? null : { type: 'activity', dest: 'gantt', ids: [id], gone: !A.has(id), obj: id }; }
    case 'negativeFloat': return ids.length ? { type: 'activities', dest: 'gantt_n', ids, n: ids.length, gone: !ids.some(i => A.has(i)), obj: ids.length + '' } : null;
    case 'portfolioNoPortfolio': return { type: 'project', dest: 'f23', open: { id: 'F23', props: { page: 'portfolio' } }, gone: false, obj: (project && (project.name || project.id)) || '' }; // an abort in Spider's catalogue; the row still goes to the property
    case 'materialOverrun': return { type: 'project', dest: 'f18', open: { id: 'F18', props: { page: 'sched' } }, gone: false, obj: (w.vals && w.vals.limit) || '' };
    default: return null;
  }
}

/** How the destination opens: a closed window docks beside F10 and takes focus; an open one is only re-aimed (its props change its selection). */
export const openMode = (ws: { wins?: Record<string, { id: string }> } | null | undefined, id: string): 'dock-right' | undefined => (ws && ws.wins && Object.values(ws.wins).some(w => w.id === id) ? undefined : 'dock-right');
