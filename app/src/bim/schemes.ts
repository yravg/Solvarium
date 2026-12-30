// Assignment and Baseline Schedule views (IFC / BIM 3D stage B2, boards BM06 / BM19; matrix BIM-186, BIM-051), pure.
import { stateAt } from '../workspace/logic/ifcBind.ts';

export const ASSIGN_COLOURS = { assigned: '#16A34A', unassigned: '#EA580C' } as const;
export const BASELINE_COLOURS = { ahead: '#2563EB', ontime: '#16A34A', behind: '#DC2626', nobaseline: '#A3A3A3', unlinked: '#E5E5E5' } as const;

export interface SchemeGroup<K extends string = string> {
  key: K;
  colour: string;
  ids: number[];
}

export interface SchemeActivity {
  id: string;
  blStart?: number | null;
  blFinish?: number | null;
  [k: string]: unknown;
}

export interface SchemeProject {
  activities?: SchemeActivity[];
}

const RANK: Record<string, number> = { notstarted: 0, progress: 1, done: 2 };
const group = <K extends string>(order: readonly K[], colours: Record<K, string>, by: Partial<Record<K, number[]>>): SchemeGroup<K>[] =>
  order.map((k) => ({ key: k, colour: colours[k], ids: by[k] || [] }));

export function assignmentOf(byId: Map<number, string> | null | undefined, elementIds: Iterable<number> | null | undefined): SchemeGroup<'assigned' | 'unassigned'>[] {
  const by: { assigned: number[]; unassigned: number[] } = { assigned: [], unassigned: [] };
  for (const id of elementIds || []) by[byId && byId.get(id) ? 'assigned' : 'unassigned'].push(id);
  return group(['assigned', 'unassigned'] as const, ASSIGN_COLOURS, by);
}

export function baselineOf(
  project: SchemeProject | null | undefined,
  cpm: unknown,
  byId: Map<number, string> | null | undefined,
  day: number,
  elementIds: Iterable<number> | null | undefined,
): SchemeGroup<'ahead' | 'ontime' | 'behind' | 'nobaseline' | 'unlinked'>[] {
  const acts = new Map(((project && project.activities) || []).map((a) => [a.id, a]));
  const by: Partial<Record<'ahead' | 'ontime' | 'behind' | 'nobaseline' | 'unlinked', number[]>> = {};
  const put = (k: 'ahead' | 'ontime' | 'behind' | 'nobaseline' | 'unlinked', id: number): void => {
    (by[k] || (by[k] = [])).push(id);
  };
  for (const id of elementIds || []) {
    const actId = byId && byId.get(id);
    const a = actId ? acts.get(actId) : null;
    if (!a) { put('unlinked', id); continue; }
    if (a.blStart == null && a.blFinish == null) { put('nobaseline', id); continue; }
    const bs = a.blStart != null ? a.blStart : (a.blFinish as number), bf = a.blFinish != null ? a.blFinish : bs;
    const d = RANK[stateAt(a, cpm, day)] - RANK[stateAt(a, { S: { [a.id]: bs }, F: { [a.id]: bf } }, day)];
    put(d > 0 ? 'ahead' : d < 0 ? 'behind' : 'ontime', id);
  }
  return group(['ahead', 'ontime', 'behind', 'nobaseline', 'unlinked'] as const, BASELINE_COLOURS, by)
    .filter((g) => g.ids.length > 0 || ['ahead', 'ontime', 'behind'].includes(g.key));
}
