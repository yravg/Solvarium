// Phase and sub-project commands (F70, SP-AB-09): copy a phase (a WBS node and everything under it) out as a project, edit it, update it back, insert a
// project as a phase. Links that leave the phase are not copied (Spider: "external links are not copied"); on the way back the phase's own links are
// replaced by the copy's and its links to the rest of the project stay. Pure: every function returns new objects.
export interface PhasePred {
  id: string;
  type?: string;
  lag?: number;
  [key: string]: unknown;
}

export interface PhaseActivity {
  id: string;
  name: string;
  dur: number;
  cal?: string;
  req?: Record<string, number>;
  kind?: string;
  wbs?: string;
  scalable?: boolean;
  preds: PhasePred[];
  [key: string]: unknown;
}

export interface PhaseResource {
  id: string;
  [key: string]: unknown;
}

export interface PhaseProject {
  name?: string;
  key?: string;
  activities: PhaseActivity[];
  resources?: PhaseResource[];
  spiderSource?: unknown;
  ext?: unknown;
  [key: string]: unknown;
}

export interface PhaseNode {
  path: string;
  count: number;
}

export interface DroppedPhaseLink {
  from: string;
  to: string;
}

export interface BridgedPhaseLink {
  from: string;
  to: string;
  across: string;
}

export interface InsertPhaseOptions {
  prefix?: string;
  suffix?: string;
  mult?: number;
  phase?: string;
  after?: string[];
}

const inPhase = (a: PhaseActivity, phase: string): boolean => !!a.wbs && (a.wbs === phase || a.wbs.startsWith(phase + ' / '));
export const phaseIds = (project: PhaseProject, phase: string): string[] => project.activities.filter(a => inPhase(a, phase)).map(a => a.id);
/** the WBS nodes a phase can be taken from: [{ path, count }] */
export function phases(project: PhaseProject): PhaseNode[] {
  const m = new Map<string, number>();
  for (const a of project.activities) { if (!a.wbs) continue; const parts = a.wbs.split(' / '); for (let i = 1; i <= parts.length; i++) { const p = parts.slice(0, i).join(' / '); m.set(p, (m.get(p) || 0) + 1); } }
  return [...m.entries()].map(([path, count]) => ({ path, count }));
}

/** PROJCOPYPHASEASPROJ: -> { project, ids, dropped: [{ from, to }] (links that left the phase, not copied), error? } */
export function copyPhaseAsProject<P extends PhaseProject>(project: P, phase: string): { project: P | null; ids: string[]; dropped: DroppedPhaseLink[]; phase?: string; error?: string } {
  const ids = phaseIds(project, phase); if (!ids.length) return { error: 'no activity in phase "' + phase + '"', ids: [], project: null, dropped: [] };
  const set = new Set(ids), dropped: DroppedPhaseLink[] = [];
  const activities = project.activities.filter(a => set.has(a.id)).map(a => {
    for (const p of a.preds || []) if (!set.has(p.id)) dropped.push({ from: p.id, to: a.id });
    return { ...a, preds: (a.preds || []).filter(p => set.has(p.id)).map(p => ({ ...p })), req: { ...(a.req || {}) } };
  });
  const used = new Set(activities.flatMap(a => Object.keys(a.req || {})));
  return { project: { ...project, name: phase, key: 'custom', activities, resources: (project.resources || []).filter(r => used.has(r.id)).map(r => ({ ...r })), spiderSource: undefined, ext: undefined }, ids, dropped, phase };
}

const sameAct = (a: PhaseActivity, b: PhaseActivity): boolean =>
  a.name === b.name && a.dur === b.dur && (a.cal || '') === (b.cal || '') && JSON.stringify(a.req || {}) === JSON.stringify(b.req || {}) && (a.kind || '') === (b.kind || '') && (a.wbs || '') === (b.wbs || '');
const key = (p: PhasePred): string => p.id + '|' + (p.type || 'FS') + '|' + (p.lag || 0);

/** PROJUPDATEPHASEBYPROJ: -> { project, changed, added, removed, bridged } */
export function updatePhaseByProject<P extends PhaseProject>(
  project: P,
  phase: string,
  sub: PhaseProject,
): { project: P; changed: string[]; added: string[]; removed: string[]; bridged: BridgedPhaseLink[] } {
  const Pset = new Set(phaseIds(project, phase)), S = new Map(sub.activities.map(a => [a.id, a]));
  const removed = [...Pset].filter(id => !S.has(id)), added = sub.activities.filter(a => !Pset.has(a.id)).map(a => a.id), changed: string[] = [];
  const byId = new Map(project.activities.map(a => [a.id, a]));
  const bridged: BridgedPhaseLink[] = [];
  let acts = project.activities.filter(a => !removed.includes(a.id)).map(a => {
    if (!Pset.has(a.id)) return a;
    const s = S.get(a.id)!, ext = (a.preds || []).filter(p => !Pset.has(p.id));
    const next: PhaseActivity = { ...a, name: s.name, dur: s.dur, cal: s.cal !== undefined ? s.cal : a.cal, req: { ...(s.req || {}) }, kind: s.kind, wbs: s.wbs !== undefined ? s.wbs : a.wbs, preds: [...ext, ...(s.preds || []).filter(p => S.has(p.id)).map(p => ({ ...p }))] };
    if (!next.kind) delete next.kind;
    const before = a.preds.filter(p => Pset.has(p.id) && !removed.includes(p.id)).map(key).sort().join(), after = next.preds.filter(p => S.has(p.id)).map(key).sort().join();
    if (!sameAct(a, next) || before !== after) changed.push(a.id);
    return next;
  });
  for (const r of removed) { // links through a removed activity are bridged: its predecessors that remain now precede its successors
    const preds = ((byId.get(r)?.preds) || []).map(p => p.id).filter(id => !removed.includes(id));
    const succs = new Set(project.activities.filter(x => !removed.includes(x.id) && (x.preds || []).some(p => p.id === r)).map(x => x.id));
    acts = acts.map(a => {
      if (!succs.has(a.id)) return a;
      const add = preds.filter(id => !a.preds.some(p => p.id === id)).map(id => { bridged.push({ from: id, to: a.id, across: r }); return { id, type: 'FS', lag: 0 }; });
      return add.length ? { ...a, preds: [...a.preds, ...add] } : a;
    });
  }
  for (const id of added) { const s = S.get(id)!; acts.push({ ...s, wbs: s.wbs || phase, preds: (s.preds || []).filter(p => S.has(p.id) || byId.has(p.id)).map(p => ({ ...p })), req: { ...(s.req || {}) } }); }
  const rids = new Set((project.resources || []).map(r => r.id)), newRes = (sub.resources || []).filter(r => !rids.has(r.id)).map(r => ({ ...r }));
  return { project: { ...project, activities: acts, resources: [...(project.resources || []), ...newRes] }, changed, added, removed, bridged };
}

/** PROJINSPROJASPHASE: the project's activities become a phase of this one. o = { prefix, suffix, mult (scalable durations), phase (WBS path), after: [activity ids the phase follows] } */
export function insertProjectAsPhase<P extends PhaseProject>(
  project: P,
  sub: PhaseProject,
  o: InsertPhaseOptions = {},
): { project: P; ids?: string[]; error?: string } {
  const pre = o.prefix || '', suf = o.suffix || '', mult = o.mult && o.mult > 0 ? o.mult : 1, phase = o.phase || sub.name || 'Inserted phase';
  const map = new Map(sub.activities.map(a => [a.id, pre + a.id + suf])), taken = new Set(project.activities.map(a => a.id));
  const clash = [...map.values()].filter(id => taken.has(id));
  if (clash.length) return { error: 'ids already in the project: ' + clash.slice(0, 5).join(', '), project };
  const starts = sub.activities.filter(a => !(a.preds || []).some(p => map.has(p.id))).map(a => map.get(a.id)!);
  const acts: PhaseActivity[] = sub.activities.map(a => ({
    ...a,
    id: map.get(a.id)!,
    wbs: phase + (a.wbs && a.wbs !== phase ? ' / ' + a.wbs.split(' / ').pop() : ''),
    dur: a.scalable === false || !(a.dur > 0) ? a.dur : Math.max(1, Math.round(a.dur * mult)),
    preds: [
      ...(a.preds || []).filter(p => map.has(p.id)).map(p => ({ ...p, id: map.get(p.id)! })),
      ...((o.after || []).length && starts.includes(map.get(a.id)!) ? o.after!.map(id => ({ id, type: 'FS', lag: 0 })) : []),
    ],
    req: { ...(a.req || {}) },
  }));
  const rids = new Set((project.resources || []).map(r => r.id));
  return { project: { ...project, activities: [...project.activities, ...acts], resources: [...(project.resources || []), ...(sub.resources || []).filter(r => !rids.has(r.id)).map(r => ({ ...r }))] }, ids: acts.map(a => a.id) };
}
