// OPT-005 decision levers, OPT-006 spatial exclusion, OPT-008 soft logic tagged with the run ID. The optimiser (ARCL / AIRL) stays as it is;
// this module is what sits around a run: which activities / links / resources the run may touch, the exclusion groups it must respect, and the
// sequence it produced written as links that a later run can find and replace. A soft link is an ordinary predecessor with `soft: true` and
// `run: <run id>`, so every export that writes predecessors (XER, XML) carries it as a normal relationship. Pure over engine projects.
//
//   normalizeLevers(raw, project)        { modeChange: [ids], softLinks: ['pred>succ'], scaleResources: [ids] }, unknown ids dropped
//   leverAllows(levers, kind, key)       empty list for a kind = unrestricted
//   exclusionViolations(groups, sched)   pairs of a group that overlap in time
//   sequenceLinks(project, sequence, run)  FS soft links for consecutive activities of a sequence that no path already orders (never a loop)
//   writeSoftLogic(project, links, run)    removes every soft link of an earlier run, then adds these
//   resolveExclusion(project, groups, solve, run, keep?, strip?)  soft-links each group in the order its members start, until no pair overlaps; keep = links of the run to hold
export type LeverKind = 'modeChange' | 'softLinks' | 'scaleResources';

export interface OptLevers {
  modeChange: string[];
  softLinks: string[];
  scaleResources: string[];
}

export interface ExclusionGroup {
  name: string;
  ids: string[];
}

export interface ExclusionViolation {
  group: string;
  a: string;
  b: string;
}

export interface SoftLinkSpec {
  from: string;
  to: string;
  type?: string;
  lag?: number;
  soft?: boolean;
  run?: string;
}

export const LEVER_KINDS: readonly LeverKind[] = ['modeChange', 'softLinks', 'scaleResources'];

export function normalizeLevers(raw: any, project: any): OptLevers {
  const ids = new Set<string>((project.activities || []).map((a: any) => a.id)), res = new Set<string>((project.resources || []).map((r: any) => r.id));
  const links = new Set<string>();
  for (const a of project.activities || []) for (const p of a.preds || []) links.add(p.id + '>' + a.id);
  const take = (l: unknown, ok: (x: string) => boolean): string[] => [...new Set((Array.isArray(l) ? l : []).map(String).filter(ok))];
  return { modeChange: take(raw && raw.modeChange, x => ids.has(x)), softLinks: take(raw && raw.softLinks, x => links.has(x)), scaleResources: take(raw && raw.scaleResources, x => res.has(x)) };
}
export const leverAllows = (levers: Partial<OptLevers> | null | undefined, kind: LeverKind, key: string): boolean => !levers || !levers[kind] || !levers[kind]!.length || levers[kind]!.includes(key);

/** Exclusion groups from the text "A1, A2; B1, B2" or a stored list: unknown ids dropped, a group needs two members. */
export function normalizeExclusion(raw: unknown, project: any): ExclusionGroup[] {
  const ids = new Set<string>((project.activities || []).map((a: any) => a.id));
  const groups: any[] = typeof raw === 'string' ? raw.split(';').map(g => ({ ids: g.split(',').map(x => x.trim()) })) : Array.isArray(raw) ? raw : [];
  return groups.map(g => ({ name: String(g.name || ''), ids: [...new Set<string>((g.ids || []).map(String).filter((x: string) => ids.has(x)))] })).filter(g => g.ids.length > 1);
}

export function exclusionViolations(groups: ExclusionGroup[] | null | undefined, sched: { S: Record<string, number>; F: Record<string, number> }): ExclusionViolation[] {
  const out: ExclusionViolation[] = [];
  for (const g of groups || []) {
    const ids = (g.ids || []).filter(id => sched.F[id] > sched.S[id]);
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j];
      if (sched.S[a] < sched.F[b] && sched.S[b] < sched.F[a]) out.push({ group: g.name || '', a, b });
    }
  }
  return out;
}

function reachable(project: any, from: string, to: string): boolean { // does `from` already precede `to`?
  const succ = new Map<string, string[]>();
  for (const a of project.activities) for (const p of a.preds || []) { if (!succ.has(p.id)) succ.set(p.id, []); succ.get(p.id)!.push(a.id); }
  const seen = new Set([from]), st = [from];
  while (st.length) for (const n of succ.get(st.pop()!) || []) { if (n === to) return true; if (!seen.has(n)) { seen.add(n); st.push(n); } }
  return false;
}
export function addLinks(project: any, links: SoftLinkSpec[]): any {
  const by = new Map<string, any[]>();
  for (const l of links) { if (!by.has(l.to)) by.set(l.to, []); by.get(l.to)!.push({ id: l.from, type: l.type || 'FS', lag: l.lag || 0, soft: true, run: l.run }); }
  return { ...project, activities: project.activities.map((a: any) => (by.has(a.id) ? { ...a, preds: [...(a.preds || []), ...by.get(a.id)!] } : a)) };
}
export function sequenceLinks(project: any, sequence: string[], run: string): SoftLinkSpec[] {
  let p = project; const links: SoftLinkSpec[] = [];
  for (let i = 0; i + 1 < sequence.length; i++) {
    const from = sequence[i], to = sequence[i + 1];
    if (reachable(p, from, to) || reachable(p, to, from)) continue; // already ordered, or the reverse order exists: a link would be redundant or a loop
    const l: SoftLinkSpec = { from, to, type: 'FS', lag: 0, soft: true, run };
    links.push(l); p = addLinks(p, [l]);
  }
  return links;
}
export function writeSoftLogic(project: any, links: SoftLinkSpec[], run: string): any {
  const stripped = { ...project, activities: project.activities.map((a: any) => ((a.preds || []).some((p: any) => p.soft) ? { ...a, preds: a.preds.filter((p: any) => !p.soft) } : a)) };
  return addLinks(stripped, links.map(l => ({ ...l, run })));
}
export const softRuns = (project: any): string[] => [...new Set<string>(project.activities.flatMap((a: any) => (a.preds || []).filter((p: any) => p.soft).map((p: any) => p.run)))];

export function resolveExclusion(
  project: any,
  groups: ExclusionGroup[],
  solve: (p: any) => any,
  run: string,
  keep: SoftLinkSpec[] = [],
  strip = true,
): { project: any; links: SoftLinkSpec[]; violations: ExclusionViolation[]; schedule: any } { // keep: soft links of this run written before the pass (an order lever) that the strip must not drop; strip false = keep every soft link already there (a single what-if)
  let p = strip ? writeSoftLogic(project, keep, run) : project, links = keep.slice();
  for (let pass = 0; pass < 50; pass++) {
    const s = solve(p), v = exclusionViolations(groups, s);
    if (!v.length) return { project: p, links, violations: [], schedule: s };
    const g = groups.find(x => (x.name || '') === v[0].group && x.ids.includes(v[0].a) && x.ids.includes(v[0].b));
    if (!g) return { project: p, links, violations: v, schedule: s };
    const order = g.ids.filter(id => s.F[id] > s.S[id]).sort((a, b) => s.S[a] - s.S[b] || (a < b ? -1 : 1));
    const add = sequenceLinks(p, order, run);
    if (!add.length) return { project: p, links, violations: v, schedule: s }; // the logic forbids every order: report, never loop
    links = links.concat(add); p = addLinks(p, add);
  }
  const s = solve(p);
  return { project: p, links, violations: exclusionViolations(groups, s), schedule: s };
}
