// F18 priority page: what the priority fields say, read only, over the data the app already keeps. The leveller reads the priority field of each activity as it is
// (Spider RSC: Prior, higher first); the propagation to predecessors and the phase priority are shown for information, they are not applied by an engine
// (calcOptions.js RCS_SUPPORT effectivePriority / phasePriority 'no'). The one command is mapping the ARCL urgency levels onto the Prior field (an edit of the data).
//
//   effectivePriorities(project)   -> Map id -> { own, eff }   eff = max(own, eff of every successor); a loop in the logic stops where it closes
//   phasePriorities(project)       -> [{ path, code, priority }]   the priority set on each WBS phase (F21), null when none
//   mapUrgencyToPrior(project)     -> { edited, n } | null   urgency 1..3 of project.domain.urgency written to the activity priority
import { mainTree, MAIN } from './structures.ts';

export interface EffectivePriority {
  own: number;
  eff: number;
}

export interface PhasePriorityRow {
  path: string;
  code: string;
  priority: number | null;
}

const num = (v: unknown): number => (v == null || v === '' || !Number.isFinite(+(v as number)) ? 0 : +(v as number));
const spiderPrior = (project: any, id: string): number => { const r = project.spiderSource && (project.spiderSource.activities || []).find((x: any) => String(x.Code) === id); return r ? Math.max(0, num(r.Prior)) : 0; };

export function effectivePriorities(project: any): Map<string, EffectivePriority> {
  const acts: any[] = project.activities || [], own = new Map<string, number>(acts.map(a => [a.id, a.priority != null && a.priority !== '' ? num(a.priority) : spiderPrior(project, a.id)]));
  const succ = new Map<string, string[]>(acts.map(a => [a.id, []]));
  for (const a of acts) for (const l of a.preds || []) if (succ.has(l.id)) succ.get(l.id)!.push(a.id);
  const eff = new Map<string, number>(), state = new Map<string, number>();
  const visit = (id: string): number => {
    if (eff.has(id)) return eff.get(id)!;
    if (state.get(id) === 1) return own.get(id) ?? 0; // a loop: stop here
    state.set(id, 1);
    let m = own.get(id) ?? 0;
    for (const s of succ.get(id) || []) m = Math.max(m, visit(s));
    state.set(id, 2); eff.set(id, m);
    return m;
  };
  return new Map(acts.map(a => [a.id, { own: own.get(a.id) ?? 0, eff: visit(a.id) }]));
}

export function phasePriorities(project: any): PhasePriorityRow[] {
  const attrs = (((project.ext || {}).F21 || {}).attrs || {})[MAIN] || {};
  return mainTree(project).nodes.map((n: any) => { const v = attrs[n.code] && attrs[n.code].priority; return { path: n.path, code: n.code, priority: v == null || v === '' ? null : num(v) }; });
}

/** The phase priority per activity for the leveller (opts.priorityModel.phase): the priority of the nearest WBS phase that sets one, up the tree. { code: n } | null when no phase sets one. */
export function phaseValues(project: any): Record<string, number> | null {
  const t = mainTree(project), attrs = (((project.ext || {}).F21 || {}).attrs || {})[MAIN] || {}, out: Record<string, number> = {};
  for (const nd of t.nodes) {
    for (let x = nd; x; x = x.parent ? t.byCode.get(x.parent) : null) {
      const v = attrs[x.code] && attrs[x.code].priority;
      if (v != null && v !== '' && Number.isFinite(+v)) { for (const id of nd.acts) out[id] = +v; break; }
    }
  }
  return Object.keys(out).length ? out : null;
}

export function mapUrgencyToPrior(project: any): { edited: any; n: number } | null {
  const urg = (project.domain && project.domain.urgency) || null;
  if (!urg) return null;
  let n = 0;
  const activities = project.activities.map((a: any) => (urg[a.id] != null && a.priority !== num(urg[a.id]) ? (n++, { ...a, priority: num(urg[a.id]) }) : a));
  return n ? { edited: { ...project, activities }, n } : null;
}

/** The relative priority per activity for the leveller (opts.priorityModel.relative): the f_PriorRelative cell of the Spider source, or an activity's own relPriority (the day-grid field engineOptions.js reads), nonzero only. { code: n } | null. */
export function relativeValues(project: any): Record<string, number> | null {
  const out: Record<string, number> = {}, n = (v: unknown): number => { const x = parseFloat(String(v)); return Number.isFinite(x) ? x : 0; };
  for (const r of (project.spiderSource && project.spiderSource.activities) || []) if (n(r.f_PriorRelative)) out[String(r.Code)] = n(r.f_PriorRelative);
  for (const a of project.activities || []) if (n(a.relPriority)) out[a.id] = n(a.relPriority);
  return Object.keys(out).length ? out : null;
}
